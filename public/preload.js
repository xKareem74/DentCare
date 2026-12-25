/**
 * Electron Preload Script
 * Securely exposes Node.js APIs to the renderer process via IPC
 */

const { contextBridge, ipcRenderer } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

// The userData path, as main actually resolved it.
//
// This used to re-derive the path here from a hardcoded 'DentCare', but
// Electron takes the directory name from package.json "name", which is
// "dentcare". Windows and macOS are case-insensitive so nobody noticed; on
// Linux those are two different directories, and the build ships AppImage and
// deb targets — patient images would have been written somewhere the main
// process never looks.
//
// main passes the real path as a launch argument, so there is nothing left to
// guess. The fallback only matters if that argument is ever missing.
const USER_DATA_ARG = '--dentcare-user-data=';

function getUserDataPath() {
  const passed = process.argv.find((arg) => arg.startsWith(USER_DATA_ARG));
  if (passed) return passed.slice(USER_DATA_ARG.length);

  const appName = 'dentcare';
  switch (process.platform) {
    case 'win32':
      return path.join(
        process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'),
        appName
      );
    case 'darwin':
      return path.join(os.homedir(), 'Library', 'Application Support', appName);
    default: // linux and others
      return path.join(os.homedir(), '.config', appName);
  }
}

function getDataPath() {
  const dataPath = path.join(getUserDataPath(), 'data');
  if (!fs.existsSync(dataPath)) {
    fs.mkdirSync(dataPath, { recursive: true });
  }
  return dataPath;
}

// Security: Validate that a path is inside the app's data directory.
// Compares on path boundaries rather than string prefixes — a plain
// startsWith() also accepts a sibling like "...\DentCare-elsewhere".
function isPathSafe(targetPath) {
  if (typeof targetPath !== 'string' || targetPath.length === 0) return false;
  const resolvedPath = path.resolve(targetPath);
  return [getDataPath(), getUserDataPath()].some((base) => {
    const relative = path.relative(base, resolvedPath);
    return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
  });
}

// Sanitize filename to prevent directory traversal
function sanitizeFilename(filename) {
  // Remove path separators and null bytes
  return filename.replace(/[/\\:\0]/g, '_').replace(/\.\./g, '_');
}

// Expose a secure, limited set of APIs to the renderer
contextBridge.exposeInMainWorld('electronAPI', {
  // Path utilities (safe - only string manipulation)
  path: {
    join: (...args) => path.join(...args),
    dirname: (p) => path.dirname(p),
    basename: (p, ext) => path.basename(p, ext),
    resolve: (...args) => path.resolve(...args),
  },

  // File system utilities - SCOPED to app data directory only.
  //
  // Only the four calls the renderer actually makes are exposed. readFileSync,
  // readdirSync and copyFileSync were removed: nothing called them, and
  // copyFileSync validated only its destination, so renderer code could copy
  // any readable file on the machine into the data directory and then read it
  // back through readFileSync.
  fs: {
    existsSync: (p) => {
      if (!isPathSafe(p)) {
        console.warn('[Security] Blocked existsSync access to:', p);
        return false;
      }
      return fs.existsSync(p);
    },
    mkdirSync: (p, options) => {
      if (!isPathSafe(p)) {
        throw new Error('Access denied: path outside app data directory');
      }
      return fs.mkdirSync(p, options);
    },
    writeFileSync: (p, data, options) => {
      if (!isPathSafe(p)) {
        throw new Error('Access denied: path outside app data directory');
      }
      return fs.writeFileSync(p, data, options);
    },
    unlinkSync: (p) => {
      if (!isPathSafe(p)) {
        throw new Error('Access denied: path outside app data directory');
      }
      return fs.unlinkSync(p);
    },
  },

  // Helper to sanitize filenames
  sanitizeFilename,

  // Process info
  process: {
    cwd: () => process.cwd(),
    platform: process.platform,
  },

  // IPC methods for main process communication
  getAppPath: (name) => ipcRenderer.invoke('get-app-path', name),
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  // Where other devices on the clinic network reach this machine.
  getNetworkInfo: () => ipcRenderer.invoke('get-network-info'),
  getDataPathAsync: () => ipcRenderer.invoke('get-data-path'),

  // Synchronous data path (for database initialization)
  getDataPath: () => getDataPath(),
  getUserDataPath: () => getUserDataPath(),

  // Session state. Main owns this: it is established by a successful sign-in
  // inside the main process, never asserted by the renderer.
  getSession: () => ipcRenderer.invoke('get-session'),
  clearSession: () => ipcRenderer.invoke('clear-session'),

  // Logging
  log: {
    info: (message) => ipcRenderer.send('log', 'info', message),
    warn: (message) => ipcRenderer.send('log', 'warn', message),
    error: (message) => ipcRenderer.send('log', 'error', message),
  },

  // Auto-updater events
  onUpdateAvailable: (callback) => ipcRenderer.on('update-available', callback),
  onUpdateDownloaded: (callback) => ipcRenderer.on('update-downloaded', callback),
  installUpdate: () => ipcRenderer.send('install-update'),
  checkForUpdates: () => ipcRenderer.send('check-for-updates'),

  // Database IPC methods (runs in main process for SQLite support)
  database: {
    isAvailable: () => ipcRenderer.invoke('db-is-available'),
    getPath: () => ipcRenderer.invoke('db-get-path'),
    generatePatientCode: () => ipcRenderer.invoke('db-generate-patient-code'),
    getSetting: (key) => ipcRenderer.invoke('db-get-setting', key),
    setSetting: (key, value) => ipcRenderer.invoke('db-set-setting', key, value),

    // Patients
    findDuplicatePatients: (firstName, lastName, phone) =>
      ipcRenderer.invoke('db-find-duplicate-patients', firstName, lastName, phone),
    getPatients: () => ipcRenderer.invoke('db-get-patients'),
    getPatientById: (id) => ipcRenderer.invoke('db-get-patient-by-id', id),
    addPatient: (patient) => ipcRenderer.invoke('db-add-patient', patient),
    updatePatient: (id, updates) => ipcRenderer.invoke('db-update-patient', id, updates),
    archivePatient: (id) => ipcRenderer.invoke('db-archive-patient', id),
    restorePatient: (id) => ipcRenderer.invoke('db-restore-patient', id),
    getArchivedPatients: () => ipcRenderer.invoke('db-get-archived-patients'),
    deletePatient: (id) => ipcRenderer.invoke('db-delete-patient', id),

    // Dental Charts
    getDentalChart: (patientId) => ipcRenderer.invoke('db-get-dental-chart', patientId),
    getAllDentalCharts: () => ipcRenderer.invoke('db-get-all-dental-charts'),
    upsertDentalChart: (patientId, chartData) =>
      ipcRenderer.invoke('db-upsert-dental-chart', patientId, chartData),

    // Treatment Plans
    getTreatmentPlans: (patientId) => ipcRenderer.invoke('db-get-treatment-plans', patientId),
    getAllTreatmentPlans: () => ipcRenderer.invoke('db-get-all-treatment-plans'),
    addTreatmentPlan: (patientId, plan) =>
      ipcRenderer.invoke('db-add-treatment-plan', patientId, plan),
    updateTreatmentPlan: (id, plan) => ipcRenderer.invoke('db-update-treatment-plan', id, plan),
    deleteTreatmentPlan: (id) => ipcRenderer.invoke('db-delete-treatment-plan', id),

    // Prescriptions
    getPrescriptions: (patientId) => ipcRenderer.invoke('db-get-prescriptions', patientId),
    getAllPrescriptions: () => ipcRenderer.invoke('db-get-all-prescriptions'),
    addPrescription: (patientId, prescription) =>
      ipcRenderer.invoke('db-add-prescription', patientId, prescription),
    updatePrescription: (id, prescription) =>
      ipcRenderer.invoke('db-update-prescription', id, prescription),
    deletePrescription: (id) => ipcRenderer.invoke('db-delete-prescription', id),

    // Billing
    getBillingItems: (patientId) => ipcRenderer.invoke('db-get-billing-items', patientId),
    addBillingItem: (patientId, item) => ipcRenderer.invoke('db-add-billing-item', patientId, item),
    updateBillingItem: (id, updates) => ipcRenderer.invoke('db-update-billing-item', id, updates),
    updateBillingStatus: (id, status, paidAmount) =>
      ipcRenderer.invoke('db-update-billing-status', id, status, paidAmount),
    deleteBillingItem: (id) => ipcRenderer.invoke('db-delete-billing-item', id),
    getBillingBalance: (id) => ipcRenderer.invoke('db-get-billing-balance', id),

    // Payments
    getPayments: (billingId) => ipcRenderer.invoke('db-get-payments', billingId),
    getPaymentsByPatient: (patientId) =>
      ipcRenderer.invoke('db-get-payments-by-patient', patientId),
    getRevenueByDate: (range) => ipcRenderer.invoke('db-get-revenue-by-date', range),
    getPaymentBreakdown: (range) => ipcRenderer.invoke('db-get-payment-breakdown', range),
    getRevenueTotal: (range) => ipcRenderer.invoke('db-get-revenue-total', range),
    recordPayment: (billingId, payment) =>
      ipcRenderer.invoke('db-record-payment', billingId, payment),
    deletePayment: (id) => ipcRenderer.invoke('db-delete-payment', id),

    // Invoices and receipts
    issueDocumentNumber: (doc) => ipcRenderer.invoke('db-issue-document-number', doc),
    getIssuedDocuments: (patientId) => ipcRenderer.invoke('db-get-issued-documents', patientId),
    getProductionByProcedure: (range) =>
      ipcRenderer.invoke('db-get-production-by-procedure', range),
    getUnbilledTreatments: (range) => ipcRenderer.invoke('db-get-unbilled-treatments', range),
    getBillingForTreatment: (treatmentPlanId) =>
      ipcRenderer.invoke('db-get-billing-for-treatment', treatmentPlanId),
    getRecentActivity: (limit) => ipcRenderer.invoke('db-get-recent-activity', limit),
    getPaymentsInRange: (range) => ipcRenderer.invoke('db-get-payments-in-range', range),
    getLapsedPatients: (months) => ipcRenderer.invoke('db-get-lapsed-patients', months),
    getMonthlyFinancials: (range) => ipcRenderer.invoke('db-get-monthly-financials', range),
    getLabExpenseOverlap: (range) => ipcRenderer.invoke('db-get-lab-expense-overlap', range),

    // Patient Images
    getPatientImages: (patientId) => ipcRenderer.invoke('db-get-patient-images', patientId),
    getAllPatientImages: () => ipcRenderer.invoke('db-get-all-patient-images'),
    addPatientImage: (patientId, image) =>
      ipcRenderer.invoke('db-add-patient-image', patientId, image),
    updatePatientImage: (id, updates) => ipcRenderer.invoke('db-update-patient-image', id, updates),
    deletePatientImage: (id) => ipcRenderer.invoke('db-delete-patient-image', id),
    savePatientImageFile: (patientId, image) =>
      ipcRenderer.invoke('db-save-patient-image-file', patientId, image),
    getPatientImageData: (imageId) => ipcRenderer.invoke('db-get-patient-image-data', imageId),

    // Appointments
    getAppointments: (date) => ipcRenderer.invoke('db-get-appointments', date),
    getAppointmentsByPatient: (patientId) =>
      ipcRenderer.invoke('db-get-appointments-by-patient', patientId),
    setAppointmentArrival: (id, stage) =>
      ipcRenderer.invoke('db-set-appointment-arrival', id, stage),
    finishVisit: (id, visit) => ipcRenderer.invoke('db-finish-visit', id, visit),
    finishVisitWithBilling: (id, visit) =>
      ipcRenderer.invoke('db-finish-visit-with-billing', id, visit),
    getWaitingRoom: (date) => ipcRenderer.invoke('db-get-waiting-room', date),
    getCompletedAppointmentsToday: () => ipcRenderer.invoke('db-get-completed-appointments-today'),
    getWeeklyRevenue: (range) => ipcRenderer.invoke('db-get-weekly-revenue', range),
    getInsuranceClaims: (status) => ipcRenderer.invoke('db-get-insurance-claims', status),
    getInsuranceClaimSummary: () => ipcRenderer.invoke('db-get-insurance-claim-summary'),
    updateClaimStatus: (billingId, status, extra) =>
      ipcRenderer.invoke('db-update-claim-status', billingId, status, extra),
    getQuotes: (patientId) => ipcRenderer.invoke('db-get-quotes', patientId),
    saveQuote: (quote) => ipcRenderer.invoke('db-save-quote', quote),
    acceptQuote: (id) => ipcRenderer.invoke('db-accept-quote', id),
    setQuoteStatus: (id, status) => ipcRenderer.invoke('db-set-quote-status', id, status),
    deleteQuote: (id) => ipcRenderer.invoke('db-delete-quote', id),
    getGumExams: (patientId) => ipcRenderer.invoke('db-get-gum-exams', patientId),
    saveGumExam: (exam) => ipcRenderer.invoke('db-save-gum-exam', exam),
    deleteGumExam: (id) => ipcRenderer.invoke('db-delete-gum-exam', id),
    attachSignedConsent: (id, page) => ipcRenderer.invoke('db-attach-signed-consent', id, page),
    setDentistPay: (terms) => ipcRenderer.invoke('db-set-dentist-pay', terms),
    getDentistPayTerms: () => ipcRenderer.invoke('db-get-dentist-pay-terms'),
    getDentistPayReport: (month) => ipcRenderer.invoke('db-get-dentist-pay-report', month),
    addDentistPayout: (payout) => ipcRenderer.invoke('db-add-dentist-payout', payout),
    setLabRequestDentist: (id, providerId) =>
      ipcRenderer.invoke('db-set-lab-request-dentist', id, providerId),
    deleteDentistPayout: (id) => ipcRenderer.invoke('db-delete-dentist-payout', id),
    getConsentForms: (patientId) => ipcRenderer.invoke('db-get-consent-forms', patientId),
    addConsentForm: (form) => ipcRenderer.invoke('db-add-consent-form', form),
    updateConsentForm: (id, updates) => ipcRenderer.invoke('db-update-consent-form', id, updates),
    deleteConsentForm: (id) => ipcRenderer.invoke('db-delete-consent-form', id),
    getWaitlist: (status) => ipcRenderer.invoke('db-get-waitlist', status),
    getWaitlistCount: () => ipcRenderer.invoke('db-get-waitlist-count'),
    addToWaitlist: (entry) => ipcRenderer.invoke('db-add-to-waitlist', entry),
    updateWaitlistEntry: (id, updates) =>
      ipcRenderer.invoke('db-update-waitlist-entry', id, updates),
    resolveWaitlistEntry: (id, status) =>
      ipcRenderer.invoke('db-resolve-waitlist-entry', id, status),
    deleteWaitlistEntry: (id) => ipcRenderer.invoke('db-delete-waitlist-entry', id),
    getPatientsDueForRecall: (asOf) => ipcRenderer.invoke('db-get-patients-due-for-recall', asOf),
    createRecallReminders: (asOf) => ipcRenderer.invoke('db-create-recall-reminders', asOf),
    addAppointment: (appointment) => ipcRenderer.invoke('db-add-appointment', appointment),
    addAppointmentSeries: (appointments) =>
      ipcRenderer.invoke('db-add-appointment-series', appointments),
    updateAppointment: (id, updates) => ipcRenderer.invoke('db-update-appointment', id, updates),
    toggleAppointmentConfirmed: (id, confirmed) =>
      ipcRenderer.invoke('db-toggle-appointment-confirmed', id, confirmed),
    deleteAppointment: (id) => ipcRenderer.invoke('db-delete-appointment', id),
    getAppointmentsBySeries: (seriesId) =>
      ipcRenderer.invoke('db-get-appointments-by-series', seriesId),
    updateAppointmentSeries: (seriesId, updates, fromDate) =>
      ipcRenderer.invoke('db-update-appointment-series', seriesId, updates, fromDate),
    deleteAppointmentSeries: (seriesId, fromDate) =>
      ipcRenderer.invoke('db-delete-appointment-series', seriesId, fromDate),
    checkAppointmentConflict: (date, time, duration, excludeId, providerId) =>
      ipcRenderer.invoke(
        'db-check-appointment-conflict',
        date,
        time,
        duration,
        excludeId,
        providerId
      ),

    // Patient Notes
    getPatientNotes: (patientId) => ipcRenderer.invoke('db-get-patient-notes', patientId),
    addPatientNote: (patientId, note) => ipcRenderer.invoke('db-add-patient-note', patientId, note),
    updatePatientNote: (noteId, updates) =>
      ipcRenderer.invoke('db-update-patient-note', noteId, updates),
    deletePatientNote: (noteId) => ipcRenderer.invoke('db-delete-patient-note', noteId),

    // Patient Instructions
    getPatientInstructions: (patientId) =>
      ipcRenderer.invoke('db-get-patient-instructions', patientId),
    addPatientInstruction: (patientId, record) =>
      ipcRenderer.invoke('db-add-patient-instruction', patientId, record),
    deletePatientInstruction: (id) => ipcRenderer.invoke('db-delete-patient-instruction', id),

    // Patient Reminders
    getPatientReminders: (patientId) => ipcRenderer.invoke('db-get-patient-reminders', patientId),
    getAllPendingReminders: () => ipcRenderer.invoke('db-get-all-pending-reminders'),
    getPendingReminderCount: () => ipcRenderer.invoke('db-get-pending-reminder-count'),
    addPatientReminder: (patientId, reminder) =>
      ipcRenderer.invoke('db-add-patient-reminder', patientId, reminder),
    updateReminderStatus: (id, status) =>
      ipcRenderer.invoke('db-update-reminder-status', id, status),
    updateReminder: (id, updates) => ipcRenderer.invoke('db-update-reminder', id, updates),
    deleteReminder: (id) => ipcRenderer.invoke('db-delete-reminder', id),

    // Analytics
    getPatientCount: () => ipcRenderer.invoke('db-get-patient-count'),
    getTodayAppointmentCount: () => ipcRenderer.invoke('db-get-today-appointment-count'),
    getPendingBillingTotal: () => ipcRenderer.invoke('db-get-pending-billing-total'),
    getUpcomingAppointments: (limit) => ipcRenderer.invoke('db-get-upcoming-appointments', limit),
    getRecentPatients: (limit) => ipcRenderer.invoke('db-get-recent-patients', limit),
    getAllBillingItems: () => ipcRenderer.invoke('db-get-all-billing-items'),
    getBillingStats: () => ipcRenderer.invoke('db-get-billing-stats'),
    getAppointmentStats: () => ipcRenderer.invoke('db-get-appointment-stats'),
    getTreatmentStats: () => ipcRenderer.invoke('db-get-treatment-stats'),

    // Procedure Templates
    getProcedureTemplates: () => ipcRenderer.invoke('db-get-procedure-templates'),
    getProcedureTemplateByCode: (code) =>
      ipcRenderer.invoke('db-get-procedure-template-by-code', code),
    addProcedureTemplate: (template) => ipcRenderer.invoke('db-add-procedure-template', template),
    updateProcedureTemplate: (id, template) =>
      ipcRenderer.invoke('db-update-procedure-template', id, template),
    deleteProcedureTemplate: (id) => ipcRenderer.invoke('db-delete-procedure-template', id),
    getProcedureTemplateCount: () => ipcRenderer.invoke('db-get-procedure-template-count'),

    // Inventory
    getInventoryItems: () => ipcRenderer.invoke('db-get-inventory-items'),
    getInventoryItemById: (id) => ipcRenderer.invoke('db-get-inventory-item-by-id', id),
    addInventoryItem: (item) => ipcRenderer.invoke('db-add-inventory-item', item),
    updateInventoryItem: (id, item) => ipcRenderer.invoke('db-update-inventory-item', id, item),
    deleteInventoryItem: (id) => ipcRenderer.invoke('db-delete-inventory-item', id),
    adjustInventoryStock: (id, adjustment) =>
      ipcRenderer.invoke('db-adjust-inventory-stock', id, adjustment),
    getLowStockItems: () => ipcRenderer.invoke('db-get-low-stock-items'),

    // Expense Categories
    getExpenseCategories: () => ipcRenderer.invoke('db-get-expense-categories'),
    addExpenseCategory: (category) => ipcRenderer.invoke('db-add-expense-category', category),
    updateExpenseCategory: (id, category) =>
      ipcRenderer.invoke('db-update-expense-category', id, category),
    deleteExpenseCategory: (id) => ipcRenderer.invoke('db-delete-expense-category', id),

    // Expenses
    getExpenses: (dateRange) => ipcRenderer.invoke('db-get-expenses', dateRange),
    getExpenseById: (id) => ipcRenderer.invoke('db-get-expense-by-id', id),
    addExpense: (expense) => ipcRenderer.invoke('db-add-expense', expense),
    updateExpense: (id, expense) => ipcRenderer.invoke('db-update-expense', id, expense),
    deleteExpense: (id) => ipcRenderer.invoke('db-delete-expense', id),
    getExpensesByCategory: (category, dateRange) =>
      ipcRenderer.invoke('db-get-expenses-by-category', category, dateRange),
    getExpenseSummary: (dateRange) => ipcRenderer.invoke('db-get-expense-summary', dateRange),
    getTotalExpenses: (dateRange) => ipcRenderer.invoke('db-get-total-expenses', dateRange),

    // Labs
    getLabs: () => ipcRenderer.invoke('db-get-labs'),
    getLabById: (id) => ipcRenderer.invoke('db-get-lab-by-id', id),
    addLab: (lab) => ipcRenderer.invoke('db-add-lab', lab),
    updateLab: (id, lab) => ipcRenderer.invoke('db-update-lab', id, lab),
    deleteLab: (id) => ipcRenderer.invoke('db-delete-lab', id),

    // Lab Requests
    getLabRequests: (patientId) => ipcRenderer.invoke('db-get-lab-requests', patientId),
    getLabRequestById: (id) => ipcRenderer.invoke('db-get-lab-request-by-id', id),
    addLabRequest: (request) => ipcRenderer.invoke('db-add-lab-request', request),
    updateLabRequest: (id, request) => ipcRenderer.invoke('db-update-lab-request', id, request),
    deleteLabRequest: (id) => ipcRenderer.invoke('db-delete-lab-request', id),
    getLabRequestsByStatus: (status) => ipcRenderer.invoke('db-get-lab-requests-by-status', status),
    getPendingLabRequests: () => ipcRenderer.invoke('db-get-pending-lab-requests'),
    getLabRequestCount: () => ipcRenderer.invoke('db-get-lab-request-count'),
    getPendingLabRequestCount: () => ipcRenderer.invoke('db-get-pending-lab-request-count'),

    // Settings
    getClinicInfo: () => ipcRenderer.invoke('db-get-clinic-info'),
    setClinicInfo: (info) => ipcRenderer.invoke('db-set-clinic-info', info),

    // Users
    getUsers: () => ipcRenderer.invoke('db-get-users'),
    getUserById: (id) => ipcRenderer.invoke('db-get-user-by-id', id),
    getUserByUsername: (username) => ipcRenderer.invoke('db-get-user-by-username', username),
    authenticateUser: (username, password, remember) =>
      ipcRenderer.invoke('db-authenticate-user', username, password, remember),
    changePassword: (userId, currentPassword, newPassword) =>
      ipcRenderer.invoke('db-change-password', userId, currentPassword, newPassword),
    addUser: (user) => ipcRenderer.invoke('db-add-user', user),
    updateUser: (id, user) => ipcRenderer.invoke('db-update-user', id, user),
    deleteUser: (id) => ipcRenderer.invoke('db-delete-user', id),

    // Activity Log
    getRememberedDevices: () => ipcRenderer.invoke('db-get-remembered-devices'),
    forgetDeviceByHash: (tokenHash) => ipcRenderer.invoke('db-forget-device-by-hash', tokenHash),
    logActivity: (activity) => ipcRenderer.invoke('db-log-activity', activity),
    getActivityLog: (limit, userId, action, offset) =>
      ipcRenderer.invoke('db-get-activity-log', limit, userId, action, offset),
    countActivityLog: (userId, action) =>
      ipcRenderer.invoke('db-count-activity-log', userId, action),
    getOverdueBillingPatients: (daysPastDue) =>
      ipcRenderer.invoke('db-get-overdue-billing-patients', daysPastDue),

    // Providers
    getProviders: () => ipcRenderer.invoke('db-get-providers'),
    getProviderById: (id) => ipcRenderer.invoke('db-get-provider-by-id', id),
    addProvider: (provider) => ipcRenderer.invoke('db-add-provider', provider),
    updateProvider: (id, provider) => ipcRenderer.invoke('db-update-provider', id, provider),
    deleteProvider: (id) => ipcRenderer.invoke('db-delete-provider', id),

    // Payment Plans
    getPaymentPlans: (patientId) => ipcRenderer.invoke('db-get-payment-plans', patientId),
    getPaymentPlanById: (id) => ipcRenderer.invoke('db-get-payment-plan-by-id', id),
    addPaymentPlan: (plan) => ipcRenderer.invoke('db-add-payment-plan', plan),
    updatePaymentPlan: (id, plan) => ipcRenderer.invoke('db-update-payment-plan', id, plan),
    deletePaymentPlan: (id) => ipcRenderer.invoke('db-delete-payment-plan', id),
    getPaymentInstallments: (planId) => ipcRenderer.invoke('db-get-payment-installments', planId),
    addPaymentInstallment: (installment) =>
      ipcRenderer.invoke('db-add-payment-installment', installment),
    updatePaymentInstallment: (id, installment) =>
      ipcRenderer.invoke('db-update-payment-installment', id, installment),
    getInsurers: (includeInactive) => ipcRenderer.invoke('db-get-insurers', includeInactive),
    getInsurerById: (id) => ipcRenderer.invoke('db-get-insurer-by-id', id),
    addInsurer: (insurer) => ipcRenderer.invoke('db-add-insurer', insurer),
    updateInsurer: (id, insurer) => ipcRenderer.invoke('db-update-insurer', id, insurer),
    deleteInsurer: (id) => ipcRenderer.invoke('db-delete-insurer', id),
    getInsurerTotals: (range) => ipcRenderer.invoke('db-get-insurer-totals', range),
    refundPayment: (paymentId, refund) =>
      ipcRenderer.invoke('db-refund-payment', paymentId, refund),
    refundableAmount: (paymentId) => ipcRenderer.invoke('db-refundable-amount', paymentId),
    voidBillingItem: (id, options) => ipcRenderer.invoke('db-void-billing-item', id, options),
    unvoidBillingItem: (id) => ipcRenderer.invoke('db-unvoid-billing-item', id),
    getVoidedBillingItems: (patientId) =>
      ipcRenderer.invoke('db-get-voided-billing-items', patientId),
    setLabRequestStatus: (id, status, when) =>
      ipcRenderer.invoke('db-set-lab-request-status', id, status, when),
    getLabPrices: (labId) => ipcRenderer.invoke('db-get-lab-prices', labId),
    getLabPrice: (labId, requestType) => ipcRenderer.invoke('db-get-lab-price', labId, requestType),
    setLabPrice: (labId, requestType, price) =>
      ipcRenderer.invoke('db-set-lab-price', labId, requestType, price),
    deleteLabPrice: (id) => ipcRenderer.invoke('db-delete-lab-price', id),
    getAppointmentsToConfirm: (date) => ipcRenderer.invoke('db-get-appointments-to-confirm', date),
    countAppointmentsToConfirm: (date) =>
      ipcRenderer.invoke('db-count-appointments-to-confirm', date),
    getContactLog: (appointmentId) => ipcRenderer.invoke('db-get-contact-log', appointmentId),
    getContactLogByPatient: (patientId, limit) =>
      ipcRenderer.invoke('db-get-contact-log-by-patient', patientId, limit),
    addContactLog: (entry) => ipcRenderer.invoke('db-add-contact-log', entry),
    payInstallment: (id, payment) => ipcRenderer.invoke('db-pay-installment', id, payment),
    unpayInstallment: (id) => ipcRenderer.invoke('db-unpay-installment', id),

    // JSON export and import
    getAllPayments: () => ipcRenderer.invoke('db-get-all-payments'),
    importBackupData: (data) => ipcRenderer.invoke('db-import-backup-data', data),

    // Global Search
    globalSearch: (query, limit) => ipcRenderer.invoke('db-global-search', query, limit),
  },

  // Data sync: listen for changes from other clients
  onDataChanged: (callback) => ipcRenderer.on('data-changed', callback),

  // Reminder service
  reminders: {
    getSettings: () => ipcRenderer.invoke('get-reminder-settings'),
    setSettings: (settings) => ipcRenderer.invoke('set-reminder-settings', settings),
    testNotification: () => ipcRenderer.invoke('test-notification'),
  },

  // Email / SMTP
  email: {
    getSmtpSettings: () => ipcRenderer.invoke('get-smtp-settings'),
    setSmtpSettings: (config) => ipcRenderer.invoke('set-smtp-settings', config),
    sendEmail: (opts) => ipcRenderer.invoke('send-email', opts),
    testEmail: (address) => ipcRenderer.invoke('test-email', address),
  },

  // Printing and external links. Both need main: popups are denied and the
  // renderer cannot navigate away from file:.
  print: {
    html: (html, options) => ipcRenderer.invoke('print-html', html, options),
  },

  // Real PDF rendering by Chromium itself - correct Arabic, real pagination.
  // Returns base64 bytes for saveFile to write.
  pdf: {
    html: (html, options) => ipcRenderer.invoke('pdf-html', html, options),
  },
  openExternal: (url) => ipcRenderer.invoke('open-external', url),

  // Full backup: the database plus the image directories, unlike the partial
  // JSON export in services/backup.js.
  backupDatabase: () => ipcRenderer.invoke('backup-database'),
  chooseBackupToRestore: () => ipcRenderer.invoke('choose-backup-to-restore'),
  unlockChosenBackup: (password) => ipcRenderer.invoke('unlock-chosen-backup', password),
  restoreChosenBackup: () => ipcRenderer.invoke('restore-chosen-backup'),
  setBackupPassword: (password) => ipcRenderer.invoke('set-backup-password', password),
  getDiskProtection: () => ipcRenderer.invoke('get-disk-protection'),
  openDiskProtection: () => ipcRenderer.invoke('open-disk-protection'),

  // Automatic backups: pick a folder once, then it looks after itself.
  chooseBackupFolder: () => ipcRenderer.invoke('choose-backup-folder'),
  getBackupSchedule: () => ipcRenderer.invoke('get-backup-schedule'),
  setBackupSchedule: (settings) => ipcRenderer.invoke('set-backup-schedule', settings),
  // Returns an unsubscribe. A component that mounts and unmounts as the user
  // navigates would otherwise stack up a listener per visit.
  onBackupCompleted: (callback) => {
    const handler = (event, result) => callback(result);
    ipcRenderer.on('backup-completed', handler);
    return () => ipcRenderer.removeListener('backup-completed', handler);
  },

  // Avatar / photo management
  // Write a generated file to disk through a save dialog.
  saveFile: (payload) => ipcRenderer.invoke('save-file', payload),
});

// Note: Database operations now run in the main process via IPC
// The database API is exposed through electronAPI.database
