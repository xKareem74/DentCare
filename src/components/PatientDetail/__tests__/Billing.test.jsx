/**
 * The patient's Billing tab has to open.
 *
 * It stopped opening, and nothing here noticed. The currency change rewrote a
 * local helper in PaymentPlanEditor into one that called itself, so rendering
 * the tab blew the call stack before anything reached the screen — and because
 * JSX builds its children eagerly, the dialog did not have to be open for that
 * to happen. Simply arriving on the tab was enough.
 *
 * There were tests for the billing maths, the billing editor and the global
 * billing screens. There was none that rendered this tab, which is the one
 * thing a patient's money is looked at through every day.
 */

import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Billing from '../Billing';

let mockPermissions;
jest.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ hasPermission: (p) => mockPermissions.includes(p) }),
}));

/** A charge as getBillingItems returns it. */
const charge = (over = {}) => ({
  id: 10,
  patient_id: 3,
  description: 'Crown',
  amount: 400,
  discount: 0,
  insurance_portion: 0,
  paid_amount: 0,
  claim_paid_amount: 0,
  status: 'unpaid',
  service_date: '2026-09-01',
  created_at: '2026-09-01',
  ...over,
});

/** An instalment plan, which is what drags PaymentPlanEditor into the render. */
const plan = (over = {}) => ({
  id: 1,
  patient_id: 3,
  total_amount: 400,
  installments: 4,
  frequency: 'monthly',
  start_date: '2026-09-01',
  status: 'active',
  ...over,
});

let mockItems;
let mockPlans;

beforeEach(() => {
  mockPermissions = ['manage_billing', 'take_payments'];
  mockItems = [charge()];
  mockPlans = [];
  const db = window.electronAPI.database;
  db.getBillingItems = jest.fn().mockImplementation(async () => mockItems);
  db.getPayments = jest.fn().mockResolvedValue([]);
  db.getPaymentPlans = jest.fn().mockImplementation(async () => mockPlans);
  db.getPaymentInstallments = jest.fn().mockResolvedValue([]);
  db.getPatientById = jest.fn().mockResolvedValue({ id: 3, first_name: 'Omar', last_name: 'Said' });
  db.getIssuedDocuments = jest.fn().mockResolvedValue([]);
  db.getVoidedBillingItems = jest.fn().mockResolvedValue([]);
});

const open = () =>
  render(
    <MemoryRouter>
      <Billing patientId={3} />
    </MemoryRouter>
  );

/** The figure on a named summary tile. */
const tile = async (label) => {
  const heading = await screen.findByText(label);
  return within(heading.closest('.MuiCardContent-root')).getAllByText(/\d/)[0].textContent;
};

describe('opening a patient’s billing', () => {
  it('shows the charges', async () => {
    open();
    expect(await screen.findByText(/Crown/)).toBeInTheDocument();
  });

  it('adds up what was billed and what is owed', async () => {
    mockItems = [
      charge(),
      charge({ id: 11, description: 'Filling', amount: 100, paid_amount: 100, status: 'paid' }),
    ];
    open();
    expect(await tile('Total Billed')).toContain('500');
    expect(await tile('Collected')).toContain('100');
    expect(await tile('Patient Owes')).toContain('400');
  });

  it('opens just as well when the patient is on an instalment plan', async () => {
    // The crash was inside the plan editor, which this tab builds whether or
    // not the dialog is open.
    mockPlans = [plan()];
    open();
    expect(await screen.findByText(/Crown/)).toBeInTheDocument();
  });

  it('counts the insurer’s money as collected, not just the patient’s', async () => {
    mockItems = [charge({ insurance_portion: 300, claim_paid_amount: 300 })];
    open();
    expect(await tile('Collected')).toContain('300');
  });
});

describe('what reception may do with a bill', () => {
  it('takes a payment, and nothing that changes the bill', async () => {
    mockPermissions = ['take_payments'];
    open();
    expect(await screen.findByRole('button', { name: 'Record payment' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add Charge' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Payment Plan' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Print invoice']);
  });
});

describe('cancelled charges', () => {
  const cancelled = charge({
    id: 11,
    description: 'Whitening',
    voided_at: '2026-09-04T10:00:00Z',
    void_reason: 'Charged twice',
    voided_by_name: 'Sara',
  });

  it('says why each was cancelled and brings it back', async () => {
    const db = window.electronAPI.database;
    db.getVoidedBillingItems.mockResolvedValue([cancelled]);
    db.unvoidBillingItem = jest.fn().mockResolvedValue({});
    open();
    await userEvent.click(await screen.findByRole('button', { name: /show cancelled charges/i }));
    expect(screen.getByText(/by Sara: Charged twice/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Bring back' }));
    await waitFor(() => expect(db.unvoidBillingItem).toHaveBeenCalledWith(11));
  });
});
