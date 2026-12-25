/* Backs up, damages, restores and imports against real files.

     npm run verify:backup

   Jest mocks the database, so it cannot show that a backup comes back. */
const os = require('os');
const fs = require('fs');
const path = require('path');
const db = require('../public/database-main.js');
const backups = require('../public/backup-restore.js');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dentcare-backup-'));
const home = path.join(root, 'clinic pc');
const other = path.join(root, 'new pc');
const store = path.join(root, 'usb');
[home, other, store].forEach((d) => fs.mkdirSync(d));

let failures = 0;
function check(label, actual, expected = true) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(
    `${ok ? 'PASS' : 'FAIL'}  ${label}` +
      (ok ? '' : `\n        expected ${JSON.stringify(expected)}\n        actual   ${JSON.stringify(actual)}`)
  );
}
const attempt = async (fn) => {
  try {
    await fn();
    return 'no error';
  } catch (e) {
    return e.message;
  }
};
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const names = () => db.getPatients().map((p) => p.first_name).sort();
const inData = (home_, name) => fs.existsSync(path.join(home_, 'data', name));
const backup = (userDataPath, appVersion = '1.5.1') =>
  backups.writeBackup({ db, userDataPath, destination: store, appVersion });
const restore = (userDataPath, folder, appVersion = '1.5.1') =>
  backups.restoreBackup({ db, userDataPath, folder, appVersion });
const jsonExport = () => ({
  patients: [...db.getPatients(), ...db.getArchivedPatients()],
  appointments: db.getAppointments(),
  billing: db.getAllBillingItems(),
  payments: db.getAllPayments(),
  treatmentPlans: db.getAllTreatmentPlans(),
  prescriptions: db.getAllPrescriptions(),
  patientImages: db.getAllPatientImages(),
  dentalCharts: db.getAllDentalCharts(),
  procedureTemplates: [],
  providers: db.getProviders(),
  insurers: db.getInsurers(true),
});

(async () => {
  db.initDatabase(home);
  const mona = db.addPatient({ first_name: 'منى', last_name: 'أحمد', phone: '0100 123 4567' });
  const plan = db.addTreatmentPlan(mona, { procedure_name: 'Crown', cost: 500, status: 'completed' });
  const crown = db.addBillingItem(mona, {
    description: 'Crown', amount: 500, insurance_portion: 200, treatment_plan_id: plan,
  });
  db.recordPayment(crown, { amount: 300, paid_at: '2026-01-05', method: 'cash' });
  db.recordPayment(crown, { amount: 200, paid_at: '2026-02-05', payer: 'insurer' });
  const filling = db.addBillingItem(mona, { description: 'Filling', amount: 100 });
  db.recordPayment(filling, { amount: 100, paid_at: '2026-01-06', method: 'card' });
  db.refundPayment(db.getPayments(filling)[0].id, { amount: 40, paid_at: '2026-01-07' });
  db.addPatientNote(mona, { note: 'Nervous patient', note_type: 'general' });
  db.upsertDentalChart(mona, { 16: { conditions: [{ id: 'crown' }] } });
  db.addPrescription(mona, { medication: 'Amoxicillin', dosage: '500mg' });
  db.addAppointment({ patient_id: mona, appointment_date: '2026-03-01', appointment_time: '10:00', duration: 30, type: 'Checkup' });
  db.addPatientImage(mona, db.savePatientImageFile(mona, { name: 'xray.png', category: 'xray', dataUrl: PIXEL }));
  db.setSetting('stay_signed_in_user_id', '1');
  const money = () =>
    db.getAllBillingItems()
      .map((b) => [b.description, b.paid_amount, b.claim_paid_amount, b.status])
      .sort();
  const before = money();
  const exported = JSON.parse(JSON.stringify(jsonExport()));

  console.log('\n--- a backup holds everything ---');
  const taken = await backup(home);
  check('the photo is in the backup', taken.photoFiles, 1);
  const seen = await backups.inspectBackup({ db, userDataPath: home, folder: taken.path, appVersion: '1.5.1' });
  check('looking inside reports the contents', [seen.patients, seen.billing, seen.photos, seen.photoFiles], [1, 2, 1, 1]);
  check('looking inside leaves nothing behind', inData(home, 'restore-staging'), false);

  console.log('\n--- it comes back after changes ---');
  db.addPatient({ first_name: 'Later', last_name: 'Person' });
  db.recordPayment(filling, { amount: 40, paid_at: '2026-04-01' });
  fs.rmSync(path.join(home, 'data', 'patients'), { recursive: true });
  const result = await restore(home, taken.path);
  check('only the backed-up patient is there', names(), ['منى']);
  check('every bill is exactly as it was', money(), before);
  check('notes came back', db.getPatientNotes(mona).length, 1);
  check('the photo opens', Boolean(db.getPatientImageData(db.getPatientImages(mona)[0].id)));
  check('nobody stays signed in', db.getSetting('stay_signed_in_user_id'), null);
  check('no leftovers', [inData(home, 'restore-old'), inData(home, 'restore-staging')], [false, false]);
  await restore(home, result.safetyCopy);
  check('the safety copy undoes the restore', names(), ['Later', 'منى']);

  console.log('\n--- bad backups are refused and change nothing ---');
  const empty = path.join(store, 'holiday photos');
  fs.mkdirSync(empty);
  check('a folder that is no backup', /not a DentCare backup/.test(await attempt(() => restore(home, empty))));
  const broken = path.join(store, 'broken');
  fs.mkdirSync(broken);
  fs.writeFileSync(path.join(broken, 'database.db'), 'this is not a database, not even slightly');
  check('a damaged file', /damaged/.test(await attempt(() => restore(home, broken))));
  const future = await backup(home, '9.0.0');
  check('one from a newer version', /newer/.test(await attempt(() => restore(home, future.path))));
  check('the data is untouched', names(), ['Later', 'منى']);

  console.log('\n--- a failure half way puts the data back ---');
  const kept = db.savePatientImageFile(mona, { name: 'kept.png', category: 'xray', dataUrl: PIXEL });
  const realInit = db.initDatabase;
  let calls = 0;
  db.initDatabase = (p) => (++calls === 1 ? false : realInit(p));
  const failed = await attempt(() => restore(home, taken.path));
  db.initDatabase = realInit;
  check('it says the data was put back', /put back as it was/.test(failed));
  check('and it was', names(), ['Later', 'منى']);
  check('photos too', fs.existsSync(kept.file_path));

  console.log('\n--- a power cut during the swap ---');
  db.closeDatabase();
  const data = path.join(home, 'data');
  fs.mkdirSync(path.join(data, 'restore-old'), { recursive: true });
  fs.renameSync(path.join(data, 'database.db'), path.join(data, 'restore-old', 'database.db'));
  check('the next start notices', backups.recoverInterruptedRestore(home), true);
  db.initDatabase(home);
  check('and nothing is lost', names(), ['Later', 'منى']);
  check('an ordinary start does nothing', backups.recoverInterruptedRestore(home), false);

  console.log('\n--- moving to a new computer ---');
  db.closeDatabase();
  db.initDatabase(other);
  db.setSetting('auto_backup_folder', 'D:\\Backups');
  await restore(other, taken.path);
  const image = db.getPatientImages(mona)[0];
  check('photo paths follow the new computer', image.file_path.startsWith(path.join(other, 'data')));
  check('the photo opens there', Boolean(db.getPatientImageData(image.id)));
  check('its own backup folder is kept', db.getSetting('auto_backup_folder'), 'D:\\Backups');

  console.log('\n--- locked with a password ---');
  {
    const crypto = require('../public/backup-crypto.js');
    const lock = await crypto.makeKey('Nile river 42');
    const everyFile = (dir) =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? everyFile(path.join(dir, e.name)) : [path.join(dir, e.name)]);
    const locked = await backups.writeBackup({ db, userDataPath: other, destination: store, appVersion: '1.8.1', lock });
    const files = everyFile(locked.path);
    const all = Buffer.concat(files.map((f) => fs.readFileSync(f)));
    check('no name, table or photo can be read in it',
      ['منى', 'SQLite format', 'patients', 'xray', 'PNG'].filter((s) => all.includes(Buffer.from(s))), []);
    check('nor told from the file names', files.some((f) => /xray|\.png|\.db$/.test(f)), false);
    const readable = () => ['backup-work', 'restore-open', 'restore-staging'].filter((d) => inData(other, d));
    check('no readable copy is left on this computer', readable(), []);
    const look = (more, folder = locked.path) =>
      backups.inspectBackup({ db, userDataPath: other, folder, appVersion: '1.8.1', ...more });
    check('it asks for the password', /needs its password/.test(await attempt(() => look({}))));
    check('a wrong one is refused', /not the password/.test(await attempt(() => look({ password: 'nile river 42' }))));
    const inside = await look({ password: 'Nile river 42' });
    check('the right one opens it', [inside.patients, inside.photoFiles], [1, 1]);
    check('this computer does not need to ask', (await look({ lock })).patients, 1);
    check('nothing readable is left after looking', readable(), []);

    const altered = path.join(store, 'altered');
    fs.cpSync(locked.path, altered, { recursive: true });
    const target = path.join(altered, 'database.enc');
    const bytes = fs.readFileSync(target);
    bytes[Math.floor(bytes.length / 2)] ^= 1;
    fs.writeFileSync(target, bytes);
    check('one changed bit is noticed', /damaged/.test(await attempt(() => look({ lock }, altered))));
    fs.rmSync(path.join(altered, 'photos'), { recursive: true });
    fs.copyFileSync(path.join(locked.path, 'database.enc'), target);
    db.addPatient({ first_name: 'After', last_name: 'Backup' });
    check('a missing photo stops the restore', /damaged/.test(
      await attempt(() => backups.restoreBackup({ db, userDataPath: other, folder: altered, appVersion: '1.8.1', lock }))));
    check('and changes nothing', names(), ['After', 'منى']);

    await backups.restoreBackup({ db, userDataPath: other, folder: locked.path, appVersion: '1.8.1', password: 'Nile river 42' });
    check('it restores', [names(), money()], [['منى'], before]);
    check('and the photo opens', Boolean(db.getPatientImageData(db.getPatientImages(mona)[0].id)));
    check('nothing readable is left after restoring', readable(), []);

    fs.mkdirSync(path.join(other, 'data', 'restore-open'));
    backups.recoverInterruptedRestore(other);
    check('a power cut leaves nothing readable either', readable(), []);
  }

  console.log('\n--- importing a JSON export ---');
  db.closeDatabase();
  const third = path.join(root, 'third');
  fs.mkdirSync(third);
  db.initDatabase(third);
  const first = db.importBackupData(exported);
  check('everything is added', [first.patients.added, first.billing.added, first.appointments.added, first.dentalCharts.added], [1, 2, 1, 1]);
  check('paid bills stay paid, refunds and insurer money included', money(), before);
  const imported = db.getPatients()[0];
  check('charges still point at their treatment', db.getBillingItems(imported.id).find((b) => b.description === 'Crown').treatment_plan_id, db.getTreatmentPlans(imported.id)[0].id);
  check('the chart is readable', Boolean(db.getDentalChart(imported.id)));
  const again = db.importBackupData(exported);
  check('a second import adds nothing', Object.values(again).map((r) => r.added), [0, 0, 0, 0, 0, 0, 0, 0]);
  check('and the money has not moved', money(), before);

  const old = JSON.parse(JSON.stringify(exported));
  delete old.payments;
  old.patients[0].first_name = 'Older';
  db.importBackupData(old);
  const older = db.getPatients().find((p) => p.first_name === 'Older');
  check('files made before 1.5.1 keep paid bills paid', db.getBillingItems(older.id).map((b) => [b.description, b.paid_amount, b.claim_paid_amount, b.status]).sort(), before);

  const bad = JSON.parse(JSON.stringify(exported));
  bad.patients = [{ id: 1, first_name: 'Half', last_name: 'Way' }, { id: 2, last_name: 'No first name' }];
  check('a broken file is refused', /NOT NULL/.test(await attempt(() => db.importBackupData(bad))));
  check('and leaves nothing half done', names().includes('Half'), false);

  console.log('\n--- top search ---');
  const find = (q) => db.globalSearch(q).patients.length;
  check('full Arabic name without the hamza', find('منى احمد') > 0);
  check('names in the other order', find('أحمد منى') > 0);
  check('phone without spaces', find('01001234567') > 0);
  check('somebody who is not there', find('منى سامي'), 0);

  db.closeDatabase();
  fs.rmSync(root, { recursive: true, force: true });
  console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED'}`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error('FATAL', e);
  process.exit(1);
});
