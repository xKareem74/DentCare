import React, { useState, useEffect } from 'react';
import {
  Alert,
  Autocomplete,
  Avatar,
  Box,
  Button,
  Checkbox,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  FormHelperText,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Radio,
  RadioGroup,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import PersonIcon from '@mui/icons-material/Person';
import DeleteIcon from '@mui/icons-material/Delete';
import ReceiptIcon from '@mui/icons-material/Receipt';
import RepeatIcon from '@mui/icons-material/Repeat';
import EventRepeatIcon from '@mui/icons-material/EventRepeat';
import EventIcon from '@mui/icons-material/Event';
import MedicalServicesIcon from '@mui/icons-material/MedicalServices';
import NotesIcon from '@mui/icons-material/Notes';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import { format, addWeeks, addMonths } from 'date-fns';
import { useAuth } from '../../contexts/AuthContext';
import {
  getPatientsAsync,
  getProvidersAsync,
  checkAppointmentConflict,
  addBillingItemAsync,
  updatePatient,
  addAppointmentAsync,
  addAppointmentSeriesAsync,
  updateAppointmentAsync,
  deleteAppointmentAsync,
  getAppointmentsAsync,
  getProcedureTemplatesAsync,
  updateAppointmentSeriesAsync,
  deleteAppointmentSeriesAsync,
} from '../../services/database';
import { validateRequired } from '../../utils/validation';
import { procedureCategories } from '../../data/procedures';
import { useDataSync } from '../../hooks/useDataSync';
import TimeSlotGrid, { getTimeLabel } from '../Common/TimeSlotGrid';
import DateField from '../Common/DateField';

// Section header component
const SectionHeader = ({ icon: Icon, label }) => (
  <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
    <Box
      sx={{
        width: 28,
        height: 28,
        borderRadius: 1.5,
        bgcolor: 'primary.soft',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon sx={{ fontSize: 16, color: 'primary.main' }} />
    </Box>
    <Typography
      variant="subtitle2"
      fontWeight={700}
      color="text.secondary"
      sx={{ textTransform: 'uppercase', letterSpacing: '0.05em', fontSize: 11 }}
    >
      {label}
    </Typography>
  </Stack>
);

function AppointmentEditor({ open, onClose, onSave, appointment = null, initialDate = null }) {
  const { hasPermission } = useAuth();
  const canManageBilling = hasPermission('manage_billing');
  const [patients, setPatients] = useState([]);
  const [providers, setProviders] = useState([]);
  const [procedures, setProcedures] = useState([]);
  const [bookedSlots, setBookedSlots] = useState([]);
  const isEditing = Boolean(appointment?.id);

  const loadData = async () => {
    const [patientsData, providersData, procsData] = await Promise.all([
      getPatientsAsync(),
      getProvidersAsync(),
      getProcedureTemplatesAsync(),
    ]);
    setPatients(patientsData);
    setProviders(providersData.filter((p) => p.is_active));
    setProcedures(procsData);
  };

  useEffect(() => {
    loadData();
  }, []);

  useDataSync(loadData);

  const getInitialForm = () => ({
    patient_id: '',
    provider_id: '',
    appointment_date: initialDate || format(new Date(), 'yyyy-MM-dd'),
    appointment_time: '16:00',
    duration: 30,
    type: '',
    notes: '',
    status: 'scheduled',
    confirmed: 0,
    procedure_code: '',
    procedure_name: '',
    procedure_cost: 0,
    // Recurring appointment fields
    is_recurring: false,
    recurrence_frequency: 'weekly',
    recurrence_count: 4,
    recurrence_end_date: '',
  });

  const [form, setForm] = useState(getInitialForm());
  const [errors, setErrors] = useState({});
  const [conflictWarning, setConflictWarning] = useState(null);
  const [overlapPrompt, setOverlapPrompt] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [createBilling, setCreateBilling] = useState(false);
  const [billingAmount, setBillingAmount] = useState('');
  const [previousStatus, setPreviousStatus] = useState(null);

  useEffect(() => {
    if (appointment) {
      setForm({
        patient_id: appointment.patient_id,
        provider_id: appointment.provider_id || '',
        appointment_date:
          appointment.appointment_date || initialDate || format(new Date(), 'yyyy-MM-dd'),
        appointment_time: appointment.appointment_time || '16:00',
        duration: appointment.duration || 30,
        type: appointment.type || '',
        notes: appointment.notes || '',
        status: isEditing ? appointment.status || 'scheduled' : 'scheduled',
        confirmed: appointment.confirmed || 0,
        procedure_code: appointment.procedure_code || '',
        procedure_name: appointment.procedure_name || '',
        procedure_cost: appointment.procedure_cost || 0,
        is_recurring: false,
        recurrence_frequency: 'weekly',
        recurrence_count: 4,
        recurrence_end_date: '',
      });
      setPreviousStatus(appointment.status);
      if (appointment.procedure_cost > 0) {
        setBillingAmount(String(appointment.procedure_cost));
      }
    } else {
      setForm(getInitialForm());
      setPreviousStatus(null);
    }
    setErrors({});
    setConflictWarning(null);
    setCreateBilling(false);
    if (!appointment || !appointment.procedure_cost) {
      setBillingAmount('');
    }
  }, [appointment, initialDate, open]);

  // Load booked slots when date changes
  useEffect(() => {
    const loadBookedSlots = async () => {
      if (!form.appointment_date) {
        setBookedSlots([]);
        return;
      }
      try {
        const dayAppointments = await getAppointmentsAsync(form.appointment_date);
        const booked = [];
        // Only the chosen provider's own day blocks their slots. The grid used
        // to mark every booking in the clinic, so a second dentist's morning
        // looked full when it was somebody else's.
        const asProvider = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
        const wantedProvider = asProvider(form.provider_id);
        dayAppointments.forEach((apt) => {
          // Skip current appointment when editing
          if (isEditing && apt.id === appointment?.id) return;
          if (apt.status === 'cancelled') return;
          if (asProvider(apt.provider_id) !== wantedProvider) return;

          const [h, m] = (apt.appointment_time || '09:00').split(':').map(Number);
          const dur = apt.duration || 30;
          const slots = Math.ceil(dur / 15);

          for (let i = 0; i < slots; i++) {
            const totalMinutes = h * 60 + m + i * 15;
            const slotH = Math.floor(totalMinutes / 60);
            const slotM = totalMinutes % 60;
            const timeStr = `${slotH.toString().padStart(2, '0')}:${slotM.toString().padStart(2, '0')}`;
            const patient = apt.patient_name || `Patient #${apt.patient_id}`;
            booked.push({ time: timeStr, patient, appointmentId: apt.id });
          }
        });
        setBookedSlots(booked);
      } catch (e) {
        setBookedSlots([]);
      }
    };
    loadBookedSlots();
  }, [form.appointment_date, form.provider_id, isEditing, appointment]);

  // Check for conflicts when date/time/duration changes
  useEffect(() => {
    if (!form.appointment_date || !form.appointment_time) return;
    let cancelled = false;
    checkAppointmentConflict(
      form.appointment_date,
      form.appointment_time,
      form.duration,
      isEditing ? appointment.id : null,
      form.provider_id || null
    ).then((conflict) => {
      if (!cancelled) setConflictWarning(conflict);
    });
    return () => {
      cancelled = true;
    };
  }, [
    form.appointment_date,
    form.appointment_time,
    form.duration,
    form.provider_id,
    isEditing,
    appointment,
  ]);

  const validateForm = () => {
    const newErrors = {};

    if (!form.patient_id) newErrors.patient_id = 'Please select a patient';

    const dateError = validateRequired(form.appointment_date, 'Date');
    if (dateError) newErrors.appointment_date = dateError;

    const timeError = validateRequired(form.appointment_time, 'Time');
    if (timeError) newErrors.appointment_time = timeError;

    if (form.duration < 5) newErrors.duration = 'Duration must be at least 5 minutes';

    // A booking belongs to somebody. Only enforced once the clinic has
    // registered providers — a clinic that has not set them up yet must still
    // be able to book.
    if (providers.length > 0 && !form.provider_id) {
      newErrors.provider_id = 'Choose who is seeing this patient';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [seriesEditDialog, setSeriesEditDialog] = useState(false);
  const [seriesEditScope, setSeriesEditScope] = useState('one');
  const [seriesDeleteDialog, setSeriesDeleteDialog] = useState(false);
  const [seriesDeleteScope, setSeriesDeleteScope] = useState('one');

  const isRecurringSeries = isEditing && Boolean(appointment?.series_id);

  // Calculate recurring appointment dates
  const getRecurringDates = () => {
    if (!form.is_recurring || !form.appointment_date) return [];

    const dates = [];
    // Append T00:00:00 so the string is parsed as local midnight, not UTC midnight
    const startDate = new Date(form.appointment_date + 'T00:00:00');
    let currentDate = startDate;

    const getNextDate = (date) => {
      switch (form.recurrence_frequency) {
        case 'weekly':
          return addWeeks(date, 1);
        case 'biweekly':
          return addWeeks(date, 2);
        case 'monthly':
          return addMonths(date, 1);
        default:
          return addWeeks(date, 1);
      }
    };

    if (form.recurrence_end_date) {
      const endDate = new Date(form.recurrence_end_date);
      while (currentDate <= endDate && dates.length < 52) {
        dates.push(format(currentDate, 'yyyy-MM-dd'));
        currentDate = getNextDate(currentDate);
      }
    } else {
      for (let i = 0; i < form.recurrence_count; i++) {
        dates.push(format(currentDate, 'yyyy-MM-dd'));
        currentDate = getNextDate(currentDate);
      }
    }

    return dates;
  };

  const recurringDates = form.is_recurring ? getRecurringDates() : [];

  const handleSubmit = async (options = {}) => {
    if (!validateForm()) return;

    // If editing a recurring appointment, ask scope first
    if (isRecurringSeries && !seriesEditDialog) {
      setSeriesEditScope('one');
      setSeriesEditDialog(true);
      return;
    }

    // A clash used to show an amber notice and then be refused by the database
    // anyway, so the warning read like something you could proceed past when
    // nothing could. Ask instead, and mean it either way.
    if (conflictWarning && !options.allowOverlap) {
      setOverlapPrompt(true);
      return;
    }

    setSaving(true);
    setError(null);
    setSeriesEditDialog(false);

    try {
      if (isEditing) {
        if (isRecurringSeries && seriesEditScope !== 'one') {
          const fromDate = seriesEditScope === 'following' ? appointment.appointment_date : null;
          await updateAppointmentSeriesAsync(appointment.series_id, form, fromDate);
        } else {
          await updateAppointmentAsync(appointment.id, {
            ...form,
            allow_overlap: options.allowOverlap || undefined,
          });
        }
      } else {
        if (form.is_recurring && recurringDates.length > 0) {
          // One call, one transaction: a clash on any occurrence rolls the
          // whole series back rather than leaving a partial one behind.
          // randomUUID stops two series created in the same millisecond from
          // sharing an id.
          const seriesId =
            (window.crypto?.randomUUID && window.crypto.randomUUID()) ||
            `${Date.now()}-${Math.random().toString(36).slice(2)}`;
          await addAppointmentSeriesAsync(
            recurringDates.map((date) => ({
              patient_id: form.patient_id,
              provider_id: form.provider_id || null,
              appointment_date: date,
              appointment_time: form.appointment_time,
              duration: form.duration,
              type: form.type,
              notes: form.notes,
              status: 'scheduled',
              procedure_code: form.procedure_code,
              procedure_name: form.procedure_name,
              procedure_cost: form.procedure_cost,
              series_id: seriesId,
              allow_overlap: options.allowOverlap || undefined,
            }))
          );
        } else {
          await addAppointmentAsync({
            ...form,
            allow_overlap: options.allowOverlap || undefined,
          });
        }
      }

      // Create billing item if completing appointment with billing
      if (createBilling && form.status === 'completed' && billingAmount) {
        try {
          await addBillingItemAsync(form.patient_id, {
            description: form.procedure_name
              ? `${form.procedure_code} - ${form.procedure_name}`
              : `Appointment - ${form.type || 'General Visit'}`,
            amount: parseFloat(billingAmount) || 0,
          });
        } catch (e) {
          console.warn('Failed to create billing item:', e);
        }
      }

      // Update patient's last_visit when appointment is marked as completed
      if (form.status === 'completed' && previousStatus !== 'completed') {
        try {
          await updatePatient(form.patient_id, { last_visit: form.appointment_date });
        } catch (e) {
          console.warn('Failed to update last_visit:', e);
        }
      }

      onSave();
    } catch (e) {
      console.error('Failed to save appointment:', e);
      // err.code does not survive the IPC boundary, so match on the message the
      // main process throws.
      const clashed = /conflict/i.test(e?.message || '');
      if (clashed && !options.allowOverlap) {
        setOverlapPrompt(true);
        return;
      }
      setError(
        clashed
          ? 'That time is still taken and could not be double-booked. Pick another time.'
          : 'Failed to save appointment. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  // Creating the charge requires manage_billing, which the IPC layer now
  // enforces. Offering the checkbox to a role that cannot use it would just
  // produce a failed write and a toast.
  const showBillingOption =
    form.status === 'completed' && previousStatus !== 'completed' && canManageBilling;

  const handleDeleteRequest = () => {
    if (isRecurringSeries) {
      setSeriesDeleteScope('one');
      setDeleteConfirm(false);
      setSeriesDeleteDialog(true);
    } else {
      setDeleteConfirm(true);
    }
  };

  const handleDelete = async () => {
    if (!appointment) return;

    setSaving(true);
    setError(null);

    try {
      if (isRecurringSeries && seriesDeleteScope !== 'one') {
        const fromDate = seriesDeleteScope === 'following' ? appointment.appointment_date : null;
        await deleteAppointmentSeriesAsync(appointment.series_id, fromDate);
      } else {
        await deleteAppointmentAsync(appointment.id);
      }
      setDeleteConfirm(false);
      setSeriesDeleteDialog(false);
      onSave();
    } catch (e) {
      console.error('Failed to delete appointment:', e);
      setError('Failed to delete appointment. Please try again.');
      setSaving(false);
    }
  };

  const handleClose = () => {
    setDeleteConfirm(false);
    onClose();
  };

  // Handle procedure selection
  const handleProcedureSelect = (event, newValue) => {
    if (newValue) {
      setForm((prev) => ({
        ...prev,
        procedure_code: newValue.code,
        procedure_name: newValue.name,
        procedure_cost: newValue.cost,
      }));
      setBillingAmount(String(newValue.cost));
    } else {
      setForm((prev) => ({
        ...prev,
        procedure_code: '',
        procedure_name: '',
        procedure_cost: 0,
      }));
      setBillingAmount('');
    }
  };

  // Get the selected procedure object for Autocomplete
  const selectedProcedure = procedures.find((p) => p.code === form.procedure_code) || null;

  // Get category color helper
  const getCatColor = (catName) => {
    const cat = procedureCategories.find((c) => c.name === catName);
    return cat ? cat.color : 'text.secondary';
  };

  return (
    <>
      <Dialog
        open={open}
        onClose={handleClose}
        fullWidth
        maxWidth="md"
        PaperProps={{
          sx: {
            borderRadius: 3,
            overflow: 'hidden',
          },
        }}
      >
        {/* Gradient Header */}
        <Box
          sx={{
            p: 2.5,
            background: '#4F46E5',
            color: 'white',
            position: 'relative',
            overflow: 'hidden',
            '&::before': {
              content: '""',
              position: 'absolute',
              top: -30,
              right: -30,
              width: 100,
              height: 100,
              borderRadius: '50%',
              background: 'rgba(255,255,255,0.08)',
              pointerEvents: 'none',
            },
          }}
        >
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box
              sx={{
                width: 40,
                height: 40,
                borderRadius: 2,
                bgcolor: 'rgba(255,255,255,0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <EventIcon sx={{ fontSize: 22 }} />
            </Box>
            <Box>
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="h6" fontWeight={700} sx={{ lineHeight: 1.2 }}>
                  {isEditing ? 'Edit Appointment' : 'New Appointment'}
                </Typography>
                {isRecurringSeries && (
                  <Chip
                    icon={<RepeatIcon sx={{ fontSize: '14px !important' }} />}
                    label="Series"
                    size="small"
                    sx={{
                      bgcolor: 'rgba(255,255,255,0.2)',
                      color: 'white',
                      height: 20,
                      fontSize: 11,
                    }}
                  />
                )}
              </Stack>
              <Typography variant="body2" sx={{ opacity: 0.85, fontSize: 13 }}>
                {isEditing ? 'Update appointment details' : 'Schedule a new patient visit'}
              </Typography>
            </Box>
          </Stack>
        </Box>

        <DialogContent sx={{ p: 3, bgcolor: 'background.default' }}>
          <Stack spacing={0}>
            {error && (
              <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>
                {error}
              </Alert>
            )}
            {conflictWarning && (
              <Alert severity="warning" sx={{ mb: 2, borderRadius: 2 }}>
                Time conflict with {conflictWarning.patient_name}&apos;s appointment at{' '}
                {getTimeLabel(conflictWarning.appointment_time)}
              </Alert>
            )}

            {/* ── Patient Section ── */}
            <Box sx={{ mb: 3 }}>
              <SectionHeader icon={PersonIcon} label="Patient" />
              <Stack spacing={2}>
                <Autocomplete
                  options={patients}
                  getOptionLabel={(option) =>
                    typeof option === 'object'
                      ? `${option.first_name} ${option.last_name} (${option.patient_code || ''})`
                      : ''
                  }
                  value={patients.find((p) => p.id === form.patient_id) || null}
                  onChange={(e, newValue) => {
                    setForm({ ...form, patient_id: newValue?.id || '' });
                  }}
                  isOptionEqualToValue={(option, value) => option.id === value?.id}
                  renderOption={(props, option) => (
                    <Box component="li" {...props} key={option.id}>
                      <Stack direction="row" spacing={1.5} alignItems="center">
                        <Avatar
                          sx={{ width: 32, height: 32, bgcolor: 'primary.main', fontSize: 13 }}
                        >
                          {option.first_name?.[0] || '?'}
                          {option.last_name?.[0] || ''}
                        </Avatar>
                        <Box>
                          <Typography variant="body2" fontWeight={500}>
                            {option.first_name} {option.last_name}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {option.patient_code || ''}
                            {option.phone ? ` • ${option.phone}` : ''}
                          </Typography>
                        </Box>
                      </Stack>
                    </Box>
                  )}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      label="Patient"
                      required
                      error={!!errors.patient_id}
                      helperText={errors.patient_id}
                      placeholder="Search by name..."
                      size="small"
                      InputProps={{
                        ...params.InputProps,
                        startAdornment: (
                          <>
                            <PersonIcon sx={{ color: 'text.disabled', mr: 1, fontSize: 18 }} />
                            {params.InputProps.startAdornment}
                          </>
                        ),
                      }}
                      sx={{ bgcolor: 'background.paper', borderRadius: 1 }}
                    />
                  )}
                  fullWidth
                  filterOptions={(options, { inputValue }) => {
                    const searchTerm = inputValue.toLowerCase();
                    return options.filter(
                      (option) =>
                        `${option.first_name} ${option.last_name}`
                          .toLowerCase()
                          .includes(searchTerm) ||
                        option.phone?.includes(searchTerm) ||
                        option.email?.toLowerCase().includes(searchTerm) ||
                        option.patient_code?.toLowerCase().includes(searchTerm)
                    );
                  }}
                />

                {/* Who is seeing the patient is part of booking, not an
                    afterthought: this was hidden entirely until a provider
                    existed, and optional once one did, so bookings carried no
                    provider and the schedule could not say who anyone was with. */}
                {providers.length === 0 ? (
                  <Alert severity="info" sx={{ borderRadius: 2 }}>
                    No providers yet. Add the clinic&apos;s dentists in Settings &rarr; Providers,
                    and appointments can be booked with one.
                  </Alert>
                ) : (
                  <FormControl fullWidth size="small" required error={Boolean(errors.provider_id)}>
                    <InputLabel>Provider</InputLabel>
                    <Select
                      value={form.provider_id}
                      label="Provider"
                      onChange={(e) => setForm({ ...form, provider_id: e.target.value })}
                      sx={{ bgcolor: 'background.paper' }}
                    >
                      <MenuItem value="">
                        <em>Not assigned yet</em>
                      </MenuItem>
                      {providers.map((provider) => (
                        <MenuItem key={provider.id} value={provider.id}>
                          <Stack direction="row" alignItems="center" spacing={1}>
                            <Box
                              sx={{
                                width: 10,
                                height: 10,
                                borderRadius: '50%',
                                bgcolor: provider.color || '#4F46E5',
                              }}
                            />
                            <span>{provider.name}</span>
                            {provider.title && (
                              <Typography variant="caption" color="text.secondary">
                                ({provider.title})
                              </Typography>
                            )}
                          </Stack>
                        </MenuItem>
                      ))}
                    </Select>
                    {errors.provider_id && <FormHelperText>{errors.provider_id}</FormHelperText>}
                  </FormControl>
                )}
              </Stack>
            </Box>

            <Divider sx={{ mb: 3 }} />

            {/* ── Schedule Section ── */}
            <Box sx={{ mb: 3 }}>
              <SectionHeader icon={AccessTimeIcon} label="Schedule" />
              <Stack spacing={2}>
                <Stack direction="row" spacing={2}>
                  <DateField
                    label="Date"
                    value={form.appointment_date}
                    onChange={(e) => setForm({ ...form, appointment_date: e.target.value })}
                    InputLabelProps={{ shrink: true }}
                    error={!!errors.appointment_date}
                    helperText={errors.appointment_date}
                    fullWidth
                    required
                    size="small"
                    sx={{ bgcolor: 'background.paper', borderRadius: 1 }}
                  />
                  <TextField
                    label="Duration (minutes)"
                    type="number"
                    value={form.duration}
                    onChange={(e) => setForm({ ...form, duration: parseInt(e.target.value) || 30 })}
                    error={!!errors.duration}
                    helperText={errors.duration}
                    inputProps={{ min: 5 }}
                    fullWidth
                    size="small"
                    sx={{ bgcolor: 'background.paper', borderRadius: 1 }}
                  />
                </Stack>

                {/* Visual Time Grid */}
                <TimeSlotGrid
                  value={form.appointment_time}
                  onChange={(time) => setForm((prev) => ({ ...prev, appointment_time: time }))}
                  bookedSlots={bookedSlots}
                  interval={30}
                  rangeMode
                  duration={form.duration}
                  onDurationChange={(dur) => setForm((prev) => ({ ...prev, duration: dur }))}
                />
                {errors.appointment_time && (
                  <Typography variant="caption" color="error">
                    {errors.appointment_time}
                  </Typography>
                )}
              </Stack>
            </Box>

            <Divider sx={{ mb: 3 }} />

            {/* ── Procedure Section ── */}
            <Box sx={{ mb: 3 }}>
              <SectionHeader icon={MedicalServicesIcon} label="Procedure" />
              <Autocomplete
                options={procedures}
                value={selectedProcedure}
                onChange={handleProcedureSelect}
                getOptionLabel={(option) => option.name || ''}
                groupBy={(option) => option.category}
                renderGroup={(params) => (
                  <li key={params.key}>
                    <Box
                      sx={{
                        px: 2,
                        py: 0.75,
                        bgcolor: 'background.default',
                        borderBottom: '1px solid',
                        borderColor: 'divider',
                        position: 'sticky',
                        top: -8,
                        zIndex: 1,
                      }}
                    >
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Box
                          sx={{
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            bgcolor: getCatColor(params.group),
                          }}
                        />
                        <Typography
                          variant="caption"
                          fontWeight={700}
                          color="text.secondary"
                          sx={{ textTransform: 'uppercase', letterSpacing: '0.03em' }}
                        >
                          {params.group}
                        </Typography>
                      </Stack>
                    </Box>
                    <ul style={{ padding: 0 }}>{params.children}</ul>
                  </li>
                )}
                renderOption={(props, option) => (
                  <Box component="li" {...props} key={option.code}>
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography variant="body2" fontWeight={500} noWrap>
                        {option.name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {option.code}
                      </Typography>
                    </Box>
                  </Box>
                )}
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
                    label="Search CDT Procedure"
                    placeholder="Type code, name, or category..."
                    size="small"
                    InputProps={{
                      ...params.InputProps,
                      startAdornment: (
                        <>
                          <MedicalServicesIcon
                            sx={{ color: 'text.disabled', mr: 1, fontSize: 18 }}
                          />
                          {params.InputProps.startAdornment}
                        </>
                      ),
                    }}
                    sx={{ bgcolor: 'background.paper', borderRadius: 1 }}
                  />
                )}
                fullWidth
                ListboxProps={{ sx: { maxHeight: 280 } }}
              />

              {/* Selected procedure display */}
              {form.procedure_code && (
                <Box
                  sx={{
                    mt: 1.5,
                    p: 1.5,
                    borderRadius: 2,
                    bgcolor: 'primary.soft',
                    border: '1px solid #EEF2FF',
                  }}
                >
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Chip
                      label={form.procedure_code}
                      size="small"
                      sx={{
                        height: 22,
                        fontSize: 11,
                        fontWeight: 700,
                        bgcolor: 'primary.main',
                        color: 'white',
                      }}
                    />
                    <Typography variant="body2" fontWeight={500} color="text.primary">
                      {form.procedure_name}
                    </Typography>
                  </Stack>
                </Box>
              )}
            </Box>

            <Divider sx={{ mb: 3 }} />

            {/* ── Details Section ── */}
            <Box sx={{ mb: 3 }}>
              <SectionHeader icon={NotesIcon} label="Details" />
              <Stack spacing={2}>
                <FormControl fullWidth size="small">
                  <InputLabel>Status</InputLabel>
                  <Select
                    value={form.status}
                    label="Status"
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    sx={{ bgcolor: 'background.paper' }}
                  >
                    <MenuItem value="scheduled">Scheduled</MenuItem>
                    <MenuItem value="in-progress">In Progress</MenuItem>
                    <MenuItem value="completed">Completed</MenuItem>
                    <MenuItem value="cancelled">Cancelled</MenuItem>
                    <MenuItem value="no-show">No Show</MenuItem>
                  </Select>
                </FormControl>

                <FormControlLabel
                  control={
                    <Checkbox
                      checked={Boolean(form.confirmed)}
                      onChange={(e) => setForm({ ...form, confirmed: e.target.checked ? 1 : 0 })}
                      size="small"
                    />
                  }
                  label={
                    <Typography variant="body2">Appointment confirmed with patient</Typography>
                  }
                />

                <TextField
                  label="Notes"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  multiline
                  minRows={2}
                  fullWidth
                  size="small"
                  sx={{ bgcolor: 'background.paper', borderRadius: 1 }}
                />
              </Stack>
            </Box>

            {/* ── Recurring Section (new appointments only) ── */}
            {!isEditing && (
              <>
                <Divider sx={{ mb: 3 }} />
                <Box sx={{ mb: 3 }}>
                  <SectionHeader icon={EventRepeatIcon} label="Recurring" />
                  <Box
                    sx={{
                      p: 2,
                      bgcolor: 'background.paper',
                      borderRadius: 2,
                      border: '1px solid',
                      borderColor: 'divider',
                    }}
                  >
                    <FormControlLabel
                      control={
                        <Checkbox
                          checked={form.is_recurring}
                          onChange={(e) => setForm({ ...form, is_recurring: e.target.checked })}
                          size="small"
                        />
                      }
                      label={
                        <Typography variant="body2">Make this a recurring appointment</Typography>
                      }
                    />
                    <Collapse in={form.is_recurring}>
                      <Stack spacing={2} sx={{ mt: 1.5 }}>
                        <Stack direction="row" spacing={2}>
                          <FormControl fullWidth size="small">
                            <InputLabel>Frequency</InputLabel>
                            <Select
                              value={form.recurrence_frequency}
                              label="Frequency"
                              onChange={(e) =>
                                setForm({ ...form, recurrence_frequency: e.target.value })
                              }
                            >
                              <MenuItem value="weekly">Weekly</MenuItem>
                              <MenuItem value="biweekly">Every 2 Weeks</MenuItem>
                              <MenuItem value="monthly">Monthly</MenuItem>
                            </Select>
                          </FormControl>
                          <TextField
                            label="Number of appointments"
                            type="number"
                            size="small"
                            value={form.recurrence_count}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                recurrence_count: parseInt(e.target.value) || 1,
                                recurrence_end_date: '',
                              })
                            }
                            inputProps={{ min: 1, max: 52 }}
                            fullWidth
                            disabled={!!form.recurrence_end_date}
                          />
                        </Stack>
                        <Typography variant="caption" color="text.secondary">
                          Or set an end date:
                        </Typography>
                        <DateField
                          label="End Date (optional)"
                          size="small"
                          value={form.recurrence_end_date}
                          onChange={(e) =>
                            setForm({ ...form, recurrence_end_date: e.target.value })
                          }
                          InputLabelProps={{ shrink: true }}
                          inputProps={{ min: form.appointment_date }}
                          fullWidth
                        />
                        {recurringDates.length > 0 && (
                          <Box>
                            <Typography
                              variant="caption"
                              color="text.secondary"
                              sx={{ mb: 1, display: 'block' }}
                            >
                              <RepeatIcon sx={{ fontSize: 14, verticalAlign: 'middle', mr: 0.5 }} />
                              {recurringDates.length} appointments will be created:
                            </Typography>
                            <Stack
                              direction="row"
                              spacing={0.5}
                              flexWrap="wrap"
                              useFlexGap
                              sx={{ maxHeight: 80, overflow: 'auto' }}
                            >
                              {recurringDates.slice(0, 8).map((date, index) => (
                                <Chip
                                  key={date}
                                  label={format(new Date(date + 'T00:00:00'), 'd MMM')}
                                  size="small"
                                  variant="outlined"
                                  sx={{
                                    fontSize: 11,
                                    height: 22,
                                    bgcolor: index === 0 ? '#ECFDF5' : 'transparent',
                                    borderColor: index === 0 ? '#059669' : undefined,
                                  }}
                                />
                              ))}
                              {recurringDates.length > 8 && (
                                <Chip
                                  label={`+${recurringDates.length - 8} more`}
                                  size="small"
                                  sx={{ fontSize: 11, height: 22, bgcolor: 'action.hover' }}
                                />
                              )}
                            </Stack>
                          </Box>
                        )}
                      </Stack>
                    </Collapse>
                  </Box>
                </Box>
              </>
            )}

            {/* ── Billing Section (when completing) ── */}
            <Collapse in={showBillingOption}>
              <Divider sx={{ mb: 3 }} />
              <Box sx={{ mb: 3 }}>
                <SectionHeader icon={ReceiptIcon} label="Billing" />
                <Box
                  sx={{
                    p: 2,
                    bgcolor: 'background.paper',
                    borderRadius: 2,
                    border: '1px solid',
                    borderColor: 'divider',
                  }}
                >
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={createBilling}
                        onChange={(e) => setCreateBilling(e.target.checked)}
                        size="small"
                      />
                    }
                    label={<Typography variant="body2">Add charge for this appointment</Typography>}
                  />
                  <Collapse in={createBilling}>
                    <TextField
                      label="Amount ($)"
                      type="number"
                      value={billingAmount}
                      onChange={(e) => setBillingAmount(e.target.value)}
                      size="small"
                      fullWidth
                      inputProps={{ min: 0, step: 0.01 }}
                      sx={{ mt: 1.5, bgcolor: 'background.paper' }}
                    />
                    {form.procedure_cost > 0 && (
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ mt: 0.5, display: 'block' }}
                      >
                        Suggested from the procedure price. Change it if the bill differs.
                      </Typography>
                    )}
                  </Collapse>
                </Box>
              </Box>
            </Collapse>
          </Stack>
        </DialogContent>

        <DialogActions
          sx={{
            px: 3,
            py: 2,
            justifyContent: isEditing ? 'space-between' : 'flex-end',
            bgcolor: 'background.default',
            borderTop: '1px solid',
            borderColor: 'divider',
          }}
        >
          {isEditing && (
            <Button
              color="error"
              startIcon={<DeleteIcon />}
              onClick={handleDeleteRequest}
              disabled={saving}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
            >
              Delete
            </Button>
          )}
          <Stack direction="row" spacing={1.5}>
            <Button
              onClick={handleClose}
              disabled={saving}
              sx={{
                borderRadius: 2,
                textTransform: 'none',
                fontWeight: 600,
                px: 3,
                color: 'text.secondary',
              }}
            >
              Cancel
            </Button>
            <Button
              variant="contained"
              onClick={handleSubmit}
              disabled={saving}
              sx={{
                borderRadius: 2,
                textTransform: 'none',
                fontWeight: 700,
                px: 3,
                background: '#4F46E5',
                boxShadow: '0 2px 8px rgba(124,58,237,0.3)',
                '&:hover': {
                  background: '#4338CA',
                  boxShadow: '0 4px 12px rgba(124,58,237,0.4)',
                },
              }}
            >
              {saving ? 'Saving...' : isEditing ? 'Update Appointment' : 'Schedule Appointment'}
            </Button>
          </Stack>
        </DialogActions>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={deleteConfirm}
        onClose={() => setDeleteConfirm(false)}
        PaperProps={{ sx: { borderRadius: 3 } }}
      >
        <Box
          sx={{
            p: 2.5,
            background: '#DC2626',
            color: 'white',
          }}
        >
          <Stack direction="row" spacing={1.5} alignItems="center">
            <DeleteIcon />
            <Typography variant="h6" fontWeight={700}>
              Delete Appointment
            </Typography>
          </Stack>
        </Box>
        <DialogContent sx={{ p: 3, pt: 2.5 }}>
          <Typography>
            Are you sure you want to delete this appointment? This action cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            onClick={() => setDeleteConfirm(false)}
            disabled={saving}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            color="error"
            onClick={handleDelete}
            disabled={saving}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
          >
            {saving ? 'Deleting...' : 'Delete'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Series Edit Scope Dialog */}
      <Dialog
        open={seriesEditDialog}
        onClose={() => setSeriesEditDialog(false)}
        PaperProps={{ sx: { borderRadius: 3 } }}
        maxWidth="xs"
        fullWidth
      >
        <Box
          sx={{
            p: 2.5,
            background: '#4F46E5',
            color: 'white',
          }}
        >
          <Stack direction="row" spacing={1.5} alignItems="center">
            <RepeatIcon />
            <Typography variant="h6" fontWeight={700}>
              Edit Recurring Appointment
            </Typography>
          </Stack>
        </Box>
        <DialogContent sx={{ p: 3, pt: 2.5 }}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            This appointment is part of a series. Which appointments do you want to update?
          </Typography>
          <RadioGroup value={seriesEditScope} onChange={(e) => setSeriesEditScope(e.target.value)}>
            <FormControlLabel
              value="one"
              control={<Radio size="small" />}
              label="Only this appointment"
            />
            <FormControlLabel
              value="following"
              control={<Radio size="small" />}
              label="This and all following appointments"
            />
            <FormControlLabel
              value="all"
              control={<Radio size="small" />}
              label="All appointments in this series"
            />
          </RadioGroup>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            onClick={() => setSeriesEditDialog(false)}
            disabled={saving}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleSubmit}
            disabled={saving}
            sx={{
              borderRadius: 2,
              textTransform: 'none',
              fontWeight: 600,
              background: '#4F46E5',
            }}
          >
            {saving ? 'Saving...' : 'Update'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Series Delete Scope Dialog */}
      <Dialog
        open={seriesDeleteDialog}
        onClose={() => setSeriesDeleteDialog(false)}
        PaperProps={{ sx: { borderRadius: 3 } }}
        maxWidth="xs"
        fullWidth
      >
        <Box
          sx={{
            p: 2.5,
            background: '#DC2626',
            color: 'white',
          }}
        >
          <Stack direction="row" spacing={1.5} alignItems="center">
            <DeleteIcon />
            <Typography variant="h6" fontWeight={700}>
              Delete Recurring Appointment
            </Typography>
          </Stack>
        </Box>
        <DialogContent sx={{ p: 3, pt: 2.5 }}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            This appointment is part of a series. Which appointments do you want to delete?
          </Typography>
          <RadioGroup
            value={seriesDeleteScope}
            onChange={(e) => setSeriesDeleteScope(e.target.value)}
          >
            <FormControlLabel
              value="one"
              control={<Radio size="small" />}
              label="Only this appointment"
            />
            <FormControlLabel
              value="following"
              control={<Radio size="small" />}
              label="This and all following appointments"
            />
            <FormControlLabel
              value="all"
              control={<Radio size="small" />}
              label="All appointments in this series"
            />
          </RadioGroup>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            onClick={() => setSeriesDeleteDialog(false)}
            disabled={saving}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            color="error"
            onClick={handleDelete}
            disabled={saving}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
          >
            {saving ? 'Deleting...' : 'Delete'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Overlapping bookings are ordinary — two chairs, a hygienist working
          alongside a dentist. The app used to refuse them outright. */}
      <Dialog open={overlapPrompt} onClose={() => setOverlapPrompt(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>Book at the same time?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            {conflictWarning ? (
              <>
                {conflictWarning.patient_name} already has an appointment at{' '}
                {getTimeLabel(conflictWarning.appointment_time)}
                {conflictWarning.provider_name ? ` with ${conflictWarning.provider_name}` : ''}.
              </>
            ) : (
              'Another appointment already occupies this time.'
            )}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
            Book this one anyway if the two are with different people, or in different chairs.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            onClick={() => setOverlapPrompt(false)}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
          >
            Pick another time
          </Button>
          <Button
            variant="contained"
            onClick={() => {
              setOverlapPrompt(false);
              handleSubmit({ allowOverlap: true });
            }}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
          >
            Book anyway
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

export default AppointmentEditor;
