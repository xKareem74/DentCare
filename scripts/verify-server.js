/* Checks that the LAN server refuses what it should (SEC-1). Runs the real
   Express app against a throwaway database.

     npm run verify:server                                                  */
const os = require('os');
const fs = require('fs');
const path = require('path');

const https = require('https');

const db = require('../public/database-main.js');
const { startServer } = require('../public/server.js');
const { ensureCertificate } = require('../public/certificate.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dentcare-server-'));
if (!db.initDatabase(tmp)) {
  console.error('FATAL: initDatabase returned false');
  process.exit(1);
}

// The clinic's own certificate, the same one the desktop app issues.
const tls = ensureCertificate(tmp, () => {});

// The checks below use fetch, which has no way to be handed a specific
// certificate to trust. Verification is switched off for those, and the
// certificate is then validated *properly* in its own section further down —
// against itself as the authority, with verification fully on. That check is
// the one that proves the certificate works; this only stops every other check
// failing on a certificate it was never given.
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

let failures = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(
    `${ok ? 'PASS' : 'FAIL'}  ${label}` +
      (ok ? '' : `\n        expected ${JSON.stringify(expected)}\n        actual   ${JSON.stringify(actual)}`)
  );
}

const PORT = 34117;
const BASE = `https://127.0.0.1:${PORT}`;

const call = (method, token, args = []) =>
  fetch(`${BASE}/api/db/${method}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify({ args })
  });

const login = (username, password) =>
  fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });

(async () => {
  const { server } = startServer(db, PORT, null, () => {}, tls);
  await new Promise((r) => setTimeout(r, 300));

  // Two accounts to test the role split. The seeded admin's password is
  // unknown here, so make our own.
  await db.addUser({ username: 'srv_admin', password: 'adminpass1', name: 'Srv Admin', role: 'admin' });
  await db.addUser({ username: 'srv_rec', password: 'recpass1', name: 'Srv Rec', role: 'receptionist' });
  await db.addUser({ username: 'srv_rec2', password: 'recpass2', name: 'Srv Rec2', role: 'receptionist' });

  console.log('\n--- unauthenticated access is refused ---');
  check('read patients', (await call('getPatients')).status, 401);
  check('delete a patient', (await call('deletePatient', null, [1])).status, 401);
  check('list users', (await call('getUsers')).status, 401);
  check('create a user', (await call('addUser', null, [{ username: 'x', password: 'y', role: 'admin' }])).status, 401);
  check('open the change stream', (await fetch(`${BASE}/api/events`)).status, 401);
  check('read the current session', (await fetch(`${BASE}/api/auth/session`)).status, 401);

  console.log('\n--- the dispatcher is an allow-list, not a lookup ---');
  check('initDatabase is unreachable', (await call('initDatabase')).status, 404);
  check('constructor is unreachable', (await call('constructor')).status, 404);
  check('toString is unreachable', (await call('toString')).status, 404);
  check('an invented method is unreachable', (await call('dropEverything')).status, 404);
  check('sign-in cannot bypass the throttle', (await call('authenticateUser', null, ['srv_admin', 'adminpass1'])).status, 404);

  console.log('\n--- server source is not served as a static asset ---');
  for (const file of ['main.js', 'database-main.js', 'preload.js', 'server.js', 'db-permissions.js']) {
    check(`GET /${file}`, (await fetch(`${BASE}/${file}`)).status, 404);
  }
  check('the login page still loads', (await fetch(`${BASE}/`)).status, 200);

  console.log('\n--- signing in ---');
  check('wrong password', (await login('srv_admin', 'nope')).status, 401);
  check('unknown user', (await login('ghost', 'nope')).status, 401);

  const adminRes = await login('srv_admin', 'adminpass1');
  const adminBody = await adminRes.json();
  check('correct password', adminRes.status, 200);
  check('a token is issued', typeof adminBody.token === 'string' && adminBody.token.length >= 32, true);
  check('the response carries no password hash', 'password' in (adminBody.user || {}), false);

  const recBody = await (await login('srv_rec', 'recpass1')).json();
  const adminToken = adminBody.token;
  const recToken = recBody.token;

  console.log('\n--- permissions match the shared table ---');
  check('admin reads patients', (await call('getPatients', adminToken)).status, 200);
  check('receptionist reads patients', (await call('getPatients', recToken)).status, 200);
  check('admin may delete a patient', (await call('deletePatient', adminToken, [99999])).status, 200);
  check('receptionist may not', (await call('deletePatient', recToken, [99999])).status, 403);
  check('receptionist may not list users', (await call('getUsers', recToken)).status, 403);
  check('receptionist may not read expenses', (await call('getExpenses', recToken)).status, 403);
  check('receptionist may not write billing', (await call('addBillingItem', recToken, [1, {}])).status, 403);
  check('receptionist may book appointments', (await call('getAppointments', recToken)).status, 200);
  check('a made-up token is refused', (await call('getPatients', 'deadbeef')).status, 401);

  console.log('\n--- users listed over the wire carry no hashes ---');
  const listed = await (await call('getUsers', adminToken)).json();
  check('rows returned', listed.result.length > 0, true);
  check('no password field', listed.result.some((u) => 'password' in u), false);

  console.log('\n--- sign-out invalidates the token ---');
  await fetch(`${BASE}/api/auth/logout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${recToken}` }
  });
  check('the old token stops working', (await call('getPatients', recToken)).status, 401);

  console.log('\n--- staying signed in survives a server restart ---');
  const remembered = await (
    await fetch(`${BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'srv_rec2', password: 'recpass2', remember: true })
    })
  ).json();
  check('a remembered device signs in', typeof remembered.token, 'string');
  check('  ...and works', (await call('getPatients', remembered.token)).status, 200);

  // Restart: in-memory sessions are lost, the remembered device is not.
  server.close();
  await new Promise((r) => setTimeout(r, 400));
  let restarted = startServer(db, PORT, null, () => {}, tls);
  await new Promise((r) => setTimeout(r, 400));
  check('  ...still works after the server restarts',
        (await call('getPatients', remembered.token)).status, 200);
  await fetch(`${BASE}/api/auth/logout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${remembered.token}` }
  });
  check('  ...until it signs out', (await call('getPatients', remembered.token)).status, 401);

  console.log('\n--- an ordinary session survives a restart too ---');
  {
    // The server runs inside the desktop app, so closing DentCare on the front
    // desk used to sign out every tablet mid-task — only a device told to stay
    // signed in survived. An ordinary session now does as well.
    const ordinary = await (
      await fetch(`${BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'srv_rec2', password: 'recpass2' })
      })
    ).json();
    check('an ordinary session signs in', typeof ordinary.token, 'string');
    check('  ...and works', (await call('getPatients', ordinary.token)).status, 200);

    restarted.server.close();
    await new Promise((r) => setTimeout(r, 400));
    const again = startServer(db, PORT, null, () => {}, tls);
    await new Promise((r) => setTimeout(r, 400));
    check('  ...still works after the desktop app restarts',
          (await call('getPatients', ordinary.token)).status, 200);

    // Only ever a hash on disk, so a copy of the database is not a set of keys.
    const stored = db.findServerSession(ordinary.token);
    check('  ...and it resolves back to its user', Boolean(stored && stored.username), true);
    check('a made-up token resolves to nothing', db.findServerSession('not-a-real-token'), null);

    await fetch(`${BASE}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ordinary.token}` }
    });
    check('  ...until it signs out', (await call('getPatients', ordinary.token)).status, 401);
    check('  ...which clears the stored row rather than leaving a usable key',
          db.findServerSession(ordinary.token), null);

    again.server.close();
    await new Promise((r) => setTimeout(r, 300));
    restarted = startServer(db, PORT, null, () => {}, tls);
  }

  // Left running: the throttle checks below still need a server.
  await new Promise((r) => setTimeout(r, 300));

  console.log('\n--- the connection is actually encrypted ---');
  {
    check('the server reports itself as secure', restarted.secure, true);

    /**
     * Connect with verification fully on, trusting only this certificate.
     *
     * This is the check that means something. Everything above runs with
     * verification disabled, because fetch cannot be handed a certificate to
     * trust — so on its own it would pass just as happily against a broken
     * certificate, or none. Here the certificate is supplied as the authority
     * and Node is asked to validate properly: a certificate that does not cover
     * 127.0.0.1, or is out of date, or whose key does not match, fails.
     */
    const verified = await new Promise((resolve) => {
      const req = https.request(
        {
          host: '127.0.0.1',
          port: PORT,
          path: '/api/auth/session',
          method: 'GET',
          ca: tls.cert,
          rejectUnauthorized: true
        },
        (res) => {
          const socket = res.socket;
          resolve({
            ok: true,
            status: res.statusCode,
            authorized: socket.authorized,
            protocol: socket.getProtocol(),
            fingerprint: socket.getPeerCertificate().fingerprint256
          });
          res.resume();
        }
      );
      req.on('error', (err) => resolve({ ok: false, error: err.message }));
      req.end();
    });

    check('a strict TLS connection succeeds', verified.ok, true);
    check('  ...and the certificate validates', verified.authorized, true);
    check('  ...over a modern protocol', ['TLSv1.2', 'TLSv1.3'].includes(verified.protocol), true);
    check('  ...presenting the fingerprint Settings shows',
      verified.fingerprint, tls.fingerprint);
    // Still a real server behind it, not just a handshake.
    check('  ...and the app answers on it', verified.status, 401);

    // A certificate that does not name the address is one browsers reject
    // outright rather than merely warn about.
    const crypto = require('crypto');
    const names = new crypto.X509Certificate(tls.cert).subjectAltName || '';
    check('the certificate names this machine', names.includes('IP Address:127.0.0.1'), true);
    check('  ...and localhost', names.includes('DNS:localhost'), true);

    // Plain HTTP against the TLS port must not quietly work.
    const plain = await fetch(`http://127.0.0.1:${PORT}/`).then(
      () => 'answered',
      () => 'refused'
    );
    check('plain http is not served alongside it', plain, 'refused');
  }

  console.log('\n--- repeated failures are throttled (SEC-6) ---');
  let lastStatus = 0;
  for (let i = 0; i < 12; i++) {
    lastStatus = (await login('srv_admin', 'wrong-every-time')).status;
  }
  check('locked out after repeated failures', lastStatus, 429);
  check('a correct password is still refused while locked', (await login('srv_admin', 'adminpass1')).status, 429);

  restarted.server.close();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* db handle open */ }
  console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED'}`);
  process.exit(failures === 0 ? 0 : 1);
})();
