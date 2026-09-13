/**
 * What is still owed, and who by.
 *
 * The Dashboard's Pending Payments card led to Billing, which opens on Today —
 * a day sheet that cannot answer a question about a debt from March. This is
 * the screen it should have been leading to all along.
 *
 * The figure that matters most here is the split. A charge where the patient
 * has paid their share and the insurer has not is still pending, but chasing
 * the patient for it is wrong: it is a claim, not a debt at the desk. So the
 * two are counted and shown separately, and the Patients owe total is the same
 * arithmetic as the Dashboard card so the two screens never disagree.
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import PendingBilling, { ageInDays, pendingItems, OVERDUE_DAYS } from '../PendingBilling';

/** A day, N days before today, as the database stores it. */
const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  const pad = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const charge = (over = {}) => ({
  id: 1,
  patient_id: 3,
  patient_name: 'Omar Said',
  description: 'Crown',
  amount: 400,
  discount: 0,
  insurance_portion: 0,
  paid_amount: 0,
  claim_paid_amount: 0,
  status: 'unpaid',
  service_date: daysAgo(5),
  created_at: daysAgo(5),
  ...over,
});

const open = (items) =>
  render(
    <MemoryRouter>
      <PendingBilling items={items} />
    </MemoryRouter>
  );

/**
 * The figure on a named summary tile.
 *
 * Reads the value element rather than "the first thing with a digit in it" —
 * the "Over 30 days" label has a digit of its own, and matching that made the
 * test read its own heading back.
 */
const tile = (label) => {
  const heading = screen.getByText(label);
  return heading.closest('.MuiCardContent-root').querySelector('.MuiTypography-h5').textContent;
};

describe('which charges count as pending', () => {
  it('leaves out anything fully settled', () => {
    const settled = charge({ paid_amount: 400, status: 'paid' });
    expect(pendingItems([settled])).toHaveLength(0);
  });

  it('keeps a charge the patient has only part-paid', () => {
    expect(pendingItems([charge({ paid_amount: 100 })])).toHaveLength(1);
  });

  it('keeps a charge the patient settled but the insurer has not', () => {
    // The patient paid their £100 share; the insurer still owes £300. Dropping
    // this row would hide the claim.
    const row = charge({ insurance_portion: 300, paid_amount: 100 });
    expect(pendingItems([row])).toHaveLength(1);
    expect(pendingItems([row], 'patient')).toHaveLength(0);
    expect(pendingItems([row], 'insurer')).toHaveLength(1);
  });

  it('puts the longest waiting at the top', () => {
    const rows = pendingItems([
      charge({ id: 1, service_date: daysAgo(2) }),
      charge({ id: 2, service_date: daysAgo(90) }),
      charge({ id: 3, service_date: daysAgo(30) }),
    ]);
    expect(rows.map((r) => r.item.id)).toEqual([2, 3, 1]);
  });

  it('puts an undated charge first rather than treating it as new', () => {
    const rows = pendingItems([
      charge({ id: 1, service_date: daysAgo(60) }),
      charge({ id: 2, service_date: '', created_at: '' }),
    ]);
    expect(rows[0].item.id).toBe(2);
  });
});

describe('how old a charge is', () => {
  it('counts from the day the work was done', () => {
    expect(ageInDays(charge({ service_date: daysAgo(14) }))).toBe(14);
  });

  it('falls back to when the row was created if there is no service date', () => {
    expect(ageInDays(charge({ service_date: '', created_at: daysAgo(7) }))).toBe(7);
  });

  it('says it does not know rather than guessing zero', () => {
    expect(ageInDays(charge({ service_date: '', created_at: '' }))).toBeNull();
  });
});

describe('the screen', () => {
  it('keeps the patient’s debt and the insurer’s apart', () => {
    open([charge({ insurance_portion: 300 })]);
    // £400 charge, £300 of it the insurer's: the patient owes £100.
    expect(tile('Patients owe')).toContain('100');
    expect(tile('Insurers owe')).toContain('300');
  });

  it('totals what has been waiting longest', () => {
    open([
      charge({ id: 1, amount: 100, service_date: daysAgo(OVERDUE_DAYS + 1) }),
      charge({ id: 2, amount: 50, service_date: daysAgo(2) }),
    ]);
    expect(tile(`Over ${OVERDUE_DAYS} days`)).toContain('100');
  });

  it('marks a charge that has been waiting too long', () => {
    open([charge({ service_date: daysAgo(45) })]);
    expect(screen.getByText('45 days')).toBeInTheDocument();
  });

  it('narrows to one payer without moving the headline figures', async () => {
    const user = userEvent.setup();
    open([charge({ insurance_portion: 300 })]);

    await user.click(screen.getByRole('button', { name: 'Insurer owes' }));

    // The totals are the clinic's position, not a total of whatever is
    // currently listed — they must not move when the list is filtered.
    expect(tile('Patients owe')).toContain('100');
    expect(screen.getByText('Crown')).toBeInTheDocument();
  });

  it('says so plainly when nothing is owed', () => {
    open([charge({ paid_amount: 400, status: 'paid' })]);
    expect(screen.getByText(/Nothing outstanding/i)).toBeInTheDocument();
  });

  it('opens the patient on their bills, not their overview', async () => {
    const user = userEvent.setup();
    // Pressing an unpaid bill and landing on Overview leaves the answer one
    // click further away than the question that was just asked.
    let seen = null;
    const Spy = () => {
      seen = useLocation();
      return <div>patient page</div>;
    };
    render(
      <MemoryRouter initialEntries={['/billing']}>
        <Routes>
          <Route path="/billing" element={<PendingBilling items={[charge()]} />} />
          <Route path="/patients/:id" element={<Spy />} />
        </Routes>
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /Open Omar Said/i }));

    expect(await screen.findByText('patient page')).toBeInTheDocument();
    expect(seen.pathname).toBe('/patients/3');
    expect(seen.state).toEqual({ tab: 'billing' });
  });
});
