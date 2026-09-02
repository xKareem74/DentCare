const { app, BrowserWindow, ipcMain, Notification, safeStorage, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const nodemailer = require('nodemailer');

// Auto-reload renderer when webpack rebuilds (dev only)
if (process.env.NODE_ENV === 'development') {
  require('electron-reload')(path.join(__dirname, '..', 'dist'), {
    electron: path.join(__dirname, '..', 'node_modules', '.bin', 'electron'),
    hardResetMethod: 'exit',
  });
}

// Set app user model ID so Windows notifications show "DentCare" instead of "Electron"
app.setAppUserModelId('com.dentcare.app');

// Use software rendering if GPU acceleration is unavailable (prevents GPU process crash errors)
app.disableHardwareAcceleration();

// Reminder service state
let reminderInterval = null;
let reminderSettings = {
  enabled: true,
  reminderMinutes: 15, // Minutes before appointment to remind
  checkIntervalMs: 60000 // Check every minute
};
let notifiedAppointments = new Set(); // Track appointments we've already notified about

// SMTP / email config (loaded from DB after init)
let smtpConfig = {
  enabled: false,
  host: '',
  port: 587,
  secure: false,
  user: '',
  pass: '',
  from: '',
};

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
  const possibleIconPaths = isWindows ? [
    // Windows: prefer .ico for proper taskbar/desktop scaling
    path.join(__dirname, 'icon.ico'),
    path.join(__dirname, '..', 'build', 'icon.ico'),
    path.join(process.resourcesPath || '', 'build', 'icon.ico'),
    path.join(__dirname, 'icon.png'),
    path.join(__dirname, '..', 'build', 'icon.png'),
    path.join(process.resourcesPath || '', 'build', 'icon.png')
  ] : [
    // macOS/Linux: prefer .png
    path.join(__dirname, 'icon.png'),
    path.join(__dirname, '..', 'build', 'icon.png'),
    path.join(process.resourcesPath || '', 'build', 'icon.png'),
    path.join(__dirname, 'icon.ico'),
    path.join(__dirname, '..', 'build', 'icon.ico'),
    path.join(process.resourcesPath || '', 'build', 'icon.ico')
  ];
  const iconPath = possibleIconPaths.find(p => fs.existsSync(p));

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
      sandbox: false // Required for better-sqlite3
    }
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
    const success = dbModule.initDatabase(app.getPath('userData'));
    dbInitialized = success;
    if (success) {
      log('info', 'Database initialized successfully in main process');
      loadSmtpConfig();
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

const ROLE_PERMISSIONS_MAIN = {
  admin: ['all'],
  provider: ['manage_billing', 'view_reports', 'view_inventory'],
  receptionist: ['view_inventory'],
};

function hasMainPermission(action) {
  if (!dbModule || !currentSessionUserId) return false;
  const user = dbModule.getUserById(currentSessionUserId);
  if (!user) return false;
  const perms = ROLE_PERMISSIONS_MAIN[user.role] || [];
  return perms.includes('all') || perms.includes(action);
}

function assertPermission(channel, action) {
  if (!hasMainPermission(action)) {
    log('warn', `[Security] Unauthorized IPC call to ${channel} by session user ${currentSessionUserId}`);
    const err = new Error('Unauthorized');
    err.code = 'UNAUTHORIZED';
    throw err;
  }
}

// IPC Handlers
// Store write handler references so we can wrap them with broadcast() later
// without accessing private ipcMain internals.
const writeHandlers = new Map();
function handleWrite(channel, handler) {
  writeHandlers.set(channel, handler);
  ipcMain.handle(channel, handler);
}

// Validate that a value is a positive integer (safe DB id)
function validateId(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0;
}

// Session management IPC
ipcMain.handle('set-session', (event, userId) => {
  currentSessionUserId = userId ? Number(userId) : null;
});
ipcMain.handle('clear-session', () => {
  currentSessionUserId = null;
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

ipcMain.handle('db-is-available', () => {
  return dbInitialized && dbModule?.isDatabaseAvailable();
});

ipcMain.handle('db-get-path', () => {
  if (!dbInitialized || !dbModule) return 'Not initialized';
  return dbModule.getDatabasePath();
});

ipcMain.handle('db-generate-patient-code', () => {
  if (!dbModule) return null;
  return dbModule.generatePatientCode();
});

ipcMain.handle('db-find-duplicate-patients', (event, firstName, lastName, phone) => {
  if (!dbModule) return [];
  return dbModule.findDuplicatePatients(firstName, lastName, phone);
});

ipcMain.handle('db-get-setting', (event, key) => {
  if (!dbModule) return null;
  return dbModule.getSetting(key);
});

ipcMain.handle('db-set-setting', (event, key, value) => {
  if (!dbModule) return;
  dbModule.setSetting(key, value);
});

ipcMain.handle('db-get-patients', () => {
  if (!dbModule) return [];
  return dbModule.getPatients();
});

ipcMain.handle('db-get-patient-by-id', (event, id) => {
  if (!dbModule) return null;
  return dbModule.getPatientById(id);
});

handleWrite('db-add-patient', (event, patient) => {
  if (!dbModule) return null;
  if (!patient || typeof patient !== 'object') throw new Error('Invalid patient data');
  if (!patient.first_name || !patient.last_name) throw new Error('Patient first and last name are required');
  return dbModule.addPatient(patient);
});

handleWrite('db-update-patient', (event, id, updates) => {
  if (!dbModule) return;
  if (!validateId(id)) throw new Error('Invalid patient ID');
  if (!updates || typeof updates !== 'object') throw new Error('Invalid update data');
  return dbModule.updatePatient(id, updates);
});

handleWrite('db-delete-patient', (event, id) => {
  assertPermission('db-delete-patient', 'delete_patient');
  if (!validateId(id)) throw new Error('Invalid patient ID');
  if (!dbModule) return;
  return dbModule.deletePatient(id);
});

ipcMain.handle('db-get-dental-chart', (event, patientId) => {
  if (!dbModule) return null;
  return dbModule.getDentalChart(patientId);
});

ipcMain.handle('db-get-all-dental-charts', () => {
  if (!dbModule) return [];
  return dbModule.getAllDentalCharts();
});

handleWrite('db-upsert-dental-chart', (event, patientId, chartData) => {
  if (!dbModule) return;
  return dbModule.upsertDentalChart(patientId, chartData);
});

ipcMain.handle('db-get-treatment-plans', (event, patientId) => {
  if (!dbModule) return [];
  return dbModule.getTreatmentPlans(patientId);
});

ipcMain.handle('db-get-all-treatment-plans', () => {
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

ipcMain.handle('db-get-prescriptions', (event, patientId) => {
  if (!dbModule) return [];
  return dbModule.getPrescriptions(patientId);
});

ipcMain.handle('db-get-all-prescriptions', () => {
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

ipcMain.handle('db-get-billing-items', (event, patientId) => {
  if (!dbModule) return [];
  return dbModule.getBillingItems(patientId);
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

ipcMain.handle('db-get-billing-balance', (event, id) => {
  if (!dbModule) return 0;
  return dbModule.getBillingBalance(id);
});

ipcMain.handle('db-get-patient-images', (event, patientId) => {
  if (!dbModule) return [];
  return dbModule.getPatientImages(patientId);
});

ipcMain.handle('db-get-all-patient-images', () => {
  if (!dbModule) return [];
  return dbModule.getAllPatientImages();
});

handleWrite('db-add-patient-image', (event, patientId, image) => {
  if (!dbModule) return;
  return dbModule.addPatientImage(patientId, image);
});

handleWrite('db-delete-patient-image', (event, id) => {
  if (!dbModule) return;
  return dbModule.deletePatientImage(id);
});

ipcMain.handle('db-get-appointments', (event, date) => {
  if (!dbModule) return [];
  return dbModule.getAppointments(date);
});

ipcMain.handle('db-get-appointments-by-patient', (event, patientId) => {
  if (!dbModule) return [];
  return dbModule.getAppointmentsByPatient(patientId);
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

ipcMain.handle('db-get-appointments-by-series', (event, seriesId) => {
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

// --- Avatar Handlers ---
const getAvatarsDir = () => path.join(app.getPath('userData'), 'avatars');

ipcMain.handle('pick-avatar', async (event, patientId) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const result = await dialog.showOpenDialog(win, {
    title: 'Select Patient Photo',
    filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp'] }],
    properties: ['openFile']
  });
  if (result.canceled || !result.filePaths.length) return null;

  const avatarsDir = getAvatarsDir();
  const srcPath = result.filePaths[0];
  const ext = path.extname(srcPath).toLowerCase();
  if (!fs.existsSync(avatarsDir)) fs.mkdirSync(avatarsDir, { recursive: true });

  const destName = `patient_${patientId}${ext}`;
  const destPath = path.join(avatarsDir, destName);
  fs.copyFileSync(srcPath, destPath);

  // Save path in DB
  if (dbModule) dbModule.updatePatient(patientId, { avatar_path: destPath });

  // Return as base64 data URL
  const buf = fs.readFileSync(destPath);
  const mime = ext === '.png' ? 'image/png' : ext === '.gif' ? 'image/gif' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  return `data:${mime};base64,${buf.toString('base64')}`;
});

ipcMain.handle('get-avatar', (event, avatarPath) => {
  if (!avatarPath || !fs.existsSync(avatarPath)) return null;
  try {
    const buf = fs.readFileSync(avatarPath);
    const ext = path.extname(avatarPath).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.gif' ? 'image/gif' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    return `data:${mime};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
});

ipcMain.handle('remove-avatar', (event, patientId, avatarPath) => {
  if (avatarPath && fs.existsSync(avatarPath)) {
    try { fs.unlinkSync(avatarPath); } catch { /* ignore */ }
  }
  if (dbModule) dbModule.updatePatient(patientId, { avatar_path: null });
  return true;
});

ipcMain.handle('db-check-appointment-conflict', (event, date, time, duration, excludeId) => {
  if (!dbModule) return null;
  return dbModule.checkAppointmentConflict(date, time, duration, excludeId);
});

ipcMain.handle('db-get-patient-notes', (event, patientId) => {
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
ipcMain.handle('db-get-patient-instructions', (event, patientId) => {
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
ipcMain.handle('db-get-patient-reminders', (event, patientId) => {
  if (!dbModule) return [];
  return dbModule.getPatientReminders(patientId);
});

ipcMain.handle('db-get-all-pending-reminders', () => {
  if (!dbModule) return [];
  return dbModule.getAllPendingReminders();
});

ipcMain.handle('db-get-pending-reminder-count', () => {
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
ipcMain.handle('db-get-patient-count', () => {
  if (!dbModule) return 0;
  return dbModule.getPatientCount();
});

ipcMain.handle('db-get-today-appointment-count', () => {
  if (!dbModule) return 0;
  return dbModule.getTodayAppointmentCount();
});

ipcMain.handle('db-get-pending-billing-total', () => {
  if (!dbModule) return 0;
  return dbModule.getPendingBillingTotal();
});

ipcMain.handle('db-get-upcoming-appointments', (event, limit) => {
  if (!dbModule) return [];
  return dbModule.getUpcomingAppointments(limit);
});

ipcMain.handle('db-get-recent-patients', (event, limit) => {
  if (!dbModule) return [];
  return dbModule.getRecentPatients(limit);
});

ipcMain.handle('db-get-all-billing-items', () => {
  if (!dbModule) return [];
  return dbModule.getAllBillingItems();
});

ipcMain.handle('db-get-billing-stats', () => {
  if (!dbModule) return { totalOutstanding: 0, paidThisMonth: 0 };
  return dbModule.getBillingStats();
});

ipcMain.handle('db-get-appointment-stats', () => {
  if (!dbModule) return { total: 0, completed: 0, cancelled: 0 };
  return dbModule.getAppointmentStats();
});

ipcMain.handle('db-get-treatment-stats', () => {
  if (!dbModule) return [];
  return dbModule.getTreatmentStats();
});

// Procedure Templates
ipcMain.handle('db-get-procedure-templates', () => {
  if (!dbModule) return [];
  return dbModule.getProcedureTemplates();
});

ipcMain.handle('db-get-procedure-template-by-code', (event, code) => {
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

handleWrite('db-delete-builtin-procedure-templates', () => {
  if (!dbModule) return 0;
  return dbModule.deleteBuiltInProcedureTemplates();
});

ipcMain.handle('db-get-procedure-template-count', () => {
  if (!dbModule) return 0;
  return dbModule.getProcedureTemplateCount();
});

handleWrite('db-seed-procedure-templates', (event, procedures) => {
  if (!dbModule) return false;
  return dbModule.seedProcedureTemplates(procedures);
});

// Inventory
ipcMain.handle('db-get-inventory-items', () => {
  if (!dbModule) return [];
  return dbModule.getInventoryItems();
});

ipcMain.handle('db-get-inventory-item-by-id', (event, id) => {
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

ipcMain.handle('db-get-low-stock-items', () => {
  if (!dbModule) return [];
  return dbModule.getLowStockItems();
});

// Expense Categories
ipcMain.handle('db-get-expense-categories', () => {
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
ipcMain.handle('db-get-expenses', (event, dateRange) => {
  if (!dbModule) return [];
  return dbModule.getExpenses(dateRange);
});

ipcMain.handle('db-get-expense-by-id', (event, id) => {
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

ipcMain.handle('db-get-expenses-by-category', (event, category, dateRange) => {
  if (!dbModule) return [];
  return dbModule.getExpensesByCategory(category, dateRange);
});

ipcMain.handle('db-get-expense-summary', (event, dateRange) => {
  if (!dbModule) return [];
  return dbModule.getExpenseSummary(dateRange);
});

ipcMain.handle('db-get-total-expenses', (event, dateRange) => {
  if (!dbModule) return 0;
  return dbModule.getTotalExpenses(dateRange);
});

// Labs
ipcMain.handle('db-get-labs', () => {
  if (!dbModule) return [];
  return dbModule.getLabs();
});

ipcMain.handle('db-get-lab-by-id', (event, id) => {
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
ipcMain.handle('db-get-lab-requests', (event, patientId) => {
  if (!dbModule) return [];
  return dbModule.getLabRequests(patientId);
});

ipcMain.handle('db-get-lab-request-by-id', (event, id) => {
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

ipcMain.handle('db-get-lab-requests-by-status', (event, status) => {
  if (!dbModule) return [];
  return dbModule.getLabRequestsByStatus(status);
});

ipcMain.handle('db-get-pending-lab-requests', () => {
  if (!dbModule) return [];
  return dbModule.getPendingLabRequests();
});

ipcMain.handle('db-get-lab-request-count', () => {
  if (!dbModule) return 0;
  return dbModule.getLabRequestCount();
});

ipcMain.handle('db-get-pending-lab-request-count', () => {
  if (!dbModule) return 0;
  return dbModule.getPendingLabRequestCount();
});

// Settings
ipcMain.handle('db-get-clinic-info', () => {
  if (!dbModule) return null;
  return dbModule.getClinicInfo();
});

handleWrite('db-set-clinic-info', (event, info) => {
  assertPermission('db-set-clinic-info', 'manage_settings');
  if (!dbModule) return;
  return dbModule.setClinicInfo(info);
});

// Users
ipcMain.handle('db-get-users', () => {
  if (!dbModule) return [];
  return dbModule.getUsers();
});

ipcMain.handle('db-get-user-by-id', (event, id) => {
  if (!dbModule) return null;
  return dbModule.getUserById(id);
});

ipcMain.handle('db-get-user-by-username', (event, username) => {
  if (!dbModule) return null;
  return dbModule.getUserByUsername(username);
});

ipcMain.handle('db-authenticate-user', async (event, username, password) => {
  if (!dbModule) return null;
  try {
    return await dbModule.authenticateUser(username, password);
  } catch (e) {
    log('error', `[Auth] authenticateUser failed: ${e.message}`);
    return null;
  }
});

handleWrite('db-change-password', async (event, userId, currentPassword, newPassword) => {
  if (!dbModule) return { success: false, error: 'Database not available' };
  return await dbModule.changePassword(userId, currentPassword, newPassword);
});

handleWrite('db-add-user', async (event, user) => {
  assertPermission('db-add-user', 'manage_users');
  if (!dbModule) return null;
  if (!user || typeof user !== 'object') throw new Error('Invalid user data');
  if (!user.username || !user.password || !user.role) throw new Error('username, password, and role are required');
  const validRoles = ['admin', 'provider', 'receptionist'];
  if (!validRoles.includes(user.role)) throw new Error('Invalid role');
  return await dbModule.addUser(user);
});

handleWrite('db-update-user', async (event, id, user) => {
  if (!validateId(id)) throw new Error('Invalid user ID');
  // Allow users to update their own record (e.g. name/email); role changes need manage_users
  const isSelf = currentSessionUserId && Number(id) === currentSessionUserId;
  if (!isSelf) assertPermission('db-update-user', 'manage_users');
  if (!dbModule) return;
  if (user?.role) {
    const validRoles = ['admin', 'provider', 'receptionist'];
    if (!validRoles.includes(user.role)) throw new Error('Invalid role');
  }
  return await dbModule.updateUser(id, user);
});

handleWrite('db-delete-user', (event, id) => {
  assertPermission('db-delete-user', 'manage_users');
  if (!validateId(id)) throw new Error('Invalid user ID');
  if (!dbModule) return;
  return dbModule.deleteUser(id);
});

// Activity Log
handleWrite('db-log-activity', (event, activity) => {
  if (!dbModule) return;
  return dbModule.logActivity(activity);
});

ipcMain.handle('db-get-activity-log', (event, limit, userId, action, offset) => {
  if (!dbModule) return [];
  return dbModule.getActivityLog(limit, userId, action, offset);
});

ipcMain.handle('db-count-activity-log', (event, userId, action) => {
  if (!dbModule) return 0;
  return dbModule.countActivityLog(userId, action);
});

ipcMain.handle('db-get-overdue-billing-patients', (event, daysPastDue) => {
  if (!dbModule) return { patientCount: 0, totalAmount: 0 };
  return dbModule.getOverdueBillingPatients(daysPastDue);
});

// Providers
ipcMain.handle('db-get-providers', () => {
  if (!dbModule) return [];
  return dbModule.getProviders();
});

ipcMain.handle('db-get-provider-by-id', (event, id) => {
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
ipcMain.handle('db-get-payment-plans', (event, patientId) => {
  if (!dbModule) return [];
  return dbModule.getPaymentPlans(patientId);
});

ipcMain.handle('db-get-payment-plan-by-id', (event, id) => {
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

ipcMain.handle('db-get-payment-installments', (event, planId) => {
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

// Global Search
ipcMain.handle('db-global-search', (event, query, limit) => {
  if (!dbModule) return { patients: [], appointments: [], billing: [] };
  return dbModule.globalSearch(query, limit);
});

// Auto-updater (only in packaged app)
let autoUpdater = null;

function setupAutoUpdater(win) {
  if (!app.isPackaged) {
    log('info', 'Skipping auto-updater in development mode');
    return;
  }

  try {
    const { autoUpdater: updater } = require('electron-updater');
    autoUpdater = updater;
    
    autoUpdater.logger = {
      info: (msg) => log('info', `[AutoUpdater] ${msg}`),
      warn: (msg) => log('warn', `[AutoUpdater] ${msg}`),
      error: (msg) => log('error', `[AutoUpdater] ${msg}`)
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
    const today = now.toISOString().split('T')[0]; // YYYY-MM-DD format

    // Get today's appointments
    const appointments = dbModule.getAppointments();
    const todayAppointments = appointments.filter(apt =>
      apt.appointment_date === today && apt.status === 'scheduled'
    );

    todayAppointments.forEach(apt => {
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
              }).catch((err) => log('warn', `Email reminder failed for patient ${apt.patient_id}: ${err.message}`));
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
    urgency: 'normal'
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
  const h12 = hours > 12 ? hours - 12 : (hours === 0 ? 12 : hours);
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
  log('info', `Reminder service started (checking every ${reminderSettings.checkIntervalMs / 1000}s)`);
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
  reminderSettings = { ...reminderSettings, ...settings };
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
    icon: path.join(__dirname, 'icon.png')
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

      const result = startServer(dbModule, 3000, onWrite);
      broadcast = result.broadcast;

      // Log the LAN URL for the user
      const os = require('os');
      const interfaces = os.networkInterfaces();
      for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
          if (iface.family === 'IPv4' && !iface.internal) {
            log('info', `Network server started at http://${iface.address}:3000`);
          }
        }
      }
    } catch (err) {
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
