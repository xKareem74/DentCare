/**
 * One form for treatment, and money that is never a side effect.
 *
 * There were two dialogs asking for the same six things. "Add Treatment Step"
 * raised no charge; "Record Procedure" billed the patient the moment you
 * pressed save — no tick box, no confirmation, and the first anyone knew of it
 * was a snackbar saying it had happened.
 *
 * That also left a silent double-charge open: a filling on the plan, the
 * appointment completed and charged, then the same work logged here — two
 * charges for one crown, with nothing on screen objecting.
 */

import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TreatmentEditor, { findMatchingStep, teethList } from '../TreatmentEditor';

const PROCEDURES = [
  { id: 1, code: 'D2391', name: 'Composite filling', category: 'Restorative', cost: 350 },
  { id: 2, code: 'D2740', name: 'Crown', category: 'Restorative', cost: 900 },
];

const onSave = jest.fn();
const onCompleteStepInstead = jest.fn();

const open = (props = {}) =>
  render(
    <TreatmentEditor
      open
      procedures={PROCEDURES}
      priceFor={(p) => p.cost}
      onClose={jest.fn()}
      onSave={onSave}
      onCompleteStepInstead={onCompleteStepInstead}
      {...props}
    />
  );

/** Pick a procedure from the autocomplete. */
const pickProcedure = async (user, label) => {
  await user.click(screen.getByLabelText(/procedure$/i));
  await user.click(await screen.findByText(label));
};

beforeEach(() => jest.clearAllMocks());

describe('the two dialogs are one', () => {
  it('opens as a plan by default', () => {
    open();
    expect(screen.getByText('Plan treatment')).toBeInTheDocument();
    // getAllBy: MUI renders the label twice, as a <label> and as the fieldset
    // legend that cuts the notch in the border.
    expect(screen.getAllByLabelText(/planned date/i).length).toBeGreaterThan(0);
  });

  it('opens as completed work when asked', () => {
    open({ initialMode: 'done' });
    expect(screen.getByText('Log completed work')).toBeInTheDocument();
    // The one field that genuinely differs: what the date means.
    expect(screen.getAllByLabelText(/date performed/i).length).toBeGreaterThan(0);
  });

  it('switches between the two without losing what was typed', async () => {
    const user = userEvent.setup();
    open();
    await pickProcedure(user, /Composite filling/);

    await user.click(screen.getByRole('button', { name: /already done/i }));

    expect(screen.getByLabelText(/procedure code/i)).toHaveValue('D2391');
    expect(screen.getByLabelText(/^cost/i)).toHaveValue(350);
  });

  it('saves planned work as a step, with no charge', async () => {
    const user = userEvent.setup();
    open();
    await pickProcedure(user, /Crown/);
    await user.click(screen.getByRole('button', { name: /add to plan/i }));

    const [data, charge] = onSave.mock.calls[0];
    expect(data.type).toBe('step');
    expect(charge.addCharge).toBe(false);
  });
});

describe('charging is asked for, never assumed', () => {
  it('offers no charge box on planned work', () => {
    open();
    expect(screen.queryByText(/also add a charge/i)).not.toBeInTheDocument();
  });

  it('leaves the charge off by default on completed work', () => {
    open({ initialMode: 'done' });
    // "Record Procedure" used to bill on save with no way to decline.
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect(screen.getByText(/no charge will be raised/i)).toBeInTheDocument();
  });

  it('saves without a charge when the box is untouched', async () => {
    const user = userEvent.setup();
    open({ initialMode: 'done' });
    await pickProcedure(user, /Crown/);
    await user.click(screen.getByRole('button', { name: /log work/i }));

    const [data, charge] = onSave.mock.calls[0];
    expect(data.type).toBe('procedure');
    expect(charge.addCharge).toBe(false);
  });

  it('offers the cost just typed when the box is ticked', async () => {
    const user = userEvent.setup();
    open({ initialMode: 'done' });
    await pickProcedure(user, /Crown/);
    await user.click(screen.getByRole('checkbox'));

    // Taken from this form, seconds ago — not a figure stored months back,
    // which is the version that went stale on appointments.
    expect(screen.getByLabelText(/amount/i)).toHaveValue(900);
  });

  it('passes the charge through when asked for', async () => {
    const user = userEvent.setup();
    open({ initialMode: 'done' });
    await pickProcedure(user, /Crown/);
    await user.click(screen.getByRole('checkbox'));
    await user.clear(screen.getByLabelText(/amount/i));
    await user.type(screen.getByLabelText(/amount/i), '750');
    await user.click(screen.getByRole('button', { name: /log work/i }));

    expect(onSave.mock.calls[0][1]).toEqual({ addCharge: true, chargeAmount: 750 });
  });

  it('will not save a charge of nothing', async () => {
    const user = userEvent.setup();
    open({ initialMode: 'done' });
    await pickProcedure(user, /Crown/);
    await user.click(screen.getByRole('checkbox'));
    await user.clear(screen.getByLabelText(/amount/i));

    expect(screen.getByRole('button', { name: /log work/i })).toBeDisabled();
  });
});

describe('work that is already on the plan', () => {
  const PENDING = [
    {
      id: 5,
      type: 'step',
      status: 'pending',
      procedure_code: 'D2391',
      procedure_name: 'Composite filling',
      teeth: '16, 17',
    },
  ];

  it('warns before logging it a second time', async () => {
    const user = userEvent.setup();
    open({ initialMode: 'done', pendingSteps: PENDING });
    await pickProcedure(user, /Composite filling/);

    expect(await screen.findByText(/already on the treatment plan/i)).toBeInTheDocument();
  });

  it('offers to complete the planned step instead', async () => {
    const user = userEvent.setup();
    open({ initialMode: 'done', pendingSteps: PENDING });
    await pickProcedure(user, /Composite filling/);
    await user.click(await screen.findByRole('button', { name: /complete it/i }));

    expect(onCompleteStepInstead).toHaveBeenCalledWith(expect.objectContaining({ id: 5 }));
  });

  it('says nothing when planning, where a repeat is normal', async () => {
    const user = userEvent.setup();
    open({ initialMode: 'planned', pendingSteps: PENDING });
    await pickProcedure(user, /Composite filling/);

    await waitFor(() =>
      expect(screen.queryByText(/already on the treatment plan/i)).not.toBeInTheDocument()
    );
  });

  it('says nothing about a different procedure', async () => {
    const user = userEvent.setup();
    open({ initialMode: 'done', pendingSteps: PENDING });
    await pickProcedure(user, /Crown/);

    await waitFor(() =>
      expect(screen.queryByText(/already on the treatment plan/i)).not.toBeInTheDocument()
    );
  });
});

describe('matching the same work', () => {
  const step = (over) => ({ status: 'pending', procedure_code: 'D2391', teeth: '16, 17', ...over });

  it('matches on procedure and an overlapping tooth', () => {
    expect(findMatchingStep([step()], { procedure_code: 'D2391', teeth: '17' })).toBeTruthy();
  });

  it('does not match a different tooth', () => {
    expect(findMatchingStep([step()], { procedure_code: 'D2391', teeth: '24' })).toBeNull();
  });

  it('does not match a different procedure on the same tooth', () => {
    expect(findMatchingStep([step()], { procedure_code: 'D2740', teeth: '16' })).toBeNull();
  });

  it('ignores steps already finished or cancelled', () => {
    expect(
      findMatchingStep([step({ status: 'completed' })], { procedure_code: 'D2391', teeth: '16' })
    ).toBeNull();
    expect(
      findMatchingStep([step({ status: 'cancelled' })], { procedure_code: 'D2391', teeth: '16' })
    ).toBeNull();
  });

  it('matches by name when there is no code', () => {
    const named = [{ status: 'pending', procedure_name: 'Scale and polish', teeth: '' }];
    expect(findMatchingStep(named, { procedure_name: 'scale and polish', teeth: '' })).toBeTruthy();
  });

  it('matches nothing when the form is empty', () => {
    expect(findMatchingStep([step()], {})).toBeNull();
  });

  it('reads teeth as a list, however they were typed', () => {
    expect(teethList(' 16 , 17 ,, ')).toEqual(['16', '17']);
    expect(teethList(null)).toEqual([]);
  });
});
