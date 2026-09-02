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

/**
 * Round to whole pence.
 *
 * Amounts are stored as decimals, and computers cannot represent most decimal
 * fractions exactly — 0.1 + 0.2 famously comes to 0.30000000000000004. A
 * single sum is harmless, but the result can surface as a balance of £0.01 on
 * a bill that was paid in full. Every figure this module hands back is rounded,
 * so the error cannot escape into a stored value or a comparison.
 *
 * The one place error used to accumulate — repeatedly adding to a bill's paid
 * total — no longer exists: that total is recalculated from the payment rows.
 */
function round2(value) {
  return Math.round((num(value) + Number.EPSILON) * 100) / 100;
}

/** Charge less discount: what this line is actually worth. */
function netAmount(item) {
  return round2(Math.max(0, num(item.amount) - num(item.discount)));
}

/** Money received against this line, never counted above its net value. */
function collected(item) {
  return round2(Math.min(num(item.paid_amount), netAmount(item)));
}

/** Still owed on this line. Never negative. */
function outstanding(item) {
  return round2(Math.max(0, netAmount(item) - num(item.paid_amount)));
}

/**
 * Status derived from the numbers rather than chosen by the caller, so a row
 * cannot claim to be unpaid while fully settled. A zero-value line (fully
 * discounted) counts as paid.
 */
function statusFor(item) {
  const net = netAmount(item);
  const paid = round2(num(item.paid_amount));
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
  const accepted = round2(Math.max(0, Math.min(num(requested), outstanding(item))));
  const paid_amount = round2(num(item.paid_amount) + accepted);
  return { accepted, paid_amount, status: statusFor({ ...item, paid_amount }) };
}

/** Sum of outstanding across rows already in memory. */
function totalOutstanding(items) {
  return round2((items || []).reduce((sum, item) => sum + outstanding(item), 0));
}

/** Sum of money actually received across rows already in memory. */
function totalCollected(items) {
  return round2((items || []).reduce((sum, item) => sum + collected(item), 0));
}

/** Sum of net charge value across rows already in memory. */
function totalBilled(items) {
  return round2((items || []).reduce((sum, item) => sum + netAmount(item), 0));
}

// --- SQL mirrors --------------------------------------------------------
// MAX/MIN with two arguments are SQLite's scalar forms, so these compose
// inside SUM() correctly.
const SQL_NET = 'MAX(0, COALESCE(amount, 0) - COALESCE(discount, 0))';
const SQL_OUTSTANDING = `MAX(0, ${SQL_NET} - COALESCE(paid_amount, 0))`;
const SQL_COLLECTED = `MIN(COALESCE(paid_amount, 0), ${SQL_NET})`;

// The date a *charge* is attributed to — when the work was done. Still the
// right field for "what did we bill in March". For "what did we take in
// March", use the payments table, which records when money actually arrived.
const SQL_CHARGE_DATE = "COALESCE(NULLIF(service_date, ''), substr(created_at, 1, 10))";

module.exports = {
  round2,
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
