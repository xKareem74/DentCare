/**
 * Monthly Breakdown counts the insurer's money.
 *
 * It did not. The screen worked its own figures out and got three things
 * wrong: `billed` summed the raw amount so discounts were never taken off,
 * `collected` summed paid_amount which is the patient's money alone, and
 * `outstanding` subtracted the two — counting the insurer's share as money the
 * patient still owed.
 *
 * On an insured clinic that read low on takings and high on debt, every month,
 * with nothing on screen suggesting anything was wrong. It was the seventh
 * place in this codebase doing billing arithmetic by hand.
 */

import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import MonthlyBreakdown from '../MonthlyBreakdown';

const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-15`;
};

// One insured charge: £1,000 less £100 off, insurer covers £600 of the £900,
// so the patient owes £300. The patient has paid £120 and the insurer £200.
//   billed (net)        900
//   collected           320   (120 patient + 200 insurer)
//   patient still owes  180
//   insurer still owes  400
const INSURED = [
  {
    id: 1,
    patient_id: 3,
    patient_name: 'Omar Said',
    description: 'Implant',
    amount: 1000,
    discount: 100,
    insurance_portion: 600,
    paid_amount: 120,
    claim_paid_amount: 200,
    status: 'partial',
    service_date: thisMonth(),
  },
];

const renderBreakdown = (items) =>
  render(
    <MemoryRouter>
      <MonthlyBreakdown items={items} />
    </MemoryRouter>
  );

/** The summary card with this label, so the figure is read from the right one. */
const statValue = (label) => {
  const heading = screen.getByText(label);
  return within(heading.closest('.MuiCardContent-root')).getAllByText(/£/)[0].textContent;
};

describe('an insured month', () => {
  it('bills the charge net of its discount', () => {
    renderBreakdown(INSURED);
    // Was £1,000.00 — the discount was never taken off.
    expect(statValue('Total Billed (12mo)')).toBe('£900.00');
  });

  it('counts money from the insurer as collected', () => {
    renderBreakdown(INSURED);
    // Was £120.00: the insurer's £200 was simply missing.
    expect(statValue('Total Collected')).toBe('£320.00');
  });

  it('does not ask the patient for the insurer’s share', () => {
    renderBreakdown(INSURED);
    // Was £880.00 — the patient's £180 plus the insurer's £400, plus the
    // discount that had never been subtracted.
    expect(statValue('Patients Owe')).toBe('£180.00');
  });

  it('shows what the insurer still owes as its own figure', () => {
    renderBreakdown(INSURED);
    expect(statValue('Insurers Owe')).toBe('£400.00');
  });
});

describe('a clinic that takes no insurance', () => {
  const PLAIN = [
    {
      id: 2,
      patient_id: 4,
      patient_name: 'Nadia Farouk',
      description: 'Cleaning',
      amount: 200,
      discount: 0,
      insurance_portion: 0,
      paid_amount: 200,
      claim_paid_amount: 0,
      status: 'paid',
      service_date: thisMonth(),
    },
  ];

  it('is not given an insurer figure to read past', () => {
    renderBreakdown(PLAIN);
    expect(screen.queryByText('Insurers Owe')).not.toBeInTheDocument();
  });

  it('still totals correctly', () => {
    renderBreakdown(PLAIN);
    expect(statValue('Total Billed (12mo)')).toBe('£200.00');
    expect(statValue('Total Collected')).toBe('£200.00');
    expect(statValue('Patients Owe')).toBe('£0.00');
  });
});
