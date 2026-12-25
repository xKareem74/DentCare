/**
 * Locking backups with a password.
 *
 * A backup lives on a USB stick or in a synced folder, which is where a copy of
 * every patient's records is most likely to be lost. Each file is encrypted
 * with AES-256-GCM under a key made from the clinic's password, so what is lost
 * is unreadable, and a file that was altered is refused rather than restored.
 *
 * A locked file is: magic (4 bytes), iv (12), the contents, tag (16).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { pipeline } = require('stream/promises');

const MAGIC = Buffer.from('DCB1');
const IV = 12;
const TAG = 16;
const HEADER = MAGIC.length + IV;
// About a tenth of a second and 128 MB for each guess.
const COST = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
const MIN_PASSWORD = 8;

/** The key for a password. The salt goes with the backup; the key never does. */
function makeKey(password, salt = crypto.randomBytes(16)) {
  const text = String(password || '').normalize('NFC');
  return new Promise((resolve, reject) => {
    crypto.scrypt(text, salt, 32, COST, (err, key) => (err ? reject(err) : resolve({ key, salt })));
  });
}

/** Tells a wrong password from a damaged file, and gives nothing away. */
const keyCheck = (key) =>
  crypto.createHmac('sha256', key).update('dentcare-backup-key').digest('hex');

/** `name` is sealed in, so one locked file cannot be passed off as another. */
async function lockFile(from, to, key, name) {
  const iv = crypto.randomBytes(IV);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(name));
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, Buffer.concat([MAGIC, iv]));
  await pipeline(fs.createReadStream(from), cipher, fs.createWriteStream(to, { flags: 'a' }));
  fs.appendFileSync(to, cipher.getAuthTag());
}

async function unlockFile(from, to, key, name) {
  const { size } = fs.statSync(from);
  if (size < HEADER + TAG) throw new Error('damaged');
  const header = Buffer.alloc(HEADER);
  const tag = Buffer.alloc(TAG);
  const fd = fs.openSync(from, 'r');
  try {
    fs.readSync(fd, header, 0, HEADER, 0);
    fs.readSync(fd, tag, 0, TAG, size - TAG);
  } finally {
    fs.closeSync(fd);
  }
  if (!header.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('damaged');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, header.subarray(MAGIC.length));
  decipher.setAAD(Buffer.from(name));
  decipher.setAuthTag(tag);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  // `end` is inclusive, and an empty file has no contents to stream.
  const contents =
    size === HEADER + TAG
      ? require('stream').Readable.from([])
      : fs.createReadStream(from, { start: HEADER, end: size - TAG - 1 });
  await pipeline(contents, decipher, fs.createWriteStream(to));
}

module.exports = { MIN_PASSWORD, makeKey, keyCheck, lockFile, unlockFile };
