/**
 * A patient can be opened on a particular tab.
 *
 * Pressing an unpaid bill in Billing opened the patient on Overview, leaving
 * you to find the Billing tab yourself — the answer one click further away than
 * the question that had just been asked. The screens that deal in money now ask
 * for the Billing tab by name; this is the end that has to honour it.
 */

import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import PatientDetail from '../PatientDetail';

jest.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ hasPermission: () => true, user: { id: 1, role: 'admin' } }),
}));

const PATIENT = {
  id: 3,
  first_name: 'Omar',
  last_name: 'Said',
  patient_code: 'PT-0003',
  phone: '0100000000',
};

beforeEach(() => {
  const db = window.electronAPI.database;
  db.getPatientById = jest.fn().mockResolvedValue(PATIENT);
  db.getBillingItems = jest.fn().mockResolvedValue([]);
  db.getPayments = jest.fn().mockResolvedValue([]);
  db.getPaymentPlans = jest.fn().mockResolvedValue([]);
  db.getIssuedDocuments = jest.fn().mockResolvedValue([]);
  db.getVoidedBillingItems = jest.fn().mockResolvedValue([]);
});

const openAt = (state) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: '/patients/3', state }]}>
      <Routes>
        <Route path="/patients/:patientId" element={<PatientDetail />} />
      </Routes>
    </MemoryRouter>
  );

/** Which tab is currently selected, by its visible label. */
const selectedTab = async () => {
  const tabs = await screen.findAllByRole('tab');
  return tabs.find((t) => t.getAttribute('aria-selected') === 'true')?.textContent;
};

it('opens on Billing when the screen that sent you there asked for it', async () => {
  openAt({ tab: 'billing' });
  await waitFor(async () => expect(await selectedTab()).toMatch(/billing/i));
});

it('opens on Overview when nobody asked for anything', async () => {
  openAt(undefined);
  await waitFor(async () => expect(await selectedTab()).toMatch(/overview/i));
});

it('ignores a tab name it does not recognise rather than showing nothing', async () => {
  openAt({ tab: 'not-a-tab' });
  await waitFor(async () => expect(await selectedTab()).toMatch(/overview/i));
});

it('opens a grouped section on the exact list that was asked for', async () => {
  openAt({ tab: 'notes' });
  await waitFor(async () => expect(await selectedTab()).toMatch(/files and notes/i));
  expect(screen.getByRole('button', { name: 'Notes' })).toHaveAttribute('aria-pressed', 'true');
});

it('keeps the balance and next visit in view on every tab', async () => {
  window.electronAPI.database.getPatientById.mockResolvedValue({
    ...PATIENT,
    outstanding_balance: 350,
  });
  openAt({ tab: 'notes' });
  await waitFor(() => expect(screen.getByText(/350/)).toBeInTheDocument());
  expect(screen.getByText('Next visit')).toBeInTheDocument();
});
