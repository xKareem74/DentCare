import React from 'react';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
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
const mockFinishVisit = jest.fn();

jest.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ hasPermission: () => true }),
}));

jest.mock('../../../services/database', () => ({
  getWaitingRoomAsync: (...a) => mockGetWaitingRoom(...a),
  setAppointmentArrivalAsync: (...a) => mockSetArrival(...a),
  finishVisitAsync: (...a) => mockFinishVisit(...a),
  getPatientByIdAsync: jest.fn(async () => ({})),
  getTreatmentPlansAsync: jest.fn(async () => []),
  getBillingItemsAsync: jest.fn(async () => []),
  getPaymentPlansAsync: jest.fn(async () => []),
  getProvidersAsync: jest.fn(async () => []),
  getAppointmentsAsync: jest.fn(async () => []),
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
  mockFinishVisit.mockResolvedValue({});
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
  it('asks before finishing a visit, and never bills on its own', async () => {
    mockGetWaitingRoom.mockResolvedValue([
      { ...rows[1], seated_at: minutesAgo(5), procedure_name: 'Cleaning' },
    ]);
    renderRoom();
    await waitFor(() => expect(screen.getByText('David Nguyen')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /^finish visit$/i }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText(/nothing is waiting/i);
    // Nothing has happened yet.
    expect(mockFinishVisit).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole('button', { name: /^finish visit$/i }));
    await waitFor(() => expect(mockFinishVisit).toHaveBeenCalled());
    const [id, visit] = mockFinishVisit.mock.calls[0];
    expect(id).toBe(2);
    expect(visit.charges).toEqual([]);
    expect(visit.payment).toBeUndefined();
  });

  it('offers an empty state when nothing is booked', async () => {
    mockGetWaitingRoom.mockResolvedValue([]);
    renderRoom();
    await waitFor(() => expect(screen.getByText(/Nothing booked today/i)).toBeInTheDocument());
  });
});
