/**
 * What each dentist earns, and what they have been paid.
 *
 * Kept out of the providers table on purpose: everyone who signs in can read
 * that list, because the booking form needs it, and nobody's salary belongs in
 * front of the whole clinic. These functions are for the administrator only.
 *
 * A percentage is worked out after lab costs: the clinic pays the lab, so the
 * share is of what is left. A month can come out below zero, when the lab's bill
 * lands before the patient pays, and that is set against the months after it.
 *
 * Terms carry the month they start from, so raising someone's percentage today
 * does not rewrite what they earned last month.
 */
const { round2, SQL_NET, SQL_CHARGE_DATE } = require('./billing-math.js');

const PAY_TYPES = ['none', 'percent', 'salary'];
const PAY_BASES = ['collected', 'done'];
// A lab bill is incurred when the case goes out, as in the profit figures.
const SQL_LAB_DATE =
  "COALESCE(NULLIF(lab_requests.sent_date, ''), substr(lab_requests.created_at, 1, 10))";
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

const nextMonth = (month) => {
  const [year, number] = month.split('-').map(Number);
  return number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, '0')}`;
};

const earnedFor = (term, base, labCosts) => {
  if (term?.pay_type === 'percent') return round2(((base - labCosts) * term.rate) / 100);
  return term?.pay_type === 'salary' ? round2(term.rate) : 0;
};

module.exports = function createDentistPay({ getDb, toNumber, localDateStr, addExpense }) {
  const checkMonth = (month) => {
    if (!MONTH.test(String(month || ''))) throw new Error('Choose a month.');
    return month;
  };

  function setDentistPay(terms = {}) {
    const providerId = toNumber(terms.provider_id);
    const month = checkMonth(terms.from_month || localDateStr().slice(0, 7));
    if (!getDb().prepare('SELECT 1 FROM providers WHERE id = ?').get(providerId)) {
      throw new Error('That dentist no longer exists.');
    }
    if (!PAY_TYPES.includes(terms.pay_type)) throw new Error('Choose how this dentist is paid.');
    const rate = terms.pay_type === 'none' ? 0 : Number(terms.rate);
    if (terms.pay_type !== 'none' && !(rate > 0)) throw new Error('Enter how much.');
    if (terms.pay_type === 'percent' && rate > 100) {
      throw new Error('A percentage cannot be more than 100.');
    }
    getDb()
      .prepare(
        `INSERT INTO dentist_pay (provider_id, from_month, pay_type, rate, basis)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (provider_id, from_month)
         DO UPDATE SET pay_type = excluded.pay_type, rate = excluded.rate, basis = excluded.basis`
      )
      .run(
        providerId,
        month,
        terms.pay_type,
        rate,
        PAY_BASES.includes(terms.basis) ? terms.basis : 'collected'
      );
    return { saved: true };
  }

  /** Every dentist's terms, newest first. */
  function getDentistPayTerms() {
    return getDb().prepare('SELECT * FROM dentist_pay ORDER BY from_month DESC').all();
  }

  /**
   * What each dentist earned before `month`, less what they were paid for it.
   *
   * Counted from the first month they had terms, so clinics that worked it out
   * on paper before do not find years of it owed here.
   */
  function balanceBefore(month, terms, payouts) {
    const db = getDb();
    const byMonth = (sql) => {
      const totals = new Map();
      db.prepare(sql)
        .all()
        .forEach((r) => totals.set(`${r.provider_id}|${r.month}`, r.amount));
      return totals;
    };
    const collected = byMonth(
      `SELECT billing.provider_id, substr(payments.paid_at, 1, 7) AS month,
              SUM(CASE WHEN payments.kind = 'refund' THEN -payments.amount ELSE payments.amount END) AS amount
       FROM payments JOIN billing ON billing.id = payments.billing_id
       WHERE billing.provider_id IS NOT NULL GROUP BY 1, 2`
    );
    const done = byMonth(
      `SELECT provider_id, substr(${SQL_CHARGE_DATE}, 1, 7) AS month, SUM(${SQL_NET}) AS amount
       FROM billing WHERE voided_at IS NULL AND provider_id IS NOT NULL GROUP BY 1, 2`
    );
    const lab = byMonth(
      `SELECT provider_id, substr(${SQL_LAB_DATE}, 1, 7) AS month, SUM(cost) AS amount
       FROM lab_requests WHERE provider_id IS NOT NULL AND cost > 0 GROUP BY 1, 2`
    );

    const balances = new Map();
    new Set(terms.map((t) => t.provider_id)).forEach((id) => {
      const mine = terms.filter((t) => t.provider_id === id);
      let balance = 0;
      for (let m = mine[mine.length - 1].from_month; m < month; m = nextMonth(m)) {
        const term = mine.find((t) => t.from_month <= m);
        const key = `${id}|${m}`;
        const base = (term.basis === 'done' ? done : collected).get(key) || 0;
        balance = round2(balance + earnedFor(term, base, lab.get(key) || 0));
      }
      balances.set(id, balance);
    });
    payouts
      .filter((p) => p.month < month && balances.has(p.provider_id))
      .forEach((p) => {
        balances.set(p.provider_id, round2(balances.get(p.provider_id) - p.amount));
      });
    return balances;
  }

  /** The month's earnings, with the lines they were worked out from. */
  function getDentistPayReport(month) {
    checkMonth(month);
    const db = getDb();
    // Money received, and money given back, in the month it moved.
    const collected = db
      .prepare(
        `SELECT payments.id, payments.paid_at AS date,
                CASE WHEN payments.kind = 'refund' THEN -payments.amount ELSE payments.amount END AS amount,
                billing.id AS billing_id, billing.provider_id, billing.description,
                (patients.first_name || ' ' || patients.last_name) AS patient_name
         FROM payments
         JOIN billing ON billing.id = payments.billing_id
         LEFT JOIN patients ON patients.id = billing.patient_id
         WHERE substr(payments.paid_at, 1, 7) = ?
         ORDER BY payments.paid_at, payments.id`
      )
      .all(month);
    // Work charged for in the month, paid or not.
    const done = db
      .prepare(
        `SELECT charges.*, (patients.first_name || ' ' || patients.last_name) AS patient_name
         FROM (SELECT id, id AS billing_id, patient_id, provider_id, description,
                      ${SQL_CHARGE_DATE} AS date, ${SQL_NET} AS amount
               FROM billing WHERE voided_at IS NULL) AS charges
         LEFT JOIN patients ON patients.id = charges.patient_id
         WHERE substr(charges.date, 1, 7) = ?
         ORDER BY charges.date, charges.id`
      )
      .all(month);
    const labCosts = db
      .prepare(
        `SELECT lab_requests.id, ${SQL_LAB_DATE} AS date, lab_requests.cost AS amount,
                lab_requests.id AS lab_request_id, lab_requests.provider_id,
                lab_requests.request_type AS description,
                (patients.first_name || ' ' || patients.last_name) AS patient_name
         FROM lab_requests
         LEFT JOIN patients ON patients.id = lab_requests.patient_id
         WHERE lab_requests.cost > 0 AND substr(${SQL_LAB_DATE}, 1, 7) = ?
         ORDER BY date, lab_requests.id`
      )
      .all(month);
    const allPayouts = db.prepare('SELECT * FROM dentist_payouts ORDER BY paid_at, id').all();
    const payouts = allPayouts.filter((p) => p.month === month);
    const terms = getDentistPayTerms();
    const earlier = balanceBefore(month, terms, allPayouts);
    const providers = db.prepare('SELECT id, name, is_active FROM providers ORDER BY name').all();

    const sum = (rows) => round2(rows.reduce((total, r) => total + Number(r.amount || 0), 0));
    const known = new Set(providers.map((p) => p.id));
    // Somebody deleted from the list may still be owed for work they did.
    const gone = [...collected, ...done, ...payouts]
      .map((r) => r.provider_id)
      .filter((id) => id && !known.has(id));
    const everyone = [
      ...providers,
      ...[...new Set(gone)].map((id) => ({ id, name: 'Removed dentist', is_active: 0 })),
    ];

    const dentists = everyone
      .map((p) => {
        const term = terms.find((t) => t.provider_id === p.id && t.from_month <= month);
        const payType = term?.pay_type || 'none';
        const basis = term?.basis || 'collected';
        const lines = (basis === 'done' ? done : collected).filter((r) => r.provider_id === p.id);
        const base = sum(lines);
        const labLines =
          payType === 'percent' ? labCosts.filter((r) => r.provider_id === p.id) : [];
        const lab = sum(labLines);
        const earned = earnedFor(term, base, lab);
        const mine = payouts.filter((r) => r.provider_id === p.id);
        const paid = sum(mine);
        const before = earlier.get(p.id) || 0;
        const balance = round2(before + earned - paid);
        // Settled since, by a payment filed under a later month. Without this an
        // old month would still say it was owed, and be paid twice.
        const paidLater = round2(
          Math.min(
            Math.max(0, balance),
            sum(allPayouts.filter((r) => r.provider_id === p.id && r.month > month))
          )
        );
        return {
          provider_id: p.id,
          name: p.name,
          is_active: p.is_active,
          pay_type: payType,
          rate: term?.rate || 0,
          basis,
          base,
          earned,
          paid,
          lab,
          earlier: before,
          paid_later: paidLater,
          owed: round2(balance - paidLater),
          lines,
          lab_lines: labLines,
          payouts: mine,
        };
      })
      // Someone who has left only matters in the months that concern them.
      .filter(
        (d) =>
          d.is_active !== 0 ||
          d.lines.length > 0 ||
          d.lab_lines.length > 0 ||
          d.payouts.length > 0 ||
          d.earned !== 0 ||
          d.owed !== 0
      );

    // One row per charge, however many payments it had this month.
    const unassigned = new Map();
    [...done, ...collected].forEach((r) => {
      if (!r.provider_id && !unassigned.has(r.billing_id)) unassigned.set(r.billing_id, r);
    });
    return {
      month,
      dentists,
      unassigned: [...unassigned.values(), ...labCosts.filter((r) => !r.provider_id)],
    };
  }

  /** Whose case a lab bill was for. */
  function setLabRequestDentist(id, providerId) {
    const { changes } = getDb()
      .prepare('UPDATE lab_requests SET provider_id = ? WHERE id = ?')
      .run(providerId ? toNumber(providerId) : null, toNumber(id));
    if (!changes) throw new Error('This lab request no longer exists.');
    return { updated: true };
  }

  /**
   * A salary stops with the month somebody leaves. A percentage does not: their
   * patients may go on paying for work they did.
   */
  function dentistLeft(id) {
    const term = getDentistPayTerms().find((t) => t.provider_id === toNumber(id));
    if (term?.pay_type !== 'salary') return;
    const from = nextMonth(localDateStr().slice(0, 7));
    setDentistPay({ provider_id: id, from_month: from, pay_type: 'none' });
  }

  /** Back again, or never gone: the salary carries on if it had not stopped yet. */
  function dentistReturned(id) {
    getDb()
      .prepare(
        "DELETE FROM dentist_pay WHERE provider_id = ? AND pay_type = 'none' AND from_month > ?"
      )
      .run(toNumber(id), localDateStr().slice(0, 7));
  }

  /** Anything still to settle with them, either way, as of this month. */
  function owedNow(id) {
    const { dentists } = getDentistPayReport(localDateStr().slice(0, 7));
    return dentists.find((d) => d.provider_id === toNumber(id))?.owed || 0;
  }

  function addDentistPayout(payout = {}) {
    const providerId = toNumber(payout.provider_id);
    const month = checkMonth(payout.month);
    const amount = round2(payout.amount);
    if (!(amount > 0)) throw new Error('Enter how much was paid.');
    const db = getDb();
    const provider = db.prepare('SELECT name FROM providers WHERE id = ?').get(providerId);
    const paidAt = payout.paid_at || localDateStr();
    return db.transaction(() => {
      // In the same step, so profit and pay cannot disagree about it.
      const expenseId = payout.add_expense
        ? addExpense({
            category: 'Salaries',
            description: `Pay for ${provider?.name || 'dentist'}, ${month}`,
            amount,
            expense_date: paidAt,
          })
        : null;
      return db
        .prepare(
          `INSERT INTO dentist_payouts
             (provider_id, month, amount, paid_at, method, expense_id, created_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          providerId,
          month,
          amount,
          paidAt,
          payout.method || null,
          expenseId,
          payout.created_by ? toNumber(payout.created_by) : null,
          new Date().toISOString()
        ).lastInsertRowid;
    })();
  }

  function deleteDentistPayout(id) {
    const db = getDb();
    return db.transaction(() => {
      const row = db.prepare('SELECT * FROM dentist_payouts WHERE id = ?').get(toNumber(id));
      if (!row) return { deleted: false };
      if (row.expense_id) db.prepare('DELETE FROM expenses WHERE id = ?').run(row.expense_id);
      db.prepare('DELETE FROM dentist_payouts WHERE id = ?').run(row.id);
      return { deleted: true };
    })();
  }

  return {
    setDentistPay,
    getDentistPayTerms,
    getDentistPayReport,
    addDentistPayout,
    deleteDentistPayout,
    setLabRequestDentist,
    dentistLeft,
    dentistReturned,
    owedNow,
  };
};
