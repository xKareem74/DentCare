import React, { useEffect, useState } from 'react';
import { clickable } from '../../utils/clickable';
import { currencySymbol } from '../../utils/currency';
import { useStatusStyles } from '../../theme/statusTokens';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  IconButton,
  Paper,
  Stack,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import EventIcon from '@mui/icons-material/Event';
import AttachMoneyIcon from '@mui/icons-material/AttachMoney';
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive';
import DoDisturbIcon from '@mui/icons-material/DoDisturb';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import CalendarTodayIcon from '@mui/icons-material/CalendarToday';
import MedicalServicesIcon from '@mui/icons-material/MedicalServices';
import WarningIcon from '@mui/icons-material/Warning';
import ScienceIcon from '@mui/icons-material/Science';
import ScheduleIcon from '@mui/icons-material/Schedule';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import HowToRegIcon from '@mui/icons-material/HowToReg';
import PendingActionsIcon from '@mui/icons-material/PendingActions';
import { useNavigate } from 'react-router-dom';
import { format, parseISO, isValid, isToday, startOfWeek, endOfWeek } from 'date-fns';
import { motion } from 'framer-motion';
import { gradients, colors, animations } from '../../theme';
import {
  getTodayAppointmentCountAsync,
  getPendingBillingTotalAsync,
  getAppointmentsAsync,
  getPatientsAsync,
  getLowStockItemsAsync,
  getPendingLabRequestCountAsync,
  getCompletedAppointmentsTodayAsync,
  getWeeklyRevenueAsync,
  getProcedureTemplatesAsync,
  updateAppointmentAsync,
  toggleAppointmentConfirmedAsync,
  setAppointmentArrivalAsync,
  getAllBillingItemsAsync,
  getOverdueBillingPatientsAsync,
  getAllPendingRemindersAsync,
  updateReminderStatus,
} from '../../services/database';
import { useClinicInfoContext } from '../../contexts/ClinicInfoContext';
import { getColorByProcedureCode, registerProcedureColors } from '../../data/procedures';
import StatCard from './StatCard';
import CompleteAppointmentDialog from '../Common/CompleteAppointmentDialog';
import ActivityFeed from './ActivityFeed';
import ConfirmDialog from '../Common/ConfirmDialog';
import AppointmentActions from '../Appointments/AppointmentActions';
import MedicalAlertChip from '../Common/MedicalAlertChip';
import ProviderChip from '../Appointments/ProviderChip';
import RemindDialog from '../Appointments/RemindDialog';
import { useDataSync } from '../../hooks/useDataSync';

// Use enhanced animations from theme
const containerVariants = animations.container;
const itemVariants = animations.item;
// Blocks that appear only once data arrives animate themselves in; inheriting
// from the container leaves them stuck at opacity 0. See theme.js.
const itemOnMount = animations.itemOnMount;
const headerVariants = animations.header;

function Dashboard() {
  // One shared definition — see src/theme/statusTokens.js.
  const getStatusColor = useStatusStyles().appointment;

  const navigate = useNavigate();
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  // Get doctor name from clinic settings via context
  const { clinicInfo } = useClinicInfoContext();

  const [stats, setStats] = useState({
    todayAppointments: 0,
    pendingBilling: 0,
    upcomingAppointments: [],
    completedToday: 0,
    weeklyRevenue: 0,
  });
  const [patientsMap, setPatientsMap] = useState({});
  const [lowStockItems, setLowStockItems] = useState([]);
  const [pendingLabRequests, setPendingLabRequests] = useState(0);
  const [recentActivities, setRecentActivities] = useState([]);
  const [overdueBalances, setOverdueBalances] = useState({ patientCount: 0, totalAmount: 0 });
  const [statusConfirm, setStatusConfirm] = useState({ open: false, apt: null, newStatus: null });
  const [remindTarget, setRemindTarget] = useState(null);
  const [completeTarget, setCompleteTarget] = useState(null);
  const [pendingReminders, setPendingReminders] = useState([]);

  const loadData = async () => {
    const patients = await getPatientsAsync();
    const map = {};
    patients.forEach((p) => {
      map[p.id] = p;
    });
    setPatientsMap(map);

    // Register procedure templates for correct category-based colors
    const procTemplates = await getProcedureTemplatesAsync();
    registerProcedureColors(procTemplates);

    // Get completed appointments today
    let completedToday = 0;
    try {
      completedToday = (await getCompletedAppointmentsTodayAsync()) || 0;
    } catch (e) {
      completedToday = 0;
    }

    // Get weekly revenue
    let weeklyRevenue = 0;
    try {
      const now = new Date();
      const weekStart = startOfWeek(now, { weekStartsOn: 0 });
      const weekEnd = endOfWeek(now, { weekStartsOn: 0 });
      weeklyRevenue =
        (await getWeeklyRevenueAsync({
          start: format(weekStart, 'yyyy-MM-dd'),
          end: format(weekEnd, 'yyyy-MM-dd'),
        })) || 0;
    } catch (e) {
      weeklyRevenue = 0;
    }

    const d = new Date();
    const todayStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const todayApts = await getAppointmentsAsync(todayStr);

    setStats({
      todayAppointments: await getTodayAppointmentCountAsync(),
      pendingBilling: await getPendingBillingTotalAsync(),
      upcomingAppointments: todayApts,
      completedToday,
      weeklyRevenue,
    });

    // Load additional data
    const lowStock = await getLowStockItemsAsync();
    setLowStockItems(lowStock);

    const labCount = await getPendingLabRequestCountAsync();
    setPendingLabRequests(labCount);

    try {
      const overdue = await getOverdueBillingPatientsAsync(30);
      setOverdueBalances(overdue);
    } catch {
      /* ignore */
    }

    try {
      const reminders = await getAllPendingRemindersAsync();
      setPendingReminders(reminders || []);
    } catch {
      /* ignore */
    }

    // Build activity feed from recent data
    try {
      const [allApts, billingItems] = await Promise.all([
        getAppointmentsAsync(),
        getAllBillingItemsAsync(),
      ]);

      const activities = [];

      // Recent appointments
      [...allApts]
        .sort((a, b) => (b.appointment_date || '').localeCompare(a.appointment_date || ''))
        .slice(0, 15)
        .forEach((apt) => {
          const patient = map[apt.patient_id];
          const patientName = patient
            ? `${patient.first_name} ${patient.last_name}`
            : `Patient #${apt.patient_id}`;
          activities.push({
            id: `apt-${apt.id}`,
            type: apt.status === 'completed' ? 'appointment_completed' : 'appointment_scheduled',
            title: patientName,
            description:
              apt.procedure_name ||
              `${(apt.status || 'scheduled').charAt(0).toUpperCase() + (apt.status || 'scheduled').slice(1)} appointment`,
            timestamp: apt.appointment_date,
          });
        });

      // Recent payments
      (billingItems || [])
        .filter((item) => item.status === 'paid')
        .slice(0, 5)
        .forEach((item) => {
          activities.push({
            id: `bill-${item.id}`,
            type: 'payment_received',
            title: `${currencySymbol()}${parseFloat(item.amount || 0).toLocaleString()} received`,
            description: item.patient_name || '',
            timestamp: item.created_at || '',
          });
        });

      // Recent patients
      [...patients]
        .sort((a, b) => (b.id || 0) - (a.id || 0))
        .slice(0, 5)
        .forEach((p) => {
          activities.push({
            id: `patient-${p.id}`,
            type: 'patient_added',
            title: `${p.first_name} ${p.last_name}`,
            description: 'Patient registered',
            timestamp: p.created_at || p.last_visit || '',
          });
        });

      activities.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
      setRecentActivities(activities.slice(0, 8));
    } catch (e) {
      console.error('Failed to load activity feed:', e);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useDataSync(loadData);

  // Quick status change — ask for confirmation first
  const handleQuickStatusChange = (apt, newStatus, event) => {
    if (event) event.stopPropagation();
    if (newStatus === 'completed') {
      setCompleteTarget(apt);
      return;
    }
    setStatusConfirm({ open: true, apt, newStatus });
  };

  // Walking in is recorded here as well as in the Waiting Room, so the front
  // desk does not have to change screens to say someone has arrived.
  const handleCheckIn = async (apt, stage, event) => {
    if (event) event.stopPropagation();
    try {
      await setAppointmentArrivalAsync(apt.id, stage);
      loadData();
    } catch (e) {
      console.error('Failed to check in:', e);
    }
  };

  // Reception confirms most appointments over the phone the day before, so the
  // toggle lives on the card itself — no dialog, no opening the editor.
  const handleToggleConfirmed = async (apt, event) => {
    if (event) event.stopPropagation();
    try {
      await toggleAppointmentConfirmedAsync(apt.id, apt.confirmed ? 0 : 1);
      loadData();
    } catch (e) {
      console.error('Failed to toggle confirmation:', e);
    }
  };

  const confirmStatusChange = async () => {
    const { apt, newStatus } = statusConfirm;
    setStatusConfirm({ open: false, apt: null, newStatus: null });
    try {
      await updateAppointmentAsync(apt.id, { ...apt, status: newStatus });
      loadData();
    } catch (e) {
      console.error('Failed to update status:', e);
    }
  };

  const formatTime = (time24) => {
    if (!time24 || typeof time24 !== 'string') return time24;
    if (time24.includes('AM') || time24.includes('PM')) return time24;
    const [hours, minutes] = time24.split(':').map(Number);
    if (isNaN(hours) || isNaN(minutes)) return time24;
    const period = hours >= 12 ? 'PM' : 'AM';
    const hour12 = hours % 12 || 12;
    return `${hour12}:${minutes.toString().padStart(2, '0')} ${period}`;
  };

  const greeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  };

  // The shipped default was the literal string 'Dr. ' — a placeholder prefix
  // that is truthy, so `|| 'Doctor'` never fired and every new clinic was
  // greeted "Good evening, Dr. !". Strip any title the user typed and add one
  // back, so 'Smith', 'Dr Smith' and 'Dr. Smith' all read the same.
  const configuredName = (clinicInfo.doctorName || '')
    .trim()
    .replace(/^dr\.?\s*/i, '')
    .trim();
  const doctorName = configuredName ? `Dr. ${configuredName}` : 'Doctor';

  return (
    <motion.div variants={containerVariants} initial="hidden" animate="visible">
      {/* Enhanced Welcome Banner */}
      <motion.div variants={headerVariants}>
        <Paper
          elevation={0}
          sx={{
            p: { xs: 2.5, md: 4 },
            mb: 3,
            borderRadius: 4,
            background: 'linear-gradient(135deg, #4F46E5 0%, #7C3AED 50%, #A855F7 100%)',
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
                'radial-gradient(circle at 100% 0%, rgba(255,255,255,0.15) 0%, transparent 50%)',
              pointerEvents: 'none',
            },
            '&::after': {
              content: '""',
              position: 'absolute',
              bottom: -50,
              right: -50,
              width: 200,
              height: 200,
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
            <Box>
              <motion.div
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0, duration: 0.2 }}
              >
                <Typography
                  variant="h4"
                  fontWeight={800}
                  sx={{
                    letterSpacing: '-0.02em',
                    textShadow: '0 2px 10px rgba(0,0,0,0.2)',
                  }}
                >
                  {greeting()}, {doctorName}!
                </Typography>
              </motion.div>
              <motion.div
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.03, duration: 0.2 }}
              >
                <Typography variant="body1" sx={{ opacity: 0.95, mt: 1, fontWeight: 500 }}>
                  You have{' '}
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
                    {stats.todayAppointments} appointment{stats.todayAppointments !== 1 ? 's' : ''}
                  </Box>{' '}
                  scheduled for today
                </Typography>
              </motion.div>
            </Box>
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.05, duration: 0.2 }}
            >
              <Stack direction="row" spacing={1.5}>
                <Button
                  component={motion.button}
                  whileHover={{ scale: 1.03, y: -2 }}
                  whileTap={{ scale: 0.97 }}
                  variant="contained"
                  startIcon={<PersonAddIcon />}
                  onClick={() => navigate('/patients')}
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
                <Button
                  component={motion.button}
                  whileHover={{ scale: 1.03, y: -2 }}
                  whileTap={{ scale: 0.97 }}
                  variant="outlined"
                  startIcon={<CalendarMonthIcon />}
                  onClick={() => navigate('/appointments')}
                  sx={{
                    backgroundColor: 'rgba(255,255,255,0.1) !important',
                    backdropFilter: 'blur(10px)',
                    color: '#ffffff !important',
                    fontWeight: 600,
                    px: 3,
                    py: 1.25,
                    borderRadius: 2.5,
                    textTransform: 'none',
                    border: '2px solid rgba(255,255,255,0.5) !important',
                    '&:hover': {
                      backgroundColor: 'rgba(255,255,255,0.2) !important',
                      border: '2px solid rgba(255,255,255,0.8) !important',
                    },
                  }}
                >
                  New Appointment
                </Button>
              </Stack>
            </motion.div>
          </Stack>
        </Paper>
      </motion.div>

      {/* Main Stats Cards */}
      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid size={{ xs: 6, md: 3 }}>
          <motion.div variants={itemVariants}>
            <StatCard
              title="Today's Appointments"
              value={stats.todayAppointments}
              icon={<EventIcon />}
              color="primary"
              onClick={() => navigate('/appointments')}
            />
          </motion.div>
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <motion.div variants={itemVariants}>
            <StatCard
              title="Completed Today"
              value={stats.completedToday}
              icon={<CheckCircleIcon />}
              color="success"
              onClick={() => navigate('/appointments')}
            />
          </motion.div>
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <motion.div variants={itemVariants}>
            <StatCard
              title="Pending Payments"
              value={`${currencySymbol()}${stats.pendingBilling.toLocaleString()}`}
              icon={<AttachMoneyIcon />}
              color="warning"
              onClick={() => navigate('/billing')}
            />
          </motion.div>
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <motion.div variants={itemVariants}>
            <StatCard
              title="Weekly Revenue"
              value={`${currencySymbol()}${stats.weeklyRevenue.toLocaleString()}`}
              icon={<TrendingUpIcon />}
              color="accent"
              onClick={() => navigate('/reports')}
            />
          </motion.div>
        </Grid>
      </Grid>

      {/* Alerts */}
      {lowStockItems.length > 0 && (
        <motion.div {...itemOnMount}>
          <Alert
            severity="warning"
            sx={{
              mb: 2,
              borderRadius: 2,
              '& .MuiAlert-icon': { alignItems: 'center' },
            }}
            icon={<WarningIcon />}
            action={
              <Button color="warning" size="small" onClick={() => navigate('/inventory')}>
                View
              </Button>
            }
          >
            <Typography variant="body2" fontWeight={500}>
              {lowStockItems.length} item{lowStockItems.length > 1 ? 's' : ''} low on stock
              {lowStockItems.length <= 3 && ': ' + lowStockItems.map((i) => i.name).join(', ')}
            </Typography>
          </Alert>
        </motion.div>
      )}
      {pendingLabRequests > 0 && (
        <motion.div {...itemOnMount}>
          <Alert
            severity="info"
            sx={{
              mb: 2,
              borderRadius: 2,
              '& .MuiAlert-icon': { alignItems: 'center' },
            }}
            icon={<ScienceIcon />}
            action={
              <Button color="info" size="small" onClick={() => navigate('/lab-requests')}>
                View
              </Button>
            }
          >
            <Typography variant="body2" fontWeight={500}>
              {pendingLabRequests} pending lab request{pendingLabRequests > 1 ? 's' : ''}
            </Typography>
          </Alert>
        </motion.div>
      )}
      {overdueBalances.patientCount > 0 && (
        <motion.div {...itemOnMount}>
          <Alert
            severity="error"
            sx={{
              mb: 2,
              borderRadius: 2,
              '& .MuiAlert-icon': { alignItems: 'center' },
            }}
            icon={<AttachMoneyIcon />}
            action={
              <Button color="error" size="small" onClick={() => navigate('/billing')}>
                View
              </Button>
            }
          >
            <Typography variant="body2" fontWeight={500}>
              {overdueBalances.patientCount} patient{overdueBalances.patientCount !== 1 ? 's' : ''}{' '}
              with overdue balance — total {currencySymbol()}
              {Math.round(overdueBalances.totalAmount).toLocaleString()} past due
            </Typography>
          </Alert>
        </motion.div>
      )}

      {/* Reminders Widget */}
      {pendingReminders.length > 0 &&
        (() => {
          const today = (() => {
            const d = new Date();
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
          })();
          const REMINDER_ICONS = {
            call: '📞',
            appointment: '📅',
            checkup: '🔍',
            xray: '🩻',
            prescription: '💊',
            other: '📋',
          };
          const overdueList = pendingReminders.filter((r) => r.due_date < today);
          const todayList = pendingReminders.filter((r) => r.due_date === today);
          const displayList = [...overdueList, ...todayList].slice(0, 5);
          // The card is guarded on there being any pending reminder at all,
          // but it only ever lists the overdue and due-today ones. With
          // nothing but future reminders on file it rendered a header and an
          // empty body — a pale band across the dashboard that came and went
          // as reminders aged into today.
          if (displayList.length === 0) return null;
          const totalCount = pendingReminders.length;
          return (
            <motion.div {...itemOnMount}>
              <Card
                sx={{
                  borderRadius: 3,
                  border: '1px solid #fde68a',
                  bgcolor: 'warning.soft',
                  mb: 2,
                }}
              >
                <CardContent sx={{ p: 0 }}>
                  <Stack
                    direction="row"
                    justifyContent="space-between"
                    alignItems="center"
                    sx={{ px: 2.5, py: 1.75 }}
                  >
                    <Stack direction="row" spacing={1.5} alignItems="center">
                      <Box
                        sx={{
                          width: 32,
                          height: 32,
                          borderRadius: 2,
                          bgcolor: 'warning.main',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <NotificationsActiveIcon sx={{ color: 'white', fontSize: 17 }} />
                      </Box>
                      <Box>
                        <Typography variant="subtitle2" fontWeight={700}>
                          Reminders Due
                          {overdueList.length > 0 && (
                            <Typography
                              component="span"
                              sx={{ ml: 1, fontSize: 11, fontWeight: 700, color: 'error.main' }}
                            >
                              · {overdueList.length} overdue
                            </Typography>
                          )}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {totalCount} pending across all patients
                        </Typography>
                      </Box>
                    </Stack>
                    <Button
                      size="small"
                      endIcon={<ArrowForwardIcon sx={{ fontSize: 13 }} />}
                      onClick={() => navigate('/reminders')}
                      sx={{ color: 'warning.dark', fontSize: 12, textTransform: 'none' }}
                    >
                      View All
                    </Button>
                  </Stack>
                  <Divider sx={{ borderColor: 'warning.softBorder' }} />
                  <Stack spacing={0}>
                    {displayList.map((r, i) => {
                      const isOverdue = r.due_date < today;
                      const isToday2 = r.due_date === today;
                      return (
                        <Box
                          key={r.id}
                          sx={{
                            px: 2.5,
                            py: 1.25,
                            borderBottom: i < displayList.length - 1 ? '1px solid #fef3c7' : 'none',
                          }}
                        >
                          <Stack direction="row" justifyContent="space-between" alignItems="center">
                            <Stack
                              direction="row"
                              spacing={1.5}
                              alignItems="center"
                              sx={{ flex: 1, minWidth: 0 }}
                            >
                              <Typography fontSize={18} lineHeight={1}>
                                {REMINDER_ICONS[r.type] || '📋'}
                              </Typography>
                              <Box sx={{ minWidth: 0, flex: 1 }}>
                                <Typography variant="body2" fontWeight={600} noWrap>
                                  {r.title}
                                </Typography>
                                <Stack direction="row" spacing={0.75} alignItems="center">
                                  <Typography
                                    variant="caption"
                                    sx={{
                                      fontWeight: 600,
                                      color: isOverdue
                                        ? '#ef4444'
                                        : isToday2
                                          ? '#f59e0b'
                                          : 'text.secondary',
                                    }}
                                  >
                                    {isOverdue ? '⚠ Overdue · ' : isToday2 ? '· Today · ' : ''}
                                    {r.first_name} {r.last_name}
                                    {r.patient_code ? ` (${r.patient_code})` : ''}
                                  </Typography>
                                </Stack>
                              </Box>
                            </Stack>
                            <Stack direction="row" spacing={0.5}>
                              <Tooltip title="Mark done">
                                <IconButton
                                  size="small"
                                  sx={{ color: 'success.dark' }}
                                  onClick={() => {
                                    updateReminderStatus(r.id, 'completed');
                                    setPendingReminders((prev) =>
                                      prev.filter((x) => x.id !== r.id)
                                    );
                                  }}
                                >
                                  <CheckCircleIcon sx={{ fontSize: 18 }} />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title="Dismiss">
                                <IconButton
                                  size="small"
                                  sx={{ opacity: 0.5 }}
                                  onClick={() => {
                                    updateReminderStatus(r.id, 'dismissed');
                                    setPendingReminders((prev) =>
                                      prev.filter((x) => x.id !== r.id)
                                    );
                                  }}
                                >
                                  <DoDisturbIcon sx={{ fontSize: 18 }} />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title="Open patient">
                                <Button
                                  size="small"
                                  variant="text"
                                  onClick={() =>
                                    navigate(`/patients/${r.patient_id}?tab=reminders`)
                                  }
                                  sx={{
                                    minWidth: 0,
                                    px: 1,
                                    fontSize: 11,
                                    color: 'warning.dark',
                                    textTransform: 'none',
                                  }}
                                >
                                  Open
                                </Button>
                              </Tooltip>
                            </Stack>
                          </Stack>
                        </Box>
                      );
                    })}
                    {totalCount > 5 && (
                      <Box sx={{ px: 2.5, py: 1.25, textAlign: 'center' }}>
                        <Typography variant="caption" color="text.secondary">
                          + {totalCount - 5} more ·{' '}
                          <Typography
                            component="span"
                            variant="caption"
                            sx={{ color: 'warning.dark', cursor: 'pointer', fontWeight: 600 }}
                            onClick={() => navigate('/reminders')}
                          >
                            View all
                          </Typography>
                        </Typography>
                      </Box>
                    )}
                  </Stack>
                </CardContent>
              </Card>
            </motion.div>
          );
        })()}

      {/* Today's Schedule + Activity Feed */}
      <Grid container spacing={3} sx={{ mt: 0 }}>
        <Grid size={{ xs: 12, md: 7 }}>
          <motion.div
            variants={itemVariants}
            // Let the card fill its grid cell, so a shorter card in a row does
            // not leave a gap beneath it.
            style={{ height: '100%' }}
          >
            <Card
              sx={{
                borderRadius: 3,
                border: `1px solid ${isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)'}`,
                height: '100%',
              }}
            >
              <CardContent sx={{ p: 0 }}>
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="center"
                  sx={{ p: 2.5, pb: 0 }}
                >
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <Box
                      sx={{
                        width: 36,
                        height: 36,
                        borderRadius: 2,
                        background: gradients.primary,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <CalendarTodayIcon sx={{ color: 'white', fontSize: 18 }} />
                    </Box>
                    <Box>
                      <Typography variant="subtitle1" fontWeight={600}>
                        Today&apos;s Schedule
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {stats.upcomingAppointments.length} appointment
                        {stats.upcomingAppointments.length !== 1 ? 's' : ''} today
                      </Typography>
                    </Box>
                  </Stack>
                  <Button
                    size="small"
                    endIcon={<ArrowForwardIcon sx={{ fontSize: 14 }} />}
                    onClick={() => navigate('/appointments')}
                    sx={{ color: colors.primary.main, fontSize: 13 }}
                  >
                    View All
                  </Button>
                </Stack>
                <Divider sx={{ mt: 2 }} />
                {stats.upcomingAppointments.length === 0 ? (
                  <Box sx={{ p: 4, textAlign: 'center' }}>
                    <ScheduleIcon sx={{ fontSize: 40, color: colors.neutral[300], mb: 1 }} />
                    <Typography color="text.secondary" variant="body2">
                      No appointments scheduled for today
                    </Typography>
                  </Box>
                ) : (
                  <Stack sx={{ p: 1 }}>
                    {stats.upcomingAppointments.map((apt) => {
                      const patient = patientsMap[apt.patient_id];
                      const aptDate = parseISO(apt.appointment_date);
                      const isAptToday = isValid(aptDate) && isToday(aptDate);
                      const procedureColor = apt.procedure_code
                        ? getColorByProcedureCode(apt.procedure_code)
                        : null;
                      const statusColors = getStatusColor(apt.status);

                      return (
                        <Box
                          key={apt.id}
                          {...clickable(() => navigate(`/patients/${apt.patient_id}`))}
                          sx={{
                            p: 1.5,
                            mx: 1,
                            mb: 0.5,
                            borderRadius: 2,
                            cursor: 'pointer',
                            borderLeft: `3px solid ${procedureColor || (isAptToday ? colors.primary.main : colors.neutral[300])}`,
                            transition: 'all 0.15s',
                            '&:hover': {
                              bgcolor: isDark ? 'rgba(255,255,255,0.03)' : colors.neutral[50],
                              transform: 'translateX(2px)',
                            },
                          }}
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
                                  background: isAptToday
                                    ? gradients.primary
                                    : isDark
                                      ? colors.neutral[700]
                                      : colors.neutral[200],
                                  color: isAptToday ? 'white' : colors.neutral[600],
                                  fontSize: 13,
                                  fontWeight: 600,
                                }}
                              >
                                {patient
                                  ? `${patient.first_name?.[0] || '?'}${patient.last_name?.[0] || ''}`
                                  : '?'}
                              </Avatar>
                              <Box sx={{ minWidth: 0 }}>
                                <Stack direction="row" spacing={1} alignItems="center">
                                  <Typography variant="body2" fontWeight={600} noWrap>
                                    {patient
                                      ? `${patient.first_name} ${patient.last_name}`
                                      : `Patient #${apt.patient_id}`}
                                  </Typography>
                                  <MedicalAlertChip patient={patient} dense />
                                  <ProviderChip appointment={apt} dense />
                                  <Chip
                                    label={apt.status || 'scheduled'}
                                    size="small"
                                    sx={{
                                      height: 18,
                                      fontSize: 10,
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
                                            <HowToRegIcon sx={{ fontSize: '12px !important' }} />
                                          ) : (
                                            <PendingActionsIcon
                                              sx={{ fontSize: '12px !important' }}
                                            />
                                          )
                                        }
                                        label={apt.confirmed ? 'Confirmed' : 'Pending'}
                                        size="small"
                                        onClick={(e) => handleToggleConfirmed(apt, e)}
                                        sx={{
                                          height: 18,
                                          fontSize: 10,
                                          fontWeight: 600,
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
                                </Stack>
                                <Stack
                                  direction="row"
                                  spacing={0.5}
                                  alignItems="center"
                                  sx={{ mt: 0.25 }}
                                >
                                  <AccessTimeIcon
                                    sx={{ fontSize: 12, color: colors.neutral[400] }}
                                  />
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
                                      sx={{ fontSize: 10, color: colors.neutral[400] }}
                                    >
                                      • {apt.duration}min
                                    </Typography>
                                  )}
                                </Stack>
                              </Box>
                            </Stack>
                          </Stack>

                          {/* Procedure Box */}
                          {apt.procedure_name && (
                            <Box
                              sx={{
                                mt: 1,
                                ml: 6.5,
                                p: 0.75,
                                borderRadius: 1.5,
                                bgcolor: procedureColor ? `${procedureColor}10` : '#faf5ff',
                                border: `1px solid ${procedureColor ? `${procedureColor}25` : '#f3e8ff'}`,
                              }}
                            >
                              <Stack direction="row" spacing={0.75} alignItems="center">
                                <MedicalServicesIcon
                                  sx={{ fontSize: 13, color: procedureColor || '#8b5cf6' }}
                                />
                                <Typography
                                  variant="caption"
                                  fontWeight={600}
                                  sx={{ fontSize: 11, color: procedureColor || '#6d28d9', flex: 1 }}
                                  noWrap
                                >
                                  {apt.procedure_code && (
                                    <Box
                                      component="span"
                                      sx={{ fontWeight: 500, opacity: 0.7, mr: 0.5 }}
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
                          )}

                          {/* Same actions as the Appointments page — see
                              AppointmentActions. */}
                          <Box sx={{ mt: 1, pl: 6.5 }}>
                            <AppointmentActions
                              appointment={apt}
                              patient={patient}
                              dense
                              onRemind={(a, p) => setRemindTarget({ appointment: a, patient: p })}
                              onStatusChange={handleQuickStatusChange}
                              onCheckIn={handleCheckIn}
                              onBookFollowUp={(a) =>
                                navigate('/appointments', {
                                  state: { bookFollowUpFor: a.patient_id },
                                })
                              }
                              onEdit={(a) =>
                                navigate('/appointments', { state: { editAppointment: a } })
                              }
                            />
                          </Box>
                        </Box>
                      );
                    })}
                  </Stack>
                )}
              </CardContent>
            </Card>
          </motion.div>
        </Grid>
        <Grid size={{ xs: 12, md: 5 }}>
          <motion.div variants={itemVariants} style={{ height: '100%' }}>
            <ActivityFeed activities={recentActivities} maxItems={8} />
          </motion.div>
        </Grid>
      </Grid>

      <RemindDialog
        open={Boolean(remindTarget)}
        onClose={() => setRemindTarget(null)}
        appointment={remindTarget?.appointment}
        patient={remindTarget?.patient}
      />

      <ConfirmDialog
        open={statusConfirm.open}
        title={
          statusConfirm.newStatus === 'completed' ? 'Mark as Completed?' : 'Cancel Appointment?'
        }
        message={
          statusConfirm.newStatus === 'completed'
            ? `Mark ${statusConfirm.apt?.patient_name || 'this appointment'} as completed?`
            : `Cancel the appointment for ${statusConfirm.apt?.patient_name || 'this patient'}?`
        }
        variant={statusConfirm.newStatus === 'cancelled' ? 'warning' : 'question'}
        confirmLabel={
          statusConfirm.newStatus === 'completed' ? 'Mark Complete' : 'Cancel Appointment'
        }
        onConfirm={confirmStatusChange}
        onCancel={() => setStatusConfirm({ open: false, apt: null, newStatus: null })}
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
    </motion.div>
  );
}

export default Dashboard;
