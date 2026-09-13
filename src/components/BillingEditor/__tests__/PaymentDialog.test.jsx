/**
 * Two boxes that add up to the bill, and a button that appears whenever
 * anyone owes.
 *
 * The reported symptom: record part of an insurance payment, and there is no
 * way to record the rest. The cause was not the money — the database clamps and
 * accepts a second payment quite happily — it was the word "paid". A bill's
 * status only ever meant *the patient is square*, and both screens hid the
 * Record payment button behind it. A charge fully covered by insurance has a
 * patient share of zero, so it read as paid from the moment it was raised.
 *
 * The dialog then asked the same question three times: a coverage box that
 * rewrote the amount, a payer dropdown that rewrote it again, and one amount
 * box for two different debts. Now there are two boxes, they fill each other
 * in, and what is in a box is money that arrived.
 *
 * The one asymmetry worth knowing: an *empty* insurer box means "nothing from
 * them right now", so it leaves the charge's split alone. Without that,
 * recording the patient's share while a claim is outstanding would quietly
 * slide the insurer's share onto the patient's bill.
 */

import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PaymentDialog, { previewSplit } from '../PaymentDialog';
import { anythingOwed } from '../../../../public/billing-math';

const charge = (over = {}) => ({
  id: 10,
  patient_id: 3,
  patient_name: 'Omar Said',
  description: 'Crown',
  amount: 400,
  discount: 0,
  insurance_portion: 0,
  patient_portion: 400,
  paid_amount: 0,
  claim_paid_amount: 0,
  status: 'unpaid',
  ...over,
});

let recorded;
let updated;

beforeEach(() => {
  recorded = [];
  updated = [];
  const db = window.electronAPI.database;
  db.recordPayment = jest.fn(async (id, payment) => {
    recorded.push({ id, ...payment });
    return { accepted: payment.amount };
  });
  db.updateBillingItem = jest.fn(async (id, fields) => {
    updated.push({ id, ...fields });
  });
  db.getPatientById = jest.fn().mockResolvedValue({ id: 3, insurer_name: 'AXA' });
});

const open = (item, props = {}) =>
  render(
    <PaymentDialog
      open
      item={item}
      onClose={jest.fn()}
      onRecorded={jest.fn()}
      patientInsurance={{ insurer_name: 'AXA', coverage_percent: 0 }}
      {...props}
    />
  );

const patientBox = () => screen.findByLabelText(/amount patient/i);
const insurerBox = () => screen.findByLabelText(/amount axa/i);
const record = () => screen.getByRole('button', { name: /record payment/i });

/** Replace a box's contents, the way a person retyping a figure would. */
const retype = async (user, box, value) => {
  await user.clear(box);
  if (value !== '') await user.type(box, value);
};

describe('the button that opens this dialog', () => {
  it('is offered while the insurer still owes, though the patient is square', () => {
    // The reported bug at its root: the screens asked status === 'paid', and a
    // fully insured charge says "paid" from the moment it exists.
    expect(anythingOwed(charge({ insurance_portion: 400, claim_paid_amount: 200 }))).toBe(true);
  });

  it('is gone once both have paid', () => {
    expect(anythingOwed(charge({ insurance_portion: 400, claim_paid_amount: 400 }))).toBe(false);
    expect(anythingOwed(charge({ paid_amount: 400 }))).toBe(false);
  });
});

describe('what each side still owes', () => {
  it('splits the charge by the coverage given', () => {
    const split = previewSplit(charge(), '300');
    expect(split.patientOwes).toBe(100);
    expect(split.insurerOwes).toBe(300);
  });

  it('takes the discount off first', () => {
    const split = previewSplit(charge({ discount: 40 }), '300');
    expect(split.net).toBe(360);
    expect(split.patientOwes).toBe(60);
  });

  it('subtracts what has already been paid on each side', () => {
    const split = previewSplit(charge({ paid_amount: 40, claim_paid_amount: 100 }), '300');
    expect(split.patientOwes).toBe(60);
    expect(split.insurerOwes).toBe(200);
  });

  it('will not push coverage below money the insurer already sent', () => {
    // Otherwise that payment is stranded outside every total.
    expect(previewSplit(charge({ claim_paid_amount: 250 }), '100').coverage).toBe(250);
  });
});

describe('the two boxes', () => {
  it('start split the way the charge is split', async () => {
    open(charge({ insurance_portion: 300, patient_portion: 100 }));
    expect(await patientBox()).toHaveValue(100);
    expect(await insurerBox()).toHaveValue(300);
  });

  it('fill each other in, so the two always add up to the bill', async () => {
    const user = userEvent.setup();
    open(charge());
    await retype(user, await patientBox(), '150');
    expect(await insurerBox()).toHaveValue(250);
  });

  it('work the same way round', async () => {
    const user = userEvent.setup();
    open(charge());
    await retype(user, await insurerBox(), '320');
    expect(await patientBox()).toHaveValue(80);
  });

  it('offers insurance as the method for insurer money, without being asked', async () => {
    open(charge());
    expect(await screen.findByLabelText(/method axa/i)).toHaveValue('insurance');
    expect(screen.getByLabelText(/method patient/i)).toHaveValue('cash');
  });
});

describe('recording money', () => {
  it('records both sides at once, each keeping its own method', async () => {
    const user = userEvent.setup();
    open(charge());
    await retype(user, await patientBox(), '100');

    await user.click(record());

    await waitFor(() => expect(recorded).toHaveLength(2));
    expect(recorded.find((p) => p.payer === 'patient')).toMatchObject({
      amount: 100,
      method: 'cash',
    });
    expect(recorded.find((p) => p.payer === 'insurer')).toMatchObject({
      amount: 300,
      method: 'insurance',
    });
  });

  it('splits the charge to match what was typed', async () => {
    const user = userEvent.setup();
    open(charge());
    await retype(user, await patientBox(), '100');

    await user.click(record());

    await waitFor(() => expect(updated).toHaveLength(1));
    expect(updated[0]).toMatchObject({ insurance_portion: 300, patient_portion: 100 });
  });

  it('takes only the patient’s money when the claim has not arrived', async () => {
    const user = userEvent.setup();
    open(charge({ insurance_portion: 300, patient_portion: 100 }));
    await retype(user, await insurerBox(), '');

    await user.click(record());

    await waitFor(() => expect(recorded).toHaveLength(1));
    expect(recorded[0]).toMatchObject({ amount: 100, payer: 'patient' });
  });

  it('leaves the insurer’s share alone when their box is emptied', async () => {
    const user = userEvent.setup();
    open(charge({ insurance_portion: 300, patient_portion: 100 }));
    await retype(user, await insurerBox(), '');

    await user.click(record());

    // The trap this avoids: treating an empty box as "they cover nothing" would
    // move £300 of an outstanding claim onto the patient's bill.
    await waitFor(() => expect(recorded).toHaveLength(1));
    expect(updated).toHaveLength(0);
  });

  it('lets the patient pay the whole thing after all', async () => {
    const user = userEvent.setup();
    open(charge({ insurance_portion: 300, patient_portion: 100 }));
    await retype(user, await patientBox(), '400');

    await user.click(record());

    await waitFor(() => expect(updated).toHaveLength(1));
    expect(updated[0]).toMatchObject({ insurance_portion: 0 });
    expect(recorded).toEqual([expect.objectContaining({ amount: 400, payer: 'patient' })]);
  });

  it('records the rest of a part-paid claim', async () => {
    const user = userEvent.setup();
    // The case that had no button at all: £400 fully insured, £150 received.
    open(charge({ insurance_portion: 400, patient_portion: 0, claim_paid_amount: 150 }));
    expect(await insurerBox()).toHaveValue(250);

    await user.click(record());

    await waitFor(() => expect(recorded).toHaveLength(1));
    expect(recorded[0]).toMatchObject({ amount: 250, payer: 'insurer' });
  });

  it('will not record anything when both boxes are empty', async () => {
    const user = userEvent.setup();
    open(charge());
    await retype(user, await patientBox(), '');
    await retype(user, await insurerBox(), '');
    expect(record()).toBeDisabled();
  });
});
