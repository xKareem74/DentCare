/**
 * Express server for local network access to DentCare.
 *
 * Browser clients on the LAN run the same React bundle as the desktop app and
 * reach the database over HTTP instead of IPC. Authorisation is shared with
 * the IPC path via db-permissions.js, so both transports enforce the same
 * rules.
 *
 * Transport: HTTPS, using a certificate DentCare issues for itself — see
 * certificate.js. There is no certificate authority on a clinic LAN to ask for
 * a real one, so the connection is encrypted but the machine's identity cannot
 * be vouched for: each device shows a warning once, and whoever accepts it
 * checks the fingerprint shown in Settings.
 *
 * It falls back to plain HTTP only if a certificate cannot be produced at all.
 * A clinic with no network is worse than one with an unencrypted network it has
 * been told about — and the Settings screen says which it got.
 */

const express = require('express');
const http = require('http');
const https = require('https');
const compression = require('compression');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { authorise, methodSpec } = require('./db-permissions.js');

// Files in public/ that are server-side source, not browser assets. Without
// this the static handler happily serves main.js and database-main.js — the
// entire schema and business logic — to anyone on the network.
const SERVER_ONLY_FILES = new Set([
  'main.js',
  'preload.js',
  'database-main.js',
  'db-permissions.js',
  'server.js'
]);

// Sign-in throttling, per client address.
const MAX_FAILED_ATTEMPTS = 10;
const LOCKOUT_MS = 15 * 60 * 1000;

// Fallback idle timeout when the setting is absent. 0 means "never expire".
const DEFAULT_SESSION_MINUTES = 30;

/**
 * Start the Express server.
 * @param {object} dbModule - The database-main.js module
 * @param {number} port - Port to listen on (default 3000)
 * @param {function} onWrite - Called when a browser client writes; notifies the Electron renderer
 * @param {function} log - Optional logger (level, message)
 * @returns {object} { server, broadcast }
 */
function startServer(dbModule, port = 3000, onWrite, log = () => {}, tls = null) {
  const app = express();

  // ----- sessions ---------------------------------------------------------
  // token -> { userId, role, username, expiresAt }
  const sessions = new Map();
  // client address -> { failures, lockedUntil }
  const attempts = new Map();

  function idleTimeoutMs() {
    try {
      const raw = dbModule.getSetting('session_timeout_minutes');
      const minutes = raw === null || raw === undefined ? DEFAULT_SESSION_MINUTES : Number(raw);
      if (!Number.isFinite(minutes) || minutes <= 0) return 0; // never expire
      return minutes * 60 * 1000;
    } catch {
      return DEFAULT_SESSION_MINUTES * 60 * 1000;
    }
  }

  function createSession(user, { remembered = false } = {}) {
    const token = crypto.randomBytes(32).toString('hex');
    const ttl = idleTimeoutMs();
    const expiresAt = remembered || !ttl ? Infinity : Date.now() + ttl;
    sessions.set(token, {
      userId: user.id,
      role: user.role,
      username: user.username,
      remembered,
      // A device told to stay signed in does not expire on idle; that is the
      // whole point of the option.
      expiresAt
    });
    // Also written down, so closing the desktop app the server runs inside no
    // longer signs out every tablet in the building. Only a hash is stored.
    // A remembered device already has its own row and does not need a second.
    if (!remembered) {
      try {
        dbModule.saveServerSession(token, { userId: user.id, expiresAt });
      } catch (err) {
        log('warn', `[Server] could not persist session: ${err.message}`);
      }
    }
    return token;
  }

  // Resolves the bearer token to a session, sliding its expiry on each use so
  // an active client is not signed out mid-task.
  function sessionFor(req) {
    const header = req.get('authorization') || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return null;

    let session = sessions.get(token);

    // In-memory sessions die with the process, and this server lives inside
    // the desktop app — so a reboot of the front desk PC would sign out every
    // tablet. A remembered device is looked up in the database instead.
    if (!session) {
      const device = dbModule.findRememberedDevice(token);
      if (device) {
        session = {
          userId: device.userId,
          role: device.role,
          username: device.username,
          remembered: true,
          expiresAt: Infinity
        };
        sessions.set(token, session);
        log('info', `[Server] Restored remembered device for ${device.username}`);
        return session;
      }

      // An ordinary session, written down when it was created. Restoring it is
      // what stops a restart of the desktop app signing out every tablet.
      // Expiry is enforced on the stored row, so a session that timed out while
      // the app was closed does not come back to life.
      const stored = dbModule.findServerSession(token);
      if (!stored) return null;
      session = {
        userId: stored.userId,
        role: stored.role,
        username: stored.username,
        remembered: false,
        expiresAt: Date.now() + (idleTimeoutMs() || 0)
      };
      if (!idleTimeoutMs()) session.expiresAt = Infinity;
      sessions.set(token, session);
      log('info', `[Server] Restored session for ${stored.username}`);
      return session;
    }

    if (Date.now() > session.expiresAt) {
      sessions.delete(token);
      try {
        dbModule.deleteServerSession(token);
      } catch {
        /* the sweep below will get it */
      }
      return null;
    }
    if (!session.remembered) {
      const ttl = idleTimeoutMs();
      session.expiresAt = ttl ? Date.now() + ttl : Infinity;
      // Slid on the stored row too, or a client that is plainly in use would
      // still be signed out by the expiry written when it first connected.
      try {
        dbModule.touchServerSession(token, session.expiresAt);
      } catch {
        /* in-memory expiry still applies */
      }
    }
    return session;
  }

  setInterval(() => {
    const now = Date.now();
    for (const [token, session] of sessions) {
      if (!session.remembered && now > session.expiresAt) sessions.delete(token);
    }
    for (const [addr, record] of attempts) {
      if (record.lockedUntil && now > record.lockedUntil) attempts.delete(addr);
    }
    // Stored sessions are swept too, so an abandoned one does not sit in the
    // database as a usable key long after it stopped being a session.
    try {
      dbModule.purgeExpiredServerSessions();
    } catch {
      /* expiry is still enforced on read */
    }
  }, 60_000).unref();

  // ----- change notifications --------------------------------------------
  const sseClients = [];
  let broadcastTimer = null;
  function broadcast() {
    if (broadcastTimer) return;
    broadcastTimer = setTimeout(() => {
      broadcastTimer = null;
      const data = `data: ${JSON.stringify({ type: 'data-changed' })}\n\n`;
      for (let i = sseClients.length - 1; i >= 0; i--) {
        try {
          sseClients[i].res.write(data);
        } catch {
          sseClients.splice(i, 1);
        }
      }
    }, 500);
  }

  app.use(express.json({ limit: '10mb' }));

  // Never serve main-process source over the network.
  app.use((req, res, next) => {
    let name;
    try {
      name = path.basename(decodeURIComponent(req.path));
    } catch {
      return res.status(400).json({ error: 'Bad request' });
    }
    if (SERVER_ONLY_FILES.has(name)) return res.status(404).end();
    return next();
  });

  /**
   * Compress everything on the way out.
   *
   * The renderer bundle is close to a megabyte of JavaScript and it was going
   * over the clinic wifi uncompressed, on every load, to phones and tablets
   * that then had to parse all of it. Gzip takes roughly three quarters off
   * text like this, which is the single biggest thing between a slow device and
   * a usable one. The desktop app loads from disk and never touches this.
   */
  app.use(compression());

  /**
   * Say so when the bundle being served is a development build.
   *
   * `npm run dev` writes an unminified bundle with eval-wrapped modules over
   * the same public/bundle.js this server hands out — six times the bytes, and
   * markedly slower to run. On the clinic machine that is invisible; on a phone
   * over wifi it is the difference between quick and unusable, with nothing on
   * screen to explain it.
   *
   * Checked when the file is actually requested, not once at startup: `npm run
   * dev` launches webpack and Electron together, so at startup the bundle on
   * disk is still whatever the last build left there and the warning missed the
   * very case it exists for. Logged once, so a tablet refreshing does not fill
   * the log.
   */
  let bundleWarned = false;
  app.use((req, res, next) => {
    if (bundleWarned || !/bundle\.js$/.test(req.path)) return next();
    bundleWarned = true;
    try {
      const bundlePath = path.join(__dirname, path.basename(req.path));
      const head = fs.readFileSync(bundlePath, 'utf8').slice(0, 400);
      if (head.includes('"eval" devtool') || head.includes('mode: "development"')) {
        const mb = (fs.statSync(bundlePath).size / 1048576).toFixed(1);
        log(
          'warn',
          `[Server] Serving a development build (${mb}MB) to other devices, which will be slow. ` +
            'Use the installed app, or run "npm run build", for the production bundle.'
        );
      }
    } catch {
      // Unreadable bundle is the static handler's problem, not ours.
    }
    return next();
  });

  app.use(
    express.static(path.join(__dirname), {
      setHeaders: (res, filePath) => {
        // Deliberately NOT immutable for scripts. Webpack writes bundle.js and
        // 130.bundle.js with those exact names every build, so a cached copy
        // and a fresh one are indistinguishable by URL — telling a tablet to
        // keep one for a week would leave it running last month's app with no
        // way to notice. They revalidate instead: a 304 is a few bytes, and the
        // download only happens when the file has genuinely changed.
        if (/\.(js|css|html)$/i.test(filePath)) {
          res.setHeader('Cache-Control', 'no-cache');
        } else if (/\.(png|jpe?g|gif|svg|woff2?|ttf|ico)$/i.test(filePath)) {
          // Icons and fonts are replaced by hand, rarely, and a stale one is
          // cosmetic rather than wrong.
          res.setHeader('Cache-Control', 'public, max-age=604800');
        }
      }
    })
  );

  // ----- authentication ---------------------------------------------------

  app.post('/api/auth/login', async (req, res) => {
    const addr = req.ip || req.socket.remoteAddress || 'unknown';
    const record = attempts.get(addr) || { failures: 0, lockedUntil: 0 };

    if (record.lockedUntil && Date.now() < record.lockedUntil) {
      const seconds = Math.ceil((record.lockedUntil - Date.now()) / 1000);
      log('warn', `[Server] Sign-in blocked for ${addr}, ${seconds}s remaining`);
      return res
        .status(429)
        .json({ error: `Too many failed attempts. Try again in ${seconds} seconds.` });
    }

    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'Username and password are required' });
    }

    let user = null;
    try {
      user = await dbModule.authenticateUser(username, password);
    } catch (err) {
      log('error', `[Server] authenticateUser failed: ${err.message}`);
      return res.status(500).json({ error: 'Sign-in failed' });
    }

    if (!user) {
      record.failures += 1;
      if (record.failures >= MAX_FAILED_ATTEMPTS) {
        record.lockedUntil = Date.now() + LOCKOUT_MS;
        record.failures = 0;
        log('warn', `[Server] Locking out ${addr} after repeated failures`);
      }
      attempts.set(addr, record);
      // Deliberately vague: do not reveal whether the username exists.
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    attempts.delete(addr);
    const remember = Boolean(req.body && req.body.remember);
    const token = createSession(user, { remembered: remember });
    if (remember) {
      dbModule.rememberDevice(token, user.id, req.get('user-agent') || null);
      log('info', `[Server] ${username} signed in from ${addr} and will stay signed in`);
    } else {
      log('info', `[Server] ${username} signed in from ${addr}`);
    }
    return res.json({ token, user });
  });

  app.post('/api/auth/logout', (req, res) => {
    const header = req.get('authorization') || '';
    if (header.startsWith('Bearer ')) {
      const token = header.slice(7);
      sessions.delete(token);
      // Signing out means signing out: the device is no longer remembered, and
      // the stored session goes with it. Leaving that row behind would make the
      // token work again after the next restart — a sign-out that did not.
      dbModule.forgetDevice(token);
      dbModule.deleteServerSession(token);
    }
    return res.json({ ok: true });
  });

  // Lets a reloaded browser client find out whether its stored token is still
  // good, mirroring the desktop app's 'get-session'.
  app.get('/api/auth/session', (req, res) => {
    const session = sessionFor(req);
    if (!session) return res.status(401).json({ error: 'Authentication required' });
    return res.json({ user: dbModule.getUserById(session.userId) });
  });

  // ----- change stream ----------------------------------------------------

  app.get('/api/events', (req, res) => {
    // The token arrives as a query parameter: EventSource cannot set headers.
    const token = req.query.token;
    const session = token ? sessions.get(token) : null;
    if (!session || Date.now() > session.expiresAt) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive'
    });
    res.write('\n');
    const client = { res, token };
    sseClients.push(client);
    req.on('close', () => {
      const idx = sseClients.indexOf(client);
      if (idx !== -1) sseClients.splice(idx, 1);
    });
  });

  // ----- database RPC -----------------------------------------------------

  /**
   * Record a completed write in the activity log. Mirrors recordAudit in
   * main.js — the audit log had no writer at all until both transports gained
   * one, so Settings showed admins a log that could only ever be empty.
   */
  function recordAudit(method, args, session) {
    if (!session || method === 'logActivity') return;
    try {
      const detail = args
        .filter((a) => typeof a === 'number' || (typeof a === 'string' && a.length <= 40))
        .slice(0, 3)
        .join(', ');
      const user = dbModule.getUserById ? dbModule.getUserById(session.userId) : null;
      dbModule.logActivity({
        user_id: session.userId,
        username: user ? user.username : String(session.userId),
        action: method,
        description: detail || null,
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      log('warn', `[Audit] could not record ${method}: ${err.message}`);
    }
  }

  // Methods that record who performed the action, and the argument position
  // and field the acting user belongs in.
  //
  // The Electron transport stamps these from its own session in main.js, so a
  // payment taken at the desk knows who took it. The HTTP transport did not
  // stamp anything, so the same payment taken on a tablet over the LAN came
  // back with no name against it — and a receipt that cannot say who took the
  // money is most of the way to not being a receipt. Taking it from the session
  // rather than the request body is also the only version that can be trusted:
  // a client should not be able to sign an action as somebody else.
  const ACTOR_STAMPS = {
    recordPayment: { arg: 1, field: 'created_by' },
    refundPayment: { arg: 1, field: 'created_by' },
    issueDocumentNumber: { arg: 0, field: 'issuedBy' }
  };

  function stampActor(method, args, session) {
    const stamp = ACTOR_STAMPS[method];
    if (!stamp || !session) return args;
    const stamped = args.slice();
    const payload = stamped[stamp.arg];
    // Only ever added to an object payload; a caller passing something else is
    // left alone rather than having its argument replaced.
    if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
      stamped[stamp.arg] = { ...payload, [stamp.field]: session.userId };
    } else if (payload === undefined || payload === null) {
      stamped[stamp.arg] = { [stamp.field]: session.userId };
    }
    return stamped;
  }

  app.post('/api/db/:method', (req, res) => {
    const method = req.params.method;
    const args = Array.isArray(req.body && req.body.args) ? req.body.args : [];

    // Sign-in has its own throttled route; allowing it here would be an
    // unthrottled password oracle.
    if (method === 'authenticateUser') {
      return res.status(404).json({ error: 'Use /api/auth/login' });
    }

    const decision = authorise(sessionFor(req), method, args);
    if (!decision.ok) {
      if (decision.status !== 404) {
        log('warn', `[Server] ${decision.error}: ${method}`);
      }
      return res.status(decision.status).json({ error: decision.error });
    }

    // Belt and braces: the table is the allow-list, but never dispatch to
    // something that is not an own function of the module.
    if (!Object.prototype.hasOwnProperty.call(dbModule, method) || typeof dbModule[method] !== 'function') {
      return res.status(404).json({ error: `Unknown method: ${method}` });
    }

    try {
      const result = dbModule[method](...stampActor(method, args, sessionFor(req)));
      Promise.resolve(result)
        .then((value) => {
          res.json({ result: value === undefined ? null : value });
          if (methodSpec(method).write) {
            // Audited on the same terms as the Electron transport, so a write
            // made from a browser on the LAN is as traceable as one made at
            // the desk. db-permissions.js exists to stop the two drifting;
            // the audit trail should not drift either.
            recordAudit(method, args, sessionFor(req));
            broadcast();
            if (typeof onWrite === 'function') onWrite();
          }
        })
        .catch((err) => {
          log('error', `[Server] ${method} rejected: ${err.message}`);
          res.status(500).json({ error: err.message });
        });
    } catch (err) {
      log('error', `[Server] ${method} threw: ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  });

  // SPA fallback for client-side routes.
  app.get('/{*splat}', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
  });

  // Encrypted where possible, plain where not.
  //
  // The clinic LAN has no certificate authority to ask, so DentCare signs its
  // own (see certificate.js). That protects the traffic, which is the whole
  // point — sign-in details and patient records were crossing the network in
  // the open. It cannot prove identity to a browser, so each device shows a
  // warning once and someone accepts it against the fingerprint in Settings.
  //
  // If a certificate cannot be produced at all, the server still starts on
  // plain HTTP: a clinic with no network access is a worse outcome than one
  // with an unencrypted network it has been told about. `secure` travels back
  // to the caller so the Settings screen can say which it got.
  let server;
  let secure = false;

  if (tls && tls.cert && tls.key) {
    try {
      server = https.createServer({ cert: tls.cert, key: tls.key }, app);
      secure = true;
    } catch (err) {
      log('error', `[Server] Certificate rejected, falling back to plain HTTP: ${err.message}`);
      server = http.createServer(app);
    }
  } else {
    log('warn', '[Server] No certificate available — serving plain HTTP');
    server = http.createServer(app);
  }

  server.listen(port, '0.0.0.0', () => {
    log('info', `[Server] Listening on port ${port} over ${secure ? 'https' : 'http'}`);
  });

  // Without a listener here, a busy port raises an unhandled error in the main
  // process. Say which program to blame and carry on: the desktop app works
  // perfectly well with no network access, so a taken port is a reason to warn,
  // not a reason to refuse to start.
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      log(
        'warn',
        `[Server] Port ${port} is already taken, so other devices cannot reach this clinic. ` +
          'Another copy of DentCare, or another program, is using it.'
      );
    } else {
      log('error', `[Server] Could not start: ${err.message}`);
    }
  });

  return { server, broadcast, secure };
}

module.exports = { startServer };
