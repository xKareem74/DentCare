import React, { useEffect, useState, useCallback } from 'react';
import { clickable } from '../../utils/clickable';
import { currencySymbol } from '../../utils/currency';
import { downloadCsv } from '../../utils/csv';
import { useStatusStyles } from '../../theme/statusTokens';
import {
  Avatar,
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
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import AddIcon from '@mui/icons-material/Add';
import EventIcon from '@mui/icons-material/Event';
import EventRepeatIcon from '@mui/icons-material/EventRepeat';
import RepeatIcon from '@mui/icons-material/Repeat';
import HowToRegIcon from '@mui/icons-material/HowToReg';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import PlaylistAddIcon from '@mui/icons-material/PlaylistAdd';
import PendingActionsIcon from '@mui/icons-material/PendingActions';
import FileDownloadIcon from '@mui/icons-material/FileDownload';
import EditIcon from '@mui/icons-material/Edit';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CancelIcon from '@mui/icons-material/Cancel';
import PersonOffIcon from '@mui/icons-material/PersonOff';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import ViewAgendaIcon from '@mui/icons-material/ViewAgenda';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import MedicalServicesIcon from '@mui/icons-material/MedicalServices';
import { format, parseISO, isToday, startOfWeek, addDays } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { animations } from '../../theme';
import {
  getAppointmentsAsync,
  getPatientsAsync,
  updateAppointmentAsync,
  toggleAppointmentConfirmedAsync,
  getProcedureTemplatesAsync,
  getProvidersAsync,
  getWaitlistCountAsync,
} from '../../services/database';
import { getColorByProcedureCode, registerProcedureColors } from '../../data/procedures';
import { useClinicInfoContext } from '../../contexts/ClinicInfoContext';
import AppointmentEditor from './AppointmentEditor';
import RemindDialog from './RemindDialog';
import CompleteAppointmentDialog from '../Common/CompleteAppointmentDialog';
import WaitlistDialog from './WaitlistDialog';
import DateRangeIcon from '@mui/icons-material/DateRange';
import CalendarView from './CalendarView';
import WeekView from './WeekView';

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

function Appointments() {
  // One shared definition — see src/theme/statusTokens.js.
  const getStatusColor = useStatusStyles().appointment;

  const navigate = useNavigate();
  const [appointments, setAppointments] = useState([]);
  const [allAppointments, setAllAppointments] = useState([]);
  const [selectedDate, setSelectedDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [open, setOpen] = useState(false);
  const [editingAppointment, setEditingAppointment] = useState(null);
  const [view, setView] = useState('calendar');
  const [agendaFilter, setAgendaFilter] = useState('today');

  // Get clinic info from context
  const { clinicInfo } = useClinicInfoContext();
  const doctorName = clinicInfo.doctorName || '';

  const [patients, setPatients] = useState([]);
  const [patientsMap, setPatientsMap] = useState({});
  const [remindTarget, setRemindTarget] = useState(null);
  const [providers, setProviders] = useState([]);
  // 'all', or a provider id. Kept out of loadData's dependencies: filtering a
  // list already in memory should not re-query the database.
  const [providerFilter, setProviderFilter] = useState('all');
  const [waitlistCount, setWaitlistCount] = useState(0);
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
      setWaitlistCount(await getWaitlistCountAsync());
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

      if (view === 'calendar') {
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

  // Unassigned bookings stay visible under 'All', but belong to no one
  // specific, so picking a provider hides them.
  const matchesProvider = React.useCallback(
    (apt) => providerFilter === 'all' || String(apt.provider_id ?? '') === String(providerFilter),
    [providerFilter]
  );

  const providerById = React.useMemo(() => {
    const map = {};
    providers.forEach((p) => {
      map[p.id] = p;
    });
    return map;
  }, [providers]);

  const filteredAppointments = (
    view === 'agenda' && agendaFilter === 'upcoming'
      ? appointments.filter((apt) => apt.appointment_date >= todayStr)
      : appointments
  ).filter(matchesProvider);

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

  // Week view state
  const currentWeekStart = startOfWeek(parseISO(selectedDate), { weekStartsOn: 0 });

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

  const handleWeekChange = (newWeekStart) => {
    setSelectedDate(format(newWeekStart, 'yyyy-MM-dd'));
  };

  const viewButtons = [
    { key: 'calendar', label: 'Calendar', icon: <CalendarMonthIcon sx={{ fontSize: 18 }} /> },
    { key: 'week', label: 'Week', icon: <DateRangeIcon sx={{ fontSize: 18 }} /> },
    { key: 'agenda', label: 'Agenda', icon: <ViewAgendaIcon sx={{ fontSize: 18 }} /> },
  ];

  const renderQuickActions = (apt, patient) => (
    <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
      {/* Reminder — only while the booking is still going ahead, and only if
          there is a number to send it to. */}
      {(apt.status === 'scheduled' || apt.status === 'in-progress') && patient?.phone && (
        <Button
          size="small"
          startIcon={<WhatsAppIcon sx={{ fontSize: 16 }} />}
          onClick={(e) => {
            e.stopPropagation();
            setRemindTarget({ appointment: apt, patient });
          }}
          sx={{
            borderRadius: 5,
            px: 1.5,
            py: 0.5,
            fontSize: 12,
            fontWeight: 600,
            textTransform: 'none',
            bgcolor: 'success.soft',
            color: 'success.dark',
            '&:hover': { bgcolor: 'success.softBorder' },
          }}
        >
          Remind
        </Button>
      )}
      {/* Confirmation toggle — only for scheduled/in-progress appointments */}
      {(apt.status === 'scheduled' || apt.status === 'in-progress') && (
        <Button
          size="small"
          startIcon={
            apt.confirmed ? (
              <HowToRegIcon sx={{ fontSize: 16 }} />
            ) : (
              <PendingActionsIcon sx={{ fontSize: 16 }} />
            )
          }
          onClick={(e) => handleToggleConfirmed(apt, e)}
          sx={{
            borderRadius: 5,
            px: 1.5,
            py: 0.5,
            fontSize: 12,
            fontWeight: 600,
            textTransform: 'none',
            bgcolor: apt.confirmed ? '#eff6ff' : 'action.hover',
            color: apt.confirmed ? '#2563eb' : 'text.disabled',
            '&:hover': { bgcolor: apt.confirmed ? '#dbeafe' : 'action.hover' },
          }}
        >
          {apt.confirmed ? 'Confirmed' : 'Unconfirmed'}
        </Button>
      )}
      {apt.status === 'scheduled' && (
        <>
          <Button
            size="small"
            startIcon={<CheckCircleIcon sx={{ fontSize: 16 }} />}
            onClick={(e) => handleQuickStatusChange(apt, 'completed', e)}
            sx={{
              borderRadius: 5,
              px: 1.5,
              py: 0.5,
              fontSize: 12,
              fontWeight: 600,
              bgcolor: 'success.soft',
              color: 'success.dark',
              textTransform: 'none',
              '&:hover': { bgcolor: 'success.softBorder' },
            }}
          >
            Complete
          </Button>
          <Button
            size="small"
            startIcon={<PersonOffIcon sx={{ fontSize: 16 }} />}
            onClick={(e) => handleQuickStatusChange(apt, 'no-show', e)}
            sx={{
              borderRadius: 5,
              px: 1.5,
              py: 0.5,
              fontSize: 12,
              fontWeight: 600,
              bgcolor: 'warning.soft',
              color: 'warning.dark',
              textTransform: 'none',
              '&:hover': { bgcolor: 'warning.softBorder' },
            }}
          >
            No-Show
          </Button>
          <Button
            size="small"
            startIcon={<CancelIcon sx={{ fontSize: 16 }} />}
            onClick={(e) => handleQuickStatusChange(apt, 'cancelled', e)}
            sx={{
              borderRadius: 5,
              px: 1.5,
              py: 0.5,
              fontSize: 12,
              fontWeight: 600,
              bgcolor: 'error.soft',
              color: 'error.main',
              textTransform: 'none',
              '&:hover': { bgcolor: 'error.softBorder' },
            }}
          >
            Cancel
          </Button>
        </>
      )}
      {(apt.status === 'cancelled' || apt.status === 'no-show') && (
        <Button
          size="small"
          startIcon={<PlayArrowIcon sx={{ fontSize: 16 }} />}
          onClick={(e) => handleQuickStatusChange(apt, 'scheduled', e)}
          sx={{
            borderRadius: 5,
            px: 1.5,
            py: 0.5,
            fontSize: 12,
            fontWeight: 600,
            bgcolor: 'info.soft',
            color: 'info.main',
            textTransform: 'none',
            '&:hover': { bgcolor: 'info.softBorder' },
          }}
        >
          Reschedule
        </Button>
      )}
      {apt.status === 'completed' && (
        <Button
          size="small"
          startIcon={<EventRepeatIcon sx={{ fontSize: 16 }} />}
          onClick={(e) => handleBookFollowUp(apt, e)}
          sx={{
            borderRadius: 5,
            px: 1.5,
            py: 0.5,
            fontSize: 12,
            fontWeight: 600,
            bgcolor: 'success.soft',
            color: 'success.dark',
            textTransform: 'none',
            '&:hover': { bgcolor: 'success.softBorder' },
          }}
        >
          Book Follow-Up
        </Button>
      )}
      <Button
        size="small"
        startIcon={<EditIcon sx={{ fontSize: 16 }} />}
        onClick={(e) => {
          e.stopPropagation();
          handleEdit(apt);
        }}
        sx={{
          borderRadius: 5,
          px: 1.5,
          py: 0.5,
          fontSize: 12,
          fontWeight: 600,
          bgcolor: 'action.hover',
          color: 'text.secondary',
          textTransform: 'none',
          '&:hover': { bgcolor: 'divider' },
        }}
      >
        Edit
      </Button>
      {patient && (
        <Button
          size="small"
          onClick={(e) => {
            e.stopPropagation();
            navigate(`/patients/${apt.patient_id}`);
          }}
          sx={{
            borderRadius: 5,
            px: 1.5,
            py: 0.5,
            fontSize: 12,
            fontWeight: 600,
            bgcolor: 'primary.soft',
            color: 'primary.dark',
            textTransform: 'none',
            '&:hover': { bgcolor: 'primary.soft' },
          }}
        >
          Patient
        </Button>
      )}
    </Stack>
  );

  return (
    <motion.div initial="hidden" animate="visible" variants={animations.container}>
      {/* Enhanced Header */}
      <motion.div variants={animations.header}>
        <Paper
          elevation={0}
          sx={{
            p: 3,
            mb: 3,
            borderRadius: 4,
            background: 'linear-gradient(135deg, #7C3AED 0%, #9333EA 50%, #A855F7 100%)',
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
                'radial-gradient(circle at 30% 50%, rgba(255,255,255,0.15) 0%, transparent 50%)',
              pointerEvents: 'none',
            },
            '&::after': {
              content: '""',
              position: 'absolute',
              top: -50,
              right: -50,
              width: 150,
              height: 150,
              borderRadius: '50%',
              background: 'rgba(255,255,255,0.08)',
              pointerEvents: 'none',
            },
          }}
        >
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'center' }}
            spacing={2}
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
                    width: 52,
                    height: 52,
                    borderRadius: 3,
                    background: 'rgba(255,255,255,0.2)',
                    backdropFilter: 'blur(10px)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: '0 4px 15px rgba(0,0,0,0.1)',
                  }}
                >
                  <EventIcon sx={{ fontSize: 28 }} />
                </Box>
              </motion.div>
              <Box>
                <motion.div
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0, duration: 0.2 }}
                >
                  <Typography variant="h4" fontWeight={800} sx={{ letterSpacing: '-0.02em' }}>
                    Appointments
                  </Typography>
                </motion.div>
                <motion.div
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.03, duration: 0.2 }}
                >
                  <Typography variant="body2" sx={{ opacity: 0.9, mt: 0.5 }}>
                    {doctorName ? `${doctorName} • ` : ''}Manage and schedule patient appointments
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
                startIcon={<AddIcon />}
                onClick={() => setOpen(true)}
                sx={{
                  backgroundColor: 'rgba(255,255,255,0.2) !important',
                  backdropFilter: 'blur(10px)',
                  color: '#ffffff !important',
                  fontWeight: 600,
                  px: 2.5,
                  py: 1.2,
                  borderRadius: 2.5,
                  textTransform: 'none',
                  border: '1px solid rgba(255,255,255,0.3)',
                  boxShadow: '0 4px 15px rgba(0,0,0,0.2)',
                  transition: 'all 0.2s ease',
                  '&:hover': {
                    backgroundColor: 'rgba(255,255,255,0.3) !important',
                    boxShadow: '0 6px 20px rgba(0,0,0,0.25)',
                  },
                }}
              >
                New Appointment
              </Button>
            </motion.div>
          </Stack>
        </Paper>
      </motion.div>

      {/* View Toggle */}
      <Stack
        direction="row"
        spacing={1.5}
        sx={{ mb: 3 }}
        flexWrap="wrap"
        useFlexGap
        alignItems="center"
      >
        <Paper
          elevation={0}
          sx={{
            display: 'inline-flex',
            p: 0.5,
            borderRadius: 2,
            bgcolor: 'action.hover',
            border: '1px solid',
            borderColor: 'divider',
          }}
        >
          {viewButtons.map((btn) => (
            <Button
              key={btn.key}
              size="small"
              startIcon={btn.icon}
              onClick={() => setView(btn.key)}
              sx={{
                px: 2,
                py: 0.75,
                borderRadius: 1.5,
                fontWeight: 600,
                fontSize: 13,
                color: view === btn.key ? 'white' : 'text.secondary',
                bgcolor: view === btn.key ? '#8b5cf6' : 'transparent',
                '&:hover': {
                  bgcolor: view === btn.key ? '#7c3aed' : 'divider',
                },
              }}
            >
              {btn.label}
            </Button>
          ))}
        </Paper>

        {providers.length > 1 && (
          <FormControl size="small" sx={{ minWidth: 170 }}>
            <InputLabel>Provider</InputLabel>
            <Select
              value={providerFilter}
              label="Provider"
              onChange={(e) => setProviderFilter(e.target.value)}
            >
              <MenuItem value="all">All providers</MenuItem>
              {providers.map((provider) => (
                <MenuItem key={provider.id} value={provider.id}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Box
                      sx={{
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        bgcolor: provider.color || 'primary.main',
                        flexShrink: 0,
                      }}
                    />
                    <span>{provider.name}</span>
                  </Stack>
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        )}

        <Chip
          label={`${filteredAppointments.length} appointments`}
          size="small"
          sx={{ ml: 'auto', fontWeight: 500 }}
        />
        <Button
          size="small"
          variant="outlined"
          startIcon={<PlaylistAddIcon />}
          onClick={() => setWaitlistView({ offeredSlot: null })}
        >
          Waitlist{waitlistCount > 0 ? ` (${waitlistCount})` : ''}
        </Button>
        <Button
          size="small"
          variant="outlined"
          startIcon={<FileDownloadIcon />}
          onClick={handleExportCSV}
        >
          Export CSV
        </Button>
      </Stack>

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
                        : '#8b5cf6';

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
                                <Avatar
                                  sx={{
                                    width: 38,
                                    height: 38,
                                    bgcolor: procColor,
                                    fontSize: 13,
                                    fontWeight: 700,
                                    boxShadow: `0 2px 8px ${procColor}30`,
                                  }}
                                >
                                  {patient
                                    ? `${patient.first_name?.[0] || '?'}${patient.last_name?.[0] || ''}`
                                    : '?'}
                                </Avatar>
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
                                  </Stack>
                                </Box>
                              </Stack>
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
                                    {apt.procedure_cost > 0 && (
                                      <Chip
                                        label={`Est. ${currencySymbol()}${apt.procedure_cost}`}
                                        size="small"
                                        sx={{
                                          height: 18,
                                          fontSize: 10,
                                          fontWeight: 700,
                                          bgcolor: 'success.soft',
                                          color: 'success.dark',
                                          flexShrink: 0,
                                        }}
                                      />
                                    )}
                                  </Stack>
                                </Box>
                              </Box>
                            )}

                            {/* Quick Actions */}
                            {apt.status === 'scheduled' && (
                              <Stack direction="row" spacing={0.5} sx={{ mt: 1, pl: 6.5 }}>
                                <Button
                                  size="small"
                                  startIcon={<CheckCircleIcon sx={{ fontSize: 14 }} />}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleQuickStatusChange(apt, 'completed', e);
                                  }}
                                  sx={{
                                    fontSize: 10,
                                    py: 0.25,
                                    px: 1,
                                    borderRadius: 3,
                                    bgcolor: 'success.soft',
                                    color: 'success.dark',
                                    textTransform: 'none',
                                    minWidth: 0,
                                    '&:hover': { bgcolor: 'success.softBorder' },
                                  }}
                                >
                                  Done
                                </Button>
                                <Button
                                  size="small"
                                  startIcon={<CancelIcon sx={{ fontSize: 14 }} />}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleQuickStatusChange(apt, 'cancelled', e);
                                  }}
                                  sx={{
                                    fontSize: 10,
                                    py: 0.25,
                                    px: 1,
                                    borderRadius: 3,
                                    bgcolor: 'error.soft',
                                    color: 'error.main',
                                    textTransform: 'none',
                                    minWidth: 0,
                                    '&:hover': { bgcolor: 'error.softBorder' },
                                  }}
                                >
                                  Cancel
                                </Button>
                                <IconButton
                                  size="small"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleEdit(apt);
                                  }}
                                  sx={{ width: 22, height: 22 }}
                                >
                                  <EditIcon sx={{ fontSize: 13 }} />
                                </IconButton>
                              </Stack>
                            )}
                            {(apt.status === 'cancelled' || apt.status === 'no-show') && (
                              <Stack direction="row" spacing={0.5} sx={{ mt: 1, pl: 6.5 }}>
                                <Button
                                  size="small"
                                  startIcon={<PlayArrowIcon sx={{ fontSize: 14 }} />}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleQuickStatusChange(apt, 'scheduled', e);
                                  }}
                                  sx={{
                                    fontSize: 10,
                                    py: 0.25,
                                    px: 1,
                                    borderRadius: 3,
                                    bgcolor: 'info.soft',
                                    color: 'info.main',
                                    textTransform: 'none',
                                    minWidth: 0,
                                    '&:hover': { bgcolor: 'info.softBorder' },
                                  }}
                                >
                                  Reschedule
                                </Button>
                              </Stack>
                            )}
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

      {/* Week View */}
      {view === 'week' && (
        <Card sx={{ borderRadius: 3 }}>
          <CardContent sx={{ p: 2 }}>
            <WeekView
              currentWeekStart={currentWeekStart}
              appointments={weekAppointments}
              patientsMap={patientsMap}
              selectedDate={selectedDate}
              onDateSelect={(date) => setSelectedDate(date)}
              onWeekChange={handleWeekChange}
              onEditAppointment={handleEdit}
            />
          </CardContent>
        </Card>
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
                  bgcolor: agendaFilter === f.key ? '#8b5cf6' : 'action.hover',
                  color: agendaFilter === f.key ? 'white' : 'text.secondary',
                  textTransform: 'none',
                  '&:hover': { bgcolor: agendaFilter === f.key ? '#7c3aed' : 'divider' },
                }}
              >
                {f.label}
              </Button>
            ))}
            {agendaFilter === 'date' && (
              <TextField
                type="date"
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
                bgcolor: agendaFilter === 'today' ? '#f0f9ff' : 'action.hover',
                border: '1px solid',
                borderColor: agendaFilter === 'today' ? '#bae6fd' : 'divider',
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
                  : '#8b5cf6';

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
                                    : format(parseISO(apt.appointment_date), 'MMM d, yyyy')}
                                </Typography>
                              )}
                              <Typography variant="subtitle1" fontWeight={600}>
                                {patient
                                  ? `${patient.first_name} ${patient.last_name}`
                                  : `Patient ID: ${apt.patient_id}`}
                              </Typography>
                              {apt.procedure_name && (
                                <Stack direction="row" spacing={1} alignItems="center">
                                  <MedicalServicesIcon sx={{ fontSize: 14, color: procColor }} />
                                  <Typography variant="body2" color="text.secondary">
                                    {apt.procedure_code} — {apt.procedure_name}
                                  </Typography>
                                  {apt.procedure_cost > 0 && (
                                    <Chip
                                      label={`Est. ${currencySymbol()}${apt.procedure_cost}`}
                                      size="small"
                                      sx={{
                                        height: 20,
                                        fontSize: 11,
                                        bgcolor: 'success.soft',
                                        color: 'success.dark',
                                      }}
                                    />
                                  )}
                                </Stack>
                              )}
                              {apt.duration && (
                                <Typography variant="caption" color="text.secondary">
                                  Duration: {apt.duration} min
                                </Typography>
                              )}
                              {/* Who is seeing them. Only worth the space once
                                  there is more than one person it could be. */}
                              {providers.length > 1 && providerById[apt.provider_id] && (
                                <Chip
                                  size="small"
                                  label={providerById[apt.provider_id].name}
                                  sx={{
                                    alignSelf: 'flex-start',
                                    height: 20,
                                    fontSize: 11,
                                    fontWeight: 600,
                                    bgcolor: alpha(
                                      providerById[apt.provider_id].color || '#6366F1',
                                      0.14
                                    ),
                                    color: providerById[apt.provider_id].color || '#6366F1',
                                  }}
                                />
                              )}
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
                              {apt.status === 'scheduled' && (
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
                                  sx={{
                                    fontWeight: 600,
                                    height: 22,
                                    fontSize: 11,
                                    bgcolor: apt.confirmed ? '#eff6ff' : 'action.hover',
                                    color: apt.confirmed ? '#2563eb' : 'text.disabled',
                                    '& .MuiChip-icon': { color: 'inherit' },
                                  }}
                                />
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
          getWaitlistCountAsync().then(setWaitlistCount);
        }}
        patients={patients}
        offeredSlot={waitlistView?.offeredSlot}
        onBook={handleBookFromWaitlist}
      />

      <CompleteAppointmentDialog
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
