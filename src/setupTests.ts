import '@testing-library/jest-dom';
import { TextEncoder, TextDecoder } from 'util';
global.TextEncoder = TextEncoder as typeof global.TextEncoder;
(global as typeof globalThis & { TextDecoder: typeof TextDecoder }).TextDecoder = TextDecoder;

// Mock window.electronAPI for renderer process tests
Object.defineProperty(window, 'electronAPI', {
  value: {
    database: {
      isAvailable: jest.fn().mockResolvedValue(true),
      getPath: jest.fn().mockResolvedValue('/mock/path/database.db'),
      getPatients: jest.fn().mockResolvedValue([]),
      getPatientById: jest.fn().mockResolvedValue(null),
      addPatient: jest.fn().mockResolvedValue(1),
      updatePatient: jest.fn().mockResolvedValue(undefined),
      deletePatient: jest.fn().mockResolvedValue(undefined),
      getDentalChart: jest.fn().mockResolvedValue(null),
      getAllDentalCharts: jest.fn().mockResolvedValue([]),
      upsertDentalChart: jest.fn().mockResolvedValue(undefined),
      getTreatmentPlans: jest.fn().mockResolvedValue([]),
      getAllTreatmentPlans: jest.fn().mockResolvedValue([]),
      addTreatmentPlan: jest.fn().mockResolvedValue(undefined),
      updateTreatmentPlan: jest.fn().mockResolvedValue(undefined),
      deleteTreatmentPlan: jest.fn().mockResolvedValue(undefined),
      getPrescriptions: jest.fn().mockResolvedValue([]),
      getAllPrescriptions: jest.fn().mockResolvedValue([]),
      addPrescription: jest.fn().mockResolvedValue(undefined),
      updatePrescription: jest.fn().mockResolvedValue(undefined),
      deletePrescription: jest.fn().mockResolvedValue(undefined),
      getBillingItems: jest.fn().mockResolvedValue([]),
      addBillingItem: jest.fn().mockResolvedValue(undefined),
      updateBillingStatus: jest.fn().mockResolvedValue(undefined),
      deleteBillingItem: jest.fn().mockResolvedValue(undefined),
      getPatientImages: jest.fn().mockResolvedValue([]),
      getAllPatientImages: jest.fn().mockResolvedValue([]),
      addPatientImage: jest.fn().mockResolvedValue(undefined),
      deletePatientImage: jest.fn().mockResolvedValue(undefined),
      getAppointments: jest.fn().mockResolvedValue([]),
      getAppointmentsByPatient: jest.fn().mockResolvedValue([]),
      addAppointment: jest.fn().mockResolvedValue(1),
      updateAppointment: jest.fn().mockResolvedValue(undefined),
      deleteAppointment: jest.fn().mockResolvedValue(undefined),
      getPatientNotes: jest.fn().mockResolvedValue([]),
      addPatientNote: jest.fn().mockResolvedValue({ id: 1 }),
      updatePatientNote: jest.fn().mockResolvedValue(undefined),
      deletePatientNote: jest.fn().mockResolvedValue(undefined),
      getProcedureTemplates: jest.fn().mockResolvedValue([]),
      addProcedureTemplate: jest.fn().mockResolvedValue(1),
      updateProcedureTemplate: jest.fn().mockResolvedValue(undefined),
      deleteProcedureTemplate: jest.fn().mockResolvedValue(undefined),
      getClinicInfo: jest.fn().mockResolvedValue(null),
      setClinicInfo: jest.fn().mockResolvedValue(undefined),
      getInventoryItems: jest.fn().mockResolvedValue([]),
      getExpenseCategories: jest.fn().mockResolvedValue([]),
      getExpenses: jest.fn().mockResolvedValue([]),
      getLabs: jest.fn().mockResolvedValue([]),
      getLabRequests: jest.fn().mockResolvedValue([]),
      getProviders: jest.fn().mockResolvedValue([]),
      getPaymentPlans: jest.fn().mockResolvedValue([]),
      globalSearch: jest.fn().mockResolvedValue({ patients: [], appointments: [], billing: [] }),
      generatePatientCode: jest.fn().mockResolvedValue('PT-0001'),
      getAllBillingItems: jest.fn().mockResolvedValue([]),
      getUpcomingAppointments: jest.fn().mockResolvedValue([]),
      authenticateUser: jest.fn().mockResolvedValue(null),
      getUserById: jest.fn().mockResolvedValue(null),
      getUsers: jest.fn().mockResolvedValue([]),
      addUser: jest.fn().mockResolvedValue(1),
      updateUser: jest.fn().mockResolvedValue(undefined),
      deleteUser: jest.fn().mockResolvedValue(undefined),
    },
    getAppVersion: jest.fn().mockResolvedValue('1.0.0'),
    getDataPath: jest.fn().mockReturnValue('/mock/data/path'),
    reminders: {
      getSettings: jest.fn().mockResolvedValue({ enabled: true, reminderMinutes: 15 }),
      setSettings: jest.fn().mockResolvedValue({ enabled: true, reminderMinutes: 15 }),
      testNotification: jest.fn().mockResolvedValue({ success: true, message: 'Test sent' }),
    },
    email: {
      getSmtpSettings: jest.fn().mockResolvedValue({}),
      setSmtpSettings: jest.fn().mockResolvedValue({ success: true }),
      testEmail: jest.fn().mockResolvedValue({ success: true }),
    },
  },
  writable: true,
});

// Mock localStorage
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, value: string) => {
      store[key] = value.toString();
    },
    removeItem: (key: string) => {
      delete store[key];
    },
    clear: () => {
      store = {};
    },
  };
})();

Object.defineProperty(window, 'localStorage', {
  value: localStorageMock,
});

// Mock matchMedia
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: jest.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: jest.fn(),
    removeListener: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    dispatchEvent: jest.fn(),
  })),
});

// Mock ResizeObserver
class ResizeObserverMock {
  observe = jest.fn();
  unobserve = jest.fn();
  disconnect = jest.fn();
}

Object.defineProperty(window, 'ResizeObserver', {
  writable: true,
  value: ResizeObserverMock,
});

// Mock URL.createObjectURL
Object.defineProperty(URL, 'createObjectURL', {
  writable: true,
  value: jest.fn(() => 'mock-url'),
});

Object.defineProperty(URL, 'revokeObjectURL', {
  writable: true,
  value: jest.fn(),
});

// Suppress console errors during tests (optional, can be removed)
const originalError = console.error;
beforeAll(() => {
  console.error = (...args: unknown[]) => {
    if (
      typeof args[0] === 'string' &&
      (args[0].includes('Warning: ReactDOM.render is no longer supported') ||
        args[0].includes('Warning: An update to'))
    ) {
      return;
    }
    originalError.call(console, ...args);
  };
});

afterAll(() => {
  console.error = originalError;
});
