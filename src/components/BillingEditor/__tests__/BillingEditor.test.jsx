/**
 * Money going in to a charge.
 *
 * The only check used to be that the description was not blank and the amount
 * was not empty, so a negative charge saved and a 1,000 discount on a 100
 * charge saved too — becoming a 0 charge that looked entirely deliberate,
 * because the shared rules floor a line at zero. validateAmount() existed the
 * whole time, with passing tests and no callers.
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import BillingEditor from '../BillingEditor';

const onSave = jest.fn();

const open = (props = {}) =>
  render(<BillingEditor open onClose={() => {}} onSave={onSave} {...props} />);

const amountField = () => screen.getByLabelText(/^amount/i);
const discountField = () => screen.getByLabelText(/^discount/i);
const saveButton = () => screen.getByRole('button', { name: /add charge|save changes/i });

beforeEach(() => jest.clearAllMocks());

describe('a sensible charge', () => {
  it('saves', async () => {
    const user = userEvent.setup();
    open();
    await user.type(screen.getByLabelText(/description/i), 'Crown');
    await user.type(amountField(), '320');
    await user.click(saveButton());

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ amount: 320 }));
  });

  it('saves with a discount smaller than the charge', async () => {
    const user = userEvent.setup();
    open();
    await user.type(screen.getByLabelText(/description/i), 'Crown');
    await user.type(amountField(), '320');
    await user.type(discountField(), '40');
    await user.click(saveButton());

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ amount: 320, discount: 40 }));
  });
});

describe('a charge that cannot be right', () => {
  it('refuses a negative amount, and says why', async () => {
    const user = userEvent.setup();
    open();
    await user.type(screen.getByLabelText(/description/i), 'Crown');
    await user.type(amountField(), '-50');

    expect(screen.getByText(/amount must be at least 0/i)).toBeInTheDocument();
    // Not clicked: the button is disabled, which is the point. Clicking it is
    // something the interface does not permit.
    expect(saveButton()).toBeDisabled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('refuses a discount larger than the charge', async () => {
    const user = userEvent.setup();
    open();
    await user.type(screen.getByLabelText(/description/i), 'Crown');
    await user.type(amountField(), '100');
    await user.type(discountField(), '1000');

    // Previously this saved silently as a £0 charge.
    expect(screen.getByText(/discount must be at most 100/i)).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });

  it('refuses an insurance share larger than the charge', async () => {
    const user = userEvent.setup();
    open();
    await user.type(screen.getByLabelText(/description/i), 'Crown');
    await user.type(amountField(), '100');
    await user.type(screen.getByLabelText(/insurance portion/i), '500');

    expect(screen.getByText(/insurance portion must be at most 100/i)).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });

  it('will not save with no amount at all', async () => {
    const user = userEvent.setup();
    open();
    await user.type(screen.getByLabelText(/description/i), 'Crown');
    expect(saveButton()).toBeDisabled();
  });

  it('will not save with no description', async () => {
    const user = userEvent.setup();
    open();
    await user.type(amountField(), '320');
    expect(saveButton()).toBeDisabled();
  });

  it('lets a corrected figure through again', async () => {
    const user = userEvent.setup();
    open();
    await user.type(screen.getByLabelText(/description/i), 'Crown');
    await user.type(amountField(), '-50');
    expect(saveButton()).toBeDisabled();

    await user.clear(amountField());
    await user.type(amountField(), '50');
    expect(saveButton()).toBeEnabled();
  });
});
