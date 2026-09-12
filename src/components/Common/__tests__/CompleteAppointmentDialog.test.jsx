import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CompleteAppointmentDialog from '../CompleteAppointmentDialog';

/**
 * Marking an appointment complete used to post the entire appointment row back
 * with `status: 'completed'` on top. Two things came of that.
 *
 * The visible one: the database read "the caller mentioned appointment_time"
 * as "this booking is being moved", re-ran the slot conflict check, found the
 * other appointment in a deliberately double-booked slot, and refused. The
 * front desk saw "Nothing was changed" and the appointment could never be
 * completed. The database side of that is covered in scripts/verify-db.js,
 * which can run real SQLite; this covers the payload the dialog sends.
 *
 * The quieter one: writing every column back from whatever copy of the row
 * this screen was holding would undo a note someone had just added elsewhere.
 */
jest.mock('../../../services/database', () => ({
  updateAppointmentAsync: jest.fn().mockResolvedValue({ updated: true }),
  updatePatient: jest.fn(),
  addBillingItemAsync: jest.fn().mockResolvedValue(undefined),
}));

const db = require('../../../services/database');

const appointment = {
  id: 42,
  patient_id: 7,
  appointment_date: '2026-09-11',
  appointment_time: '10:00',
  duration: 30,
  provider_id: null,
  type: 'Checkup',
  notes: 'Bring the shade guide',
  status: 'scheduled',
  procedure_name: 'Composite filling',
  procedure_code: 'D2391',
};

const open = (props = {}) =>
  render(
    <CompleteAppointmentDialog
      open
      appointment={appointment}
      patientName="Sara Ahmed"
      onClose={jest.fn()}
      onCompleted={jest.fn()}
      {...props}
    />
  );

beforeEach(() => {
  jest.clearAllMocks();
  db.updateAppointmentAsync.mockResolvedValue({ updated: true });
});

describe('CompleteAppointmentDialog', () => {
  it('sends only the status, not the whole appointment', async () => {
    open();

    await userEvent.click(screen.getByRole('button', { name: /complete/i }));

    await waitFor(() => expect(db.updateAppointmentAsync).toHaveBeenCalled());
    const [id, updates] = db.updateAppointmentAsync.mock.calls[0];

    expect(id).toBe(42);
    expect(updates).toEqual({ status: 'completed' });
    // The slot fields in particular: their presence is what made the database
    // think the booking was being moved.
    expect(updates).not.toHaveProperty('appointment_time');
    expect(updates).not.toHaveProperty('appointment_date');
    expect(updates).not.toHaveProperty('duration');
    expect(updates).not.toHaveProperty('provider_id');
    // And nothing that would overwrite a note added on another device.
    expect(updates).not.toHaveProperty('notes');
  });

  it('still stamps last_visit, which is what recall runs off', async () => {
    open();

    await userEvent.click(screen.getByRole('button', { name: /complete/i }));

    await waitFor(() =>
      expect(db.updatePatient).toHaveBeenCalledWith(7, { last_visit: '2026-09-11' })
    );
  });

  it('raises no charge unless one is asked for', async () => {
    open();

    await userEvent.click(screen.getByRole('button', { name: /complete/i }));

    await waitFor(() => expect(db.updateAppointmentAsync).toHaveBeenCalled());
    expect(db.addBillingItemAsync).not.toHaveBeenCalled();
  });

  it('starts with no amount, and will not charge until one is typed', async () => {
    open();
    await userEvent.click(screen.getByRole('checkbox'));

    // An appointment used to carry an estimated cost that filled this in. It
    // went stale whenever prices changed, and put a figure nobody had agreed
    // in front of whoever was completing the appointment.
    expect(screen.getByLabelText(/amount/i)).toHaveValue(null);
    expect(screen.getByRole('button', { name: /complete/i })).toBeDisabled();
  });

  it('raises the charge for the amount that was typed', async () => {
    open();

    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.type(screen.getByLabelText(/amount/i), '650');
    await userEvent.click(screen.getByRole('button', { name: /complete/i }));

    await waitFor(() => expect(db.addBillingItemAsync).toHaveBeenCalled());
    const [patientId, item] = db.addBillingItemAsync.mock.calls[0];
    expect(patientId).toBe(7);
    // Straight onto the patient's bills, dated the day of the appointment.
    expect(item).toMatchObject({ amount: 650, status: 'unpaid', service_date: '2026-09-11' });
  });

  it('names the charge after the procedure, so the bill says what it was for', async () => {
    open();
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.type(screen.getByLabelText(/amount/i), '650');
    await userEvent.click(screen.getByRole('button', { name: /complete/i }));

    await waitFor(() => expect(db.addBillingItemAsync).toHaveBeenCalled());
    expect(db.addBillingItemAsync.mock.calls[0][1].description).toMatch(/composite filling/i);
  });

  it('says so when the write actually fails', async () => {
    db.updateAppointmentAsync.mockRejectedValue(new Error('CONFLICT'));
    open();

    await userEvent.click(screen.getByRole('button', { name: /complete/i }));

    expect(await screen.findByText(/Nothing was changed/)).toBeInTheDocument();
  });
});
