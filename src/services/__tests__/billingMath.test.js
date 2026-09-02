import {
  netAmount,
  collected,
  outstanding,
  statusFor,
  applyPayment,
  totalOutstanding,
  totalCollected,
  totalBilled,
} from '../../../public/billing-math';

// The arithmetic three screens used to disagree about. Pure, so it is cheap to
// pin down exactly.
describe('billing math', () => {
  describe('netAmount', () => {
    it('subtracts the discount', () => {
      expect(netAmount({ amount: 500, discount: 50 })).toBe(450);
    });
    it('treats a missing discount as zero', () => {
      expect(netAmount({ amount: 500 })).toBe(500);
    });
    it('never goes negative when a discount exceeds the charge', () => {
      expect(netAmount({ amount: 100, discount: 250 })).toBe(0);
    });
    it('copes with strings from form fields', () => {
      expect(netAmount({ amount: '500.50', discount: '0.50' })).toBe(500);
    });
    it('treats unparseable values as zero', () => {
      expect(netAmount({ amount: 'abc', discount: null })).toBe(0);
    });
  });

  describe('outstanding', () => {
    it('is the net charge less what was paid', () => {
      expect(outstanding({ amount: 500, discount: 50, paid_amount: 200 })).toBe(250);
    });

    // FIN-3: the bug that meant a discounted invoice could never be settled.
    it('reaches zero when the discounted amount is paid in full', () => {
      expect(outstanding({ amount: 500, discount: 50, paid_amount: 450 })).toBe(0);
    });

    it('never goes negative on an overpaid line', () => {
      expect(outstanding({ amount: 100, paid_amount: 250 })).toBe(0);
    });

    it('is the full amount when nothing is paid', () => {
      expect(outstanding({ amount: 320 })).toBe(320);
    });
  });

  describe('collected', () => {
    // FIN-2: partial payments used to count as nothing at all.
    it('counts a partial payment', () => {
      expect(collected({ amount: 1000, paid_amount: 900 })).toBe(900);
    });
    it('does not count more than the line is worth', () => {
      expect(collected({ amount: 100, paid_amount: 250 })).toBe(100);
    });
    it('respects the discount when capping', () => {
      expect(collected({ amount: 500, discount: 100, paid_amount: 500 })).toBe(400);
    });
  });

  describe('statusFor', () => {
    it('is unpaid when nothing has been received', () => {
      expect(statusFor({ amount: 200 })).toBe('unpaid');
    });
    it('is partial part-way through', () => {
      expect(statusFor({ amount: 200, paid_amount: 50 })).toBe('partial');
    });
    it('is paid once the net is covered', () => {
      expect(statusFor({ amount: 200, discount: 50, paid_amount: 150 })).toBe('paid');
    });
    it('treats a fully discounted line as paid', () => {
      expect(statusFor({ amount: 200, discount: 200 })).toBe('paid');
    });
  });

  describe('applyPayment', () => {
    it('accepts a payment within the balance', () => {
      expect(applyPayment({ amount: 300, paid_amount: 100 }, 50)).toEqual({
        accepted: 50,
        paid_amount: 150,
        status: 'partial',
      });
    });

    it('settles the line when the balance is paid off', () => {
      expect(applyPayment({ amount: 300, paid_amount: 100 }, 200)).toEqual({
        accepted: 200,
        paid_amount: 300,
        status: 'paid',
      });
    });

    // FIN-4: this used to be an unguarded `paid_amount = paid_amount + ?`.
    it('clamps a payment larger than the balance', () => {
      expect(applyPayment({ amount: 300 }, 1000)).toEqual({
        accepted: 300,
        paid_amount: 300,
        status: 'paid',
      });
    });

    it('is idempotent, so a double-clicked payment cannot post twice', () => {
      const item = { amount: 300, paid_amount: 0 };
      const first = applyPayment(item, 300);
      const second = applyPayment({ ...item, paid_amount: first.paid_amount }, 300);
      expect(first.paid_amount).toBe(300);
      expect(second.accepted).toBe(0);
      expect(second.paid_amount).toBe(300);
    });

    it('ignores a negative payment', () => {
      expect(applyPayment({ amount: 300 }, -50).accepted).toBe(0);
    });

    it('accounts for the discount when clamping', () => {
      expect(applyPayment({ amount: 500, discount: 100 }, 500).accepted).toBe(400);
    });
  });

  describe('totals', () => {
    // FIN-1: the three screens disagreed on exactly this set of rows.
    const items = [
      { amount: 500, discount: 50, paid_amount: 450, status: 'paid' },
      { amount: 1000, paid_amount: 900, status: 'partial' },
      { amount: 200, paid_amount: 0, status: 'unpaid' },
      { amount: 100, discount: 100, paid_amount: 0, status: 'unpaid' },
    ];

    it('bills the net value', () => {
      expect(totalBilled(items)).toBe(1650);
    });
    it('collects what was actually received', () => {
      expect(totalCollected(items)).toBe(1350);
    });
    it('leaves only the genuine shortfall outstanding', () => {
      expect(totalOutstanding(items)).toBe(300);
    });
    it('balances: billed = collected + outstanding', () => {
      expect(totalCollected(items) + totalOutstanding(items)).toBe(totalBilled(items));
    });
    it('handles an empty ledger', () => {
      expect(totalOutstanding([])).toBe(0);
      expect(totalOutstanding(undefined)).toBe(0);
    });
  });
});
