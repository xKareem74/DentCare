import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import WaitingRoom from '../WaitingRoom';

const today = (() => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
})();

const minutesAgo = (n) => new Date(Date.now() - n * 60_000).toISOString();

const rows = [
  {
    id: 1,
    patient_id: 11,
    first_name: 'Amira',
    last_name: 'Hassan',
    appointment_date: today,
    appointment_time: '10:30',
    status: 'scheduled',
    checked_in_at: null,
    seated_at: null,
    allergies: 'Penicillin',
  },
  {
    id: 2,
    patient_id: 12,
    first_name: 'David',
    last_name: 'Nguyen',
    appointment_date: today,
    appointment_time: '11:00',
    status: 'scheduled',
    // Waiting well past the 15-minute mark.
    checked_in_at: minutesAgo(40),
    seated_at: null,
  },
  {
    id: 3,
    patient_id: 13,
    first_name: 'Leila',
    last_name: 'Omar',
    appointment_date: today,
    appointment_time: '09:00',
    status: 'completed',
    checked_in_at: minutesAgo(90),
    seated_at: minutesAgo(80),
  },
];

const mockGetWaitingRoom = jest.fn();
const mockSetArrival = jest.fn();
const mockUpdateAppointment = jest.fn();
const mockUpdatePatient = jest.fn();
const mockAddBilling = jest.fn();

jest.mock('../../../services/database', () => ({
  getWaitingRoomAsync: (...a) => mockGetWaitingRoom(...a),
  setAppointmentArrivalAsync: (...a) => mockSetArrival(...a),
  updateAppointmentAsync: (...a) => mockUpdateAppointment(...a),
  updatePatient: (...a) => mockUpdatePatient(...a),
  addBillingItemAsync: (...a) => mockAddBilling(...a),
  reportWriteFailure: jest.fn(),
}));

jest.mock('../../../hooks/useDataSync', () => ({ useDataSync: jest.fn() }));

const renderRoom = (props = {}) =>
  render(
    <MemoryRouter>
      <WaitingRoom {...props} />
    </MemoryRouter>
  );

beforeEach(() => {
  jest.clearAllMocks();
  mockGetWaitingRoom.mockResolvedValue(rows);
  mockSetArrival.mockResolvedValue({});
  mockUpdateAppointment.mockResolvedValue({});
  mockAddBilling.mockResolvedValue(1);
});

describe('<WaitingRoom />', () => {
  it('sorts today into the three columns', async () => {
    const onSummary = jest.fn();
    renderRoom({ onSummary });
    await waitFor(() => expect(screen.getByText('Amira Hassan')).toBeInTheDocument());
    expect(screen.getByText('Expected')).toBeInTheDocument();
    expect(screen.getByText('Waiting')).toBeInTheDocument();
    expect(screen.getByText('In chair')).toBeInTheDocument();
    // The completed one leaves the columns and is counted instead.
    expect(screen.queryByText('Leila Omar')).not.toBeInTheDocument();
    expect(onSummary).toHaveBeenLastCalledWith(expect.objectContaining({ total: 3, done: 1 }));
  });

  it('surfaces an allergy on the card', async () => {
    renderRoom();
    await waitFor(() => expect(screen.getByText('Allergy: Penicillin')).toBeInTheDocument());
  });

  it('reports the longest wait to the page above', async () => {
    const onSummary = jest.fn();
    renderRoom({ onSummary });
    await waitFor(() => expect(screen.getByText('Waiting 40m')).toBeInTheDocument());
    expect(onSummary).toHaveBeenLastCalledWith(expect.objectContaining({ longestWait: 40 }));
  });

  it('checks a patient in', async () => {
    renderRoom();
    await waitFor(() => expect(screen.getByText('Amira Hassan')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /check in/i }));
    await waitFor(() => expect(mockSetArrival).toHaveBeenCalledWith(1, 'waiting'));
  });

  it('seats a waiting patient', async () => {
    renderRoom();
    await waitFor(() => expect(screen.getByText('David Nguyen')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /^seat patient$/i }));
    await waitFor(() => expect(mockSetArrival).toHaveBeenCalledWith(2, 'seated'));
  });

  // Recall is driven off last_visit, and this is the route to 'completed' that
  // once forgot to stamp it. Completing now goes through the shared dialog,
  // which owns the stamp and the optional charge.
  it('asks before completing, and never bills on its own', async () => {
    mockGetWaitingRoom.mockResolvedValue([{ ...rows[1], seated_at: minutesAgo(5) }]);
    renderRoom();
    await waitFor(() => expect(screen.getByText('David Nguyen')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /^finish visit$/i }));
    await waitFor(() => expect(screen.getByText('Complete appointment')).toBeInTheDocument());
    // Nothing has happened yet.
    expect(mockUpdateAppointment).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /mark complete/i }));
    await waitFor(() => expect(mockUpdatePatient).toHaveBeenCalledWith(12, { last_visit: today }));
    expect(mockUpdateAppointment).toHaveBeenCalledWith(
      2,
      expect.objectContaining({ status: 'completed' })
    );
    // The charge box was left unticked, so no bill.
    expect(mockAddBilling).not.toHaveBeenCalled();
  });

  it('raises a charge only when the box is ticked', async () => {
    mockGetWaitingRoom.mockResolvedValue([
      { ...rows[1], seated_at: minutesAgo(5), procedure_name: 'Cleaning' },
    ]);
    renderRoom();
    await waitFor(() => expect(screen.getByText('David Nguyen')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /^finish visit$/i }));
    await waitFor(() => expect(screen.getByText('Complete appointment')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('checkbox'));

    // Typed, not pre-filled: a booking no longer carries an estimated cost.
    fireEvent.change(screen.getByLabelText(/amount/i), { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: /complete and charge/i }));

    await waitFor(() => expect(mockAddBilling).toHaveBeenCalled());
    const [patientId, item] = mockAddBilling.mock.calls[0];
    expect(patientId).toBe(12);
    expect(item.amount).toBe(500);
    // Still describes what it was for, so the bill is not a bare figure.
    expect(item.description).toContain('Cleaning');
  });

  it('offers an empty state when nothing is booked', async () => {
    mockGetWaitingRoom.mockResolvedValue([]);
    renderRoom();
    await waitFor(() => expect(screen.getByText(/Nothing booked today/i)).toBeInTheDocument());
  });
});
