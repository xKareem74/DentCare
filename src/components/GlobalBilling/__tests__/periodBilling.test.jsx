/**
 * The day sheet has to reconcile against the drawer.
 *
 * Two things happen to money and they happen on different days: work is
 * charged for, and money arrives. A screen showing only one of them is missing
 * the half somebody needs. These check that both halves are right, and that
 * the awkward cases — refunds, insurer money, a charge paid the same day it
 * was raised, a period boundary — do not quietly distort the totals.
 */

import React from 'react';
import { render, screen, within, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PeriodBilling, { localDay, currentMonthRange } from '../PeriodBilling';

const TODAY = localDay();
const YESTERDAY = localDay(new Date(Date.now() - 86400000));

/** A payment row as getPaymentsInRange returns it, signed_amount included. */
const payment = (over = {}) => ({
  id: 1,
  billing_id: 10,
  patient_id: 3,
  patient_name: 'Omar Said',
  billing_description: 'Crown',
  amount: 100,
  signed_amount: 100,
  paid_at: TODAY,
  method: 'cash',
  payer: 'patient',
  kind: 'payment',
  taken_by: 'Reception',
  ...over,
});

const charge = (over = {}) => ({
  id: 10,
  patient_id: 3,
  patient_name: 'Omar Said',
  description: 'Crown',
  amount: 400,
  discount: 0,
  insurance_portion: 0,
  paid_amount: 0,
  claim_paid_amount: 0,
  status: 'unpaid',
  service_date: TODAY,
  ...over,
});

let mockPayments = [];
beforeEach(() => {
  mockPayments = [];
  window.electronAPI.database.getPaymentsInRange = jest
    .fn()
    .mockImplementation(async () => mockPayments);
});

const renderDay = (items = []) =>
  render(
    <MemoryRouter>
      <PeriodBilling
        items={items}
        start={TODAY}
        end={TODAY}
        label="Today"
        emptyHint="Nothing yet."
      />
    </MemoryRouter>
  );

/**
 * The figure on a named summary tile, read right now.
 *
 * Deliberately synchronous, and always used inside waitFor below. The tile's
 * label renders immediately while the payments are still being fetched, so
 * reading the value once catches £0.00 — which is a true statement about that
 * instant and nothing to do with what the test is asking.
 */
const tileNow = (label) => {
  const heading = screen.getByText(label);
  return within(heading.closest('.MuiCardContent-root')).getAllByText(/£/)[0].textContent;
};

/** Wait for a tile to settle on a figure. */
const expectTile = (label, value) => waitFor(() => expect(tileNow(label)).toBe(value));

describe('what arrived today', () => {
  it('totals the payments', async () => {
    mockPayments = [payment(), payment({ id: 2, amount: 50, signed_amount: 50 })];
    renderDay();
    await expectTile('Taken today', '£150.00');
  });

  it('subtracts a refund given today rather than hiding it', async () => {
    mockPayments = [payment(), payment({ id: 2, kind: 'refund', amount: 30, signed_amount: -30 })];
    renderDay();
    // A day sheet that omitted the refund would read £100 and not reconcile.
    await expectTile('Taken today', '£70.00');
    await expectTile('Refunded', '£30.00');
  });

  it('shows the refund as its own row, marked', async () => {
    mockPayments = [payment({ id: 2, kind: 'refund', amount: 30, signed_amount: -30 })];
    renderDay();
    expect(await screen.findByText('Refund')).toBeInTheDocument();
    expect(screen.getByText(/− £30\.00/)).toBeInTheDocument();
  });

  it('splits patient money from insurer money', async () => {
    mockPayments = [
      payment(),
      payment({ id: 2, payer: 'insurer', amount: 250, signed_amount: 250 }),
    ];
    renderDay();
    await expectTile('Taken today', '£350.00');
    expect(screen.getByText(/£100\.00 patients · £250\.00 insurers/)).toBeInTheDocument();
  });

  it('groups by how it was paid, for counting the drawer', async () => {
    mockPayments = [
      payment({ method: 'cash', amount: 60, signed_amount: 60 }),
      payment({ id: 2, method: 'card', amount: 90, signed_amount: 90 }),
    ];
    renderDay();
    expect(await screen.findByText('Cash · £60.00')).toBeInTheDocument();
    expect(screen.getByText('Card · £90.00')).toBeInTheDocument();
  });
});

describe('what was charged today', () => {
  it('totals charges net of their discount', async () => {
    renderDay([charge({ amount: 400, discount: 50 })]);
    await expectTile('Charged today', '£350.00');
  });

  it('leaves out work charged on another day', async () => {
    renderDay([charge(), charge({ id: 11, service_date: YESTERDAY })]);
    await expectTile('Charged today', '£400.00');
  });

  it('reports what those charges left unpaid', async () => {
    renderDay([charge({ amount: 400, paid_amount: 100, status: 'partial' })]);
    await expectTile('Left unpaid', '£300.00');
  });

  it('does not count the insurer’s share as the patient’s debt', async () => {
    renderDay([charge({ amount: 400, insurance_portion: 300 })]);
    await expectTile('Left unpaid', '£100.00');
    expect(screen.getByText(/plus £300\.00 from insurers/)).toBeInTheDocument();
  });
});

describe('a charge raised and paid the same day', () => {
  it('appears in both halves, and says why', async () => {
    mockPayments = [payment({ amount: 400, signed_amount: 400 })];
    renderDay([charge({ amount: 400, paid_amount: 400, status: 'paid' })]);

    await expectTile('Taken today', '£400.00');
    await expectTile('Charged today', '£400.00');
    // Two events, not one amount counted twice — stated on screen so nobody
    // reads the day as £800.
    expect(screen.getByText(/two separate events/i)).toBeInTheDocument();
  });
});

describe('a quiet day', () => {
  it('says so instead of showing a screen of zeros', async () => {
    renderDay([]);
    await waitFor(() => expect(screen.getByText(/nothing yet today/i)).toBeInTheDocument());
  });
});

describe('the period boundaries', () => {
  it('today is the clinic’s own date, not UTC', () => {
    const d = new Date(2026, 0, 5, 23, 30); // 5 Jan, late evening
    // toISOString() would say the 6th for anyone east of UTC.
    expect(localDay(d)).toBe('2026-01-05');
  });

  it('this month covers the whole calendar month', () => {
    const range = currentMonthRange(new Date(2026, 1, 14)); // February 2026
    expect(range).toEqual({ start: '2026-02-01', end: '2026-02-28' });
  });

  it('handles a leap February and a 31-day month', () => {
    expect(currentMonthRange(new Date(2028, 1, 3)).end).toBe('2028-02-29');
    expect(currentMonthRange(new Date(2026, 6, 3)).end).toBe('2026-07-31');
  });

  it('runs to the month end so a later-dated charge is not hidden', () => {
    const range = currentMonthRange(new Date(2026, 4, 2)); // 2 May
    expect(range.end).toBe('2026-05-31');
  });
});
