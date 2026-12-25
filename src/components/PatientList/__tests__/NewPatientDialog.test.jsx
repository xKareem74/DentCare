import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import NewPatientDialog from '../NewPatientDialog';
import { addPatientAsync } from '../../../services/database';

jest.mock('../../../services/database', () => ({ addPatientAsync: jest.fn() }));
jest.mock('../../../hooks/usePatientTags', () => ({ usePatientTags: () => ({ tags: [] }) }));

const onSaved = jest.fn();
const type = (label, value) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  jest.clearAllMocks();
  addPatientAsync.mockResolvedValue(12);
  window.electronAPI.database.findDuplicatePatients = jest.fn().mockResolvedValue([]);
  render(<NewPatientDialog open onClose={jest.fn()} onSaved={onSaved} />);
});

it('asks for a name and a phone, and hides the rest', async () => {
  expect(screen.queryByLabelText('Allergies')).not.toBeInTheDocument();
  type(/first name/i, 'Heba');
  type(/last name/i, 'Nour');
  type('Phone', '01001234567');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(12, { book: false }));
  expect(addPatientAsync.mock.calls[0][0]).toMatchObject({
    first_name: 'Heba',
    last_name: 'Nour',
    phone: '01001234567',
  });
});

it('can go straight on to booking', async () => {
  type(/first name/i, 'Heba');
  type(/last name/i, 'Nour');
  fireEvent.click(screen.getByRole('button', { name: 'Save and book' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(12, { book: true }));
});

it('asks before saving somebody who looks already on file', async () => {
  window.electronAPI.database.findDuplicatePatients.mockResolvedValue([
    { first_name: 'Heba', last_name: 'Nour', phone: '0100' },
  ]);
  type(/first name/i, 'Heba');
  type(/last name/i, 'Nour');
  fireEvent.click(screen.getByRole('button', { name: 'Save and book' }));
  const anyway = await screen.findByRole('button', { name: 'Save anyway' });
  expect(addPatientAsync).not.toHaveBeenCalled();
  fireEvent.click(anyway);
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(12, { book: true }));
});
