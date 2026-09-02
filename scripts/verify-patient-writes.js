/* Verifies BUG-1 / BUG-2: patient writes must persist every migrated column,
   and partial updates must not throw. Run with:
     npm run verify:db            */
const os = require('os');
const fs = require('fs');
const path = require('path');


const db = require('../public/database-main.js');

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

try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* db handle still open */ }
console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED'}`);
process.exit(failures === 0 ? 0 : 1);
