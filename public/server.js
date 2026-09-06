/**
 * Express server for local network access to DentCare.
 *
 * Browser clients on the LAN run the same React bundle as the desktop app and
 * reach the database over HTTP instead of IPC. Authorisation is shared with
 * the IPC path via db-permissions.js, so both transports enforce the same
 * rules.
 *
 * Transport note: this speaks plain HTTP. Sign-in credentials and patient data
 * are readable by anyone able to observe the network, so it belongs on a
 * trusted clinic LAN (WPA2/3, no guest access). Adding TLS is the next step if
 * the network is shared.
 */

const express = require('express');
const path = require('path');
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
function startServer(dbModule, port = 3000, onWrite, log = () => {}) {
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
    sessions.set(token, {
      userId: user.id,
      role: user.role,
      username: user.username,
      remembered,
      // A device told to stay signed in does not expire on idle; that is the
      // whole point of the option.
      expiresAt: remembered || !ttl ? Infinity : Date.now() + ttl
    });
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
      if (!device) return null;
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

    if (Date.now() > session.expiresAt) {
      sessions.delete(token);
      return null;
    }
    if (!session.remembered) {
      const ttl = idleTimeoutMs();
      session.expiresAt = ttl ? Date.now() + ttl : Infinity;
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

  app.use(express.static(path.join(__dirname)));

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
      // Signing out means signing out: the device is no longer remembered.
      dbModule.forgetDevice(token);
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
      const result = dbModule[method](...args);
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

  const server = app.listen(port, '0.0.0.0', () => {
    log('info', `[Server] Listening on port ${port}`);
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

  return { server, broadcast };
}

module.exports = { startServer };
