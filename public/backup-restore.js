/**
 * Full backups: writing one, checking one, and putting one back.
 *
 * Kept out of main.js so scripts/verify-backup.js can run the whole round trip
 * against real files. Nothing here talks to a window or a dialog.
 *
 * A backup is a folder: database.db, patients/ (the photos) and manifest.json.
 */
const fs = require('fs');
const path = require('path');

const DB_FILE = 'database.db';
const PHOTO_DIR = 'patients';
const REQUIRED_TABLES = ['patients', 'users', 'billing', 'settings'];
const FOLDER_PATTERN = /^dentcare-backup-/;
// Everything a restore replaces.
const LIVE = [DB_FILE, `${DB_FILE}-wal`, `${DB_FILE}-shm`, PHOTO_DIR];

const dataDir = (userDataPath) => path.join(userDataPath, 'data');

function countFiles(dir) {
  if (!fs.existsSync(dir)) return 0;
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .reduce((n, e) => n + (e.isDirectory() ? countFiles(path.join(dir, e.name)) : 1), 0);
}

const remove = (target) => fs.rmSync(target, { recursive: true, force: true });

async function writeBackup({ db, userDataPath, destination, appVersion }) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const target = path.join(destination, `dentcare-backup-${stamp}`);
  fs.mkdirSync(target, { recursive: true });
  try {
    await db.backupDatabaseTo(path.join(target, DB_FILE));

    // Photos live beside the database, under data/. This used to copy from the
    // folder above, which does not exist, so no backup ever contained one.
    const photos = path.join(dataDir(userDataPath), PHOTO_DIR);
    if (fs.existsSync(photos)) {
      fs.cpSync(photos, path.join(target, PHOTO_DIR), { recursive: true });
    }

    const tables = db.getDatabaseTableCounts();
    const photoFiles = countFiles(path.join(target, PHOTO_DIR));
    fs.writeFileSync(
      path.join(target, 'manifest.json'),
      JSON.stringify(
        { createdAt: new Date().toISOString(), appVersion, tables, photoFiles },
        null,
        2
      )
    );
    return { success: true, path: target, tables, photoFiles };
  } catch (err) {
    // Half a backup looks exactly like a whole one in a file window.
    remove(target);
    throw err;
  }
}

/** Keep only the newest `keep`. The timestamped names sort by date. */
function pruneBackups(destination, keep) {
  if (!keep || keep < 1) return [];
  const doomed = fs
    .readdirSync(destination, { withFileTypes: true })
    .filter((e) => e.isDirectory() && FOLDER_PATTERN.test(e.name))
    .map((e) => e.name)
    .sort()
    .slice(0, -keep);
  doomed.forEach((name) => remove(path.join(destination, name)));
  return doomed;
}

function newerThan(a, b) {
  const parts = (v) => String(v || '0').split('.').map((n) => parseInt(n, 10) || 0);
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  }
  return false;
}

function readManifest(folder) {
  try {
    return JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
  } catch {
    return {};
  }
}

/**
 * Copy the backup into a staging folder and prove the copy is usable.
 *
 * Works on a copy because opening a database can write beside it, and a backup
 * must never be altered by looking at it.
 */
function stage({ db, userDataPath, folder, appVersion }) {
  const source = path.join(folder, DB_FILE);
  if (!fs.existsSync(source)) {
    throw new Error(
      'That folder is not a DentCare backup. Choose one whose name starts with "dentcare-backup-".'
    );
  }
  const manifest = readManifest(folder);
  if (newerThan(manifest.appVersion, appVersion)) {
    throw new Error(
      `This backup was made by DentCare ${manifest.appVersion}, which is newer than this one (${appVersion}). Update DentCare first.`
    );
  }

  const staging = path.join(dataDir(userDataPath), 'restore-staging');
  remove(staging);
  fs.mkdirSync(staging, { recursive: true });
  let handle = null;
  try {
    fs.copyFileSync(source, path.join(staging, DB_FILE));
    try {
      handle = db.openDatabaseFile(path.join(staging, DB_FILE));
      if (handle.pragma('integrity_check', { simple: true }) !== 'ok') throw new Error('damaged');
    } catch {
      throw new Error('This backup is damaged and cannot be read. Nothing was changed.');
    }

    const tables = handle
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((t) => t.name);
    const missing = REQUIRED_TABLES.filter((t) => !tables.includes(t));
    if (missing.length) throw new Error('This file is not a DentCare database.');

    const count = (table) =>
      tables.includes(table) ? handle.prepare(`SELECT COUNT(*) AS n FROM "${table}"`).get().n : 0;
    if (!handle.prepare("SELECT 1 FROM users WHERE role = 'admin' LIMIT 1").get()) {
      throw new Error('This backup has no administrator, so nobody could manage it.');
    }

    const summary = {
      createdAt: manifest.createdAt || fs.statSync(source).mtime.toISOString(),
      patients: count('patients'),
      appointments: count('appointments'),
      billing: count('billing'),
      payments: count('payments'),
      photos: count('patient_images'),
      photoFiles: countFiles(path.join(folder, PHOTO_DIR)),
    };
    return { staging, handle, tables, summary };
  } catch (err) {
    if (handle) handle.close();
    remove(staging);
    throw err;
  }
}

/** What is in this backup, without touching the live data. */
function inspectBackup(options) {
  const { staging, handle, summary } = stage(options);
  handle.close();
  remove(staging);
  return summary;
}

/** Things in the backup that belong to another time or another computer. */
function adaptStagedDatabase({ handle, tables, db, userDataPath }) {
  handle.transaction(() => {
    // Everyone signs in again. A device revoked since the backup was taken
    // must not be let back in by restoring it.
    for (const table of ['server_sessions', 'remembered_devices']) {
      if (tables.includes(table)) handle.prepare(`DELETE FROM "${table}"`).run();
    }
    handle.prepare("DELETE FROM settings WHERE key = 'stay_signed_in_user_id'").run();

    // The automatic-backup folder describes this computer, not the records.
    if (db.getSetting('auto_backup_folder')) {
      const put = handle.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
      for (const key of ['folder', 'enabled', 'every_days', 'keep', 'last_at', 'last_path']) {
        const value = db.getSetting(`auto_backup_${key}`);
        if (value !== null) put.run(`auto_backup_${key}`, value);
      }
    }

    // Photo rows hold full paths, which name the old computer's user folder.
    if (tables.includes('patient_images')) {
      const move = handle.prepare('UPDATE patient_images SET file_path = ? WHERE id = ?');
      for (const row of handle.prepare('SELECT id, file_path FROM patient_images').all()) {
        const found = /[\\/]patients[\\/](\d+[\\/]images[\\/].+)$/.exec(row.file_path || '');
        if (!found) continue;
        move.run(
          path.join(dataDir(userDataPath), PHOTO_DIR, ...found[1].split(/[\\/]/)),
          row.id
        );
      }
    }
  })();
  // Fold everything into the one file that is about to be moved.
  handle.pragma('wal_checkpoint(TRUNCATE)');
  handle.pragma('journal_mode = DELETE');
}

/** Return whatever a restore had moved aside. */
function putBack(data) {
  const old = path.join(data, 'restore-old');
  for (const name of LIVE) {
    if (!fs.existsSync(path.join(old, name))) continue;
    remove(path.join(data, name));
    fs.renameSync(path.join(old, name), path.join(data, name));
  }
}

/**
 * Undo a restore that was cut off part way, by a power cut for instance.
 *
 * Must run before initDatabase, which would otherwise find no database and
 * start an empty one.
 */
function recoverInterruptedRestore(userDataPath) {
  const data = dataDir(userDataPath);
  if (fs.existsSync(path.join(data, DB_FILE))) return false;
  if (!fs.existsSync(path.join(data, 'restore-old', DB_FILE))) return false;
  putBack(data);
  return true;
}

/**
 * Replace the live data with a backup.
 *
 * Order matters: check the backup, copy today's data somewhere safe, and only
 * then swap. The swap is a set of renames on one disk, and any failure puts the
 * original files back.
 */
async function restoreBackup({ db, userDataPath, folder, appVersion }) {
  const data = dataDir(userDataPath);
  const staged = stage({ db, userDataPath, folder, appVersion });
  const { staging, handle, summary } = staged;
  const old = path.join(data, 'restore-old');
  let safety;
  try {
    adaptStagedDatabase({ ...staged, db, userDataPath });
    handle.close();
    const photos = path.join(folder, PHOTO_DIR);
    if (fs.existsSync(photos)) {
      fs.cpSync(photos, path.join(staging, PHOTO_DIR), { recursive: true });
    }

    const safetyRoot = path.join(userDataPath, 'before-restore');
    fs.mkdirSync(safetyRoot, { recursive: true });
    safety = await writeBackup({ db, userDataPath, destination: safetyRoot, appVersion });
    pruneBackups(safetyRoot, 3);
  } catch (err) {
    if (handle.open) handle.close();
    remove(staging);
    throw err;
  }

  db.closeDatabase();
  try {
    remove(old);
    fs.mkdirSync(old);
    for (const name of LIVE) {
      if (fs.existsSync(path.join(data, name))) {
        fs.renameSync(path.join(data, name), path.join(old, name));
      }
    }
    // The database goes in last: until it is there, the swap is unfinished and
    // recoverInterruptedRestore() will undo it.
    for (const name of [PHOTO_DIR, DB_FILE]) {
      if (fs.existsSync(path.join(staging, name))) {
        fs.renameSync(path.join(staging, name), path.join(data, name));
      }
    }
    if (!db.initDatabase(userDataPath)) throw new Error('The restored data could not be opened.');
  } catch (err) {
    db.closeDatabase();
    putBack(data);
    const reopened = db.initDatabase(userDataPath);
    remove(staging);
    throw new Error(
      reopened
        ? `${err.message} Your data was put back as it was.`
        : `${err.message} A copy of your data is in ${safety.path}.`
    );
  }
  // Best effort: the restore has already succeeded.
  for (const dir of [staging, old]) {
    try {
      remove(dir);
    } catch {
      /* cleared at the next restore */
    }
  }
  return { success: true, safetyCopy: safety.path, ...summary };
}

module.exports = {
  writeBackup,
  pruneBackups,
  inspectBackup,
  restoreBackup,
  recoverInterruptedRestore,
};
