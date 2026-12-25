/**
 * Shared authorisation table for database access.
 *
 * Both transports into the database read this file:
 *   - public/main.js   the Electron IPC handlers
 *   - public/server.js the HTTP route used by browsers on the local network
 *
 * It lives in public/ because electron-builder only packages `public/**`, so a
 * module under src/ would be missing from the installed app. Webpack's JS rule
 * only excludes node_modules, so the renderer can import it too.
 *
 * Fail closed: a method with no entry here cannot be called through either
 * transport. Adding a database function is therefore not enough to expose it —
 * it has to be listed, with the permission it requires.
 *
 * Entry shape:
 *   perm     required permission, or null for "any signed-in user"
 *   write    mutates data; drives change broadcasts to other clients
 *   preAuth  callable before anyone has signed in (keep this list tiny)
 *   selfOnly first argument must be the caller's own user id, unless they
 *            also hold `perm`
 */

// Canonical role -> permission mapping. src/contexts/AuthContext.js imports
// this so the renderer and the two transports cannot drift apart.
const ROLE_PERMISSIONS = {
  admin: [
    'all',
    'delete_patient',
    'manage_expenses',
    'manage_billing',
    'view_reports',
    'manage_settings',
    'manage_users',
    'view_inventory',
    'manage_inventory',
  ],
  // take_payments is the front desk's half of billing: receive money, print the
  // receipt, and charge for a visit as it ends. Changing or cancelling a bill,
  // and giving money back, stay with manage_billing.
  provider: ['view_reports', 'manage_billing', 'take_payments', 'view_inventory'],
  receptionist: ['take_payments', 'view_inventory'],
};

const R = {}; // read, any signed-in user
const W = { write: true }; // write, any signed-in user
const perm = (p) => ({ perm: p });
const permW = (p) => ({ perm: p, write: true });

const DB_METHODS = {
  // --- session bootstrap -------------------------------------------------
  // Deliberately reachable before sign-in. authenticateUser is the sign-in
  // itself; getClinicInfo supplies the clinic name shown on the login screen;
  // isDatabaseAvailable returns a bare boolean used during startup.
  authenticateUser: { preAuth: true },
  getClinicInfo: { preAuth: true },
  isDatabaseAvailable: { preAuth: true },

  // --- patients ----------------------------------------------------------
  getPatients: R,
  getPatientById: R,
  getPatientCount: R,
  getRecentPatients: R,
  findDuplicatePatients: R,
  generatePatientCode: R,
  globalSearch: R,
  addPatient: W,
  updatePatient: W,
  // Archiving is the ordinary "delete" action and needs the same permission.
  // Permanent removal needs it too, and is only reachable from the archive.
  archivePatient: permW('delete_patient'),
  restorePatient: permW('delete_patient'),
  getArchivedPatients: perm('delete_patient'),
  deletePatient: permW('delete_patient'),

  // --- clinical records --------------------------------------------------
  getDentalChart: R,
  getAllDentalCharts: R,
  upsertDentalChart: W,
  getTreatmentPlans: R,
  getAllTreatmentPlans: R,
  addTreatmentPlan: W,
  updateTreatmentPlan: W,
  deleteTreatmentPlan: W,
  getPrescriptions: R,
  getAllPrescriptions: R,
  addPrescription: W,
  updatePrescription: W,
  deletePrescription: W,
  getPatientNotes: R,
  addPatientNote: W,
  updatePatientNote: W,
  deletePatientNote: W,
  getPatientInstructions: R,
  addPatientInstruction: W,
  deletePatientInstruction: W,
  getPatientImages: R,
  getAllPatientImages: R,
  addPatientImage: W,
  savePatientImageFile: W,
  getPatientImageData: R,
  updatePatientImage: W,
  deletePatientImage: W,

  // --- appointments ------------------------------------------------------
  // Unrestricted for signed-in users: booking is the receptionist's core job.
  getAppointments: R,
  getAppointmentsByPatient: R,
  getAppointmentsBySeries: R,
  getUpcomingAppointments: R,
  getTodayAppointmentCount: R,
  getAppointmentStats: R,
  checkAppointmentConflict: R,
  addAppointment: W,
  addAppointmentSeries: W,
  updateAppointment: W,
  deleteAppointment: W,
  toggleAppointmentConfirmed: W,
  // Front-desk arrival tracking. Same reasoning as booking: whoever is on the
  // desk marks people in, so any signed-in user may.
  getWaitingRoom: R,
  setAppointmentArrival: W,
  // Ending a visit. The first refuses any charge or payment; the second is the
  // one that takes money, so it carries the billing permission.
  finishVisit: W,
  finishVisitWithBilling: permW('take_payments'),
  // Recall: seeing who has drifted away, and turning that into reminders, is
  // front-desk work like any other reminder.
  getPatientsDueForRecall: R,
  createRecallReminders: W,
  // Dashboard tiles, readable by anyone who can see the dashboard.
  getCompletedAppointmentsToday: R,
  getWeeklyRevenue: R,

  // Insurance claims are billing work.
  getInsuranceClaims: perm('manage_billing'),
  getInsuranceClaimSummary: perm('manage_billing'),
  updateClaimStatus: permW('manage_billing'),

  // Consent: any signed-in user may record one. Deleting is a different
  // matter — a signed form is a legal record, so it needs the same authority
  // as removing a patient.
  getConsentForms: R,
  attachSignedConsent: W,
  getQuotes: R,
  saveQuote: W,
  acceptQuote: W,
  setQuoteStatus: W,
  deleteQuote: W,
  getGumExams: R,
  saveGumExam: W,
  deleteGumExam: W,

  // What people earn. The administrator only, like Expenses.
  setDentistPay: permW('manage_expenses'),
  getDentistPayTerms: perm('manage_expenses'),
  getDentistPayReport: perm('manage_expenses'),
  addDentistPayout: permW('manage_expenses'),
  deleteDentistPayout: permW('manage_expenses'),
  setLabRequestDentist: permW('manage_expenses'),
  addConsentForm: W,
  updateConsentForm: W,
  deleteConsentForm: permW('delete_patient'),

  // Waitlist: filling a cancelled slot is the same desk job as booking one.
  getWaitlist: R,
  getWaitlistCount: R,
  addToWaitlist: W,
  updateWaitlistEntry: W,
  resolveWaitlistEntry: W,
  deleteWaitlistEntry: W,
  updateAppointmentSeries: W,
  deleteAppointmentSeries: W,

  // --- reminders ---------------------------------------------------------
  getPatientReminders: R,
  getAllPendingReminders: R,
  getPendingReminderCount: R,
  addPatientReminder: W,
  updateReminder: W,
  updateReminderStatus: W,
  deleteReminder: W,

  // --- billing -----------------------------------------------------------
  // Reads are open so every role can see what a patient owes; writes need
  // manage_billing, matching the existing gate in GlobalBilling.js.
  getBillingItems: R,
  getAllBillingItems: R,
  getBillingBalance: R,
  getBillingStats: R,
  getPendingBillingTotal: R,
  getOverdueBillingPatients: R,
  // Payments follow billing: reading what a patient has paid is open to any
  // signed-in user; taking or removing money needs manage_billing.
  getPayments: R,
  getPaymentsByPatient: R,
  // The day sheet: what arrived today, and from whom. Open like the other
  // billing reads — whoever is on the desk counting the till needs it.
  getPaymentsInRange: R,
  getAllPayments: R,
  getRevenueByDate: R,
  getRevenueTotal: R,
  // The takings broken down by method and by payer, across the whole
  // clinic. Gated like getInsurerTotals rather than left open like the
  // reads above: those answer "what does this patient owe", which anyone
  // at the desk needs, while this one is the clinic's own income and is
  // only ever reached from Reports — a screen the receptionist role
  // cannot open anyway.
  //
  // It was missing from this table entirely, and the table is
  // fail-closed, so every call was refused with 403 and the payment
  // breakdown on Reports had been quietly empty.
  getPaymentBreakdown: perm('view_reports'),
  recordPayment: permW('take_payments'),
  deletePayment: permW('manage_billing'),
  addBillingItem: permW('manage_billing'),
  updateBillingItem: permW('manage_billing'),
  updateBillingStatus: permW('manage_billing'),
  deleteBillingItem: permW('manage_billing'),
  getPaymentPlans: R,
  getPaymentPlanById: R,
  getPaymentInstallments: R,
  addPaymentPlan: permW('manage_billing'),
  updatePaymentPlan: permW('manage_billing'),
  deletePaymentPlan: permW('manage_billing'),
  addPaymentInstallment: permW('manage_billing'),
  updatePaymentInstallment: permW('manage_billing'),
  // Confirming bookings is front-desk work: any signed-in user may read the
  // list and record what happened when they rang.
  // Lab work is clinical day-to-day: any signed-in user moves a request along.
  // Prices are a commercial setting, so they follow the settings permission.
  // Giving money back and cancelling a charge are billing decisions, so they
  // need the same authority as taking a payment in the first place.
  // Reading insurers is needed to raise a charge; maintaining the list is a
  // settings job, like providers.
  getInsurers: R,
  getInsurerById: R,
  getInsurerTotals: perm('view_reports'),
  addInsurer: permW('manage_settings'),
  updateInsurer: permW('manage_settings'),
  deleteInsurer: permW('manage_settings'),

  // Issuing an invoice or receipt allocates a number from a sequence that is
  // meant to have no gaps, so it is a write and needs billing authority — the
  // same as taking the payment the receipt acknowledges. Reading back what has
  // already been issued is open, like the other billing reads.
  issueDocumentNumber: permW('take_payments'),
  getIssuedDocuments: R,

  // Production and unbilled work are clinic income figures, reached only from
  // Reports — gated like the other reporting reads rather than left open.
  getProductionByProcedure: perm('view_reports'),
  getUnbilledTreatments: perm('view_reports'),
  // Profitability reads the expense ledger as well as the takings, so it sits
  // behind view_reports like the rest of Reports. Note this is a lower bar than
  // getExpenses itself, which is manage_expenses: a provider can see that the
  // clinic spent 4,000 last month without seeing what on. That is the intent —
  // the figure is needed to read a P&L, the line items are not.
  getMonthlyFinancials: perm('view_reports'),
  // The Dashboard's activity feed. Open: everyone who can open the Dashboard
  // can already see these appointments and patients, and the payment lines
  // carry no more than the billing reads above.
  getRecentActivity: R,
  // Who has stopped coming. Front-desk work, like recall: whoever is on the
  // phone needs the list.
  getLapsedPatients: R,
  getLabExpenseOverlap: perm('view_reports'),
  // Whether a treatment step has already been charged for. Open: this is what
  // the Treatments tab checks before billing a step, and everyone who can
  // complete a step needs the answer.
  getBillingForTreatment: R,

  refundPayment: permW('manage_billing'),
  refundableAmount: R,
  voidBillingItem: permW('manage_billing'),
  unvoidBillingItem: permW('manage_billing'),
  getVoidedBillingItems: R,

  setLabRequestStatus: W,
  getLabPrices: R,
  getLabPrice: R,
  setLabPrice: permW('manage_settings'),
  deleteLabPrice: permW('manage_settings'),

  getAppointmentsToConfirm: R,
  countAppointmentsToConfirm: R,
  getContactLog: R,
  getContactLogByPatient: R,
  addContactLog: W,

  payInstallment: permW('take_payments'),
  unpayInstallment: permW('manage_billing'),

  // --- labs --------------------------------------------------------------
  getLabs: R,
  getLabById: R,
  addLab: W,
  updateLab: W,
  deleteLab: W,
  getLabRequests: R,
  getLabRequestById: R,
  getLabRequestsByStatus: R,
  getPendingLabRequests: R,
  getLabRequestCount: R,
  getPendingLabRequestCount: R,
  addLabRequest: W,
  updateLabRequest: W,
  deleteLabRequest: W,

  // --- inventory ---------------------------------------------------------
  // Every role holds view_inventory, so reads are effectively open; stock
  // changes need manage_inventory, matching the gate in Inventory.js.
  getInventoryItems: R,
  getInventoryItemById: R,
  getLowStockItems: R,
  addInventoryItem: permW('manage_inventory'),
  updateInventoryItem: permW('manage_inventory'),
  deleteInventoryItem: permW('manage_inventory'),
  adjustInventoryStock: permW('manage_inventory'),

  // --- expenses ----------------------------------------------------------
  // Admin-only today via ROLE_NAV_ACCESS; manage_expenses was declared in
  // AuthContext and never enforced anywhere. This is where it starts.
  getExpenses: perm('manage_expenses'),
  getExpenseById: perm('manage_expenses'),
  getExpensesByCategory: perm('manage_expenses'),
  getExpenseSummary: perm('manage_expenses'),
  getTotalExpenses: perm('manage_expenses'),
  getExpenseCategories: perm('manage_expenses'),
  addExpense: permW('manage_expenses'),
  updateExpense: permW('manage_expenses'),
  deleteExpense: permW('manage_expenses'),
  addExpenseCategory: permW('manage_expenses'),
  updateExpenseCategory: permW('manage_expenses'),
  deleteExpenseCategory: permW('manage_expenses'),

  // --- reporting ---------------------------------------------------------
  getTreatmentStats: R,

  // --- configuration -----------------------------------------------------
  getSetting: R,
  setSetting: permW('manage_settings'),
  setClinicInfo: permW('manage_settings'),
  getDatabasePath: perm('manage_settings'),
  getProcedureTemplates: R,
  getProcedureTemplateByCode: R,
  getProcedureTemplateCount: R,
  addProcedureTemplate: permW('manage_settings'),
  importBackupData: permW('manage_settings'),
  updateProcedureTemplate: permW('manage_settings'),
  deleteProcedureTemplate: permW('manage_settings'),
  getProviders: R,
  getProviderById: R,
  addProvider: permW('manage_settings'),
  updateProvider: permW('manage_settings'),
  deleteProvider: permW('manage_settings'),

  // --- users and audit ---------------------------------------------------
  // These rows carry password hashes and drive access control.
  getUsers: perm('manage_users'),
  // selfOnly: reading your own record back after editing your profile.
  getUserById: { perm: 'manage_users', selfOnly: true },
  getUserByUsername: perm('manage_users'),
  addUser: permW('manage_users'),
  // selfOnly: you may edit your own name and email; main.js additionally
  // refuses any role change without manage_users, to block self-promotion.
  updateUser: { perm: 'manage_users', write: true, selfOnly: true },
  deleteUser: permW('manage_users'),
  changePassword: { perm: 'manage_users', write: true, selfOnly: true },
  // Which devices are staying signed in, and revoking one. Admin-only: it is
  // an access-control list.
  getRememberedDevices: perm('manage_users'),
  forgetDeviceByHash: permW('manage_users'),
  logActivity: W,
  getActivityLog: perm('manage_users'),
  countActivityLog: perm('manage_users'),

  // Deliberately absent, and therefore unreachable through either transport:
  //   initDatabase — startup only, takes a filesystem path
};

// IPC channel names are `db-` + the kebab-cased method name for all but two
// methods, which were named before the convention settled.
const CHANNEL_OVERRIDES = {
  isDatabaseAvailable: 'db-is-available',
  getDatabasePath: 'db-get-path',
};

function channelForMethod(method) {
  if (CHANNEL_OVERRIDES[method]) return CHANNEL_OVERRIDES[method];
  return 'db-' + method.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

const METHOD_BY_CHANNEL = Object.keys(DB_METHODS).reduce((index, method) => {
  index[channelForMethod(method)] = method;
  return index;
}, {});

/** The database method a `db-*` IPC channel maps to, or null if unregistered. */
function methodForChannel(channel) {
  return Object.prototype.hasOwnProperty.call(METHOD_BY_CHANNEL, channel)
    ? METHOD_BY_CHANNEL[channel]
    : null;
}

/** Does this role hold this permission? `all` is the admin superpower. */
function roleHas(role, permission) {
  const held = ROLE_PERMISSIONS[role] || [];
  if (held.includes('all')) return true;
  return permission === null || permission === undefined ? true : held.includes(permission);
}

/** The entry for a method name, or null if it is not callable at all. */
function methodSpec(method) {
  if (typeof method !== 'string') return null;
  if (!Object.prototype.hasOwnProperty.call(DB_METHODS, method)) return null;
  return DB_METHODS[method];
}

/**
 * Decide whether a caller may invoke a method.
 * @param {object|null} session  { userId, role }, or null when not signed in
 * @param {string} method
 * @param {Array} args           used only for selfOnly checks
 * @returns {{ok: true, spec: object} | {ok: false, status: number, error: string}}
 */
function authorise(session, method, args = []) {
  const spec = methodSpec(method);
  if (!spec) return { ok: false, status: 404, error: `Unknown method: ${method}` };
  if (spec.preAuth) return { ok: true, spec };
  if (!session) return { ok: false, status: 401, error: 'Authentication required' };

  if (spec.selfOnly) {
    const targetsSelf = Number(args[0]) === Number(session.userId);
    if (targetsSelf) return { ok: true, spec };
  }
  if (!roleHas(session.role, spec.perm ?? null)) {
    return { ok: false, status: 403, error: 'Not permitted' };
  }
  return { ok: true, spec };
}

module.exports = {
  ROLE_PERMISSIONS,
  channelForMethod,
  methodForChannel,
  DB_METHODS,
  roleHas,
  methodSpec,
  authorise,
};
