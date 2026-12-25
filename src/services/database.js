/**
 * Database service for renderer process
 * Uses IPC to communicate with main process for SQLite operations
 * Falls back to in-memory storage when not in Electron environment
 */

// Browser mode: create HTTP API bridge if not running in Electron.
// The server requires a bearer token on every call, so this shim owns the
// token and presents the same surface AuthContext uses in the desktop app.
const TOKEN_KEY = 'dentcare_token';

if (typeof window !== 'undefined' && !window.electronAPI) {
  // Map preload.js method names to actual database-main.js function names
  const DB_METHOD_MAP = {
    isAvailable: 'isDatabaseAvailable',
    getPath: 'getDatabasePath',
  };

  // A device told to stay signed in keeps its pass in localStorage, which
  // survives closing the browser; otherwise sessionStorage, which does not.
  const getToken = () => {
    try {
      return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  };
  const setToken = (token, remember) => {
    try {
      sessionStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(TOKEN_KEY);
      if (!token) return;
      (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
    } catch {
      /* private mode; the session lasts as long as the page */
    }
  };

  const authHeaders = () => {
    const token = getToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  // A rejected token means the session is over. Drop it and let the app react
  // rather than leaving the user staring at failures.
  const handleUnauthorized = () => {
    setToken(null);
    window.dispatchEvent(new CustomEvent('session-expired'));
  };

  const login = async (username, password, remember) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, remember: Boolean(remember) }),
    });
    if (res.status === 401) return null; // wrong credentials
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || `Sign-in failed (${res.status})`);
    }
    const data = await res.json();
    setToken(data.token, remember);
    window.dispatchEvent(new CustomEvent('session-started'));
    return data.user;
  };

  window.electronAPI = {
    database: new Proxy(
      {},
      {
        get(target, method) {
          // Don't trap Symbols or 'then' (prevents Proxy from appearing as a thenable)
          if (typeof method === 'symbol' || method === 'then' || method === 'toJSON') {
            return undefined;
          }
          // Sign-in has its own throttled route and issues the token.
          if (method === 'authenticateUser') {
            return (username, password, remember) => login(username, password, remember);
          }
          const serverMethod = DB_METHOD_MAP[method] || method;
          return async (...args) => {
            const res = await fetch(`/api/db/${serverMethod}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...authHeaders() },
              body: JSON.stringify({ args }),
            });
            if (res.status === 401) {
              handleUnauthorized();
              throw new Error('Your session has expired. Please sign in again.');
            }
            if (!res.ok) {
              const body = await res.json().catch(() => ({}));
              throw new Error(body.error || `API error: ${res.status}`);
            }
            const data = await res.json();
            if (data.error) throw new Error(data.error);
            return data.result;
          };
        },
      }
    ),
    // Mirrors the desktop app's session API so AuthContext needs no branching.
    getSession: async () => {
      if (!getToken()) return null;
      const res = await fetch('/api/auth/session', { headers: authHeaders() });
      if (!res.ok) {
        setToken(null);
        return null;
      }
      const data = await res.json();
      return data.user || null;
    },
    clearSession: async () => {
      const headers = authHeaders();
      setToken(null);
      try {
        await fetch('/api/auth/logout', { method: 'POST', headers });
      } catch {
        /* signing out locally is what matters */
      }
    },
    getAuthToken: getToken,
    getDataPath: () => '',
    getAppVersion: () => Promise.resolve('network'),
    reminders: {
      getSettings: () => Promise.resolve({ enabled: false, reminderMinutes: 15 }),
      setSettings: () => Promise.resolve(),
      testNotification: () =>
        Promise.resolve({ success: false, message: 'Not available in browser' }),
    },
  };
}

// ============================================
// Real-time data sync listeners
// ============================================

// Browser mode: connect to the SSE endpoint for live updates from the server.
//
// This used to be guarded by `!window.electronAPI`, but the block above had
// already assigned it, so the condition was never true and browser clients
// never received live updates at all. It also has to run after sign-in now,
// because the stream requires a token.
if (typeof window !== 'undefined' && window.electronAPI?.getAuthToken) {
  let evtSource = null;
  let sseDebounce = null;

  const connectEventStream = () => {
    const token = window.electronAPI.getAuthToken();
    if (!token) return;
    try {
      if (evtSource) evtSource.close();
      // EventSource cannot set headers, so the token travels as a query param.
      evtSource = new EventSource(`/api/events?token=${encodeURIComponent(token)}`);
      evtSource.onmessage = () => {
        if (sseDebounce) return;
        sseDebounce = setTimeout(() => {
          sseDebounce = null;
          window.dispatchEvent(new CustomEvent('db-changed'));
        }, 500);
      };
    } catch {
      // SSE not available — the app still works, just without live updates
    }
  };

  window.addEventListener('session-started', connectEventStream);
  window.addEventListener('session-expired', () => {
    if (evtSource) evtSource.close();
    evtSource = null;
  });
  connectEventStream(); // a reload with a still-valid token
}

// Electron mode: listen for IPC 'data-changed' events. Main sends one after
// every successful write, whether it came from this window or from a browser
// on the LAN.
//
// Debounced for the same reason as the SSE stream above: one of these arrives
// per write, so importing two hundred patients would otherwise reload every
// listening screen two hundred times. Short enough that a single write still
// feels immediate.
if (typeof window !== 'undefined' && window.electronAPI?.onDataChanged) {
  let pending = null;
  window.electronAPI.onDataChanged(() => {
    if (pending) return;
    pending = setTimeout(() => {
      pending = null;
      window.dispatchEvent(new CustomEvent('db-changed'));
    }, 150);
  });
}

// ============================================
// Write failure reporting
// ============================================

// The writes below handle their own failures rather than rejecting, because
// most callers do not wrap them in a try. They used to end in
// `.catch(() => {})`, which meant a failed write — a refused permission, a bad
// parameter, a locked database — left the UI showing success while nothing
// reached SQLite. That is how the patient insurance, tags, last-visit and
// photo bugs went unnoticed for several releases.
//
// Failures now surface: logged to the console, written to the app log, and
// raised as 'db-write-failed' for WriteFailureToasts to show the user.
// Repeats of the same failure are collapsed so a failing bulk action produces
// one toast rather than fifty.
//
// Each write also hands back its promise, so a caller that reloads a list
// afterwards can wait for the write to land first. They used not to, and a
// screen that saved and then re-read on the next line read the database before
// the write arrived — the change was missing until something else reloaded.
// Callers that ignore the return value are unaffected.
const recentFailures = new Map();
const FAILURE_REPEAT_MS = 3000;

const shouldReport = (key) => {
  const now = Date.now();
  const last = recentFailures.get(key);
  if (last && now - last < FAILURE_REPEAT_MS) return false;
  recentFailures.set(key, now);
  return true;
};

const logFailure = (operation, message) => {
  console.error(`[database] ${operation} failed: ${message}`);
  try {
    window.electronAPI?.log?.error?.(`[renderer] ${operation} failed: ${message}`);
  } catch {
    /* logging must never itself throw */
  }
};

/** A write that did not reach the database. The user is told. */
export const reportWriteFailure = (operation, error) => {
  const message = error?.message || String(error);
  if (!shouldReport(`w:${operation}:${message}`)) return;
  logFailure(operation, message);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('db-write-failed', { detail: { operation, message } }));
  }
};

// A refusal is the app working: the screen already hides what a role may not
// see. An expired session has its own message.
const EXPECTED_READ_REFUSAL = /not permitted|authentication required|session has expired/i;

/**
 * A read that failed. The caller falls back to an empty list, which on screen
 * is indistinguishable from "there is nothing here" — so the user is told that
 * what they are looking at is not the whole picture.
 */
export const reportReadFailure = (operation, error) => {
  const message = error?.message || String(error);
  if (!shouldReport(`r:${operation}:${message}`)) return;
  logFailure(operation, message);
  if (typeof window !== 'undefined' && !EXPECTED_READ_REFUSAL.test(message)) {
    window.dispatchEvent(new CustomEvent('db-read-failed', { detail: { operation, message } }));
  }
};

// ============================================
// IPC availability
// ============================================
//
// These three were declared alongside the renderer's in-memory shadow store.
// When the shadow store was deleted (ARCH-1) they went with it, but the 129
// call sites that guard on them stayed — so every function in this file threw
// `ReferenceError: ipcDbAvailable is not defined` on its first line. Nothing
// caught it: the file carried an `eslint-disable no-undef` header, and every
// test that touches this module replaces it with `jest.mock`.

// Whether this renderer can reach the database at all. In browser mode the
// HTTP shim above installs `window.electronAPI` before this runs, so the same
// check covers both modes.
const hasIPC = typeof window !== 'undefined' && window.electronAPI?.database;

// null = not yet checked. The guards below read `!== false`, so an unfinished
// check behaves as available rather than blocking the first render.
let ipcDbAvailable = null;

// Ids arrive from SQLite as numbers but from form state and route params as
// strings; every call that takes an id normalises through this.
const toNumber = (value) => {
  if (typeof value === 'string') {
    const parsed = parseInt(value, 10);
    return Number.isNaN(parsed) ? value : parsed;
  }
  return value;
};

const initDbCheck = async () => {
  if (ipcDbAvailable !== null) return ipcDbAvailable;
  if (!hasIPC) {
    ipcDbAvailable = false;
    return false;
  }
  try {
    ipcDbAvailable = await window.electronAPI.database.isAvailable();
  } catch {
    ipcDbAvailable = false;
  }
  return ipcDbAvailable;
};

// Start the check immediately.
initDbCheck();

export const archivePatient = async (id) => {
  if (!hasIPC || ipcDbAvailable === false) return { archived: false };
  try {
    const result = await window.electronAPI.database.archivePatient(toNumber(id));
    window.dispatchEvent(new CustomEvent('db-changed'));
    return result;
  } catch (e) {
    reportWriteFailure('archivePatient', e);
    throw e;
  }
};

export const deletePatientPermanently = async (id) => {
  if (!hasIPC || ipcDbAvailable === false) return { deleted: false };
  try {
    const result = await window.electronAPI.database.deletePatient(toNumber(id));
    window.dispatchEvent(new CustomEvent('db-changed'));
    return result;
  } catch (e) {
    reportWriteFailure('deletePatient', e);
    throw e;
  }
};

export const isDatabaseAvailable = () => {
  // If we haven't checked yet but have IPC, assume it's available
  // The actual check happens asynchronously
  if (ipcDbAvailable === null && hasIPC) {
    return true; // Optimistic - will be corrected on first async operation
  }
  return ipcDbAvailable === true;
};

export const getDatabasePath = () => {
  if (!hasIPC) {
    return 'In-Memory (temporary)';
  }
  // Return a placeholder - actual path is fetched asynchronously
  return window.electronAPI.getDataPath
    ? window.electronAPI.getDataPath() + '/database.db'
    : 'SQLite Database';
};

// Async version for accurate path
export const getDatabasePathAsync = async () => {
  if (!hasIPC) {
    return 'In-Memory (temporary)';
  }
  try {
    return await window.electronAPI.database.getPath();
  } catch {
    return 'Unknown';
  }
};

// ============================================
// Patient Functions
// ============================================

export const generatePatientCodeAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const code = await window.electronAPI.database.generatePatientCode();
      if (code) return code;
    } catch {
      // Fall through to memory store
    }
  }
  return [];
};

export const getPatientsAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const patients = await window.electronAPI.database.getPatients();
      if (patients) {
        return patients;
      }
    } catch {
      // Fall through to memory store
    }
  }
  return [];
};

export const getPatientByIdAsync = async (id) => {
  const patientId = toNumber(id);
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const patient = await window.electronAPI.database.getPatientById(patientId);
      if (patient) return patient;
    } catch {
      // Fall through to memory store
    }
  }
  return null;
};

export const addPatientAsync = async (patient) => {
  // Use async code generation for accurate code when using IPC
  const patientCode = patient.patient_code || (await generatePatientCodeAsync());
  const newPatient = { ...patient, patient_code: patientCode };

  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const id = await window.electronAPI.database.addPatient(newPatient);
      if (id) {
        return id;
      }
    } catch (e) {
      reportWriteFailure('addPatient', e);
      throw e;
    }
  }

  throw new Error('Patient could not be saved: the database is unavailable.');
};

export const updatePatient = (id, updates) => {
  const patientId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .updatePatient(patientId, updates)
      .catch((e) => reportWriteFailure('updatePatient', e));
  }
};

export const restorePatient = async (id) => {
  if (!hasIPC || ipcDbAvailable === false) return { restored: false };
  try {
    const result = await window.electronAPI.database.restorePatient(toNumber(id));
    window.dispatchEvent(new CustomEvent('db-changed'));
    return result;
  } catch (e) {
    reportWriteFailure('restorePatient', e);
    throw e;
  }
};

export const getArchivedPatientsAsync = async () => {
  if (!hasIPC || ipcDbAvailable === false) return [];
  try {
    return await window.electronAPI.database.getArchivedPatients();
  } catch (e) {
    reportReadFailure('getArchivedPatients', e);
    return [];
  }
};

/** Permanent, irreversible removal. Reachable only from the archive. */
export const deletePatient = (id) => {
  const patientId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .deletePatient(patientId)
      .catch((e) => reportWriteFailure('deletePatient', e));
  }
};

export const getDentalChartAsync = async (patientId) => {
  const id = toNumber(patientId);
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const chart = await window.electronAPI.database.getDentalChart(id);
      if (chart) {
        return chart;
      }
    } catch {
      // Fall through to memory store
    }
  }
  return null;
};

// Batch query - get all dental charts (for backup)
export const getAllDentalChartsAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const charts = await window.electronAPI.database.getAllDentalCharts();
      if (charts) return charts;
    } catch {
      // Fall through to memory store
    }
  }
  // Convert Map to array format
  const charts = [];
  return charts;
};

export const upsertDentalChart = (patientId, chartData) => {
  const id = toNumber(patientId);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .upsertDentalChart(id, chartData)
      .catch((e) => reportWriteFailure('upsertDentalChart', e));
  }
};

export const getTreatmentPlans = (patientId) => {
  const id = toNumber(patientId);
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .getTreatmentPlans(id)
      .then((plans) => {
        if (plans) {
          // Update memory store with IPC results
        }
      })
      .catch((e) => reportReadFailure('getTreatmentPlans', e));
  }
};

export const getTreatmentPlansAsync = async (patientId) => {
  const id = toNumber(patientId);
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const plans = await window.electronAPI.database.getTreatmentPlans(id);
      if (plans) return plans;
    } catch {
      // Fall through to memory store
    }
  }
  return [];
};

// Batch query - get all treatment plans (for backup)
export const getAllTreatmentPlansAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const plans = await window.electronAPI.database.getAllTreatmentPlans();
      if (plans) return plans;
    } catch {
      // Fall through to memory store
    }
  }
  return [];
};

export const addTreatmentPlan = (patientId, plan) => {
  const id = toNumber(patientId);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .addTreatmentPlan(id, plan)
      .catch((e) => reportWriteFailure('addTreatmentPlan', e));
  }
};

export const updateTreatmentPlan = (id, plan) => {
  const planId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .updateTreatmentPlan(planId, plan)
      .catch((e) => reportWriteFailure('updateTreatmentPlan', e));
  }
};

export const deleteTreatmentPlan = (id) => {
  const planId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .deleteTreatmentPlan(planId)
      .catch((e) => reportWriteFailure('deleteTreatmentPlan', e));
  }
};

export const getPrescriptionsAsync = async (patientId) => {
  const id = toNumber(patientId);
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const prescriptions = await window.electronAPI.database.getPrescriptions(id);
      if (prescriptions) return prescriptions;
    } catch (e) {
      reportReadFailure('getPrescriptions', e);
    }
  }
  return [];
};

// Batch query - get all prescriptions (for backup)
export const getAllPrescriptionsAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const prescriptions = await window.electronAPI.database.getAllPrescriptions();
      if (prescriptions) return prescriptions;
    } catch {
      // Fall through to memory store
    }
  }
  return [];
};

export const addPrescription = (patientId, prescription) => {
  const id = toNumber(patientId);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .addPrescription(id, prescription)
      .catch((e) => reportWriteFailure('addPrescription', e));
  }
};

export const updatePrescription = (id, prescription) => {
  const prescriptionId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .updatePrescription(prescriptionId, prescription)
      .catch((e) => reportWriteFailure('updatePrescription', e));
  }
};

export const deletePrescription = (id) => {
  const prescriptionId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .deletePrescription(prescriptionId)
      .catch((e) => reportWriteFailure('deletePrescription', e));
  }
};

export const getBillingItemsAsync = async (patientId) => {
  const id = toNumber(patientId);
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const items = await window.electronAPI.database.getBillingItems(id);
      if (items) return items;
    } catch (e) {
      reportReadFailure('getBillingItems', e);
    }
  }
  return [];
};

export const addBillingItem = (patientId, item) => {
  const id = toNumber(patientId);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .addBillingItem(id, item)
      .catch((e) => reportWriteFailure('addBillingItem', e));
  }
  window.dispatchEvent(new CustomEvent('db-changed'));
};

export const addBillingItemAsync = async (patientId, item) => {
  const id = toNumber(patientId);

  let newId = null;
  if (hasIPC && ipcDbAvailable !== false) {
    newId = await window.electronAPI.database.addBillingItem(id, item);
  }

  window.dispatchEvent(new CustomEvent('db-changed'));
  return newId;
};

/**
 * Record a payment: how much, when it arrived, and how it was taken.
 * Replaces adding to a running total, so revenue can be dated properly and a
 * duplicate submission is visible rather than silently doubling the figure.
 */
export const recordPayment = async (billingId, payment) => {
  if (!hasIPC || ipcDbAvailable === false) return null;
  try {
    const result = await window.electronAPI.database.recordPayment(toNumber(billingId), payment);
    window.dispatchEvent(new CustomEvent('db-changed'));
    return result;
  } catch (e) {
    reportWriteFailure('recordPayment', e);
    throw e;
  }
};

export const getPaymentsAsync = async (billingId) => {
  if (!hasIPC || ipcDbAvailable === false) return [];
  try {
    return await window.electronAPI.database.getPayments(toNumber(billingId));
  } catch (e) {
    reportReadFailure('getPayments', e);
    return [];
  }
};

export const getPaymentsByPatientAsync = async (patientId) => {
  if (!hasIPC || ipcDbAvailable === false) return [];
  try {
    return await window.electronAPI.database.getPaymentsByPatient(toNumber(patientId));
  } catch (e) {
    reportReadFailure('getPaymentsByPatient', e);
    return [];
  }
};

/**
 * Remove a payment that should not have been taken. The bill's paid total and
 * status are recalculated from what is left, and an instalment that this
 * payment settled goes back to pending.
 */
export const deletePaymentAsync = async (id) => {
  if (!hasIPC || ipcDbAvailable === false) return null;
  try {
    const result = await window.electronAPI.database.deletePayment(toNumber(id));
    window.dispatchEvent(new CustomEvent('db-changed'));
    return result;
  } catch (e) {
    reportWriteFailure('deletePayment', e);
    throw e;
  }
};

/**
 * The number to print on an invoice or receipt.
 *
 * Allocated once per document and kept, so asking again for the same invoice —
 * a patient who lost theirs, a reprint for the accountant — returns the number
 * it already carries rather than inventing a second one for the same work.
 *
 * Returns null when the database is unreachable. Callers print an unnumbered
 * document rather than refusing to print: a reception desk with a patient
 * waiting needs the paper more than it needs the reference.
 */
export const issueDocumentNumberAsync = async (doc) => {
  if (!hasIPC || ipcDbAvailable === false) return null;
  try {
    return await window.electronAPI.database.issueDocumentNumber(doc);
  } catch (e) {
    reportWriteFailure('issueDocumentNumber', e);
    return null;
  }
};

export const getIssuedDocumentsAsync = async (patientId) => {
  if (!hasIPC || ipcDbAvailable === false) return [];
  try {
    return await window.electronAPI.database.getIssuedDocuments(toNumber(patientId));
  } catch (e) {
    reportReadFailure('getIssuedDocuments', e);
    return [];
  }
};

/**
 * What the clinic billed in a period, by procedure.
 *
 * Reports worked this out from treatment-plan estimates, which is a different
 * number from what was charged and reconciled with nothing. This reads the
 * charges themselves.
 */
export const getProductionByProcedureAsync = async (range = {}) => {
  if (!hasIPC || ipcDbAvailable === false) return [];
  try {
    return await window.electronAPI.database.getProductionByProcedure(range);
  } catch (e) {
    reportReadFailure('getProductionByProcedure', e);
    return [];
  }
};

/** Completed work that never produced a charge. */
export const getUnbilledTreatmentsAsync = async (range = {}) => {
  if (!hasIPC || ipcDbAvailable === false) return [];
  try {
    return await window.electronAPI.database.getUnbilledTreatments(range);
  } catch (e) {
    reportReadFailure('getUnbilledTreatments', e);
    return [];
  }
};

/**
 * Charges already raised against a treatment step.
 *
 * Returns [] when the database is unreachable, which the caller must read as
 * "cannot tell" rather than "not billed" — see the double-charge guard in
 * TreatmentPlan.js.
 */
export const getBillingForTreatmentAsync = async (treatmentPlanId) => {
  if (!hasIPC || ipcDbAvailable === false) return [];
  try {
    return await window.electronAPI.database.getBillingForTreatment(toNumber(treatmentPlanId));
  } catch (e) {
    reportReadFailure('getBillingForTreatment', e);
    return [];
  }
};

/**
 * Money in and money out, month by month — the figures behind the
 * Profitability tab and the trend chart.
 */
/**
 * A single stored setting.
 *
 * Several screens reach through `window.electronAPI.database.getSetting`
 * directly; new callers should come through here so a failure is reported the
 * same way as every other read instead of throwing into a component.
 */
export const getSettingAsync = async (key) => {
  if (!hasIPC || ipcDbAvailable === false) return null;
  try {
    return await window.electronAPI.database.getSetting(key);
  } catch (e) {
    reportReadFailure('getSetting', e);
    return null;
  }
};

export const setSettingAsync = async (key, value) => {
  if (!hasIPC || ipcDbAvailable === false) return null;
  try {
    return await window.electronAPI.database.setSetting(key, value);
  } catch (e) {
    reportWriteFailure('setSetting', e);
    throw e;
  }
};

export const getProcedureTemplateCountAsync = async () => {
  if (!hasIPC || ipcDbAvailable === false) return 0;
  try {
    return (await window.electronAPI.database.getProcedureTemplateCount()) || 0;
  } catch (e) {
    reportReadFailure('getProcedureTemplateCount', e);
    return 0;
  }
};

/**
 * The Dashboard's activity feed, already limited by the database.
 *
 * The Dashboard used to load every appointment and every charge in the clinic
 * to show eight rows.
 */
/**
 * Patients who attended once and stopped, with nothing booked since.
 *
 * Recall catches people who are still engaged; nobody was catching the ones who
 * drifted off, and those are the ones worth a phone call.
 */
export const getLapsedPatientsAsync = async (months = 12) => {
  if (!hasIPC || ipcDbAvailable === false) return [];
  try {
    return await window.electronAPI.database.getLapsedPatients(months);
  } catch (e) {
    reportReadFailure('getLapsedPatients', e);
    return [];
  }
};

/**
 * Payments that arrived in a date range, as rows rather than a total.
 *
 * Refunds come back too, carrying `kind` and a negative `signed_amount`: a day
 * sheet that quietly omits a refund will not reconcile against the drawer.
 */
export const getPaymentsInRangeAsync = async (range = {}) => {
  if (!hasIPC || ipcDbAvailable === false) return [];
  try {
    return (await window.electronAPI.database.getPaymentsInRange(range)) || [];
  } catch (e) {
    reportReadFailure('getPaymentsInRange', e);
    return [];
  }
};

export const getRecentActivityAsync = async (limit = 10) => {
  const empty = { appointments: [], payments: [], patients: [] };
  if (!hasIPC || ipcDbAvailable === false) return empty;
  try {
    return (await window.electronAPI.database.getRecentActivity(limit)) || empty;
  } catch (e) {
    reportReadFailure('getRecentActivity', e);
    return empty;
  }
};

export const getMonthlyFinancialsAsync = async (range = {}) => {
  if (!hasIPC || ipcDbAvailable === false) return [];
  try {
    return await window.electronAPI.database.getMonthlyFinancials(range);
  } catch (e) {
    reportReadFailure('getMonthlyFinancials', e);
    return [];
  }
};

/** Expenses that look like they duplicate the lab costs on the requests. */
export const getLabExpenseOverlapAsync = async (range = {}) => {
  if (!hasIPC || ipcDbAvailable === false) return { count: 0, total: 0 };
  try {
    return await window.electronAPI.database.getLabExpenseOverlap(range);
  } catch (e) {
    reportReadFailure('getLabExpenseOverlap', e);
    return { count: 0, total: 0 };
  }
};

export const getInsurersAsync = async (includeInactive = false) => {
  if (!hasIPC || ipcDbAvailable === false) return [];
  try {
    return (await window.electronAPI.database.getInsurers(includeInactive)) || [];
  } catch (e) {
    reportReadFailure('getInsurers', e);
    return [];
  }
};

export const addInsurerAsync = async (insurer) => {
  if (!hasIPC || ipcDbAvailable === false) return null;
  try {
    const id = await window.electronAPI.database.addInsurer(insurer);
    window.dispatchEvent(new CustomEvent('db-changed'));
    return id;
  } catch (e) {
    reportWriteFailure('addInsurer', e);
    throw e;
  }
};

export const updateInsurerAsync = async (id, insurer) => {
  if (!hasIPC || ipcDbAvailable === false) return null;
  try {
    const result = await window.electronAPI.database.updateInsurer(toNumber(id), insurer);
    window.dispatchEvent(new CustomEvent('db-changed'));
    return result;
  } catch (e) {
    reportWriteFailure('updateInsurer', e);
    throw e;
  }
};

export const deleteInsurerAsync = async (id) => {
  if (!hasIPC || ipcDbAvailable === false) return null;
  try {
    const result = await window.electronAPI.database.deleteInsurer(toNumber(id));
    window.dispatchEvent(new CustomEvent('db-changed'));
    return result;
  } catch (e) {
    reportWriteFailure('deleteInsurer', e);
    throw e;
  }
};

/** What each insurer has been billed, has paid and still owes. */
export const getInsurerTotalsAsync = async (range = {}) => {
  if (!hasIPC || ipcDbAvailable === false) return [];
  try {
    return (await window.electronAPI.database.getInsurerTotals(range)) || [];
  } catch (e) {
    reportReadFailure('getInsurerTotals', e);
    return [];
  }
};

/**
 * Give money back. The payment stays on the record and the refund sits beside
 * it — removing the payment instead would say it never happened.
 */
export const refundPaymentAsync = async (paymentId, refund = {}) => {
  if (!hasIPC || ipcDbAvailable === false) return null;
  try {
    const result = await window.electronAPI.database.refundPayment(toNumber(paymentId), refund);
    window.dispatchEvent(new CustomEvent('db-changed'));
    return result;
  } catch (e) {
    reportWriteFailure('refundPayment', e);
    throw e;
  }
};

export const refundableAmountAsync = async (paymentId) => {
  if (!hasIPC || ipcDbAvailable === false) return 0;
  try {
    return (await window.electronAPI.database.refundableAmount(toNumber(paymentId))) || 0;
  } catch (e) {
    reportReadFailure('refundableAmount', e);
    return 0;
  }
};

/** Cancel a charge. It stops counting but stays on the record. */
export const voidBillingItemAsync = async (id, options = {}) => {
  if (!hasIPC || ipcDbAvailable === false) return null;
  try {
    const result = await window.electronAPI.database.voidBillingItem(toNumber(id), options);
    window.dispatchEvent(new CustomEvent('db-changed'));
    return result;
  } catch (e) {
    reportWriteFailure('voidBillingItem', e);
    throw e;
  }
};

export const unvoidBillingItemAsync = async (id) => {
  if (!hasIPC || ipcDbAvailable === false) return null;
  try {
    const result = await window.electronAPI.database.unvoidBillingItem(toNumber(id));
    window.dispatchEvent(new CustomEvent('db-changed'));
    return result;
  } catch (e) {
    reportWriteFailure('unvoidBillingItem', e);
    throw e;
  }
};

export const getVoidedBillingItemsAsync = async (patientId) => {
  if (!hasIPC || ipcDbAvailable === false) return [];
  try {
    return (await window.electronAPI.database.getVoidedBillingItems(toNumber(patientId))) || [];
  } catch (e) {
    reportReadFailure('getVoidedBillingItems', e);
    return [];
  }
};

/** Move a lab request along. The date of that step is stamped for you. */
export const setLabRequestStatusAsync = async (id, status, when = null) => {
  if (!hasIPC || ipcDbAvailable === false) return null;
  try {
    const row = await window.electronAPI.database.setLabRequestStatus(toNumber(id), status, when);
    window.dispatchEvent(new CustomEvent('db-changed'));
    return row;
  } catch (e) {
    reportWriteFailure('setLabRequestStatus', e);
    throw e;
  }
};

export const getLabPricesAsync = async (labId) => {
  if (!hasIPC || ipcDbAvailable === false) return [];
  try {
    return (await window.electronAPI.database.getLabPrices(toNumber(labId))) || [];
  } catch (e) {
    reportReadFailure('getLabPrices', e);
    return [];
  }
};

/** What this lab charges for this work, or null if they have not said. */
export const getLabPriceAsync = async (labId, requestType) => {
  if (!hasIPC || ipcDbAvailable === false) return null;
  try {
    return await window.electronAPI.database.getLabPrice(toNumber(labId), requestType);
  } catch (e) {
    reportReadFailure('getLabPrice', e);
    return null;
  }
};

export const setLabPriceAsync = async (labId, requestType, price) => {
  if (!hasIPC || ipcDbAvailable === false) return null;
  try {
    const id = await window.electronAPI.database.setLabPrice(toNumber(labId), requestType, price);
    window.dispatchEvent(new CustomEvent('db-changed'));
    return id;
  } catch (e) {
    reportWriteFailure('setLabPrice', e);
    throw e;
  }
};

export const deleteLabPriceAsync = async (id) => {
  if (!hasIPC || ipcDbAvailable === false) return null;
  try {
    const result = await window.electronAPI.database.deleteLabPrice(toNumber(id));
    window.dispatchEvent(new CustomEvent('db-changed'));
    return result;
  } catch (e) {
    reportWriteFailure('deleteLabPrice', e);
    throw e;
  }
};

/**
 * The day's chasing list: booked, not confirmed, still coming — with the phone
 * number and the last attempt attached, so the desk works one list instead of
 * opening each patient to find a number.
 */
export const getAppointmentsToConfirmAsync = async (date = null) => {
  if (!hasIPC || ipcDbAvailable === false) return [];
  try {
    return (await window.electronAPI.database.getAppointmentsToConfirm?.(date)) || [];
  } catch (e) {
    reportReadFailure('getAppointmentsToConfirm', e);
    return [];
  }
};

export const countAppointmentsToConfirmAsync = async (date = null) => {
  if (!hasIPC || ipcDbAvailable === false) return 0;
  try {
    return (await window.electronAPI.database.countAppointmentsToConfirm?.(date)) || 0;
  } catch (e) {
    reportReadFailure('countAppointmentsToConfirm', e);
    return 0;
  }
};

export const getContactLogAsync = async (appointmentId) => {
  if (!hasIPC || ipcDbAvailable === false) return [];
  try {
    return (await window.electronAPI.database.getContactLog?.(toNumber(appointmentId))) || [];
  } catch (e) {
    reportReadFailure('getContactLog', e);
    return [];
  }
};

export const getContactLogByPatientAsync = async (patientId, limit = 50) => {
  if (!hasIPC || ipcDbAvailable === false) return [];
  try {
    return (
      (await window.electronAPI.database.getContactLogByPatient?.(toNumber(patientId), limit)) || []
    );
  } catch (e) {
    reportReadFailure('getContactLogByPatient', e);
    return [];
  }
};

/** Record one attempt to reach a patient. 'confirmed' also confirms the booking. */
export const addContactLogAsync = async (entry) => {
  if (!hasIPC || ipcDbAvailable === false) return null;
  try {
    const result = await window.electronAPI.database.addContactLog(entry);
    window.dispatchEvent(new CustomEvent('db-changed'));
    return result;
  } catch (e) {
    reportWriteFailure('addContactLog', e);
    throw e;
  }
};

/** Mark an instalment paid and take the money against the plan's charge. */
export const payInstallmentAsync = async (id, payment = {}) => {
  if (!hasIPC || ipcDbAvailable === false) return null;
  try {
    const result = await window.electronAPI.database.payInstallment(toNumber(id), payment);
    window.dispatchEvent(new CustomEvent('db-changed'));
    return result;
  } catch (e) {
    reportWriteFailure('payInstallment', e);
    throw e;
  }
};

export const unpayInstallmentAsync = async (id) => {
  if (!hasIPC || ipcDbAvailable === false) return null;
  try {
    const result = await window.electronAPI.database.unpayInstallment(toNumber(id));
    window.dispatchEvent(new CustomEvent('db-changed'));
    return result;
  } catch (e) {
    reportWriteFailure('unpayInstallment', e);
    throw e;
  }
};

export const getRevenueByDateAsync = async (range) => {
  if (!hasIPC || ipcDbAvailable === false) return [];
  try {
    return await window.electronAPI.database.getRevenueByDate(range);
  } catch (e) {
    reportReadFailure('getRevenueByDate', e);
    return [];
  }
};

const EMPTY_BREAKDOWN = { byMethod: [], byPayer: { patient: 0, insurer: 0 }, total: 0 };

export const getPaymentBreakdownAsync = async (range) => {
  if (!hasIPC || ipcDbAvailable === false) return EMPTY_BREAKDOWN;
  try {
    return (await window.electronAPI.database.getPaymentBreakdown(range)) || EMPTY_BREAKDOWN;
  } catch (e) {
    reportReadFailure('getPaymentBreakdown', e);
    return EMPTY_BREAKDOWN;
  }
};

export const updateBillingStatus = (id, status, paidAmount = null) => {
  const billingId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .updateBillingStatus(billingId, status, paidAmount)
      .catch((e) => reportWriteFailure('updateBillingStatus', e));
  }
  window.dispatchEvent(new CustomEvent('db-changed'));
};

export const updateBillingItem = (id, updates) => {
  const billingId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .updateBillingItem(billingId, updates)
      .catch((e) => reportWriteFailure('updateBillingItem', e));
  }
  window.dispatchEvent(new CustomEvent('db-changed'));
};

export const updateBillingItemAsync = async (id, updates) => {
  const billingId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    await window.electronAPI.database.updateBillingItem(billingId, updates);
  }

  window.dispatchEvent(new CustomEvent('db-changed'));
};

export const deleteBillingItem = (id) => {
  const billingId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .deleteBillingItem(billingId)
      .catch((e) => reportWriteFailure('deleteBillingItem', e));
  }
  window.dispatchEvent(new CustomEvent('db-changed'));
};

export const getPatientImagesAsync = async (patientId) => {
  const id = toNumber(patientId);
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const images = await window.electronAPI.database.getPatientImages(id);
      if (images) {
        return images;
      }
    } catch (e) {
      reportReadFailure('getPatientImages', e);
    }
  }
  return [];
};

// Batch query - get all patient images (for backup)
export const getAllPatientImagesAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const images = await window.electronAPI.database.getAllPatientImages();
      if (images) return images;
    } catch {
      // Fall through to memory store
    }
  }
  return [];
};

export const addPatientImage = (patientId, image) => {
  const id = toNumber(patientId);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .addPatientImage(id, image)
      .catch((e) => reportWriteFailure('addPatientImage', e));
  }
};

/** Rename an image, or move it to another category. */
export const updatePatientImage = (id, updates) => {
  const imageId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .updatePatientImage(imageId, updates)
      .catch((e) => reportWriteFailure('updatePatientImage', e));
  }
};

export const deletePatientImage = (id) => {
  const imageId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .deletePatientImage(imageId)
      .catch((e) => reportWriteFailure('deletePatientImage', e));
  }
};

export const getAppointmentsAsync = async (date = null) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const appointments = await window.electronAPI.database.getAppointments(date);
      if (appointments) return appointments;
    } catch (e) {
      reportReadFailure('getAppointments', e);
    }
  }

  if (date) {
    return [];
  }
  return [];
};

export const addAppointmentSeriesAsync = async (appointments) => {
  if (!hasIPC || ipcDbAvailable === false) return { created: [] };
  return window.electronAPI.database.addAppointmentSeries(appointments);
};

export const addAppointmentAsync = async (appointment) => {
  const patientId = toNumber(appointment.patient_id);
  const newAppointment = {
    ...appointment,
    patient_id: patientId,
    created_at: new Date().toISOString(),
  };

  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const id = await window.electronAPI.database.addAppointment(newAppointment);
      if (id) {
        return id;
      }
    } catch (e) {
      reportWriteFailure('addAppointment', e);
      throw e;
    }
  }

  throw new Error('Appointment could not be saved: the database is unavailable.');
};

export const updateAppointment = (id, updates) => {
  const appointmentId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .updateAppointment(appointmentId, updates)
      .catch((e) => reportWriteFailure('updateAppointment', e));
  }
};

export const deleteAppointment = (id) => {
  const appointmentId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .deleteAppointment(appointmentId)
      .catch((e) => reportWriteFailure('deleteAppointment', e));
  }
};

export const updateAppointmentAsync = async (id, updates) => {
  const appointmentId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    await window.electronAPI.database.updateAppointment(appointmentId, updates);
  }
  return true;
};

// Async version of deleteAppointment with proper await
export const toggleAppointmentConfirmedAsync = async (id, confirmed) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      await window.electronAPI.database.toggleAppointmentConfirmed?.(id, confirmed);
    } catch {
      /* silent */
    }
  }
};

export const setAppointmentArrivalAsync = async (id, stage) => {
  if (!hasIPC || ipcDbAvailable === false) return null;
  try {
    const row = await window.electronAPI.database.setAppointmentArrival(toNumber(id), stage);
    window.dispatchEvent(new CustomEvent('db-changed'));
    return row;
  } catch (e) {
    reportWriteFailure('setAppointmentArrival', e);
    throw e;
  }
};

/**
 * End a visit: work done, charges, payment and next booking, saved together or
 * not at all. Throws with the reason, so the screen can show it.
 */
export const finishVisitAsync = async (appointmentId, visit) => {
  if (!hasIPC || ipcDbAvailable === false) throw new Error('The database is unavailable.');
  const database = window.electronAPI.database;
  const money = (visit.charges || []).length > 0 || Boolean(visit.payment);
  const id = toNumber(appointmentId);
  const result = money
    ? await database.finishVisitWithBilling(id, visit)
    : await database.finishVisit(id, visit);
  window.dispatchEvent(new CustomEvent('db-changed'));
  return result;
};

export const getWaitingRoomAsync = async (date = null) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const rows = await window.electronAPI.database.getWaitingRoom?.(date);
      if (rows) return rows;
    } catch (e) {
      reportReadFailure('getWaitingRoom', e);
    }
  }
  return [];
};

export const getInsuranceClaimsAsync = async (status = null) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const rows = await window.electronAPI.database.getInsuranceClaims?.(status);
      if (rows) return rows;
    } catch (e) {
      reportReadFailure('getInsuranceClaims', e);
    }
  }
  return [];
};

export const getInsuranceClaimSummaryAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const row = await window.electronAPI.database.getInsuranceClaimSummary?.();
      if (row) return row;
    } catch (e) {
      reportReadFailure('getInsuranceClaimSummary', e);
    }
  }
  return { count: 0, outstanding: 0 };
};

export const updateClaimStatusAsync = async (billingId, status, extra = {}) => {
  if (!hasIPC || ipcDbAvailable === false) return null;
  try {
    const row = await window.electronAPI.database.updateClaimStatus(
      toNumber(billingId),
      status,
      extra
    );
    window.dispatchEvent(new CustomEvent('db-changed'));
    return row;
  } catch (e) {
    reportWriteFailure('updateClaimStatus', e);
    throw e;
  }
};

/**
 * Newer calls, which all behave the same way: a read that fails says so in the
 * usual place and gives back something empty, and a write that fails throws the
 * reason for the screen to show.
 */
const readFrom =
  (method, empty) =>
  async (...args) => {
    if (!hasIPC || ipcDbAvailable === false) return empty;
    try {
      return (await window.electronAPI.database[method]?.(...args)) ?? empty;
    } catch (e) {
      reportReadFailure(method, e);
      return empty;
    }
  };
const writeTo =
  (method) =>
  async (...args) => {
    if (!hasIPC || ipcDbAvailable === false) throw new Error('The database is unavailable.');
    try {
      const result = await window.electronAPI.database[method](...args);
      window.dispatchEvent(new CustomEvent('db-changed'));
      return result;
    } catch (e) {
      // Electron puts its own preamble in front of the reason.
      throw new Error(String(e?.message || 'It could not be saved.').replace(/^.*?Error: /, ''));
    }
  };

export const getQuotesAsync = readFrom('getQuotes', []);
export const saveQuoteAsync = writeTo('saveQuote');
export const acceptQuoteAsync = writeTo('acceptQuote');
export const setQuoteStatusAsync = writeTo('setQuoteStatus');
export const deleteQuoteAsync = writeTo('deleteQuote');
export const getGumExamsAsync = readFrom('getGumExams', []);
export const saveGumExamAsync = writeTo('saveGumExam');
export const deleteGumExamAsync = writeTo('deleteGumExam');
export const attachSignedConsentAsync = writeTo('attachSignedConsent');
export const setDentistPayAsync = writeTo('setDentistPay');
export const getDentistPayTermsAsync = readFrom('getDentistPayTerms', []);
export const getDentistPayReportAsync = readFrom('getDentistPayReport', null);
export const addDentistPayoutAsync = writeTo('addDentistPayout');
export const setLabRequestDentistAsync = writeTo('setLabRequestDentist');
export const deleteDentistPayoutAsync = writeTo('deleteDentistPayout');

export const getConsentFormsAsync = async (patientId) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const rows = await window.electronAPI.database.getConsentForms?.(toNumber(patientId));
      if (rows) return rows;
    } catch (e) {
      reportReadFailure('getConsentForms', e);
    }
  }
  return [];
};

export const addConsentFormAsync = async (form) => {
  if (!hasIPC || ipcDbAvailable === false) {
    throw new Error('Cannot save the consent form: the database is unavailable.');
  }
  try {
    const id = await window.electronAPI.database.addConsentForm({
      ...form,
      patient_id: toNumber(form.patient_id),
    });
    window.dispatchEvent(new CustomEvent('db-changed'));
    return id;
  } catch (e) {
    reportWriteFailure('addConsentForm', e);
    throw e;
  }
};

export const updateConsentFormAsync = async (id, updates) => {
  if (!hasIPC || ipcDbAvailable === false) return { updated: false };
  try {
    const result = await window.electronAPI.database.updateConsentForm(toNumber(id), updates);
    window.dispatchEvent(new CustomEvent('db-changed'));
    return result;
  } catch (e) {
    reportWriteFailure('updateConsentForm', e);
    throw e;
  }
};

export const deleteConsentFormAsync = async (id) => {
  if (!hasIPC || ipcDbAvailable === false) return { deleted: false };
  try {
    const result = await window.electronAPI.database.deleteConsentForm(toNumber(id));
    window.dispatchEvent(new CustomEvent('db-changed'));
    return result;
  } catch (e) {
    reportWriteFailure('deleteConsentForm', e);
    throw e;
  }
};

export const getWaitlistAsync = async (status = 'waiting') => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const rows = await window.electronAPI.database.getWaitlist?.(status);
      if (rows) return rows;
    } catch (e) {
      reportReadFailure('getWaitlist', e);
    }
  }
  return [];
};

export const getWaitlistCountAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return (await window.electronAPI.database.getWaitlistCount?.()) || 0;
    } catch (e) {
      reportReadFailure('getWaitlistCount', e);
    }
  }
  return 0;
};

export const addToWaitlistAsync = async (entry) => {
  if (!hasIPC || ipcDbAvailable === false) {
    throw new Error('Cannot add to the waitlist: the database is unavailable.');
  }
  try {
    const id = await window.electronAPI.database.addToWaitlist({
      ...entry,
      patient_id: toNumber(entry.patient_id),
    });
    window.dispatchEvent(new CustomEvent('db-changed'));
    return id;
  } catch (e) {
    reportWriteFailure('addToWaitlist', e);
    throw e;
  }
};

export const updateWaitlistEntryAsync = async (id, updates) => {
  if (!hasIPC || ipcDbAvailable === false) return { updated: false };
  try {
    const result = await window.electronAPI.database.updateWaitlistEntry(toNumber(id), updates);
    window.dispatchEvent(new CustomEvent('db-changed'));
    return result;
  } catch (e) {
    reportWriteFailure('updateWaitlistEntry', e);
    throw e;
  }
};

export const resolveWaitlistEntryAsync = async (id, status) => {
  if (!hasIPC || ipcDbAvailable === false) return { resolved: false };
  try {
    const result = await window.electronAPI.database.resolveWaitlistEntry(toNumber(id), status);
    window.dispatchEvent(new CustomEvent('db-changed'));
    return result;
  } catch (e) {
    reportWriteFailure('resolveWaitlistEntry', e);
    throw e;
  }
};

export const deleteWaitlistEntryAsync = async (id) => {
  if (!hasIPC || ipcDbAvailable === false) return { deleted: false };
  try {
    const result = await window.electronAPI.database.deleteWaitlistEntry(toNumber(id));
    window.dispatchEvent(new CustomEvent('db-changed'));
    return result;
  } catch (e) {
    reportWriteFailure('deleteWaitlistEntry', e);
    throw e;
  }
};

export const getPatientsDueForRecallAsync = async (asOf = null) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const rows = await window.electronAPI.database.getPatientsDueForRecall?.(asOf);
      if (rows) return rows;
    } catch (e) {
      reportReadFailure('getPatientsDueForRecall', e);
    }
  }
  return [];
};

export const createRecallRemindersAsync = async (asOf = null) => {
  if (!hasIPC || ipcDbAvailable === false) return { created: 0, skipped: 0, due: 0 };
  try {
    const result = await window.electronAPI.database.createRecallReminders(asOf);
    window.dispatchEvent(new CustomEvent('db-changed'));
    return result;
  } catch (e) {
    reportWriteFailure('createRecallReminders', e);
    throw e;
  }
};

export const getAppointmentsBySeriesAsync = async (seriesId) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return (await window.electronAPI.database.getAppointmentsBySeries?.(seriesId)) || [];
    } catch {
      /* fall through */
    }
  }
  return [];
};

export const updateAppointmentSeriesAsync = async (seriesId, updates, fromDate) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      await window.electronAPI.database.updateAppointmentSeries?.(seriesId, updates, fromDate);
    } catch {
      /* silent */
    }
  }
};

export const deleteAppointmentSeriesAsync = async (seriesId, fromDate) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      await window.electronAPI.database.deleteAppointmentSeries?.(seriesId, fromDate);
    } catch {
      /* silent */
    }
  }
};

export const deleteAppointmentAsync = async (id) => {
  const appointmentId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    await window.electronAPI.database.deleteAppointment(appointmentId);
  }

  return true;
};

/**
 * Ask the database whether a slot is taken.
 *
 * This used to be a fifth copy of the overlap logic, walking the in-memory
 * store and carrying the same bugs as the original: it ignored provider_id, so
 * two providers could never work in parallel, and ignored status, so a
 * cancelled appointment went on blocking its slot. There is one implementation
 * now, in the main process, and this asks it.
 */
export const checkAppointmentConflict = async (
  date,
  time,
  duration = 30,
  excludeId = null,
  providerId = null
) => {
  if (!hasIPC || ipcDbAvailable === false) return null;
  try {
    return await window.electronAPI.database.checkAppointmentConflict(
      date,
      time,
      duration,
      excludeId,
      providerId
    );
  } catch (e) {
    reportReadFailure('checkAppointmentConflict', e);
    return null;
  }
};

// ============================================
// Patient Notes Functions
// ============================================

export const getPatientNotesAsync = async (patientId) => {
  const id = toNumber(patientId);
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const notes = await window.electronAPI.database.getPatientNotes(id);
      if (notes) {
        return notes.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
      }
    } catch (e) {
      reportReadFailure('getPatientNotes', e);
    }
  }
  return [];
};

export const addPatientNote = (patientId, note) => {
  const id = toNumber(patientId);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .addPatientNote(id, note)
      .catch((e) => reportWriteFailure('addPatientNote', e));
  }
};

export const updatePatientNote = (noteId, updates) => {
  const id = toNumber(noteId);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .updatePatientNote(id, updates)
      .catch((e) => reportWriteFailure('updatePatientNote', e));
  }
};

export const deletePatientNote = (noteId) => {
  const id = toNumber(noteId);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .deletePatientNote(id)
      .catch((e) => reportWriteFailure('deletePatientNote', e));
  }
};

export const getPatientInstructionsAsync = async (patientId) => {
  const id = toNumber(patientId);
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const records = await window.electronAPI.database.getPatientInstructions(id);
      if (records) {
        return records;
      }
    } catch {
      /* fall through */
    }
  }
  return [];
};

export const addPatientInstruction = (patientId, record) => {
  const id = toNumber(patientId);
  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .addPatientInstruction(id, record)
      .catch((e) => reportWriteFailure('addPatientInstruction', e));
  }
};

export const deletePatientInstruction = (id) => {
  const numId = toNumber(id);
  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .deletePatientInstruction(numId)
      .catch((e) => reportWriteFailure('deletePatientInstruction', e));
  }
};

export const getPatientRemindersAsync = async (patientId) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const reminders = await window.electronAPI.database.getPatientReminders(patientId);
      if (reminders) return reminders;
    } catch {
      /* silent */
    }
  }
  return [];
};

export const getAllPendingRemindersAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const reminders = await window.electronAPI.database.getAllPendingReminders();
      if (reminders) return reminders;
    } catch {
      /* silent */
    }
  }
  return [];
};

export const getPendingReminderCountAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getPendingReminderCount();
    } catch {
      /* silent */
    }
  }
  return 0;
};

// These four return their promise so a caller that reloads a list afterwards
// can wait for the write to land first. Reading straight after calling one —
// which both reminder screens did — reads the database before the write has
// arrived, so a new reminder was missing from the list until something else
// reloaded it. Existing callers that ignore the return value behave as before,
// since a failure is still reported here rather than rejecting.
export const addPatientReminder = (patientId, reminder) => {
  if (!hasIPC || ipcDbAvailable === false) return Promise.resolve();
  return window.electronAPI.database
    .addPatientReminder(patientId, reminder)
    .catch((e) => reportWriteFailure('addPatientReminder', e));
};

export const updateReminderStatus = (id, status) => {
  if (!hasIPC || ipcDbAvailable === false) return Promise.resolve();
  return window.electronAPI.database
    .updateReminderStatus(toNumber(id), status)
    .catch((e) => reportWriteFailure('updateReminderStatus', e));
};

export const updateReminder = (id, updates) => {
  if (!hasIPC || ipcDbAvailable === false) return Promise.resolve();
  return window.electronAPI.database
    .updateReminder(toNumber(id), updates)
    .catch((e) => reportWriteFailure('updateReminder', e));
};

export const deleteReminder = (id) => {
  if (!hasIPC || ipcDbAvailable === false) return Promise.resolve();
  return window.electronAPI.database
    .deleteReminder(toNumber(id))
    .catch((e) => reportWriteFailure('deleteReminder', e));
};

export const getUpcomingAppointments = async (limit = 5) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return (await window.electronAPI.database.getUpcomingAppointments(limit)) || [];
    } catch (e) {
      reportReadFailure('getUpcomingAppointments', e);
    }
  }
  return [];
};

export const getAllBillingItemsAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const items = await window.electronAPI.database.getAllBillingItems();
      if (items) return items;
    } catch (e) {
      reportReadFailure('getAllBillingItems', e);
    }
  }
  return null;
};

// ============================================
// Procedure Templates Functions
// ============================================

export const getProcedureTemplatesAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const templates = await window.electronAPI.database.getProcedureTemplates();
      // An empty list is a new clinic that has not added its procedures yet,
      // not a database waiting to be filled with a standard set. The app used
      // to seed 163 codes here; a clinic builds its own list now.
      if (templates) return templates;
    } catch (e) {
      reportReadFailure('getProcedureTemplates', e);
    }
  }

  // Auto-seed in-memory if empty

  return [];
};

export const addProcedureTemplate = (template) => {
  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .addProcedureTemplate(template)
      .catch((e) => reportWriteFailure('addProcedureTemplate', e));
  }
};

export const updateProcedureTemplate = (id, template) => {
  const templateId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .updateProcedureTemplate(templateId, template)
      .catch((e) => reportWriteFailure('updateProcedureTemplate', e));
  }
};

export const deleteProcedureTemplate = (id) => {
  const templateId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .deleteProcedureTemplate(templateId)
      .catch((e) => reportWriteFailure('deleteProcedureTemplate', e));
  }
};

// ============================================
// Settings Functions
// ============================================

export const getClinicInfoAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const info = await window.electronAPI.database.getClinicInfo();
      if (info) return info;
    } catch (e) {
      reportReadFailure('getClinicInfo', e);
    }
  }
  // Read-only fallback to localStorage (never write this back to DB)
  try {
    const saved = localStorage.getItem('clinicInfo');
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
};

export const setClinicInfoAsync = async (info) => {
  // Always save to localStorage as backup
  localStorage.setItem('clinicInfo', JSON.stringify(info));

  if (hasIPC && ipcDbAvailable !== false) {
    try {
      await window.electronAPI.database.setClinicInfo(info);
    } catch (e) {
      reportWriteFailure('setClinicInfo', e);
    }
  }
};

// ============================================
// Inventory Functions
// ============================================

export const getInventoryItemsAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const items = await window.electronAPI.database.getInventoryItems();
      if (items) {
        return items;
      }
    } catch (e) {
      reportReadFailure('getInventoryItems', e);
    }
  }
  return [];
};

export const getInventoryItemByIdAsync = async (id) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getInventoryItemById(id);
    } catch (e) {
      reportReadFailure('getInventoryItemById', e);
    }
  }
  return null;
};

export const addInventoryItem = (item) => {
  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .addInventoryItem(item)
      .catch((e) => reportWriteFailure('addInventoryItem', e));
  }
};

export const updateInventoryItem = (id, item) => {
  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .updateInventoryItem(id, item)
      .catch((e) => reportWriteFailure('updateInventoryItem', e));
  }
};

export const deleteInventoryItem = (id) => {
  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .deleteInventoryItem(id)
      .catch((e) => reportWriteFailure('deleteInventoryItem', e));
  }
};

export const adjustInventoryStock = (id, adjustment) => {
  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .adjustInventoryStock(id, adjustment)
      .catch((e) => reportWriteFailure('adjustInventoryStock', e));
  }
};

export const getLowStockItemsAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getLowStockItems();
    } catch (e) {
      reportReadFailure('getLowStockItems', e);
    }
  }
  return [];
};

// ============================================
// Expense Categories Functions
// ============================================

export const getExpenseCategoriesAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const categories = await window.electronAPI.database.getExpenseCategories();
      if (categories) {
        return categories;
      }
    } catch (e) {
      reportReadFailure('getExpenseCategories', e);
    }
  }
  return [];
};

export const addExpenseCategory = (category) => {
  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .addExpenseCategory(category)
      .catch((e) => reportWriteFailure('addExpenseCategory', e));
  }
};

export const updateExpenseCategory = (id, category) => {
  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .updateExpenseCategory(id, category)
      .catch((e) => reportWriteFailure('updateExpenseCategory', e));
  }
};

export const deleteExpenseCategory = (id) => {
  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .deleteExpenseCategory(id)
      .catch((e) => reportWriteFailure('deleteExpenseCategory', e));
  }
};

export const getExpensesAsync = async (dateRange = null) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const expenses = await window.electronAPI.database.getExpenses(dateRange);
      if (expenses) {
        return expenses;
      }
    } catch (e) {
      reportReadFailure('getExpenses', e);
    }
  }
  return [];
};

export const getExpenseByIdAsync = async (id) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getExpenseById(id);
    } catch (e) {
      reportReadFailure('getExpenseById', e);
    }
  }
  return null;
};

export const addExpense = (expense) => {
  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .addExpense(expense)
      .catch((e) => reportWriteFailure('addExpense', e));
  }
};

export const updateExpense = (id, expense) => {
  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .updateExpense(id, expense)
      .catch((e) => reportWriteFailure('updateExpense', e));
  }
};

export const deleteExpense = (id) => {
  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .deleteExpense(id)
      .catch((e) => reportWriteFailure('deleteExpense', e));
  }
};

export const getExpenseSummaryAsync = async (dateRange = null) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getExpenseSummary(dateRange);
    } catch (e) {
      reportReadFailure('getExpenseSummary', e);
    }
  }
  return [];
};

export const getTotalExpensesAsync = async (dateRange = null) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getTotalExpenses(dateRange);
    } catch (e) {
      reportReadFailure('getTotalExpenses', e);
    }
  }
  return 0;
};

// ============================================
// Labs Functions
// ============================================

export const getLabsAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const labs = await window.electronAPI.database.getLabs();
      if (labs) {
        return labs;
      }
    } catch (e) {
      reportReadFailure('getLabs', e);
    }
  }
  return [];
};

export const getLabByIdAsync = async (id) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getLabById(id);
    } catch (e) {
      reportReadFailure('getLabById', e);
    }
  }
  return null;
};

export const addLab = (lab) => {
  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database.addLab(lab).catch((e) => reportWriteFailure('addLab', e));
  }
};

export const updateLab = (id, lab) => {
  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .updateLab(id, lab)
      .catch((e) => reportWriteFailure('updateLab', e));
  }
};

export const deleteLab = (id) => {
  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .deleteLab(id)
      .catch((e) => reportWriteFailure('deleteLab', e));
  }
};

export const getLabRequestsAsync = async (patientId = null) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const requests = await window.electronAPI.database.getLabRequests(patientId);
      if (requests) return requests;
    } catch (e) {
      reportReadFailure('getLabRequests', e);
    }
  }
  return [];
};

export const getLabRequestByIdAsync = async (id) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getLabRequestById(id);
    } catch (e) {
      reportReadFailure('getLabRequestById', e);
    }
  }
  return null;
};

export const addLabRequest = (request) => {
  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .addLabRequest(request)
      .catch((e) => reportWriteFailure('addLabRequest', e));
  }
};

export const updateLabRequest = (id, request) => {
  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .updateLabRequest(id, request)
      .catch((e) => reportWriteFailure('updateLabRequest', e));
  }
};

export const deleteLabRequest = (id) => {
  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .deleteLabRequest(id)
      .catch((e) => reportWriteFailure('deleteLabRequest', e));
  }
};

export const getPendingLabRequestsAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getPendingLabRequests();
    } catch (e) {
      reportReadFailure('getPendingLabRequests', e);
    }
  }
  return [];
};

export const getPendingLabRequestCountAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getPendingLabRequestCount();
    } catch (e) {
      reportReadFailure('getPendingLabRequestCount', e);
    }
  }
  return 0;
};

export const getCompletedAppointmentsTodayAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return (await window.electronAPI.database.getCompletedAppointmentsToday?.()) || 0;
    } catch (e) {
      reportReadFailure('getCompletedAppointmentsToday', e);
    }
  }
  return 0;
};

export const getTodayAppointmentCountAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return (await window.electronAPI.database.getTodayAppointmentCount?.()) || 0;
    } catch (e) {
      reportReadFailure('getTodayAppointmentCount', e);
    }
  }
  return 0;
};

export const getPendingBillingTotalAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return (await window.electronAPI.database.getPendingBillingTotal?.()) || 0;
    } catch (e) {
      reportReadFailure('getPendingBillingTotal', e);
    }
  }
  return 0;
};

export const getPatientCountAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return (await window.electronAPI.database.getPatientCount?.()) || 0;
    } catch (e) {
      reportReadFailure('getPatientCount', e);
    }
  }
  return 0;
};

export const getAppointmentsByPatientAsync = async (patientId) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const rows = await window.electronAPI.database.getAppointmentsByPatient?.(
        toNumber(patientId)
      );
      if (rows) return rows;
    } catch (e) {
      reportReadFailure('getAppointmentsByPatient', e);
    }
  }
  return [];
};

export const getProcedureTemplateByCodeAsync = async (code) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return (await window.electronAPI.database.getProcedureTemplateByCode?.(code)) || null;
    } catch (e) {
      reportReadFailure('getProcedureTemplateByCode', e);
    }
  }
  return null;
};

export const getWeeklyRevenueAsync = async ({ start, end }) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return (await window.electronAPI.database.getWeeklyRevenue?.({ start, end })) || 0;
    } catch (e) {
      reportReadFailure('getWeeklyRevenue', e);
    }
  }
  // A money figure. The fallback used to be [], which the Dashboard rendered
  // through a currency formatter.
  return 0;
};

export const getOverdueBillingPatientsAsync = async (daysPastDue = 30) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const result = await window.electronAPI.database.getOverdueBillingPatients?.(daysPastDue);
      if (result) return result;
    } catch {
      /* silent */
    }
  }
  return { patientCount: 0, totalAmount: 0 };
};

// ============================================
// Prescription Templates Functions
// ============================================

export const getPrescriptionTemplatesAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const templates = await window.electronAPI.database.getPrescriptionTemplates?.();
      if (templates) {
        return templates;
      }
    } catch (e) {
      reportReadFailure('getPrescriptionTemplates', e);
    }
  }
  return [];
};

export const addPrescriptionTemplate = (template) => {
  const createdAt = new Date().toISOString();
  const id = Date.now();

  const newTemplate = {
    ...template,
    id,
    created_at: createdAt,
  };

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .addPrescriptionTemplate?.(newTemplate)
      .catch((e) => reportWriteFailure('addPrescriptionTemplate', e));
  }
};

export const updatePrescriptionTemplate = (id, template) => {
  const templateId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .updatePrescriptionTemplate?.(templateId, template)
      .catch((e) => reportWriteFailure('updatePrescriptionTemplate', e));
  }
};

export const deletePrescriptionTemplate = (id) => {
  const templateId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    return window.electronAPI.database
      .deletePrescriptionTemplate?.(templateId)
      .catch((e) => reportWriteFailure('deletePrescriptionTemplate', e));
  }
};

export const getPaymentPlansAsync = async (patientId = null) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getPaymentPlans(patientId);
    } catch (e) {
      reportReadFailure('getPaymentPlans', e);
    }
  }
  return [];
};

export const addPaymentPlanAsync = async (plan) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.addPaymentPlan(plan);
    } catch (e) {
      reportWriteFailure('addPaymentPlan', e);
    }
  }

  return null;
};

export const updatePaymentPlanAsync = async (id, plan) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.updatePaymentPlan(id, plan);
    } catch (e) {
      reportWriteFailure('updatePaymentPlan', e);
    }
  }
};

export const deletePaymentPlanAsync = async (id) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.deletePaymentPlan(id);
    } catch (e) {
      reportWriteFailure('deletePaymentPlan', e);
    }
  }
};

export const getPaymentInstallmentsAsync = async (planId) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getPaymentInstallments(planId);
    } catch (e) {
      reportReadFailure('getPaymentInstallments', e);
    }
  }
  return [];
};

// ============================================
// Providers Functions
// ============================================

export const getProvidersAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getProviders();
    } catch (e) {
      reportReadFailure('getProviders', e);
    }
  }
  return [];
};

// These three swallowed their errors, which is how adding a provider could fail
// on every attempt while the screen said "Provider added successfully". A write
// that fails has to say so and has to throw, or the caller cannot tell either.
export const addProviderAsync = async (provider) => {
  if (!hasIPC || ipcDbAvailable === false) return null;
  try {
    const id = await window.electronAPI.database.addProvider(provider);
    window.dispatchEvent(new CustomEvent('db-changed'));
    return id;
  } catch (e) {
    reportWriteFailure('addProvider', e);
    throw e;
  }
};

export const updateProviderAsync = async (id, provider) => {
  if (!hasIPC || ipcDbAvailable === false) return null;
  try {
    const result = await window.electronAPI.database.updateProvider(id, provider);
    window.dispatchEvent(new CustomEvent('db-changed'));
    return result;
  } catch (e) {
    reportWriteFailure('updateProvider', e);
    throw e;
  }
};

export const deleteProviderAsync = async (id) => {
  if (!hasIPC || ipcDbAvailable === false) return null;
  try {
    const result = await window.electronAPI.database.deleteProvider(id);
    window.dispatchEvent(new CustomEvent('db-changed'));
    return result;
  } catch (e) {
    reportWriteFailure('deleteProvider', e);
    throw e;
  }
};

// ============================================
// Global Search Function
// ============================================

/**
 * Add the contents of a JSON export. All of it goes in or none does, and a
 * failure is thrown so the screen that asked can say so.
 */
export const importBackupDataAsync = async (data) => {
  if (!hasIPC) throw new Error('The database is not available.');
  const results = await window.electronAPI.database.importBackupData(data);
  window.dispatchEvent(new CustomEvent('db-changed'));
  return results;
};

export const globalSearchAsync = async (query, limit = 20) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.globalSearch(query, limit);
    } catch (e) {
      reportReadFailure('globalSearch', e);
    }
  }

  return { patients: [], appointments: [], billing: [] };
};
