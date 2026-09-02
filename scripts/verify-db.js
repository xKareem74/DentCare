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

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dentcare-verify-'));
if (!db.initDatabase(tmp)) {
  console.error('FATAL: initDatabase returned false');
  process.exit(1);
}

let failures = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}` + (ok ? '' : `\n        expected ${JSON.stringify(expected)}\n        actual   ${JSON.stringify(actual)}`));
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
  tags: ['vip', 'new'],                 // array -> JSON, previously dropped
  insurer_name: 'Acme Health',          // previously dropped
  policy_number: 'POL-123',             // previously dropped
  coverage_percent: '80'                // string from a TextField -> number
});

let p = db.getPatientById(id);
check('tags persisted as JSON', p.tags, '["vip","new"]');
check('insurer_name persisted', p.insurer_name, 'Acme Health');
check('policy_number persisted', p.policy_number, 'POL-123');
check('coverage_percent coerced to number', p.coverage_percent, 80);
check('patient_code auto-generated', typeof p.patient_code === 'string' && p.patient_code.length > 0, true);

console.log('\n--- partial updates no longer throw (BUG-2) ---');
checkNoThrow('updatePatient({ last_visit })', () => db.updatePatient(id, { last_visit: '2026-09-02' }));
checkNoThrow('updatePatient({ tags })', () => db.updatePatient(id, { tags: JSON.stringify(['vip', 'ortho']) }));
checkNoThrow('updatePatient({ avatar_path })', () => db.updatePatient(id, { avatar_path: 'C:\\avatars\\p1.png' }));

p = db.getPatientById(id);
check('last_visit written', p.last_visit, '2026-09-02');
check('tags updated', p.tags, '["vip","ortho"]');
check('avatar_path written', p.avatar_path, 'C:\\avatars\\p1.png');
check('untouched column preserved', p.first_name, 'Test');
check('untouched column preserved', p.insurer_name, 'Acme Health');

console.log('\n--- edge cases ---');
check('empty numeric string -> null', (db.updatePatient(id, { coverage_percent: '' }), db.getPatientById(id).coverage_percent), null);
check('explicit null clears a column', (db.updatePatient(id, { address: null }), db.getPatientById(id).address), null);
check('empty string still clears text', (db.updatePatient(id, { phone: '' }), db.getPatientById(id).phone), '');
check('unknown keys ignored', db.updatePatient(id, { patient_name: 'joined field', not_a_column: 1, email: 'new@example.com' }), 1);
check('  ...and the real column still applied', db.getPatientById(id).email, 'new@example.com');
check('no updatable keys -> no-op', db.updatePatient(id, { only_junk: 1 }), 0);
check('undefined means leave alone', (db.updatePatient(id, { first_name: undefined }), db.getPatientById(id).first_name), 'Test');

console.log('\n--- full-row round trip (how PatientInfo saves) ---');
const full = db.getPatientById(id);
checkNoThrow('updatePatient(wholeRow)', () => db.updatePatient(id, { ...full, insurer_name: 'Beta Dental' }));
check('insurer updated via full row', db.getPatientById(id).insurer_name, 'Beta Dental');
check('tags survived full row', db.getPatientById(id).tags, '["vip","ortho"]');

(async () => {
  console.log('\n--- user reads never expose the password hash (SEC-3) ---');
  await db.addUser({ username: 'verify_user', password: 'sekrit123', name: 'Verify', role: 'receptionist' });

  const all = db.getUsers();
  check('getUsers returns rows', all.length > 0, true);
  check('getUsers has no password key', all.some((u) => 'password' in u), false);
  check('getUserById has no password key', 'password' in db.getUserById(all[0].id), false);
  check('getUserByUsername has no password key', 'password' in db.getUserByUsername('verify_user'), false);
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
  check('provider may write billing', authorise(provider, 'addBillingItem').ok, true);
  check('receptionist may not list users', authorise(reception, 'getUsers').status, 403);
  check('receptionist may not read expenses', authorise(reception, 'getExpenses').status, 403);
  check('receptionist may not change settings', authorise(reception, 'setSetting').status, 403);
  check('provider may not change settings', authorise(provider, 'setSetting').status, 403);
  check('receptionist may change own password', authorise(reception, 'changePassword', [2]).ok, true);
  check("receptionist may not change someone else's", authorise(reception, 'changePassword', [1]).status, 403);
  check("admin may change someone else's password", authorise(admin, 'changePassword', [2]).ok, true);

  check('writes are flagged for broadcast', authorise(admin, 'addPatient').spec.write, true);
  check('reads are not flagged', Boolean(authorise(admin, 'getPatients').spec.write), false);

  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* db handle still open */ }
  console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED'}`);
  process.exit(failures === 0 ? 0 : 1);
})();
