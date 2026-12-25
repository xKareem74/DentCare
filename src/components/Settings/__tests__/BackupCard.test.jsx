import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import BackupCard from '../BackupCard';

const onMessage = jest.fn();
const status = {
  folder: '',
  enabled: false,
  everyDays: 1,
  keep: 7,
  lastBackupAt: null,
  locked: false,
};

beforeEach(() => {
  onMessage.mockClear();
  Object.assign(window.electronAPI, {
    getBackupSchedule: jest.fn().mockResolvedValue(status),
    setBackupSchedule: jest.fn().mockResolvedValue({ success: true }),
    chooseBackupFolder: jest.fn().mockResolvedValue({ path: 'E:\\Backups' }),
    setBackupPassword: jest.fn().mockResolvedValue({ success: true }),
    chooseBackupToRestore: jest.fn(),
    unlockChosenBackup: jest.fn(),
  });
});
afterEach(() => {
  delete window.electronAPI.getBackupSchedule;
});

const show = () =>
  render(<BackupCard onMessage={onMessage} onExport={jest.fn()} onImport={jest.fn()} />);

test('choosing a folder turns automatic backups on', async () => {
  show();
  await userEvent.click(await screen.findByRole('button', { name: 'Choose backup folder' }));
  await waitFor(() =>
    expect(window.electronAPI.setBackupSchedule).toHaveBeenCalledWith(
      expect.objectContaining({ folder: 'E:\\Backups', enabled: true })
    )
  );
});

test('a password typed two different ways is not saved', async () => {
  show();
  await userEvent.click(await screen.findByRole('button', { name: 'Set a password' }));
  await userEvent.type(screen.getByLabelText('Password'), 'Nile river 42');
  await userEvent.type(screen.getByLabelText('Type it again'), 'Nile river 43');
  await userEvent.click(screen.getByRole('button', { name: 'Save password' }));
  expect(screen.getByText('The two passwords are not the same.')).toBeInTheDocument();
  expect(window.electronAPI.setBackupPassword).not.toHaveBeenCalled();
});

test('a protected backup asks for its password, and again after a wrong one', async () => {
  window.electronAPI.chooseBackupToRestore.mockResolvedValue({ needsPassword: true, error: '' });
  window.electronAPI.unlockChosenBackup
    .mockResolvedValueOnce({ needsPassword: true, error: 'That is not the password.' })
    .mockResolvedValueOnce({
      success: true,
      createdAt: '2026-06-01T10:00:00.000Z',
      patients: 3,
      appointments: 0,
      billing: 0,
      payments: 0,
      photos: 0,
      photoFiles: 0,
    });
  show();
  await userEvent.click(await screen.findByRole('button', { name: 'Restore or move data' }));
  await userEvent.click(screen.getByRole('button', { name: 'Restore a backup' }));
  await userEvent.type(await screen.findByLabelText('Backup password'), 'wrong');
  await userEvent.click(screen.getByRole('button', { name: 'Open' }));
  expect(await screen.findByText('That is not the password.')).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText('Backup password'), 'right one');
  await userEvent.click(screen.getByRole('button', { name: 'Open' }));
  expect(await screen.findByText('Restore this backup?')).toBeInTheDocument();
});
