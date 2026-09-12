/**
 * The clinic's own TLS certificate.
 *
 * The LAN server spoke plain HTTP, so sign-in details and patient records
 * crossed the clinic network in the open — readable by anything able to watch
 * the traffic. That was written down in a comment nobody making the decision
 * would ever read.
 *
 * There is no certificate authority to ask on a clinic LAN, so DentCare signs
 * its own. That encrypts the connection properly, which is the point; what it
 * cannot do is prove to a browser that the machine is who it says it is, so
 * each device shows a warning the first time and someone has to accept it. The
 * fingerprint below is how they check they are accepting the right machine and
 * not something else that has appeared on the network — Settings shows it, and
 * the browser shows the same string.
 *
 * The certificate lives in userData, never in the repository and never in the
 * database: it is a key, not a record, and a copy of the database should not be
 * a copy of the clinic's identity.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

const CERT_DIR = 'certs';
const CERT_FILE = 'server.crt';
const KEY_FILE = 'server.key';

// Two years. Long enough that staff are not re-accepting warnings every few
// months, short enough that a stale key does not live forever.
const VALIDITY_YEARS = 2;

// Regenerated this far before expiry, so it never lapses mid-clinic.
const RENEW_BEFORE_DAYS = 30;

/** Every address a browser might use to reach this machine. */
function localAddresses() {
  const interfaces = os.networkInterfaces();
  const addresses = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4') addresses.push(iface.address);
    }
  }
  if (!addresses.includes('127.0.0.1')) addresses.push('127.0.0.1');
  return addresses;
}

/**
 * The certificate's fingerprint, formatted the way browsers show it.
 *
 * This is the whole verification story: the string here and the string in the
 * browser's certificate dialog must match. If they do not, the device is
 * talking to something else.
 */
function fingerprintOf(certPem) {
  try {
    const cert = new crypto.X509Certificate(certPem);
    // Node gives it with colons already; normalise the case so it reads the
    // same as the browser's.
    return cert.fingerprint256.toUpperCase();
  } catch {
    return null;
  }
}

/** Does this certificate still cover every address, and is it still in date? */
function stillValid(certPem, addresses) {
  try {
    const cert = new crypto.X509Certificate(certPem);

    const renewFrom = new Date(cert.validTo);
    renewFrom.setDate(renewFrom.getDate() - RENEW_BEFORE_DAYS);
    if (Date.now() > renewFrom.getTime()) return false;

    // The router hands out a new address and yesterday's certificate no longer
    // names the machine — which is a fresh warning on every device, with no
    // explanation. Cheaper to notice here and reissue.
    const names = String(cert.subjectAltName || '');
    return addresses.every((address) => names.includes(`IP Address:${address}`));
  } catch {
    return false;
  }
}

/**
 * Create a self-signed certificate covering this machine's addresses.
 *
 * RSA rather than an elliptic curve: every browser and every phone accepts it
 * without argument, and this is a certificate people have to accept by hand
 * already.
 */
function generate(addresses) {
  const forge = require('node-forge');
  const pki = forge.pki;

  const keys = pki.rsa.generateKeyPair(2048);
  const cert = pki.createCertificate();

  cert.publicKey = keys.publicKey;
  // Not sequential and not predictable: a serial that collides with another
  // certificate a browser has seen confuses it.
  cert.serialNumber = `00${crypto.randomBytes(8).toString('hex')}`;
  cert.validity.notBefore = new Date();
  // Backdated an hour, so a machine whose clock is slightly behind the one that
  // issued it does not reject a certificate from the future.
  cert.validity.notBefore.setHours(cert.validity.notBefore.getHours() - 1);
  cert.validity.notAfter = new Date();
  cert.validity.notAfter.setFullYear(cert.validity.notAfter.getFullYear() + VALIDITY_YEARS);

  const attrs = [
    { name: 'commonName', value: 'DentCare' },
    { name: 'organizationName', value: 'DentCare Clinic System' },
  ];
  cert.setSubject(attrs);
  // Self-signed: the issuer is the subject.
  cert.setIssuer(attrs);

  cert.setExtensions([
    // Marked as an authority because it signs itself.
    //
    // With cA:false this validated under plain Node and was rejected by
    // Electron — and so by Chrome, which shares the same stricter TLS stack —
    // with UNABLE_TO_VERIFY_LEAF_SIGNATURE: a certificate cannot be its own
    // trust anchor unless it is allowed to sign certificates. pathLenConstraint
    // 0 says it may sign nothing below itself, which is exactly right: it
    // vouches for this machine and for nothing else.
    { name: 'basicConstraints', cA: true, pathLenConstraint: 0 },
    {
      name: 'keyUsage',
      digitalSignature: true,
      keyEncipherment: true,
      // Needed for the self-signature above to count.
      keyCertSign: true,
    },
    { name: 'extKeyUsage', serverAuth: true },
    {
      // Without these a browser rejects the certificate outright rather than
      // merely warning: a modern browser ignores the common name entirely and
      // checks only the subject alternative names.
      name: 'subjectAltName',
      altNames: [
        { type: 2, value: 'localhost' }, // DNS
        ...addresses.map((address) => ({ type: 7, ip: address })), // IP
      ],
    },
  ]);

  cert.sign(keys.privateKey, forge.md.sha256.create());

  return {
    cert: pki.certificateToPem(cert),
    key: pki.privateKeyToPem(keys.privateKey),
  };
}

/**
 * The certificate and key to serve with, creating them if needed.
 *
 * Returns null if a certificate cannot be produced at all — the caller falls
 * back to plain HTTP rather than leaving the clinic without a network at all,
 * and says so on screen.
 *
 * @param {string} userDataPath
 * @param {function} [log]
 * @returns {{cert: string, key: string, fingerprint: string, created: boolean}|null}
 */
function ensureCertificate(userDataPath, log = () => {}) {
  try {
    const dir = path.join(userDataPath, CERT_DIR);
    const certPath = path.join(dir, CERT_FILE);
    const keyPath = path.join(dir, KEY_FILE);
    const addresses = localAddresses();

    if (fs.existsSync(certPath) && fs.existsSync(keyPath)) {
      const cert = fs.readFileSync(certPath, 'utf8');
      const key = fs.readFileSync(keyPath, 'utf8');
      if (stillValid(cert, addresses)) {
        return { cert, key, fingerprint: fingerprintOf(cert), created: false };
      }
      log('info', '[TLS] Certificate no longer covers this machine — reissuing');
    }

    fs.mkdirSync(dir, { recursive: true });
    const issued = generate(addresses);

    // The private key is written readable by this user only. On Windows the
    // mode is largely advisory, but it costs nothing and is right on Linux and
    // macOS, which the app also builds for.
    fs.writeFileSync(keyPath, issued.key, { mode: 0o600 });
    fs.writeFileSync(certPath, issued.cert, { mode: 0o644 });

    log('info', '[TLS] Issued a new certificate for this machine');
    return {
      cert: issued.cert,
      key: issued.key,
      fingerprint: fingerprintOf(issued.cert),
      created: true,
    };
  } catch (err) {
    log('error', `[TLS] Could not prepare a certificate: ${err.message}`);
    return null;
  }
}

module.exports = { ensureCertificate, fingerprintOf, localAddresses };
