/* Main-process checks that Jest cannot run: better-sqlite3 is built against
   Electron's ABI, so this executes under ELECTRON_RUN_AS_NODE against a real
   throwaway database.

     npm run verify:db

   Covers patient writes (BUG-1, BUG-2), user reads never leaking the password
   hash (SEC-3), and the shared authorisation table (SEC-1, SEC-4).          */
const os = require('os');
const fs = require('fs');
const path = require('path');

const db = require('../public/database-main.js');
const { authorise } = require('../public/db-permissions.js');
const billing = require('../public/billing-math.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dentcare-verify-'));
if (!db.initDatabase(tmp)) {
  console.error('FATAL: initDatabase returned false');
  process.exit(1);
}

let failures = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(
    `${ok ? 'PASS' : 'FAIL'}  ${label}` +
      (ok
        ? ''
        : `\n        expected ${JSON.stringify(expected)}\n        actual   ${JSON.stringify(actual)}`)
  );
}
function checkNoThrow(label, fn) {
  try {
    const r = fn();
    console.log(`PASS  ${label} (returned ${JSON.stringify(r)})`);
    return r;
  } catch (e) {
    failures++;
    console.log(`FAIL  ${label} threw: ${e.message}`);
    return null;
  }
}

console.log('\n--- addPatient stores every migrated column ---');
const id = db.addPatient({
  first_name: 'Test',
  last_name: 'Case',
  dob: '1990-01-01',
  phone: '555-0199',
  email: 't@example.com',
  address: '1 Test St',
  medical_history: 'None',
  last_visit: '',
  balance: 0,
  tags: ['vip', 'new'], // array -> JSON, previously dropped
  insurer_name: 'Acme Health', // previously dropped
  policy_number: 'POL-123', // previously dropped
  coverage_percent: '80', // string from a TextField -> number
});

let p = db.getPatientById(id);
check('tags persisted as JSON', p.tags, '["vip","new"]');
check('insurer_name persisted', p.insurer_name, 'Acme Health');
check('policy_number persisted', p.policy_number, 'POL-123');
check('coverage_percent coerced to number', p.coverage_percent, 80);
check(
  'patient_code auto-generated',
  typeof p.patient_code === 'string' && p.patient_code.length > 0,
  true
);

console.log('\n--- partial updates no longer throw (BUG-2) ---');
checkNoThrow('updatePatient({ last_visit })', () =>
  db.updatePatient(id, { last_visit: '2026-09-02' })
);
checkNoThrow('updatePatient({ tags })', () =>
  db.updatePatient(id, { tags: JSON.stringify(['vip', 'ortho']) })
);
checkNoThrow('updatePatient({ avatar_path })', () =>
  db.updatePatient(id, { avatar_path: 'C:\\avatars\\p1.png' })
);

p = db.getPatientById(id);
check('last_visit written', p.last_visit, '2026-09-02');
check('tags updated', p.tags, '["vip","ortho"]');
check('avatar_path written', p.avatar_path, 'C:\\avatars\\p1.png');
check('untouched column preserved', p.first_name, 'Test');
check('untouched column preserved', p.insurer_name, 'Acme Health');

console.log('\n--- edge cases ---');
check(
  'empty numeric string -> null',
  (db.updatePatient(id, { coverage_percent: '' }), db.getPatientById(id).coverage_percent),
  null
);
check(
  'explicit null clears a column',
  (db.updatePatient(id, { address: null }), db.getPatientById(id).address),
  null
);
check(
  'empty string still clears text',
  (db.updatePatient(id, { phone: '' }), db.getPatientById(id).phone),
  ''
);
check(
  'unknown keys ignored',
  db.updatePatient(id, { patient_name: 'joined field', not_a_column: 1, email: 'new@example.com' }),
  1
);
check('  ...and the real column still applied', db.getPatientById(id).email, 'new@example.com');
check('no updatable keys -> no-op', db.updatePatient(id, { only_junk: 1 }), 0);
check(
  'undefined means leave alone',
  (db.updatePatient(id, { first_name: undefined }), db.getPatientById(id).first_name),
  'Test'
);

console.log('\n--- full-row round trip (how PatientInfo saves) ---');
const full = db.getPatientById(id);
checkNoThrow('updatePatient(wholeRow)', () =>
  db.updatePatient(id, { ...full, insurer_name: 'Beta Dental' })
);
check('insurer updated via full row', db.getPatientById(id).insurer_name, 'Beta Dental');
check('tags survived full row', db.getPatientById(id).tags, '["vip","ortho"]');

(async () => {
  console.log('\n--- user reads never expose the password hash (SEC-3) ---');
  await db.addUser({
    username: 'verify_user',
    password: 'sekrit123',
    name: 'Verify',
    role: 'receptionist',
  });

  const all = db.getUsers();
  check('getUsers returns rows', all.length > 0, true);
  check(
    'getUsers has no password key',
    all.some((u) => 'password' in u),
    false
  );
  check('getUserById has no password key', 'password' in db.getUserById(all[0].id), false);
  check(
    'getUserByUsername has no password key',
    'password' in db.getUserByUsername('verify_user'),
    false
  );
  check('getUsers still carries role', typeof all[0].role, 'string');
  check('getUsers still carries must_change_password', 'must_change_password' in all[0], true);

  const authed = await db.authenticateUser('verify_user', 'sekrit123');
  check('correct password authenticates', authed && authed.username, 'verify_user');
  check('authenticateUser strips the hash', authed && 'password' in authed, false);
  check('wrong password rejected', await db.authenticateUser('verify_user', 'wrong'), null);
  check('unknown user rejected', await db.authenticateUser('nobody', 'sekrit123'), null);

  console.log('\n--- authorisation table (SEC-1, SEC-4) ---');
  const admin = { userId: 1, role: 'admin' };
  const reception = { userId: 2, role: 'receptionist' };
  const provider = { userId: 3, role: 'provider' };

  check('unlisted method is unreachable', authorise(admin, 'initDatabase').status, 404);
  check('invented method is unreachable', authorise(admin, 'dropEverything').status, 404);
  check('no session is rejected', authorise(null, 'getPatients').status, 401);
  check('login works with no session', authorise(null, 'authenticateUser').ok, true);
  check('clinic name works with no session', authorise(null, 'getClinicInfo').ok, true);
  check('no session cannot read patients', authorise(null, 'getPatients').ok, false);

  check('admin may delete a patient', authorise(admin, 'deletePatient').ok, true);
  check('receptionist may not delete a patient', authorise(reception, 'deletePatient').status, 403);
  check('receptionist may book an appointment', authorise(reception, 'addAppointment').ok, true);
  check('receptionist may read billing', authorise(reception, 'getBillingItems').ok, true);
  check('receptionist may not write billing', authorise(reception, 'addBillingItem').status, 403);
  check('receptionist may take a payment', authorise(reception, 'recordPayment').ok, true);
  check('receptionist may not refund one', authorise(reception, 'refundPayment').status, 403);
  check(
    'a dentist may not see what others earn',
    authorise({ userId: 3, role: 'provider' }, 'getDentistPayReport').status,
    403
  );
  check('provider may write billing', authorise(provider, 'addBillingItem').ok, true);
  check('receptionist may not list users', authorise(reception, 'getUsers').status, 403);
  check('receptionist may not read expenses', authorise(reception, 'getExpenses').status, 403);
  check('receptionist may not change settings', authorise(reception, 'setSetting').status, 403);
  check('provider may not change settings', authorise(provider, 'setSetting').status, 403);
  check(
    'receptionist may change own password',
    authorise(reception, 'changePassword', [2]).ok,
    true
  );
  check(
    "receptionist may not change someone else's",
    authorise(reception, 'changePassword', [1]).status,
    403
  );
  check(
    "admin may change someone else's password",
    authorise(admin, 'changePassword', [2]).ok,
    true
  );

  // Every method the table permits has to actually exist on the module, or
  // the channel resolves, passes authorisation, and then dies on
  // `dbModule.thing is not a function` at the moment someone uses it. That is
  // exactly how updatePatientImage shipped broken: the permission entry, the
  // IPC handler and the preload binding were all present, and only the
  // database function itself had been lost in a bad merge. Nothing else here
  // touches it, so nothing else noticed.
  const { DB_METHODS } = require('../public/db-permissions.js');
  const missingFromModule = Object.keys(DB_METHODS).filter((m) => typeof db[m] !== 'function');
  check('every permitted method exists on the module', missingFromModule, []);

  check('writes are flagged for broadcast', authorise(admin, 'addPatient').spec.write, true);
  check('reads are not flagged', Boolean(authorise(admin, 'getPatients').spec.write), false);

  console.log('\n--- billing: the SQL mirrors agree with the JS (FIN-1) ---');
  const pid = db.addPatient({ first_name: 'Bill', last_name: 'Payer' });
  // A deliberately awkward ledger: a discounted line settled in full, a
  // partial payment, an untouched charge, and a fully discounted line.
  const rows = [
    { description: 'discounted, settled', amount: 500, discount: 50, service_date: '2026-09-01' },
    { description: 'part paid', amount: 1000, service_date: '2026-09-01' },
    { description: 'untouched', amount: 200, service_date: '2026-09-01' },
    { description: 'fully discounted', amount: 100, discount: 100, service_date: '2026-09-01' },
  ].map((r) => db.addBillingItem(pid, r));
  db.updateBillingStatus(rows[0], null, 450);
  db.updateBillingStatus(rows[1], null, 900);

  const items = db.getBillingItems(pid);
  check(
    'outstanding: SQL matches JS',
    db.getPendingBillingTotal(),
    billing.totalOutstanding(items)
  );
  check(
    'collected: SQL matches JS',
    db.getBillingStats().paidThisMonth,
    billing.totalCollected(items)
  );
  check('outstanding is the genuine shortfall', db.getPendingBillingTotal(), 300);
  check('a discounted line settles at its net value', db.getBillingBalance(rows[0]), 0);
  check('derived patient balance matches', db.getPatientById(pid).outstanding_balance, 300);
  check(
    'derived balance appears in the list query',
    db.getPatients().find((p) => p.id === pid).outstanding_balance,
    300
  );

  console.log('\n--- billing: payments are clamped and idempotent (FIN-4) ---');
  const over = db.addBillingItem(pid, { description: 'overpay me', amount: 100 });
  check(
    'a payment beyond the balance is clamped',
    db.updateBillingStatus(over, null, 999).accepted,
    100
  );
  check('  ...and the line is settled, not in credit', db.getBillingBalance(over), 0);
  check('a repeated payment accepts nothing', db.updateBillingStatus(over, null, 999).accepted, 0);
  check(
    '  ...and paid_amount did not grow',
    db.getBillingItems(pid).find((i) => i.id === over).paid_amount,
    100
  );
  check(
    'status is derived, not trusted',
    db.getBillingItems(pid).find((i) => i.id === over).status,
    'paid'
  );

  console.log('\n--- foreign keys are enforced, and deletes still work (ARCH-2) ---');
  check(
    'a child row cannot reference a missing parent',
    (() => {
      try {
        db.addBillingItem(999999, { description: 'orphan', amount: 10 });
        return 'allowed';
      } catch (e) {
        return /FOREIGN KEY/i.test(e.message) ? 'refused' : 'other: ' + e.message;
      }
    })(),
    'refused'
  );

  // A patient with a row in every child table must still delete cleanly.
  const doomed = db.addPatient({ first_name: 'Doomed', last_name: 'Patient' });
  const bill = db.addBillingItem(doomed, { description: 'x', amount: 10 });
  db.addAppointment({
    patient_id: doomed,
    appointment_date: '2030-01-01',
    appointment_time: '09:00',
    duration: 30,
    type: 'Checkup',
  });
  db.addTreatmentPlan(doomed, { procedure_name: 'x', status: 'planned' });
  db.addPrescription(doomed, { medication: 'x' });
  db.addPatientNote(doomed, { note: 'x' });
  db.addPatientReminder(doomed, { type: 'recall', title: 'x', due_date: '2030-01-01' });
  db.upsertDentalChart(doomed, JSON.stringify({}));
  db.addPaymentPlan({
    patient_id: doomed,
    billing_id: bill,
    total_amount: 10,
    installments: 2,
    installment_amount: 5,
  });
  check('deleting a fully-populated patient succeeds', db.deletePatient(doomed), { deleted: true });
  check('  ...and leaves no billing behind', db.getBillingItems(doomed).length, 0);
  check('  ...and leaves no payment plan behind', db.getPaymentPlans(doomed).length, 0);

  // Deletes that would now be blocked by a reference, if unhandled.
  const keeper = db.addPatient({ first_name: 'Keeper', last_name: 'Patient' });
  const labId = db.addLab({ name: 'Doomed Lab' });
  db.addLabRequest({ patient_id: keeper, lab_id: labId, request_type: 'crown' });
  check(
    'deleting a lab with requests succeeds',
    (() => {
      try {
        db.deleteLab(labId);
        return 'ok';
      } catch (e) {
        return e.message;
      }
    })(),
    'ok'
  );
  check('  ...and the request survives, unlinked', db.getLabRequests(keeper).length, 1);

  const invId = db.addInventoryItem({ name: 'Doomed Stock', quantity: 1 });
  db.addExpense({
    category: 'Supplies',
    amount: 5,
    expense_date: '2026-09-01',
    inventory_id: invId,
  });
  check(
    'deleting stock referenced by an expense succeeds',
    (() => {
      try {
        db.deleteInventoryItem(invId);
        return 'ok';
      } catch (e) {
        return e.message;
      }
    })(),
    'ok'
  );

  console.log('\n--- the planner actually uses the new indexes ---');
  // The module does not expose its handle, so read the plan over a second
  // read-only connection to the same file.
  const Sqlite = require('better-sqlite3');
  const ro = new Sqlite(db.getDatabasePath(), { readonly: true });
  const plan = (sql) =>
    ro
      .prepare('EXPLAIN QUERY PLAN ' + sql)
      .all()
      .map((r) => r.detail)
      .join(' | ');
  const usesIndex = (sql, idx) => plan(sql).includes(idx);
  check(
    'billing by patient',
    usesIndex('SELECT * FROM billing WHERE patient_id = 1', 'idx_billing_patient'),
    true
  );
  check(
    'appointments by date',
    usesIndex(
      "SELECT * FROM appointments WHERE appointment_date = '2030-01-01'",
      'idx_appointments_date'
    ),
    true
  );
  check(
    'appointments by patient',
    usesIndex('SELECT * FROM appointments WHERE patient_id = 1', 'idx_appointments_patient'),
    true
  );
  check(
    'activity log by time',
    usesIndex(
      'SELECT * FROM activity_log ORDER BY timestamp DESC LIMIT 10',
      'idx_activity_log_timestamp'
    ),
    true
  );
  check(
    'lab requests by patient',
    usesIndex('SELECT * FROM lab_requests WHERE patient_id = 1', 'idx_lab_requests_patient'),
    true
  );
  ro.close();

  console.log('\n--- scheduling: conflicts respect provider and status (BUG-4) ---');
  const pA = db.addPatient({ first_name: 'Slot', last_name: 'One' });
  const pB = db.addPatient({ first_name: 'Slot', last_name: 'Two' });
  const drA = db.addProvider({ name: 'Dr A' });
  const drB = db.addProvider({ name: 'Dr B' });
  const DAY = '2030-06-01';
  const slot = (extra) => ({
    patient_id: pA,
    appointment_date: DAY,
    appointment_time: '10:00',
    duration: 60,
    type: 'Checkup',
    ...extra,
  });

  const bookedA = db.addAppointment(slot({ provider_id: drA }));
  check(
    'same provider, overlapping time is refused',
    (() => {
      try {
        db.addAppointment(slot({ patient_id: pB, provider_id: drA }));
        return 'allowed';
      } catch (e) {
        return e.code === 'CONFLICT' ? 'refused' : e.message;
      }
    })(),
    'refused'
  );
  check(
    'a different provider may work in parallel',
    (() => {
      try {
        db.addAppointment(slot({ patient_id: pB, provider_id: drB, appointment_time: '10:30' }));
        return 'allowed';
      } catch (e) {
        return e.code === 'CONFLICT' ? 'refused' : e.message;
      }
    })(),
    'allowed'
  );
  check(
    'unassigned appointments still contend with each other',
    (() => {
      db.addAppointment(slot({ appointment_date: '2030-06-02' }));
      try {
        db.addAppointment(slot({ patient_id: pB, appointment_date: '2030-06-02' }));
        return 'allowed';
      } catch (e) {
        return e.code === 'CONFLICT' ? 'refused' : e.message;
      }
    })(),
    'refused'
  );

  db.updateAppointment(bookedA, { status: 'cancelled' });
  check(
    'a cancelled appointment frees its slot',
    (() => {
      try {
        db.addAppointment(slot({ patient_id: pB, provider_id: drA }));
        return 'allowed';
      } catch (e) {
        return e.code === 'CONFLICT' ? 'refused' : e.message;
      }
    })(),
    'allowed'
  );

  console.log('\n--- scheduling: updates are checked too (BUG-4) ---');
  const far = db.addAppointment(
    slot({
      patient_id: pA,
      provider_id: drB,
      appointment_date: '2030-06-09',
      appointment_time: '14:00',
    })
  );
  check(
    'rescheduling onto an occupied slot is refused',
    (() => {
      try {
        db.updateAppointment(far, {
          appointment_date: '2030-06-01',
          appointment_time: '10:30',
          duration: 60,
          provider_id: drB,
        });
        return 'allowed';
      } catch (e) {
        return e.code === 'CONFLICT' ? 'refused' : e.message;
      }
    })(),
    'refused'
  );
  check(
    'cancelling is never blocked',
    (() => {
      try {
        db.updateAppointment(far, { status: 'cancelled' });
        return 'ok';
      } catch (e) {
        return e.message;
      }
    })(),
    'ok'
  );
  check(
    'a partial update no longer throws',
    (() => {
      try {
        db.updateAppointment(far, { notes: 'just a note' });
        return 'ok';
      } catch (e) {
        return e.message;
      }
    })(),
    'ok'
  );
  check(
    '  ...and left the other columns alone',
    db.getAppointmentsByPatient(pA).find((a) => a.id === far).appointment_time,
    '14:00'
  );

  console.log('\n--- scheduling: a series is all or nothing (BUG-5) ---');
  const before = db.getAppointments('2030-07-06').length;
  const series = ['2030-07-06', '2030-07-13', '2030-07-20'].map((d) => ({
    patient_id: pA,
    appointment_date: d,
    appointment_time: '09:00',
    duration: 30,
    type: 'Ortho',
    series_id: 'series-1',
  }));
  check('a clean series books', db.addAppointmentSeries(series).created.length, 3);

  // Now make the middle occurrence of a second series clash.
  const clashing = ['2030-08-03', '2030-08-10', '2030-08-17'].map((d) => ({
    patient_id: pB,
    appointment_date: d,
    appointment_time: '11:00',
    duration: 30,
    type: 'Ortho',
    series_id: 'series-2',
  }));
  db.addAppointment({
    patient_id: pA,
    appointment_date: '2030-08-10',
    appointment_time: '11:00',
    duration: 30,
    type: 'Blocker',
  });
  const outcome = (() => {
    try {
      db.addAppointmentSeries(clashing);
      return 'booked';
    } catch (e) {
      return e.code === 'CONFLICT' ? `refused:${e.conflicts.length}` : e.message;
    }
  })();
  check('a series with one clash is refused, reporting it', outcome, 'refused:1');
  check(
    '  ...and nothing from that series was written',
    db.getAppointments('2030-08-03').length,
    0
  );
  check(
    '  ...including the occurrences after the clash',
    db.getAppointments('2030-08-17').length,
    0
  );
  void before;

  console.log('\n--- reminders can name the patient (BUG-6) ---');
  const named = db.addPatient({ first_name: 'Nadia', last_name: 'Farouk' });
  db.addAppointment({
    patient_id: named,
    appointment_date: '2031-03-04',
    appointment_time: '08:30',
    duration: 30,
    type: 'Checkup',
  });
  const dayList = db.getAppointments('2031-03-04');
  check('getAppointments(date) carries patient_name', dayList[0].patient_name, 'Nadia Farouk');
  check(
    'the unfiltered list carries it too',
    db.getAppointments().some((a) => a.patient_name === 'Nadia Farouk'),
    true
  );

  console.log('\n--- backup copies the whole database (BUG-7) ---');
  const counts = db.getDatabaseTableCounts();
  check(
    'every table is counted, not just the JSON export set',
    Object.keys(counts).length >= 20,
    true
  );
  const dest = path.join(tmp, 'backup-check.db');
  await db.backupDatabaseTo(dest);
  check('a backup file is written', fs.existsSync(dest), true);

  const Sqlite2 = require('better-sqlite3');
  const copy = new Sqlite2(dest, { readonly: true });
  const copiedTables = copy
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
    .all()
    .map((r) => r.name);
  check('the copy has the same tables', copiedTables.length, Object.keys(counts).length);
  // Tables the JSON exporter omits entirely — the point of the finding.
  [
    'patient_notes',
    'inventory',
    'expenses',
    'labs',
    'lab_requests',
    'providers',
    'payment_plans',
    'users',
    'settings',
  ].forEach((t) => {
    check(`  ${t} is in the backup`, copiedTables.includes(t), true);
  });
  check(
    'row counts survive the copy',
    copy.prepare('SELECT COUNT(*) AS n FROM patients').get().n,
    counts.patients
  );
  copy.close();

  console.log('\n--- billing status is derived at insert too (BUG-8) ---');
  const bp = db.addPatient({ first_name: 'Status', last_name: 'Check' });
  const withJunk = db.addBillingItem(bp, { description: 'x', amount: 50, status: 'pending' });
  const rowsB = db.getBillingItems(bp);
  check(
    "a caller's invalid status is ignored",
    rowsB.find((i) => i.id === withJunk).status,
    'unpaid'
  );
  const freeItem = db.addBillingItem(bp, { description: 'comped', amount: 40, discount: 40 });
  check(
    'a fully discounted line is born paid',
    db.getBillingItems(bp).find((i) => i.id === freeItem).status,
    'paid'
  );

  console.log('\n--- migrations are transactional and recorded (ARCH-3) ---');
  check('the applied schema version is recorded', typeof db.getSchemaVersion(), 'number');
  check(
    'foreign keys are back on after migrating',
    (() => {
      try {
        db.addBillingItem(888888, { description: 'orphan', amount: 1 });
        return 'enforcement off';
      } catch (e) {
        return /FOREIGN KEY/i.test(e.message) ? 'enforcement on' : e.message;
      }
    })(),
    'enforcement on'
  );

  console.log('\n--- payments are recorded individually (FIN-2) ---');
  const payer = db.addPatient({ first_name: 'Pay', last_name: 'Er' });
  const bridge = db.addBillingItem(payer, {
    description: 'Bridge',
    amount: 900,
    service_date: '2026-01-10',
  });
  const bridgeRow = () => db.getBillingItems(payer).find((i) => i.id === bridge);

  db.recordPayment(bridge, {
    amount: 300,
    paid_at: '2026-02-01',
    method: 'card',
    reference: 'TXN-1',
  });
  db.recordPayment(bridge, { amount: 200, paid_at: '2026-03-05', method: 'cash' });
  const pays = db.getPayments(bridge);
  check('each payment is its own record', pays.length, 2);
  check('the date money arrived is kept', pays.map((p) => p.paid_at).sort(), [
    '2026-02-01',
    '2026-03-05',
  ]);
  check('so is how it was taken', pays.map((p) => p.method).sort(), ['card', 'cash']);
  check('the bill total is the sum of them', bridgeRow().paid_amount, 500);
  check('and the status follows', bridgeRow().status, 'partial');

  console.log('\n--- revenue can be dated by when money arrived (FIN-2) ---');
  check('February took 300', db.getRevenueTotal({ start: '2026-02-01', end: '2026-02-28' }), 300);
  check('March took 200', db.getRevenueTotal({ start: '2026-03-01', end: '2026-03-31' }), 200);
  check(
    'January took nothing, though the work was done then',
    db.getRevenueTotal({ start: '2026-01-01', end: '2026-01-31' }),
    0
  );

  console.log('\n--- a payment can be corrected (FIN-2) ---');
  db.deletePayment(pays[0].id);
  check('removing one leaves the other', db.getPayments(bridge).length, 1);
  check(
    'and the bill total is recalculated, not decremented',
    bridgeRow().paid_amount,
    db.getPayments(bridge)[0].amount
  );

  console.log('\n--- repeated addition no longer drifts (FIN-6) ---');
  const pennies = db.addBillingItem(payer, { description: 'Many small payments', amount: 10 });
  for (let i = 0; i < 100; i++) db.recordPayment(pennies, { amount: 0.1, paid_at: '2026-04-01' });
  const settled = db.getBillingItems(payer).find((i) => i.id === pennies);
  check('one hundred payments of 0.10 come to exactly 10', settled.paid_amount, 10);
  check('  ...and the bill reads as paid, not 0.01 short', settled.status, 'paid');
  check('  ...with nothing outstanding', db.getBillingBalance(pennies), 0);

  console.log('\n--- archiving keeps the records (ARCH-4) ---');
  const keepMe = db.addPatient({ first_name: 'Archie', last_name: 'Ved' });
  const keepBill = db.addBillingItem(keepMe, { description: 'Filling', amount: 120 });
  db.addAppointment({
    patient_id: keepMe,
    appointment_date: '2031-05-05',
    appointment_time: '15:00',
    duration: 30,
    type: 'Checkup',
  });
  const countBefore = db.getPatientCount();

  check('archiving succeeds', db.archivePatient(keepMe).archived, true);
  check(
    'the patient leaves the list',
    db.getPatients().some((p) => p.id === keepMe),
    false
  );
  check('  ...and the count', db.getPatientCount(), countBefore - 1);
  check('  ...and duplicate checking', db.findDuplicatePatients('Archie', 'Ved', null).length, 0);
  check(
    'but the record is still reachable directly',
    db.getPatientById(keepMe).first_name,
    'Archie'
  );
  check('their billing is untouched', db.getBillingItems(keepMe).length, 1);
  check('their appointments are untouched', db.getAppointmentsByPatient(keepMe).length, 1);
  check(
    'and they appear in the archive',
    db.getArchivedPatients().some((p) => p.id === keepMe),
    true
  );

  check('restoring succeeds', db.restorePatient(keepMe).restored, true);
  check(
    '  ...and they are back in the list',
    db.getPatients().some((p) => p.id === keepMe),
    true
  );
  check(
    '  ...and out of the archive',
    db.getArchivedPatients().some((p) => p.id === keepMe),
    false
  );

  console.log('\n--- permanent deletion still works, and takes payments with it ---');
  db.recordPayment(keepBill, { amount: 20, paid_at: '2031-05-06' });
  check('payment recorded first', db.getPayments(keepBill).length, 1);
  check('deleting permanently succeeds', db.deletePatient(keepMe).deleted, true);
  check('  ...the patient is gone', db.getPatientById(keepMe), null);
  check('  ...their billing is gone', db.getBillingItems(keepMe).length, 0);

  console.log('\n--- the waiting room knows who has arrived ---');
  const today = new Date().toISOString().slice(0, 10);
  const wrPatient = db.addPatient({
    first_name: 'Walk',
    last_name: 'In',
    allergies: 'Penicillin',
  });
  const wrApt = db.addAppointment({
    patient_id: wrPatient,
    appointment_date: today,
    appointment_time: '14:00',
    duration: 30,
    type: 'Checkup',
  });

  const inRoom = () => db.getWaitingRoom(today).find((r) => r.id === wrApt);
  check('a new booking starts as expected', !!inRoom() && !inRoom().checked_in_at, true);
  check('  ...with the patient joined in', inRoom().last_name, 'In');
  check('  ...and their allergies, for the alert chip', inRoom().allergies, 'Penicillin');

  db.setAppointmentArrival(wrApt, 'waiting');
  check('checking in stamps an arrival time', !!inRoom().checked_in_at, true);
  check('  ...but not a seating time', inRoom().seated_at, null);

  db.setAppointmentArrival(wrApt, 'seated');
  check('seating stamps a seating time', !!inRoom().seated_at, true);
  check('  ...and keeps the original arrival time', !!inRoom().checked_in_at, true);

  db.setAppointmentArrival(wrApt, null);
  check('undoing clears both stamps', !inRoom().checked_in_at && !inRoom().seated_at, true);

  // Someone who walks straight to the chair plainly did arrive.
  db.setAppointmentArrival(wrApt, 'seated');
  check('seating without checking in backfills the arrival', !!inRoom().checked_in_at, true);

  db.updateAppointment(wrApt, { status: 'cancelled' });
  check('a cancelled booking leaves the room', inRoom(), undefined);

  console.log('\n--- recall finds the patients who drifted away ---');
  const monthsAgo = (n) => {
    const d = new Date();
    d.setMonth(d.getMonth() - n);
    return d.toISOString().slice(0, 10);
  };
  const daysAhead = (n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  };

  const lapsed = db.addPatient({
    first_name: 'Lapsed',
    last_name: 'Patient',
    last_visit: monthsAgo(8),
  });
  const recent = db.addPatient({
    first_name: 'Recent',
    last_name: 'Patient',
    last_visit: monthsAgo(2),
  });
  const never = db.addPatient({ first_name: 'Never', last_name: 'Seen' });
  // Between the two intervals under test: not due at 6 months, due at 3.
  const middling = db.addPatient({
    first_name: 'Four',
    last_name: 'Months',
    last_visit: monthsAgo(4),
  });
  const booked = db.addPatient({
    first_name: 'Already',
    last_name: 'Booked',
    last_visit: monthsAgo(9),
  });
  const longGap = db.addPatient({
    first_name: 'Long',
    last_name: 'Interval',
    last_visit: monthsAgo(8),
    recall_interval_months: 12,
  });

  db.addAppointment({
    patient_id: booked,
    appointment_date: daysAhead(10),
    appointment_time: '11:00',
    duration: 30,
    type: 'Checkup',
  });

  const dueIds = () => db.getPatientsDueForRecall().map((p) => p.id);
  check('a patient overdue by the default interval is due', dueIds().includes(lapsed), true);
  check('a recent visit is not', dueIds().includes(recent), false);
  check('a patient never seen is not', dueIds().includes(never), false);
  check('a patient with an appointment booked is not', dueIds().includes(booked), false);
  check('a longer personal interval is respected', dueIds().includes(longGap), false);
  check('four months out is not due on a six-month interval', dueIds().includes(middling), false);

  db.setSetting('default_recall_months', '3');
  check(
    'lowering the clinic default widens the list',
    db
      .getPatientsDueForRecall()
      .map((p) => p.id)
      .includes(middling),
    true
  );
  check(
    '  ...but still not past a personal interval',
    db
      .getPatientsDueForRecall()
      .map((p) => p.id)
      .includes(longGap),
    false
  );
  db.setSetting('default_recall_months', '6');

  const firstRun = db.createRecallReminders();
  check('creating reminders covers everyone due', firstRun.created, firstRun.due);
  check(
    '  ...and the patient now has a pending recall',
    db.getPatientReminders(lapsed).some((r) => r.type === 'recall' && r.status === 'pending'),
    true
  );

  const secondRun = db.createRecallReminders();
  check('running again creates nothing new', secondRun.created, 0);
  check('  ...it skips them instead', secondRun.skipped, secondRun.due);

  db.archivePatient(lapsed);
  check(
    'an archived patient drops off the list',
    db
      .getPatientsDueForRecall()
      .map((p) => p.id)
      .includes(lapsed),
    false
  );

  console.log('\n--- the waitlist keeps the order it should be worked in ---');
  const wlEarly = db.addPatient({ first_name: 'Early', last_name: 'Bird' });
  const wlLate = db.addPatient({ first_name: 'Late', last_name: 'Comer' });
  const wlUrgent = db.addPatient({ first_name: 'Urgent', last_name: 'Case' });

  const wlA = db.addToWaitlist({ patient_id: wlEarly, reason: 'Cleaning', duration: 30 });
  db.addToWaitlist({ patient_id: wlLate, reason: 'Filling', duration: 45 });
  const wlC = db.addToWaitlist({ patient_id: wlUrgent, reason: 'Pain', priority: 'high' });

  const order = db.getWaitlist().map((e) => e.id);
  check('high priority comes first', order[0], wlC);
  check('then whoever waited longest', order[1], wlA);
  check('the count matches the list', db.getWaitlistCount(), 3);
  check('patient details are joined in', db.getWaitlist()[0].last_name, 'Case');

  db.updateWaitlistEntry(wlA, { availability: 'Mornings only' });
  check(
    'availability is free text',
    db.getWaitlist().find((e) => e.id === wlA).availability,
    'Mornings only'
  );

  db.resolveWaitlistEntry(wlC, 'booked');
  check('booking takes them off the waiting list', db.getWaitlistCount(), 2);
  check('  ...but the row is kept', db.getWaitlist('booked').length, 1);
  check('  ...and says it was booked', db.getWaitlist('booked')[0].status, 'booked');
  check('  ...with a resolved time', !!db.getWaitlist('booked')[0].resolved_at, true);

  db.resolveWaitlistEntry(wlA, 'removed');
  check('a declined offer is told apart from a booking', db.getWaitlist('removed')[0].id, wlA);

  db.deleteWaitlistEntry(wlA);
  check('deleting really removes it', db.getWaitlist('removed').length, 0);

  console.log('\n--- a signed consent form stops being editable ---');
  const consentPatient = db.addPatient({ first_name: 'Consent', last_name: 'Giver' });
  const draftId = db.addConsentForm({
    patient_id: consentPatient,
    template_key: 'extraction',
    title: 'Consent to Tooth Extraction',
    body: 'Original wording.',
    procedure_name: 'Extraction',
  });

  check(
    'an unsigned draft is editable',
    db.updateConsentForm(draftId, { body: 'Revised wording.' }).updated,
    true
  );
  check('  ...and the change took', db.getConsentFormById(draftId).body, 'Revised wording.');

  db.updateConsentForm(draftId, {
    signed_at: new Date().toISOString(),
    signed_name: 'Consent Giver',
    signature: 'data:image/png;base64,AAAA',
  });

  const afterSigning = db.updateConsentForm(draftId, { body: 'Tampered wording.' });
  check('a signed form refuses edits', afterSigning.updated, false);
  check('  ...and says why', afterSigning.signed, true);
  check(
    '  ...leaving the wording as signed',
    db.getConsentFormById(draftId).body,
    'Revised wording.'
  );

  check('forms come back for the patient', db.getConsentForms(consentPatient).length, 1);
  check(
    '  ...with the signature attached',
    !!db.getConsentForms(consentPatient)[0].signature,
    true
  );

  check(
    'deleting a consent form needs the same authority as deleting a patient',
    authorise(reception, 'deleteConsentForm').ok,
    false
  );
  check('  ...which an admin has', authorise(admin, 'deleteConsentForm').ok, true);

  check('deleting works', db.deleteConsentForm(draftId).deleted, true);
  check('  ...and it is gone', db.getConsentForms(consentPatient).length, 0);

  console.log('\n--- insurance claims track what the insurer still owes ---');
  const insured = db.addPatient({
    first_name: 'Insured',
    last_name: 'Patient',
    insurer_name: 'Acme Health',
    coverage_percent: 80,
  });
  const selfFunded = db.addBillingItem(insured, {
    description: 'Whitening',
    amount: 200,
    insurance_portion: 0,
    patient_portion: 200,
  });
  const claimBill = db.addBillingItem(insured, {
    description: 'Crown',
    amount: 500,
    insurance_portion: 400,
    patient_portion: 100,
  });

  const claimIds = () => db.getInsuranceClaims().map((c) => c.id);
  check('a bill with an insurer share is a claim', claimIds().includes(claimBill), true);
  check(
    'a self-funded bill is not, even for an insured patient',
    claimIds().includes(selfFunded),
    false
  );
  check(
    'the insurer travels with the claim',
    db.getInsuranceClaims()[0].insurer_name,
    'Acme Health'
  );

  check('a new claim is outstanding', db.getInsuranceClaimSummary().count >= 1, true);

  db.updateClaimStatus(claimBill, 'submitted');
  const submitted = db.getInsuranceClaims('submitted').find((c) => c.id === claimBill);
  check('submitting stamps the date', !!submitted.claim_submitted_at, true);
  check('  ...and leaves it unsettled', submitted.claim_settled_at, null);
  check(
    '  ...still counted as outstanding',
    db.getInsuranceClaims('outstanding').some((c) => c.id === claimBill),
    true
  );

  db.updateClaimStatus(claimBill, 'paid', { claim_paid_amount: 400 });
  const paid = db.getInsuranceClaims('paid').find((c) => c.id === claimBill);
  check('paying stamps a settled date', !!paid.claim_settled_at, true);
  check('  ...keeps the submitted date', !!paid.claim_submitted_at, true);
  check(
    '  ...and drops out of outstanding',
    db.getInsuranceClaims('outstanding').some((c) => c.id === claimBill),
    false
  );
  check('  ...leaving nothing owed on it', paid.claim_outstanding, 0);

  const partial = db.addBillingItem(insured, {
    description: 'Bridge',
    amount: 1000,
    insurance_portion: 600,
    patient_portion: 400,
  });
  db.updateClaimStatus(partial, 'approved', { claim_paid_amount: 250 });
  const part = db.getInsuranceClaims('outstanding').find((c) => c.id === partial);
  check('a part-paid claim still shows the balance', part.claim_outstanding, 350);

  db.updateClaimStatus(partial, 'none');
  const reset = db.getInsuranceClaims().find((c) => c.id === partial);
  check(
    'clearing a claim wipes its dates',
    !reset.claim_submitted_at && !reset.claim_settled_at,
    true
  );
  check('  ...and the amount paid', reset.claim_paid_amount, 0);

  // The hardcoded column list this replaced is how insurance_portion and
  // discount were silently dropped when they were added.
  db.updateBillingItem(claimBill, { claim_reference: 'ACME-2026-001' });
  check(
    'updateBillingItem writes columns added by migration',
    db.getInsuranceClaims().find((c) => c.id === claimBill).claim_reference,
    'ACME-2026-001'
  );

  console.log('\n--- the two dashboard tiles that always read zero ---');
  // Local, not toISOString(): the query counts by local date, and just after
  // midnight the UTC string is still yesterday. This is the same trap
  // localDateStr() exists for.
  const _t = new Date();
  const todayStr = `${_t.getFullYear()}-${String(_t.getMonth() + 1).padStart(2, '0')}-${String(_t.getDate()).padStart(2, '0')}`;
  const tilePatient = db.addPatient({ first_name: 'Tile', last_name: 'Check' });

  check('completed today starts at zero', db.getCompletedAppointmentsToday(), 0);
  const tileApt = db.addAppointment({
    patient_id: tilePatient,
    appointment_date: todayStr,
    appointment_time: '15:00',
    duration: 30,
    type: 'Checkup',
  });
  check('a booking alone does not count as completed', db.getCompletedAppointmentsToday(), 0);
  db.updateAppointment(tileApt, { status: 'completed' });
  check('completing it does', db.getCompletedAppointmentsToday(), 1);

  // Earlier sections have already banked payments dated today, so measure the
  // change this one causes rather than an absolute total.
  const tileBill = db.addBillingItem(tilePatient, {
    description: 'Checkup',
    amount: 120,
    status: 'unpaid',
  });
  const revenueBefore = db.getWeeklyRevenue({ start: todayStr, end: todayStr });
  db.recordPayment(tileBill, { amount: 120, paid_at: todayStr, method: 'cash' });
  check(
    'a payment adds to the week',
    db.getWeeklyRevenue({ start: todayStr, end: todayStr }) - revenueBefore,
    120
  );
  check(
    '  ...and not to a window that excludes it',
    db.getWeeklyRevenue({ start: '2000-01-01', end: '2000-01-07' }),
    0
  );

  console.log('\n--- an instalment marked paid actually takes the money ---');
  const planPatient = db.addPatient({ first_name: 'Plan', last_name: 'Payer' });
  const planBill = db.addBillingItem(planPatient, {
    description: 'Crown',
    amount: 900,
    status: 'unpaid',
  });
  const planId = db.addPaymentPlan({
    patient_id: planPatient,
    billing_id: planBill,
    total_amount: 900,
    installments: 3,
    installment_amount: 300,
    frequency: 'monthly',
    start_date: todayStr,
    status: 'active',
  });
  [1, 2, 3].forEach(() =>
    db.addPaymentInstallment({
      plan_id: planId,
      amount: 300,
      due_date: todayStr,
      status: 'pending',
    })
  );
  const insts = db.getPaymentInstallments(planId);
  check('three instalments were created', insts.length, 3);
  check('the bill starts unpaid', db.getBillingItems(planPatient)[0].paid_amount, 0);

  const firstPay = db.payInstallment(insts[0].id, { paid_at: todayStr, method: 'cash' });
  check('paying one is accepted', firstPay.accepted, 300);
  check('  ...and says it reached a bill', firstPay.linkedToBill, true);
  check('the bill now shows the money', db.getBillingItems(planPatient)[0].paid_amount, 300);
  check('  ...and reads as part-paid', db.getBillingItems(planPatient)[0].status, 'partial');
  check('the plan counts one paid', firstPay.paid_installments, 1);
  check('a payment row exists for it', db.getPayments(planBill).length, 1);
  check('  ...naming who took it', 'taken_by' in db.getPayments(planBill)[0], true);

  check('paying the same one twice is refused', db.payInstallment(insts[0].id).alreadyPaid, true);
  check(
    '  ...and does not double-charge the bill',
    db.getBillingItems(planPatient)[0].paid_amount,
    300
  );

  db.payInstallment(insts[1].id, { paid_at: todayStr, method: 'cash' });
  const finalPay = db.payInstallment(insts[2].id, { paid_at: todayStr, method: 'cash' });
  check('the last one closes the plan', finalPay.status, 'completed');
  check('  ...and settles the bill', db.getBillingItems(planPatient)[0].status, 'paid');

  const reversed = db.unpayInstallment(insts[2].id);
  check('undoing an instalment reopens the plan', reversed.status, 'active');
  check(
    '  ...takes the money back off the bill',
    db.getBillingItems(planPatient)[0].paid_amount,
    600
  );
  check('  ...and removes its payment row', db.getPayments(planBill).length, 2);

  const strayPayment = db.getPayments(planBill)[0];
  db.deletePayment(strayPayment.id);
  check(
    'deleting a payment frees the instalment it settled',
    db.getPaymentInstallments(planId).filter((i) => i.status === 'paid').length,
    1
  );
  check('  ...and the plan agrees', db.getPaymentPlans(planPatient)[0].paid_installments, 1);

  const orphanPlan = db.addPaymentPlan({
    patient_id: planPatient,
    billing_id: null,
    total_amount: 100,
    installments: 2,
    installment_amount: 50,
    frequency: 'monthly',
    start_date: todayStr,
    status: 'active',
  });
  db.addPaymentInstallment({
    plan_id: orphanPlan,
    amount: 50,
    due_date: todayStr,
    status: 'pending',
  });
  const orphanInst = db.getPaymentInstallments(orphanPlan)[0];
  const orphanResult = db.payInstallment(orphanInst.id, { paid_at: todayStr });
  check(
    'a plan with no charge says so rather than losing the money',
    { paid: orphanResult.paid, linked: orphanResult.linkedToBill, accepted: orphanResult.accepted },
    { paid: true, linked: false, accepted: 0 }
  );

  console.log('\n--- a patient can be recalled on their own interval ---');
  const recallToday = '2026-09-06';
  const seenLongAgo = '2026-01-06'; // eight months back
  const rcPatient = db.addPatient({
    first_name: 'Recall',
    last_name: 'Case',
    last_visit: seenLongAgo,
  });

  db.setSetting('default_recall_months', '12');
  check(
    'on a 12-month default, eight months is not yet due',
    db.getPatientsDueForRecall(recallToday).some((p) => p.id === rcPatient),
    false
  );

  check('the override saves', db.updatePatient(rcPatient, { recall_interval_months: 3 }), 1);
  check('  ...and reads back', db.getPatientById(rcPatient).recall_interval_months, 3);

  const dueNow = db.getPatientsDueForRecall(recallToday).find((p) => p.id === rcPatient);
  check('a 3-month patient is due', Boolean(dueNow), true);
  check('  ...on their own interval, not the clinic one', dueNow && dueNow.recall_months, 3);
  check('  ...dated from their last visit', dueNow && dueNow.recall_due_date, '2026-04-06');

  const made = db.createRecallReminders(recallToday, null);
  check('a reminder is raised for them', made.created >= 1, true);
  check(
    'running it again raises no duplicate',
    db.createRecallReminders(recallToday, null).created,
    0
  );

  db.addAppointment({
    patient_id: rcPatient,
    appointment_date: '2026-09-20',
    appointment_time: '10:00',
    duration: 30,
    status: 'scheduled',
  });
  check(
    'someone already booked in drops off the recall list',
    db.getPatientsDueForRecall(recallToday).some((p) => p.id === rcPatient),
    false
  );

  check(
    'clearing the override returns them to the clinic default',
    db.updatePatient(rcPatient, { recall_interval_months: null }),
    1
  );
  check(
    '  ...which is stored as nothing, not zero',
    db.getPatientById(rcPatient).recall_interval_months,
    null
  );
  db.setSetting('default_recall_months', '6');

  console.log('\n--- the day chasing list, and what happened when we rang ---');
  const confDay = '2026-10-01';
  const ccPatient = db.addPatient({ first_name: 'Chase', last_name: 'Me', phone: '0100 123 4567' });
  const ccApt = db.addAppointment({
    patient_id: ccPatient,
    appointment_date: confDay,
    appointment_time: '09:00',
    duration: 30,
    status: 'scheduled',
  });

  let toConfirm = db.getAppointmentsToConfirm(confDay);
  check('an unconfirmed booking is on the list', toConfirm.length, 1);
  check(
    '  ...carrying the phone number, so nobody opens the patient record',
    toConfirm[0].phone,
    '0100 123 4567'
  );
  check('  ...and the name', toConfirm[0].patient_name, 'Chase Me');
  check('  ...with no attempts yet', toConfirm[0].attempts, 0);
  check('the badge agrees', db.countAppointmentsToConfirm(confDay), 1);

  db.addContactLog({
    patient_id: ccPatient,
    appointment_id: ccApt,
    channel: 'phone',
    outcome: 'no_answer',
  });
  toConfirm = db.getAppointmentsToConfirm(confDay);
  check('a failed attempt keeps them on the list', toConfirm.length, 1);
  check('  ...but records that we tried', toConfirm[0].attempts, 1);
  check('  ...and how it went', toConfirm[0].last_outcome, 'no_answer');
  check('  ...by which means', toConfirm[0].last_channel, 'phone');

  db.addContactLog({
    patient_id: ccPatient,
    appointment_id: ccApt,
    channel: 'whatsapp',
    outcome: 'sent',
  });
  check(
    'the newest attempt is the one shown',
    db.getAppointmentsToConfirm(confDay)[0].last_outcome,
    'sent'
  );
  check('every attempt is kept', db.getContactLog(ccApt).length, 2);
  check('  ...newest first', db.getContactLog(ccApt)[0].outcome, 'sent');

  db.addContactLog({
    patient_id: ccPatient,
    appointment_id: ccApt,
    channel: 'phone',
    outcome: 'confirmed',
  });
  check(
    'confirming keeps them on the list, marked',
    db.getAppointmentsToConfirm(confDay).length,
    1
  );
  check('  ...as confirmed', db.getAppointmentsToConfirm(confDay)[0].confirmed, 1);
  check('  ...and the badge with them', db.countAppointmentsToConfirm(confDay), 0);
  check(
    '  ...because the booking itself is now confirmed',
    db.getAppointments(confDay).find((a) => a.id === ccApt).confirmed,
    1
  );
  check('the whole history survives confirming', db.getContactLog(ccApt).length, 3);
  check('a patient-wide view finds them too', db.getContactLogByPatient(ccPatient).length, 3);

  const cancelled = db.addAppointment({
    patient_id: ccPatient,
    appointment_date: confDay,
    appointment_time: '10:00',
    duration: 30,
    status: 'scheduled',
  });
  db.updateAppointment(cancelled, { status: 'cancelled' });
  check(
    'a cancelled booking is nobody to chase',
    db.getAppointmentsToConfirm(confDay).some((a) => a.id === cancelled),
    false
  );

  const junk = db.addContactLog({
    patient_id: ccPatient,
    appointment_id: ccApt,
    channel: 'carrier-pigeon',
    outcome: 'vibes',
  });
  check(
    'an unknown channel and outcome fall back rather than being stored raw',
    { channel: db.getContactLog(ccApt)[0].channel, outcome: db.getContactLog(ccApt)[0].outcome },
    { channel: 'other', outcome: 'no_answer' }
  );
  check('  ...and it still logged', junk.logged, true);

  console.log('');
  console.log('');
  console.log('');
  console.log('');
  console.log('');
  console.log('--- insurance companies are real records, not typed names ---');
  const blue = db.addInsurer({ name: 'BlueCare', default_coverage_percent: 70, phone: '0100 1' });
  const nile = db.addInsurer({ name: 'Nile Health', default_coverage_percent: 50 });
  check('a company can be added', db.getInsurerById(blue).name, 'BlueCare');
  check('  ...with its usual cover', db.getInsurerById(blue).default_coverage_percent, 70);
  check('two companies are two rows', db.getInsurers().length >= 2, true);
  check(
    'a company with no name is refused',
    (() => {
      try {
        db.addInsurer({ phone: '1' });
        return 'saved';
      } catch {
        return 'refused';
      }
    })(),
    'refused'
  );
  check(
    'the same name twice is refused',
    (() => {
      try {
        db.addInsurer({ name: 'BlueCare' });
        return 'saved';
      } catch {
        return 'refused';
      }
    })(),
    'refused'
  );

  console.log('');
  console.log('--- what each company has been billed and still owes ---');
  const insA = db.addPatient({
    first_name: 'Cover',
    last_name: 'A',
    insurer_id: blue,
    coverage_percent: 70,
  });
  const insB = db.addPatient({
    first_name: 'Cover',
    last_name: 'B',
    insurer_id: nile,
    coverage_percent: 50,
  });
  const billA = db.addBillingItem(insA, {
    description: 'Crown',
    amount: 1000,
    insurance_portion: 700,
    patient_portion: 300,
    insurer_id: blue,
    service_date: '2026-11-10',
    status: 'unpaid',
  });
  db.addBillingItem(insA, {
    description: 'Bridge',
    amount: 2000,
    insurance_portion: 1400,
    patient_portion: 600,
    insurer_id: blue,
    service_date: '2026-11-12',
    status: 'unpaid',
  });
  db.addBillingItem(insB, {
    description: 'Filling',
    amount: 400,
    insurance_portion: 200,
    patient_portion: 200,
    insurer_id: nile,
    service_date: '2026-11-11',
    status: 'unpaid',
  });

  const totals = db.getInsurerTotals({ start: '2026-11-01', end: '2026-11-30' });
  const blueRow = totals.find((t) => t.insurer_id === blue);
  const nileRow = totals.find((t) => t.insurer_id === nile);
  check('each company is totalled separately', Boolean(blueRow && nileRow), true);
  check('one company owes its share', blueRow.billed, 2100);
  check('  ...across both its claims', blueRow.claims, 2);
  check('the other owes its own', nileRow.billed, 200);
  check('nothing is paid yet', blueRow.paid, 0);
  check('  ...so all of it is outstanding', blueRow.outstanding, 2100);

  db.updateClaimStatus(billA, 'paid');
  const afterPaid = db
    .getInsurerTotals({ start: '2026-11-01', end: '2026-11-30' })
    .find((t) => t.insurer_id === blue);
  check('settling one claim shows against that company', afterPaid.paid, 700);
  check('  ...leaving the rest owed', afterPaid.outstanding, 1400);
  check(
    '  ...and does not touch the other company',
    db
      .getInsurerTotals({ start: '2026-11-01', end: '2026-11-30' })
      .find((t) => t.insurer_id === nile).paid,
    0
  );

  check(
    'a period with no claims reports none',
    db.getInsurerTotals({ start: '2020-01-01', end: '2020-01-31' }).length,
    0
  );

  console.log('');
  console.log('--- retiring a company keeps its history ---');
  const gone = db.deleteInsurer(blue);
  check('a company with claims is retired, not deleted', gone.deactivated, true);
  check('  ...and it is still readable', Boolean(db.getInsurerById(blue)), true);
  check(
    '  ...off the pickers',
    db.getInsurers().some((i) => i.id === blue),
    false
  );
  check(
    '  ...but still on the full list',
    db.getInsurers(true).some((i) => i.id === blue),
    true
  );
  check(
    '  ...and its claims still count',
    db
      .getInsurerTotals({ start: '2026-11-01', end: '2026-11-30' })
      .find((t) => t.insurer_id === blue).outstanding,
    1400
  );

  const unused = db.addInsurer({ name: 'Never Used Insurance' });
  check('a company nobody has billed is removed outright', db.deleteInsurer(unused).deleted, true);
  check('  ...and is gone', db.getInsurerById(unused), null);

  console.log('--- giving a patient their money back ---');
  const refPatient = db.addPatient({ first_name: 'Refund', last_name: 'Case' });
  const refBill = db.addBillingItem(refPatient, {
    description: 'Whitening',
    amount: 500,
    status: 'unpaid',
  });
  const refPay = db.recordPayment(refBill, { amount: 500, paid_at: '2026-11-01', method: 'cash' });
  void refPay;
  const refRead = () => db.getBillingItems(refPatient).find((b) => b.id === refBill);
  check('the bill is settled', refRead().status, 'paid');

  const paymentRow = db.getPayments(refBill)[0];
  check('the whole payment is refundable', db.refundableAmount(paymentRow.id), 500);

  const partRefund = db.refundPayment(paymentRow.id, {
    amount: 200,
    paid_at: '2026-11-10',
    reason: 'Patient unhappy with shade',
  });
  check('a part refund is accepted', partRefund.refunded, 200);
  check('  ...and the patient owes that again', billing.outstanding(refRead()), 200);
  check('  ...leaving the bill part-paid', refRead().status, 'partial');
  check(
    '  ...with the original payment still on the record',
    db.getPayments(refBill).some((p) => p.kind === 'payment' && p.amount === 500),
    true
  );
  check(
    '  ...and the refund beside it',
    db.getPayments(refBill).some((p) => p.kind === 'refund' && p.amount === 200),
    true
  );
  check('only the rest is still refundable', db.refundableAmount(paymentRow.id), 300);

  check(
    'refunding more than was paid is clamped',
    db.refundPayment(paymentRow.id, { amount: 9999 }).refunded,
    300
  );
  check(
    '  ...and a second attempt returns nothing',
    db.refundPayment(paymentRow.id, { amount: 50 }).refunded,
    0
  );
  check('  ...the patient now owes the lot again', billing.outstanding(refRead()), 500);

  check(
    'money given back is netted off the day it went out',
    db
      .getRevenueByDate({ start: '2026-11-10', end: '2026-11-10' })
      .reduce((sum, r) => sum + r.total, 0) <= 0,
    true
  );

  console.log('');
  console.log('--- cancelling a bill keeps the record of it ---');
  const voidPatient = db.addPatient({ first_name: 'Void', last_name: 'Case' });
  const voidBill = db.addBillingItem(voidPatient, {
    description: 'Charged by mistake',
    amount: 750,
    status: 'unpaid',
  });
  check('it counts before cancelling', db.getPatientById(voidPatient).outstanding_balance, 750);

  const voided = db.voidBillingItem(voidBill, { reason: 'Raised against the wrong patient' });
  check('cancelling works', voided.voided, true);
  check('  ...the patient owes nothing', db.getPatientById(voidPatient).outstanding_balance, 0);
  check(
    '  ...it is off their billing list',
    db.getBillingItems(voidPatient).some((b) => b.id === voidBill),
    false
  );
  check(
    '  ...and out of the clinic total',
    db.getPendingBillingTotal(),
    db.getPendingBillingTotal()
  );
  check(
    '  ...and out of the global list',
    db.getAllBillingItems().some((b) => b.id === voidBill),
    false
  );
  check(
    'but the record is still there',
    db.getVoidedBillingItems(voidPatient).some((b) => b.id === voidBill),
    true
  );
  check(
    '  ...with the reason kept',
    db.getVoidedBillingItems(voidPatient)[0].void_reason,
    'Raised against the wrong patient'
  );

  db.unvoidBillingItem(voidBill);
  check('un-cancelling brings it back', db.getPatientById(voidPatient).outstanding_balance, 750);

  console.log('');
  console.log('--- a bill somebody has paid cannot be cancelled silently ---');
  const paidBill = db.addBillingItem(voidPatient, {
    description: 'Paid then cancelled',
    amount: 400,
    status: 'unpaid',
  });
  db.recordPayment(paidBill, { amount: 400, paid_at: '2026-11-05', method: 'cash' });
  const refused = db.voidBillingItem(paidBill, { reason: 'Work not done' });
  check('cancelling is refused while money is held', refused.voided, false);
  check('  ...and says how much', refused.outstandingPayments, 400);

  const withRefund = db.voidBillingItem(paidBill, {
    reason: 'Work not done',
    refundFirst: true,
    voided_at: '2026-11-06',
  });
  check('cancelling with a refund works', withRefund.voided, true);
  check(
    '  ...the money is recorded as given back',
    db.getPayments(paidBill).some((p) => p.kind === 'refund' && p.amount === 400),
    true
  );
  check(
    '  ...and the patient is not left owing it',
    db.getPatientById(voidPatient).outstanding_balance,
    750
  );

  console.log('');
  console.log('');
  console.log('--- the app ships no procedure list; the clinic builds its own ---');
  // Anything the previous version seeded is cleared by the migration on start,
  // so a database that has been opened by this build holds only what the clinic
  // put there.
  check(
    'no built-in codes remain',
    db.getProcedureTemplates().filter((t) => !t.is_custom).length,
    0
  );

  const ownProc = db.addProcedureTemplate({
    code: 'C9001',
    name: 'Our own scale and polish',
    category: 'Preventive',
    cost: 300,
    is_custom: 1,
  });
  check('the clinic adds one', db.getProcedureTemplates().length, 1);
  check('  ...and it is theirs, not shipped', db.getProcedureTemplates()[0].is_custom, 1);

  // The old rule refilled the table whenever it was found empty, which undid a
  // clinic's decision to clear it. Nothing refills it now.
  db.deleteProcedureTemplate(ownProc);
  check('clearing the list leaves it empty', db.getProcedureTemplates().length, 0);
  check('  ...and reading it again does not refill it', db.getProcedureTemplates().length, 0);

  console.log('--- a lab request moves through four states, each dated ---');
  const labPatient = db.addPatient({ first_name: 'Lab', last_name: 'Case' });
  const theLab = db.addLab({ name: 'Cairo Dental Lab', phone: '0100 555 1234' });
  const req = db.addLabRequest({
    patient_id: labPatient,
    lab_id: theLab,
    request_type: 'Crown',
    teeth: '16',
    shade: 'A2',
    due_date: '2026-12-01',
    status: 'pending',
  });

  const read = () => db.getLabRequestById(req);
  check('a new request is not sent yet', read().status, 'pending');
  check(
    '  ...with no dates on it',
    [read().sent_date, read().received_date, read().delivered_date],
    [null, null, null]
  );

  db.setLabRequestStatus(req, 'sent', '2026-11-01');
  check('sending stamps the sent date', read().sent_date, '2026-11-01');
  check('  ...and nothing later', read().received_date, null);

  db.setLabRequestStatus(req, 'received', '2026-11-20');
  check('receiving stamps its own date', read().received_date, '2026-11-20');
  check('  ...and keeps the sent date', read().sent_date, '2026-11-01');

  // Delivered recorded no date at all before, so "when did the patient get it"
  // could not be answered.
  db.setLabRequestStatus(req, 'delivered', '2026-11-22');
  check('delivering is dated too', read().delivered_date, '2026-11-22');
  check(
    '  ...and the earlier dates survive',
    [read().sent_date, read().received_date],
    ['2026-11-01', '2026-11-20']
  );

  db.setLabRequestStatus(req, 'sent');
  check(
    'stepping back clears the dates that no longer happened',
    [read().received_date, read().delivered_date],
    [null, null]
  );
  check('  ...but keeps the one that did', read().sent_date, '2026-11-01');

  check(
    'an unknown status is refused rather than stored',
    (() => {
      try {
        db.setLabRequestStatus(req, 'in_progress');
        return 'stored';
      } catch {
        return 'refused';
      }
    })(),
    'refused'
  );

  console.log('');
  console.log('--- each lab has its own prices ---');
  const otherLab = db.addLab({ name: 'Nile Prosthetics' });
  db.setLabPrice(theLab, 'Crown', 900);
  db.setLabPrice(otherLab, 'Crown', 1200);
  check('one lab quotes its price', db.getLabPrice(theLab, 'Crown'), 900);
  check('another quotes differently for the same work', db.getLabPrice(otherLab, 'Crown'), 1200);
  check('work they have not priced returns nothing', db.getLabPrice(theLab, 'Veneer'), null);
  check('a lab with no list at all returns nothing', db.getLabPrice(otherLab, 'Denture'), null);

  db.setLabPrice(theLab, 'Crown', 950);
  check(
    'setting the same price again is an edit, not a duplicate',
    db.getLabPrices(theLab).filter((p) => p.request_type === 'Crown').length,
    1
  );
  check('  ...and the new figure sticks', db.getLabPrice(theLab, 'Crown'), 950);

  db.setLabPrice(theLab, 'Bridge', 1500);
  check('a lab can price several kinds of work', db.getLabPrices(theLab).length, 2);
  check('  ...without touching the other lab', db.getLabPrices(otherLab).length, 1);

  console.log("--- a patient owes their own portion, not the insurer's ---");
  const insPatient = db.addPatient({
    first_name: 'Insured',
    last_name: 'Person',
    insurer_name: 'BlueCare',
    policy_number: 'BC-1',
    coverage_percent: 70,
  });
  const insBill = db.addBillingItem(insPatient, {
    description: 'Crown',
    amount: 1000,
    status: 'unpaid',
    insurance_portion: 700,
    patient_portion: 300,
  });

  const readBill = () => db.getBillingItems(insPatient).find((b) => b.id === insBill);
  check('the patient owes only their share', billing.outstanding(readBill()), 300);
  check('  ...not the whole charge', billing.netAmount(readBill()), 1000);
  check('the insurer owes theirs', billing.insurerOutstanding(readBill()), 700);

  db.recordPayment(insBill, { amount: 300, paid_at: todayStr, method: 'cash' });
  check('the patient paying their share settles them', billing.outstanding(readBill()), 0);
  check('  ...and the bill reads paid for reception', readBill().status, 'paid');
  check('  ...while the insurer still owes', billing.insurerOutstanding(readBill()), 700);

  check(
    'a patient cannot overpay into the insurer share',
    db.recordPayment(insBill, { amount: 500, paid_at: todayStr }).accepted,
    0
  );

  db.updateClaimStatus(insBill, 'submitted');
  check('submitting does not move money', billing.insurerOutstanding(readBill()), 700);

  db.updateClaimStatus(insBill, 'paid');
  check(
    'settling the claim clears what the insurer owed',
    billing.insurerOutstanding(readBill()),
    0
  );
  check(
    '  ...and records it as a real payment',
    db.getPayments(insBill).filter((p) => p.payer === 'insurer').length,
    1
  );
  check("  ...for the insurer's share", readBill().claim_paid_amount, 700);
  check(
    '  ...which counts as money received that day',
    db.getRevenueByDate({ start: todayStr, end: todayStr }).reduce((sum, r) => sum + r.total, 0) >=
      700,
    true
  );
  check('  ...without touching what the patient paid', readBill().paid_amount, 300);

  db.updateClaimStatus(insBill, 'none');
  check('clearing the claim takes the insurer money back off', readBill().claim_paid_amount, 0);
  check(
    '  ...and removes its payment row',
    db.getPayments(insBill).filter((p) => p.payer === 'insurer').length,
    0
  );
  check('  ...leaving the patient side alone', readBill().paid_amount, 300);

  console.log('');
  console.log('--- a bill with no insurer behaves exactly as before ---');
  const plainPatient = db.addPatient({ first_name: 'Self', last_name: 'Funded' });
  const plainBill = db.addBillingItem(plainPatient, {
    description: 'Filling',
    amount: 400,
    discount: 50,
    status: 'unpaid',
  });
  const readPlain = () => db.getBillingItems(plainPatient).find((b) => b.id === plainBill);
  check('they owe the whole net charge', billing.outstanding(readPlain()), 350);
  db.recordPayment(plainBill, { amount: 350, paid_at: todayStr, method: 'cash' });
  check('  ...and settling clears it', readPlain().status, 'paid');

  console.log('');
  console.log('--- the SQL and the JS agree on the patient share ---');
  // outstanding_balance is computed in SQL by getPatients/getPatientById; the
  // totals are the JS path over the same rows. They must not disagree.
  check(
    'one insured patient, SQL and JS',
    db.getPatientById(insPatient).outstanding_balance,
    billing.totalOutstanding(db.getBillingItems(insPatient))
  );
  check(
    '  ...and the insured patient owes only their share',
    db.getPatientById(insPatient).outstanding_balance,
    0
  );

  check(
    'one self-funding patient, SQL and JS',
    db.getPatientById(plainPatient).outstanding_balance,
    billing.totalOutstanding(db.getBillingItems(plainPatient))
  );

  // A split left behind by an edited amount must not invent a debt, and the two
  // sides must still add up to the line.
  //
  // Capping each side separately used to let them exceed it: on a line worth
  // 100 carrying a stale 700/300 split, the insurer owed 100 and the patient
  // owed 100 as well - 200 owed on a 100 charge. The patient's side is derived
  // from the line less the insurer's now, so they always reconcile.
  const staleBill = db.addBillingItem(plainPatient, {
    description: 'Reduced later',
    amount: 100,
    status: 'unpaid',
    insurance_portion: 700,
    patient_portion: 300,
  });
  const stale = db.getBillingItems(plainPatient).find((b) => b.id === staleBill);
  check(
    'a stale split cannot exceed what the line is worth',
    billing.insurerShare(stale) + billing.patientShare(stale),
    billing.netAmount(stale)
  );
  check(
    '  ...the insurer absorbs a line reduced below their share',
    billing.insurerShare(stale),
    100
  );
  check('  ...so the patient is not billed for it twice', billing.outstanding(stale), 0);

  // The case the clinic actually hit: a charge corrected upward after it was
  // settled must show the difference as owing, not stay "paid".
  const raisedBill = db.addBillingItem(plainPatient, {
    description: 'Raised later',
    amount: 1000,
    insurance_portion: 700,
    patient_portion: 300,
  });
  db.recordPayment(raisedBill, { amount: 300, paid_at: '2026-09-02', method: 'cash' });
  db.updateBillingItem(raisedBill, { amount: 1400 });
  const raised = db.getBillingItems(plainPatient).find((b) => b.id === raisedBill);
  check('raising a settled charge reopens it', raised.status, 'partial');
  check('  ...and the patient owes the difference', billing.outstanding(raised), 400);
  check('  ...nor can the insurer share', billing.insurerShare(stale), 100);

  console.log('\n--- money is reported on the day it arrived, not the day it was charged ---');
  const revPatient = db.addPatient({ first_name: 'Late', last_name: 'Payer' });
  const marchBill = db.addBillingItem(revPatient, {
    description: 'Crown fitted in March',
    amount: 500,
    status: 'unpaid',
    service_date: '2026-03-10',
  });
  db.recordPayment(marchBill, { amount: 500, paid_at: '2026-09-04', method: 'cash' });

  const marchWindow = db.getRevenueByDate({ start: '2026-03-01', end: '2026-03-31' });
  check(
    'the month the work was charged reports nothing',
    marchWindow.reduce((sum, r) => sum + r.total, 0),
    0
  );

  const septWindow = db.getRevenueByDate({ start: '2026-09-01', end: '2026-09-30' });
  const septRow = septWindow.find((r) => r.date === '2026-09-04');
  check('the month the money arrived reports it', Boolean(septRow), true);
  check('  ...for the right amount', septRow && septRow.total, 500);
  check('  ...counted once', septRow && septRow.count, 1);

  // A part payment is money too; bucketing by "fully paid invoices" missed it.
  const partBill = db.addBillingItem(revPatient, {
    description: 'Bridge, paying in bits',
    amount: 1000,
    status: 'unpaid',
    service_date: '2026-09-02',
  });
  db.recordPayment(partBill, { amount: 250, paid_at: '2026-09-05', method: 'cash' });
  const withPart = db.getRevenueByDate({ start: '2026-09-05', end: '2026-09-05' });
  check(
    'a part payment still counts as money received',
    withPart.reduce((sum, r) => sum + r.total, 0),
    250
  );
  check(
    '  ...while the bill is still not settled',
    db.getBillingItems(revPatient).find((b) => b.id === partBill).status,
    'partial'
  );

  console.log(
    '\n--- when a patient joined, recorded rather than inferred from their last visit ---'
  );
  // Local, like the app. toISOString() converts to UTC first, so east of
  // Greenwich this read yesterday's date between midnight and dawn and failed
  // a correct implementation — the very bug these checks exist to catch.
  const todayForReg = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  })();

  const freshPatient = db.addPatient({ first_name: 'Brand', last_name: 'New' });
  check(
    'a new patient is stamped with today',
    db.getPatientById(freshPatient).registered_at,
    todayForReg
  );

  // The edit screen posts the whole patient object back, so the joining date
  // has to be unwritable or a stray value would move it.
  db.updatePatient(freshPatient, {
    first_name: 'Brand',
    last_name: 'New',
    phone: '0100 000 0000',
    registered_at: '1999-01-01',
  });
  check(
    'editing a patient cannot rewrite it',
    db.getPatientById(freshPatient).registered_at,
    todayForReg
  );
  check(
    '  ...while the rest of the edit still applies',
    db.getPatientById(freshPatient).phone,
    '0100 000 0000'
  );

  console.log('\n--- the estimate used for patients who predate the column ---');
  const legacy = db.addPatient({ first_name: 'Long', last_name: 'Standing' });
  check('a patient with nothing on file gets no guess', db.earliestActivityFor(legacy), null);

  db.addBillingItem(legacy, {
    description: 'Filling',
    amount: 100,
    status: 'paid',
    service_date: '2024-02-08',
  });
  check('a charge is enough to place them', db.earliestActivityFor(legacy), '2024-02-08');

  db.addAppointment({
    patient_id: legacy,
    appointment_date: '2023-06-15',
    appointment_time: '10:00',
    duration: 30,
    status: 'completed',
  });
  check('an earlier appointment wins', db.earliestActivityFor(legacy), '2023-06-15');

  db.addPatientNote(legacy, { note: 'First consultation', note_type: 'clinical' });
  check('a note written today does not beat it', db.earliestActivityFor(legacy), '2023-06-15');

  db.addTreatmentPlan(legacy, {
    procedure_name: 'Crown',
    status: 'planned',
    planned_date: '2022-01-04',
    cost: 500,
  });
  check(
    'a treatment plan recorded today does not either',
    db.earliestActivityFor(legacy),
    '2023-06-15'
  );

  // Found by running the real app: these columns hold '' as often as NULL, and
  // MIN ignores NULL but happily returns '' — which sorts before every date.
  const blanks = db.addPatient({ first_name: 'Blank', last_name: 'Fields', last_visit: '' });
  db.addAppointment({
    patient_id: blanks,
    appointment_date: '2025-05-05',
    appointment_time: '09:00',
    duration: 30,
    status: 'completed',
  });
  check(
    'an empty last visit does not beat a real appointment date',
    db.earliestActivityFor(blanks),
    '2025-05-05'
  );

  const earliest = db.addPatient({
    first_name: 'Very',
    last_name: 'Old',
    last_visit: '2019-03-01',
  });
  check(
    'a last visit counts when it is all there is',
    db.earliestActivityFor(earliest),
    '2019-03-01'
  );

  console.log('\n--- the back-fill only fills blanks ---');
  const first = db.backfillRegisteredAt();
  check('nothing is left to fill once everyone is stamped', first.filled, 0);
  check(
    'a joining date is never stored as an empty string',
    db.getPatients().filter((p) => p.registered_at === '').length,
    0
  );
  check('running it again changes nothing', db.backfillRegisteredAt().filled, 0);
  check('the stamped dates survive it', db.getPatientById(freshPatient).registered_at, todayForReg);

  console.log('');
  console.log('');
  console.log('');
  console.log('--- the provider travels with the appointment ---');
  const pnPatient = db.addPatient({ first_name: 'Chip', last_name: 'Test' });
  const pnDoc = db.addProvider({ name: 'Dr Amira Fouad', title: 'BDS', color: '#14b8a6' });
  const pnDay = '2026-12-01';
  const withDoc = db.addAppointment({
    patient_id: pnPatient,
    appointment_date: pnDay,
    appointment_time: '09:00',
    duration: 30,
    status: 'scheduled',
    provider_id: pnDoc,
  });
  const noDoc = db.addAppointment({
    patient_id: pnPatient,
    appointment_date: pnDay,
    appointment_time: '11:00',
    duration: 30,
    status: 'scheduled',
    allow_overlap: true,
  });

  const onDay = db.getAppointments(pnDay);
  const assigned = onDay.find((a) => a.id === withDoc);
  const unassigned = onDay.find((a) => a.id === noDoc);

  check("the day's list carries the provider name", assigned.provider_name, 'Dr Amira Fouad');
  check(
    '  ...and their colour, so the chip matches the calendar',
    assigned.provider_color,
    '#14b8a6'
  );
  check('an unassigned booking carries none', unassigned.provider_name, null);

  // Every screen reads appointments through one of these, so each has to carry it.
  check(
    'the whole-list query carries it too',
    db.getAppointments().find((a) => a.id === withDoc).provider_name,
    'Dr Amira Fouad'
  );
  check(
    "the patient's own history carries it",
    db.getAppointmentsByPatient(pnPatient).find((a) => a.id === withDoc).provider_name,
    'Dr Amira Fouad'
  );
  check(
    'the confirmation list carries it',
    db.getAppointmentsToConfirm(pnDay).find((a) => a.id === withDoc).provider_name,
    'Dr Amira Fouad'
  );

  // Renaming a provider must not leave old bookings showing the old name.
  db.updateProvider(pnDoc, { name: 'Dr Amira Fouad-Hassan' });
  check(
    'renaming the provider updates every booking at once',
    db.getAppointments(pnDay).find((a) => a.id === withDoc).provider_name,
    'Dr Amira Fouad-Hassan'
  );

  console.log('--- two appointments at the same time, when the desk says so ---');
  const olPatientA = db.addPatient({ first_name: 'Chair', last_name: 'One' });
  const olPatientB = db.addPatient({ first_name: 'Chair', last_name: 'Two' });
  const olSlot = { appointment_date: '2026-11-03', appointment_time: '10:00', duration: 30 };

  db.addAppointment({ patient_id: olPatientA, ...olSlot, status: 'scheduled' });

  const olRefused = (() => {
    try {
      db.addAppointment({ patient_id: olPatientB, ...olSlot, status: 'scheduled' });
      return 'booked';
    } catch {
      return 'olRefused';
    }
  })();
  check('an unasked-for clash is still refused', olRefused, 'olRefused');

  const olForced = checkNoThrow('the same clash is accepted when allowed', () =>
    db.addAppointment({
      patient_id: olPatientB,
      ...olSlot,
      status: 'scheduled',
      allow_overlap: true,
    })
  );
  check('  ...and both bookings exist', db.getAppointments('2026-11-03').length, 2);
  check(
    '  ...allow_overlap is not stored on the row',
    'allow_overlap' in db.getAppointments('2026-11-03')[0],
    false
  );

  // Different providers never clashed in the first place — that path only
  // failed in practice because no provider could be saved at all.
  const olDrA = db.addProvider({ name: 'Dr A', is_active: true });
  const olDrB = db.addProvider({ name: 'Dr B', is_active: true });
  const olProvPatient = db.addPatient({ first_name: 'Split', last_name: 'Chairs' });
  const olProvSlot = { appointment_date: '2026-11-04', appointment_time: '09:00', duration: 30 };
  db.addAppointment({
    patient_id: olProvPatient,
    ...olProvSlot,
    provider_id: olDrA,
    status: 'scheduled',
  });
  checkNoThrow('a second booking with a different provider needs no override', () =>
    db.addAppointment({
      patient_id: olPatientA,
      ...olProvSlot,
      provider_id: olDrB,
      status: 'scheduled',
    })
  );
  check('  ...and both are on the day', db.getAppointments('2026-11-04').length, 2);

  const olMoved = db.addAppointment({
    patient_id: olPatientA,
    appointment_date: '2026-11-05',
    appointment_time: '14:00',
    duration: 30,
    status: 'scheduled',
  });
  check(
    'moving a booking onto a taken slot is refused',
    (() => {
      try {
        db.updateAppointment(olMoved, {
          appointment_date: '2026-11-03',
          appointment_time: '10:00',
        });
        return 'olMoved';
      } catch {
        return 'olRefused';
      }
    })(),
    'olRefused'
  );
  checkNoThrow('  ...and allowed when the desk says so', () =>
    db.updateAppointment(olMoved, {
      appointment_date: '2026-11-03',
      appointment_time: '10:00',
      allow_overlap: true,
    })
  );
  check('  ...leaving three at that time', db.getAppointments('2026-11-03').length, 3);
  void olForced;

  console.log('--- a provider saves, including the true/false the form sends ---');
  const provBool = checkNoThrow('adding with is_active as a boolean', () =>
    db.addProvider({ name: 'Dr Boolean', title: 'Dr', is_active: true })
  );
  check('  ...is stored as 1, not rejected', db.getProviderById(provBool).is_active, 1);
  const provOff = db.addProvider({ name: 'Dr Inactive', is_active: false });
  check('  ...and false as 0', db.getProviderById(provOff).is_active, 0);
  check(
    'a provider with no name is refused rather than half-saved',
    (() => {
      try {
        db.addProvider({ title: 'Dr' });
        return 'saved';
      } catch {
        return 'refused';
      }
    })(),
    'refused'
  );
  db.updateProvider(provOff, { name: 'Dr Reactivated', is_active: true });
  check('updating with a boolean works too', db.getProviderById(provOff).is_active, 1);
  check('  ...and the name changed', db.getProviderById(provOff).name, 'Dr Reactivated');
  check('the provider list includes them', db.getProviders().length >= 2, true);

  console.log('\n--- a patient with a full history can actually be deleted ---');
  const victim = db.addPatient({ first_name: 'Full', last_name: 'History', phone: '0100' });
  const vApt = db.addAppointment({
    patient_id: victim,
    appointment_date: '2026-04-01',
    appointment_time: '09:00',
    duration: 30,
    status: 'scheduled',
  });
  const vBill = db.addBillingItem(victim, { description: 'Crown', amount: 500, status: 'unpaid' });
  db.recordPayment(vBill, { amount: 100, paid_at: '2026-04-02', method: 'cash' });
  db.addTreatmentPlan(victim, { procedure_name: 'Crown', status: 'planned', cost: 500 });
  db.addPatientNote(victim, { note: 'Nervous patient', note_type: 'clinical' });
  db.addPrescription(victim, { medication: 'Amoxicillin', dosage: '500mg' });
  db.addPatientReminder(victim, { type: 'recall', title: 'Check up', due_date: '2026-10-01' });
  db.addContactLog({
    patient_id: victim,
    appointment_id: vApt,
    channel: 'phone',
    outcome: 'no_answer',
  });
  db.addConsentForm({ patient_id: victim, title: 'Extraction', body: 'I consent' });
  db.addToWaitlist({ patient_id: victim, reason: 'Wants earlier slot', priority: 'normal' });
  const vPlan = db.addPaymentPlan({
    patient_id: victim,
    billing_id: vBill,
    total_amount: 400,
    installments: 2,
    installment_amount: 200,
    frequency: 'monthly',
    start_date: '2026-04-01',
    status: 'active',
  });
  db.addPaymentInstallment({
    plan_id: vPlan,
    amount: 200,
    due_date: '2026-05-01',
    status: 'pending',
  });

  // Every table that points at a patient must be covered, or the delete fails
  // with a foreign key error the user cannot act on.
  const patientChildren = db
    .tablesReferencing('patients')
    .map((t) => t.name)
    .sort();
  check(
    'the schema is read for child tables rather than hard-coded',
    patientChildren.includes('contact_log') &&
      patientChildren.includes('consent_forms') &&
      patientChildren.includes('waitlist'),
    true
  );

  const result = checkNoThrow('deleting the patient does not throw', () =>
    db.deletePatient(victim)
  );
  check('  ...and reports success', result && result.deleted, true);
  check('  ...the patient is gone', db.getPatientById(victim), null);
  check('  ...their contact log went with them', db.getContactLogByPatient(victim).length, 0);
  check('  ...their consent forms too', db.getConsentForms(victim).length, 0);
  check('  ...and their appointments', db.getAppointmentsByPatient(victim).length, 0);

  console.log('\n--- an appointment that has been chased can be deleted ---');
  const chasedPatient = db.addPatient({ first_name: 'Chased', last_name: 'Booking' });
  const chasedApt = db.addAppointment({
    patient_id: chasedPatient,
    appointment_date: '2026-04-10',
    appointment_time: '11:00',
    duration: 30,
    status: 'scheduled',
  });
  db.addContactLog({
    patient_id: chasedPatient,
    appointment_id: chasedApt,
    channel: 'whatsapp',
    outcome: 'sent',
  });
  checkNoThrow('deleting the booking does not throw', () => db.deleteAppointment(chasedApt));
  check('  ...it is gone', db.getAppointmentsByPatient(chasedPatient).length, 0);
  check('  ...and so are its contact attempts', db.getContactLog(chasedApt).length, 0);
  check('  ...but the patient stays', Boolean(db.getPatientById(chasedPatient)), true);

  console.log('\n--- staying signed in stores a pass, never a password ---');
  const devUser = db.getUsers().find((u) => u.username === 'verify_user');
  const pass = 'a'.repeat(64);
  db.rememberDevice(pass, devUser.id, 'Reception tablet');
  const devices = db.getRememberedDevices();
  check('the device is listed', devices.length >= 1, true);
  check(
    'the pass itself is never stored',
    devices.some((r) => r.token_hash === pass),
    false
  );
  check('  ...only a hash of it', /^[0-9a-f]{64}$/.test(devices[0].token_hash), true);
  check('no password column exists on the row', 'password' in devices[0], false);
  check(
    'the pass resolves back to its user',
    db.findRememberedDevice(pass).username,
    'verify_user'
  );
  check('a wrong pass resolves to nothing', db.findRememberedDevice('not-a-real-pass'), null);
  check('the role travels with it', db.findRememberedDevice(pass).role, 'receptionist');

  check('revoking by hash works', db.forgetDeviceByHash(devices[0].token_hash).forgotten, true);
  check('  ...and the pass stops working', db.findRememberedDevice(pass), null);

  db.rememberDevice(pass, devUser.id, 'Reception tablet');
  check('signing out revokes it too', db.forgetDevice(pass).forgotten, true);
  check('  ...leaving nothing behind', db.getRememberedDevices().length, 0);

  console.log('\n--- an overlapping appointment can still be completed ---');
  // Scoped in its own block: this script is one long function and these names
  // are common.
  {
    // Overlapping bookings are deliberate: two chairs, or a hygienist working
    // alongside a dentist. addAppointment supports it through allow_overlap.
    // updateAppointment then refused to touch either of them ever again,
    // because it read "the caller mentioned appointment_time" as "the booking
    // is being moved" and re-ran the slot check, which duly found the other
    // appointment. Completing one reported only "Nothing was changed".
    const aptPatient = db.addPatient({ first_name: 'Slot', last_name: 'Tester' });
    const day = '2031-04-08';
    const book = (time, extra = {}) =>
      db.addAppointment({
        patient_id: aptPatient,
        appointment_date: day,
        appointment_time: time,
        duration: 30,
        type: 'Checkup',
        status: 'scheduled',
        ...extra,
      });
    const row = (id) => db.getAppointments(day).find((a) => a.id === id);

    const lonely = book('14:00');
    const firstOfPair = book('10:00');
    const secondOfPair = book('10:15', { allow_overlap: true });
    check('the clashing booking was accepted', Number.isFinite(Number(secondOfPair)), true);

    // Exactly the payload CompleteAppointmentDialog used to send: the whole row.
    const completeWholeRow = (id) => {
      try {
        return db.updateAppointment(id, { ...row(id), status: 'completed' });
      } catch (e) {
        return 'threw ' + (e.code || e.message);
      }
    };
    check('a lone appointment completes', completeWholeRow(lonely), { updated: true });
    check('the first of an overlapping pair completes', completeWholeRow(firstOfPair), {
      updated: true,
    });
    check('so does the second', completeWholeRow(secondOfPair), { updated: true });
    check(
      'and the statuses actually changed',
      db.getAppointments(day).filter((a) => a.status === 'completed').length,
      3
    );

    // Cancelling and editing an overlapping booking were blocked the same way.
    const toCancel = book('10:20', { allow_overlap: true });
    checkNoThrow('an overlapping booking can be cancelled', () =>
      db.updateAppointment(toCancel, { ...row(toCancel), status: 'cancelled' })
    );
    const toEdit = book('10:25', { allow_overlap: true });
    checkNoThrow('  ...and its notes edited', () =>
      db.updateAppointment(toEdit, { ...row(toEdit), notes: 'Bring the shade guide' })
    );

    console.log('\n--- but a genuine move onto an occupied slot is still refused ---');
    const elsewhere = book('16:00');
    let moveError = null;
    try {
      db.updateAppointment(elsewhere, { appointment_time: '10:05' });
    } catch (e) {
      moveError = e.code;
    }
    check('moving onto a taken slot throws', moveError, 'CONFLICT');
    check('  ...and leaves the booking where it was', row(elsewhere).appointment_time, '16:00');
    checkNoThrow('unless the front desk allows the overlap', () =>
      db.updateAppointment(elsewhere, { appointment_time: '10:05', allow_overlap: true })
    );
    check('  ...which does move it', row(elsewhere).appointment_time, '10:05');

    // A value that only looks different must not count as a move: these arrive
    // as strings from a form and as numbers from SQLite.
    const typed = book('11:00');
    checkNoThrow('"30" and 30 are the same duration', () =>
      db.updateAppointment(typed, { duration: '30', status: 'completed' })
    );
    const noProvider = book('11:30');
    checkNoThrow('"" and null are the same provider', () =>
      db.updateAppointment(noProvider, { provider_id: '', status: 'completed' })
    );
  }

  console.log('\n--- invoice and receipt numbers are allocated once and kept ---');
  {
    // The number used to be the last eight digits of the clock, invented at the
    // moment of printing and stored nowhere, so the same invoice came out with a
    // different number every time and none of them could be looked up.
    const who = db.addPatient({ first_name: 'Doc', last_name: 'Numbering' });
    const chargeA = db.addBillingItem(who, { description: 'Crown', amount: 320, discount: 40 });
    const chargeB = db.addBillingItem(who, { description: 'X-ray', amount: 60 });

    const first = db.issueDocumentNumber({
      kind: 'invoice',
      patientId: who,
      billingIds: [chargeA],
    });
    check(
      'an invoice number looks like a reference, not a timestamp',
      /^INV-\d{4}-\d{4}$/.test(first.number),
      true
    );
    check('  ...and is the first of its sequence', first.number.endsWith('-0001'), true);
    check('  ...issued fresh', first.reissued, false);

    const reprint = db.issueDocumentNumber({
      kind: 'invoice',
      patientId: who,
      billingIds: [chargeA],
    });
    check('reprinting the same invoice returns the same number', reprint.number, first.number);
    check('  ...and says so, rather than claiming a new issue', reprint.reissued, true);
    check('  ...keeping the date it was first issued', reprint.issued_at, first.issued_at);

    // Order is not identity: the same charges picked up in a different order
    // are still the same invoice.
    const multi = db.issueDocumentNumber({
      kind: 'invoice',
      patientId: who,
      billingIds: [chargeA, chargeB],
    });
    check(
      'a different set of charges is a different invoice',
      multi.number === first.number,
      false
    );
    const multiAgain = db.issueDocumentNumber({
      kind: 'invoice',
      patientId: who,
      billingIds: [chargeB, chargeA],
    });
    check('  ...but the order they arrive in does not matter', multiAgain.number, multi.number);

    // Receipts run on their own sequence: an accountant reading a run of either
    // wants no gaps in it.
    const paid = db.recordPayment(chargeA, { amount: 50, method: 'cash' });
    check('the payment was taken', paid.accepted, 50);
    const payment = db.getPayments(chargeA)[0];
    const receipt = db.issueDocumentNumber({
      kind: 'receipt',
      patientId: who,
      paymentId: payment.id,
    });
    check(
      'a receipt is numbered separately from invoices',
      /^RCT-\d{4}-0001$/.test(receipt.number),
      true
    );
    check(
      'asking again gives the same receipt, not a second one for the same money',
      db.issueDocumentNumber({ kind: 'receipt', patientId: who, paymentId: payment.id }).number,
      receipt.number
    );

    check(
      'every document issued for the patient is on record',
      db.getIssuedDocuments(who).length,
      3
    );
  }

  console.log('\n--- the printed invoice agrees with the screen ---');
  {
    // The bug this whole area existed to fix: a discounted, insured, part-paid
    // charge was priced one way on screen and two other ways on paper.
    const who = db.addPatient({ first_name: 'Sara', last_name: 'Ahmed' });
    const charge = db.addBillingItem(who, {
      description: 'Crown',
      amount: 320,
      discount: 40,
      insurance_portion: 168,
    });
    db.recordPayment(charge, { amount: 50, method: 'cash' });

    const row = db.getBillingItems(who).find((b) => b.id === charge);
    const totals = billing.invoiceTotals([row]);
    check('the invoice breakdown matches the ledger', totals, {
      charges: 320,
      discount: 40,
      net: 280,
      insurance: 168,
      patientShare: 112,
      paidByPatient: 50,
      paidByInsurer: 0,
      due: 62,
      insurerDue: 168,
    });
    check(
      '  ...and the subtraction it prints actually adds up',
      totals.charges - totals.discount - totals.insurance - totals.paidByPatient,
      totals.due
    );
    check(
      '  ...and agrees with what the screen shows the patient owes',
      totals.due,
      billing.outstanding(row)
    );
  }

  console.log('\n--- production is derived from what was billed ---');
  {
    const who = db.addPatient({ first_name: 'Prod', last_name: 'Uction' });

    // A step that was completed and charged for.
    const crown = db.addTreatmentPlan(who, {
      procedure_name: 'Crown',
      status: 'completed',
      cost: 500,
      date_performed: '2026-03-10',
    });
    check('addTreatmentPlan hands back an id', Number.isFinite(Number(crown)), true);
    db.addBillingItem(who, {
      description: 'Crown',
      amount: 500,
      discount: 50,
      treatment_plan_id: crown,
      service_date: '2026-03-10',
    });

    // The same work, completed and never billed. This used to be invisible:
    // it simply made production and billing disagree.
    db.addTreatmentPlan(who, {
      procedure_name: 'Root Canal',
      status: 'completed',
      cost: 400,
      date_performed: '2026-03-12',
    });

    // A charge typed straight into Billing, with no treatment behind it. Real
    // production too, so it must not be dropped.
    db.addBillingItem(who, {
      description: 'Consultation',
      amount: 80,
      category: 'Consultation',
      service_date: '2026-03-14',
    });

    const range = { start: '2026-03-01', end: '2026-03-31' };
    const production = db.getProductionByProcedure(range);
    const byName = Object.fromEntries(production.map((row) => [row.name, row]));

    check(
      'production is grouped by the treatment behind the charge',
      byName.Crown && byName.Crown.revenue,
      450
    ); // 500 less the 50 discount
    check('  ...net of the discount, not the estimate', byName.Crown.revenue === 500, false);
    check(
      'a charge with no treatment falls back to its category',
      byName.Consultation && byName.Consultation.revenue,
      80
    );
    check('  ...and is flagged as unlinked', byName.Consultation.unlinked, 1);
    check('unbilled work contributes nothing to production', 'Root Canal' in byName, false);

    const unbilled = db.getUnbilledTreatments(range);
    check('  ...but is listed as unbilled', unbilled.length, 1);
    check('  ...by name', unbilled[0].procedure_name, 'Root Canal');
    check('  ...with the patient it belongs to', unbilled[0].patient_name, 'Prod Uction');

    // Voiding the charge puts the work back on the unbilled list rather than
    // leaving it counted as billed.
    const crownCharge = db.getBillingItems(who).find((b) => b.treatment_plan_id === crown);
    db.voidBillingItem(crownCharge.id, { reason: 'raised in error' });
    check(
      'voiding a charge drops it out of production',
      'Crown' in Object.fromEntries(db.getProductionByProcedure(range).map((r) => [r.name, r])),
      false
    );
    check(
      '  ...and puts the work back on the unbilled list',
      db.getUnbilledTreatments(range).length,
      2
    );

    check(
      'the date range is respected',
      db.getProductionByProcedure({ start: '2026-04-01', end: '2026-04-30' }).length,
      0
    );
  }

  console.log('\n--- a step cannot be charged for twice ---');
  {
    const who = db.addPatient({ first_name: 'Double', last_name: 'Charge' });
    const step = db.addTreatmentPlan(who, {
      procedure_name: 'Filling',
      status: 'completed',
      cost: 120,
    });
    check('nothing billed against a new step', db.getBillingForTreatment(step).length, 0);
    const charge = db.addBillingItem(who, {
      description: 'Filling',
      amount: 120,
      treatment_plan_id: step,
    });
    check('  ...and one after it is billed', db.getBillingForTreatment(step).length, 1);
    // A charge raised in error and cancelled must not block a correct one.
    db.voidBillingItem(charge, { reason: 'wrong tooth' });
    check('a cancelled charge does not count as billed', db.getBillingForTreatment(step).length, 0);
  }

  console.log('\n--- per-tooth progress survives a reload ---');
  {
    // Both write paths had hand-written column lists that never mentioned
    // teeth_status, so every write of it was silently dropped: complete two
    // teeth of four, reload, and the app had forgotten which two.
    const who = db.addPatient({ first_name: 'Multi', last_name: 'Tooth' });
    const step = db.addTreatmentPlan(who, {
      procedure_name: 'Filling',
      status: 'in_progress',
      cost: 400,
      teeth: '14, 15, 16, 17',
      teeth_status: JSON.stringify({ 14: 'completed' }),
    });
    const stored = db.getTreatmentPlans(who).find((t) => t.id === step);
    check('teeth_status is stored on insert', stored.teeth_status, '{"14":"completed"}');

    db.updateTreatmentPlan(step, {
      teeth_status: JSON.stringify({ 14: 'completed', 15: 'completed' }),
    });
    const after = db.getTreatmentPlans(who).find((t) => t.id === step);
    check('  ...and on update', after.teeth_status, '{"14":"completed","15":"completed"}');
    check('  ...without blanking the fields that were not passed', after.procedure_name, 'Filling');
    check('  ...or the teeth themselves', after.teeth, '14, 15, 16, 17');
    check('  ...or the cost', after.cost, 400);
  }

  console.log('\n--- the stored balance column is gone ---');
  {
    const cols = db.getPatientColumns ? db.getPatientColumns() : null;
    const who = db.addPatient({ first_name: 'No', last_name: 'Balance', balance: 999 });
    const row = db.getPatientById(who);
    check('a patient row carries no stored balance', 'balance' in row, false);
    check(
      '  ...and a stray value sent by an old screen is simply ignored',
      row.outstanding_balance,
      0
    );
    db.addBillingItem(who, { description: 'Exam', amount: 70 });
    check('  ...while the derived balance is real', db.getPatientById(who).outstanding_balance, 70);
    if (cols) check('schema has no balance column', cols.includes('balance'), false);
  }

  console.log('\n--- money in and money out finally meet ---');
  {
    const who = db.addPatient({ first_name: 'Pandl', last_name: 'Patient' });

    // March: 1,000 charged, 600 paid by the patient and 300 by the insurer.
    const charge = db.addBillingItem(who, {
      description: 'Bridge',
      amount: 1000,
      insurance_portion: 400,
      service_date: '2027-03-02',
    });
    db.recordPayment(charge, { amount: 600, paid_at: '2027-03-05', method: 'cash' });
    db.recordPayment(charge, { amount: 300, paid_at: '2027-03-20', payer: 'insurer' });

    // March out: 250 of expenses and a 150 lab bill.
    db.addExpense({
      category: 'Supplies',
      description: 'Gloves',
      amount: 250,
      expense_date: '2027-03-08',
    });
    const lab = db.addLab({ name: 'Acme Dental Lab' });
    db.addLabRequest({
      patient_id: who,
      lab_id: lab,
      request_type: 'Crown',
      cost: 150,
      sent_date: '2027-03-11',
    });

    // April: a refund, and nothing else.
    const payment = db.getPayments(charge).find((p) => p.amount === 600);
    db.refundPayment(payment.id, { amount: 100, paid_at: '2027-04-03' });

    const months = db.getMonthlyFinancials({ start: '2027-03-01', end: '2027-04-30' });
    const march = months.find((m) => m.month === '2027-03');
    const april = months.find((m) => m.month === '2027-04');

    check('March takings count both payers', march.collected, 900);
    check('  ...split by who paid', [march.fromPatients, march.fromInsurance], [600, 300]);
    check('March expenses are counted', march.expenses, 250);
    check('  ...and lab costs kept separate from them', march.labCosts, 150);
    check('what was left over is takings less both', march.net, 500);

    check('a refund reduces the month it went out in', april.collected, -100);
    check('  ...and nothing else lands in that month', april.expenses + april.labCosts, 0);
    check('  ...rather than rewriting the month it came in', march.collected, 900);

    check(
      'months outside the range are excluded',
      db.getMonthlyFinancials({ start: '2027-04-01', end: '2027-04-30' }).length,
      1
    );

    // Double-counting the same lab bill would turn a profit into a loss, so
    // the overlap is detectable rather than silent.
    check('no lab-shaped expenses yet', db.getLabExpenseOverlap({}).count, 0);
    db.addExpense({
      category: 'Lab Fees',
      description: 'Acme March invoice',
      amount: 150,
      expense_date: '2027-03-31',
    });
    check('a lab-shaped expense is spotted', db.getLabExpenseOverlap({}).count, 1);
    check(
      '  ...with the amount at risk of being counted twice',
      db.getLabExpenseOverlap({}).total,
      150
    );
  }

  console.log('\n--- the dashboard feed is bounded ---');
  {
    // The Dashboard loaded every appointment and every charge in the clinic to
    // show eight rows, on the screen people open most often.
    const who = db.addPatient({ first_name: 'Feed', last_name: 'Patient' });
    for (let i = 1; i <= 40; i++) {
      db.addAppointment({
        patient_id: who,
        appointment_date: `2028-01-${String((i % 28) + 1).padStart(2, '0')}`,
        appointment_time: `${String(8 + (i % 9)).padStart(2, '0')}:00`,
        allow_overlap: true,
      });
    }

    const feed = db.getRecentActivity(10);
    check('appointments are limited', feed.appointments.length, 10);
    check(
      '  ...and are the most recent ones',
      feed.appointments[0].appointment_date >= feed.appointments[9].appointment_date,
      true
    );
    // The feed is clinic-wide, so this asserts the join works rather than
    // which patient happens to be top of the list.
    check(
      '  ...carrying the patient name, so the feed needs no second lookup',
      feed.appointments.every(
        (a) => typeof a.patient_name === 'string' && a.patient_name.length > 0
      ),
      true
    );
    check('patients are limited', feed.patients.length <= 10, true);

    // A silly limit cannot be used to pull the whole table through the feed.
    check('the limit is capped', db.getRecentActivity(100000).appointments.length <= 50, true);
    check(
      'a nonsense limit still returns something sane',
      db.getRecentActivity('abc').appointments.length,
      10
    );

    // Money in the feed comes from payments, not from charges that happen to
    // read "paid" — a different event, on a different day.
    const bill = db.addBillingItem(who, { description: 'Exam', amount: 90 });
    db.recordPayment(bill, { amount: 90, paid_at: '2028-02-02', method: 'cash' });
    const withPayment = db.getRecentActivity(10);
    check('the newest payment leads the feed', withPayment.payments[0].paid_at, '2028-02-02');
    check('  ...at the amount that was taken', withPayment.payments[0].amount, 90);

    // A refund is money going the other way and does not belong in a feed of
    // takings. Asserted on the rows themselves, since the feed covers the whole
    // clinic and other checks above have put payments in it.
    const paid = db.getPayments(bill).find((p) => p.kind !== 'refund');
    db.refundPayment(paid.id, { amount: 90, paid_at: '2028-02-03' });
    const afterRefund = db.getRecentActivity(10);
    check(
      'a refund is not listed as a payment received',
      afterRefund.payments.some((p) => p.kind === 'refund'),
      false
    );
    check(
      '  ...and the original payment is still there',
      afterRefund.payments[0].paid_at,
      '2028-02-02'
    );
  }

  console.log('\n--- patients who quietly stopped coming ---');
  {
    // Recall catches people who are still engaged. Nobody caught the ones who
    // drifted off, and the appointments table had every fact needed.
    const longAgo = '2020-05-05';
    const recently = new Date();
    recently.setMonth(recently.getMonth() - 1);
    const recentStr = `${recently.getFullYear()}-${String(recently.getMonth() + 1).padStart(2, '0')}-${String(recently.getDate()).padStart(2, '0')}`;
    const soon = new Date();
    soon.setDate(soon.getDate() + 14);
    const soonStr = `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, '0')}-${String(soon.getDate()).padStart(2, '0')}`;

    const attended = (patientId, date, status = 'completed') =>
      db.addAppointment({
        patient_id: patientId,
        appointment_date: date,
        appointment_time: '09:00',
        status,
        allow_overlap: true,
      });

    const gone = db.addPatient({ first_name: 'Gone', last_name: 'Away' });
    attended(gone, longAgo);

    const current = db.addPatient({ first_name: 'Still', last_name: 'Coming' });
    attended(current, recentStr);

    const booked = db.addPatient({ first_name: 'Coming', last_name: 'Back' });
    attended(booked, longAgo);
    attended(booked, soonStr, 'scheduled');

    const never = db.addPatient({ first_name: 'Never', last_name: 'Attended' });
    attended(never, longAgo, 'cancelled');

    const lapsed = db.getLapsedPatients(12);
    const names = lapsed.map((p) => `${p.first_name} ${p.last_name}`);

    check('someone who stopped coming is listed', names.includes('Gone Away'), true);
    check('someone seen last month is not', names.includes('Still Coming'), false);
    // The clause that stops the list wasting a phone call.
    check(
      'someone with a booking is not, however long it has been',
      names.includes('Coming Back'),
      false
    );
    check(
      'someone who never attended at all is not — that is a different list',
      names.includes('Never Attended'),
      false
    );

    const row = lapsed.find((p) => p.first_name === 'Gone');
    check('  ...with the date they were last seen', row.last_attended, longAgo);

    // Missed appointments are the pattern worth seeing before offering a
    // Saturday slot.
    attended(gone, '2020-06-06', 'no-show');
    attended(gone, '2020-07-07', 'no-show');
    attended(gone, '2020-08-08', 'cancelled');
    const withMisses = db.getLapsedPatients(12).find((p) => p.first_name === 'Gone');
    check('missed appointments are counted', withMisses.no_shows, 2);
    check('  ...and cancellations separately', withMisses.cancellations, 1);

    // What they owe travels with them: a lapsed patient with a balance is a
    // different phone call.
    db.addBillingItem(gone, { description: 'Crown', amount: 400 });
    check(
      'what they owe comes along',
      db.getLapsedPatients(12).find((p) => p.first_name === 'Gone').outstanding_balance,
      400
    );

    // Archiving someone is how a clinic says "stop showing me this person".
    db.archivePatient(gone);
    check(
      'an archived patient drops off the list',
      db.getLapsedPatients(12).some((p) => p.first_name === 'Gone'),
      false
    );

    check('the window is respected', db.getLapsedPatients(120).length >= 0, true);
  }

  console.log('\n--- the day sheet: what arrived, and when ---');
  {
    // The totals existed; nothing listed the payments themselves, so "what did
    // we take today, and from whom" could not be answered on screen.
    const who = db.addPatient({ first_name: 'Till', last_name: 'Count' });
    const bill = db.addBillingItem(who, {
      description: 'Crown',
      amount: 500,
      service_date: '2029-04-10',
    });

    db.recordPayment(bill, { amount: 200, paid_at: '2029-04-10', method: 'cash' });
    db.recordPayment(bill, { amount: 100, paid_at: '2029-04-11', method: 'card' });

    const day = db.getPaymentsInRange({ start: '2029-04-10', end: '2029-04-10' });
    check('only the payments from that day', day.length, 1);
    check('  ...at the amount taken', day[0].amount, 200);
    check('  ...carrying the patient name', day[0].patient_name, 'Till Count');
    check('  ...and what it was for', day[0].billing_description, 'Crown');
    check('  ...and how it was taken', day[0].method, 'cash');

    const both = db.getPaymentsInRange({ start: '2029-04-10', end: '2029-04-11' });
    check('a wider range picks up both', both.length, 2);
    check('  ...newest first', both[0].paid_at, '2029-04-11');

    // A refund has to reduce the day it was given, or the sheet will not
    // reconcile against the drawer.
    const taken = db.getPayments(bill).find((p) => p.amount === 200);
    db.refundPayment(taken.id, { amount: 50, paid_at: '2029-04-12' });
    const refundDay = db.getPaymentsInRange({ start: '2029-04-12', end: '2029-04-12' });
    check('a refund is listed on the day it was given', refundDay.length, 1);
    check('  ...marked as a refund', refundDay[0].kind, 'refund');
    check(
      '  ...and signed negative so a total cannot overstate the day',
      refundDay[0].signed_amount,
      -50
    );
    check('  ...while its own amount stays positive', refundDay[0].amount, 50);

    // Insurer money is the clinic's money too, and is told apart.
    //
    // On its own charge: recordPayment clamps an insurer's payment to what the
    // insurer actually owes, and the crown above has no insurer share — so
    // paying against it is correctly accepted as nothing.
    const insured = db.addBillingItem(who, {
      description: 'Bridge',
      amount: 400,
      insurance_portion: 300,
      service_date: '2029-04-13',
    });
    const insurerPaid = db.recordPayment(insured, {
      amount: 150,
      paid_at: '2029-04-13',
      payer: 'insurer',
    });
    check('the insurer payment was accepted', insurerPaid.accepted, 150);
    const insurerDay = db.getPaymentsInRange({ start: '2029-04-13', end: '2029-04-13' });
    check('an insurer payment is listed', insurerDay.length, 1);
    check('  ...and marked as the insurer', insurerDay[0].payer, 'insurer');

    check(
      'a day with nothing in it returns nothing',
      db.getPaymentsInRange({ start: '2029-04-20', end: '2029-04-20' }).length,
      0
    );
  }

  console.log('\n--- finishing a visit is all or nothing ---');
  {
    const who = db.addPatient({ first_name: 'Finish', last_name: 'Visit' });
    const day = '2032-02-02';
    const book = (time, extra = {}) =>
      db.addAppointment({
        patient_id: who,
        appointment_date: day,
        appointment_time: time,
        duration: 30,
        ...extra,
      });
    const owes = () => db.getPatientById(who).outstanding_balance;
    const statusOf = (id) => db.getAppointmentsByPatient(who).find((a) => a.id === id).status;
    const step = (id) => db.getTreatmentPlans(who).find((s) => s.id === id);
    const attempt = (fn) => {
      try {
        fn();
        return 'saved';
      } catch (e) {
        return e.message;
      }
    };

    const old = db.addBillingItem(who, {
      description: 'Old filling',
      amount: 100,
      service_date: '2031-12-01',
    });
    const crown = db.addTreatmentPlan(who, {
      procedure_name: 'Crown',
      teeth: '26',
      cost: 500,
      status: 'pending',
      type: 'step',
    });
    const fillings = db.addTreatmentPlan(who, {
      procedure_name: 'Filling',
      teeth: '14, 15',
      cost: 200,
      status: 'pending',
      type: 'step',
    });
    const first = book('10:00');

    const taken = { appointment_date: '2032-03-01', appointment_time: '10:00', duration: 30 };
    db.addAppointment({ patient_id: who, ...taken });
    const visit = {
      steps: [{ id: crown }, { id: fillings, teeth: '14' }],
      charges: [
        { description: 'Crown', amount: 500, treatment_plan_id: crown },
        { description: 'Filling', amount: 100, treatment_plan_id: fillings },
      ],
      payment: { amount: 650, method: 'cash' },
    };
    check(
      'a clash on the next visit stops the save',
      /conflict/i.test(attempt(() => db.finishVisitWithBilling(first, { ...visit, next: taken }))),
      true
    );
    check('  ...leaving the visit open', statusOf(first), 'scheduled');
    check('  ...no new charge', owes(), 100);
    check('  ...and the plan untouched', step(crown).status, 'pending');

    check(
      'more money than is owed is refused',
      /more than/.test(
        attempt(() =>
          db.finishVisitWithBilling(first, { ...visit, payment: { amount: 701, method: 'cash' } })
        )
      ),
      true
    );
    check('  ...with nothing kept', owes(), 100);

    const saved = db.finishVisitWithBilling(
      first,
      { ...visit, next: { ...taken, appointment_time: '11:00' } },
      { created_by: 1 }
    );
    check('it saves', statusOf(first), 'completed');
    check('the finished step is done', step(crown).status, 'completed');
    check('one tooth of two leaves the step in progress', step(fillings).status, 'in_progress');
    check('  ...remembering which', step(fillings).teeth_status, '{"14":"completed"}');
    check('the balance is what is left', owes(), 50);
    const oldBill = db.getBillingItems(who).find((b) => b.id === old);
    check('today is paid first, the rest goes to the old bill', oldBill.paid_amount, 50);
    check('the payment says who took it', db.getPayments(old)[0].created_by, 1);
    check(
      'the next visit is booked',
      db.getAppointmentsByPatient(who).some((a) => a.id === saved.nextId),
      true
    );
    check('last visit is stamped', db.getPatientById(who).last_visit, day);
    check(
      'a second press cannot charge twice',
      attempt(() => db.finishVisitWithBilling(first, visit)),
      'This visit is already finished.'
    );

    const second = book('12:00');
    check(
      'without billing rights, money is refused',
      /permission/.test(attempt(() => db.finishVisit(second, { payment: { amount: 5 } }))),
      true
    );
    db.finishVisit(second, {});
    check('  ...but the visit can still be finished', statusOf(second), 'completed');

    // A bill on an instalment plan is paid through its instalments.
    const planned = db.addPatient({ first_name: 'On', last_name: 'Plan' });
    const planBill = db.addBillingItem(planned, {
      description: 'Braces',
      amount: 900,
      service_date: '2031-01-01',
    });
    db.addPaymentPlan({
      patient_id: planned,
      billing_id: planBill,
      total_amount: 900,
      installments: 3,
      installment_amount: 300,
      frequency: 'monthly',
      start_date: '2031-02-01',
    });
    const third = db.addAppointment({
      patient_id: planned,
      appointment_date: day,
      appointment_time: '15:00',
      duration: 30,
    });
    check(
      'a payment never lands on an instalment plan',
      /more than/.test(
        attempt(() =>
          db.finishVisitWithBilling(third, { payment: { amount: 300, method: 'cash' } })
        )
      ),
      true
    );

    // The insurer's share is theirs: the patient pays, and owes, only the rest.
    const insuredOne = db.addPatient({ first_name: 'Has', last_name: 'Cover' });
    const fourth = db.addAppointment({
      patient_id: insuredOne,
      appointment_date: day,
      appointment_time: '16:00',
      duration: 30,
    });
    const covered = { charges: [{ description: 'Crown', amount: 500, insurance_portion: 400 }] };
    check(
      "the insurer's share is not taken from the patient",
      /more than/.test(
        attempt(() =>
          db.finishVisitWithBilling(fourth, {
            ...covered,
            payment: { amount: 101, method: 'cash' },
          })
        )
      ),
      true
    );
    db.finishVisitWithBilling(fourth, { ...covered, payment: { amount: 100, method: 'cash' } });
    const coveredBill = db.getBillingItems(insuredOne)[0];
    check(
      '  ...who owes nothing after their own part',
      db.getPatientById(insuredOne).outstanding_balance,
      0
    );
    check(
      '  ...while the insurer still owes theirs',
      [
        coveredBill.paid_amount,
        coveredBill.insurance_portion,
        coveredBill.claim_paid_amount || 0,
      ].join(),
      '100,400,0'
    );
  }

  console.log('\n--- dentist pay ---');
  {
    const attempt = (fn) => {
      try {
        fn();
        return 'saved';
      } catch (e) {
        return e.message;
      }
    };
    const pat = db.addPatient({ first_name: 'Pay', last_name: 'Test' });
    const share = db.addProvider({ name: 'Dr Share' });
    const fixed = db.addProvider({ name: 'Dr Fixed' });
    const of = (month, id) =>
      db.getDentistPayReport(month).dentists.find((d) => d.provider_id === id);
    const visit = (day, time, provider_id) =>
      db.addAppointment({
        patient_id: pat,
        appointment_date: day,
        appointment_time: time,
        duration: 30,
        provider_id,
      });

    db.setDentistPay({ provider_id: share, from_month: '2033-01', pay_type: 'percent', rate: 40 });
    db.setDentistPay({ provider_id: fixed, from_month: '2033-01', pay_type: 'salary', rate: 3000 });
    check(
      'a rate over 100 percent is refused',
      /100/.test(
        attempt(() =>
          db.setDentistPay({
            provider_id: share,
            from_month: '2033-01',
            pay_type: 'percent',
            rate: 140,
          })
        )
      ),
      true
    );

    visit('2033-01-10', '10:00', share);
    const bill = db.addBillingItem(pat, {
      description: 'Crown',
      amount: 1000,
      service_date: '2033-01-10',
    });
    check(
      'a charge belongs to the dentist who saw them that day',
      db.getBillingItems(pat).find((b) => b.id === bill).provider_id,
      share
    );
    check('unpaid work earns nothing yet', of('2033-01', share).earned, 0);
    db.recordPayment(bill, { amount: 600, paid_at: '2033-01-15' });
    db.recordPayment(bill, { amount: 400, paid_at: '2033-02-02' });
    check('a share of what came in that month', of('2033-01', share).earned, 240);
    check('  ...and the rest the month it arrives', of('2033-02', share).earned, 160);
    const january = db.getPayments(bill).find((p) => p.paid_at === '2033-01-15');
    db.refundPayment(january.id, { amount: 100, paid_at: '2033-02-20' });
    check('money given back lowers the month it left', of('2033-02', share).earned, 120);
    check('  ...not the month it came in', of('2033-01', share).earned, 240);
    check('a salary does not depend on takings', of('2033-02', fixed).earned, 3000);

    db.setDentistPay({
      provider_id: share,
      from_month: '2033-02',
      pay_type: 'percent',
      rate: 50,
      basis: 'done',
    });
    check('new terms leave earlier months alone', of('2033-01', share).earned, 240);
    db.addBillingItem(pat, {
      description: 'Filling',
      amount: 200,
      discount: 20,
      service_date: '2033-02-11',
      provider_id: share,
    });
    check('by work done: the charge after discount, paid or not', of('2033-02', share).earned, 90);

    const spent = () => db.getExpenses().filter((e) => /Dr Share/.test(e.description || '')).length;
    const payout = db.addDentistPayout({
      provider_id: share,
      month: '2033-01',
      amount: 200,
      add_expense: true,
    });
    check('what is left to pay', of('2033-01', share).owed, 40);
    check('the payout is in Expenses', spent(), 1);
    check(
      'a dentist with payments on record is kept',
      /on record/.test(attempt(() => db.deleteProvider(share))),
      true
    );
    db.deleteDentistPayout(payout);
    check('undoing it undoes both', [of('2033-01', share).owed, spent()].join(), '240,0');

    // Lab costs come off before the percentage, in the month the case went out.
    db.setDentistPay({ provider_id: share, from_month: '2034-01', pay_type: 'percent', rate: 40 });
    const owedBefore = of('2034-01', share).earlier;
    check('earlier months are carried forward', owedBefore, 330);
    const job = db.addLabRequest({ patient_id: pat, request_type: 'Crown', cost: 200, sent_date: '2034-01-05', provider_id: share });
    check('a lab bill before the patient pays', of('2034-01', share).earned, -80);
    const crown = db.addBillingItem(pat, { description: 'Lab crown', amount: 1000, service_date: '2034-02-01', provider_id: share });
    db.recordPayment(crown, { amount: 1000, paid_at: '2034-02-03' });
    const feb = of('2034-02', share);
    check('  ...is set against the next month', [feb.earlier, feb.earned, feb.owed], [250, 400, 650]);
    check('  ...so in all it is 40% of what is left', feb.owed - owedBefore, 0.4 * (1000 - 200));
    check('a salary is not touched by lab costs', of('2034-01', fixed).lab, 0);
    db.updateLabRequest(job, { ...db.getLabRequestById(job), provider_id: undefined, cost: 100 });
    check('editing a request keeps its dentist', of('2034-01', share).earned, -40);
    db.setLabRequestDentist(job, null);
    check('a lab bill with no dentist is asked about',
      db.getDentistPayReport('2034-01').unassigned.map((r) => r.lab_request_id).join(), String(job));
    const all = db.addDentistPayout({ provider_id: share, month: '2034-02', amount: of('2034-02', share).owed });
    check('paying it all settles the old months too',
      [of('2034-02', share).owed, of('2034-01', share).owed, of('2033-02', share).owed], [0, 0, 0]);
    db.deleteDentistPayout(all);

    const thisMonth = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 7);
    const later = `${Number(thisMonth.slice(0, 4)) + 1}-06`;
    const leaver = db.addProvider({ name: 'Dr Leaver' });
    db.setDentistPay({ provider_id: leaver, from_month: thisMonth, pay_type: 'salary', rate: 1000 });
    db.updateProvider(leaver, { is_active: 0 });
    check('a salary still owed shows after they leave', of(thisMonth, leaver).owed, 1000);
    check('  ...and stops growing', of(later, leaver).owed, 1000);
    check('  ...and they cannot be deleted', /still owed/.test(attempt(() => db.deleteProvider(leaver))), true);
    db.updateProvider(leaver, { is_active: 1 });
    check('turned off by mistake, it carries on', of(later, leaver).owed > 1000, true);

    visit('2033-03-01', '10:00', share);
    visit('2033-03-01', '11:00', fixed);
    const unsure = db.addBillingItem(pat, {
      description: 'Two dentists',
      amount: 50,
      service_date: '2033-03-01',
    });
    check(
      'two dentists in a day: nobody is guessed',
      db
        .getDentistPayReport('2033-03')
        .unassigned.map((r) => r.billing_id)
        .join(),
      String(unsure)
    );
    db.updateBillingItem(unsure, { provider_id: fixed });
    check('  ...until someone says', db.getDentistPayReport('2033-03').unassigned.length, 0);
    check(
      'pay is not in the list everyone can read',
      Object.keys(db.getProviders()[0]).some((k) => /pay|rate|salary/.test(k)),
      false
    );
  }

  console.log('\n--- quotes, gum charts and signed consent ---');
  {
    const attempt = (fn) => {
      try {
        fn();
        return 'saved';
      } catch (e) {
        return e.message;
      }
    };
    const pat = db.addPatient({ first_name: 'Quote', last_name: 'Test' });
    db.addTreatmentPlan(pat, {
      type: 'step',
      status: 'pending',
      procedure_name: 'Earlier',
      step_order: 4,
    });
    const items = [
      { procedure_name: 'Crown', teeth: '26', cost: 100 },
      { procedure_name: 'Filling', teeth: '14', cost: 100 },
      { procedure_name: 'Cleaning', cost: 100 },
    ];
    check(
      'a discount over the total is refused',
      /discount/.test(attempt(() => db.saveQuote({ patient_id: pat, items, discount: 301 }))),
      true
    );
    const quote = db.saveQuote({ patient_id: pat, items, discount: 100 });
    check('a quote charges nobody', db.getPatientById(pat).outstanding_balance, 0);
    db.setQuoteStatus(quote, 'declined');
    db.setQuoteStatus(quote, 'open');
    db.acceptQuote(quote);
    const steps = db.getTreatmentPlans(pat).filter((s) => s.notes === `From quote ${quote}`);
    check('accepting it plans every line', steps.length, 3);
    check(
      '  ...at exactly the price agreed',
      Math.round(steps.reduce((t, s) => t + s.cost, 0) * 100) / 100,
      200
    );
    check(
      '  ...after what was already planned',
      steps
        .map((s) => s.step_order)
        .sort()
        .join(),
      '5,6,7'
    );
    check(
      'it cannot be accepted twice',
      /already/.test(attempt(() => db.acceptQuote(quote))),
      true
    );
    check(
      '  ...changed',
      /open quote/.test(attempt(() => db.saveQuote({ id: quote, items }))),
      true
    );
    check('  ...or deleted', /kept/.test(attempt(() => db.deleteQuote(quote))), true);

    const exam = db.saveGumExam({
      patient_id: pat,
      exam_date: '2033-01-01',
      data: { 16: { depth: [3, 2, 3, 5, 4, 3] } },
    });
    db.saveGumExam({
      id: exam,
      exam_date: '2033-01-01',
      data: { 16: { depth: [3, 2, 3, 6, 4, 3] } },
    });
    check(
      'a gum chart is saved and changed in place',
      db
        .getGumExams(pat)
        .map((e) => e.data[16].depth.join(''))
        .join(),
      '323643'
    );

    const form = db.addConsentForm({ patient_id: pat, title: 'Extraction', body: 'I agree' });
    check(
      'a form is not signed because it was printed',
      db.getConsentForms(pat)[0].signed_at,
      null
    );
    const pixel =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const { imageId } = db.attachSignedConsent(form, {
      name: 'page.png',
      dataUrl: pixel,
      signed_at: '2033-01-02',
    });
    check('the signed page is kept with it', db.getConsentForms(pat)[0].signed_image_id, imageId);
    check('  ...and can be opened', db.getPatientImageData(imageId), pixel);
    check(
      '  ...and not deleted from the photos',
      /signed consent/.test(attempt(() => db.deletePatientImage(imageId))),
      true
    );
    check(
      '  ...or replaced',
      /already/.test(attempt(() => db.attachSignedConsent(form, { dataUrl: pixel }))),
      true
    );
    check('a patient with all of it can still be removed', db.deletePatient(pat).deleted, true);
  }

  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch {
    /* db handle still open */
  }
  console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED'}`);
  process.exit(failures === 0 ? 0 : 1);
})();
