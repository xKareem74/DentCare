/**
 * The single definition of what a patient owes.
 *
 * Three screens each carried their own version of this arithmetic and all
 * three disagreed: the Dashboard summed `amount` of unpaid rows and ignored
 * every payment received, Reports counted only fully-paid rows at their full
 * amount so partial payments were invisible, and GlobalBilling was closest but
 * still ignored discounts. A discounted invoice could therefore never reach a
 * zero balance.
 *
 * Lives in public/ because electron-builder only packages `public/**`, so both
 * database-main.js and the renderer can use it.
 *
 * Two representations of the same rules:
 *   - the JS functions, for rows already loaded into the renderer
 *   - the SQL_* fragments, for aggregates that must not pull every row
 * scripts/verify-db.js checks the two agree on real data, because a silent
 * divergence here is exactly the bug this module exists to prevent.
 */

const num = (value) => {
  const parsed = parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

/** Charge less discount: what this line is actually worth. */
function netAmount(item) {
  return Math.max(0, num(item.amount) - num(item.discount));
}

/** Money received against this line, never counted above its net value. */
function collected(item) {
  return Math.min(num(item.paid_amount), netAmount(item));
}

/** Still owed on this line. Never negative. */
function outstanding(item) {
  return Math.max(0, netAmount(item) - num(item.paid_amount));
}

/**
 * Status derived from the numbers rather than chosen by the caller, so a row
 * cannot claim to be unpaid while fully settled. A zero-value line (fully
 * discounted) counts as paid.
 */
function statusFor(item) {
  const net = netAmount(item);
  const paid = num(item.paid_amount);
  if (net <= 0 || paid >= net) return 'paid';
  if (paid > 0) return 'partial';
  return 'unpaid';
}

/**
 * Work out the effect of a payment without applying it.
 *
 * Clamped to what is still owed, so a double-submitted payment cannot push a
 * line into credit — the second one is simply accepted as 0.
 *
 * @returns {{accepted:number, paid_amount:number, status:string}}
 */
function applyPayment(item, requested) {
  const accepted = Math.max(0, Math.min(num(requested), outstanding(item)));
  const paid_amount = num(item.paid_amount) + accepted;
  return { accepted, paid_amount, status: statusFor({ ...item, paid_amount }) };
}

/** Sum of outstanding across rows already in memory. */
function totalOutstanding(items) {
  return (items || []).reduce((sum, item) => sum + outstanding(item), 0);
}

/** Sum of money actually received across rows already in memory. */
function totalCollected(items) {
  return (items || []).reduce((sum, item) => sum + collected(item), 0);
}

/** Sum of net charge value across rows already in memory. */
function totalBilled(items) {
  return (items || []).reduce((sum, item) => sum + netAmount(item), 0);
}

// --- SQL mirrors --------------------------------------------------------
// MAX/MIN with two arguments are SQLite's scalar forms, so these compose
// inside SUM() correctly.
const SQL_NET = 'MAX(0, COALESCE(amount, 0) - COALESCE(discount, 0))';
const SQL_OUTSTANDING = `MAX(0, ${SQL_NET} - COALESCE(paid_amount, 0))`;
const SQL_COLLECTED = `MIN(COALESCE(paid_amount, 0), ${SQL_NET})`;

// The date a charge is attributed to. There is no payment date in the schema,
// so revenue can only be dated by when the work was done, not when the money
// arrived. Adding a payments table is the fix; see the audit's "what's
// missing".
const SQL_CHARGE_DATE = "COALESCE(NULLIF(service_date, ''), substr(created_at, 1, 10))";

module.exports = {
  netAmount,
  collected,
  outstanding,
  statusFor,
  applyPayment,
  totalOutstanding,
  totalCollected,
  totalBilled,
  SQL_NET,
  SQL_OUTSTANDING,
  SQL_COLLECTED,
  SQL_CHARGE_DATE
};
