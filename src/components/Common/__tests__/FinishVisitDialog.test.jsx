/**
 * What the end-of-visit screen sends to be saved. That it saves all of it or
 * none of it is checked against real SQLite in scripts/verify-db.js.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import FinishVisitDialog from '../FinishVisitDialog';

let mockCanBill = true;
jest.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ hasPermission: () => mockCanBill }),
}));
jest.mock('../../../services/chartSync', () => ({ syncChartForPlan: jest.fn() }));
jest.mock('../../../services/database');

const db = require('../../../services/database');

const appointment = {
  id: 42,
  patient_id: 7,
  appointment_date: '2026-09-11',
  appointment_time: '10:00',
  provider_id: 2,
  procedure_name: 'Composite filling',
  procedure_code: 'D2391',
  notes: 'Bring the shade guide',
};

const step = (extra) => ({ type: 'step', status: 'pending', ...extra });

beforeEach(() => {
  jest.clearAllMocks();
  mockCanBill = true;
  db.finishVisitAsync.mockResolvedValue({});
  db.getPatientByIdAsync.mockResolvedValue({ id: 7 });
  db.getTreatmentPlansAsync.mockResolvedValue([
    step({ id: 1, procedure_name: 'Crown', teeth: '26', cost: 500 }),
    step({ id: 2, procedure_name: 'Fillings', teeth: '14, 15', cost: 200 }),
    step({ id: 3, procedure_name: 'Old work', cost: 90, status: 'completed' }),
    step({ id: 4, procedure_name: 'Root canal', teeth: '36', cost: 300 }),
  ]);
  db.getBillingItemsAsync.mockResolvedValue([
    { id: 9, amount: 100, paid_amount: 0 },
    { id: 10, amount: 300, paid_amount: 300, treatment_plan_id: 4 },
    { id: 11, amount: 900, paid_amount: 0 },
  ]);
  db.getPaymentPlansAsync.mockResolvedValue([{ billing_id: 11, status: 'active' }]);
  db.getProvidersAsync.mockResolvedValue([{ id: 2, name: 'Dr. Salma', is_active: 1 }]);
  db.getAppointmentsAsync.mockResolvedValue([]);
});

const openIt = async () => {
  render(<FinishVisitDialog open appointment={appointment} patientName="Sara Ahmed" />);
  await screen.findByRole('checkbox', { name: /crown/i });
};
const finish = () => fireEvent.click(screen.getByRole('button', { name: /^finish/i }));
const saved = async () => {
  await waitFor(() => expect(db.finishVisitAsync).toHaveBeenCalled());
  return db.finishVisitAsync.mock.calls[0];
};

it('charges nothing and books nothing unless asked', async () => {
  await openIt();
  finish();
  const [id, visit] = await saved();
  expect(id).toBe(42);
  expect(visit).toEqual({ steps: [], charges: [], payment: undefined, next: undefined });
});

it('brings the price agreed on the plan, and leaves finished work off the list', async () => {
  await openIt();
  expect(screen.queryByText('Old work')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('checkbox', { name: /crown/i }));
  expect(screen.getByLabelText('Charge for Crown')).toHaveValue(500);
  finish();
  const [, visit] = await saved();
  expect(visit.steps).toEqual([{ id: 1, teeth: '26' }]);
  expect(visit.charges).toEqual([
    { description: 'Crown (Teeth: 26)', amount: 500, treatment_plan_id: 1 },
  ]);
});

it('charges only for the teeth done today', async () => {
  await openIt();
  fireEvent.click(screen.getByRole('checkbox', { name: /fillings/i }));
  fireEvent.click(screen.getByRole('button', { name: '15' }));
  expect(screen.getByLabelText('Charge for Fillings')).toHaveValue(100);
  finish();
  const [, visit] = await saved();
  expect(visit.steps).toEqual([{ id: 2, teeth: '14' }]);
});

it('does not charge again for work already on a bill', async () => {
  await openIt();
  fireEvent.click(screen.getByRole('checkbox', { name: /root canal/i }));
  expect(screen.getByText('Already charged')).toBeInTheDocument();
  finish();
  const [, visit] = await saved();
  expect(visit.charges).toEqual([]);
});

it('starts other charges empty, named after the booking', async () => {
  await openIt();
  expect(screen.getByLabelText('Amount')).toHaveValue(null);
  fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '650' } });
  finish();
  const [, visit] = await saved();
  expect(visit.charges).toEqual([{ description: 'D2391 - Composite filling', amount: 650 }]);
});

it('takes payment up to what is owed, leaving instalments alone', async () => {
  await openIt();
  fireEvent.click(screen.getByRole('checkbox', { name: /crown/i }));
  fireEvent.click(screen.getByRole('button', { name: 'All of it' }));
  // 100 from before and 500 today; the 900 is on an instalment plan.
  expect(screen.getByLabelText('Paid now')).toHaveValue(600);
  fireEvent.change(screen.getByLabelText('Paid now'), { target: { value: '601' } });
  expect(screen.getByRole('button', { name: /^finish/i })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Paid now'), { target: { value: '250' } });
  finish();
  const [, visit] = await saved();
  expect(visit.payment).toEqual({ amount: 250, method: 'cash' });
});

it('splits a charge with the insurer when the patient has cover', async () => {
  db.getPatientByIdAsync.mockResolvedValue({ id: 7, coverage_percent: 80, insurer_id: 5 });
  await openIt();
  fireEvent.click(screen.getByRole('checkbox', { name: /crown/i }));
  fireEvent.click(screen.getByRole('button', { name: 'All of it' }));
  expect(screen.getByLabelText('Paid now')).toHaveValue(200);
  finish();
  const [, visit] = await saved();
  expect(visit.charges[0]).toMatchObject({ amount: 500, insurance_portion: 400, insurer_id: 5 });
});

it('books the next visit with the same dentist', async () => {
  await openIt();
  fireEvent.click(screen.getByLabelText('Book the next visit'));
  finish();
  const [, visit] = await saved();
  expect(visit.next).toMatchObject({ appointment_time: '10:00', provider_id: 2, duration: 30 });
});

it('shows no money to someone who may not take any', async () => {
  mockCanBill = false;
  await openIt();
  fireEvent.click(screen.getByRole('checkbox', { name: /crown/i }));
  expect(screen.queryByLabelText('Charge for Crown')).not.toBeInTheDocument();
  expect(screen.queryByText('Payment')).not.toBeInTheDocument();
  finish();
  const [, visit] = await saved();
  expect(visit.charges).toEqual([]);
  expect(visit.payment).toBeUndefined();
});

it('stays open with the reason when it could not be saved', async () => {
  db.finishVisitAsync.mockRejectedValue(
    new Error(
      "Error invoking remote method 'db-finish-visit': Error: This visit is already finished."
    )
  );
  await openIt();
  finish();
  expect(await screen.findByText(/already finished\. Nothing was saved/)).toBeInTheDocument();
});
