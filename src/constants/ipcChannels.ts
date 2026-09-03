/**
 * IPC Channel constants for main/renderer process communication
 * Centralizes all channel names to prevent typos and enable easy refactoring
 */

export const IPC_CHANNELS = {
  // App
  GET_APP_PATH: 'get-app-path',
  GET_APP_VERSION: 'get-app-version',
  GET_DATA_PATH: 'get-data-path',
  LOG: 'log',

  // Database - General
  DB_IS_AVAILABLE: 'db-is-available',
  DB_GET_PATH: 'db-get-path',

  // Database - Patients
  DB_GENERATE_PATIENT_CODE: 'db-generate-patient-code',
  DB_GET_PATIENTS: 'db-get-patients',
  DB_GET_PATIENT_BY_ID: 'db-get-patient-by-id',
  DB_ADD_PATIENT: 'db-add-patient',
  DB_UPDATE_PATIENT: 'db-update-patient',
  DB_DELETE_PATIENT: 'db-delete-patient',

  // Database - Dental Charts
  DB_GET_DENTAL_CHART: 'db-get-dental-chart',
  DB_GET_ALL_DENTAL_CHARTS: 'db-get-all-dental-charts',
  DB_UPSERT_DENTAL_CHART: 'db-upsert-dental-chart',

  // Database - Treatment Plans
  DB_GET_TREATMENT_PLANS: 'db-get-treatment-plans',
  DB_GET_ALL_TREATMENT_PLANS: 'db-get-all-treatment-plans',
  DB_ADD_TREATMENT_PLAN: 'db-add-treatment-plan',
  DB_UPDATE_TREATMENT_PLAN: 'db-update-treatment-plan',
  DB_DELETE_TREATMENT_PLAN: 'db-delete-treatment-plan',

  // Database - Prescriptions
  DB_GET_PRESCRIPTIONS: 'db-get-prescriptions',
  DB_GET_ALL_PRESCRIPTIONS: 'db-get-all-prescriptions',
  DB_ADD_PRESCRIPTION: 'db-add-prescription',
  DB_UPDATE_PRESCRIPTION: 'db-update-prescription',
  DB_DELETE_PRESCRIPTION: 'db-delete-prescription',

  // Database - Billing
  DB_GET_BILLING_ITEMS: 'db-get-billing-items',
  DB_ADD_BILLING_ITEM: 'db-add-billing-item',
  DB_UPDATE_BILLING_STATUS: 'db-update-billing-status',
  DB_DELETE_BILLING_ITEM: 'db-delete-billing-item',
  DB_GET_BILLING_BALANCE: 'db-get-billing-balance',
  DB_GET_ALL_BILLING_ITEMS: 'db-get-all-billing-items',
  DB_GET_BILLING_STATS: 'db-get-billing-stats',

  // Database - Patient Images
  DB_GET_PATIENT_IMAGES: 'db-get-patient-images',
  DB_GET_ALL_PATIENT_IMAGES: 'db-get-all-patient-images',
  DB_ADD_PATIENT_IMAGE: 'db-add-patient-image',
  DB_DELETE_PATIENT_IMAGE: 'db-delete-patient-image',

  // Database - Appointments
  DB_GET_APPOINTMENTS: 'db-get-appointments',
  DB_GET_APPOINTMENTS_BY_PATIENT: 'db-get-appointments-by-patient',
  DB_ADD_APPOINTMENT: 'db-add-appointment',
  DB_UPDATE_APPOINTMENT: 'db-update-appointment',
  DB_DELETE_APPOINTMENT: 'db-delete-appointment',
  DB_CHECK_APPOINTMENT_CONFLICT: 'db-check-appointment-conflict',

  // Database - Patient Notes
  DB_GET_PATIENT_NOTES: 'db-get-patient-notes',
  DB_ADD_PATIENT_NOTE: 'db-add-patient-note',
  DB_UPDATE_PATIENT_NOTE: 'db-update-patient-note',
  DB_DELETE_PATIENT_NOTE: 'db-delete-patient-note',

  // Database - Analytics
  DB_GET_PATIENT_COUNT: 'db-get-patient-count',
  DB_GET_TODAY_APPOINTMENT_COUNT: 'db-get-today-appointment-count',
  DB_GET_PENDING_BILLING_TOTAL: 'db-get-pending-billing-total',
  DB_GET_UPCOMING_APPOINTMENTS: 'db-get-upcoming-appointments',
  DB_GET_RECENT_PATIENTS: 'db-get-recent-patients',
  DB_GET_APPOINTMENT_STATS: 'db-get-appointment-stats',
  DB_GET_TREATMENT_STATS: 'db-get-treatment-stats',

  // Database - Procedure Templates
  DB_GET_PROCEDURE_TEMPLATES: 'db-get-procedure-templates',
  DB_GET_PROCEDURE_TEMPLATE_BY_CODE: 'db-get-procedure-template-by-code',
  DB_ADD_PROCEDURE_TEMPLATE: 'db-add-procedure-template',
  DB_UPDATE_PROCEDURE_TEMPLATE: 'db-update-procedure-template',
  DB_DELETE_PROCEDURE_TEMPLATE: 'db-delete-procedure-template',
  DB_DELETE_BUILTIN_PROCEDURE_TEMPLATES: 'db-delete-builtin-procedure-templates',
  DB_GET_PROCEDURE_TEMPLATE_COUNT: 'db-get-procedure-template-count',
  DB_SEED_PROCEDURE_TEMPLATES: 'db-seed-procedure-templates',

  // Database - Inventory
  DB_GET_INVENTORY_ITEMS: 'db-get-inventory-items',
  DB_GET_INVENTORY_ITEM_BY_ID: 'db-get-inventory-item-by-id',
  DB_ADD_INVENTORY_ITEM: 'db-add-inventory-item',
  DB_UPDATE_INVENTORY_ITEM: 'db-update-inventory-item',
  DB_DELETE_INVENTORY_ITEM: 'db-delete-inventory-item',
  DB_ADJUST_INVENTORY_STOCK: 'db-adjust-inventory-stock',
  DB_GET_LOW_STOCK_ITEMS: 'db-get-low-stock-items',

  // Database - Expense Categories
  DB_GET_EXPENSE_CATEGORIES: 'db-get-expense-categories',
  DB_ADD_EXPENSE_CATEGORY: 'db-add-expense-category',
  DB_UPDATE_EXPENSE_CATEGORY: 'db-update-expense-category',
  DB_DELETE_EXPENSE_CATEGORY: 'db-delete-expense-category',

  // Database - Expenses
  DB_GET_EXPENSES: 'db-get-expenses',
  DB_GET_EXPENSE_BY_ID: 'db-get-expense-by-id',
  DB_ADD_EXPENSE: 'db-add-expense',
  DB_UPDATE_EXPENSE: 'db-update-expense',
  DB_DELETE_EXPENSE: 'db-delete-expense',
  DB_GET_EXPENSES_BY_CATEGORY: 'db-get-expenses-by-category',
  DB_GET_EXPENSE_SUMMARY: 'db-get-expense-summary',
  DB_GET_TOTAL_EXPENSES: 'db-get-total-expenses',

  // Database - Labs
  DB_GET_LABS: 'db-get-labs',
  DB_GET_LAB_BY_ID: 'db-get-lab-by-id',
  DB_ADD_LAB: 'db-add-lab',
  DB_UPDATE_LAB: 'db-update-lab',
  DB_DELETE_LAB: 'db-delete-lab',

  // Database - Lab Requests
  DB_GET_LAB_REQUESTS: 'db-get-lab-requests',
  DB_GET_LAB_REQUEST_BY_ID: 'db-get-lab-request-by-id',
  DB_ADD_LAB_REQUEST: 'db-add-lab-request',
  DB_UPDATE_LAB_REQUEST: 'db-update-lab-request',
  DB_DELETE_LAB_REQUEST: 'db-delete-lab-request',
  DB_GET_LAB_REQUESTS_BY_STATUS: 'db-get-lab-requests-by-status',
  DB_GET_PENDING_LAB_REQUESTS: 'db-get-pending-lab-requests',
  DB_GET_LAB_REQUEST_COUNT: 'db-get-lab-request-count',
  DB_GET_PENDING_LAB_REQUEST_COUNT: 'db-get-pending-lab-request-count',

  // Database - Settings
  DB_GET_CLINIC_INFO: 'db-get-clinic-info',
  DB_SET_CLINIC_INFO: 'db-set-clinic-info',

  // Database - Users
  DB_GET_USERS: 'db-get-users',
  DB_GET_USER_BY_ID: 'db-get-user-by-id',
  DB_GET_USER_BY_USERNAME: 'db-get-user-by-username',
  DB_ADD_USER: 'db-add-user',
  DB_UPDATE_USER: 'db-update-user',
  DB_DELETE_USER: 'db-delete-user',

  // Database - Activity Log
  DB_LOG_ACTIVITY: 'db-log-activity',
  DB_GET_ACTIVITY_LOG: 'db-get-activity-log',

  // Database - Providers
  DB_GET_PROVIDERS: 'db-get-providers',
  DB_GET_PROVIDER_BY_ID: 'db-get-provider-by-id',
  DB_ADD_PROVIDER: 'db-add-provider',
  DB_UPDATE_PROVIDER: 'db-update-provider',
  DB_DELETE_PROVIDER: 'db-delete-provider',

  // Database - Payment Plans
  DB_GET_PAYMENT_PLANS: 'db-get-payment-plans',
  DB_GET_PAYMENT_PLAN_BY_ID: 'db-get-payment-plan-by-id',
  DB_ADD_PAYMENT_PLAN: 'db-add-payment-plan',
  DB_UPDATE_PAYMENT_PLAN: 'db-update-payment-plan',
  DB_DELETE_PAYMENT_PLAN: 'db-delete-payment-plan',
  DB_GET_PAYMENT_INSTALLMENTS: 'db-get-payment-installments',
  DB_ADD_PAYMENT_INSTALLMENT: 'db-add-payment-installment',
  DB_UPDATE_PAYMENT_INSTALLMENT: 'db-update-payment-installment',

  // Database - Search
  DB_GLOBAL_SEARCH: 'db-global-search',

  // Auto Updater
  UPDATE_AVAILABLE: 'update-available',
  UPDATE_DOWNLOADED: 'update-downloaded',
  INSTALL_UPDATE: 'install-update',
  CHECK_FOR_UPDATES: 'check-for-updates',

  // Reminders
  GET_REMINDER_SETTINGS: 'get-reminder-settings',
  SET_REMINDER_SETTINGS: 'set-reminder-settings',
  TEST_NOTIFICATION: 'test-notification',
} as const;

export type IPCChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];

export default IPC_CHANNELS;
