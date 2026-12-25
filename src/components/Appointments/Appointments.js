import React, { useEffect, useState, useCallback } from 'react';
import { clickable } from '../../utils/clickable';
import { downloadCsv } from '../../utils/csv';
import { useStatusStyles } from '../../theme/statusTokens';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  FormControl,
  Grid,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EventIcon from '@mui/icons-material/Event';
import RepeatIcon from '@mui/icons-material/Repeat';
import HowToRegIcon from '@mui/icons-material/HowToReg';
import PlaylistAddIcon from '@mui/icons-material/PlaylistAdd';
import PendingActionsIcon from '@mui/icons-material/PendingActions';
import FileDownloadIcon from '@mui/icons-material/FileDownload';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import MedicalServicesIcon from '@mui/icons-material/MedicalServices';
import { format, parseISO, isToday, startOfWeek, addDays } from 'date-fns';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { animations } from '../../theme';
import {
  getAppointmentsAsync,
  getPatientsAsync,
  updateAppointmentAsync,
  toggleAppointmentConfirmedAsync,
  setAppointmentArrivalAsync,
  getProcedureTemplatesAsync,
  getProvidersAsync,
  getWaitlistAsync,
  getWaitlistCountAsync,
} from '../../services/database';
import { getColorByProcedureCode, registerProcedureColors } from '../../data/procedures';
import { useClinicInfoContext } from '../../contexts/ClinicInfoContext';
import AppointmentEditor from './AppointmentEditor';
import RemindDialog from './RemindDialog';
import AppointmentActions from './AppointmentActions';
import MedicalAlertChip from '../Common/MedicalAlertChip';
import ProviderChip from './ProviderChip';
import FinishVisitDialog from '../Common/FinishVisitDialog';
import WaitlistDialog from './WaitlistDialog';
import CalendarView from './CalendarView';
import WeekView from './WeekView';
import DayView from './DayView';
import DaySide from './DaySide';
import AppointmentPopover from './AppointmentPopover';
import ConfirmDialog from '../Common/ConfirmDialog';
import { useDataSync } from '../../hooks/useDataSync';
import { getClinicHours, isClosedOn, timeLabel } from '../../utils/clinicHours';
import DateField from '../Common/DateField';
import PatientAvatar from '../Common/PatientAvatar';
import PageBar from '../Layout/PageBar';

// Format 24-hour time (HH:MM) to 12-hour format with AM/PM
const formatTime = (time24) => {
  if (!time24 || typeof time24 !== 'string') return time24;

  // Already in 12-hour format
  if (time24.includes('AM') || time24.includes('PM')) return time24;

  const [hours, minutes] = time24.split(':').map(Number);
  if (isNaN(hours) || isNaN(minutes)) return time24;

  const period = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 || 12;
  return `${hour12}:${minutes.toString().padStart(2, '0')} ${period}`;
};

// Get hour and period separately for display
const getTimeParts = (time24) => {
  if (!time24 || typeof time24 !== 'string') return { hour: '--', minute: '00', period: '' };

  if (time24.includes('AM') || time24.includes('PM')) {
    const match = time24.match(/(\d+):(\d+)\s*(AM|PM)/i);
    if (match) {
      return { hour: match[1], minute: match[2], period: match[3].toUpperCase() };
    }
    return { hour: time24.split(':')[0], minute: time24.split(':')[1] || '00', period: '' };
  }

  const [hours, minutes] = time24.split(':').map(Number);
  if (isNaN(hours)) return { hour: '--', minute: '00', period: '' };

  const period = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 || 12;
  return { hour: hour12.toString(), minute: (minutes || 0).toString().padStart(2, '0'), period };
};

const VIEWS = [
  ['day', 'Day'],
  ['week', 'Week'],
  ['calendar', 'Month'],
  ['agenda', 'List'],
];

function Appointments() {
  // One shared definition — see src/theme/statusTokens.js.
  const getStatusColor = useStatusStyles().appointment;

  const navigate = useNavigate();
  const location = useLocation();
  const [appointments, setAppointments] = useState([]);
  const [allAppointments, setAllAppointments] = useState([]);
  const [selectedDate, setSelectedDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [open, setOpen] = useState(false);
  const [editingAppointment, setEditingAppointment] = useState(null);
  // The day, with a column per dentist: who is where, and what is free. A phone
  // is too narrow for columns, so it opens on the list instead.
  const [view, setView] = useState(() => (window.innerWidth < 600 ? 'agenda' : 'day'));
  const [popover, setPopover] = useState(null);
  const [moved, setMoved] = useState(null);
  const [clash, setClash] = useState(null);
  const [agendaFilter, setAgendaFilter] = useState('today');

  // Get clinic info from context
  const { clinicInfo } = useClinicInfoContext();
  const hours = getClinicHours(clinicInfo);

  const [patients, setPatients] = useState([]);
  const [patientsMap, setPatientsMap] = useState({});
  const [remindTarget, setRemindTarget] = useState(null);
  const [providers, setProviders] = useState([]);
  // 'all', or a provider id. Kept out of loadData's dependencies: filtering a
  // list already in memory should not re-query the database.
  const [providerFilter, setProviderFilter] = useState('all');
  const [waiting, setWaiting] = useState([]);
  const [completeTarget, setCompleteTarget] = useState(null);
  // null = closed. { offeredSlot } when a cancellation just freed time.
  const [waitlistView, setWaitlistView] = useState(null);

  const loadData = useCallback(async () => {
    try {
      // Load patients and procedure templates
      const [patientsData, procTemplates, providerList] = await Promise.all([
        getPatientsAsync(),
        getProcedureTemplatesAsync(),
        getProvidersAsync(),
      ]);
      setWaiting(await getWaitlistAsync('waiting'));
      setPatients(patientsData);
      setProviders((providerList || []).filter((p) => p.is_active !== 0));
      registerProcedureColors(procTemplates);
      const map = {};
      patientsData.forEach((p) => {
        map[p.id] = p;
      });
      setPatientsMap(map);

      // Load appointments
      const all = await getAppointmentsAsync();
      setAllAppointments(all);

      if (view === 'calendar' || view === 'day') {
        const dayAppointments = await getAppointmentsAsync(selectedDate);
        setAppointments(dayAppointments);
      } else if (view === 'week') {
        // Week view uses allAppointments filtered by the component
        setAppointments(all);
      } else if (view === 'agenda') {
        if (agendaFilter === 'today') {
          const todayStr = format(new Date(), 'yyyy-MM-dd');
          const todayApts = await getAppointmentsAsync(todayStr);
          setAppointments(todayApts);
        } else if (agendaFilter === 'date') {
          const dateApts = await getAppointmentsAsync(selectedDate);
          setAppointments(dateApts);
        } else {
          // 'upcoming' — show all
          setAppointments(all);
        }
      }
    } catch (e) {
      console.error('Failed to load appointments data:', e);
    }
  }, [selectedDate, view, agendaFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);
  useDataSync(loadData);

  // The dashboard has no appointment editor of its own, so its Edit and Book
  // Follow-Up send the appointment here instead. Cleared straight away, or the
  // editor would reopen on every back-navigation to this page.
  useEffect(() => {
    const handoff = location.state;
    if (!handoff?.editAppointment && !handoff?.bookFollowUpFor && !handoff?.newAppointment) return;
    setEditingAppointment(
      handoff.editAppointment ||
        (handoff.bookFollowUpFor ? { patient_id: handoff.bookFollowUpFor } : null)
    );
    setOpen(true);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);

  // Listen for keyboard shortcut to open new appointment dialog
  useEffect(() => {
    const handleOpenNewAppointment = () => {
      setEditingAppointment(null);
      setOpen(true);
    };

    window.addEventListener('openNewAppointment', handleOpenNewAppointment);
    return () => {
      window.removeEventListener('openNewAppointment', handleOpenNewAppointment);
    };
  }, []);

  const handleSave = () => {
    loadData();
    setOpen(false);
    setEditingAppointment(null);
  };

  // Quick status change handler
  const handleQuickStatusChange = async (apt, newStatus, event) => {
    if (event) event.stopPropagation();
    // Completing goes through the shared dialog so it offers a charge here
    // exactly as it does in the editor.
    if (newStatus === 'completed') {
      setCompleteTarget(apt);
      return;
    }
    try {
      await updateAppointmentAsync(apt.id, { ...apt, status: newStatus });
      loadData();

      // A cancellation frees real time. Offer it to whoever is waiting rather
      // than letting the slot quietly disappear, which is what used to happen.
      if (newStatus === 'cancelled' && (await getWaitlistCountAsync()) > 0) {
        setWaitlistView({
          offeredSlot: {
            appointment_date: apt.appointment_date,
            appointment_time: apt.appointment_time,
            duration: apt.duration,
            provider_id: apt.provider_id,
          },
        });
      }
    } catch (e) {
      console.error('Failed to update status:', e);
    }
  };

  const handleEdit = (apt) => {
    setEditingAppointment(apt);
    setOpen(true);
  };

  const handleBookFollowUp = (apt, e) => {
    if (e) e.stopPropagation();
    // Open the editor as a new appointment pre-filled with the same patient
    setEditingAppointment({ patient_id: apt.patient_id });
    setOpen(true);
  };

  // Booking someone off the waitlist opens the editor already carrying the
  // freed slot, so the person on the phone is not retyping a date they can see.
  const handleBookFromWaitlist = (entry, offeredSlot) => {
    setEditingAppointment({
      patient_id: entry.patient_id,
      duration: entry.duration || offeredSlot?.duration || 30,
      notes: entry.reason ? `From waitlist: ${entry.reason}` : '',
      ...(offeredSlot?.appointment_date
        ? {
            appointment_date: offeredSlot.appointment_date,
            appointment_time: offeredSlot.appointment_time,
            provider_id: offeredSlot.provider_id,
          }
        : {}),
    });
    setOpen(true);
  };

  // Walking in is recorded on the schedule as well as in the Waiting Room, so
  // the front desk does not have to change screens to say someone has arrived.
  const handleCheckIn = async (apt, stage, e) => {
    if (e) e.stopPropagation();
    try {
      await setAppointmentArrivalAsync(apt.id, stage);
      loadData();
    } catch (err) {
      console.error('Failed to check in:', err);
    }
  };

  const handleToggleConfirmed = async (apt, e) => {
    if (e) e.stopPropagation();
    const newConfirmed = apt.confirmed ? 0 : 1;
    try {
      await toggleAppointmentConfirmedAsync(apt.id, newConfirmed);
      loadData();
    } catch (err) {
      console.error('Failed to toggle confirmation:', err);
    }
  };

  const handleClose = () => {
    setOpen(false);
    setEditingAppointment(null);
  };

  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const currentWeekStart = startOfWeek(parseISO(selectedDate), { weekStartsOn: 0 });

  // Unassigned bookings stay visible under 'All', but belong to no one
  // specific, so picking a provider hides them.
  const matchesProvider = React.useCallback(
    (apt) => providerFilter === 'all' || String(apt.provider_id ?? '') === String(providerFilter),
    [providerFilter]
  );

  const filteredAppointments = (
    view === 'agenda' && agendaFilter === 'upcoming'
      ? appointments.filter((apt) => apt.appointment_date >= todayStr)
      : appointments
  ).filter(matchesProvider);

  const bookedCount = filteredAppointments.filter(
    (a) =>
      a.status !== 'cancelled' &&
      (view !== 'week' ||
        (a.appointment_date >= format(currentWeekStart, 'yyyy-MM-dd') &&
          a.appointment_date <= format(addDays(currentWeekStart, 6), 'yyyy-MM-dd')))
  ).length;

  const handleExportCSV = () => {
    const headers = [
      'Date',
      'Time',
      'Patient Name',
      'Patient Code',
      'Phone',
      'Procedure',
      'Status',
      'Notes',
    ];
    const rows = filteredAppointments.map((apt) => {
      const patient = patientsMap[apt.patient_id] || {};
      return [
        apt.appointment_date || '',
        apt.appointment_time || '',
        ((patient.first_name || '') + ' ' + (patient.last_name || '')).trim(),
        patient.patient_code || '',
        patient.phone || '',
        apt.procedure_name || apt.notes || '',
        apt.status || '',
        apt.notes || '',
      ];
    });
    downloadCsv(`appointments_${format(new Date(), 'yyyy-MM-dd')}.csv`, headers, rows);
  };

  const weekAppointments = React.useMemo(() => {
    if (view !== 'week') return [];
    const weekEnd = addDays(currentWeekStart, 6);
    const startStr = format(currentWeekStart, 'yyyy-MM-dd');
    const endStr = format(weekEnd, 'yyyy-MM-dd');
    return allAppointments.filter(
      (apt) =>
        apt.appointment_date >= startStr && apt.appointment_date <= endStr && matchesProvider(apt)
    );
    // Use selectedDate string (not the derived Date object) so the memo actually caches
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, allAppointments, selectedDate, matchesProvider]);

  const step = (by) =>
    setSelectedDate(
      format(addDays(parseISO(selectedDate), by * (view === 'week' ? 7 : 1)), 'yyyy-MM-dd')
    );

  const shownProviders =
    providerFilter === 'all'
      ? providers
      : providers.filter((p) => String(p.id) === String(providerFilter));

  // Pressing an empty time opens the form already carrying it.
  const bookAt = (slot) => {
    setEditingAppointment({ appointment_date: selectedDate, ...slot });
    setOpen(true);
  };

  const describeMove = (change) =>
    `${timeLabel(change.appointment_time)}${change.provider_name ? ` with ${change.provider_name}` : ''}`;

  const saveMove = async (apt, change, { allowOverlap = false, undo = false } = {}) => {
    // Shown where it was dropped straight away, and put back if it is refused.
    setAppointments((prev) => prev.map((a) => (a.id === apt.id ? { ...a, ...change } : a)));
    try {
      await updateAppointmentAsync(apt.id, {
        appointment_time: change.appointment_time,
        provider_id: change.provider_id ?? null,
        allow_overlap: allowOverlap || undefined,
      });
      setMoved(
        undo
          ? null
          : {
              text: `${apt.patient_name} moved to ${describeMove(change)}`,
              apt: { ...apt, ...change },
              back: {
                appointment_time: apt.appointment_time,
                provider_id: apt.provider_id,
                provider_name: apt.provider_name,
              },
            }
      );
    } catch (e) {
      if (/conflict/i.test(e?.message || '') && !allowOverlap) setClash({ apt, change });
      else setMoved({ text: 'Could not move the booking. It is where it was.', failed: true });
    }
    loadData();
  };
  const moveAppointment = (apt, change) => saveMove(apt, change);

  // One definition of the appointment actions, shared with the day list and the
  // dashboard — see AppointmentActions for why. The dense variant drops the
  // Patient button: that card is itself a link to the patient, so the button
  // would only repeat it in the narrowest column.
  const openPatient = (a) => navigate(`/patients/${a.patient_id}`);

  const renderQuickActions = (apt, patient, dense = false) => (
    <AppointmentActions
      appointment={apt}
      patient={patient}
      dense={dense}
      onRemind={(a, p) => setRemindTarget({ appointment: a, patient: p })}
      onStatusChange={handleQuickStatusChange}
      onBookFollowUp={handleBookFollowUp}
      onCheckIn={handleCheckIn}
      onEdit={handleEdit}
      onOpenPatient={dense ? undefined : openPatient}
    />
  );

  return (
    <motion.div initial="hidden" animate="visible" variants={animations.container}>
      {/* Enhanced Header */}
      <PageBar
        title={
          view === 'day'
            ? format(parseISO(selectedDate), 'EEEE d MMMM')
            : view === 'week'
              ? `${format(currentWeekStart, 'd MMM')} to ${format(addDays(currentWeekStart, 6), 'd MMM yyyy')}`
              : 'Appointments'
        }
        subtitle={`${bookedCount} booked`}
      >
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setOpen(true)}>
          New appointment
        </Button>
      </PageBar>

      <Stack
        direction="row"
        sx={{ mb: 2.5, gap: 1.5 }}
        flexWrap="wrap"
        useFlexGap
        alignItems="center"
      >
        {(view === 'day' || view === 'week') && (
          <>
            <Stack direction="row" spacing={0.5}>
              <IconButton
                aria-label={view === 'day' ? 'Previous day' : 'Previous week'}
                onClick={() => step(-1)}
              >
                <ChevronLeftIcon />
              </IconButton>
              <IconButton
                aria-label={view === 'day' ? 'Next day' : 'Next week'}
                onClick={() => step(1)}
              >
                <ChevronRightIcon />
              </IconButton>
            </Stack>
            <Button
              variant="outlined"
              onClick={() => setSelectedDate(todayStr)}
              disabled={selectedDate === todayStr}
            >
              Today
            </Button>
            <DateField
              label="Go to"
              value={selectedDate}
              onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
              size="small"
              fullWidth={false}
              sx={{ width: 165 }}
            />
          </>
        )}
        <ToggleButtonGroup
          exclusive
          size="small"
          value={view}
          onChange={(_, next) => next && setView(next)}
          aria-label="View"
          sx={{ bgcolor: 'background.paper' }}
        >
          {VIEWS.map(([key, label]) => (
            <ToggleButton key={key} value={key} sx={{ px: 2 }}>
              {label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>

        {providers.length > 1 && (
          <FormControl size="small" sx={{ minWidth: 160 }}>
            <InputLabel>Dentist</InputLabel>
            <Select
              value={providerFilter}
              label="Dentist"
              onChange={(e) => setProviderFilter(e.target.value)}
            >
              <MenuItem value="all">All dentists</MenuItem>
              {/* The way to find bookings nobody is down for, which is how a
                  clinic tidies up the ones made before providers existed. */}
              <MenuItem value="">
                <em>Not assigned</em>
              </MenuItem>
              {providers.map((provider) => (
                <MenuItem key={provider.id} value={provider.id}>
                  {provider.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        )}

        <Box sx={{ flex: 1 }} />
        {view !== 'day' && (
          <Button
            variant="outlined"
            startIcon={<PlaylistAddIcon />}
            onClick={() => setWaitlistView({ offeredSlot: null })}
          >
            Waiting list{waiting.length > 0 ? ` (${waiting.length})` : ''}
          </Button>
        )}
        <Tooltip title="Save this list as a spreadsheet">
          <IconButton aria-label="Export CSV" onClick={handleExportCSV}>
            <FileDownloadIcon />
          </IconButton>
        </Tooltip>
      </Stack>

      {view === 'day' && isClosedOn(hours, selectedDate) && (
        <Alert severity="info" sx={{ mb: 2 }}>
          The clinic is closed on {format(parseISO(selectedDate), 'EEEE')}s. You can still book if
          you need to.
        </Alert>
      )}

      {view === 'day' && (
        <Stack direction={{ xs: 'column', lg: 'row' }} spacing={3} alignItems="flex-start">
          <Box sx={{ flex: 1, minWidth: 0, width: '100%' }}>
            <DayView
              date={selectedDate}
              appointments={filteredAppointments}
              providers={shownProviders}
              hours={hours}
              onBook={bookAt}
              onSelect={(apt, anchor) => setPopover({ apt, anchor })}
              onMove={moveAppointment}
            />
          </Box>
          <DaySide
            waiting={waiting}
            providers={shownProviders}
            appointments={filteredAppointments}
            hours={hours}
            closed={isClosedOn(hours, selectedDate) || selectedDate < todayStr}
            from={
              selectedDate === todayStr ? new Date().getHours() * 60 + new Date().getMinutes() : 0
            }
            onOpenWaitlist={() => setWaitlistView({ offeredSlot: null })}
            onBook={bookAt}
          />
        </Stack>
      )}

      {/* Calendar View */}
      {view === 'calendar' && (
        <Grid container spacing={3}>
          <Grid size={{ xs: 12, md: 7 }}>
            <Card sx={{ borderRadius: 3 }}>
              <CardContent sx={{ p: 2 }}>
                <CalendarView
                  currentMonth={currentMonth}
                  appointments={allAppointments.filter(matchesProvider)}
                  selectedDate={selectedDate}
                  onDateSelect={(date) => setSelectedDate(date)}
                  onMonthChange={(month) => setCurrentMonth(month)}
                />
              </CardContent>
            </Card>
          </Grid>
          <Grid size={{ xs: 12, md: 5 }}>
            <Card sx={{ borderRadius: 3, height: '100%' }}>
              <CardContent sx={{ p: 0 }}>
                <Box sx={{ p: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
                  <Typography variant="subtitle1" fontWeight={700}>
                    {format(parseISO(selectedDate), 'EEEE, MMMM d')}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {appointments.length} appointment{appointments.length !== 1 ? 's' : ''}
                  </Typography>
                </Box>

                {appointments.length === 0 ? (
                  <Box sx={{ p: 4, textAlign: 'center' }}>
                    <Box
                      sx={{
                        width: 64,
                        height: 64,
                        borderRadius: '50%',
                        bgcolor: 'background.default',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        mx: 'auto',
                        mb: 1.5,
                      }}
                    >
                      <EventIcon sx={{ fontSize: 32, color: 'text.disabled' }} />
                    </Box>
                    <Typography color="text.secondary" sx={{ fontSize: 14, fontWeight: 500 }}>
                      No appointments for this date
                    </Typography>
                  </Box>
                ) : (
                  <Stack sx={{ p: 1.5 }} spacing={1}>
                    {appointments.map((apt, index) => {
                      const patient = patientsMap[apt.patient_id];
                      const statusColors = getStatusColor(apt.status);
                      const procColor = apt.procedure_code
                        ? getColorByProcedureCode(apt.procedure_code)
                        : '#4338CA';

                      return (
                        <motion.div
                          key={apt.id}
                          initial={{ opacity: 0, x: 20 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: index * 0.02 }}
                        >
                          <Box
                            sx={{
                              p: 1.75,
                              borderRadius: 2.5,
                              border: '1px solid',
                              borderColor: 'divider',
                              borderLeft: `3px solid ${procColor}`,
                              cursor: 'pointer',
                              transition: 'all 0.2s ease',
                              bgcolor: 'background.paper',
                              '&:hover': {
                                borderColor: 'divider',
                                bgcolor: 'background.default',
                                boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
                                transform: 'translateX(2px)',
                              },
                            }}
                            {...clickable(() => patient && navigate(`/patients/${apt.patient_id}`))}
                          >
                            <Stack
                              direction="row"
                              justifyContent="space-between"
                              alignItems="flex-start"
                            >
                              <Stack
                                direction="row"
                                spacing={1.5}
                                alignItems="center"
                                sx={{ minWidth: 0, flex: 1 }}
                              >
                                {/* The procedure colour still reads on this
                                    card: it runs down the left edge and tints
                                    the procedure chip. It does not need to be
                                    on the person as well. */}
                                <PatientAvatar size={38} iconSize={20} />
                                <Box sx={{ minWidth: 0 }}>
                                  <Typography
                                    variant="subtitle2"
                                    fontWeight={700}
                                    sx={{ fontSize: 13, lineHeight: 1.3 }}
                                    noWrap
                                  >
                                    {patient
                                      ? `${patient.first_name} ${patient.last_name}`
                                      : `Patient #${apt.patient_id}`}
                                  </Typography>
                                  <Stack
                                    direction="row"
                                    spacing={0.5}
                                    alignItems="center"
                                    sx={{ mt: 0.25 }}
                                  >
                                    <AccessTimeIcon sx={{ fontSize: 12, color: 'text.disabled' }} />
                                    <Typography
                                      variant="caption"
                                      color="text.secondary"
                                      fontWeight={500}
                                      sx={{ fontSize: 11 }}
                                    >
                                      {formatTime(apt.appointment_time)}
                                    </Typography>
                                    {apt.duration && (
                                      <Typography
                                        variant="caption"
                                        sx={{ fontSize: 10, color: 'text.disabled' }}
                                      >
                                        • {apt.duration}min
                                      </Typography>
                                    )}
                                    <MedicalAlertChip patient={patient} dense />
                                    <ProviderChip appointment={apt} dense />
                                  </Stack>
                                </Box>
                              </Stack>
                              <Stack
                                direction="row"
                                spacing={0.5}
                                alignItems="center"
                                sx={{ flexShrink: 0 }}
                              >
                                {/* Confirmation is the thing reception chases on
                                    the phone, so it is a one-click chip rather
                                    than something buried in the editor. */}
                                {(apt.status === 'scheduled' || apt.status === 'in-progress') && (
                                  <Tooltip
                                    title={
                                      apt.confirmed
                                        ? 'Patient confirmed — click to undo'
                                        : 'Click when the patient confirms'
                                    }
                                  >
                                    <Chip
                                      icon={
                                        apt.confirmed ? (
                                          <HowToRegIcon sx={{ fontSize: '13px !important' }} />
                                        ) : (
                                          <PendingActionsIcon
                                            sx={{ fontSize: '13px !important' }}
                                          />
                                        )
                                      }
                                      label={apt.confirmed ? 'Confirmed' : 'Pending'}
                                      size="small"
                                      onClick={(e) => handleToggleConfirmed(apt, e)}
                                      sx={{
                                        height: 20,
                                        fontSize: 10,
                                        fontWeight: 700,
                                        cursor: 'pointer',
                                        bgcolor: apt.confirmed ? 'info.soft' : 'action.hover',
                                        color: apt.confirmed ? 'info.main' : 'text.disabled',
                                        '& .MuiChip-icon': { color: 'inherit', ml: 0.5 },
                                        '&:hover': {
                                          bgcolor: apt.confirmed
                                            ? 'info.softBorder'
                                            : 'action.selected',
                                        },
                                      }}
                                    />
                                  </Tooltip>
                                )}
                                <Chip
                                  label={apt.status}
                                  size="small"
                                  sx={{
                                    height: 20,
                                    fontSize: 10,
                                    fontWeight: 700,
                                    bgcolor: statusColors.bg,
                                    color: statusColors.color,
                                    textTransform: 'capitalize',
                                    flexShrink: 0,
                                  }}
                                />
                              </Stack>
                            </Stack>

                            {/* Procedure Info */}
                            {apt.procedure_name && (
                              <Box sx={{ mt: 1, pl: 6.5 }}>
                                <Box
                                  sx={{
                                    p: 1,
                                    borderRadius: 1.5,
                                    bgcolor: `${procColor}10`,
                                    border: `1px solid ${procColor}25`,
                                  }}
                                >
                                  <Stack direction="row" spacing={0.75} alignItems="center">
                                    <MedicalServicesIcon sx={{ fontSize: 13, color: procColor }} />
                                    <Typography
                                      variant="caption"
                                      fontWeight={600}
                                      sx={{ fontSize: 11, color: procColor, flex: 1 }}
                                      noWrap
                                    >
                                      {apt.procedure_code && (
                                        <Box
                                          component="span"
                                          sx={{ opacity: 0.7, fontWeight: 500, mr: 0.5 }}
                                        >
                                          {apt.procedure_code}
                                        </Box>
                                      )}
                                      {apt.procedure_name}
                                    </Typography>
                                  </Stack>
                                </Box>
                              </Box>
                            )}

                            {/* Same actions as the agenda list — see
                                AppointmentActions. */}
                            <Box sx={{ mt: 1, pl: 6.5 }}>
                              {renderQuickActions(apt, patient, true)}
                            </Box>
                          </Box>
                        </motion.div>
                      );
                    })}
                  </Stack>
                )}
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      )}

      {view === 'week' && (
        <WeekView
          currentWeekStart={currentWeekStart}
          appointments={weekAppointments}
          hours={hours}
          onDateSelect={(date) => {
            setSelectedDate(date);
            setView('day');
          }}
          onBook={bookAt}
          onSelect={(apt, anchor) => setPopover({ apt, anchor })}
        />
      )}

      {/* Agenda View */}
      {view === 'agenda' && (
        <Box>
          {/* Date Filter Pills */}
          <Stack direction="row" spacing={1} sx={{ mb: 2.5 }} alignItems="center">
            {[
              { key: 'today', label: 'Today' },
              { key: 'date', label: 'Pick Date' },
              { key: 'upcoming', label: 'All Upcoming' },
            ].map((f) => (
              <Button
                key={f.key}
                size="small"
                onClick={() => {
                  setAgendaFilter(f.key);
                  if (f.key === 'today') setSelectedDate(format(new Date(), 'yyyy-MM-dd'));
                }}
                sx={{
                  borderRadius: 5,
                  px: 2,
                  py: 0.75,
                  fontWeight: 600,
                  fontSize: 13,
                  bgcolor: agendaFilter === f.key ? '#4338CA' : 'action.hover',
                  color: agendaFilter === f.key ? 'white' : 'text.secondary',
                  textTransform: 'none',
                  '&:hover': { bgcolor: agendaFilter === f.key ? '#4338CA' : 'divider' },
                }}
              >
                {f.label}
              </Button>
            ))}
            {agendaFilter === 'date' && (
              <DateField
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                size="small"
                sx={{ width: 170, '& .MuiOutlinedInput-root': { bgcolor: 'background.paper' } }}
              />
            )}
          </Stack>

          {/* Date Header (for today/date modes) */}
          {agendaFilter !== 'upcoming' && (
            <Paper
              elevation={0}
              sx={{
                p: 2,
                mb: 2,
                borderRadius: 3,
                bgcolor: agendaFilter === 'today' ? 'primary.soft' : 'action.hover',
                border: '1px solid',
                borderColor: agendaFilter === 'today' ? 'primary.softBorder' : 'divider',
              }}
            >
              <Typography variant="h6" fontWeight={700}>
                {format(parseISO(selectedDate), 'EEEE, MMMM d, yyyy')}
                {agendaFilter === 'today' && (
                  <Chip
                    label="Today"
                    size="small"
                    color="primary"
                    sx={{ ml: 1.5, height: 22, fontSize: 11 }}
                  />
                )}
              </Typography>
            </Paper>
          )}

          {/* Appointment Cards */}
          {filteredAppointments.length === 0 ? (
            <Paper
              elevation={0}
              sx={{
                p: 6,
                textAlign: 'center',
                borderRadius: 3,
                border: '1px solid',
                borderColor: 'divider',
              }}
            >
              <EventIcon sx={{ fontSize: 56, color: 'divider', mb: 2 }} />
              <Typography color="text.secondary">No appointments found</Typography>
              <Button
                variant="contained"
                startIcon={<AddIcon />}
                onClick={() => setOpen(true)}
                sx={{ mt: 2 }}
              >
                Schedule Appointment
              </Button>
            </Paper>
          ) : (
            <Stack spacing={2}>
              {filteredAppointments.map((apt, index) => {
                const patient = patientsMap[apt.patient_id];
                const statusColors = getStatusColor(apt.status);
                const procColor = apt.procedure_code
                  ? getColorByProcedureCode(apt.procedure_code)
                  : '#4338CA';

                return (
                  <motion.div
                    key={apt.id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.02 }}
                  >
                    <Card
                      sx={{
                        borderRadius: 3,
                        transition: 'all 0.2s',
                        borderLeft: `4px solid ${procColor}`,
                        '&:hover': { boxShadow: 3 },
                      }}
                    >
                      <CardContent sx={{ p: 2.5 }}>
                        <Stack
                          direction={{ xs: 'column', md: 'row' }}
                          justifyContent="space-between"
                          spacing={2}
                        >
                          {/* Left: Info */}
                          <Stack
                            direction="row"
                            spacing={2}
                            alignItems="center"
                            sx={{ flex: 1, minWidth: 0 }}
                          >
                            {/* Time Box */}
                            <Box
                              sx={{
                                width: 56,
                                height: 56,
                                borderRadius: 2,
                                bgcolor: `${procColor}10`,
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                            >
                              <Typography
                                variant="caption"
                                sx={{ lineHeight: 1, color: procColor, fontWeight: 700 }}
                              >
                                {getTimeParts(apt.appointment_time).hour}:
                                {getTimeParts(apt.appointment_time).minute}
                              </Typography>
                              <Typography
                                variant="caption"
                                color="text.secondary"
                                sx={{ fontSize: 10 }}
                              >
                                {getTimeParts(apt.appointment_time).period}
                              </Typography>
                            </Box>
                            <Box sx={{ minWidth: 0 }}>
                              {/* Show date when in 'upcoming' filter */}
                              {agendaFilter === 'upcoming' && (
                                <Typography
                                  variant="caption"
                                  color="text.secondary"
                                  fontWeight={500}
                                  sx={{ fontSize: 11 }}
                                >
                                  {isToday(parseISO(apt.appointment_date))
                                    ? 'Today'
                                    : format(parseISO(apt.appointment_date), 'dd/MM/yyyy')}
                                </Typography>
                              )}
                              <Stack direction="row" spacing={1} alignItems="center">
                                <Typography variant="subtitle1" fontWeight={600}>
                                  {patient
                                    ? `${patient.first_name} ${patient.last_name}`
                                    : `Patient ID: ${apt.patient_id}`}
                                </Typography>
                                <MedicalAlertChip patient={patient} />
                              </Stack>
                              {apt.procedure_name && (
                                <Stack direction="row" spacing={1} alignItems="center">
                                  <MedicalServicesIcon sx={{ fontSize: 14, color: procColor }} />
                                  <Typography variant="body2" color="text.secondary">
                                    {apt.procedure_code} — {apt.procedure_name}
                                  </Typography>
                                </Stack>
                              )}
                              {apt.duration && (
                                <Typography variant="caption" color="text.secondary">
                                  {apt.duration} minutes{' '}
                                </Typography>
                              )}
                              <ProviderChip appointment={apt} />
                            </Box>
                          </Stack>
                          {/* Right: Status + Quick Actions */}
                          <Stack
                            spacing={1}
                            alignItems={{ xs: 'flex-start', md: 'flex-end' }}
                            sx={{ flexShrink: 0 }}
                          >
                            <Stack direction="row" spacing={0.75} alignItems="center">
                              <Chip
                                label={apt.status}
                                size="small"
                                sx={{
                                  fontWeight: 600,
                                  bgcolor: statusColors.bg,
                                  color: statusColors.color,
                                  textTransform: 'capitalize',
                                }}
                              />
                              {(apt.status === 'scheduled' || apt.status === 'in-progress') && (
                                <Tooltip
                                  title={
                                    apt.confirmed
                                      ? 'Patient confirmed — click to undo'
                                      : 'Click when the patient confirms'
                                  }
                                >
                                  <Chip
                                    icon={
                                      apt.confirmed ? (
                                        <HowToRegIcon sx={{ fontSize: '14px !important' }} />
                                      ) : (
                                        <PendingActionsIcon sx={{ fontSize: '14px !important' }} />
                                      )
                                    }
                                    label={apt.confirmed ? 'Confirmed' : 'Pending'}
                                    size="small"
                                    onClick={(e) => handleToggleConfirmed(apt, e)}
                                    sx={{
                                      fontWeight: 600,
                                      height: 22,
                                      fontSize: 11,
                                      cursor: 'pointer',
                                      bgcolor: apt.confirmed ? 'info.soft' : 'action.hover',
                                      color: apt.confirmed ? 'info.main' : 'text.disabled',
                                      '& .MuiChip-icon': { color: 'inherit' },
                                      '&:hover': {
                                        bgcolor: apt.confirmed
                                          ? 'info.softBorder'
                                          : 'action.selected',
                                      },
                                    }}
                                  />
                                </Tooltip>
                              )}
                              {apt.series_id && (
                                <Tooltip title="Recurring appointment">
                                  <Chip
                                    icon={<RepeatIcon sx={{ fontSize: '14px !important' }} />}
                                    label="Series"
                                    size="small"
                                    sx={{
                                      fontWeight: 600,
                                      height: 22,
                                      fontSize: 11,
                                      bgcolor: 'primary.soft',
                                      color: 'primary.dark',
                                      '& .MuiChip-icon': { color: 'primary.dark' },
                                    }}
                                  />
                                </Tooltip>
                              )}
                            </Stack>
                            {renderQuickActions(apt, patient)}
                          </Stack>
                        </Stack>
                        {apt.notes && (
                          <Typography
                            variant="body2"
                            sx={{ mt: 1.5, pl: 9, color: 'text.secondary', fontStyle: 'italic' }}
                          >
                            {apt.notes}
                          </Typography>
                        )}
                      </CardContent>
                    </Card>
                  </motion.div>
                );
              })}
            </Stack>
          )}
        </Box>
      )}

      <AppointmentEditor
        open={open}
        onClose={handleClose}
        onSave={handleSave}
        appointment={editingAppointment}
        initialDate={selectedDate}
      />

      <WaitlistDialog
        open={Boolean(waitlistView)}
        onClose={() => {
          setWaitlistView(null);
          getWaitlistAsync('waiting').then(setWaiting);
        }}
        patients={patients}
        offeredSlot={waitlistView?.offeredSlot}
        onBook={handleBookFromWaitlist}
      />

      <FinishVisitDialog
        open={Boolean(completeTarget)}
        appointment={completeTarget}
        patientName={
          completeTarget
            ? `${patientsMap[completeTarget.patient_id]?.first_name || ''} ${
                patientsMap[completeTarget.patient_id]?.last_name || ''
              }`.trim()
            : ''
        }
        onClose={() => setCompleteTarget(null)}
        onCompleted={loadData}
      />

      <AppointmentPopover
        target={popover}
        patient={popover ? patientsMap[popover.apt.patient_id] : null}
        onClose={() => setPopover(null)}
        onCheckIn={handleCheckIn}
        onStatusChange={handleQuickStatusChange}
        onEdit={handleEdit}
        onBookFollowUp={handleBookFollowUp}
        onRemind={(a, p) => setRemindTarget({ appointment: a, patient: p })}
        onToggleConfirmed={handleToggleConfirmed}
      />

      <ConfirmDialog
        open={Boolean(clash)}
        title="That time is taken"
        message={
          clash
            ? `Someone is already booked at ${describeMove(clash.change)}. Put ${clash.apt.patient_name} there as well?`
            : ''
        }
        cancelText="Leave it"
        confirmText="Book both"
        onClose={() => setClash(null)}
        onConfirm={() => {
          saveMove(clash.apt, clash.change, { allowOverlap: true });
          setClash(null);
        }}
      />

      <Snackbar
        open={Boolean(moved)}
        autoHideDuration={8000}
        onClose={(_, reason) => reason !== 'clickaway' && setMoved(null)}
      >
        <Alert
          severity={moved?.failed ? 'error' : 'success'}
          action={
            moved?.back && (
              <Button
                color="inherit"
                size="small"
                onClick={() => saveMove(moved.apt, moved.back, { allowOverlap: true, undo: true })}
              >
                Undo
              </Button>
            )
          }
        >
          {moved?.text}
        </Alert>
      </Snackbar>

      <RemindDialog
        open={Boolean(remindTarget)}
        onClose={() => setRemindTarget(null)}
        appointment={remindTarget?.appointment}
        patient={remindTarget?.patient}
      />
    </motion.div>
  );
}

export default Appointments;
