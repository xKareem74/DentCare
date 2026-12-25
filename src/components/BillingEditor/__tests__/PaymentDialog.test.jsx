/**
 * Recording money, in whatever amounts it actually arrives.
 *
 * Two bugs and a design, in order.
 *
 * The button first: a bill's status only ever meant *the patient is square*,
 * and both billing screens hid Record payment behind it. A charge fully covered
 * by insurance has a patient share of zero, so it read as paid from the moment
 * it was raised — no way to record the claim when it came, no way to record the
 * rest of one part paid. The database was always willing; the button was not
 * there.
 *
 * Then the form. There are three numbers here — how the charge divides, what
 * the patient hands over now, what the insurer sends later — and every attempt
 * to express them in two controls failed the same way. Wiring the two amount
 * boxes together (what one side is not paying, the other is) is only true when
 * both settle in full at the same moment: £50 from the patient concluded the
 * insurer was sending the other £350. Partial payments are most of the reason
 * this dialog exists.
 *
 * So the split is one field behind a tick box, and the two payment boxes are
 * independent. These tests exist mostly to keep them independent.
 */

import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PaymentDialog, { previewSplit } from '../PaymentDialog';
import { anythingOwed } from '../../../../public/billing-math';

let mockPermissions;
jest.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ hasPermission: (p) => mockPermissions.includes(p) }),
}));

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
  mockPermissions = ['manage_billing', 'take_payments'];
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
const insuranceTick = () => screen.getByRole('checkbox', { name: /covered by insurance/i });
const record = () => screen.getByRole('button', { name: /record payment/i });

/** Replace a box's contents, the way a person retyping a figure would. */
const retype = async (user, box, value) => {
  await user.clear(box);
  if (value !== '') await user.type(box, value);
};

describe('the button that opens this dialog', () => {
  it('is offered while the insurer still owes, though the patient is square', () => {
    expect(anythingOwed(charge({ insurance_portion: 400, claim_paid_amount: 200 }))).toBe(true);
  });

  it('is gone once both have paid', () => {
    expect(anythingOwed(charge({ insurance_portion: 400, claim_paid_amount: 400 }))).toBe(false);
    expect(anythingOwed(charge({ paid_amount: 400 }))).toBe(false);
  });
});

describe('how the charge divides', () => {
  it('splits by the coverage given', () => {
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
    expect(previewSplit(charge({ claim_paid_amount: 250 }), '100').coverage).toBe(250);
  });
});

describe('the insurance tick box', () => {
  it('is off for an ordinary charge, and hides the insurer entirely', async () => {
    open(charge());
    await waitFor(() => expect(insuranceTick()).not.toBeChecked());
    expect(screen.queryByLabelText(/amount axa/i)).not.toBeInTheDocument();
  });

  it('is on when the charge already has a split', async () => {
    open(charge({ insurance_portion: 300, patient_portion: 100 }));
    await waitFor(() => expect(insuranceTick()).toBeChecked());
    expect(await insurerBox()).toBeInTheDocument();
  });

  it('reveals the insurer when ticked', async () => {
    const user = userEvent.setup();
    open(charge());
    await user.click(insuranceTick());
    expect(await insurerBox()).toBeInTheDocument();
  });

  it('cannot be turned off once an insurer has paid on the charge', async () => {
    // Unticking would drop coverage to zero and strand that payment.
    open(charge({ insurance_portion: 400, claim_paid_amount: 150 }));
    await waitFor(() => expect(insuranceTick()).toBeChecked());
    expect(insuranceTick()).toBeDisabled();
  });
});

describe('the two payment boxes are independent', () => {
  it('leaves the insurer alone when the patient pays part of their share', async () => {
    const user = userEvent.setup();
    open(charge({ insurance_portion: 300, patient_portion: 100 }));
    await retype(user, await patientBox(), '50');

    // The bug this replaced: £50 here filled the insurer's box with £350.
    expect(await insurerBox()).toHaveValue(null);
  });

  it('leaves the patient alone when part of a claim arrives', async () => {
    const user = userEvent.setup();
    open(charge({ insurance_portion: 300, patient_portion: 100 }));
    await retype(user, await insurerBox(), '120');

    expect(await patientBox()).toHaveValue(100);
  });

  it('records a part payment as exactly that', async () => {
    const user = userEvent.setup();
    open(charge({ insurance_portion: 300, patient_portion: 100 }));
    await retype(user, await patientBox(), '50');

    await user.click(record());

    await waitFor(() => expect(recorded).toHaveLength(1));
    expect(recorded[0]).toMatchObject({ amount: 50, payer: 'patient' });
  });

  it('records part of a claim without touching the patient', async () => {
    const user = userEvent.setup();
    open(charge({ insurance_portion: 300, patient_portion: 100 }));
    await retype(user, await patientBox(), '');
    await retype(user, await insurerBox(), '120');

    await user.click(record());

    await waitFor(() => expect(recorded).toHaveLength(1));
    expect(recorded[0]).toMatchObject({ amount: 120, payer: 'insurer' });
  });
});

describe('what the dialog opens with', () => {
  it('fills the patient’s box with what they owe, and leaves the insurer empty', async () => {
    open(charge({ insurance_portion: 300, patient_portion: 100 }));
    expect(await patientBox()).toHaveValue(100);
    expect(await insurerBox()).toHaveValue(null);
  });

  it('takes only the patient’s money when nothing else is typed', async () => {
    const user = userEvent.setup();
    open(charge({ insurance_portion: 300, patient_portion: 100 }));

    await user.click(record());

    await waitFor(() => expect(recorded).toHaveLength(1));
    expect(recorded[0]).toMatchObject({ amount: 100, payer: 'patient' });
  });

  it('fills a box with the whole balance when asked', async () => {
    const user = userEvent.setup();
    open(charge({ insurance_portion: 300, patient_portion: 100 }));

    const buttons = await screen.findAllByRole('button', { name: /all of it/i });
    await user.click(buttons[buttons.length - 1]);

    expect(await insurerBox()).toHaveValue(300);
  });

  it('offers insurance as the method for insurer money, without being asked', async () => {
    open(charge({ insurance_portion: 300 }));
    expect(await screen.findByLabelText(/method axa/i)).toHaveValue('insurance');
    expect(screen.getByLabelText(/method patient/i)).toHaveValue('cash');
  });
});

describe('recording', () => {
  it('takes both sides at once when both are filled in', async () => {
    const user = userEvent.setup();
    open(charge({ insurance_portion: 300, patient_portion: 100 }));
    await retype(user, await insurerBox(), '300');

    await user.click(record());

    await waitFor(() => expect(recorded).toHaveLength(2));
    expect(recorded.find((p) => p.payer === 'patient')).toMatchObject({ amount: 100 });
    expect(recorded.find((p) => p.payer === 'insurer')).toMatchObject({
      amount: 300,
      method: 'insurance',
    });
  });

  it('takes the coverage from the payment, so the figure is typed once', async () => {
    const user = userEvent.setup();
    open(charge());
    await user.click(insuranceTick());
    // No separate coverage field touched: an insurer paying £300 is proof they
    // were covering £300. Typing it twice was the complaint.
    await retype(user, await insurerBox(), '300');

    await user.click(record());

    await waitFor(() => expect(updated).toHaveLength(1));
    expect(updated[0]).toMatchObject({ insurance_portion: 300, patient_portion: 100 });
  });

  it('lets the coverage be set higher than the payment, for a part-paid claim', async () => {
    const user = userEvent.setup();
    open(charge());
    await user.click(insuranceTick());
    await retype(user, await insurerBox(), '120');

    await user.click(screen.getByRole('button', { name: /change/i }));
    await retype(user, screen.getByLabelText(/axa covers, in total/i), '300');

    await user.click(record());

    await waitFor(() => expect(updated).toHaveLength(1));
    // £300 covered, £120 of it received: the other £180 stays owed by AXA
    // rather than landing on the patient.
    expect(updated[0]).toMatchObject({ insurance_portion: 300, patient_portion: 100 });
    expect(recorded.find((p) => p.payer === 'insurer')).toMatchObject({ amount: 120 });
  });

  it('will not let the coverage drop below what a payment already proves', async () => {
    const user = userEvent.setup();
    open(charge());
    await user.click(insuranceTick());
    await retype(user, await insurerBox(), '300');

    await user.click(screen.getByRole('button', { name: /change/i }));
    await retype(user, screen.getByLabelText(/axa covers, in total/i), '50');

    await user.click(record());

    await waitFor(() => expect(updated).toHaveLength(1));
    expect(updated[0]).toMatchObject({ insurance_portion: 300 });
  });

  it('says so rather than silently taking less than was typed', async () => {
    const user = userEvent.setup();
    open(charge());
    await retype(user, await patientBox(), '900');
    expect(await screen.findByText(/Only .*400.* is owed/)).toBeInTheDocument();
  });

  it('will not record anything when both boxes are empty', async () => {
    const user = userEvent.setup();
    open(charge());
    await retype(user, await patientBox(), '');
    expect(record()).toBeDisabled();
  });

  it('records the rest of a part-paid claim', async () => {
    const user = userEvent.setup();
    // The case that had no button at all: £400 fully insured, £150 received.
    open(charge({ insurance_portion: 400, patient_portion: 0, claim_paid_amount: 150 }));
    await retype(user, await insurerBox(), '250');

    await user.click(record());

    await waitFor(() => expect(recorded).toHaveLength(1));
    expect(recorded[0]).toMatchObject({ amount: 250, payer: 'insurer' });
  });
});

/** Reception takes the money. Who owes what was settled when it was charged. */
describe('someone who may take payments but not change bills', () => {
  beforeEach(() => {
    mockPermissions = ['take_payments'];
  });

  it('takes the patient’s money without touching the charge, whatever their policy says', async () => {
    open(charge(), { patientInsurance: { insurer_name: 'AXA', coverage_percent: 80 } });
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Record payment' }));
    await waitFor(() => expect(recorded).toHaveLength(1));
    expect(recorded[0]).toMatchObject({ amount: 400, payer: 'patient' });
    expect(updated).toEqual([]);
  });

  it('can record a claim that arrives, up to the share already agreed', async () => {
    open(charge({ insurance_portion: 300, patient_portion: 100, paid_amount: 100 }));
    expect(screen.queryByRole('button', { name: 'change' })).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Amount axa'), '300');
    await userEvent.click(screen.getByRole('button', { name: 'Record payment' }));
    await waitFor(() => expect(recorded).toHaveLength(1));
    expect(recorded[0]).toMatchObject({ amount: 300, payer: 'insurer' });
    expect(updated).toEqual([]);
  });
});
