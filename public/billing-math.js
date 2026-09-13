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

/*
 * On tax: there is none here, and that is a decision rather than an oversight.
 *
 * Dental treatment is not taxed for this practice, so a charge is worth its
 * amount less any discount and nothing else. Every figure below, and every
 * document that prints one, assumes that.
 *
 * If that ever changes, the work is larger than adding a column: tax belongs
 * on the charge (a rate and an amount, because the rate can move and an old
 * invoice must still show the one that applied), on the invoice and the
 * receipt as its own line, in the clinic record as a registration number, and
 * in Collections as its own total. A practice with a mix of taxable and exempt
 * treatment needs a taxable flag on the procedure as well, so it is applied
 * rather than remembered. Do it as one piece of work, not by degrees.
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

/**
 * What the patient themselves owes on this line.
 *
 * Where an insurer covers part of a charge, the patient owes their portion and
 * nothing more. This was the whole of "insurance is a mess": the split was
 * recorded on the row and then ignored, so a 1000 charge split 700/300 showed
 * the patient owing 1000, and settling the claim moved nothing.
 *
 * A line with no insurer share behaves exactly as before.
 */
function patientShare(item) {
  const net = netAmount(item);
  if (num(item.insurance_portion) <= 0) return net;
  // Whatever the insurer is not covering.
  //
  // This used to read the stored patient_portion, capped at the line value.
  // That column is only correct until the charge is edited: raise a 1000 bill
  // split 700/300 to 1400 and the patient still owed 300, so 400 of a real
  // charge belonged to nobody, the two shares no longer summed to the line,
  // and a bill with money outstanding went on reading "paid". Deriving it
  // means the two sides always account for the whole charge, whatever a stale
  // column says.
  return round2(Math.max(0, net - insurerShare(item)));
}

/** What the insurer owes on this line, likewise capped at its value. */
function insurerShare(item) {
  return round2(Math.min(Math.max(0, num(item.insurance_portion)), netAmount(item)));
}

/** Money received from the patient, never counted above their share. */
function collected(item) {
  return round2(Math.min(num(item.paid_amount), patientShare(item)));
}

/** Still owed by the patient. Never negative. */
function outstanding(item) {
  return round2(Math.max(0, patientShare(item) - num(item.paid_amount)));
}

/** Money received from the insurer against this line. */
function insurerCollected(item) {
  return round2(Math.min(num(item.claim_paid_amount), insurerShare(item)));
}

/** Still owed by the insurer. */
function insurerOutstanding(item) {
  return round2(Math.max(0, insurerShare(item) - num(item.claim_paid_amount)));
}

/**
 * Status derived from the numbers rather than chosen by the caller, so a row
 * cannot claim to be unpaid while fully settled. A zero-value line (fully
 * discounted) counts as paid.
 */
function statusFor(item) {
  // The patient's own status. What the insurer still owes is a separate
  // question with its own claim status, and mixing the two left bills looking
  // unpaid to reception when the patient had settled up and gone home.
  const share = patientShare(item);
  const paid = round2(num(item.paid_amount));
  if (share <= 0 || paid >= share) return 'paid';
  if (paid > 0) return 'partial';
  return 'unpaid';
}

/**
 * Is there still money to collect on this line, from anybody?
 *
 * statusFor() answers only for the patient, which is right for the chip on a
 * row and wrong for deciding whether a payment can be recorded. A charge
 * fully covered by insurance has a patient share of zero, so it reads as paid
 * from the moment it is raised — and the screens hid the Record payment button
 * behind that, leaving no way to record the claim when it arrived.
 */
function anythingOwed(item) {
  return outstanding(item) > 0 || insurerOutstanding(item) > 0;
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

/** Sum of what insurers still owe across rows already in memory. */
function totalInsurerOutstanding(items) {
  return round2((items || []).reduce((sum, item) => sum + insurerOutstanding(item), 0));
}

/**
 * Sum of money actually received from insurers across rows already in memory.
 *
 * totalCollected counts only the patient's own payments, which is right for
 * "what does reception still need to chase" and wrong for "what did the clinic
 * take". Every penny an insurer paid was therefore missing from the collected
 * figure on every report - the money was recorded, and never added up.
 */
function totalInsurerCollected(items) {
  return round2((items || []).reduce((sum, item) => sum + insurerCollected(item), 0));
}

/**
 * Every figure a printed invoice needs, from the same rules as the screen.
 *
 * The two invoice renderers each carried their own arithmetic and neither
 * matched anything else in the app. The HTML one summed the raw `amount`
 * column and decided a charge was paid only if its status string was exactly
 * 'paid' - so a part-paid bill printed as untouched. The PDF one read
 * paid_amount, which is the patient's money alone, so an insurer's payment
 * left no mark. Neither subtracted the discount, and neither subtracted the
 * insurer's share.
 *
 * A 320 charge with a 40 discount, 60% cover and 50 paid at the desk therefore
 * showed 62 on screen, 320 on the printed invoice and 270 on the PDF - three
 * answers to the same question, two of them handed to the patient.
 *
 * The breakdown is deliberately the whole subtraction rather than just the
 * final number, because a patient reading "you owe 62" on a 320 crown needs to
 * see where the other 258 went.
 *
 * `discount` is derived from the net rather than summed directly: a discount
 * larger than the charge cannot take a line below zero, so writing the entered
 * figure on the invoice would leave a subtraction that does not add up.
 */
function invoiceTotals(items) {
  const rows = items || [];
  const charges = round2(rows.reduce((sum, item) => sum + num(item.amount), 0));
  const net = totalBilled(rows);
  const insurance = round2(rows.reduce((sum, item) => sum + insurerShare(item), 0));
  const share = round2(rows.reduce((sum, item) => sum + patientShare(item), 0));

  return {
    charges,
    discount: round2(charges - net),
    net,
    insurance,
    patientShare: share,
    paidByPatient: totalCollected(rows),
    paidByInsurer: totalInsurerCollected(rows),
    /** What the patient still owes. The number the invoice exists to state. */
    due: totalOutstanding(rows),
    /** What the insurer still owes. Chased separately, never billed to the patient. */
    insurerDue: totalInsurerOutstanding(rows),
  };
}

// --- SQL mirrors --------------------------------------------------------
// MAX/MIN with two arguments are SQLite's scalar forms, so these compose
// inside SUM() correctly.
const SQL_NET = 'MAX(0, COALESCE(amount, 0) - COALESCE(discount, 0))';
// The patient's own share: their portion where an insurer covers part of the
// line, the whole net value otherwise. Must mirror patientShare() above —
// verify-db checks the two agree on real rows.
const SQL_PATIENT_SHARE = `CASE WHEN COALESCE(insurance_portion, 0) > 0
       THEN MAX(0, ${SQL_NET} - MIN(MAX(0, COALESCE(insurance_portion, 0)), ${SQL_NET}))
       ELSE ${SQL_NET} END`;
const SQL_OUTSTANDING = `MAX(0, ${SQL_PATIENT_SHARE} - COALESCE(paid_amount, 0))`;
const SQL_COLLECTED = `MIN(COALESCE(paid_amount, 0), ${SQL_PATIENT_SHARE})`;

// The date a *charge* is attributed to — when the work was done. Still the
// right field for "what did we bill in March". For "what did we take in
// March", use the payments table, which records when money actually arrived.
const SQL_CHARGE_DATE = "COALESCE(NULLIF(service_date, ''), substr(created_at, 1, 10))";

module.exports = {
  round2,
  netAmount,
  patientShare,
  insurerShare,
  collected,
  outstanding,
  insurerCollected,
  insurerOutstanding,
  totalInsurerOutstanding,
  totalInsurerCollected,
  statusFor,
  anythingOwed,
  applyPayment,
  totalOutstanding,
  totalCollected,
  totalBilled,
  invoiceTotals,
  SQL_NET,
  SQL_PATIENT_SHARE,
  SQL_OUTSTANDING,
  SQL_COLLECTED,
  SQL_CHARGE_DATE,
};
