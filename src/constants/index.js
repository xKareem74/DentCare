// Appointment constants
export const APPOINTMENT_STATUS = {
  SCHEDULED: 'scheduled',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
  NO_SHOW: 'no-show',
};

export const APPOINTMENT_TYPES = [
  { value: 'Checkup', label: 'Checkup' },
  { value: 'Cleaning', label: 'Cleaning' },
  { value: 'Filling', label: 'Filling' },
  { value: 'Extraction', label: 'Extraction' },
  { value: 'Root Canal', label: 'Root Canal' },
  { value: 'Crown', label: 'Crown' },
  { value: 'Consultation', label: 'Consultation' },
  { value: 'Emergency', label: 'Emergency' },
  { value: 'Follow-up', label: 'Follow-up' },
  { value: 'Treatment', label: 'Treatment' },
];

// Billing constants
export const BILLING_STATUS = {
  PENDING: 'pending',
  PAID: 'paid',
  PARTIAL: 'partial',
  OVERDUE: 'overdue',
};

export const BILLING_STATUS_CONFIG = {
  [BILLING_STATUS.PENDING]: { label: 'Pending', color: '#f59e0b', bg: '#fef3c7' },
  [BILLING_STATUS.PAID]: { label: 'Paid', color: '#10b981', bg: '#d1fae5' },
  [BILLING_STATUS.PARTIAL]: { label: 'Partial', color: '#3b82f6', bg: '#dbeafe' },
  [BILLING_STATUS.OVERDUE]: { label: 'Overdue', color: '#ef4444', bg: '#fee2e2' },
};

// Treatment plan constants
export const TREATMENT_STATUS = {
  PENDING: 'pending',
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
};

export const TREATMENT_STATUS_CONFIG = {
  [TREATMENT_STATUS.PENDING]: { label: 'Pending', color: 'text.secondary', bg: 'action.hover' },
  [TREATMENT_STATUS.IN_PROGRESS]: { label: 'In Progress', color: '#2563eb', bg: '#dbeafe' },
  [TREATMENT_STATUS.COMPLETED]: { label: 'Completed', color: '#16a34a', bg: '#dcfce7' },
  [TREATMENT_STATUS.CANCELLED]: { label: 'Cancelled', color: '#dc2626', bg: '#fee2e2' },
};

export const TREATMENT_TYPE = {
  STEP: 'step',
  PROCEDURE: 'procedure',
};

// Patient note types
export const NOTE_TYPES = {
  GENERAL: 'general',
  CLINICAL: 'clinical',
  BILLING: 'billing',
  APPOINTMENT: 'appointment',
  PERSONAL: 'personal',
};

// Avatar colors for consistent patient display
export const AVATAR_COLORS = [
  { bg: '#0ea5e9', shadow: 'rgba(14, 165, 233, 0.4)' },
  { bg: '#8b5cf6', shadow: 'rgba(139, 92, 246, 0.4)' },
  { bg: '#10b981', shadow: 'rgba(16, 185, 129, 0.4)' },
  { bg: '#f59e0b', shadow: 'rgba(245, 158, 11, 0.4)' },
  { bg: '#ec4899', shadow: 'rgba(236, 72, 153, 0.4)' },
  { bg: '#14b8a6', shadow: 'rgba(20, 184, 166, 0.4)' },
  { bg: '#ef4444', shadow: 'rgba(239, 68, 68, 0.4)' },
  { bg: '#6366f1', shadow: 'rgba(99, 102, 241, 0.4)' },
];

// Helper to get consistent avatar color based on name
export const getAvatarColor = (name) => {
  if (!name) return AVATAR_COLORS[0];
  const index = name.charCodeAt(0) % AVATAR_COLORS.length;
  return AVATAR_COLORS[index];
};

// Dental chart modes
export const CHART_MODE = {
  ADULT: 'adult',
  PEDIATRIC: 'pediatric',
};

// Image categories
export const IMAGE_CATEGORIES = [
  { value: 'xray', label: 'X-Ray' },
  { value: 'photo', label: 'Photo' },
  { value: 'scan', label: 'Scan' },
  { value: 'document', label: 'Document' },
  { value: 'other', label: 'Other' },
];

// Common time slots for appointments
export const TIME_SLOTS = [
  '08:00',
  '08:30',
  '09:00',
  '09:30',
  '10:00',
  '10:30',
  '11:00',
  '11:30',
  '12:00',
  '12:30',
  '13:00',
  '13:30',
  '14:00',
  '14:30',
  '15:00',
  '15:30',
  '16:00',
  '16:30',
  '17:00',
  '17:30',
  '18:00',
];

// Duration options in minutes
export const DURATION_OPTIONS = [15, 30, 45, 60, 90, 120];

// Validation regex patterns
export const PATTERNS = {
  EMAIL: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  PHONE: /^[\d\s\-+()]+$/,
  DATE: /^\d{4}-\d{2}-\d{2}$/,
};

// App version
export const APP_VERSION = '1.0.0';
