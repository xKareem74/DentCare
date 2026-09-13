import React, { useEffect, useState, useCallback } from 'react';
import { clickable } from '../../utils/clickable';
import { downloadCsv } from '../../utils/csv';
import { usePatientTags } from '../../hooks/usePatientTags';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputAdornment,
  InputLabel,
  MenuItem,
  Pagination,
  Paper,
  Select,
  Snackbar,
  Stack,
  TextField,
  Tooltip,
  Typography,
  IconButton,
  useTheme,
} from '@mui/material';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import PeopleAltIcon from '@mui/icons-material/PeopleAlt';
import SearchIcon from '@mui/icons-material/Search';
import ClearIcon from '@mui/icons-material/Clear';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import FileDownloadIcon from '@mui/icons-material/FileDownload';
import FileUploadIcon from '@mui/icons-material/FileUpload';
import CheckBoxIcon from '@mui/icons-material/CheckBox';
import CheckBoxOutlineBlankIcon from '@mui/icons-material/CheckBoxOutlineBlank';
import DeleteSweepIcon from '@mui/icons-material/DeleteSweep';
import CloseIcon from '@mui/icons-material/Close';
import LocalOfferIcon from '@mui/icons-material/LocalOffer';
import { useNavigate } from 'react-router-dom';
import {
  COMMON_ALLERGIES,
  COMMON_MEDICAL_ALERTS,
  parseAlertList,
} from '../Common/MedicalAlertBanner';
import { colors, animations } from '../../theme';
import { motion } from 'framer-motion';
import { subDays, parseISO, isAfter, format } from 'date-fns';
import PatientRows from './PatientRows';
import {
  addPatientAsync,
  getPatientsAsync,
  archivePatient,
  restorePatient,
  getArchivedPatientsAsync,
  getLapsedPatientsAsync,
  deletePatientPermanently,
  updatePatient,
  addTreatmentPlan,
  addPrescription,
  addAppointmentAsync,
  getProcedureTemplatesAsync,
} from '../../services/database';
import { useClinicInfoContext } from '../../contexts/ClinicInfoContext';
import { useAuth } from '../../contexts/AuthContext';
import { TableSkeleton } from '../Common/Skeleton';
import PatientAvatar from '../Common/PatientAvatar';
import EmptyState from '../Common/EmptyState';
import ConfirmDialog from '../Common/ConfirmDialog';
import PatientImportDialog from './PatientImportDialog';
import PrescriptionEditor from '../PrescriptionEditor/PrescriptionEditor';
import { validateRequired, validateEmail, validatePhone } from '../../utils/validation';
import { useDataSync } from '../../hooks/useDataSync';
import { formatCurrency } from '../../utils/currency';
import DateField from '../Common/DateField';
import { documentName, patientFullName } from '../../utils/documentName';

// Generate time slots in 12-hour format
const generateTimeSlots = () => {
  const slots = [];
  for (let hour = 6; hour <= 21; hour++) {
    for (let min = 0; min < 60; min += 30) {
      const h12 = hour > 12 ? hour - 12 : hour === 0 ? 12 : hour;
      const period = hour >= 12 ? 'PM' : 'AM';
      const label = `${h12}:${min.toString().padStart(2, '0')} ${period}`;
      const value = `${hour.toString().padStart(2, '0')}:${min.toString().padStart(2, '0')}`;
      slots.push({ label, value });
    }
  }
  return slots;
};

const timeSlots = generateTimeSlots();

const initialForm = {
  first_name: '',
  last_name: '',
  dob: '',
  phone: '',
  email: '',
  address: '',
  medical_history: '',
  allergies: '',
  medical_alerts: '',
  last_visit: '',
  // No `balance`. What a patient owes is derived from their charges, and the
  // stored column it used to be written to has been removed.
  tags: [],
};

const ITEMS_PER_PAGE_OPTIONS = [25, 50, 100];

function PatientList() {
  // The clinic's tag list, read from the database so it is the same list on
  // every device rather than whatever this machine happens to have stored.
  const { tags: patientTags } = usePatientTags();
  const navigate = useNavigate();
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const { clinicInfo } = useClinicInfoContext();
  const { hasPermission } = useAuth();
  const canDeletePatient = hasPermission('delete_patient');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  // How long counts as gone. A year is the usual answer for a check-up
  // practice; six months suits one that recalls more often.
  const [lapsedMonths, setLapsedMonths] = useState(12);
  const [tagFilter, setTagFilter] = useState('');
  const [sortBy, setSortBy] = useState('name_asc');
  const [open, setOpen] = useState(false);
  const [patients, setPatients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(initialForm);
  const [errors, setErrors] = useState({});
  const [page, setPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);
  const [duplicateDialog, setDuplicateDialog] = useState({ open: false, duplicates: [] });

  // Quick action states
  const [deleteDialog, setDeleteDialog] = useState({ open: false, patient: null });
  const [prescriptionDialog, setPrescriptionDialog] = useState({ open: false, patient: null });
  const [appointmentDialog, setAppointmentDialog] = useState({ open: false, patient: null });
  const [procedureDialog, setProcedureDialog] = useState({ open: false, patient: null });
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkDeleteDialog, setBulkDeleteDialog] = useState(false);
  const [bulkTagDialog, setBulkTagDialog] = useState(false);
  const [bulkTagSelection, setBulkTagSelection] = useState([]);
  const [importOpen, setImportOpen] = useState(false);
  const [procedures, setProcedures] = useState([]);
  const [procedureForm, setProcedureForm] = useState({
    procedure_code: '',
    procedure_name: '',
    cost: '',
    notes: '',
  });
  const [appointmentForm, setAppointmentForm] = useState({
    appointment_date: format(new Date(), 'yyyy-MM-dd'),
    appointment_time: '16:00',
    notes: '',
  });

  // DOB input mode: 'dob' for date picker, 'age' for age input
  const [dobInputMode, setDobInputMode] = useState('dob');
  const [ageInput, setAgeInput] = useState('');

  const loadPatients = useCallback(async () => {
    setLoading(true);
    try {
      // Two filters are their own query rather than a client-side sieve over
      // the ordinary list. The archive is excluded from every normal view, so
      // seeing it means asking for it; and "lapsed" depends on appointment
      // history the patient list does not carry.
      const patientsQuery =
        filter === 'archived'
          ? getArchivedPatientsAsync()
          : filter === 'lapsed'
            ? getLapsedPatientsAsync(lapsedMonths)
            : getPatientsAsync();

      // Started together: the procedure list has nothing to do with the
      // patients, and waiting for one before asking for the other only adds
      // its round trip to the time before anything appears.
      const [patientsData, proceduresData] = await Promise.all([
        patientsQuery,
        getProcedureTemplatesAsync(),
      ]);
      setPatients(patientsData);
      setProcedures(proceduresData);
    } finally {
      // See PeriodBilling: a spinner that never stops reports no error and
      // never finishes, which leaves nothing to act on and nothing to read.
      setLoading(false);
    }
  }, [filter, lapsedMonths]);

  useEffect(() => {
    loadPatients();
  }, [loadPatients]);

  useDataSync(loadPatients);

  // Quick action handlers
  const handleDeletePatient = (patient) => {
    setDeleteDialog({ open: true, patient });
  };

  const confirmDeletePatient = async () => {
    if (deleteDialog.patient) {
      // Archives rather than deletes: the records stay, the patient leaves the
      // working list. Restore from the Archived filter.
      await archivePatient(deleteDialog.patient.id);
      loadPatients();
      setSnackbar({
        open: true,
        message: `${deleteDialog.patient.first_name} ${deleteDialog.patient.last_name} archived. Their records are kept — find them under the Archived filter.`,
        severity: 'info',
      });
    }
    setDeleteDialog({ open: false, patient: null });
  };

  const handleAddProcedure = (patient) => {
    setProcedureForm({ procedure_code: '', procedure_name: '', cost: '', notes: '' });
    setProcedureDialog({ open: true, patient });
  };

  const saveProcedure = () => {
    if (procedureDialog.patient && procedureForm.procedure_name) {
      addTreatmentPlan(procedureDialog.patient.id, {
        ...procedureForm,
        type: 'procedure',
        status: 'completed',
        date_performed: format(new Date(), 'yyyy-MM-dd'),
      });
      setSnackbar({ open: true, message: 'Procedure added successfully', severity: 'success' });
      setProcedureDialog({ open: false, patient: null });
    }
  };

  const handleAddPrescription = (patient) => {
    setPrescriptionDialog({ open: true, patient });
  };

  const savePrescription = (prescription) => {
    if (prescriptionDialog.patient) {
      addPrescription(prescriptionDialog.patient.id, prescription);
      setSnackbar({ open: true, message: 'Prescription added successfully', severity: 'success' });
      setPrescriptionDialog({ open: false, patient: null });
    }
  };

  const handleAddAppointment = (patient) => {
    setAppointmentForm({
      appointment_date: format(new Date(), 'yyyy-MM-dd'),
      appointment_time: '16:00',
      notes: '',
    });
    setAppointmentDialog({ open: true, patient });
  };

  const saveAppointment = async () => {
    if (
      appointmentDialog.patient &&
      appointmentForm.appointment_date &&
      appointmentForm.appointment_time
    ) {
      await addAppointmentAsync({
        patient_id: appointmentDialog.patient.id,
        ...appointmentForm,
      });
      setSnackbar({ open: true, message: 'Appointment booked successfully', severity: 'success' });
      setAppointmentDialog({ open: false, patient: null });
    }
  };

  const handlePrintSummary = (patient) => {
    const clinicName = clinicInfo.name || 'DentCare Clinic';
    const clinicAddress = clinicInfo.address || '123 Dental Street';
    const clinicPhone = clinicInfo.phone || '(555) 123-4567';

    const printContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>${documentName('Patient Summary', patientFullName(patient))}</title>
          <style>
            body { font-family: 'Segoe UI', Arial, sans-serif; padding: 40px; color: #333; max-width: 700px; margin: 0 auto; }
            .header { border-bottom: 3px solid #4F46E5; padding-bottom: 20px; margin-bottom: 30px; }
            .header h1 { color: #4F46E5; margin: 0 0 5px 0; font-size: 24px; }
            .header p { margin: 0; color: #666; }
            .patient-name { font-size: 28px; font-weight: bold; color: #1e293b; margin-bottom: 5px; }
            .patient-code { color: #64748b; font-family: monospace; margin-bottom: 20px; }
            .section { margin: 25px 0; }
            .section-title { font-weight: 600; color: #667eea; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; margin-bottom: 15px; }
            .alert-section { border: 2px solid #b91c1c; border-radius: 6px; padding: 12px 16px; background: #fef2f2; }
            .alert-section .section-title { color: #b91c1c; border-bottom-color: #fecaca; }
            .alert-section p { margin: 4px 0; }
            .info-row { display: flex; margin: 8px 0; }
            .info-label { font-weight: 600; color: #64748b; width: 150px; }
            .info-value { color: #1e293b; }
            .footer { margin-top: 50px; padding-top: 20px; border-top: 1px solid #e2e8f0; color: #94a3b8; font-size: 12px; }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>${clinicName}</h1>
            <p>${clinicAddress} • ${clinicPhone}</p>
          </div>
          
          <div class="patient-name">${patient.first_name} ${patient.last_name}</div>
          <div class="patient-code">${patient.patient_code || 'ID: ' + patient.id}</div>
          
          <div class="section">
            <div class="section-title">Contact Information</div>
            <div class="info-row"><span class="info-label">Phone:</span><span class="info-value">${patient.phone || '—'}</span></div>
            <div class="info-row"><span class="info-label">Email:</span><span class="info-value">${patient.email || '—'}</span></div>
            <div class="info-row"><span class="info-label">Address:</span><span class="info-value">${patient.address || '—'}</span></div>
          </div>
          
          <div class="section">
            <div class="section-title">Patient Information</div>
            <div class="info-row"><span class="info-label">Date of Birth:</span><span class="info-value">${patient.dob || '—'}</span></div>
            <div class="info-row"><span class="info-label">Last Visit:</span><span class="info-value">${patient.last_visit || 'Never'}</span></div>
            <div class="info-row"><span class="info-label">Balance:</span><span class="info-value">${formatCurrency(patient.outstanding_balance)}</span></div>
          </div>
          
          ${
            patient.allergies || patient.medical_alerts
              ? `<div class="section alert-section">
            <div class="section-title">Medical Alert</div>
            ${patient.allergies ? `<p><strong>Allergies:</strong> ${patient.allergies}</p>` : ''}
            ${patient.medical_alerts ? `<p><strong>Alerts:</strong> ${patient.medical_alerts}</p>` : ''}
          </div>`
              : ''
          }

          <div class="section">
            <div class="section-title">Medical History</div>
            <p>${patient.medical_history || 'No medical history recorded.'}</p>
          </div>
          
          <div class="footer">
            Printed on ${format(new Date(), 'd MMMM yyyy')} • ${clinicName}
          </div>
        </body>
      </html>
    `;

    const printFrame = document.createElement('iframe');
    printFrame.style.position = 'absolute';
    printFrame.style.width = '0';
    printFrame.style.height = '0';
    printFrame.style.border = 'none';
    printFrame.style.left = '-9999px';
    document.body.appendChild(printFrame);

    const doc = printFrame.contentWindow.document;
    doc.open();
    doc.write(printContent);
    doc.close();

    setTimeout(() => {
      printFrame.contentWindow.focus();
      printFrame.contentWindow.print();
      setTimeout(() => document.body.removeChild(printFrame), 1000);
    }, 250);
  };

  // Listen for keyboard shortcut to open new patient dialog
  useEffect(() => {
    const handleOpenNewPatient = () => {
      setOpen(true);
    };

    window.addEventListener('openNewPatient', handleOpenNewPatient);
    return () => {
      window.removeEventListener('openNewPatient', handleOpenNewPatient);
    };
  }, []);

  const thirtyDaysAgo = subDays(new Date(), 30);

  // Get all unique tags from patients for the filter dropdown
  const allTags = [
    ...new Set(
      patients.flatMap((p) => {
        if (!p.tags) return [];
        return Array.isArray(p.tags)
          ? p.tags
          : typeof p.tags === 'string'
            ? JSON.parse(p.tags)
            : [];
      })
    ),
  ].sort();

  const filtered = patients
    .filter((patient) => {
      // Search filter - search across name, phone, email, and patient code
      const searchLower = search.toLowerCase();
      const name = `${patient.first_name} ${patient.last_name}`.toLowerCase();
      const phone = (patient.phone || '').toLowerCase();
      const email = (patient.email || '').toLowerCase();
      const patientCode = (patient.patient_code || '').toLowerCase();
      const matchesSearch =
        name.includes(searchLower) ||
        phone.includes(searchLower) ||
        email.includes(searchLower) ||
        patientCode.includes(searchLower);

      if (!matchesSearch) return false;

      // Tag filter
      if (tagFilter) {
        const patientTags = patient.tags
          ? Array.isArray(patient.tags)
            ? patient.tags
            : JSON.parse(patient.tags || '[]')
          : [];
        if (!patientTags.includes(tagFilter)) return false;
      }

      // Category filter
      switch (filter) {
        case 'with_balance':
          return patient.outstanding_balance > 0;
        case 'recent':
          if (!patient.last_visit) return false;
          try {
            return isAfter(parseISO(patient.last_visit), thirtyDaysAgo);
          } catch {
            return false;
          }
        case 'no_recent':
          if (!patient.last_visit) return true;
          try {
            return !isAfter(parseISO(patient.last_visit), thirtyDaysAgo);
          } catch {
            return true;
          }
        default:
          return true;
      }
    })
    .sort((a, b) => {
      switch (sortBy) {
        case 'name_desc':
          return `${b.last_name} ${b.first_name}`.localeCompare(`${a.last_name} ${a.first_name}`);
        case 'last_visit': {
          const lvA = a.last_visit ? new Date(a.last_visit).getTime() : 0;
          const lvB = b.last_visit ? new Date(b.last_visit).getTime() : 0;
          return lvB - lvA;
        }
        case 'recent': {
          const rA = a.last_visit ? new Date(a.last_visit).getTime() : 0;
          const rB = b.last_visit ? new Date(b.last_visit).getTime() : 0;
          return rB - rA;
        }
        case 'code':
          return (a.patient_code || '').localeCompare(b.patient_code || '');
        case 'balance':
          return (b.outstanding_balance || 0) - (a.outstanding_balance || 0);
        case 'name_asc':
        default:
          return `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`);
      }
    });

  const clearFilters = () => {
    setSearch('');
    setFilter('all');
    setTagFilter('');
    setSortBy('name_asc');
    setPage(1);
  };

  const hasFilters = search || filter !== 'all' || tagFilter || sortBy !== 'name_asc';

  const handleTagFilterChange = (value) => {
    setTagFilter(value);
    setPage(1);
  };

  // Pagination calculations
  const totalPages = Math.ceil(filtered.length / itemsPerPage);
  const startIndex = (page - 1) * itemsPerPage;
  const paginatedPatients = filtered.slice(startIndex, startIndex + itemsPerPage);

  // Reset page when filters change
  const handleSearchChange = (value) => {
    setSearch(value);
    setPage(1);
  };

  const handleFilterChange = (value) => {
    setFilter(value);
    setPage(1);
  };

  const handleSortChange = (value) => {
    setSortBy(value);
    setPage(1);
  };

  const handlePageChange = (event, newPage) => {
    setPage(newPage);
  };

  const handleItemsPerPageChange = (event) => {
    setItemsPerPage(parseInt(event.target.value, 10));
    setPage(1);
  };

  const handleExportCSV = () => {
    const headers = [
      'Patient Code',
      'First Name',
      'Last Name',
      'Date of Birth',
      'Phone',
      'Email',
      'Address',
      'Last Visit',
      'Balance',
      'Tags',
    ];
    const rows = filtered.map((p) => [
      p.patient_code || '',
      p.first_name || '',
      p.last_name || '',
      p.dob || '',
      p.phone || '',
      p.email || '',
      p.address || '',
      p.last_visit || '',
      (p.outstanding_balance || 0).toFixed(2),
      (Array.isArray(p.tags)
        ? p.tags
        : typeof p.tags === 'string'
          ? JSON.parse(p.tags || '[]')
          : []
      ).join(', '),
    ]);
    downloadCsv(`patients_${format(new Date(), 'yyyy-MM-dd')}.csv`, headers, rows);
  };

  const handleSelectToggle = (patientId) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(patientId)) next.delete(patientId);
      else next.add(patientId);
      return next;
    });
  };

  const handleSelectAll = () => {
    if (selectedIds.size === paginatedPatients.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(paginatedPatients.map((p) => p.id)));
    }
  };

  const handleBulkDelete = async () => {
    const count = selectedIds.size;
    // Awaited rather than fired off in a loop: the previous version reloaded
    // the list before the writes had finished.
    await Promise.all([...selectedIds].map((id) => archivePatient(id)));
    setSelectedIds(new Set());
    setBulkDeleteDialog(false);
    loadPatients();
    setSnackbar({ open: true, message: `${count} patient(s) archived`, severity: 'info' });
  };

  const viewingArchive = filter === 'archived';

  const handleRestore = async (patient) => {
    await restorePatient(patient.id);
    loadPatients();
    setSnackbar({
      open: true,
      message: `${patient.first_name} ${patient.last_name} restored`,
      severity: 'success',
    });
  };

  const handleDeleteForever = async (patient) => {
    await deletePatientPermanently(patient.id);
    loadPatients();
    setSnackbar({
      open: true,
      message: `${patient.first_name} ${patient.last_name} and all their records were permanently deleted`,
      severity: 'info',
    });
  };

  const handleBulkExportCSV = () => {
    const selectedPatients = filtered.filter((p) => selectedIds.has(p.id));
    const headers = [
      'Patient Code',
      'First Name',
      'Last Name',
      'Date of Birth',
      'Phone',
      'Email',
      'Address',
      'Last Visit',
      'Balance',
      'Tags',
    ];
    const rows = selectedPatients.map((p) => [
      p.patient_code || '',
      p.first_name || '',
      p.last_name || '',
      p.dob || '',
      p.phone || '',
      p.email || '',
      p.address || '',
      p.last_visit || '',
      (p.outstanding_balance || 0).toFixed(2),
      (Array.isArray(p.tags)
        ? p.tags
        : typeof p.tags === 'string'
          ? JSON.parse(p.tags || '[]')
          : []
      ).join(', '),
    ]);
    downloadCsv(`patients_selected_${format(new Date(), 'yyyy-MM-dd')}.csv`, headers, rows);
  };

  const handleBulkAddTag = () => {
    if (bulkTagSelection.length === 0) return;
    const count = selectedIds.size;
    filtered
      .filter((p) => selectedIds.has(p.id))
      .forEach((patient) => {
        const existing = Array.isArray(patient.tags)
          ? patient.tags
          : typeof patient.tags === 'string'
            ? JSON.parse(patient.tags || '[]')
            : [];
        const merged = [...new Set([...existing, ...bulkTagSelection])];
        updatePatient(patient.id, { tags: JSON.stringify(merged) });
      });
    setBulkTagDialog(false);
    setBulkTagSelection([]);
    setSelectedIds(new Set());
    setTimeout(() => loadPatients(), 300);
    setSnackbar({
      open: true,
      message: `Tags applied to ${count} patient${count !== 1 ? 's' : ''}`,
      severity: 'success',
    });
  };

  const validateForm = () => {
    const newErrors = {};

    const firstNameError = validateRequired(form.first_name, 'First name');
    if (firstNameError) newErrors.first_name = firstNameError;

    const lastNameError = validateRequired(form.last_name, 'Last name');
    if (lastNameError) newErrors.last_name = lastNameError;

    const emailError = validateEmail(form.email);
    if (emailError) newErrors.email = emailError;

    const phoneError = validatePhone(form.phone);
    if (phoneError) newErrors.phone = phoneError;

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const savePatient = async () => {
    try {
      const id = await addPatientAsync(form);
      setForm(initialForm);
      setErrors({});
      setOpen(false);
      setDuplicateDialog({ open: false, duplicates: [] });
      await loadPatients();
      navigate(`/patients/${id}`);
    } catch (e) {
      console.error('Failed to add patient:', e);
    }
  };

  const handleSubmit = async () => {
    if (!validateForm()) return;

    // Check for duplicates before saving
    try {
      const ipc = window.electronAPI?.database;
      if (ipc) {
        const dupes = await ipc.findDuplicatePatients(form.first_name, form.last_name, form.phone);
        if (dupes && dupes.length > 0) {
          setDuplicateDialog({ open: true, duplicates: dupes });
          return;
        }
      }
    } catch {
      /* duplicate check unavailable — proceed to save */
    }

    try {
      const id = await addPatientAsync(form);
      setForm(initialForm);
      setErrors({});
      setOpen(false);
      await loadPatients();
      navigate(`/patients/${id}`);
    } catch (error) {
      console.error('Failed to add patient:', error);
    }
  };

  const handleClose = () => {
    setOpen(false);
    setForm(initialForm);
    setErrors({});
    setDobInputMode('dob');
    setAgeInput('');
  };

  return (
    <motion.div initial="hidden" animate="visible" variants={animations.container}>
      {/* Enhanced Header */}
      <motion.div variants={animations.header}>
        <Paper
          elevation={0}
          sx={{
            p: { xs: 2.5, md: 3.5 },
            mb: 3,
            borderRadius: 4,
            background: '#4F46E5',
            color: 'white',
            position: 'relative',
            overflow: 'hidden',
            '&::before': {
              content: '""',
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background:
                'radial-gradient(circle at 100% 0%, rgba(255,255,255,0.12) 0%, transparent 50%)',
              pointerEvents: 'none',
            },
            '&::after': {
              content: '""',
              position: 'absolute',
              bottom: -40,
              right: -40,
              width: 150,
              height: 150,
              borderRadius: '50%',
              background: 'rgba(255,255,255,0.06)',
              pointerEvents: 'none',
            },
          }}
        >
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            sx={{ position: 'relative', zIndex: 1 }}
          >
            <Stack direction="row" spacing={2} alignItems="center">
              <motion.div
                initial={{ scale: 0, rotate: -180 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ delay: 0, duration: 0.25, type: 'tween', ease: 'easeOut' }}
              >
                <Box
                  sx={{
                    width: 56,
                    height: 56,
                    borderRadius: 3,
                    bgcolor: 'rgba(255,255,255,0.15)',
                    backdropFilter: 'blur(10px)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: '0 4px 15px rgba(0,0,0,0.1)',
                  }}
                >
                  <PeopleAltIcon sx={{ fontSize: 28 }} />
                </Box>
              </motion.div>
              <Box>
                <motion.div
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0, duration: 0.2 }}
                >
                  <Typography variant="h4" fontWeight={700} sx={{ letterSpacing: '-0.02em' }}>
                    Patients
                  </Typography>
                </motion.div>
                <motion.div
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.03, duration: 0.2 }}
                >
                  <Typography variant="body1" sx={{ opacity: 0.95, fontWeight: 500 }}>
                    <Box
                      component="span"
                      sx={{
                        fontWeight: 700,
                        background: 'rgba(255,255,255,0.2)',
                        px: 1,
                        py: 0.25,
                        borderRadius: 1,
                      }}
                    >
                      {patients.length}
                    </Box>{' '}
                    total patients
                  </Typography>
                </motion.div>
              </Box>
            </Stack>
            <motion.div
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.05, duration: 0.2 }}
            >
              <Button
                component={motion.button}
                whileHover={{ scale: 1.03, y: -2 }}
                whileTap={{ scale: 0.97 }}
                variant="contained"
                startIcon={<PersonAddIcon />}
                onClick={() => setOpen(true)}
                sx={{
                  background: 'rgba(255,255,255,0.2) !important',
                  backdropFilter: 'blur(10px)',
                  color: '#ffffff !important',
                  fontWeight: 700,
                  px: 3,
                  py: 1.25,
                  borderRadius: 2.5,
                  textTransform: 'none',
                  boxShadow: '0 4px 15px rgba(0,0,0,0.15)',
                  border: '2px solid rgba(255,255,255,0.4)',
                  '& .MuiSvgIcon-root': {
                    color: '#ffffff !important',
                  },
                  '&:hover': {
                    background: 'rgba(255,255,255,0.3) !important',
                    boxShadow: '0 8px 25px rgba(0,0,0,0.2)',
                    borderColor: 'rgba(255,255,255,0.6)',
                  },
                }}
              >
                Add Patient
              </Button>
            </motion.div>
          </Stack>
        </Paper>
      </motion.div>

      {/* Recent Patients */}
      {(() => {
        const recentPatients = [...patients]
          .filter((p) => p.last_visit)
          .sort((a, b) => (b.last_visit || '').localeCompare(a.last_visit || ''))
          .slice(0, 5);
        if (recentPatients.length === 0) return null;
        return (
          <motion.div {...animations.itemOnMount}>
            <Card
              sx={{
                mb: 3,
                borderRadius: 2.5,
                border: `1px solid ${isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)'}`,
              }}
            >
              <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
                <Typography
                  variant="subtitle2"
                  fontWeight={700}
                  color="text.secondary"
                  sx={{
                    mb: 1.5,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    fontSize: 11,
                  }}
                >
                  Recent Patients
                </Typography>
                <Stack direction="row" spacing={2} sx={{ overflowX: 'auto', pb: 0.5 }}>
                  {recentPatients.map((patient) => (
                    <Box
                      key={patient.id}
                      {...clickable(() => navigate(`/patients/${patient.id}`))}
                      sx={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        minWidth: 100,
                        p: 1.5,
                        borderRadius: 2,
                        cursor: 'pointer',
                        transition: 'all 0.15s',
                        '&:hover': {
                          bgcolor: isDark ? 'rgba(255,255,255,0.04)' : colors.neutral[50],
                          transform: 'translateY(-2px)',
                        },
                      }}
                    >
                      {/* The neutral styling lives in PatientAvatar now. The
                          `patient` this used to be handed was never read: the
                          mark is the same for everyone. */}
                      <PatientAvatar size={40} sx={{ mb: 0.75 }} />
                      <Typography
                        variant="body2"
                        fontWeight={600}
                        noWrap
                        sx={{ maxWidth: 100, textAlign: 'center', fontSize: 12 }}
                      >
                        {patient.first_name} {patient.last_name}
                      </Typography>
                      <Stack direction="row" spacing={0.25} alignItems="center" sx={{ mt: 0.25 }}>
                        <AccessTimeIcon sx={{ fontSize: 10, color: colors.neutral[400] }} />
                        <Typography variant="caption" color="text.secondary" sx={{ fontSize: 10 }}>
                          {patient.last_visit ? format(parseISO(patient.last_visit), 'd MMM') : '—'}
                        </Typography>
                      </Stack>
                    </Box>
                  ))}
                </Stack>
              </CardContent>
            </Card>
          </motion.div>
        );
      })()}

      {/* Search and Filters */}
      <Card
        sx={{
          p: 2,
          mb: 3,
          borderRadius: 2.5,
          border: `1px solid ${isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)'}`,
        }}
      >
        <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap alignItems="center">
          <TextField
            placeholder="Search by name, code, phone, or email"
            value={search}
            onChange={(event) => handleSearchChange(event.target.value)}
            sx={{ width: 320 }}
            size="small"
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
            }}
          />
          <FormControl size="small" sx={{ minWidth: 150 }}>
            <InputLabel>Filter</InputLabel>
            <Select
              value={filter}
              label="Filter"
              onChange={(e) => handleFilterChange(e.target.value)}
            >
              <MenuItem value="all">All Patients</MenuItem>
              <MenuItem value="with_balance">With Balance</MenuItem>
              <MenuItem value="recent">Recent Visits (30d)</MenuItem>
              <MenuItem value="no_recent">No Recent Visit</MenuItem>
              <MenuItem value="lapsed">Lapsed &mdash; stopped coming</MenuItem>
              <MenuItem value="archived">Archived</MenuItem>
            </Select>
          </FormControl>

          {/* Only where it means something. A practice that recalls every six
              months and one that recalls every two years disagree about how
              long counts as gone. */}
          {filter === 'lapsed' && (
            <FormControl size="small" sx={{ minWidth: 150 }}>
              <InputLabel>Not seen for</InputLabel>
              <Select
                value={lapsedMonths}
                label="Not seen for"
                onChange={(e) => setLapsedMonths(e.target.value)}
              >
                <MenuItem value={6}>6 months</MenuItem>
                <MenuItem value={12}>1 year</MenuItem>
                <MenuItem value={18}>18 months</MenuItem>
                <MenuItem value={24}>2 years</MenuItem>
                <MenuItem value={36}>3 years</MenuItem>
              </Select>
            </FormControl>
          )}

          {allTags.length > 0 && (
            <FormControl size="small" sx={{ minWidth: 130 }}>
              <InputLabel>Tag</InputLabel>
              <Select
                value={tagFilter}
                label="Tag"
                onChange={(e) => handleTagFilterChange(e.target.value)}
              >
                <MenuItem value="">All Tags</MenuItem>
                {allTags.map((tag) => (
                  <MenuItem key={tag} value={tag}>
                    {tag}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          )}
          <FormControl size="small" sx={{ minWidth: 150 }}>
            <InputLabel>Sort By</InputLabel>
            <Select
              value={sortBy}
              label="Sort By"
              onChange={(e) => handleSortChange(e.target.value)}
            >
              <MenuItem value="name_asc">Name (A-Z)</MenuItem>
              <MenuItem value="name_desc">Name (Z-A)</MenuItem>
              <MenuItem value="last_visit">Last Visit</MenuItem>
              <MenuItem value="recent">Most Recent</MenuItem>
              <MenuItem value="code">Patient Code</MenuItem>
              <MenuItem value="balance">Balance</MenuItem>
            </Select>
          </FormControl>
          <FormControl size="small" sx={{ minWidth: 100 }}>
            <InputLabel>Per Page</InputLabel>
            <Select value={itemsPerPage} label="Per Page" onChange={handleItemsPerPageChange}>
              {ITEMS_PER_PAGE_OPTIONS.map((option) => (
                <MenuItem key={option} value={option}>
                  {option}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          {hasFilters && (
            <Button size="small" startIcon={<ClearIcon />} onClick={clearFilters}>
              Clear
            </Button>
          )}
          <Button
            size="small"
            startIcon={<FileUploadIcon />}
            onClick={() => setImportOpen(true)}
            variant="outlined"
          >
            Import CSV
          </Button>
          <Button
            size="small"
            startIcon={<FileDownloadIcon />}
            onClick={handleExportCSV}
            variant="outlined"
          >
            Export CSV
          </Button>
          <Tooltip
            title={
              selectedIds.size === paginatedPatients.length ? 'Deselect all' : 'Select all on page'
            }
          >
            <IconButton size="small" onClick={handleSelectAll}>
              {selectedIds.size === paginatedPatients.length && paginatedPatients.length > 0 ? (
                <CheckBoxIcon fontSize="small" sx={{ color: 'primary.main' }} />
              ) : (
                <CheckBoxOutlineBlankIcon fontSize="small" />
              )}
            </IconButton>
          </Tooltip>
          <Chip
            label={`${filtered.length} of ${patients.length} patients`}
            size="small"
            sx={{
              bgcolor: 'background.paper',
              border: '1px solid',
              borderColor: 'divider',
              color: colors.primary.main,
              fontWeight: 600,
            }}
          />
        </Stack>
      </Card>

      {/* Bulk Action Bar */}
      <Collapse in={selectedIds.size > 0}>
        <Paper
          elevation={3}
          sx={{
            mb: 2,
            p: 1.5,
            borderRadius: 2,
            background: '#4F46E5',
            color: 'white',
          }}
        >
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Typography variant="subtitle2" fontWeight={700} sx={{ flex: 1 }}>
              {selectedIds.size} patient{selectedIds.size !== 1 ? 's' : ''} selected
            </Typography>
            <Button
              size="small"
              startIcon={<FileDownloadIcon />}
              onClick={handleBulkExportCSV}
              sx={{
                color: 'white',
                borderColor: 'rgba(255,255,255,0.5)',
                '&:hover': { bgcolor: 'rgba(255,255,255,0.15)' },
              }}
              variant="outlined"
            >
              Export CSV
            </Button>
            <Button
              size="small"
              startIcon={<LocalOfferIcon />}
              onClick={() => {
                setBulkTagSelection([]);
                setBulkTagDialog(true);
              }}
              sx={{
                color: 'white',
                borderColor: 'rgba(255,255,255,0.5)',
                '&:hover': { bgcolor: 'rgba(255,255,255,0.15)' },
              }}
              variant="outlined"
            >
              Add Tag
            </Button>
            {canDeletePatient && (
              <Button
                size="small"
                startIcon={<DeleteSweepIcon />}
                onClick={() => setBulkDeleteDialog(true)}
                sx={{
                  color: 'white',
                  borderColor: 'rgba(255,255,255,0.5)',
                  '&:hover': { bgcolor: 'rgba(255,255,255,0.15)' },
                }}
                variant="outlined"
              >
                Archive Selected
              </Button>
            )}
            <IconButton
              aria-label="Close"
              size="small"
              onClick={() => setSelectedIds(new Set())}
              sx={{ color: 'white' }}
            >
              <CloseIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Paper>
      </Collapse>

      {loading ? (
        <TableSkeleton rows={10} columns={5} />
      ) : (
        <>
          {filtered.length === 0 ? (
            <EmptyState type="patients" actionLabel="Add Patient" onAction={() => setOpen(true)} />
          ) : (
            <PatientRows
              patients={paginatedPatients}
              onOpen={(patient) => navigate(`/patients/${patient.id}`)}
              // In the archive a patient can be restored or removed for good,
              // rather than archived again.
              onRestore={viewingArchive && canDeletePatient ? handleRestore : null}
              onDeleteForever={viewingArchive && canDeletePatient ? handleDeleteForever : null}
              onDelete={!viewingArchive && canDeletePatient ? handleDeletePatient : null}
              onAddProcedure={handleAddProcedure}
              onAddPrescription={handleAddPrescription}
              onAddAppointment={handleAddAppointment}
              onPrint={handlePrintSummary}
              selectedIds={selectedIds}
              onSelectToggle={handleSelectToggle}
              onSelectAll={handleSelectAll}
            />
          )}

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <Stack
              direction="row"
              justifyContent="center"
              alignItems="center"
              spacing={2}
              sx={{ mt: 4, mb: 2 }}
            >
              <Typography variant="body2" color="text.secondary">
                Showing {startIndex + 1}-{Math.min(startIndex + itemsPerPage, filtered.length)} of{' '}
                {filtered.length}
              </Typography>
              <Pagination
                count={totalPages}
                page={page}
                onChange={handlePageChange}
                color="primary"
                shape="rounded"
                showFirstButton
                showLastButton
              />
            </Stack>
          )}
        </>
      )}

      <Dialog open={open} onClose={handleClose} fullWidth maxWidth="sm">
        <DialogTitle>Add Patient</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Stack direction="row" spacing={2}>
              <TextField
                label="First Name"
                value={form.first_name}
                onChange={(event) => setForm({ ...form, first_name: event.target.value })}
                error={!!errors.first_name}
                helperText={errors.first_name}
                required
                fullWidth
              />
              <TextField
                label="Last Name"
                value={form.last_name}
                onChange={(event) => setForm({ ...form, last_name: event.target.value })}
                error={!!errors.last_name}
                helperText={errors.last_name}
                required
                fullWidth
              />
            </Stack>
            <Stack direction="row" spacing={2} alignItems="flex-start">
              <TextField
                label={dobInputMode === 'age' ? 'Age (years)' : 'Date of Birth'}
                type={dobInputMode === 'age' ? 'number' : 'date'}
                InputLabelProps={{ shrink: true }}
                value={dobInputMode === 'age' ? ageInput : form.dob}
                onChange={(event) => {
                  if (dobInputMode === 'age') {
                    const age = parseInt(event.target.value, 10);
                    setAgeInput(event.target.value);
                    if (!isNaN(age) && age > 0 && age < 150) {
                      // Calculate approximate DOB from age
                      const today = new Date();
                      const birthYear = today.getFullYear() - age;
                      const dob = `${birthYear}-01-01`; // Default to Jan 1
                      setForm({ ...form, dob });
                    }
                  } else {
                    setForm({ ...form, dob: event.target.value });
                  }
                }}
                inputProps={dobInputMode === 'age' ? { min: 0, max: 150 } : {}}
                helperText={dobInputMode === 'age' ? 'Approximate DOB will be calculated' : ''}
                fullWidth
              />
              <Button
                size="small"
                variant="outlined"
                onClick={() => {
                  if (dobInputMode === 'dob') {
                    setDobInputMode('age');
                    // Calculate age from existing DOB
                    if (form.dob) {
                      const birthDate = new Date(form.dob);
                      const today = new Date();
                      const age = today.getFullYear() - birthDate.getFullYear();
                      setAgeInput(String(age));
                    }
                  } else {
                    setDobInputMode('dob');
                  }
                }}
                sx={{ minWidth: 80, mt: 1 }}
              >
                {dobInputMode === 'age' ? 'DOB' : 'Age'}
              </Button>
            </Stack>
            <Stack direction="row" spacing={2}>
              <TextField
                label="Phone"
                value={form.phone}
                onChange={(event) => setForm({ ...form, phone: event.target.value })}
                error={!!errors.phone}
                helperText={errors.phone}
                fullWidth
              />
              <TextField
                label="Email"
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                error={!!errors.email}
                helperText={errors.email}
                fullWidth
              />
            </Stack>
            <TextField
              label="Address"
              value={form.address}
              onChange={(event) => setForm({ ...form, address: event.target.value })}
              fullWidth
            />
            <Autocomplete
              multiple
              freeSolo
              options={COMMON_ALLERGIES}
              value={parseAlertList(form.allergies)}
              onChange={(event, value) => setForm({ ...form, allergies: value.join(', ') })}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Allergies"
                  placeholder="Penicillin, latex..."
                  helperText="Shown as a red alert on the patient record and when prescribing"
                />
              )}
            />
            <Autocomplete
              multiple
              freeSolo
              options={COMMON_MEDICAL_ALERTS}
              value={parseAlertList(form.medical_alerts)}
              onChange={(event, value) => setForm({ ...form, medical_alerts: value.join(', ') })}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Medical Alerts"
                  placeholder="Anticoagulants, pregnancy..."
                />
              )}
            />
            <TextField
              label="Medical History"
              value={form.medical_history}
              onChange={(event) => setForm({ ...form, medical_history: event.target.value })}
              multiline
              minRows={2}
              fullWidth
            />
            <Autocomplete
              multiple
              freeSolo
              options={patientTags}
              value={form.tags || []}
              onChange={(event, newValue) => setForm({ ...form, tags: newValue })}
              renderTags={(value, getTagProps) =>
                value.map((option, index) => (
                  <Chip
                    key={option}
                    label={option}
                    size="small"
                    {...getTagProps({ index })}
                    sx={{ bgcolor: 'primary.softBorder', color: 'primary.dark' }}
                  />
                ))
              }
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Tags"
                  placeholder="Add tags..."
                  helperText="Select from list or type custom tags"
                />
              )}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ pr: 3, pb: 2 }}>
          <Button onClick={handleClose}>Cancel</Button>
          <Button variant="contained" onClick={handleSubmit}>
            Save
          </Button>
        </DialogActions>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={deleteDialog.open}
        onClose={() => setDeleteDialog({ open: false, patient: null })}
        onConfirm={confirmDeletePatient}
        title="Archive Patient"
        message={
          deleteDialog.patient
            ? `Archive ${deleteDialog.patient.first_name} ${deleteDialog.patient.last_name}? They will be removed from your patient list, but their appointments, billing, notes and chart are all kept. You can restore them at any time from the Archived filter.`
            : ''
        }
        confirmText="Archive"
        variant="warning"
      />

      {/* Bulk Tag Dialog */}
      <Dialog
        open={bulkTagDialog}
        onClose={() => setBulkTagDialog(false)}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}
      >
        <DialogTitle sx={{ fontWeight: 700, pb: 1 }}>
          <Stack direction="row" alignItems="center" spacing={1}>
            <LocalOfferIcon sx={{ color: 'primary.dark' }} />
            <span>
              Add Tag to {selectedIds.size} Patient{selectedIds.size !== 1 ? 's' : ''}
            </span>
          </Stack>
        </DialogTitle>
        <DialogContent>
          <Autocomplete
            multiple
            freeSolo
            options={patientTags}
            value={bulkTagSelection}
            onChange={(_, val) => setBulkTagSelection(val)}
            renderTags={(value, getTagProps) =>
              value.map((option, index) => (
                <Chip
                  key={option}
                  label={option}
                  size="small"
                  sx={{ bgcolor: 'primary.soft', color: 'primary.dark' }}
                  {...getTagProps({ index })}
                />
              ))
            }
            renderInput={(params) => (
              <TextField
                {...params}
                label="Select or type tags"
                placeholder="Add tags..."
                size="small"
                sx={{ mt: 1 }}
                helperText="Choose existing tags or type a new one and press Enter"
              />
            )}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setBulkTagDialog(false)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={bulkTagSelection.length === 0}
            onClick={handleBulkAddTag}
            sx={{ bgcolor: 'primary.dark', '&:hover': { bgcolor: '#4338CA' } }}
          >
            Apply Tags
          </Button>
        </DialogActions>
      </Dialog>

      {/* Bulk Delete Confirmation Dialog */}
      <ConfirmDialog
        open={bulkDeleteDialog}
        onClose={() => setBulkDeleteDialog(false)}
        onConfirm={handleBulkDelete}
        title={`Archive ${selectedIds.size} Patients`}
        message={`Archive ${selectedIds.size} patients? They will be removed from your patient list, but all of their records are kept and can be restored from the Archived filter.`}
        confirmText="Archive All"
        variant="danger"
      />

      {/* Duplicate Patient Warning */}
      <ConfirmDialog
        open={duplicateDialog.open}
        onClose={() => setDuplicateDialog({ open: false, duplicates: [] })}
        onConfirm={savePatient}
        title="Possible Duplicate Patient"
        message={`A patient with a similar name or phone number already exists:\n${duplicateDialog.duplicates.map((p) => `• ${p.first_name} ${p.last_name} (${p.phone || 'no phone'})`).join('\n')}\n\nSave anyway?`}
        confirmText="Save Anyway"
        variant="warning"
      />

      {/* Add Procedure Dialog */}
      <Dialog
        open={procedureDialog.open}
        onClose={() => setProcedureDialog({ open: false, patient: null })}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>
          Add Procedure{' '}
          {procedureDialog.patient &&
            `- ${procedureDialog.patient.first_name} ${procedureDialog.patient.last_name}`}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Autocomplete
              options={procedures}
              getOptionLabel={(option) => (option.code ? `${option.code} - ${option.name}` : '')}
              value={procedures.find((p) => p.code === procedureForm.procedure_code) || null}
              onChange={(event, newValue) => {
                if (newValue) {
                  setProcedureForm({
                    ...procedureForm,
                    procedure_code: newValue.code,
                    procedure_name: newValue.name,
                    cost: newValue.cost || '',
                  });
                } else {
                  setProcedureForm({
                    ...procedureForm,
                    procedure_code: '',
                    procedure_name: '',
                    cost: '',
                  });
                }
              }}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Procedure"
                  placeholder="Search procedures..."
                  size="small"
                />
              )}
              renderOption={(props, option) => (
                <li {...props} key={option.id}>
                  <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                    <Typography variant="body2" fontWeight={600}>
                      {option.code} - {option.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {option.category} • ${option.cost || 0}
                    </Typography>
                  </Box>
                </li>
              )}
              isOptionEqualToValue={(option, value) => option.code === value?.code}
              fullWidth
            />
            <TextField
              label="Cost ($)"
              type="number"
              value={procedureForm.cost}
              onChange={(e) => setProcedureForm({ ...procedureForm, cost: e.target.value })}
              fullWidth
              size="small"
            />
            <TextField
              label="Notes"
              value={procedureForm.notes}
              onChange={(e) => setProcedureForm({ ...procedureForm, notes: e.target.value })}
              multiline
              rows={2}
              fullWidth
              size="small"
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setProcedureDialog({ open: false, patient: null })}>Cancel</Button>
          <Button
            variant="contained"
            onClick={saveProcedure}
            disabled={!procedureForm.procedure_name}
          >
            Add Procedure
          </Button>
        </DialogActions>
      </Dialog>

      {/* Add Prescription Dialog */}
      <PrescriptionEditor
        open={prescriptionDialog.open}
        onClose={() => setPrescriptionDialog({ open: false, patient: null })}
        onSave={savePrescription}
        patient={prescriptionDialog.patient}
      />

      {/* Add Appointment Dialog */}
      <Dialog
        open={appointmentDialog.open}
        onClose={() => setAppointmentDialog({ open: false, patient: null })}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>
          Book Appointment{' '}
          {appointmentDialog.patient &&
            `- ${appointmentDialog.patient.first_name} ${appointmentDialog.patient.last_name}`}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <DateField
              label="Date"
              value={appointmentForm.appointment_date}
              onChange={(e) =>
                setAppointmentForm({ ...appointmentForm, appointment_date: e.target.value })
              }
              InputLabelProps={{ shrink: true }}
              fullWidth
              size="small"
            />
            <TextField
              label="Time"
              select
              value={appointmentForm.appointment_time}
              onChange={(e) =>
                setAppointmentForm({ ...appointmentForm, appointment_time: e.target.value })
              }
              fullWidth
              size="small"
            >
              {timeSlots.map((slot) => (
                <MenuItem key={slot.value} value={slot.value}>
                  {slot.label}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Notes"
              value={appointmentForm.notes}
              onChange={(e) => setAppointmentForm({ ...appointmentForm, notes: e.target.value })}
              multiline
              rows={2}
              fullWidth
              size="small"
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setAppointmentDialog({ open: false, patient: null })}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={saveAppointment}
            disabled={!appointmentForm.appointment_date || !appointmentForm.appointment_time}
          >
            Book Appointment
          </Button>
        </DialogActions>
      </Dialog>

      {/* Snackbar */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={() => setSnackbar({ ...snackbar, open: false })}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          onClose={() => setSnackbar({ ...snackbar, open: false })}
          severity={snackbar.severity}
          variant="filled"
        >
          {snackbar.message}
        </Alert>
      </Snackbar>

      <PatientImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => {
          loadPatients();
          setSnackbar({
            open: true,
            message: 'Patients imported successfully',
            severity: 'success',
          });
        }}
      />
    </motion.div>
  );
}

export default PatientList;
