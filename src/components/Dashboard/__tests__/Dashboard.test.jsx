/** The work on the Dashboard's right-hand side does what its buttons say. */

import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Dashboard from '../Dashboard';
import * as db from '../../../services/database';

jest.mock('../../../services/database');
jest.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ hasPermission: () => true }),
}));
jest.mock('../../../hooks/useDataSync', () => ({ useDataSync: jest.fn() }));
jest.mock('../SetupChecklist', () => () => null);
jest.mock('../../WaitingRoom/WaitingRoom', () => () => null);

beforeEach(() => {
  jest.clearAllMocks();
  db.getAppointmentsToConfirmAsync.mockResolvedValue([
    { id: 7, patient_id: 3, patient_name: 'Farida Zaki', appointment_time: '09:00', phone: '555' },
    {
      id: 8,
      patient_id: 4,
      patient_name: 'Laila Mostafa',
      appointment_time: '13:00',
      confirmed: 1,
    },
  ]);
  db.getAllPendingRemindersAsync.mockResolvedValue([
    { id: 1, title: 'Call the lab', due_date: '2020-01-01', first_name: 'Sara', last_name: 'K' },
    { id: 2, title: 'Far away', due_date: '2999-01-01', first_name: 'Sara', last_name: 'K' },
  ]);
  db.getPaymentsInRangeAsync.mockResolvedValue([{ signed_amount: 500 }, { signed_amount: -80 }]);
  db.getPendingBillingTotalAsync.mockResolvedValue(0);
  db.getOverdueBillingPatientsAsync.mockResolvedValue({ patientCount: 0, totalAmount: 0 });
  db.getLowStockItemsAsync.mockResolvedValue([]);
  db.getPendingLabRequestCountAsync.mockResolvedValue(0);
  db.addContactLogAsync.mockResolvedValue(1);
  db.updateReminderStatus.mockResolvedValue(true);
});

const open = async () => {
  render(
    <MemoryRouter>
      <Dashboard />
    </MemoryRouter>
  );
  await screen.findByText('Farida Zaki');
};

it('lists only people still to be confirmed, and logs the call', async () => {
  await open();
  expect(screen.queryByText('Laila Mostafa')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /log call/i }));
  fireEvent.click(await screen.findByText('No answer'));
  await waitFor(() =>
    expect(db.addContactLogAsync).toHaveBeenCalledWith({
      patient_id: 3,
      appointment_id: 7,
      channel: 'phone',
      outcome: 'no_answer',
    })
  );
});

it('ticks off a due reminder and can undo it', async () => {
  await open();
  expect(screen.queryByText('Far away')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('checkbox'));
  expect(db.updateReminderStatus).toHaveBeenCalledWith(1, 'completed');
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  expect(db.updateReminderStatus).toHaveBeenLastCalledWith(1, 'pending');
});

it('takes refunds off the day’s money', async () => {
  await open();
  expect(screen.getByText(/420/)).toBeInTheDocument();
});
