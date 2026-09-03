/* eslint-disable no-undef */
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

  const getToken = () => {
    try {
      return sessionStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  };
  const setToken = (token) => {
    try {
      if (token) sessionStorage.setItem(TOKEN_KEY, token);
      else sessionStorage.removeItem(TOKEN_KEY);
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

  const login = async (username, password) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    if (res.status === 401) return null; // wrong credentials
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || `Sign-in failed (${res.status})`);
    }
    const data = await res.json();
    setToken(data.token);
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
            return (username, password) => login(username, password);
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

// Electron mode: listen for IPC 'data-changed' events (from browser writes via server)
if (typeof window !== 'undefined' && window.electronAPI?.onDataChanged) {
  window.electronAPI.onDataChanged(() => {
    window.dispatchEvent(new CustomEvent('db-changed'));
  });
}

// ============================================
// Write failure reporting
// ============================================

// Many writes below are fire-and-forget: they are synchronous functions whose
// callers never await, so a rejected IPC call has nowhere to go. They used to
// end in `.catch(() => {})`, which meant a failed write — a refused
// permission, a bad parameter, a locked database — left the UI showing
// success while nothing reached SQLite. That is how the patient insurance,
// tags, last-visit and photo bugs went unnoticed for several releases.
//
// Failures now surface: logged to the console, written to the app log, and
// raised as 'db-write-failed' for WriteFailureToasts to show the user.
// Repeats of the same failure are collapsed so a failing bulk action produces
// one toast rather than fifty.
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

/**
 * A background read that was refreshing the in-memory cache. The caller still
 * gets the cached value, so this degrades rather than loses data — logged for
 * diagnosis, but not worth interrupting the user with.
 */
export const reportReadFailure = (operation, error) => {
  const message = error?.message || String(error);
  if (!shouldReport(`r:${operation}:${message}`)) return;
  logFailure(operation, message);
};

// Check if we're in Electron with database IPC available
const hasIPC = typeof window !== 'undefined' && window.electronAPI?.database;

// Cache for IPC database availability check
let ipcDbAvailable = null;

// In-memory store as fallback when IPC is not available
// Note: Seed data is now only in database-main.js to avoid duplication
const memoryStore = {
  patients: [],
  dental_charts: new Map(),
  treatment_plans: [],
  prescriptions: [],
  billing: [],
  patient_images: [],
  appointments: [],
  patient_notes: [],
  patient_instructions: [],
  patient_reminders: [],
  procedure_templates: [],
  prescription_templates: [],
  inventory: [],
  expense_categories: [],
  expenses: [],
  labs: [],
  lab_requests: [],
};

const memoryIds = {
  patients: 1,
  treatment_plans: 1,
  prescriptions: 1,
  billing: 1,
  patient_images: 1,
  appointments: 1,
  patient_notes: 1,
  patient_instructions: 1,
  patient_reminders: 1,
  procedure_templates: 1,
  inventory: 1,
  expenses: 1,
  labs: 1,
  lab_requests: 1,
};

const toNumber = (value) => {
  if (typeof value === 'string') {
    const parsed = parseInt(value, 10);
    return Number.isNaN(parsed) ? value : parsed;
  }
  return value;
};

// Initialize database availability check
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

// Start the check immediately
initDbCheck();

// ============================================
// Synchronous check (uses cached value)
// ============================================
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

// Helper to generate code from patient list
const generateCodeFromPatients = (patients) => {
  let maxNum = 0;
  patients.forEach((patient) => {
    if (patient.patient_code) {
      const match = patient.patient_code.match(/PT-(\d+)/);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxNum) maxNum = num;
      }
    }
  });
  return `PT-${String(maxNum + 1).padStart(4, '0')}`;
};

export const generatePatientCode = () => {
  // Generate from memory store for sync usage
  return generateCodeFromPatients(memoryStore.patients);
};

// Async version that uses IPC for accurate code generation
export const generatePatientCodeAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const code = await window.electronAPI.database.generatePatientCode();
      if (code) return code;
    } catch {
      // Fall through to memory store
    }
  }
  return generateCodeFromPatients(memoryStore.patients);
};

export const getPatients = () => {
  if (hasIPC && ipcDbAvailable !== false) {
    // Return cached memory data immediately, update async
    window.electronAPI.database
      .getPatients()
      .then((patients) => {
        if (patients && patients.length > 0) {
          memoryStore.patients = patients;
        }
      })
      .catch((e) => reportReadFailure('getPatients', e));
  }
  return [...memoryStore.patients].sort((a, b) => a.last_name.localeCompare(b.last_name));
};

// Async version for components that can handle promises
export const getPatientsAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const patients = await window.electronAPI.database.getPatients();
      if (patients) {
        memoryStore.patients = patients;
        return patients;
      }
    } catch {
      // Fall through to memory store
    }
  }
  return [...memoryStore.patients].sort((a, b) => a.last_name.localeCompare(b.last_name));
};

export const getPatientById = (id) => {
  const patientId = toNumber(id);
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .getPatientById(patientId)
      .then((patient) => {
        if (patient) {
          const idx = memoryStore.patients.findIndex((p) => p.id === patientId);
          if (idx >= 0) {
            memoryStore.patients[idx] = patient;
          }
        }
      })
      .catch((e) => reportReadFailure('getPatientById', e));
  }
  return memoryStore.patients.find((patient) => patient.id === patientId);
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
  return memoryStore.patients.find((patient) => patient.id === patientId);
};

export const addPatient = (patient) => {
  const patientCode = patient.patient_code || generatePatientCode();
  const newPatient = { ...patient, patient_code: patientCode };

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .addPatient(newPatient)
      .then((id) => {
        if (id) {
          newPatient.id = id;
          const idx = memoryStore.patients.findIndex((p) => p.patient_code === patientCode);
          if (idx >= 0) {
            memoryStore.patients[idx].id = id;
          }
        }
      })
      .catch((e) => reportWriteFailure('addPatient', e));
  }

  const id = memoryIds.patients++;
  memoryStore.patients.push({ ...newPatient, id });
  return id;
};

export const addPatientAsync = async (patient) => {
  // Use async code generation for accurate code when using IPC
  const patientCode = patient.patient_code || (await generatePatientCodeAsync());
  const newPatient = { ...patient, patient_code: patientCode };

  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const id = await window.electronAPI.database.addPatient(newPatient);
      if (id) {
        memoryStore.patients.push({ ...newPatient, id });
        return id;
      }
    } catch {
      // Fall through to memory store
    }
  }

  const id = memoryIds.patients++;
  memoryStore.patients.push({ ...newPatient, id });
  return id;
};

export const updatePatient = (id, updates) => {
  const patientId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .updatePatient(patientId, updates)
      .catch((e) => reportWriteFailure('updatePatient', e));
  }

  const index = memoryStore.patients.findIndex((patient) => patient.id === patientId);
  if (index >= 0) {
    memoryStore.patients[index] = { ...memoryStore.patients[index], ...updates, id: patientId };
  }
};

/**
 * Archive a patient: hidden from lists and search, records untouched.
 * This is what the ordinary "delete" action does now.
 */
export const archivePatient = async (id) => {
  if (!hasIPC || ipcDbAvailable === false) return { archived: false };
  try {
    const result = await window.electronAPI.database.archivePatient(toNumber(id));
    memoryStore.patients = memoryStore.patients.filter((p) => p.id !== toNumber(id));
    window.dispatchEvent(new CustomEvent('db-changed'));
    return result;
  } catch (e) {
    reportWriteFailure('archivePatient', e);
    throw e;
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
export const deletePatientPermanently = async (id) => {
  if (!hasIPC || ipcDbAvailable === false) return { deleted: false };
  try {
    const result = await window.electronAPI.database.deletePatient(toNumber(id));
    memoryStore.patients = memoryStore.patients.filter((p) => p.id !== toNumber(id));
    window.dispatchEvent(new CustomEvent('db-changed'));
    return result;
  } catch (e) {
    reportWriteFailure('deletePatient', e);
    throw e;
  }
};

export const deletePatient = (id) => {
  const patientId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .deletePatient(patientId)
      .catch((e) => reportWriteFailure('deletePatient', e));
  }

  memoryStore.patients = memoryStore.patients.filter((p) => p.id !== patientId);
  memoryStore.dental_charts.delete(patientId);
  memoryStore.treatment_plans = memoryStore.treatment_plans.filter(
    (t) => t.patient_id !== patientId
  );
  memoryStore.prescriptions = memoryStore.prescriptions.filter((p) => p.patient_id !== patientId);
  memoryStore.billing = memoryStore.billing.filter((b) => b.patient_id !== patientId);
  memoryStore.patient_images = memoryStore.patient_images.filter((i) => i.patient_id !== patientId);
  memoryStore.appointments = memoryStore.appointments.filter((a) => a.patient_id !== patientId);
  memoryStore.patient_notes = memoryStore.patient_notes.filter((n) => n.patient_id !== patientId);
  memoryStore.lab_requests = (memoryStore.lab_requests || []).filter(
    (r) => r.patient_id !== patientId
  );
};

// ============================================
// Dental Chart Functions
// ============================================

export const getDentalChart = (patientId) => {
  const id = toNumber(patientId);
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .getDentalChart(id)
      .then((chart) => {
        if (chart) {
          memoryStore.dental_charts.set(id, chart);
        }
      })
      .catch((e) => reportReadFailure('getDentalChart', e));
  }
  return memoryStore.dental_charts.get(id) || null;
};

export const getDentalChartAsync = async (patientId) => {
  const id = toNumber(patientId);
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const chart = await window.electronAPI.database.getDentalChart(id);
      if (chart) {
        memoryStore.dental_charts.set(id, chart);
        return chart;
      }
    } catch {
      // Fall through to memory store
    }
  }
  return memoryStore.dental_charts.get(id) || null;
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
  memoryStore.dental_charts.forEach((chart_data, patient_id) => {
    charts.push({ patient_id, chart_data });
  });
  return charts;
};

export const upsertDentalChart = (patientId, chartData) => {
  const id = toNumber(patientId);

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .upsertDentalChart(id, chartData)
      .catch((e) => reportWriteFailure('upsertDentalChart', e));
  }

  memoryStore.dental_charts.set(id, chartData);
};

// ============================================
// Treatment Plan Functions
// ============================================

export const getTreatmentPlans = (patientId) => {
  const id = toNumber(patientId);
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .getTreatmentPlans(id)
      .then((plans) => {
        if (plans) {
          // Update memory store with IPC results
          memoryStore.treatment_plans = memoryStore.treatment_plans.filter(
            (p) => p.patient_id !== id
          );
          memoryStore.treatment_plans.push(...plans);
        }
      })
      .catch((e) => reportReadFailure('getTreatmentPlans', e));
  }
  return memoryStore.treatment_plans
    .filter((plan) => plan.patient_id === id)
    .sort((a, b) => b.id - a.id);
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
  return memoryStore.treatment_plans
    .filter((plan) => plan.patient_id === id)
    .sort((a, b) => b.id - a.id);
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
  return [...memoryStore.treatment_plans];
};

export const addTreatmentPlan = (patientId, plan) => {
  const id = toNumber(patientId);
  const createdAt = new Date().toISOString();

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .addTreatmentPlan(id, plan)
      .catch((e) => reportWriteFailure('addTreatmentPlan', e));
  }

  memoryStore.treatment_plans.push({
    ...plan,
    id: memoryIds.treatment_plans++,
    patient_id: id,
    created_at: createdAt,
  });
};

export const updateTreatmentPlan = (id, plan) => {
  const planId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .updateTreatmentPlan(planId, plan)
      .catch((e) => reportWriteFailure('updateTreatmentPlan', e));
  }

  const existing = memoryStore.treatment_plans.find((p) => p.id === planId);
  if (existing) {
    Object.assign(existing, plan);
  }
};

export const deleteTreatmentPlan = (id) => {
  const planId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .deleteTreatmentPlan(planId)
      .catch((e) => reportWriteFailure('deleteTreatmentPlan', e));
  }

  memoryStore.treatment_plans = memoryStore.treatment_plans.filter((plan) => plan.id !== planId);
};

// ============================================
// Prescription Functions
// ============================================

export const getPrescriptions = (patientId) => {
  const id = toNumber(patientId);
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .getPrescriptions(id)
      .then((prescriptions) => {
        if (prescriptions) {
          memoryStore.prescriptions = memoryStore.prescriptions.filter((p) => p.patient_id !== id);
          memoryStore.prescriptions.push(...prescriptions);
        }
      })
      .catch((e) => reportReadFailure('getPrescriptions', e));
  }
  return memoryStore.prescriptions
    .filter((item) => item.patient_id === id)
    .sort((a, b) => b.id - a.id);
};

export const getPrescriptionsAsync = async (patientId) => {
  const id = toNumber(patientId);
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const prescriptions = await window.electronAPI.database.getPrescriptions(id);
      if (prescriptions) return prescriptions;
    } catch (e) {
      // Silent fail
    }
  }
  return memoryStore.prescriptions
    .filter((item) => item.patient_id === id)
    .sort((a, b) => b.id - a.id);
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
  return [...memoryStore.prescriptions];
};

export const addPrescription = (patientId, prescription) => {
  const id = toNumber(patientId);
  const createdAt = new Date().toISOString();

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .addPrescription(id, prescription)
      .catch((e) => reportWriteFailure('addPrescription', e));
  }

  memoryStore.prescriptions.push({
    ...prescription,
    id: memoryIds.prescriptions++,
    patient_id: id,
    created_at: createdAt,
  });
};

export const updatePrescription = (id, prescription) => {
  const prescriptionId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .updatePrescription(prescriptionId, prescription)
      .catch((e) => reportWriteFailure('updatePrescription', e));
  }

  const existing = memoryStore.prescriptions.find((p) => p.id === prescriptionId);
  if (existing) {
    Object.assign(existing, prescription);
  }
};

export const deletePrescription = (id) => {
  const prescriptionId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .deletePrescription(prescriptionId)
      .catch((e) => reportWriteFailure('deletePrescription', e));
  }

  memoryStore.prescriptions = memoryStore.prescriptions.filter(
    (item) => item.id !== prescriptionId
  );
};

// ============================================
// Billing Functions
// ============================================

export const getBillingItems = (patientId) => {
  const id = toNumber(patientId);
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .getBillingItems(id)
      .then((items) => {
        if (items) {
          memoryStore.billing = memoryStore.billing.filter((b) => b.patient_id !== id);
          memoryStore.billing.push(...items);
        }
      })
      .catch((e) => reportReadFailure('getBillingItems', e));
  }
  return memoryStore.billing.filter((item) => item.patient_id === id).sort((a, b) => b.id - a.id);
};

export const getBillingItemsAsync = async (patientId) => {
  const id = toNumber(patientId);
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const items = await window.electronAPI.database.getBillingItems(id);
      if (items) return items;
    } catch (e) {
      // Silent fail
    }
  }
  return memoryStore.billing.filter((item) => item.patient_id === id).sort((a, b) => b.id - a.id);
};

export const addBillingItem = (patientId, item) => {
  const id = toNumber(patientId);

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .addBillingItem(id, item)
      .catch((e) => reportWriteFailure('addBillingItem', e));
  }

  memoryStore.billing.push({
    ...item,
    id: memoryIds.billing++,
    patient_id: id,
    created_at: new Date().toISOString(),
  });

  // Notify listeners so billing tabs auto-refresh
  window.dispatchEvent(new CustomEvent('db-changed'));
};

export const addBillingItemAsync = async (patientId, item) => {
  const id = toNumber(patientId);
  let newId = memoryIds.billing++;

  if (hasIPC && ipcDbAvailable !== false) {
    newId = await window.electronAPI.database.addBillingItem(id, item);
  }

  memoryStore.billing.push({
    ...item,
    id: newId,
    patient_id: id,
    paid_amount: 0,
    created_at: new Date().toISOString(),
  });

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

export const getRevenueByDateAsync = async (range) => {
  if (!hasIPC || ipcDbAvailable === false) return [];
  try {
    return await window.electronAPI.database.getRevenueByDate(range);
  } catch (e) {
    reportReadFailure('getRevenueByDate', e);
    return [];
  }
};

export const updateBillingStatus = (id, status, paidAmount = null) => {
  const billingId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .updateBillingStatus(billingId, status, paidAmount)
      .catch((e) => reportWriteFailure('updateBillingStatus', e));
  }

  const item = memoryStore.billing.find((entry) => entry.id === billingId);
  if (item) {
    item.status = status;
    if (paidAmount !== null) {
      item.paid_amount = (item.paid_amount || 0) + parseFloat(paidAmount);
    }
  }

  // Notify listeners so billing tabs auto-refresh
  window.dispatchEvent(new CustomEvent('db-changed'));
};

export const updateBillingItem = (id, updates) => {
  const billingId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .updateBillingItem(billingId, updates)
      .catch((e) => reportWriteFailure('updateBillingItem', e));
  }

  const item = memoryStore.billing.find((entry) => entry.id === billingId);
  if (item) {
    Object.assign(item, updates);
  }

  window.dispatchEvent(new CustomEvent('db-changed'));
};

export const updateBillingItemAsync = async (id, updates) => {
  const billingId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    await window.electronAPI.database.updateBillingItem(billingId, updates);
  }

  const item = memoryStore.billing.find((entry) => entry.id === billingId);
  if (item) {
    Object.assign(item, updates);
  }

  window.dispatchEvent(new CustomEvent('db-changed'));
};

export const deleteBillingItem = (id) => {
  const billingId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .deleteBillingItem(billingId)
      .catch((e) => reportWriteFailure('deleteBillingItem', e));
  }

  memoryStore.billing = memoryStore.billing.filter((item) => item.id !== billingId);

  // Notify listeners so billing tabs auto-refresh
  window.dispatchEvent(new CustomEvent('db-changed'));
};

export const getBillingBalance = (id) => {
  const billingId = toNumber(id);
  const item = memoryStore.billing.find((entry) => entry.id === billingId);
  if (item) {
    return parseFloat(item.amount || 0) - parseFloat(item.paid_amount || 0);
  }
  return 0;
};

// ============================================
// Patient Images Functions
// ============================================

export const getPatientImages = (patientId) => {
  const id = toNumber(patientId);
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .getPatientImages(id)
      .then((images) => {
        if (images) {
          memoryStore.patient_images = memoryStore.patient_images.filter(
            (i) => i.patient_id !== id
          );
          memoryStore.patient_images.push(...images);
        }
      })
      .catch((e) => reportReadFailure('getPatientImages', e));
  }
  return memoryStore.patient_images
    .filter((image) => image.patient_id === id)
    .sort((a, b) => b.id - a.id);
};

export const getPatientImagesAsync = async (patientId) => {
  const id = toNumber(patientId);
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const images = await window.electronAPI.database.getPatientImages(id);
      if (images) {
        memoryStore.patient_images = memoryStore.patient_images.filter((i) => i.patient_id !== id);
        memoryStore.patient_images.push(...images);
        return images;
      }
    } catch (e) {
      // Silent fail
    }
  }
  return memoryStore.patient_images
    .filter((image) => image.patient_id === id)
    .sort((a, b) => b.id - a.id);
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
  return [...memoryStore.patient_images];
};

export const addPatientImage = (patientId, image) => {
  const id = toNumber(patientId);

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .addPatientImage(id, image)
      .catch((e) => reportWriteFailure('addPatientImage', e));
  }

  memoryStore.patient_images.push({
    ...image,
    id: memoryIds.patient_images++,
    patient_id: id,
    created_at: new Date().toISOString(),
  });
};

export const deletePatientImage = (id) => {
  const imageId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .deletePatientImage(imageId)
      .catch((e) => reportWriteFailure('deletePatientImage', e));
  }

  memoryStore.patient_images = memoryStore.patient_images.filter((image) => image.id !== imageId);
};

// ============================================
// Appointment Functions
// ============================================

export const getAppointments = (date = null) => {
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .getAppointments(date)
      .then((appointments) => {
        if (appointments) {
          if (date) {
            memoryStore.appointments = memoryStore.appointments.filter(
              (a) => a.appointment_date !== date
            );
          } else {
            memoryStore.appointments = [];
          }
          memoryStore.appointments.push(...appointments);
        }
      })
      .catch((e) => reportReadFailure('getAppointments', e));
  }

  if (date) {
    return memoryStore.appointments
      .filter((appointment) => appointment.appointment_date === date)
      .sort((a, b) => a.appointment_time.localeCompare(b.appointment_time));
  }
  return [...memoryStore.appointments].sort((a, b) => {
    if (a.appointment_date === b.appointment_date) {
      return a.appointment_time.localeCompare(b.appointment_time);
    }
    return a.appointment_date.localeCompare(b.appointment_date);
  });
};

export const getAppointmentsAsync = async (date = null) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const appointments = await window.electronAPI.database.getAppointments(date);
      if (appointments) return appointments;
    } catch (e) {
      // Silent fail
    }
  }

  if (date) {
    return memoryStore.appointments
      .filter((appointment) => appointment.appointment_date === date)
      .sort((a, b) => a.appointment_time.localeCompare(b.appointment_time));
  }
  return [...memoryStore.appointments].sort((a, b) => {
    if (a.appointment_date === b.appointment_date) {
      return a.appointment_time.localeCompare(b.appointment_time);
    }
    return a.appointment_date.localeCompare(b.appointment_date);
  });
};

export const getAppointmentsByPatient = (patientId) => {
  const id = toNumber(patientId);
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .getAppointmentsByPatient(id)
      .then((appointments) => {
        if (appointments) {
          memoryStore.appointments = memoryStore.appointments.filter((a) => a.patient_id !== id);
          memoryStore.appointments.push(...appointments);
        }
      })
      .catch((e) => reportReadFailure('getAppointmentsByPatient', e));
  }
  return memoryStore.appointments
    .filter((appointment) => appointment.patient_id === id)
    .sort((a, b) => b.appointment_date.localeCompare(a.appointment_date));
};

export const addAppointment = (appointment) => {
  const patientId = toNumber(appointment.patient_id);
  const newAppointment = {
    ...appointment,
    patient_id: patientId,
    created_at: new Date().toISOString(),
  };

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .addAppointment(newAppointment)
      .then((id) => {
        if (id) {
          const idx = memoryStore.appointments.findIndex(
            (a) =>
              a.appointment_date === appointment.appointment_date &&
              a.appointment_time === appointment.appointment_time &&
              a.patient_id === patientId
          );
          if (idx >= 0) {
            memoryStore.appointments[idx].id = id;
          }
        }
      })
      .catch((e) => reportWriteFailure('addAppointment', e));
  }

  const id = memoryIds.appointments++;
  memoryStore.appointments.push({ ...newAppointment, id });
  return id;
};

/**
 * Book a whole recurring series atomically. Throws with `conflicts` listing
 * every clash, so the editor can show them all rather than one per attempt.
 */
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
        memoryStore.appointments.push({ ...newAppointment, id });
        return id;
      }
    } catch (e) {
      // Silent fail
    }
  }

  const id = memoryIds.appointments++;
  memoryStore.appointments.push({ ...newAppointment, id });
  return id;
};

export const updateAppointment = (id, updates) => {
  const appointmentId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .updateAppointment(appointmentId, updates)
      .catch((e) => reportWriteFailure('updateAppointment', e));
  }

  const index = memoryStore.appointments.findIndex(
    (appointment) => appointment.id === appointmentId
  );
  if (index >= 0) {
    memoryStore.appointments[index] = {
      ...memoryStore.appointments[index],
      ...updates,
      id: appointmentId,
    };
  }
};

export const deleteAppointment = (id) => {
  const appointmentId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .deleteAppointment(appointmentId)
      .catch((e) => reportWriteFailure('deleteAppointment', e));
  }

  memoryStore.appointments = memoryStore.appointments.filter(
    (appointment) => appointment.id !== appointmentId
  );
};

// Async version of updateAppointment with proper await
export const updateAppointmentAsync = async (id, updates) => {
  const appointmentId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    await window.electronAPI.database.updateAppointment(appointmentId, updates);
  }

  const index = memoryStore.appointments.findIndex(
    (appointment) => appointment.id === appointmentId
  );
  if (index >= 0) {
    memoryStore.appointments[index] = {
      ...memoryStore.appointments[index],
      ...updates,
      id: appointmentId,
    };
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
  // Update in memory store
  const apt = memoryStore.appointments.find((a) => a.id === id);
  if (apt) apt.confirmed = confirmed ? 1 : 0;
};

export const getAppointmentsBySeriesAsync = async (seriesId) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return (await window.electronAPI.database.getAppointmentsBySeries?.(seriesId)) || [];
    } catch {
      /* fall through */
    }
  }
  return memoryStore.appointments
    .filter((a) => a.series_id === seriesId)
    .sort((a, b) => a.appointment_date.localeCompare(b.appointment_date));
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
  if (fromDate) {
    memoryStore.appointments = memoryStore.appointments.filter(
      (a) => !(a.series_id === seriesId && a.appointment_date >= fromDate)
    );
  } else {
    memoryStore.appointments = memoryStore.appointments.filter((a) => a.series_id !== seriesId);
  }
};

export const deleteAppointmentAsync = async (id) => {
  const appointmentId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    await window.electronAPI.database.deleteAppointment(appointmentId);
  }

  memoryStore.appointments = memoryStore.appointments.filter(
    (appointment) => appointment.id !== appointmentId
  );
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

export const getPatientNotes = (patientId) => {
  const id = toNumber(patientId);
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .getPatientNotes(id)
      .then((notes) => {
        if (notes) {
          memoryStore.patient_notes = memoryStore.patient_notes.filter((n) => n.patient_id !== id);
          memoryStore.patient_notes.push(...notes);
        }
      })
      .catch((e) => reportReadFailure('getPatientNotes', e));
  }
  return memoryStore.patient_notes
    .filter((note) => note.patient_id === id)
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
};

export const getPatientNotesAsync = async (patientId) => {
  const id = toNumber(patientId);
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const notes = await window.electronAPI.database.getPatientNotes(id);
      if (notes) {
        memoryStore.patient_notes = memoryStore.patient_notes.filter((n) => n.patient_id !== id);
        memoryStore.patient_notes.push(...notes);
        return notes.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
      }
    } catch (e) {
      // Silent fail
    }
  }
  return memoryStore.patient_notes
    .filter((note) => note.patient_id === id)
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
};

export const addPatientNote = (patientId, note) => {
  const id = toNumber(patientId);
  const createdAt = new Date().toISOString();

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .addPatientNote(id, note)
      .catch((e) => reportWriteFailure('addPatientNote', e));
  }

  const newNote = {
    id: memoryIds.patient_notes++,
    patient_id: id,
    note: note.note,
    note_type: note.note_type || 'general',
    created_at: createdAt,
  };
  memoryStore.patient_notes.push(newNote);
  return newNote;
};

export const updatePatientNote = (noteId, updates) => {
  const id = toNumber(noteId);

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .updatePatientNote(id, updates)
      .catch((e) => reportWriteFailure('updatePatientNote', e));
  }

  const existing = memoryStore.patient_notes.find((n) => n.id === id);
  if (existing) {
    Object.assign(existing, updates);
  }
};

export const deletePatientNote = (noteId) => {
  const id = toNumber(noteId);

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .deletePatientNote(id)
      .catch((e) => reportWriteFailure('deletePatientNote', e));
  }

  const idx = memoryStore.patient_notes.findIndex((n) => n.id === id);
  if (idx !== -1) memoryStore.patient_notes.splice(idx, 1);
};

// ============================================
// Patient Instructions Functions
// ============================================

export const getPatientInstructionsAsync = async (patientId) => {
  const id = toNumber(patientId);
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const records = await window.electronAPI.database.getPatientInstructions(id);
      if (records) {
        memoryStore.patient_instructions = [
          ...memoryStore.patient_instructions.filter((r) => r.patient_id !== id),
          ...records,
        ];
        return records;
      }
    } catch {
      /* fall through */
    }
  }
  return memoryStore.patient_instructions.filter((r) => r.patient_id === id);
};

export const addPatientInstruction = (patientId, record) => {
  const id = toNumber(patientId);
  const issuedAt = new Date().toISOString();
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .addPatientInstruction(id, record)
      .catch((e) => reportWriteFailure('addPatientInstruction', e));
  }
  const newRecord = {
    id: memoryIds.patient_instructions++,
    patient_id: id,
    ...record,
    issued_at: issuedAt,
  };
  memoryStore.patient_instructions.push(newRecord);
  return newRecord;
};

export const deletePatientInstruction = (id) => {
  const numId = toNumber(id);
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .deletePatientInstruction(numId)
      .catch((e) => reportWriteFailure('deletePatientInstruction', e));
  }
  const idx = memoryStore.patient_instructions.findIndex((r) => r.id === numId);
  if (idx !== -1) memoryStore.patient_instructions.splice(idx, 1);
};

// ============================================
// Patient Reminders Functions
// ============================================

export const getPatientRemindersAsync = async (patientId) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const reminders = await window.electronAPI.database.getPatientReminders(patientId);
      if (reminders) return reminders;
    } catch {
      /* silent */
    }
  }
  return memoryStore.patient_reminders.filter((r) => r.patient_id === toNumber(patientId));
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
  return memoryStore.patient_reminders.filter((r) => r.status === 'pending');
};

export const getPendingReminderCountAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getPendingReminderCount();
    } catch {
      /* silent */
    }
  }
  return memoryStore.patient_reminders.filter((r) => r.status === 'pending').length;
};

export const addPatientReminder = (patientId, reminder) => {
  const createdAt = new Date().toISOString();
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .addPatientReminder(patientId, reminder)
      .catch((e) => reportWriteFailure('addPatientReminder', e));
  }
  const id = Date.now();
  const newReminder = {
    ...reminder,
    id,
    patient_id: toNumber(patientId),
    status: 'pending',
    created_at: createdAt,
  };
  memoryStore.patient_reminders.push(newReminder);
  return id;
};

export const updateReminderStatus = (id, status) => {
  const numId = toNumber(id);
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .updateReminderStatus(numId, status)
      .catch((e) => reportWriteFailure('updateReminderStatus', e));
  }
  const r = memoryStore.patient_reminders.find((r) => r.id === numId);
  if (r) {
    r.status = status;
    r.completed_at = status === 'completed' ? new Date().toISOString() : null;
  }
};

export const updateReminder = (id, updates) => {
  const numId = toNumber(id);
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .updateReminder(numId, updates)
      .catch((e) => reportWriteFailure('updateReminder', e));
  }
  const r = memoryStore.patient_reminders.find((r) => r.id === numId);
  if (r) Object.assign(r, updates);
};

export const deleteReminder = (id) => {
  const numId = toNumber(id);
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .deleteReminder(numId)
      .catch((e) => reportWriteFailure('deleteReminder', e));
  }
  const idx = memoryStore.patient_reminders.findIndex((r) => r.id === numId);
  if (idx !== -1) memoryStore.patient_reminders.splice(idx, 1);
};

// ============================================
// Analytics Functions
// ============================================

export const getPatientCount = () => {
  return memoryStore.patients.length;
};

export const getTodayAppointmentCount = () => {
  const _d = new Date();
  const today = `${_d.getFullYear()}-${String(_d.getMonth() + 1).padStart(2, '0')}-${String(_d.getDate()).padStart(2, '0')}`;
  return memoryStore.appointments.filter((apt) => apt.appointment_date === today).length;
};

export const getPendingBillingTotal = () => {
  return memoryStore.billing
    .filter((item) => item.status !== 'paid')
    .reduce((sum, item) => sum + parseFloat(item.amount || 0), 0);
};

export const getUpcomingAppointments = (limit = 5) => {
  const _d = new Date();
  const today = `${_d.getFullYear()}-${String(_d.getMonth() + 1).padStart(2, '0')}-${String(_d.getDate()).padStart(2, '0')}`;
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .getUpcomingAppointments(limit)
      .then((appointments) => {
        // Optionally update memory store
      })
      .catch((e) => reportReadFailure('getUpcomingAppointments', e));
  }
  return memoryStore.appointments
    .filter((apt) => apt.appointment_date >= today && apt.status === 'scheduled')
    .sort((a, b) => {
      if (a.appointment_date === b.appointment_date) {
        return a.appointment_time.localeCompare(b.appointment_time);
      }
      return a.appointment_date.localeCompare(b.appointment_date);
    })
    .slice(0, limit);
};

export const getRecentPatients = (limit = 5) => {
  return [...memoryStore.patients]
    .sort((a, b) => (b.last_visit || '').localeCompare(a.last_visit || ''))
    .slice(0, limit);
};

export const getAllBillingItems = () => {
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .getAllBillingItems()
      .then((items) => {
        if (items) {
          memoryStore.billing = items;
        }
      })
      .catch((e) => reportReadFailure('getAllBillingItems', e));
  }
  return memoryStore.billing
    .map((item) => {
      const patient = memoryStore.patients.find((p) => p.id === item.patient_id);
      return {
        ...item,
        patient_name: patient ? `${patient.first_name} ${patient.last_name}` : 'Unknown',
      };
    })
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
};

export const getAllBillingItemsAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const items = await window.electronAPI.database.getAllBillingItems();
      if (items) {
        memoryStore.billing = items;
      }
    } catch (e) {
      // Silent fail
    }
  }
  return memoryStore.billing
    .map((item) => {
      const patient = memoryStore.patients.find((p) => p.id === item.patient_id);
      return {
        ...item,
        patient_name: patient ? `${patient.first_name} ${patient.last_name}` : 'Unknown',
      };
    })
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
};

export const getBillingStats = () => {
  const now = new Date();
  const startOfMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;

  // Calculate total outstanding as (amount - paid_amount) for unpaid items
  const totalOutstanding = memoryStore.billing
    .filter((item) => item.status !== 'paid')
    .reduce((sum, item) => {
      const amount = parseFloat(item.amount || 0);
      const paidAmount = parseFloat(item.paid_amount || 0);
      return sum + (amount - paidAmount);
    }, 0);

  // Calculate paid this month - should sum paid_amount, not amount
  const paidThisMonth = memoryStore.billing
    .filter((item) => item.created_at >= startOfMonth)
    .reduce((sum, item) => sum + parseFloat(item.paid_amount || 0), 0);

  return { totalOutstanding, paidThisMonth };
};

export const getAppointmentStats = () => {
  const total = memoryStore.appointments.length;
  const completed = memoryStore.appointments.filter((apt) => apt.status === 'completed').length;
  const cancelled = memoryStore.appointments.filter((apt) => apt.status === 'cancelled').length;
  return { total, completed, cancelled };
};

export const getTreatmentStats = () => {
  const procedures = {};
  memoryStore.treatment_plans.forEach((plan) => {
    const name = plan.procedure_name || 'Unknown';
    procedures[name] = (procedures[name] || 0) + 1;
  });
  return Object.entries(procedures)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
};

// ============================================
// Procedure Templates Functions
// ============================================

export const getProcedureTemplates = () => {
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .getProcedureTemplates()
      .then((templates) => {
        if (templates && templates.length > 0) {
          memoryStore.procedure_templates = templates;
        }
      })
      .catch((e) => reportReadFailure('getProcedureTemplates', e));
  }
  return [...memoryStore.procedure_templates].sort((a, b) => {
    if (a.category !== b.category) {
      return (a.category || '').localeCompare(b.category || '');
    }
    return (a.code || '').localeCompare(b.code || '');
  });
};

export const getProcedureTemplatesAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const templates = await window.electronAPI.database.getProcedureTemplates();
      if (templates) {
        memoryStore.procedure_templates = templates;
        if (templates.length === 0) {
          // Auto-seed from static procedures on first empty load
          const { procedures: defaultProcs } = await import('../data/procedures');
          seedProcedureTemplates(defaultProcs);
          return [...memoryStore.procedure_templates];
        }
        return templates;
      }
    } catch (e) {
      // Silent fail
    }
  }

  // Auto-seed in-memory if empty
  if (memoryStore.procedure_templates.length === 0) {
    const { procedures: defaultProcs } = await import('../data/procedures');
    seedProcedureTemplates(defaultProcs);
  }

  return [...memoryStore.procedure_templates].sort((a, b) => {
    if (a.category !== b.category) {
      return (a.category || '').localeCompare(b.category || '');
    }
    return (a.code || '').localeCompare(b.code || '');
  });
};

export const getProcedureTemplateByCode = (code) => {
  return memoryStore.procedure_templates.find((p) => p.code === code) || null;
};

export const addProcedureTemplate = (template) => {
  const createdAt = new Date().toISOString();

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .addProcedureTemplate(template)
      .catch((e) => reportWriteFailure('addProcedureTemplate', e));
  }

  const id = memoryIds.procedure_templates++;
  const newTemplate = {
    ...template,
    id,
    is_custom: template.is_custom !== undefined ? template.is_custom : 1,
    created_at: createdAt,
  };
  memoryStore.procedure_templates.push(newTemplate);
  return id;
};

export const updateProcedureTemplate = (id, template) => {
  const templateId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .updateProcedureTemplate(templateId, template)
      .catch((e) => reportWriteFailure('updateProcedureTemplate', e));
  }

  const existing = memoryStore.procedure_templates.find((p) => p.id === templateId);
  if (existing) {
    Object.assign(existing, template);
  }
};

export const deleteProcedureTemplate = (id) => {
  const templateId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .deleteProcedureTemplate(templateId)
      .catch((e) => reportWriteFailure('deleteProcedureTemplate', e));
  }

  const idx = memoryStore.procedure_templates.findIndex((p) => p.id === templateId);
  if (idx !== -1) {
    memoryStore.procedure_templates.splice(idx, 1);
  }
};

// Delete all built-in procedure templates (keep only custom ones)
export const deleteBuiltInProcedureTemplates = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      await window.electronAPI.database.deleteBuiltInProcedureTemplates();
    } catch (e) {
      // Silent fail
    }
  }

  // Filter out built-in templates (keep only custom ones)
  memoryStore.procedure_templates = memoryStore.procedure_templates.filter(
    (p) => p.is_custom === 1
  );
  return memoryStore.procedure_templates.length;
};

export const getProcedureTemplateCount = () => {
  return memoryStore.procedure_templates.length;
};

export const seedProcedureTemplates = (procedures) => {
  const count = getProcedureTemplateCount();
  if (count > 0) return false;

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .seedProcedureTemplates(procedures)
      .catch((e) => reportWriteFailure('seedProcedureTemplates', e));
  }

  procedures.forEach((proc) => {
    addProcedureTemplate({
      code: proc.code,
      name: proc.name,
      category: proc.category,
      cost: proc.cost,
      is_custom: 0,
    });
  });
  return true;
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
      // Silent fail — fall through to localStorage as read-only fallback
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
      // Silent fail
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
        memoryStore.inventory = items;
        return items;
      }
    } catch (e) {
      // Silent fail
    }
  }
  return memoryStore.inventory || [];
};

export const getInventoryItemByIdAsync = async (id) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getInventoryItemById(id);
    } catch (e) {
      // Silent fail
    }
  }
  return (memoryStore.inventory || []).find((item) => item.id === toNumber(id)) || null;
};

export const addInventoryItem = (item) => {
  const createdAt = new Date().toISOString();

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .addInventoryItem(item)
      .catch((e) => reportWriteFailure('addInventoryItem', e));
  }

  const id = memoryIds.inventory ? memoryIds.inventory++ : Date.now();
  const newItem = { ...item, id, created_at: createdAt, updated_at: createdAt };
  if (!memoryStore.inventory) memoryStore.inventory = [];
  memoryStore.inventory.push(newItem);
  return id;
};

export const updateInventoryItem = (id, item) => {
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .updateInventoryItem(id, item)
      .catch((e) => reportWriteFailure('updateInventoryItem', e));
  }

  const existing = (memoryStore.inventory || []).find((i) => i.id === toNumber(id));
  if (existing) {
    Object.assign(existing, item, { updated_at: new Date().toISOString() });
  }
};

export const deleteInventoryItem = (id) => {
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .deleteInventoryItem(id)
      .catch((e) => reportWriteFailure('deleteInventoryItem', e));
  }

  memoryStore.inventory = (memoryStore.inventory || []).filter((i) => i.id !== toNumber(id));
};

export const adjustInventoryStock = (id, adjustment) => {
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .adjustInventoryStock(id, adjustment)
      .catch((e) => reportWriteFailure('adjustInventoryStock', e));
  }

  const existing = (memoryStore.inventory || []).find((i) => i.id === toNumber(id));
  if (existing) {
    existing.quantity = (existing.quantity || 0) + adjustment;
    existing.updated_at = new Date().toISOString();
  }
};

export const getLowStockItemsAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getLowStockItems();
    } catch (e) {
      // Silent fail
    }
  }
  return (memoryStore.inventory || []).filter(
    (i) => i.quantity <= i.min_stock_level && i.min_stock_level > 0
  );
};

// ============================================
// Expense Categories Functions
// ============================================

export const getExpenseCategoriesAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const categories = await window.electronAPI.database.getExpenseCategories();
      if (categories) {
        memoryStore.expense_categories = categories;
        return categories;
      }
    } catch (e) {
      // Silent fail
    }
  }
  return memoryStore.expense_categories || [];
};

export const addExpenseCategory = (category) => {
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .addExpenseCategory(category)
      .catch((e) => reportWriteFailure('addExpenseCategory', e));
  }

  const id = Date.now();
  const newCategory = { ...category, id };
  if (!memoryStore.expense_categories) memoryStore.expense_categories = [];
  memoryStore.expense_categories.push(newCategory);
  return id;
};

export const updateExpenseCategory = (id, category) => {
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .updateExpenseCategory(id, category)
      .catch((e) => reportWriteFailure('updateExpenseCategory', e));
  }

  const existing = (memoryStore.expense_categories || []).find((c) => c.id === toNumber(id));
  if (existing) {
    Object.assign(existing, category);
  }
};

export const deleteExpenseCategory = (id) => {
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .deleteExpenseCategory(id)
      .catch((e) => reportWriteFailure('deleteExpenseCategory', e));
  }

  memoryStore.expense_categories = (memoryStore.expense_categories || []).filter(
    (c) => c.id !== toNumber(id)
  );
};

// ============================================
// Expenses Functions
// ============================================

export const getExpensesAsync = async (dateRange = null) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const expenses = await window.electronAPI.database.getExpenses(dateRange);
      if (expenses) {
        memoryStore.expenses = expenses;
        return expenses;
      }
    } catch (e) {
      // Silent fail
    }
  }
  return memoryStore.expenses || [];
};

export const getExpenseByIdAsync = async (id) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getExpenseById(id);
    } catch (e) {
      // Silent fail
    }
  }
  return (memoryStore.expenses || []).find((e) => e.id === toNumber(id)) || null;
};

export const addExpense = (expense) => {
  const createdAt = new Date().toISOString();

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .addExpense(expense)
      .catch((e) => reportWriteFailure('addExpense', e));
  }

  const id = Date.now();
  const newExpense = { ...expense, id, created_at: createdAt };
  if (!memoryStore.expenses) memoryStore.expenses = [];
  memoryStore.expenses.push(newExpense);
  return id;
};

export const updateExpense = (id, expense) => {
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .updateExpense(id, expense)
      .catch((e) => reportWriteFailure('updateExpense', e));
  }

  const existing = (memoryStore.expenses || []).find((e) => e.id === toNumber(id));
  if (existing) {
    Object.assign(existing, expense);
  }
};

export const deleteExpense = (id) => {
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .deleteExpense(id)
      .catch((e) => reportWriteFailure('deleteExpense', e));
  }

  memoryStore.expenses = (memoryStore.expenses || []).filter((e) => e.id !== toNumber(id));
};

export const getExpenseSummaryAsync = async (dateRange = null) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getExpenseSummary(dateRange);
    } catch (e) {
      // Silent fail
    }
  }
  // Calculate from memory store
  const expenses = memoryStore.expenses || [];
  const summary = {};
  expenses.forEach((exp) => {
    if (!summary[exp.category]) {
      summary[exp.category] = { category: exp.category, total: 0, count: 0 };
    }
    summary[exp.category].total += exp.amount || 0;
    summary[exp.category].count++;
  });
  return Object.values(summary).sort((a, b) => b.total - a.total);
};

export const getTotalExpensesAsync = async (dateRange = null) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getTotalExpenses(dateRange);
    } catch (e) {
      // Silent fail
    }
  }
  return (memoryStore.expenses || []).reduce((sum, e) => sum + (e.amount || 0), 0);
};

// ============================================
// Labs Functions
// ============================================

export const getLabsAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const labs = await window.electronAPI.database.getLabs();
      if (labs) {
        memoryStore.labs = labs;
        return labs;
      }
    } catch (e) {
      // Silent fail
    }
  }
  return memoryStore.labs || [];
};

export const getLabByIdAsync = async (id) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getLabById(id);
    } catch (e) {
      // Silent fail
    }
  }
  return (memoryStore.labs || []).find((l) => l.id === toNumber(id)) || null;
};

export const addLab = (lab) => {
  const createdAt = new Date().toISOString();

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database.addLab(lab).catch((e) => reportWriteFailure('addLab', e));
  }

  const id = Date.now();
  const newLab = { ...lab, id, created_at: createdAt };
  if (!memoryStore.labs) memoryStore.labs = [];
  memoryStore.labs.push(newLab);
  return id;
};

export const updateLab = (id, lab) => {
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database.updateLab(id, lab).catch((e) => reportWriteFailure('updateLab', e));
  }

  const existing = (memoryStore.labs || []).find((l) => l.id === toNumber(id));
  if (existing) {
    Object.assign(existing, lab);
  }
};

export const deleteLab = (id) => {
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database.deleteLab(id).catch((e) => reportWriteFailure('deleteLab', e));
  }

  memoryStore.labs = (memoryStore.labs || []).filter((l) => l.id !== toNumber(id));
};

// ============================================
// Lab Requests Functions
// ============================================

export const getLabRequestsAsync = async (patientId = null) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      const requests = await window.electronAPI.database.getLabRequests(patientId);
      if (requests) {
        if (patientId) {
          // Update only this patient's requests
          memoryStore.lab_requests = (memoryStore.lab_requests || []).filter(
            (r) => r.patient_id !== toNumber(patientId)
          );
          memoryStore.lab_requests.push(...requests);
        } else {
          memoryStore.lab_requests = requests;
        }
        return requests;
      }
    } catch (e) {
      // Silent fail
    }
  }
  const allRequests = memoryStore.lab_requests || [];
  if (patientId) {
    return allRequests.filter((r) => r.patient_id === toNumber(patientId));
  }
  return allRequests;
};

export const getLabRequestByIdAsync = async (id) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getLabRequestById(id);
    } catch (e) {
      // Silent fail
    }
  }
  return (memoryStore.lab_requests || []).find((r) => r.id === toNumber(id)) || null;
};

export const addLabRequest = (request) => {
  const createdAt = new Date().toISOString();

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .addLabRequest(request)
      .catch((e) => reportWriteFailure('addLabRequest', e));
  }

  const id = Date.now();
  const newRequest = { ...request, id, created_at: createdAt, status: request.status || 'pending' };
  if (!memoryStore.lab_requests) memoryStore.lab_requests = [];
  memoryStore.lab_requests.push(newRequest);
  return id;
};

export const updateLabRequest = (id, request) => {
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .updateLabRequest(id, request)
      .catch((e) => reportWriteFailure('updateLabRequest', e));
  }

  const existing = (memoryStore.lab_requests || []).find((r) => r.id === toNumber(id));
  if (existing) {
    Object.assign(existing, request);
  }
};

export const deleteLabRequest = (id) => {
  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .deleteLabRequest(id)
      .catch((e) => reportWriteFailure('deleteLabRequest', e));
  }

  memoryStore.lab_requests = (memoryStore.lab_requests || []).filter((r) => r.id !== toNumber(id));
};

export const getPendingLabRequestsAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getPendingLabRequests();
    } catch (e) {
      // Silent fail
    }
  }
  return (memoryStore.lab_requests || []).filter(
    (r) => !['received', 'delivered'].includes(r.status)
  );
};

export const getPendingLabRequestCountAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getPendingLabRequestCount();
    } catch (e) {
      // Silent fail
    }
  }
  return (memoryStore.lab_requests || []).filter(
    (r) => !['received', 'delivered'].includes(r.status)
  ).length;
};

export const getCompletedAppointmentsTodayAsync = async () => {
  const _d = new Date();
  const today = `${_d.getFullYear()}-${String(_d.getMonth() + 1).padStart(2, '0')}-${String(_d.getDate()).padStart(2, '0')}`;
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return (await window.electronAPI.database.getCompletedAppointmentsToday?.()) || 0;
    } catch (e) {
      // Silent fail
    }
  }
  return memoryStore.appointments.filter(
    (apt) => apt.appointment_date === today && apt.status === 'completed'
  ).length;
};

export const getWeeklyRevenueAsync = async ({ start, end }) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return (await window.electronAPI.database.getWeeklyRevenue?.({ start, end })) || 0;
    } catch (e) {
      // Silent fail
    }
  }
  return memoryStore.billing
    .filter((item) => item.status === 'paid' && item.date >= start && item.date <= end)
    .reduce((sum, item) => sum + parseFloat(item.amount || 0), 0);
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
        memoryStore.prescription_templates = templates;
        return templates;
      }
    } catch (e) {
      // Silent fail
    }
  }
  return memoryStore.prescription_templates || [];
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
    window.electronAPI.database
      .addPrescriptionTemplate?.(newTemplate)
      .catch((e) => reportWriteFailure('addPrescriptionTemplate', e));
  }

  if (!memoryStore.prescription_templates) memoryStore.prescription_templates = [];
  memoryStore.prescription_templates.push(newTemplate);
  return id;
};

export const updatePrescriptionTemplate = (id, template) => {
  const templateId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .updatePrescriptionTemplate?.(templateId, template)
      .catch((e) => reportWriteFailure('updatePrescriptionTemplate', e));
  }

  const existing = (memoryStore.prescription_templates || []).find((t) => t.id === templateId);
  if (existing) {
    Object.assign(existing, template);
  }
};

export const deletePrescriptionTemplate = (id) => {
  const templateId = toNumber(id);

  if (hasIPC && ipcDbAvailable !== false) {
    window.electronAPI.database
      .deletePrescriptionTemplate?.(templateId)
      .catch((e) => reportWriteFailure('deletePrescriptionTemplate', e));
  }

  memoryStore.prescription_templates = (memoryStore.prescription_templates || []).filter(
    (t) => t.id !== templateId
  );
};

// ============================================
// Payment Plans Functions
// ============================================

export const getPaymentPlansAsync = async (patientId = null) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getPaymentPlans(patientId);
    } catch (e) {
      // Silent fail
    }
  }
  const plans = memoryStore.payment_plans || [];
  return patientId ? plans.filter((p) => p.patient_id === toNumber(patientId)) : plans;
};

export const addPaymentPlanAsync = async (plan) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.addPaymentPlan(plan);
    } catch (e) {
      // Silent fail
    }
  }

  const id = Date.now();
  const newPlan = { ...plan, id, created_at: new Date().toISOString() };
  if (!memoryStore.payment_plans) memoryStore.payment_plans = [];
  memoryStore.payment_plans.push(newPlan);
  return id;
};

export const updatePaymentPlanAsync = async (id, plan) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.updatePaymentPlan(id, plan);
    } catch (e) {
      // Silent fail
    }
  }

  const existing = (memoryStore.payment_plans || []).find((p) => p.id === toNumber(id));
  if (existing) {
    Object.assign(existing, plan);
  }
};

export const deletePaymentPlanAsync = async (id) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.deletePaymentPlan(id);
    } catch (e) {
      // Silent fail
    }
  }

  memoryStore.payment_plans = (memoryStore.payment_plans || []).filter(
    (p) => p.id !== toNumber(id)
  );
};

export const getPaymentInstallmentsAsync = async (planId) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getPaymentInstallments(planId);
    } catch (e) {
      // Silent fail
    }
  }
  return (memoryStore.payment_installments || []).filter((i) => i.plan_id === toNumber(planId));
};

// ============================================
// Providers Functions
// ============================================

export const getProvidersAsync = async () => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.getProviders();
    } catch (e) {
      // Silent fail
    }
  }
  return memoryStore.providers || [];
};

export const addProviderAsync = async (provider) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.addProvider(provider);
    } catch (e) {
      // Silent fail
    }
  }

  const id = Date.now();
  const newProvider = { ...provider, id, created_at: new Date().toISOString() };
  if (!memoryStore.providers) memoryStore.providers = [];
  memoryStore.providers.push(newProvider);
  return id;
};

export const updateProviderAsync = async (id, provider) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.updateProvider(id, provider);
    } catch (e) {
      // Silent fail
    }
  }

  const existing = (memoryStore.providers || []).find((p) => p.id === toNumber(id));
  if (existing) {
    Object.assign(existing, provider);
  }
};

export const deleteProviderAsync = async (id) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.deleteProvider(id);
    } catch (e) {
      // Silent fail
    }
  }

  memoryStore.providers = (memoryStore.providers || []).filter((p) => p.id !== toNumber(id));
};

// ============================================
// Global Search Function
// ============================================

export const globalSearchAsync = async (query, limit = 20) => {
  if (hasIPC && ipcDbAvailable !== false) {
    try {
      return await window.electronAPI.database.globalSearch(query, limit);
    } catch (e) {
      // Silent fail
    }
  }

  // Fallback in-memory search
  const searchLower = query.toLowerCase();
  return {
    patients: (memoryStore.patients || [])
      .filter((p) => {
        const name = `${p.first_name} ${p.last_name}`.toLowerCase();
        return name.includes(searchLower) || (p.phone || '').includes(searchLower);
      })
      .slice(0, limit),
    appointments: [],
    billing: [],
  };
};
