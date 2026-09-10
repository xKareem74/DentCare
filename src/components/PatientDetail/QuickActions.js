import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  ButtonBase,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Fab,
  Grid,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { motion, AnimatePresence } from 'framer-motion';
import EventIcon from '@mui/icons-material/Event';
import AddIcon from '@mui/icons-material/Add';
import MedicalServicesIcon from '@mui/icons-material/MedicalServices';
import MedicationIcon from '@mui/icons-material/Medication';
import ReceiptIcon from '@mui/icons-material/Receipt';
import HistoryIcon from '@mui/icons-material/History';
import ScienceIcon from '@mui/icons-material/Science';
import { format, addDays } from 'date-fns';
import {
  addAppointmentAsync,
  addTreatmentPlan,
  addPrescription,
  addBillingItemAsync,
  checkAppointmentConflict,
  getDentalChartAsync,
  addLabRequest,
  getProcedureTemplatesAsync,
} from '../../services/database';
import { getCategoryColor } from '../../data/procedures';
import TeethPickerDialog from '../Common/TeethPickerDialog';
import { syncChartForPlan } from '../../services/chartSync';
import MedicalAlertBanner from '../Common/MedicalAlertBanner';
import TimeSlotGrid from '../Common/TimeSlotGrid';
import DateField from '../Common/DateField';
import { bidiInputProps, bidiFieldSx } from '../../utils/bidi';

const quickActionItems = [
  {
    id: 'appointment',
    label: 'Schedule Appointment',
    shortLabel: 'Schedule',
    icon: EventIcon,
    color: '#4F46E5',
    description: 'Book a new appointment',
  },
  {
    id: 'procedure',
    label: 'Record Procedure',
    shortLabel: 'Record',
    icon: HistoryIcon,
    color: '#059669',
    description: 'Log completed procedure',
  },
  {
    id: 'prescription',
    label: 'New Prescription',
    shortLabel: 'Prescribe',
    icon: MedicationIcon,
    color: '#4F46E5',
    description: 'Write a prescription',
  },
  {
    id: 'lab',
    label: 'Lab Request',
    shortLabel: 'Lab',
    icon: ScienceIcon,
    color: '#4F46E5',
    description: 'Create lab work request',
  },
  {
    id: 'billing',
    label: 'Add Charge',
    shortLabel: 'Charge',
    icon: ReceiptIcon,
    color: '#B45309',
    description: 'Add billing item',
  },
];

const labRequestTypes = [
  'Crown',
  'Bridge',
  'Denture',
  'Partial Denture',
  'Implant Crown',
  'Veneer',
  'Night Guard',
  'Retainer',
  'Other',
];

const commonMedications = [
  { name: 'Amoxicillin', dosage: '500mg', frequency: '3 times daily', duration: 7 },
  { name: 'Ibuprofen', dosage: '400mg', frequency: 'Every 6 hours as needed', duration: 5 },
  { name: 'Chlorhexidine Rinse', dosage: '15ml', frequency: '2 times daily', duration: 14 },
  { name: 'Metronidazole', dosage: '400mg', frequency: '3 times daily', duration: 5 },
  { name: 'Clindamycin', dosage: '300mg', frequency: '4 times daily', duration: 7 },
  { name: 'Acetaminophen', dosage: '500mg', frequency: 'Every 6 hours as needed', duration: 3 },
];

// Map procedure category to appointment type
const categoryToType = (category) => {
  switch (category) {
    case 'Diagnostic':
    case 'Preventive':
      return 'Checkup';
    case 'Restorative':
    case 'Endodontics':
      return 'Treatment';
    case 'Periodontics':
      return 'Cleaning';
    case 'Oral Surgery':
    case 'Implants':
      return 'Treatment';
    case 'Orthodontics':
      return 'Consultation';
    case 'Prosthodontics':
      return 'Treatment';
    case 'Adjunctive General':
      return 'Emergency';
    default:
      return '';
  }
};

function QuickActions({ patient, onActionComplete }) {
  const [open, setOpen] = useState(false);
  const [activeDialog, setActiveDialog] = useState(null);
  const [teethPickerOpen, setTeethPickerOpen] = useState(false);
  const [dentalChart, setDentalChart] = useState({});
  const [procedures, setProcedures] = useState([]);

  // Load dental chart when patient changes
  useEffect(() => {
    const loadChart = async () => {
      if (patient) {
        const chart = await getDentalChartAsync(patient.id);
        setDentalChart(chart || {});
      }
    };
    loadChart();
  }, [patient]);

  // Load procedure templates from database
  useEffect(() => {
    const loadProcs = async () => {
      const procs = await getProcedureTemplatesAsync();
      setProcedures(procs);
    };
    loadProcs();
  }, []);
  const [appointmentForm, setAppointmentForm] = useState({
    date: format(new Date(), 'yyyy-MM-dd'),
    time: '16:00',
    type: 'Checkup',
    notes: '',
    duration: 30,
    procedure_code: '',
    procedure_name: '',
    procedure_cost: 0,
  });
  const [procedureForm, setProcedureForm] = useState({
    procedure_code: '',
    procedure_name: '',
    teeth: '',
    date_performed: format(new Date(), 'yyyy-MM-dd'),
    cost: '',
    notes: '',
  });
  const [prescriptionForm, setPrescriptionForm] = useState({
    medication: '',
    dosage: '',
    frequency: '',
    start_date: format(new Date(), 'yyyy-MM-dd'),
    end_date: '',
    instructions: '',
  });
  const [billingForm, setBillingForm] = useState({
    description: '',
    amount: '',
    status: 'pending',
  });
  const [labForm, setLabForm] = useState({
    request_type: '',
    teeth: '',
    due_date: format(addDays(new Date(), 14), 'yyyy-MM-dd'),
    special_instructions: '',
  });
  const [conflict, setConflict] = useState(null);

  const handleActionClick = (actionId) => {
    setOpen(false);
    setActiveDialog(actionId);
  };

  const handleClose = () => {
    setActiveDialog(null);
    setConflict(null);
  };

  // Appointment
  //
  // A clash is a warning the front desk can accept, not a veto - two chairs, or
  // a hygienist working beside a dentist, are ordinary. The first attempt shows
  // who is already booked; pressing Schedule again books alongside them.
  const handleAppointmentSubmit = async ({ allowOverlap = false } = {}) => {
    if (!allowOverlap) {
      const conflictCheck = await checkAppointmentConflict(
        appointmentForm.date,
        appointmentForm.time,
        appointmentForm.duration
      );

      if (conflictCheck) {
        setConflict(conflictCheck);
        return;
      }
    }

    await addAppointmentAsync({
      allow_overlap: allowOverlap || undefined,
      patient_id: patient.id,
      appointment_date: appointmentForm.date,
      appointment_time: appointmentForm.time,
      type: appointmentForm.type,
      notes: appointmentForm.notes,
      duration: appointmentForm.duration,
      procedure_code: appointmentForm.procedure_code,
      procedure_name: appointmentForm.procedure_name,
      procedure_cost: appointmentForm.procedure_cost,
      status: 'scheduled',
    });
    handleClose();
    onActionComplete?.('appointment', 'Appointment scheduled successfully');
  };

  // Procedure
  const handleProcedureSubmit = async () => {
    const plan = {
      ...procedureForm,
      type: 'procedure',
      status: 'completed',
    };
    addTreatmentPlan(patient.id, plan);

    // Recording a procedure here never marked the tooth. The treatment plan
    // screen has always done this; the quick action simply did not.
    try {
      await syncChartForPlan(patient.id, plan);
    } catch (e) {
      console.warn('Could not update the dental chart:', e);
    }

    // Also add to billing
    if (procedureForm.cost) {
      await addBillingItemAsync(patient.id, {
        description: `${procedureForm.procedure_code} - ${procedureForm.procedure_name}${procedureForm.teeth ? ` (Teeth: ${procedureForm.teeth})` : ''}`,
        amount: procedureForm.cost,
        status: 'pending',
      });
    }

    handleClose();
    onActionComplete?.('procedure', 'Procedure recorded');
  };

  const handleProcedureSelect = (proc) => {
    setProcedureForm({
      ...procedureForm,
      procedure_code: proc.code,
      procedure_name: proc.name,
      cost: proc.cost,
    });
  };

  // Prescription
  const handlePrescriptionSubmit = () => {
    addPrescription(patient.id, prescriptionForm);
    handleClose();
    onActionComplete?.('prescription', 'Prescription created');
  };

  const handleMedicationSelect = (med) => {
    const endDate = new Date();
    endDate.setDate(endDate.getDate() + med.duration);
    setPrescriptionForm({
      ...prescriptionForm,
      medication: med.name,
      dosage: med.dosage,
      frequency: med.frequency,
      end_date: format(endDate, 'yyyy-MM-dd'),
    });
  };

  // Billing
  const handleBillingSubmit = async () => {
    await addBillingItemAsync(patient.id, billingForm);
    handleClose();
    onActionComplete?.('billing', 'Billing item added');
  };

  // Lab Request
  const handleLabSubmit = () => {
    if (!labForm.request_type) return;
    addLabRequest({
      patient_id: patient.id,
      request_type: labForm.request_type,
      teeth: labForm.teeth,
      due_date: labForm.due_date,
      special_instructions: labForm.special_instructions,
      status: 'pending',
    });
    handleClose();
    setLabForm({
      request_type: '',
      teeth: '',
      due_date: format(addDays(new Date(), 14), 'yyyy-MM-dd'),
      special_instructions: '',
    });
    onActionComplete?.('lab', 'Lab request created');
  };

  const dialogs = (
    <>
      {/* Appointment Dialog */}
      <Dialog open={activeDialog === 'appointment'} onClose={handleClose} maxWidth="sm" fullWidth>
        <DialogTitle>
          <Stack direction="row" spacing={1} alignItems="center">
            <EventIcon sx={{ color: 'primary.main' }} />
            <span>Schedule Appointment</span>
          </Stack>
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {conflict && (
              <Alert severity="warning">
                {conflict.patient_name} already has an appointment at this time. Press Schedule
                again to book alongside it.
              </Alert>
            )}
            <Stack direction="row" spacing={2}>
              <DateField
                label="Date"
                InputLabelProps={{ shrink: true }}
                value={appointmentForm.date}
                onChange={(e) => {
                  setConflict(null);
                  setAppointmentForm({ ...appointmentForm, date: e.target.value });
                }}
                fullWidth
                size="small"
              />
              <TextField
                label="Duration (min)"
                type="number"
                value={appointmentForm.duration}
                onChange={(e) => {
                  setConflict(null);
                  setAppointmentForm({
                    ...appointmentForm,
                    duration: parseInt(e.target.value) || 30,
                  });
                }}
                fullWidth
                size="small"
              />
            </Stack>
            <TimeSlotGrid
              value={appointmentForm.time}
              onChange={(time) => {
                setConflict(null);
                setAppointmentForm((prev) => ({ ...prev, time }));
              }}
              interval={30}
              rangeMode
              duration={appointmentForm.duration}
              onDurationChange={(dur) => {
                setConflict(null);
                setAppointmentForm((prev) => ({ ...prev, duration: dur }));
              }}
            />
            <Autocomplete
              options={procedures}
              value={procedures.find((p) => p.code === appointmentForm.procedure_code) || null}
              onChange={(e, newValue) => {
                if (newValue) {
                  setAppointmentForm((prev) => ({
                    ...prev,
                    procedure_code: newValue.code,
                    procedure_name: newValue.name,
                    procedure_cost: newValue.cost,
                    type: categoryToType(newValue.category) || prev.type,
                  }));
                } else {
                  setAppointmentForm((prev) => ({
                    ...prev,
                    procedure_code: '',
                    procedure_name: '',
                    procedure_cost: 0,
                  }));
                }
              }}
              getOptionLabel={(option) => option.name || ''}
              groupBy={(option) => option.category}
              filterOptions={(options, { inputValue }) => {
                const search = inputValue.toLowerCase();
                return options.filter(
                  (opt) =>
                    opt.code.toLowerCase().includes(search) ||
                    opt.name.toLowerCase().includes(search) ||
                    opt.category.toLowerCase().includes(search)
                );
              }}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Procedure (optional)"
                  placeholder="Search procedure..."
                  size="small"
                  InputProps={{
                    ...params.InputProps,
                    startAdornment: (
                      <>
                        <MedicalServicesIcon sx={{ color: 'text.disabled', mr: 1, fontSize: 18 }} />
                        {params.InputProps.startAdornment}
                      </>
                    ),
                  }}
                />
              )}
              fullWidth
              ListboxProps={{ sx: { maxHeight: 200 } }}
            />
            {appointmentForm.procedure_code && (
              <Box
                sx={{
                  p: 1,
                  borderRadius: 1.5,
                  bgcolor: 'primary.soft',
                  border: '1px solid #EEF2FF',
                }}
              >
                <Stack direction="row" spacing={1} alignItems="center">
                  <Chip
                    label={appointmentForm.procedure_code}
                    size="small"
                    sx={{
                      height: 20,
                      fontSize: 10,
                      fontWeight: 700,
                      bgcolor: 'primary.main',
                      color: 'white',
                    }}
                  />
                  <Typography variant="caption" fontWeight={500}>
                    {appointmentForm.procedure_name}
                  </Typography>
                </Stack>
              </Box>
            )}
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
          <Button onClick={handleClose}>Cancel</Button>
          <Button
            variant="contained"
            onClick={() => handleAppointmentSubmit({ allowOverlap: Boolean(conflict) })}
          >
            Schedule
          </Button>
        </DialogActions>
      </Dialog>

      {/* Procedure Dialog */}
      <Dialog open={activeDialog === 'procedure'} onClose={handleClose} maxWidth="sm" fullWidth>
        <DialogTitle>
          <Stack direction="row" spacing={1} alignItems="center">
            <HistoryIcon sx={{ color: 'success.main' }} />
            <span>Record Completed Procedure</span>
          </Stack>
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Alert severity="info" sx={{ fontSize: 13 }}>
              This records a procedure that was completed and adds it to billing.
            </Alert>

            <Typography variant="caption" color="text.secondary">
              Common Procedures:
            </Typography>
            <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
              {procedures.slice(0, 8).map((proc) => (
                <Chip
                  key={proc.code}
                  label={proc.name}
                  size="small"
                  onClick={() => handleProcedureSelect(proc)}
                  sx={{
                    cursor: 'pointer',
                    fontSize: 11,
                    bgcolor:
                      procedureForm.procedure_code === proc.code
                        ? getCategoryColor(proc.category)
                        : 'action.hover',
                    color: procedureForm.procedure_code === proc.code ? 'white' : 'text.primary',
                  }}
                />
              ))}
            </Stack>

            <Divider />

            <Grid container spacing={2}>
              <Grid size={6}>
                <TextField
                  label="Procedure Code"
                  value={procedureForm.procedure_code}
                  onChange={(e) =>
                    setProcedureForm({ ...procedureForm, procedure_code: e.target.value })
                  }
                  fullWidth
                  size="small"
                />
              </Grid>
              <Grid size={6}>
                <TextField
                  label="Teeth (FDI)"
                  value={procedureForm.teeth}
                  onChange={(e) => setProcedureForm({ ...procedureForm, teeth: e.target.value })}
                  placeholder="Click to select teeth"
                  fullWidth
                  size="small"
                  onClick={() => setTeethPickerOpen(true)}
                  InputProps={{
                    readOnly: true,
                    sx: { cursor: 'pointer' },
                  }}
                />
              </Grid>
            </Grid>

            <TextField
              label="Procedure Name"
              value={procedureForm.procedure_name}
              onChange={(e) =>
                setProcedureForm({ ...procedureForm, procedure_name: e.target.value })
              }
              fullWidth
              size="small"
            />

            <Stack direction="row" spacing={2}>
              <DateField
                label="Date Performed"
                InputLabelProps={{ shrink: true }}
                value={procedureForm.date_performed}
                onChange={(e) =>
                  setProcedureForm({ ...procedureForm, date_performed: e.target.value })
                }
                fullWidth
                size="small"
              />
              <TextField
                label="Cost ($)"
                type="number"
                value={procedureForm.cost}
                onChange={(e) => setProcedureForm({ ...procedureForm, cost: e.target.value })}
                fullWidth
                size="small"
              />
            </Stack>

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
          <Button onClick={handleClose}>Cancel</Button>
          <Button
            variant="contained"
            color="success"
            onClick={handleProcedureSubmit}
            disabled={!procedureForm.procedure_name}
          >
            Record Procedure
          </Button>
        </DialogActions>
      </Dialog>

      {/* Prescription Dialog */}
      <Dialog open={activeDialog === 'prescription'} onClose={handleClose} maxWidth="sm" fullWidth>
        <DialogTitle>
          <Stack direction="row" spacing={1} alignItems="center">
            <MedicationIcon sx={{ color: 'primary.main' }} />
            <span>New Prescription</span>
          </Stack>
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <MedicalAlertBanner patient={patient} dense />
            <Typography variant="caption" color="text.secondary">
              Common Medications (click to auto-fill):
            </Typography>
            <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
              {commonMedications.map((med, idx) => (
                <Chip
                  key={idx}
                  label={med.name}
                  size="small"
                  onClick={() => handleMedicationSelect(med)}
                  sx={{
                    cursor: 'pointer',
                    bgcolor: prescriptionForm.medication === med.name ? '#4F46E5' : 'action.hover',
                    color: prescriptionForm.medication === med.name ? 'white' : 'text.primary',
                  }}
                />
              ))}
            </Stack>

            <Divider />

            <TextField
              label="Medication"
              value={prescriptionForm.medication}
              onChange={(e) =>
                setPrescriptionForm({ ...prescriptionForm, medication: e.target.value })
              }
              fullWidth
              size="small"
            />
            <Stack direction="row" spacing={2}>
              <TextField
                label="Dosage"
                value={prescriptionForm.dosage}
                onChange={(e) =>
                  setPrescriptionForm({ ...prescriptionForm, dosage: e.target.value })
                }
                placeholder="e.g., 500mg"
                fullWidth
                size="small"
              />
              <TextField
                label="Frequency"
                value={prescriptionForm.frequency}
                onChange={(e) =>
                  setPrescriptionForm({ ...prescriptionForm, frequency: e.target.value })
                }
                placeholder="e.g., 3 times daily"
                fullWidth
                size="small"
              />
            </Stack>
            <Stack direction="row" spacing={2}>
              <DateField
                label="Start Date"
                InputLabelProps={{ shrink: true }}
                value={prescriptionForm.start_date}
                onChange={(e) =>
                  setPrescriptionForm({ ...prescriptionForm, start_date: e.target.value })
                }
                fullWidth
                size="small"
              />
              <DateField
                label="End Date"
                InputLabelProps={{ shrink: true }}
                value={prescriptionForm.end_date}
                onChange={(e) =>
                  setPrescriptionForm({ ...prescriptionForm, end_date: e.target.value })
                }
                fullWidth
                size="small"
              />
            </Stack>
            <TextField
              label="Instructions"
              value={prescriptionForm.instructions}
              onChange={(e) =>
                setPrescriptionForm({ ...prescriptionForm, instructions: e.target.value })
              }
              multiline
              rows={2}
              placeholder="Take with food, avoid alcohol..."
              fullWidth
              size="small"
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={handleClose}>Cancel</Button>
          <Button
            variant="contained"
            sx={{ bgcolor: 'primary.main', '&:hover': { bgcolor: 'primary.dark' } }}
            onClick={handlePrescriptionSubmit}
          >
            Create Prescription
          </Button>
        </DialogActions>
      </Dialog>

      {/* Billing Dialog */}
      <Dialog open={activeDialog === 'billing'} onClose={handleClose} maxWidth="sm" fullWidth>
        <DialogTitle>
          <Stack direction="row" spacing={1} alignItems="center">
            <ReceiptIcon sx={{ color: 'warning.main' }} />
            <span>Add Billing Item</span>
          </Stack>
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField
              label="Description"
              value={billingForm.description}
              onChange={(e) => setBillingForm({ ...billingForm, description: e.target.value })}
              placeholder="e.g., Dental cleaning, Crown installation..."
              fullWidth
              size="small"
            />
            <Stack direction="row" spacing={2}>
              <TextField
                label="Amount ($)"
                type="number"
                value={billingForm.amount}
                onChange={(e) => setBillingForm({ ...billingForm, amount: e.target.value })}
                fullWidth
                size="small"
              />
              <TextField
                label="Status"
                select
                value={billingForm.status}
                onChange={(e) => setBillingForm({ ...billingForm, status: e.target.value })}
                fullWidth
                size="small"
              >
                <MenuItem value="pending">Pending</MenuItem>
                <MenuItem value="paid">Paid</MenuItem>
                <MenuItem value="partial">Partial</MenuItem>
              </TextField>
            </Stack>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={handleClose}>Cancel</Button>
          <Button
            variant="contained"
            sx={{ bgcolor: 'warning.main', '&:hover': { bgcolor: 'warning.dark' } }}
            onClick={handleBillingSubmit}
          >
            Add Charge
          </Button>
        </DialogActions>
      </Dialog>

      {/* Lab Request Dialog */}
      <Dialog open={activeDialog === 'lab'} onClose={handleClose} maxWidth="sm" fullWidth>
        <DialogTitle>
          <Stack direction="row" spacing={1} alignItems="center">
            <ScienceIcon sx={{ color: 'secondary.main' }} />
            <span>New Lab Request</span>
          </Stack>
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField
              label="Request Type"
              select
              value={labForm.request_type}
              onChange={(e) => setLabForm({ ...labForm, request_type: e.target.value })}
              fullWidth
              size="small"
              required
            >
              {labRequestTypes.map((type) => (
                <MenuItem key={type} value={type}>
                  {type}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Teeth (FDI)"
              value={labForm.teeth}
              onChange={(e) => setLabForm({ ...labForm, teeth: e.target.value })}
              placeholder="e.g., 11, 21-23"
              fullWidth
              size="small"
            />
            <DateField
              label="Due Date"
              InputLabelProps={{ shrink: true }}
              value={labForm.due_date}
              onChange={(e) => setLabForm({ ...labForm, due_date: e.target.value })}
              fullWidth
              size="small"
            />
            <TextField
              label="Special Instructions"
              value={labForm.special_instructions}
              onChange={(e) => setLabForm({ ...labForm, special_instructions: e.target.value })}
              multiline
              rows={3}
              placeholder="Enter any special instructions..."
              fullWidth
              size="small"
              inputProps={bidiInputProps}
              sx={bidiFieldSx}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={handleClose}>Cancel</Button>
          <Button
            variant="contained"
            sx={{ bgcolor: 'secondary.main', '&:hover': { bgcolor: 'secondary.dark' } }}
            onClick={handleLabSubmit}
            disabled={!labForm.request_type}
          >
            Create Request
          </Button>
        </DialogActions>
      </Dialog>

      {/* Teeth Picker Dialog */}
      <TeethPickerDialog
        open={teethPickerOpen}
        onClose={() => setTeethPickerOpen(false)}
        selectedTeeth={procedureForm.teeth}
        onSelect={(teeth) => setProcedureForm({ ...procedureForm, teeth })}
        dentalChart={dentalChart}
      />
    </>
  );

  const floatingMenu = (
    <>
      {/* Floating Menu */}
      <Box
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        sx={{
          position: 'fixed',
          top: 186,
          right: 42,
          zIndex: 1300,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
        }}
      >
        {/* Main FAB */}
        <Fab
          disableRipple
          sx={{
            width: 52,
            height: 52,
            background: open ? '#4338CA' : '#4F46E5',
            boxShadow: open
              ? '0 4px 20px rgba(124,58,237,0.6)'
              : '0 4px 16px rgba(124,58,237,0.45)',
            transition: 'all 0.25s ease',
            '&:hover': {
              background: '#4338CA',
              boxShadow: '0 6px 24px rgba(124,58,237,0.55)',
              transform: 'scale(1.06)',
            },
          }}
        >
          <motion.div
            animate={{ rotate: open ? 45 : 0 }}
            transition={{ duration: 0.2, ease: 'easeInOut' }}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <AddIcon sx={{ color: 'white', fontSize: 26 }} />
          </motion.div>
        </Fab>

        {/* Action Cards */}
        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.97 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              style={{
                marginTop: 10,
                display: 'flex',
                flexDirection: 'column',
                gap: 7,
                width: 220,
              }}
            >
              {quickActionItems.map((action, index) => {
                const Icon = action.icon;
                return (
                  <motion.div
                    key={action.id}
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ delay: index * 0.04, duration: 0.15, ease: 'easeOut' }}
                    style={{ width: '100%' }}
                  >
                    <ButtonBase
                      onClick={() => handleActionClick(action.id)}
                      sx={{
                        display: 'grid',
                        gridTemplateColumns: '40px 1fr',
                        columnGap: '12px',
                        alignItems: 'center',
                        px: '14px',
                        py: '10px',
                        bgcolor: 'background.paper',
                        borderRadius: 2.5,
                        boxShadow: '0 4px 20px rgba(0,0,0,0.1), 0 1px 4px rgba(0,0,0,0.06)',
                        border: `1.5px solid ${action.color}22`,
                        textAlign: 'left',
                        width: '100%',
                        boxSizing: 'border-box',
                        transition: 'all 0.18s ease',
                        '&:hover': {
                          bgcolor: 'background.paper',
                          borderColor: action.color,
                          boxShadow: `0 6px 28px ${action.color}40, 0 2px 8px rgba(0,0,0,0.08)`,
                        },
                      }}
                    >
                      <Box
                        sx={{
                          width: 40,
                          height: 40,
                          borderRadius: 2,
                          background: `${action.color}14`,
                          border: `1.5px solid ${action.color}30`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Icon sx={{ color: action.color, fontSize: 21, display: 'block' }} />
                      </Box>
                      <Box>
                        <Typography
                          variant="body2"
                          fontWeight={700}
                          noWrap
                          sx={{ color: 'text.primary', lineHeight: 1.3, fontSize: 13 }}
                        >
                          {action.label}
                        </Typography>
                        <Typography
                          variant="caption"
                          noWrap
                          sx={{ color: 'text.disabled', lineHeight: 1.2, fontSize: 11 }}
                        >
                          {action.description}
                        </Typography>
                      </Box>
                    </ButtonBase>
                  </motion.div>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </Box>
    </>
  );

  return (
    <>
      {createPortal(floatingMenu, document.body)}
      {dialogs}
    </>
  );
}

export default QuickActions;
