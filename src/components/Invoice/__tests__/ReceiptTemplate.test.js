/**
 * The receipt is the document that did not exist.
 *
 * The app could print an invoice — what is owed — and nothing to hand someone
 * who had just paid. These check the things a patient actually looks for on
 * the paper: how much, when, how, what for, who took it, and whether they are
 * now clear.
 */

import { generateReceiptHTML } from '../ReceiptTemplate';

const patient = {
  id: 7,
  first_name: 'Sara',
  last_name: 'Ahmed',
  patient_code: 'PT-0007',
};

// £280 net after discount, £50 of it paid in cash.
const charge = {
  id: 91,
  description: 'Crown — upper left 6',
  amount: 320,
  discount: 40,
  insurance_portion: 0,
  paid_amount: 50,
  status: 'partial',
};

const payment = {
  id: 400,
  billing_id: 91,
  amount: 50,
  paid_at: '2026-09-11',
  method: 'cash',
  reference: 'TILL-0042',
  payer: 'patient',
  taken_by: 'Sara at reception',
};

const clinicInfo = { name: 'Test Dental', phone: '555-1234', email: 'info@test.dental' };

describe('a receipt for money taken', () => {
  const html = () => generateReceiptHTML(patient, payment, charge, 'RCT-2026-0001', clinicInfo);

  it('leads with the amount that changed hands', () => {
    expect(html()).toContain('Amount received');
    expect(html()).toContain('£50.00');
  });

  it('says when, how and against what', () => {
    const out = html();
    expect(out).toContain('11 September 2026');
    expect(out).toContain('Cash');
    expect(out).toContain('TILL-0042');
    expect(out).toContain('Crown — upper left 6');
  });

  it('names who took the money', () => {
    expect(html()).toContain('Sara at reception');
  });

  it('carries its own number, separate from any invoice', () => {
    expect(html()).toContain('RCT-2026-0001');
  });

  it('answers "am I clear now?" without a trip back to the desk', () => {
    // £280 net, £50 paid, so £230 still owed.
    expect(html()).toContain('£230.00');
    expect(html()).toContain('remains outstanding');
  });

  it('says so plainly when the charge is settled', () => {
    const settled = { ...charge, paid_amount: 280, status: 'paid' };
    const out = generateReceiptHTML(patient, payment, settled, 'RCT-2026-0002', clinicInfo);
    expect(out).toContain('settled in full');
    expect(out).not.toContain('remains outstanding');
  });

  it('leaves out details that were never recorded', () => {
    const bare = { id: 401, amount: 20, paid_at: '2026-09-11' };
    const out = generateReceiptHTML(patient, bare, null, null, clinicInfo);
    expect(out).toContain('£20.00');
    // No method, no reference, no charge, no number — and no empty rows
    // captioning nothing.
    expect(out).not.toContain('Reference');
    expect(out).not.toContain('Method');
    expect(out).not.toContain('RCT-');
    expect(out).not.toContain('remains outstanding');
  });

  it('escapes free text typed by staff', () => {
    const nasty = { ...payment, notes: '<script>alert(1)</script>' };
    const out = generateReceiptHTML(patient, nasty, charge, null, clinicInfo);
    expect(out).not.toContain('<script>');
    expect(out).toContain('&lt;script&gt;');
  });
});

describe('a receipt for money given back', () => {
  const refund = { ...payment, id: 401, kind: 'refund', amount: 50 };
  const out = () => generateReceiptHTML(patient, refund, charge, 'RCT-2026-0003', clinicInfo);

  it('does not pass itself off as a payment', () => {
    expect(out()).toContain('REFUND RECEIPT');
    expect(out()).toContain('Amount refunded');
    expect(out()).not.toContain('Amount received');
  });
});
