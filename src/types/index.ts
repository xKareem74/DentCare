// ============================================
// Core Entity Types
// ============================================

export interface Patient {
  id: number;
  patient_code: string;
  first_name: string;
  last_name: string;
  dob?: string;
  phone?: string;
  email?: string;
  address?: string;
  medical_history?: string;
  last_visit?: string;
  balance?: number;
  tags?: string;
}

export interface Appointment {
  id: number;
  patient_id: number;
  appointment_date: string;
  appointment_time: string;
  duration: number;
  type?: string;
  notes?: string;
  status: AppointmentStatus;
  series_id?: string;
  provider_id?: number;
  created_at?: string;
  // Joined fields
  patient_name?: string;
  first_name?: string;
  last_name?: string;
}

export type AppointmentStatus = 'scheduled' | 'completed' | 'cancelled' | 'no_show';

export interface TreatmentPlan {
  id: number;
  patient_id: number;
  procedure_code?: string;
  procedure_name?: string;
  status: TreatmentStatus;
  planned_date?: string;
  cost?: number;
  notes?: string;
  type?: 'step' | 'procedure';
  step_order?: number;
  phase_name?: string;
  teeth?: string;
  date_performed?: string;
  created_at?: string;
}

export type TreatmentStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';

export interface Prescription {
  id: number;
  patient_id: number;
  medication: string;
  dosage?: string;
  frequency?: string;
  start_date?: string;
  end_date?: string;
  instructions?: string;
  created_at?: string;
}

export interface BillingItem {
  id: number;
  patient_id: number;
  description?: string;
  amount: number;
  paid_amount?: number;
  status: BillingStatus;
  created_at?: string;
  // Joined fields
  patient_name?: string;
  first_name?: string;
  last_name?: string;
}

export type BillingStatus = 'pending' | 'partial' | 'paid' | 'overdue';

export interface PatientImage {
  id: number;
  patient_id: number;
  file_name: string;
  file_path: string;
  category?: string;
  created_at?: string;
}

export interface PatientNote {
  id: number;
  patient_id: number;
  note: string;
  note_type?: string;
  created_at?: string;
}

export interface DentalChart {
  [toothNumber: string]: ToothData;
}

export interface ToothData {
  conditions: ToothCondition[];
  surfaces: ToothSurfaces;
  notes?: string;
}

export interface ToothCondition {
  id: string;
  status: 'needs' | 'progress' | 'done';
}

export interface ToothSurfaces {
  mesial?: string;
  distal?: string;
  occlusal?: string;
  buccal?: string;
  lingual?: string;
}

export interface ProcedureTemplate {
  id: number;
  code: string;
  name: string;
  category?: string;
  cost?: number;
  is_custom?: number;
  chart_condition?: string;
  created_at?: string;
}

export interface InventoryItem {
  id: number;
  name: string;
  category?: string;
  quantity: number;
  unit?: string;
  min_stock_level?: number;
  unit_cost?: number;
  supplier?: string;
  notes?: string;
  created_at?: string;
  updated_at?: string;
}

export interface ExpenseCategory {
  id: number;
  name: string;
  color?: string;
  icon?: string;
}

export interface Expense {
  id: number;
  category: string;
  description?: string;
  amount: number;
  expense_date?: string;
  inventory_id?: number;
  receipt_ref?: string;
  notes?: string;
  created_at?: string;
  // Joined fields
  inventory_name?: string;
}

export interface Lab {
  id: number;
  name: string;
  contact_person?: string;
  phone?: string;
  email?: string;
  address?: string;
  notes?: string;
  created_at?: string;
}

export interface LabRequest {
  id: number;
  patient_id: number;
  lab_id?: number;
  request_type: string;
  teeth?: string;
  shade?: string;
  material?: string;
  due_date?: string;
  status: LabRequestStatus;
  special_instructions?: string;
  cost?: number;
  sent_date?: string;
  received_date?: string;
  created_at?: string;
  // Joined fields
  patient_name?: string;
  lab_name?: string;
  first_name?: string;
  last_name?: string;
  dob?: string;
  lab_phone?: string;
  lab_email?: string;
  lab_address?: string;
}

export type LabRequestStatus = 'pending' | 'sent' | 'in_progress' | 'received' | 'delivered';

export interface User {
  id: number;
  username: string;
  password: string;
  name?: string;
  email?: string;
  role: UserRole;
  created_at?: string;
}

export type UserRole = 'admin' | 'staff' | 'dentist';

export interface Provider {
  id: number;
  name: string;
  title?: string;
  specialty?: string;
  phone?: string;
  email?: string;
  color?: string;
  is_active?: number;
  created_at?: string;
}

export interface PaymentPlan {
  id: number;
  patient_id: number;
  billing_id?: number;
  total_amount: number;
  installments: number;
  installment_amount: number;
  frequency?: 'weekly' | 'bi-weekly' | 'monthly';
  start_date?: string;
  status: PaymentPlanStatus;
  paid_installments?: number;
  notes?: string;
  created_at?: string;
  // Joined fields
  billing_description?: string;
  patient_name?: string;
  first_name?: string;
  last_name?: string;
}

export type PaymentPlanStatus = 'active' | 'completed' | 'cancelled' | 'defaulted';

export interface PaymentInstallment {
  id: number;
  plan_id: number;
  amount: number;
  due_date: string;
  status: 'pending' | 'paid' | 'overdue';
  paid_date?: string;
  notes?: string;
}

export interface ActivityLog {
  id: number;
  user_id?: number;
  username?: string;
  action: string;
  description?: string;
  timestamp: string;
}

export interface ClinicInfo {
  name?: string;
  doctorName?: string;
  address?: string;
  phone?: string;
  email?: string;
}

// ============================================
// Settings & Configuration Types
// ============================================

export interface ReminderSettings {
  enabled: boolean;
  reminderMinutes: number;
  checkIntervalMs?: number;
}

export interface BackupData {
  version: number;
  exportedAt: string;
  data: {
    patients: Patient[];
    appointments: Appointment[];
    billing: BillingItem[];
    treatmentPlans: TreatmentPlan[];
    prescriptions: Prescription[];
    patientImages: PatientImage[];
    dentalCharts: { patient_id: number; chart_data: DentalChart }[];
    procedureTemplates: ProcedureTemplate[];
  };
}

export interface BackupStats {
  patients: number;
  appointments: number;
  billing: number;
  treatmentPlans: number;
  prescriptions: number;
  procedureTemplates: number;
}

export interface RestoreResults {
  patients: { added: number; skipped: number };
  appointments: { added: number; skipped: number };
  billing: { added: number; skipped: number };
  treatmentPlans: { added: number; skipped: number };
  prescriptions: { added: number; skipped: number };
  dentalCharts: { added: number; skipped: number };
  patientImages: { added: number; skipped: number };
  procedureTemplates: { added: number; skipped: number };
}

// ============================================
// Search & Analytics Types
// ============================================

export interface GlobalSearchResults {
  patients: Patient[];
  appointments: Appointment[];
  billing: BillingItem[];
}

export interface BillingStats {
  totalOutstanding: number;
  paidThisMonth: number;
}

export interface AppointmentStats {
  total: number;
  completed: number;
  cancelled: number;
}

export interface TreatmentStats {
  name: string;
  count: number;
}

export interface ExpenseSummary {
  category: string;
  total: number;
  count: number;
}

export interface DateRange {
  start: string;
  end: string;
}
