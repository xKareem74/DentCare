const {
  app,
  BrowserWindow,
  ipcMain,
  Notification,
  safeStorage,
  dialog,
  shell,
} = require('electron');
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const nodemailer = require('nodemailer');
const backups = require('./backup-restore.js');
const { MIN_PASSWORD, makeKey } = require('./backup-crypto.js');
const { authorise, methodForChannel, roleHas } = require('./db-permissions.js');

// Auto-reload the renderer when webpack rebuilds (dev only).
//
// This watched '../dist', which is electron-builder's output folder — nothing
// to do with the running app. Webpack writes the renderer bundle into this
// directory (public/), so the watcher never saw a UI rebuild and the window
// never reloaded: dev showed stale code until someone pressed Ctrl+R. What it
// did see was an installer build writing to dist/, which is why the app would
// occasionally reload for no visible reason.
//
// Watching __dirname fixes both. A renderer reload is what is wanted for a UI
// change: restarting the whole app for a CSS tweak is far too blunt.
//
// But the main process is loaded once at startup, and a reload of the window
// does not touch it — so an edit to the database queries, the IPC handlers, the
// preload bridge or the network server appeared to do nothing at all. That is
// hours of looking at an unchanged screen and concluding the change did not
// work. Those four files get a real restart; everything else keeps the gentle
// reload.
if (process.env.NODE_ENV === 'development') {
  const electronReload = require('electron-reload');

  electronReload(__dirname, {
    ignored: /database-main\.js|db-permissions\.js|server\.js|preload\.js|main\.js/,
  });

  electronReload(
    [
      path.join(__dirname, 'database-main.js'),
      path.join(__dirname, 'db-permissions.js'),
      path.join(__dirname, 'billing-math.js'),
      path.join(__dirname, 'server.js'),
      path.join(__dirname, 'preload.js'),
    ],
    {
      electron: path.join(__dirname, '..', 'node_modules', '.bin', 'electron'),
      hardResetMethod: 'exit',
    }
  );
}

// Set app user model ID so Windows notifications show "DentCare" instead of "Electron"
app.setAppUserModelId('com.dentcare.app');

/**
 * One copy of DentCare at a time.
 *
 * Nothing stopped a second one starting, and a receptionist double-clicking the
 * icon is how that happens. Two copies share one SQLite file but not each
 * other's state: each holds its own view of the day, and neither is told when
 * the other writes — so the schedule on one screen quietly stops matching the
 * other, and the second copy cannot bind the LAN port either.
 *
 * Asking for the lock and losing it means another copy is already up: bring
 * that one forward and close this one, which is what double-clicking the icon
 * should do anyway.
 */
if (!app.requestSingleInstanceLock()) {
  // quit() is not immediate, and everything below this line would otherwise
  // still run: the doomed copy opened the database, started a backup and tried
  // to claim the LAN port before disappearing. Stop here instead. `return` is
  // legal at the top of a CommonJS module.
  app.quit();
  return;
}

app.on('second-instance', () => {
  const [existing] = BrowserWindow.getAllWindows();
  if (existing) {
    if (existing.isMinimized()) existing.restore();
    existing.show();
    existing.focus();
  }
});

// Use software rendering if GPU acceleration is unavailable (prevents GPU process crash errors)
app.disableHardwareAcceleration();

// Reminder service state
let reminderInterval = null;
let reminderSettings = {
  enabled: true,
  reminderMinutes: 15, // Minutes before appointment to remind
  checkIntervalMs: 60000, // Check every minute
};
let notifiedAppointments = new Set(); // Track appointments we've already notified about

// SMTP / email config (loaded from DB after init)
const DEFAULT_SMTP_CONFIG = {
  enabled: false,
  host: '',
  port: 587,
  secure: false,
  user: '',
  pass: '',
  from: '',
};
let smtpConfig = { ...DEFAULT_SMTP_CONFIG };

function encryptSmtpPassword(pass) {
  if (!pass) return pass;
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return 'ENC:' + safeStorage.encryptString(pass).toString('base64');
    }
  } catch (e) {
    log('warn', `safeStorage encrypt failed: ${e.message}`);
  }
  return pass;
}

function decryptSmtpPassword(stored) {
  if (!stored || !stored.startsWith('ENC:')) return stored;
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(Buffer.from(stored.slice(4), 'base64'));
    }
  } catch (e) {
    log('warn', `safeStorage decrypt failed: ${e.message}`);
  }
  return '';
}

function loadSmtpConfig() {
  if (!dbModule) return;
  try {
    const raw = dbModule.getSetting('smtp_config');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.pass) parsed.pass = decryptSmtpPassword(parsed.pass);
      smtpConfig = { ...smtpConfig, ...parsed };
    }
  } catch {}
}

/**
 * Reminder settings survive a restart.
 *
 * They were held in memory and nowhere else, so whatever the clinic chose in
 * Settings quietly went back to "on, 15 minutes" at every launch — and since
 * the screen reads the same in-memory copy, it showed the default back as
 * though it had been saved.
 */
/** Today where the clinic is, which is not always today in UTC. */
function localDateStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function loadReminderSettings() {
  if (!dbModule) return;
  try {
    const raw = dbModule.getSetting('reminder_settings');
    if (raw) reminderSettings = { ...reminderSettings, ...JSON.parse(raw) };
  } catch {
    // Unreadable value: keep the defaults rather than refusing to start.
  }
}

function saveReminderSettings(settings) {
  reminderSettings = { ...reminderSettings, ...settings };
  if (dbModule) dbModule.setSetting('reminder_settings', JSON.stringify(reminderSettings));
}

function saveSmtpConfig(config) {
  smtpConfig = { ...smtpConfig, ...config };
  const toStore = { ...smtpConfig };
  if (toStore.pass) toStore.pass = encryptSmtpPassword(toStore.pass);
  if (dbModule) dbModule.setSetting('smtp_config', JSON.stringify(toStore));
}

async function sendEmail({ to, subject, html, text }) {
  if (!smtpConfig.enabled || !smtpConfig.host || !smtpConfig.user) {
    throw new Error('SMTP not configured or disabled');
  }
  const transporter = nodemailer.createTransport({
    host: smtpConfig.host,
    port: smtpConfig.port || 587,
    secure: smtpConfig.secure || false,
    auth: { user: smtpConfig.user, pass: smtpConfig.pass },
    tls: { rejectUnauthorized: app.isPackaged },
  });
  await transporter.sendMail({
    from: smtpConfig.from || smtpConfig.user,
    to,
    subject,
    html,
    text,
  });
}

// Database module (runs in main process)
let dbModule = null;
let dbInitialized = false;

// Logging utility
const logFile = path.join(app.getPath('userData'), 'logs', 'app.log');

function ensureLogDirectory() {
  const logDir = path.dirname(logFile);
  if (!fs.existsSync(logDir)) {
    fs.mkdirSync(logDir, { recursive: true });
  }
}

function log(level, message) {
  ensureLogDirectory();
  const timestamp = new Date().toISOString();
  const logMessage = `[${timestamp}] [${level.toUpperCase()}] ${message}\n`;

  // Write to file
  fs.appendFileSync(logFile, logMessage);

  // Also log to console in development
  if (!app.isPackaged) {
    console.log(logMessage.trim());
  }
}

// Get the proper data directory
function getDataPath() {
  const dataPath = path.join(app.getPath('userData'), 'data');
  if (!fs.existsSync(dataPath)) {
    fs.mkdirSync(dataPath, { recursive: true });
  }
  return dataPath;
}

function createWindow() {
  // Get icon path - prefer ICO on Windows for better taskbar/desktop display
  const isWindows = process.platform === 'win32';
  const possibleIconPaths = isWindows
    ? [
        // Windows: prefer .ico for proper taskbar/desktop scaling
        path.join(__dirname, 'icon.ico'),
        path.join(__dirname, '..', 'build', 'icon.ico'),
        path.join(process.resourcesPath || '', 'build', 'icon.ico'),
        path.join(__dirname, 'icon.png'),
        path.join(__dirname, '..', 'build', 'icon.png'),
        path.join(process.resourcesPath || '', 'build', 'icon.png'),
      ]
    : [
        // macOS/Linux: prefer .png
        path.join(__dirname, 'icon.png'),
        path.join(__dirname, '..', 'build', 'icon.png'),
        path.join(process.resourcesPath || '', 'build', 'icon.png'),
        path.join(__dirname, 'icon.ico'),
        path.join(__dirname, '..', 'build', 'icon.ico'),
        path.join(process.resourcesPath || '', 'build', 'icon.ico'),
      ];
  const iconPath = possibleIconPaths.find((p) => fs.existsSync(p));

  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'DentCare',
    icon: iconPath || undefined,
    show: false, // Don't show until ready
    backgroundColor: '#F8FAFC',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
      webSecurity: true,
      sandbox: false, // Required for better-sqlite3
      // preload cannot call app.getPath, and re-deriving the directory from a
      // hardcoded app name got it wrong on Linux. Hand it the real one.
      additionalArguments: [`--dentcare-user-data=${app.getPath('userData')}`],
    },
  });

  // Remove menu bar
  win.setMenuBarVisibility(false);

  // Security: Disable navigation to external URLs
  win.webContents.on('will-navigate', (event, url) => {
    const parsedUrl = new URL(url);
    if (parsedUrl.protocol !== 'file:') {
      event.preventDefault();
    }
  });

  // Security: Disable new window creation
  win.webContents.setWindowOpenHandler(() => {
    return { action: 'deny' };
  });

  win.loadFile(path.join(__dirname, 'index.html'));

  // Show window when ready to prevent white flash
  win.once('ready-to-show', () => {
    win.show();
  });

  // Dev mode: auto-reload when webpack rebuilds bundle.js
  if (!app.isPackaged) {
    const bundlePath = path.join(__dirname, 'bundle.js');
    let reloadDebounce = null;
    fs.watch(bundlePath, () => {
      if (reloadDebounce) clearTimeout(reloadDebounce);
      reloadDebounce = setTimeout(() => {
        if (win && !win.isDestroyed()) {
          win.webContents.reloadIgnoringCache();
        }
      }, 500);
    });
  }

  log('info', `DentCare started - Version ${app.getVersion()}`);
  log('info', `Data directory: ${getDataPath()}`);
}

// Initialize database in main process
function initializeDatabase() {
  if (dbInitialized) return true;

  try {
    dbModule = require('./database-main.js');
    if (backups.recoverInterruptedRestore(app.getPath('userData'))) {
      log('warn', '[Restore] The last restore did not finish. The original data was put back.');
    }
    const success = dbModule.initDatabase(app.getPath('userData'));
    dbInitialized = success;
    if (success) {
      log('info', 'Database initialized successfully in main process');
      loadSmtpConfig();
      loadReminderSettings();

      // If this machine was told to stay signed in, restore that session now
      // so nobody has to type anything on launch.
      try {
        const stayId = dbModule.getSetting('stay_signed_in_user_id');
        if (stayId) {
          const user = dbModule.getUserById(Number(stayId));
          if (user) {
            currentSessionUserId = user.id;
            log('info', `[Auth] Staying signed in as ${user.username} on this device`);
          } else {
            dbModule.setSetting('stay_signed_in_user_id', '');
          }
        }
      } catch (e) {
        log('warn', `[Auth] Could not restore the signed-in device: ${e.message}`);
      }
    } else {
      log('warn', 'Database initialization failed, renderer will use in-memory storage');
    }
    return success;
  } catch (error) {
    log('error', `Failed to load database module: ${error.message}`);
    dbInitialized = false;
    return false;
  }
}

// ============================================
// Session & Permission Enforcement
// ============================================

// Track the authenticated user in main process memory.
// Updated via 'set-session' IPC after login; cleared on logout.
let currentSessionUserId = null;

// Resolve the signed-in user to the { userId, role } shape authorise() expects.
// Returns null when nobody is signed in, which authorise() treats as "may only
// call preAuth methods".
function currentSession() {
  if (!dbModule || !currentSessionUserId) return null;
  const user = dbModule.getUserById(currentSessionUserId);
  return user ? { userId: user.id, role: user.role } : null;
}

function denied(decision, channel) {
  log('warn', `[Security] ${decision.error} on ${channel} (session user ${currentSessionUserId})`);
  const err = new Error(decision.error);
  err.code = decision.status === 401 ? 'UNAUTHENTICATED' : 'FORBIDDEN';
  return err;
}

/**
 * Record a completed write in the activity log.
 *
 * The audit log had every part except a writer: the table, the query, the IPC
 * handler, the permission entry and a logActivity() on AuthContext all
 * existed, and no component ever called it — so Settings showed admins an
 * audit log that could only ever be empty.
 *
 * Writing it here rather than at each call site means one place decides, and a
 * new database write is audited by existing simply, instead of by someone
 * remembering to add a line.
 */
function recordAudit(method, args) {
  // Never audit the audit write itself.
  if (!dbModule || method === 'logActivity') return;
  const session = currentSession();
  if (!session) return;

  try {
    // Arguments carry signatures, note bodies and base64 images. Keep only
    // small scalars, which is enough to say which row was touched.
    const detail = args
      .filter((a) => typeof a === 'number' || (typeof a === 'string' && a.length <= 40))
      .slice(0, 3)
      .join(', ');
    const user = dbModule.getUserById ? dbModule.getUserById(session.userId) : null;
    dbModule.logActivity({
      user_id: session.userId,
      username: user?.username || String(session.userId),
      action: method,
      description: detail || null,
      timestamp: new Date().toISOString(),
    });
  } catch (e) {
    // An audit failure must never take a successful write down with it.
    log('warn', `[Audit] could not record ${method}: ${e.message}`);
  }
}

// Wraps a db-* handler with the shared authorisation check. Every db-* channel
// goes through this, so a handler cannot be registered without a permission:
// a channel missing from db-permissions.js resolves to no method and is
// refused outright.
function guardDb(channel, handler) {
  return async (event, ...args) => {
    const method = methodForChannel(channel);
    if (!method) {
      throw denied({ error: `Unregistered channel: ${channel}`, status: 403 }, channel);
    }
    const decision = authorise(currentSession(), method, args);
    if (!decision.ok) throw denied(decision, channel);
    return handler(event, ...args);
  };
}

// Requires a signed-in user for channels that are not db-* but still reach the
// database (the avatar handlers write to the patients table).
function requireSession(channel) {
  if (!currentSession()) {
    throw denied({ error: 'Authentication required', status: 401 }, channel);
  }
}

// IPC Handlers
// Store write handler references so we can wrap them with broadcast() later
// without accessing private ipcMain internals. The stored reference is the
// guarded one, so the broadcast rewrap below cannot strip the check.
const writeHandlers = new Map();

// Tell every open window the database changed.
//
// A write from a browser on the LAN already did this, and a write from the
// desktop app already told the browsers — but a write from the desktop app
// told the desktop app nothing. Each screen was left to announce its own
// writes, and 59 of the 78 write functions never did, so anything watching
// from elsewhere went stale: marking a reminder done left the sidebar badge
// showing it for up to a minute, until the next sixty-second poll.
//
// Doing it here means every write says so, including the ones nobody
// remembered to wire up and any added later.
function notifyRenderers() {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('data-changed');
  }
}

function handleWrite(channel, handler) {
  const guarded = guardDb(channel, handler);
  // Audited after the handler returns, so a refused or failed write leaves no
  // entry claiming it happened.
  const audited = async (event, ...args) => {
    const result = await guarded(event, ...args);
    recordAudit(methodForChannel(channel), args);
    // Same reasoning as the audit: only a write that actually happened is
    // announced, because a throw above leaves this unreached.
    notifyRenderers();
    return result;
  };
  writeHandlers.set(channel, audited);
  ipcMain.handle(channel, audited);
}

// The LAN server's address, for the Network access panel in Settings.
//
// Reception needs to type this into a browser on another machine, and it is
// otherwise only written to the log at startup. It can also change when the
// router hands out a new address, so the panel reads it live rather than
// remembering what it was.
const NETWORK_PORT = 3000;
let networkServerRunning = false;
let networkServerError = null;
// Set once the server is up; signs out every browser on the network.
let endNetworkSessions = null;

function lanAddresses() {
  const interfaces = require('os').networkInterfaces();
  const found = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      // Skip loopback: another device cannot reach 127.0.0.1.
      if (iface.family === 'IPv4' && !iface.internal) {
        found.push({ address: iface.address, adapter: name });
      }
    }
  }
  return found;
}

ipcMain.handle('get-network-info', () => ({
  running: networkServerRunning,
  error: networkServerError,
  port: NETWORK_PORT,
  addresses: lanAddresses(),
}));

// Read counterpart to handleWrite; every db-* read is registered through it.
function handleRead(channel, handler) {
  ipcMain.handle(channel, guardDb(channel, handler));
}

// Validate that a value is a positive integer (safe DB id)
function validateId(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0;
}

// Session management IPC.
//
// There is deliberately no 'set-session': the renderer used to hand main a
// user id, which meant any renderer code could claim to be an admin and every
// permission check below would believe it. The session is now established only
// by a successful db-authenticate-user, inside main.
//
// 'get-session' replaces the old restore path, where the renderer read a user
// id from sessionStorage and looked it up. Main already knows who is signed
// in, so a renderer reload asks rather than asserts, and a main-process
// restart correctly leaves nobody signed in.
ipcMain.handle('get-session', () => {
  const session = currentSession();
  return session ? dbModule.getUserById(session.userId) : null;
});
ipcMain.handle('clear-session', () => {
  if (currentSessionUserId) {
    log('info', `[Auth] Session ended for user ${currentSessionUserId}`);
  }
  currentSessionUserId = null;
  // Signing out means signing out: this device stops staying signed in.
  if (dbModule) dbModule.setSetting('stay_signed_in_user_id', '');
});

ipcMain.handle('get-app-path', (event, name) => {
  return app.getPath(name);
});

ipcMain.handle('get-app-version', () => {
  return app.getVersion();
});

ipcMain.handle('get-data-path', () => {
  return getDataPath();
});

ipcMain.on('log', (event, level, message) => {
  log(level, message);
});

// ============================================
// Database IPC Handlers
// ============================================

handleRead('db-is-available', () => {
  return dbInitialized && dbModule?.isDatabaseAvailable();
});

handleRead('db-get-path', () => {
  if (!dbInitialized || !dbModule) return 'Not initialized';
  return dbModule.getDatabasePath();
});

handleRead('db-generate-patient-code', () => {
  if (!dbModule) return null;
  return dbModule.generatePatientCode();
});

handleRead('db-find-duplicate-patients', (event, firstName, lastName, phone) => {
  if (!dbModule) return [];
  return dbModule.findDuplicatePatients(firstName, lastName, phone);
});

handleRead('db-get-setting', (event, key) => {
  if (!dbModule) return null;
  return dbModule.getSetting(key);
});

handleRead('db-set-setting', (event, key, value) => {
  if (!dbModule) return;
  dbModule.setSetting(key, value);
});

handleRead('db-get-patients', () => {
  if (!dbModule) return [];
  return dbModule.getPatients();
});

handleRead('db-get-patient-by-id', (event, id) => {
  if (!dbModule) return null;
  return dbModule.getPatientById(id);
});

handleWrite('db-add-patient', (event, patient) => {
  if (!dbModule) return null;
  if (!patient || typeof patient !== 'object') throw new Error('Invalid patient data');
  if (!patient.first_name || !patient.last_name)
    throw new Error('Patient first and last name are required');
  return dbModule.addPatient(patient);
});

handleWrite('db-update-patient', (event, id, updates) => {
  if (!dbModule) return;
  if (!validateId(id)) throw new Error('Invalid patient ID');
  if (!updates || typeof updates !== 'object') throw new Error('Invalid update data');
  return dbModule.updatePatient(id, updates);
});

handleWrite('db-archive-patient', (event, id) => {
  if (!validateId(id)) throw new Error('Invalid patient ID');
  if (!dbModule) return;
  return dbModule.archivePatient(id);
});

handleWrite('db-restore-patient', (event, id) => {
  if (!validateId(id)) throw new Error('Invalid patient ID');
  if (!dbModule) return;
  return dbModule.restorePatient(id);
});

handleRead('db-get-archived-patients', () => {
  if (!dbModule) return [];
  return dbModule.getArchivedPatients();
});

handleWrite('db-delete-patient', (event, id) => {
  if (!validateId(id)) throw new Error('Invalid patient ID');
  if (!dbModule) return;
  return dbModule.deletePatient(id);
});

handleRead('db-get-dental-chart', (event, patientId) => {
  if (!dbModule) return null;
  return dbModule.getDentalChart(patientId);
});

handleRead('db-get-all-dental-charts', () => {
  if (!dbModule) return [];
  return dbModule.getAllDentalCharts();
});

handleWrite('db-upsert-dental-chart', (event, patientId, chartData) => {
  if (!dbModule) return;
  return dbModule.upsertDentalChart(patientId, chartData);
});

handleRead('db-get-treatment-plans', (event, patientId) => {
  if (!dbModule) return [];
  return dbModule.getTreatmentPlans(patientId);
});

handleRead('db-get-all-treatment-plans', () => {
  if (!dbModule) return [];
  return dbModule.getAllTreatmentPlans();
});

handleWrite('db-add-treatment-plan', (event, patientId, plan) => {
  if (!dbModule) return;
  return dbModule.addTreatmentPlan(patientId, plan);
});

handleWrite('db-update-treatment-plan', (event, id, plan) => {
  if (!dbModule) return;
  return dbModule.updateTreatmentPlan(id, plan);
});

handleWrite('db-delete-treatment-plan', (event, id) => {
  if (!dbModule) return;
  return dbModule.deleteTreatmentPlan(id);
});

handleRead('db-get-prescriptions', (event, patientId) => {
  if (!dbModule) return [];
  return dbModule.getPrescriptions(patientId);
});

handleRead('db-get-all-prescriptions', () => {
  if (!dbModule) return [];
  return dbModule.getAllPrescriptions();
});

handleWrite('db-add-prescription', (event, patientId, prescription) => {
  if (!dbModule) return;
  return dbModule.addPrescription(patientId, prescription);
});

handleWrite('db-update-prescription', (event, id, prescription) => {
  if (!dbModule) return;
  return dbModule.updatePrescription(id, prescription);
});

handleWrite('db-delete-prescription', (event, id) => {
  if (!dbModule) return;
  return dbModule.deletePrescription(id);
});

handleRead('db-get-billing-items', (event, patientId) => {
  if (!dbModule) return [];
  return dbModule.getBillingItems(patientId);
});

handleRead('db-get-payments', (event, billingId) => {
  if (!dbModule) return [];
  return dbModule.getPayments(billingId);
});

handleRead('db-get-payments-by-patient', (event, patientId) => {
  if (!dbModule) return [];
  return dbModule.getPaymentsByPatient(patientId);
});

handleRead('db-get-revenue-by-date', (event, range) => {
  if (!dbModule) return [];
  return dbModule.getRevenueByDate(range);
});

handleRead('db-get-payment-breakdown', (event, range) => {
  if (!dbModule) return { byMethod: [], byPayer: { patient: 0, insurer: 0 }, total: 0 };
  return dbModule.getPaymentBreakdown(range);
});

handleRead('db-get-revenue-total', (event, range) => {
  if (!dbModule) return 0;
  return dbModule.getRevenueTotal(range);
});

handleWrite('db-record-payment', (event, billingId, payment) => {
  if (!dbModule) return null;
  // Stamp who took the payment from the session, not from the renderer.
  return dbModule.recordPayment(billingId, { ...payment, created_by: currentSessionUserId });
});

handleWrite('db-delete-payment', (event, id) => {
  if (!dbModule) return null;
  return dbModule.deletePayment(id);
});

handleWrite('db-issue-document-number', (event, doc) => {
  if (!dbModule) return null;
  // Who issued it comes from the session, like recordPayment above: the
  // renderer should not be able to sign a document as somebody else.
  return dbModule.issueDocumentNumber({ ...doc, issuedBy: currentSessionUserId });
});

handleRead('db-get-issued-documents', (event, patientId) => {
  if (!dbModule) return [];
  return dbModule.getIssuedDocuments(patientId);
});

handleRead('db-get-production-by-procedure', (event, range) => {
  if (!dbModule) return [];
  return dbModule.getProductionByProcedure(range);
});

handleRead('db-get-unbilled-treatments', (event, range) => {
  if (!dbModule) return [];
  return dbModule.getUnbilledTreatments(range);
});

handleRead('db-get-billing-for-treatment', (event, treatmentPlanId) => {
  if (!dbModule) return [];
  return dbModule.getBillingForTreatment(treatmentPlanId);
});

handleRead('db-get-lapsed-patients', (event, months) => {
  if (!dbModule) return [];
  return dbModule.getLapsedPatients(months);
});

handleRead('db-get-payments-in-range', (event, range) => {
  if (!dbModule) return [];
  return dbModule.getPaymentsInRange(range);
});

handleRead('db-get-recent-activity', (event, limit) => {
  if (!dbModule) return { appointments: [], payments: [], patients: [] };
  return dbModule.getRecentActivity(limit);
});

handleRead('db-get-monthly-financials', (event, range) => {
  if (!dbModule) return [];
  return dbModule.getMonthlyFinancials(range);
});

handleRead('db-get-lab-expense-overlap', (event, range) => {
  if (!dbModule) return { count: 0, total: 0 };
  return dbModule.getLabExpenseOverlap(range);
});

handleWrite('db-add-billing-item', (event, patientId, item) => {
  if (!dbModule) return;
  return dbModule.addBillingItem(patientId, item);
});

handleWrite('db-update-billing-item', (event, id, updates) => {
  if (!dbModule) return;
  return dbModule.updateBillingItem(id, updates);
});

handleWrite('db-update-billing-status', (event, id, status, paidAmount) => {
  if (!dbModule) return;
  return dbModule.updateBillingStatus(id, status, paidAmount);
});

handleWrite('db-delete-billing-item', (event, id) => {
  if (!dbModule) return;
  return dbModule.deleteBillingItem(id);
});

handleRead('db-get-billing-balance', (event, id) => {
  if (!dbModule) return 0;
  return dbModule.getBillingBalance(id);
});

handleRead('db-get-patient-images', (event, patientId) => {
  if (!dbModule) return [];
  return dbModule.getPatientImages(patientId);
});

handleRead('db-get-all-patient-images', () => {
  if (!dbModule) return [];
  return dbModule.getAllPatientImages();
});

handleWrite('db-save-patient-image-file', (event, patientId, image) => {
  if (!dbModule) return null;
  return dbModule.savePatientImageFile(patientId, image);
});

handleRead('db-get-patient-image-data', (event, imageId) => {
  if (!dbModule) return null;
  return dbModule.getPatientImageData(imageId);
});

handleWrite('db-add-patient-image', (event, patientId, image) => {
  if (!dbModule) return;
  return dbModule.addPatientImage(patientId, image);
});

handleWrite('db-update-patient-image', (event, id, updates) => {
  if (!dbModule) return;
  return dbModule.updatePatientImage(id, updates);
});

handleWrite('db-delete-patient-image', (event, id) => {
  if (!dbModule) return;
  return dbModule.deletePatientImage(id);
});

handleRead('db-get-appointments', (event, date) => {
  if (!dbModule) return [];
  return dbModule.getAppointments(date);
});

handleWrite('db-set-appointment-arrival', (event, id, stage) => {
  if (!dbModule) return null;
  if (!validateId(id)) throw new Error('Invalid appointment ID');
  if (stage !== null && stage !== 'waiting' && stage !== 'seated') {
    throw new Error('Invalid arrival stage');
  }
  return dbModule.setAppointmentArrival(id, stage);
});

handleRead('db-get-completed-appointments-today', () => {
  if (!dbModule) return 0;
  return dbModule.getCompletedAppointmentsToday();
});

handleRead('db-get-weekly-revenue', (event, range) => {
  if (!dbModule) return 0;
  return dbModule.getWeeklyRevenue(range || {});
});

handleRead('db-get-insurance-claims', (event, status) => {
  if (!dbModule) return [];
  return dbModule.getInsuranceClaims(status);
});

handleRead('db-get-insurance-claim-summary', () => {
  if (!dbModule) return { count: 0, outstanding: 0 };
  return dbModule.getInsuranceClaimSummary();
});

handleWrite('db-update-claim-status', (event, billingId, status, extra) => {
  if (!dbModule) return null;
  if (!validateId(billingId)) throw new Error('Invalid billing ID');
  const allowed = ['none', 'draft', 'submitted', 'approved', 'paid', 'rejected'];
  if (!allowed.includes(status)) throw new Error('Invalid claim status');
  return dbModule.updateClaimStatus(billingId, status, extra || {});
});

handleRead('db-get-consent-forms', (event, patientId) => {
  if (!dbModule) return [];
  if (!validateId(patientId)) throw new Error('Invalid patient ID');
  return dbModule.getConsentForms(patientId);
});

// Consent pages, quotes, gum charts and dentist pay. The rules live in
// patient-extras.js and dentist-pay.js; who did it comes from the session.
handleRead('db-get-quotes', (event, patientId) => {
  if (!dbModule) return null;
  return dbModule.getQuotes(patientId);
});

handleWrite('db-save-quote', (event, quote) => {
  if (!dbModule) return null;
  return dbModule.saveQuote({ ...quote, created_by: currentSessionUserId });
});

handleWrite('db-accept-quote', (event, id) => {
  if (!dbModule) return null;
  return dbModule.acceptQuote(id);
});

handleWrite('db-set-quote-status', (event, id, status) => {
  if (!dbModule) return null;
  return dbModule.setQuoteStatus(id, status);
});

handleWrite('db-delete-quote', (event, id) => {
  if (!dbModule) return null;
  return dbModule.deleteQuote(id);
});

handleRead('db-get-gum-exams', (event, patientId) => {
  if (!dbModule) return null;
  return dbModule.getGumExams(patientId);
});

handleWrite('db-save-gum-exam', (event, exam) => {
  if (!dbModule) return null;
  return dbModule.saveGumExam({ ...exam, created_by: currentSessionUserId });
});

handleWrite('db-delete-gum-exam', (event, id) => {
  if (!dbModule) return null;
  return dbModule.deleteGumExam(id);
});

handleWrite('db-attach-signed-consent', (event, id, page) => {
  if (!dbModule) return null;
  return dbModule.attachSignedConsent(id, page);
});

handleWrite('db-set-dentist-pay', (event, terms) => {
  if (!dbModule) return null;
  return dbModule.setDentistPay(terms);
});

handleRead('db-get-dentist-pay-terms', (event) => {
  if (!dbModule) return null;
  return dbModule.getDentistPayTerms();
});

handleRead('db-get-dentist-pay-report', (event, month) => {
  if (!dbModule) return null;
  return dbModule.getDentistPayReport(month);
});

handleWrite('db-add-dentist-payout', (event, payout) => {
  if (!dbModule) return null;
  return dbModule.addDentistPayout({ ...payout, created_by: currentSessionUserId });
});

handleWrite('db-set-lab-request-dentist', (event, id, providerId) => {
  if (!dbModule) return null;
  return dbModule.setLabRequestDentist(id, providerId);
});

handleWrite('db-delete-dentist-payout', (event, id) => {
  if (!dbModule) return null;
  return dbModule.deleteDentistPayout(id);
});

handleWrite('db-add-consent-form', (event, form) => {
  if (!dbModule) return null;
  if (!form || typeof form !== 'object') throw new Error('Invalid consent form');
  if (!validateId(form.patient_id)) throw new Error('Invalid patient ID');
  return dbModule.addConsentForm({ ...form, created_by: currentSessionUserId });
});

handleWrite('db-update-consent-form', (event, id, updates) => {
  if (!dbModule) return { updated: false };
  if (!validateId(id)) throw new Error('Invalid consent form ID');
  if (!updates || typeof updates !== 'object') throw new Error('Invalid update data');
  return dbModule.updateConsentForm(id, updates);
});

handleWrite('db-delete-consent-form', (event, id) => {
  if (!dbModule) return { deleted: false };
  if (!validateId(id)) throw new Error('Invalid consent form ID');
  return dbModule.deleteConsentForm(id);
});

handleRead('db-get-waitlist', (event, status) => {
  if (!dbModule) return [];
  return dbModule.getWaitlist(status);
});

handleRead('db-get-waitlist-count', () => {
  if (!dbModule) return 0;
  return dbModule.getWaitlistCount();
});

handleWrite('db-add-to-waitlist', (event, entry) => {
  if (!dbModule) return null;
  if (!entry || typeof entry !== 'object') throw new Error('Invalid waitlist entry');
  if (!validateId(entry.patient_id)) throw new Error('Invalid patient ID');
  return dbModule.addToWaitlist(entry);
});

handleWrite('db-update-waitlist-entry', (event, id, updates) => {
  if (!dbModule) return { updated: false };
  if (!validateId(id)) throw new Error('Invalid waitlist entry ID');
  if (!updates || typeof updates !== 'object') throw new Error('Invalid update data');
  return dbModule.updateWaitlistEntry(id, updates);
});

handleWrite('db-resolve-waitlist-entry', (event, id, status) => {
  if (!dbModule) return { resolved: false };
  if (!validateId(id)) throw new Error('Invalid waitlist entry ID');
  return dbModule.resolveWaitlistEntry(id, status);
});

handleWrite('db-delete-waitlist-entry', (event, id) => {
  if (!dbModule) return { deleted: false };
  if (!validateId(id)) throw new Error('Invalid waitlist entry ID');
  return dbModule.deleteWaitlistEntry(id);
});

handleRead('db-get-patients-due-for-recall', (event, asOf) => {
  if (!dbModule) return [];
  return dbModule.getPatientsDueForRecall(asOf);
});

handleWrite('db-create-recall-reminders', (event, asOf) => {
  if (!dbModule) return { created: 0, skipped: 0, due: 0 };
  return dbModule.createRecallReminders(asOf, currentSessionUserId);
});

handleRead('db-get-waiting-room', (event, date) => {
  if (!dbModule) return [];
  return dbModule.getWaitingRoom(date);
});

handleRead('db-get-appointments-by-patient', (event, patientId) => {
  if (!dbModule) return [];
  return dbModule.getAppointmentsByPatient(patientId);
});

handleWrite('db-finish-visit', (event, id, visit) => {
  if (!dbModule) return null;
  return dbModule.finishVisit(id, visit);
});

handleWrite('db-finish-visit-with-billing', (event, id, visit) => {
  if (!dbModule) return null;
  // Who took the money comes from the session, as in db-record-payment.
  return dbModule.finishVisitWithBilling(id, visit, { created_by: currentSessionUserId });
});

handleWrite('db-add-appointment-series', (event, appointments) => {
  if (!dbModule) return null;
  return dbModule.addAppointmentSeries(appointments);
});

handleWrite('db-add-appointment', (event, appointment) => {
  if (!dbModule) return null;
  return dbModule.addAppointment(appointment);
});

handleWrite('db-update-appointment', (event, id, updates) => {
  if (!dbModule) return;
  return dbModule.updateAppointment(id, updates);
});

handleWrite('db-delete-appointment', (event, id) => {
  if (!dbModule) return;
  return dbModule.deleteAppointment(id);
});

handleWrite('db-toggle-appointment-confirmed', (event, id, confirmed) => {
  if (!dbModule) return;
  return dbModule.toggleAppointmentConfirmed(id, confirmed);
});

handleRead('db-get-appointments-by-series', (event, seriesId) => {
  if (!dbModule) return [];
  return dbModule.getAppointmentsBySeries(seriesId);
});

handleWrite('db-update-appointment-series', (event, seriesId, updates, fromDate) => {
  if (!dbModule) return;
  return dbModule.updateAppointmentSeries(seriesId, updates, fromDate);
});

handleWrite('db-delete-appointment-series', (event, seriesId, fromDate) => {
  if (!dbModule) return;
  return dbModule.deleteAppointmentSeries(seriesId, fromDate);
});

// --- Full backup ---
//
// Writes a timestamped folder holding a consistent copy of the database plus
// the patient photos. The JSON export covers only some of the tables, so it
// cannot be the thing people rely on to not lose records.
//
// Write a complete backup into `destination`, as a timestamped folder.
// Shared by the Settings button and the scheduler below, so a manual and an
// automatic backup are the same thing.
let backingUp = false;
async function writeBackup(destination) {
  if (!dbModule) return { success: false, error: 'Database not available' };
  if (backingUp || restoring) {
    return { success: false, busy: true, error: 'A backup or restore is already running.' };
  }
  backingUp = true;
  try {
    const result = await backups.writeBackup({
      db: dbModule,
      userDataPath: app.getPath('userData'),
      destination,
      appVersion: app.getVersion(),
      // Throws if there is a password this computer can no longer read. A backup
      // the clinic believes is locked must never be written unlocked.
      lock: readBackupLock(),
    });
    dbModule.setSetting('last_backup_at', new Date().toISOString());
    log('info', `[Backup] Written to ${result.path} (${result.photoFiles} photos)`);
    return result;
  } catch (err) {
    log('error', `[Backup] ${err.message}`);
    return { success: false, error: err.message };
  } finally {
    backingUp = false;
  }
}

// The key made from the backup password, so automatic backups can use it with
// nobody there to type it. Windows locks the file to this user account. It is
// kept out of the database because the database is what gets backed up.
const backupLockFile = () => path.join(app.getPath('userData'), 'backup-key.bin');

function readBackupLock() {
  if (!fs.existsSync(backupLockFile())) return null;
  try {
    const saved = JSON.parse(safeStorage.decryptString(fs.readFileSync(backupLockFile())));
    return { key: Buffer.from(saved.key, 'hex'), salt: Buffer.from(saved.salt, 'hex') };
  } catch {
    throw new Error('The backup password has to be set again on this computer, in Settings.');
  }
}

function saveBackupLock(lock) {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('Windows could not store the password safely on this computer.');
  }
  const text = JSON.stringify({ key: lock.key.toString('hex'), salt: lock.salt.toString('hex') });
  fs.writeFileSync(backupLockFile(), safeStorage.encryptString(text));
}

// Keep only the newest `keep` backups. Daily backups that include patient
// photos will fill a disk otherwise, and a backup routine that fills the disk
// is worse than none.
function pruneBackups(destination, keep) {
  try {
    const removed = backups.pruneBackups(destination, keep);
    removed.forEach((name) => log('info', `[Backup] Removed old backup ${name}`));
    return removed.length;
  } catch (err) {
    log('warn', `[Backup] Could not prune: ${err.message}`);
    return 0;
  }
}

// ============================================
// Automatic backups
// ============================================
//
// The manual button works, but it needs somebody to remember, and a small
// clinic with no IT will not. This checks on a timer whether a backup is due
// and takes one quietly.
//
// It checks hourly rather than firing at a fixed time of day, because a clinic
// PC is often switched off at whatever hour you would have chosen. Anything
// overdue is taken shortly after the app next starts instead.

const BACKUP_CHECK_INTERVAL_MS = 60 * 60 * 1000; // hourly
// Overridable so the feature can actually be tested end to end rather than
// trusted; nothing sets it in normal use.
const BACKUP_STARTUP_DELAY_MS = Number(process.env.DENTCARE_BACKUP_DELAY_MS) || 2 * 60 * 1000;
let backupInterval = null;

function readBackupSettings() {
  if (!dbModule) return null;
  try {
    const folder = dbModule.getSetting('auto_backup_folder');
    if (!folder) return null;
    return {
      folder,
      enabled: dbModule.getSetting('auto_backup_enabled') === 'true',
      everyDays: Number(dbModule.getSetting('auto_backup_every_days') || 1),
      keep: Number(dbModule.getSetting('auto_backup_keep') || 7),
      lastAt: dbModule.getSetting('auto_backup_last_at'),
    };
  } catch {
    return null;
  }
}

function backupIsDue(settings) {
  if (!settings || !settings.enabled) return false;
  if (!settings.lastAt) return true;
  const elapsedDays = (Date.now() - new Date(settings.lastAt).getTime()) / 86_400_000;
  return !Number.isFinite(elapsedDays) || elapsedDays >= settings.everyDays;
}

async function runScheduledBackupIfDue() {
  const settings = readBackupSettings();
  if (!backupIsDue(settings)) return;

  if (!fs.existsSync(settings.folder)) {
    // A USB stick that is not plugged in, or a folder since deleted. Say so
    // and try again next hour rather than failing silently forever.
    log('warn', `[Backup] Automatic backup skipped: ${settings.folder} is not reachable`);
    dbModule.setSetting(
      'auto_backup_last_error',
      `The backup folder could not be found: ${settings.folder}`
    );
    return;
  }

  const result = await writeBackup(settings.folder);
  if (result.success) {
    dbModule.setSetting('auto_backup_last_at', new Date().toISOString());
    dbModule.setSetting('auto_backup_last_error', '');
    dbModule.setSetting('auto_backup_last_path', result.path);
    pruneBackups(settings.folder, settings.keep);
    const win = BrowserWindow.getAllWindows()[0];
    if (win && !win.isDestroyed()) win.webContents.send('backup-completed', result);
  } else if (!result.busy) {
    dbModule.setSetting('auto_backup_last_error', result.error);
    log('error', `[Backup] Automatic backup failed: ${result.error}`);
  }
}

function startBackupScheduler() {
  if (backupInterval) clearInterval(backupInterval);
  setTimeout(() => {
    runScheduledBackupIfDue().catch((e) => log('error', `[Backup] ${e.message}`));
  }, BACKUP_STARTUP_DELAY_MS);
  backupInterval = setInterval(() => {
    runScheduledBackupIfDue().catch((e) => log('error', `[Backup] ${e.message}`));
  }, BACKUP_CHECK_INTERVAL_MS);
  log('info', 'Automatic backup scheduler started');
}

ipcMain.handle('get-backup-schedule', () => {
  requireSession('get-backup-schedule');
  const settings = readBackupSettings();
  return {
    ...(settings || { folder: '', enabled: false, everyDays: 1, keep: 7, lastAt: null }),
    lastBackupAt: dbModule?.getSetting('last_backup_at') || settings?.lastAt || null,
    lastError: dbModule?.getSetting('auto_backup_last_error') || '',
    locked: fs.existsSync(backupLockFile()),
  };
});

// Registered directly rather than through handleWrite: that wrapper resolves a
// db-* channel to a database method in the shared table, and this is neither.
ipcMain.handle('set-backup-schedule', (event, settings) => {
  requireSession('set-backup-schedule');
  assertBackupPermission();
  if (!dbModule) return { success: false };
  dbModule.setSetting('auto_backup_folder', settings.folder || '');
  dbModule.setSetting('auto_backup_enabled', settings.enabled ? 'true' : 'false');
  dbModule.setSetting('auto_backup_every_days', String(settings.everyDays || 1));
  dbModule.setSetting('auto_backup_keep', String(settings.keep || 7));
  dbModule.setSetting('auto_backup_last_error', '');
  log('info', `[Backup] Schedule updated: ${settings.enabled ? 'on' : 'off'}`);
  // Now, if one is due, rather than some time in the next hour: whoever set it
  // up is still here to see whether it worked.
  setTimeout(() => {
    runScheduledBackupIfDue().catch((e) => log('error', `[Backup] ${e.message}`));
  }, 1000);
  return { success: true };
});

ipcMain.handle('set-backup-password', async (event, password) => {
  requireSession('set-backup-password');
  assertBackupPermission('Setting the backup password');
  if (password === null) {
    fs.rmSync(backupLockFile(), { force: true });
    log('info', '[Backup] Password removed');
    return { success: true };
  }
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) {
    return { success: false, error: `Use at least ${MIN_PASSWORD} characters.` };
  }
  try {
    saveBackupLock(await makeKey(password));
    log('info', '[Backup] Password set');
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

function assertBackupPermission(what = 'Changing the backup schedule') {
  const session = currentSession();
  if (!roleHas(session?.role, 'manage_settings')) {
    throw denied({ error: `${what} requires manage_settings`, status: 403 }, 'backup');
  }
}

ipcMain.handle('backup-database', async (event) => {
  requireSession('backup-database');
  if (!dbModule) return { success: false, error: 'Database not available' };

  const win = BrowserWindow.fromWebContents(event.sender);
  const chosen = await dialog.showOpenDialog(win, {
    title: 'Choose where to save the backup',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (chosen.canceled || !chosen.filePaths.length) return { success: false, canceled: true };
  return writeBackup(chosen.filePaths[0]);
});

// Restoring is two steps so the screen can show what is in the backup before
// anything is replaced. The folder is remembered here, not sent back by the
// renderer, so only a folder someone picked in the dialog can be restored.
let chosenRestore = null;
let restoring = false;

async function openChosenBackup(folder, password) {
  chosenRestore = null;
  let lock = null;
  try {
    lock = readBackupLock();
  } catch {
    /* then the password is asked for */
  }
  try {
    const { lock: used, ...summary } = await backups.inspectBackup({
      db: dbModule,
      userDataPath: app.getPath('userData'),
      folder,
      appVersion: app.getVersion(),
      password,
      lock,
    });
    chosenRestore = { folder, lock: used };
    return { success: true, folder, ...summary };
  } catch (err) {
    if (err.needsPassword) {
      chosenRestore = { folder, waiting: true };
      return { success: false, needsPassword: true, error: password ? err.message : '' };
    }
    log('warn', `[Restore] Refused ${folder}: ${err.message}`);
    return { success: false, error: err.message };
  }
}

ipcMain.handle('choose-backup-to-restore', async (event) => {
  requireSession('choose-backup-to-restore');
  assertBackupPermission('Restoring a backup');
  const win = BrowserWindow.fromWebContents(event.sender);
  const chosen = await dialog.showOpenDialog(win, {
    title: 'Choose the backup folder to restore',
    defaultPath: readBackupSettings()?.folder || undefined,
    properties: ['openDirectory'],
  });
  if (chosen.canceled || !chosen.filePaths.length) return { canceled: true };
  return openChosenBackup(chosen.filePaths[0]);
});

ipcMain.handle('unlock-chosen-backup', async (event, password) => {
  requireSession('unlock-chosen-backup');
  assertBackupPermission('Restoring a backup');
  if (!chosenRestore?.waiting) return { success: false, error: 'Choose a backup first.' };
  return openChosenBackup(chosenRestore.folder, String(password || ''));
});

ipcMain.handle('restore-chosen-backup', async () => {
  requireSession('restore-chosen-backup');
  assertBackupPermission('Restoring a backup');
  if (!chosenRestore || chosenRestore.waiting) {
    return { success: false, error: 'Choose a backup first.' };
  }
  if (restoring || backingUp) {
    return { success: false, error: 'A backup or restore is already running. Try again shortly.' };
  }
  restoring = true;
  const { folder, lock } = chosenRestore;
  chosenRestore = null;
  try {
    const { lock: used, ...result } = await backups.restoreBackup({
      db: dbModule,
      userDataPath: app.getPath('userData'),
      folder,
      appVersion: app.getVersion(),
      lock,
    });
    // A new computer goes on locking its backups with the same password.
    if (used && !fs.existsSync(backupLockFile())) {
      try {
        saveBackupLock(used);
      } catch (e) {
        log('warn', `[Backup] Could not keep the backup password: ${e.message}`);
      }
    }
    log('info', `[Restore] Restored ${folder}. Previous data kept in ${result.safetyCopy}`);

    // The accounts may be different ones now, so nobody stays signed in: not
    // here, and not on the tablets.
    currentSessionUserId = null;
    if (endNetworkSessions) endNetworkSessions();
    smtpConfig = { ...DEFAULT_SMTP_CONFIG };
    loadSmtpConfig();
    loadReminderSettings();
    notifiedAppointments = new Set();
    return result;
  } catch (err) {
    log('error', `[Restore] ${err.message}`);
    return { success: false, error: err.message };
  } finally {
    restoring = false;
  }
});

// Let the user nominate a folder for automatic backups without running one.
ipcMain.handle('choose-backup-folder', async (event) => {
  requireSession('choose-backup-folder');
  const win = BrowserWindow.fromWebContents(event.sender);
  const chosen = await dialog.showOpenDialog(win, {
    title: 'Choose a folder for automatic backups',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (chosen.canceled || !chosen.filePaths.length) return { canceled: true };
  return { canceled: false, path: chosen.filePaths[0] };
});

// --- Is this computer's disk encrypted? ---
//
// The database is only as private as the disk it is on. Windows can lock the
// whole disk, and knows whether it has; this asks, without administrator rights.
ipcMain.handle('get-disk-protection', () => {
  requireSession('get-disk-protection');
  if (process.platform !== 'win32') return 'unknown';
  const drive = path.parse(app.getPath('userData')).root.replace(/[^A-Za-z:]/g, '');
  const ask = `(New-Object -ComObject Shell.Application).NameSpace('${drive}').Self.ExtendedProperty('System.Volume.BitLockerProtection')`;
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', ask],
      { timeout: 15000, windowsHide: true },
      (err, out) => {
        const answer = Number.parseInt(out, 10);
        // 1 on, 2 off, 3 turning on, 5 paused, 6 on and locked.
        if (err || Number.isNaN(answer)) resolve('unknown');
        else
          resolve(
            [1, 3, 6].includes(answer) ? 'on' : [2, 4, 5, 7].includes(answer) ? 'off' : 'unknown'
          );
      }
    );
  });
});

ipcMain.handle('open-disk-protection', () => {
  requireSession('open-disk-protection');
  return shell.openExternal('ms-settings:deviceencryption');
});

// --- Printing ---
//
// setWindowOpenHandler denies every popup, so the renderer's
// `window.open('', '_blank').document.write(...)` returned null and threw.
// The print dialog names the saved PDF after the file it is printing, so the
// temp file's name is what the clinic ends up with on disk. It used to be
// `print-1757483920123.html`, which is where the long strings of digits in
// saved filenames came from. The renderer now sends the document's own name;
// each job gets its own folder so two prints of the same document cannot
// collide without spoiling the visible name.
const printJobFile = (baseDir, suggestedName) => {
  const safe = String(suggestedName || '')
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    // Callers hand over the name the finished document should have, .pdf and
    // all; this is the HTML on the way there.
    .replace(/\.pdf$/i, '')
    .trim()
    .slice(0, 120);
  const dir = path.join(baseDir, String(Date.now()));
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${safe || 'document'}.html`);
};

// Invoice, dental chart and report printing were all dead in the packaged
// app. The renderer hands us the HTML instead and main prints it from a
// hidden window, which keeps the deny-all policy intact.
ipcMain.handle('print-html', async (event, html, options = {}) => {
  requireSession('print-html');
  if (typeof html !== 'string' || html.length === 0) {
    throw new Error('Nothing to print');
  }

  // Written to a file rather than a data: URL — invoices with embedded logos
  // comfortably exceed what a data URL will carry.
  const printDir = path.join(app.getPath('temp'), 'dentcare-print');
  if (!fs.existsSync(printDir)) fs.mkdirSync(printDir, { recursive: true });
  const file = printJobFile(printDir, options.filename);
  fs.writeFileSync(file, html, 'utf8');

  const printWindow = new BrowserWindow({
    show: false,
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
  });

  try {
    await printWindow.loadFile(file);
    // Give webfonts and images a moment to settle before the snapshot.
    await new Promise((resolve) => setTimeout(resolve, 300));

    const result = await new Promise((resolve) => {
      printWindow.webContents.print(
        {
          silent: false,
          printBackground: true,
          landscape: Boolean(options.landscape),
        },
        (success, failureReason) => resolve({ success, failureReason })
      );
    });
    if (!result.success && result.failureReason && result.failureReason !== 'Print job canceled') {
      log('warn', `[Print] ${result.failureReason}`);
    }
    return result;
  } catch (err) {
    log('error', `[Print] ${err.message}`);
    return { success: false, failureReason: err.message };
  } finally {
    if (!printWindow.isDestroyed()) printWindow.destroy();
    try {
      fs.rmSync(path.dirname(file), { recursive: true, force: true });
    } catch {
      /* temp file */
    }
  }
});

// Render HTML to a real PDF.
//
// The renderer used to build every PDF with html2canvas: photograph the page
// into one tall image, then slice it into A4-sized pieces. That approach cost
// us two things the clinic actually noticed. Arabic came out shattered -
// html2canvas redraws letter-spaced text one character at a time, and Arabic
// is a joined script, so the letters fell apart and landed on top of each
// other. And the slicing knew nothing about the content, so a sheet that ran a
// millimetre past the page produced a second, blank-looking page.
//
// Chromium already has a correct implementation of both: it is the engine that
// laid the page out. printToPDF gives real text (selectable, searchable,
// correctly shaped in any script) and real pagination that honours the
// page-break rules in the document.
ipcMain.handle('pdf-html', async (event, html, options = {}) => {
  requireSession('pdf-html');
  if (typeof html !== 'string' || html.length === 0) {
    throw new Error('Nothing to render');
  }

  const pdfDir = path.join(app.getPath('temp'), 'dentcare-print');
  if (!fs.existsSync(pdfDir)) fs.mkdirSync(pdfDir, { recursive: true });
  const file = printJobFile(pdfDir, options.filename);
  fs.writeFileSync(file, html, 'utf8');

  const pdfWindow = new BrowserWindow({
    show: false,
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
  });

  try {
    await pdfWindow.loadFile(file);
    // Webfonts and embedded images need a moment, exactly as the print path.
    await new Promise((resolve) => setTimeout(resolve, 300));

    const data = await pdfWindow.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      landscape: Boolean(options.landscape),
      // The documents set their own margins in `@page`, so adding another
      // margin here would inset them twice and push content onto a new page.
      margins: { marginType: 'none' },
    });

    return { success: true, data: data.toString('base64') };
  } catch (err) {
    log('error', `[PDF] ${err.message}`);
    return { success: false, failureReason: err.message };
  } finally {
    if (!pdfWindow.isDestroyed()) pdfWindow.destroy();
    try {
      fs.rmSync(path.dirname(file), { recursive: true, force: true });
    } catch {
      /* temp file */
    }
  }
});

// The renderer cannot navigate anywhere but file:, and every popup is denied,
// so an external link needs main to open it. Restricted to http/https so a
// crafted link cannot launch something local.
ipcMain.handle('open-external', async (event, url) => {
  requireSession('open-external');
  let parsed;
  try {
    parsed = new URL(String(url));
  } catch {
    throw new Error('Invalid URL');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http and https links can be opened');
  }
  await shell.openExternal(parsed.toString());
  return { success: true };
});

/**
 * Save a generated file where the user asks.
 *
 * The app built its PDFs and then handed them to the browser the way a web page
 * would: a blob URL and a hidden link click. Electron installs no download
 * handler, so there was nothing to catch it, and the object URL was revoked on
 * the very next line — before the download could even start. The file was made
 * correctly and then dropped on the floor.
 *
 * The desktop app has a filesystem and a save dialog, so it should use them.
 * The browser on a phone still takes the anchor route, where it genuinely works.
 */
ipcMain.handle('save-file', async (event, { filename, data, filters }) => {
  requireSession('save-file');
  const win = BrowserWindow.fromWebContents(event.sender);
  const result = await dialog.showSaveDialog(win, {
    title: 'Save file',
    defaultPath: path.join(app.getPath('documents'), filename || 'document.pdf'),
    filters: filters || [{ name: 'PDF', extensions: ['pdf'] }],
  });
  if (result.canceled || !result.filePath) return { saved: false, canceled: true };

  // Sent as base64 because an ArrayBuffer does not survive the IPC boundary
  // intact in every Electron version.
  fs.writeFileSync(result.filePath, Buffer.from(data, 'base64'));
  log('info', `[Files] Saved ${path.basename(result.filePath)}`);
  return { saved: true, path: result.filePath };
});

handleRead(
  'db-check-appointment-conflict',
  (event, date, time, duration, excludeId, providerId) => {
    if (!dbModule) return null;
    return dbModule.checkAppointmentConflict(date, time, duration, excludeId, providerId);
  }
);

handleRead('db-get-patient-notes', (event, patientId) => {
  if (!dbModule) return [];
  return dbModule.getPatientNotes(patientId);
});

handleWrite('db-add-patient-note', (event, patientId, note) => {
  if (!dbModule) return null;
  return dbModule.addPatientNote(patientId, note);
});

handleWrite('db-update-patient-note', (event, noteId, updates) => {
  if (!dbModule) return;
  return dbModule.updatePatientNote(noteId, updates);
});

handleWrite('db-delete-patient-note', (event, noteId) => {
  if (!dbModule) return;
  return dbModule.deletePatientNote(noteId);
});

// Patient Instructions
handleRead('db-get-patient-instructions', (event, patientId) => {
  if (!dbModule) return [];
  return dbModule.getPatientInstructions(patientId);
});

handleWrite('db-add-patient-instruction', (event, patientId, record) => {
  if (!dbModule) return null;
  return dbModule.addPatientInstruction(patientId, record);
});

handleWrite('db-delete-patient-instruction', (event, id) => {
  if (!dbModule) return;
  return dbModule.deletePatientInstruction(id);
});

// Patient Reminders
handleRead('db-get-patient-reminders', (event, patientId) => {
  if (!dbModule) return [];
  return dbModule.getPatientReminders(patientId);
});

handleRead('db-get-all-pending-reminders', () => {
  if (!dbModule) return [];
  return dbModule.getAllPendingReminders();
});

handleRead('db-get-pending-reminder-count', () => {
  if (!dbModule) return 0;
  return dbModule.getPendingReminderCount();
});

handleWrite('db-add-patient-reminder', (event, patientId, reminder) => {
  if (!dbModule) return null;
  return dbModule.addPatientReminder(patientId, reminder);
});

handleWrite('db-update-reminder-status', (event, id, status) => {
  if (!dbModule) return;
  return dbModule.updateReminderStatus(id, status);
});

handleWrite('db-update-reminder', (event, id, updates) => {
  if (!dbModule) return;
  return dbModule.updateReminder(id, updates);
});

handleWrite('db-delete-reminder', (event, id) => {
  if (!dbModule) return;
  return dbModule.deleteReminder(id);
});

// Analytics
handleRead('db-get-patient-count', () => {
  if (!dbModule) return 0;
  return dbModule.getPatientCount();
});

handleRead('db-get-today-appointment-count', () => {
  if (!dbModule) return 0;
  return dbModule.getTodayAppointmentCount();
});

handleRead('db-get-pending-billing-total', () => {
  if (!dbModule) return 0;
  return dbModule.getPendingBillingTotal();
});

handleRead('db-get-upcoming-appointments', (event, limit) => {
  if (!dbModule) return [];
  return dbModule.getUpcomingAppointments(limit);
});

handleRead('db-get-recent-patients', (event, limit) => {
  if (!dbModule) return [];
  return dbModule.getRecentPatients(limit);
});

handleRead('db-get-all-billing-items', () => {
  if (!dbModule) return [];
  return dbModule.getAllBillingItems();
});

handleRead('db-get-billing-stats', () => {
  if (!dbModule) return { totalOutstanding: 0, paidThisMonth: 0 };
  return dbModule.getBillingStats();
});

handleRead('db-get-appointment-stats', () => {
  if (!dbModule) return { total: 0, completed: 0, cancelled: 0 };
  return dbModule.getAppointmentStats();
});

handleRead('db-get-treatment-stats', () => {
  if (!dbModule) return [];
  return dbModule.getTreatmentStats();
});

// Procedure Templates
handleRead('db-get-procedure-templates', () => {
  if (!dbModule) return [];
  return dbModule.getProcedureTemplates();
});

handleRead('db-get-procedure-template-by-code', (event, code) => {
  if (!dbModule) return null;
  return dbModule.getProcedureTemplateByCode(code);
});

handleWrite('db-add-procedure-template', (event, template) => {
  if (!dbModule) return null;
  return dbModule.addProcedureTemplate(template);
});

handleWrite('db-update-procedure-template', (event, id, template) => {
  if (!dbModule) return;
  return dbModule.updateProcedureTemplate(id, template);
});

handleWrite('db-delete-procedure-template', (event, id) => {
  if (!dbModule) return;
  return dbModule.deleteProcedureTemplate(id);
});

handleRead('db-get-procedure-template-count', () => {
  if (!dbModule) return 0;
  return dbModule.getProcedureTemplateCount();
});

// Inventory
handleRead('db-get-inventory-items', () => {
  if (!dbModule) return [];
  return dbModule.getInventoryItems();
});

handleRead('db-get-inventory-item-by-id', (event, id) => {
  if (!dbModule) return null;
  return dbModule.getInventoryItemById(id);
});

handleWrite('db-add-inventory-item', (event, item) => {
  if (!dbModule) return null;
  return dbModule.addInventoryItem(item);
});

handleWrite('db-update-inventory-item', (event, id, item) => {
  if (!dbModule) return;
  return dbModule.updateInventoryItem(id, item);
});

handleWrite('db-delete-inventory-item', (event, id) => {
  if (!dbModule) return;
  return dbModule.deleteInventoryItem(id);
});

handleWrite('db-adjust-inventory-stock', (event, id, adjustment) => {
  if (!dbModule) return;
  return dbModule.adjustInventoryStock(id, adjustment);
});

handleRead('db-get-low-stock-items', () => {
  if (!dbModule) return [];
  return dbModule.getLowStockItems();
});

// Expense Categories
handleRead('db-get-expense-categories', () => {
  if (!dbModule) return [];
  return dbModule.getExpenseCategories();
});

handleWrite('db-add-expense-category', (event, category) => {
  if (!dbModule) return null;
  return dbModule.addExpenseCategory(category);
});

handleWrite('db-update-expense-category', (event, id, category) => {
  if (!dbModule) return;
  return dbModule.updateExpenseCategory(id, category);
});

handleWrite('db-delete-expense-category', (event, id) => {
  if (!dbModule) return;
  return dbModule.deleteExpenseCategory(id);
});

// Expenses
handleRead('db-get-expenses', (event, dateRange) => {
  if (!dbModule) return [];
  return dbModule.getExpenses(dateRange);
});

handleRead('db-get-expense-by-id', (event, id) => {
  if (!dbModule) return null;
  return dbModule.getExpenseById(id);
});

handleWrite('db-add-expense', (event, expense) => {
  if (!dbModule) return null;
  return dbModule.addExpense(expense);
});

handleWrite('db-update-expense', (event, id, expense) => {
  if (!dbModule) return;
  return dbModule.updateExpense(id, expense);
});

handleWrite('db-delete-expense', (event, id) => {
  if (!dbModule) return;
  return dbModule.deleteExpense(id);
});

handleRead('db-get-expenses-by-category', (event, category, dateRange) => {
  if (!dbModule) return [];
  return dbModule.getExpensesByCategory(category, dateRange);
});

handleRead('db-get-expense-summary', (event, dateRange) => {
  if (!dbModule) return [];
  return dbModule.getExpenseSummary(dateRange);
});

handleRead('db-get-total-expenses', (event, dateRange) => {
  if (!dbModule) return 0;
  return dbModule.getTotalExpenses(dateRange);
});

// Labs
handleRead('db-get-labs', () => {
  if (!dbModule) return [];
  return dbModule.getLabs();
});

handleRead('db-get-lab-by-id', (event, id) => {
  if (!dbModule) return null;
  return dbModule.getLabById(id);
});

handleWrite('db-add-lab', (event, lab) => {
  if (!dbModule) return null;
  return dbModule.addLab(lab);
});

handleWrite('db-update-lab', (event, id, lab) => {
  if (!dbModule) return;
  return dbModule.updateLab(id, lab);
});

handleWrite('db-delete-lab', (event, id) => {
  if (!dbModule) return;
  return dbModule.deleteLab(id);
});

// Lab Requests
handleRead('db-get-lab-requests', (event, patientId) => {
  if (!dbModule) return [];
  return dbModule.getLabRequests(patientId);
});

handleRead('db-get-lab-request-by-id', (event, id) => {
  if (!dbModule) return null;
  return dbModule.getLabRequestById(id);
});

handleWrite('db-add-lab-request', (event, request) => {
  if (!dbModule) return null;
  return dbModule.addLabRequest(request);
});

handleWrite('db-update-lab-request', (event, id, request) => {
  if (!dbModule) return;
  return dbModule.updateLabRequest(id, request);
});

handleWrite('db-delete-lab-request', (event, id) => {
  if (!dbModule) return;
  return dbModule.deleteLabRequest(id);
});

handleRead('db-get-lab-requests-by-status', (event, status) => {
  if (!dbModule) return [];
  return dbModule.getLabRequestsByStatus(status);
});

handleRead('db-get-pending-lab-requests', () => {
  if (!dbModule) return [];
  return dbModule.getPendingLabRequests();
});

handleRead('db-get-lab-request-count', () => {
  if (!dbModule) return 0;
  return dbModule.getLabRequestCount();
});

handleRead('db-get-pending-lab-request-count', () => {
  if (!dbModule) return 0;
  return dbModule.getPendingLabRequestCount();
});

// Settings
handleRead('db-get-clinic-info', () => {
  if (!dbModule) return null;
  return dbModule.getClinicInfo();
});

handleWrite('db-set-clinic-info', (event, info) => {
  if (!dbModule) return;
  return dbModule.setClinicInfo(info);
});

// Users
handleRead('db-get-users', () => {
  if (!dbModule) return [];
  return dbModule.getUsers();
});

handleRead('db-get-user-by-id', (event, id) => {
  if (!dbModule) return null;
  return dbModule.getUserById(id);
});

handleRead('db-get-user-by-username', (event, username) => {
  if (!dbModule) return null;
  return dbModule.getUserByUsername(username);
});

handleRead('db-authenticate-user', async (event, username, password, remember) => {
  if (!dbModule) return null;
  try {
    const user = await dbModule.authenticateUser(username, password);
    // Establishing the session here, rather than trusting a later call from
    // the renderer, is what makes every permission check below meaningful.
    currentSessionUserId = user ? user.id : null;
    if (user && remember) {
      // This machine stays signed in until somebody signs out. Only the user
      // id is stored — never the password.
      dbModule.setSetting('stay_signed_in_user_id', String(user.id));
      log('info', `[Auth] This device will stay signed in as user ${user.id}`);
    } else if (user) {
      dbModule.setSetting('stay_signed_in_user_id', '');
    }
    if (user) log('info', `[Auth] Session established for user ${user.id} (${user.role})`);
    else log('warn', `[Auth] Failed sign-in attempt for "${username}"`);
    return user;
  } catch (e) {
    currentSessionUserId = null;
    log('error', `[Auth] authenticateUser failed: ${e.message}`);
    return null;
  }
});

handleWrite('db-change-password', async (event, userId, currentPassword, newPassword) => {
  if (!dbModule) return { success: false, error: 'Database not available' };
  return await dbModule.changePassword(userId, currentPassword, newPassword);
});

handleWrite('db-add-user', async (event, user) => {
  if (!dbModule) return null;
  if (!user || typeof user !== 'object') throw new Error('Invalid user data');
  if (!user.username || !user.password || !user.role)
    throw new Error('username, password, and role are required');
  const validRoles = ['admin', 'provider', 'receptionist'];
  if (!validRoles.includes(user.role)) throw new Error('Invalid role');
  return await dbModule.addUser(user);
});

handleWrite('db-update-user', async (event, id, user) => {
  if (!validateId(id)) throw new Error('Invalid user ID');
  if (!dbModule) return;
  // The table's selfOnly flag already let this through for the caller's own
  // record. Changing a role is different: without this check any signed-in
  // user could promote their own account to admin.
  if (user?.role) {
    const session = currentSession();
    if (!roleHas(session?.role, 'manage_users')) {
      throw denied(
        { error: 'Changing a role requires manage_users', status: 403 },
        'db-update-user'
      );
    }
    const validRoles = ['admin', 'provider', 'receptionist'];
    if (!validRoles.includes(user.role)) throw new Error('Invalid role');
  }
  return await dbModule.updateUser(id, user);
});

handleWrite('db-delete-user', (event, id) => {
  if (!validateId(id)) throw new Error('Invalid user ID');
  if (!dbModule) return;
  return dbModule.deleteUser(id);
});

handleRead('db-get-remembered-devices', () => {
  if (!dbModule) return [];
  return dbModule.getRememberedDevices();
});

handleWrite('db-forget-device-by-hash', (event, tokenHash) => {
  if (!dbModule) return { forgotten: false };
  return dbModule.forgetDeviceByHash(tokenHash);
});

// Activity Log
handleWrite('db-log-activity', (event, activity) => {
  if (!dbModule) return;
  return dbModule.logActivity(activity);
});

handleRead('db-get-activity-log', (event, limit, userId, action, offset) => {
  if (!dbModule) return [];
  return dbModule.getActivityLog(limit, userId, action, offset);
});

handleRead('db-count-activity-log', (event, userId, action) => {
  if (!dbModule) return 0;
  return dbModule.countActivityLog(userId, action);
});

handleRead('db-get-overdue-billing-patients', (event, daysPastDue) => {
  if (!dbModule) return { patientCount: 0, totalAmount: 0 };
  return dbModule.getOverdueBillingPatients(daysPastDue);
});

// Providers
handleRead('db-get-providers', () => {
  if (!dbModule) return [];
  return dbModule.getProviders();
});

handleRead('db-get-provider-by-id', (event, id) => {
  if (!dbModule) return null;
  return dbModule.getProviderById(id);
});

handleWrite('db-add-provider', (event, provider) => {
  if (!dbModule) return null;
  return dbModule.addProvider(provider);
});

handleWrite('db-update-provider', (event, id, provider) => {
  if (!dbModule) return;
  return dbModule.updateProvider(id, provider);
});

handleWrite('db-delete-provider', (event, id) => {
  if (!dbModule) return;
  return dbModule.deleteProvider(id);
});

// Payment Plans
handleRead('db-get-payment-plans', (event, patientId) => {
  if (!dbModule) return [];
  return dbModule.getPaymentPlans(patientId);
});

handleRead('db-get-payment-plan-by-id', (event, id) => {
  if (!dbModule) return null;
  return dbModule.getPaymentPlanById(id);
});

handleWrite('db-add-payment-plan', (event, plan) => {
  if (!dbModule) return null;
  return dbModule.addPaymentPlan(plan);
});

handleWrite('db-update-payment-plan', (event, id, plan) => {
  if (!dbModule) return;
  return dbModule.updatePaymentPlan(id, plan);
});

handleWrite('db-delete-payment-plan', (event, id) => {
  if (!dbModule) return;
  return dbModule.deletePaymentPlan(id);
});

handleRead('db-get-payment-installments', (event, planId) => {
  if (!dbModule) return [];
  return dbModule.getPaymentInstallments(planId);
});

handleWrite('db-add-payment-installment', (event, installment) => {
  if (!dbModule) return null;
  return dbModule.addPaymentInstallment(installment);
});

handleWrite('db-update-payment-installment', (event, id, installment) => {
  if (!dbModule) return;
  return dbModule.updatePaymentInstallment(id, installment);
});

handleRead('db-get-insurers', (event, includeInactive) => {
  if (!dbModule) return [];
  return dbModule.getInsurers(includeInactive);
});

handleRead('db-get-insurer-by-id', (event, id) => {
  if (!dbModule) return null;
  return dbModule.getInsurerById(id);
});

handleWrite('db-add-insurer', (event, insurer) => {
  if (!dbModule) return null;
  return dbModule.addInsurer(insurer);
});

handleWrite('db-update-insurer', (event, id, insurer) => {
  if (!dbModule) return null;
  return dbModule.updateInsurer(id, insurer);
});

handleWrite('db-delete-insurer', (event, id) => {
  if (!dbModule) return null;
  return dbModule.deleteInsurer(id);
});

handleRead('db-get-insurer-totals', (event, range) => {
  if (!dbModule) return [];
  return dbModule.getInsurerTotals(range);
});

handleWrite('db-refund-payment', (event, paymentId, refund) => {
  if (!dbModule) return null;
  // Who handed the money back comes from the session, like every other write.
  return dbModule.refundPayment(paymentId, { ...refund, created_by: currentSessionUserId });
});

handleRead('db-refundable-amount', (event, paymentId) => {
  if (!dbModule) return 0;
  return dbModule.refundableAmount(paymentId);
});

handleWrite('db-void-billing-item', (event, id, options) => {
  if (!dbModule) return null;
  return dbModule.voidBillingItem(id, { ...options, created_by: currentSessionUserId });
});

handleWrite('db-unvoid-billing-item', (event, id) => {
  if (!dbModule) return null;
  return dbModule.unvoidBillingItem(id);
});

handleRead('db-get-voided-billing-items', (event, patientId) => {
  if (!dbModule) return [];
  return dbModule.getVoidedBillingItems(patientId);
});

handleWrite('db-set-lab-request-status', (event, id, status, when) => {
  if (!dbModule) return null;
  return dbModule.setLabRequestStatus(id, status, when);
});

handleRead('db-get-lab-prices', (event, labId) => {
  if (!dbModule) return [];
  return dbModule.getLabPrices(labId);
});

handleRead('db-get-lab-price', (event, labId, requestType) => {
  if (!dbModule) return null;
  return dbModule.getLabPrice(labId, requestType);
});

handleWrite('db-set-lab-price', (event, labId, requestType, price) => {
  if (!dbModule) return null;
  return dbModule.setLabPrice(labId, requestType, price);
});

handleWrite('db-delete-lab-price', (event, id) => {
  if (!dbModule) return null;
  return dbModule.deleteLabPrice(id);
});

handleRead('db-get-appointments-to-confirm', (event, date) => {
  if (!dbModule) return [];
  return dbModule.getAppointmentsToConfirm(date);
});

handleRead('db-count-appointments-to-confirm', (event, date) => {
  if (!dbModule) return 0;
  return dbModule.countAppointmentsToConfirm(date);
});

handleRead('db-get-contact-log', (event, appointmentId) => {
  if (!dbModule) return [];
  return dbModule.getContactLog(appointmentId);
});

handleRead('db-get-contact-log-by-patient', (event, patientId, limit) => {
  if (!dbModule) return [];
  return dbModule.getContactLogByPatient(patientId, limit);
});

handleWrite('db-add-contact-log', (event, entry) => {
  if (!dbModule) return null;
  // Who made the call comes from the session, not the renderer.
  return dbModule.addContactLog({ ...entry, created_by: currentSessionUserId });
});

handleWrite('db-pay-installment', (event, id, payment) => {
  if (!dbModule) return null;
  // Same rule as db-record-payment: who took it comes from the session.
  return dbModule.payInstallment(id, { ...payment, created_by: currentSessionUserId });
});

handleWrite('db-unpay-installment', (event, id) => {
  if (!dbModule) return null;
  return dbModule.unpayInstallment(id);
});

// Global Search
handleRead('db-get-all-payments', () => {
  if (!dbModule) return [];
  return dbModule.getAllPayments();
});

handleWrite('db-import-backup-data', (event, data) => {
  if (!dbModule) return null;
  return dbModule.importBackupData(data);
});

handleRead('db-global-search', (event, query, limit) => {
  if (!dbModule) return { patients: [], appointments: [], billing: [] };
  return dbModule.globalSearch(query, limit);
});

// Auto-updater (only in packaged app)
let autoUpdater = null;

// Is there somewhere real to check for updates?
//
// package.json shipped `publish: { owner: 'your-username', repo: 'dentcare' }`
// — a placeholder from the electron-builder template that was never replaced.
// Every packaged install therefore called out to a repository that does not
// exist, failed, and logged it where nobody looks: the app looked like it had
// an update channel while being permanently frozen at its installed version.
//
// Rather than pretend, the feed is now opt-in. Set DENTCARE_UPDATE_FEED to a
// generic electron-updater feed URL, or restore a real `publish` block in
// package.json, and this wires itself up again.
function getUpdateFeed() {
  const configured = process.env.DENTCARE_UPDATE_FEED;
  if (configured) return { provider: 'generic', url: configured };

  try {
    const { build } = require('../package.json');
    const publish = build && build.publish;
    if (publish && publish.owner && !/your-username/i.test(publish.owner)) {
      return publish;
    }
  } catch {
    /* package.json is not readable from an asar in every layout */
  }
  return null;
}

function setupAutoUpdater(win) {
  if (!app.isPackaged) {
    log('info', 'Skipping auto-updater in development mode');
    return;
  }

  const feed = getUpdateFeed();
  if (!feed) {
    log(
      'info',
      'No update feed configured — automatic updates are off. ' +
        'Set DENTCARE_UPDATE_FEED or add a publish block to package.json to enable them.'
    );
    return;
  }

  try {
    const { autoUpdater: updater } = require('electron-updater');
    autoUpdater = updater;
    autoUpdater.setFeedURL(feed);
    log('info', `Update feed: ${feed.provider}`);

    autoUpdater.logger = {
      info: (msg) => log('info', `[AutoUpdater] ${msg}`),
      warn: (msg) => log('warn', `[AutoUpdater] ${msg}`),
      error: (msg) => log('error', `[AutoUpdater] ${msg}`),
    };

    autoUpdater.on('update-available', (info) => {
      log('info', `Update available: ${info.version}`);
      win.webContents.send('update-available', info);
    });

    autoUpdater.on('update-downloaded', (info) => {
      log('info', `Update downloaded: ${info.version}`);
      win.webContents.send('update-downloaded', info);
    });

    autoUpdater.on('error', (err) => {
      log('error', `Auto-updater error: ${err.message}`);
    });

    // Check for updates after a short delay
    setTimeout(() => {
      autoUpdater.checkForUpdatesAndNotify();
    }, 3000);
  } catch (err) {
    log('warn', `Auto-updater not available: ${err.message}`);
  }
}

ipcMain.on('install-update', () => {
  if (autoUpdater) {
    autoUpdater.quitAndInstall();
  }
});

ipcMain.on('check-for-updates', () => {
  if (autoUpdater) {
    autoUpdater.checkForUpdatesAndNotify();
  }
});

// ============================================
// Appointment Reminders Service
// ============================================

function checkUpcomingAppointments() {
  if (!reminderSettings.enabled || !dbInitialized || !dbModule) {
    return;
  }

  try {
    const now = new Date();
    // Local, not UTC. toISOString() converts first, so east of Greenwich the
    // small hours of the morning resolve to yesterday's date and the service
    // spends them reading the wrong day's appointments. Every other date in
    // the app is already local; this was the last one that was not.
    const today = localDateStr(now);

    // Get today's appointments
    const appointments = dbModule.getAppointments();
    const todayAppointments = appointments.filter(
      (apt) => apt.appointment_date === today && apt.status === 'scheduled'
    );

    todayAppointments.forEach((apt) => {
      // Create unique ID for this appointment notification
      const notificationId = `${apt.id}-${apt.appointment_date}-${apt.appointment_time}`;

      // Skip if already notified
      if (notifiedAppointments.has(notificationId)) {
        return;
      }

      // Parse appointment time
      const [hours, minutes] = apt.appointment_time.split(':').map(Number);
      const appointmentTime = new Date(now);
      appointmentTime.setHours(hours, minutes, 0, 0);

      // Calculate time until appointment (in minutes)
      const timeDiffMs = appointmentTime - now;
      const timeDiffMinutes = Math.floor(timeDiffMs / 60000);

      // Check if it's time to remind (within the reminder window but not passed)
      if (timeDiffMinutes > 0 && timeDiffMinutes <= reminderSettings.reminderMinutes) {
        // Show desktop notification
        showAppointmentNotification(apt, timeDiffMinutes);
        notifiedAppointments.add(notificationId);

        // Send email reminder if SMTP is configured and patient has email
        if (smtpConfig.enabled && smtpConfig.host && apt.patient_id) {
          try {
            const patient = dbModule.getPatientById(apt.patient_id);
            if (patient && patient.email) {
              const time12h = formatTime12h(apt.appointment_time);
              sendEmail({
                to: patient.email,
                subject: `Appointment Reminder — ${time12h} Today`,
                html: `<p>Dear ${patient.first_name},</p>
<p>This is a reminder of your appointment <strong>today at ${time12h}</strong>.</p>
<p>If you need to reschedule, please contact the clinic.</p>
<p>Thank you,<br/>The Dental Team</p>`,
                text: `Dear ${patient.first_name}, this is a reminder of your appointment today at ${time12h}.`,
              }).catch((err) =>
                log('warn', `Email reminder failed for patient ${apt.patient_id}: ${err.message}`)
              );
            }
          } catch (err) {
            log('warn', `Could not send email reminder: ${err.message}`);
          }
        }
      }
    });

    // Clear old notification IDs at midnight
    if (now.getHours() === 0 && now.getMinutes() === 0) {
      notifiedAppointments.clear();
    }
  } catch (error) {
    log('error', `Reminder service error: ${error.message}`);
  }
}

function showAppointmentNotification(appointment, minutesUntil) {
  if (!Notification.isSupported()) {
    log('warn', 'Notifications not supported on this system');
    return;
  }

  const patientName = appointment.patient_name || 'Patient';
  const time12h = formatTime12h(appointment.appointment_time);
  const type = appointment.type || 'Appointment';

  const notification = new Notification({
    title: 'Upcoming Appointment',
    body: `${patientName} - ${type} in ${minutesUntil} minutes at ${time12h}`,
    icon: path.join(__dirname, 'icon.png'),
    silent: false,
    urgency: 'normal',
  });

  notification.on('click', () => {
    // Focus the main window when notification is clicked
    const win = BrowserWindow.getAllWindows()[0];
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  notification.show();
  log('info', `Reminder notification shown for appointment ID ${appointment.id}`);
}

function formatTime12h(time24) {
  if (!time24) return '';
  const [hours, minutes] = time24.split(':').map(Number);
  const h12 = hours > 12 ? hours - 12 : hours === 0 ? 12 : hours;
  const period = hours >= 12 ? 'PM' : 'AM';
  return `${h12}:${minutes.toString().padStart(2, '0')} ${period}`;
}

function startReminderService() {
  if (reminderInterval) {
    clearInterval(reminderInterval);
  }

  // Check immediately on start
  checkUpcomingAppointments();

  // Then check periodically
  reminderInterval = setInterval(checkUpcomingAppointments, reminderSettings.checkIntervalMs);
  log(
    'info',
    `Reminder service started (checking every ${reminderSettings.checkIntervalMs / 1000}s)`
  );
}

function stopReminderService() {
  if (reminderInterval) {
    clearInterval(reminderInterval);
    reminderInterval = null;
    log('info', 'Reminder service stopped');
  }
}

// IPC handlers for reminder settings
ipcMain.handle('get-reminder-settings', () => {
  return reminderSettings;
});

ipcMain.handle('set-reminder-settings', (event, settings) => {
  saveReminderSettings(settings);
  log('info', `Reminder settings updated: ${JSON.stringify(reminderSettings)}`);

  // Restart service with new settings
  if (reminderSettings.enabled) {
    startReminderService();
  } else {
    stopReminderService();
  }

  return reminderSettings;
});

ipcMain.handle('test-notification', () => {
  if (!Notification.isSupported()) {
    return { success: false, message: 'Notifications not supported' };
  }

  const notification = new Notification({
    title: 'DentCare Test Notification',
    body: 'Notifications are working! You will receive appointment reminders.',
    icon: path.join(__dirname, 'icon.png'),
  });

  notification.show();
  return { success: true, message: 'Test notification sent' };
});

// SMTP / Email IPC handlers
ipcMain.handle('get-smtp-settings', () => {
  // Never send password back to renderer
  const { pass: _p, ...safe } = smtpConfig;
  return safe;
});

ipcMain.handle('set-smtp-settings', (event, config) => {
  saveSmtpConfig(config);
  log('info', `SMTP settings updated (host: ${smtpConfig.host})`);
  return { success: true };
});

ipcMain.handle('send-email', async (event, { to, subject, html, text }) => {
  try {
    await sendEmail({ to, subject, html, text });
    log('info', `Email sent to ${to}`);
    return { success: true };
  } catch (err) {
    log('error', `Email send failed: ${err.message}`);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('test-email', async (event, testAddress) => {
  try {
    await sendEmail({
      to: testAddress,
      subject: 'DentCare — Test Email',
      html: '<p>This is a test email from <strong>DentCare</strong>. Email notifications are working!</p>',
      text: 'This is a test email from DentCare. Email notifications are working!',
    });
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

app.whenReady().then(() => {
  // Initialize database before creating window
  initializeDatabase();

  // Start local network server so browsers on the LAN can access the app
  let broadcast = null;
  if (dbModule) {
    try {
      const { startServer } = require('./server.js');

      // onWrite: called when a browser client writes data — notify Electron renderer
      const onWrite = () => {
        const win = BrowserWindow.getAllWindows()[0];
        if (win && !win.isDestroyed()) {
          win.webContents.send('data-changed');
        }
      };

      const result = startServer(dbModule, NETWORK_PORT, onWrite, log);
      broadcast = result.broadcast;
      endNetworkSessions = result.endSessions;
      networkServerRunning = true;

      // Log the LAN URL for the user
      for (const { address } of lanAddresses()) {
        log('info', `Network server started at http://${address}:${NETWORK_PORT}`);
      }
    } catch (err) {
      networkServerError = err.message;
      log('warn', `Failed to start network server: ${err.message}`);
    }
  }

  // Wrap existing IPC write handlers to broadcast changes to browser SSE clients.
  // Uses the writeHandlers map populated during registration instead of private ipcMain internals.
  if (broadcast) {
    for (const [channel, originalHandler] of writeHandlers) {
      ipcMain.removeHandler(channel);
      ipcMain.handle(channel, async (event, ...args) => {
        const result = await originalHandler(event, ...args);
        broadcast();
        return result;
      });
    }
  }

  createWindow();

  const win = BrowserWindow.getAllWindows()[0];
  if (win) {
    setupAutoUpdater(win);
  }

  // Start automatic backups
  startBackupScheduler();

  // Start appointment reminder service
  if (reminderSettings.enabled) {
    // Delay start to ensure database is ready
    setTimeout(() => {
      startReminderService();
    }, 5000);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  log('info', 'Application closing');
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  log('error', `Uncaught exception: ${error.message}\n${error.stack}`);
});

process.on('unhandledRejection', (reason) => {
  log('error', `Unhandled rejection: ${reason}`);
});
