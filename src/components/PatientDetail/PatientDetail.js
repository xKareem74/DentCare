import React, { useEffect, useState } from 'react';
import {
  Alert,
  Avatar,
  Badge,
  Box,
  Button,
  Chip,
  IconButton,
  Paper,
  Snackbar,
  Stack,
  Tab,
  Tabs,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { useParams, useNavigate } from 'react-router-dom';
import { format, parseISO, isValid, differenceInYears } from 'date-fns';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import CameraAltIcon from '@mui/icons-material/CameraAlt';
import CakeIcon from '@mui/icons-material/Cake';
import PhoneIcon from '@mui/icons-material/Phone';
import EmailIcon from '@mui/icons-material/Email';
import EventIcon from '@mui/icons-material/Event';
import PersonIcon from '@mui/icons-material/Person';
import TimelineIcon from '@mui/icons-material/Timeline';
import GridViewIcon from '@mui/icons-material/GridView';
import MedicalServicesIcon from '@mui/icons-material/MedicalServices';
import ScienceIcon from '@mui/icons-material/Science';
import MedicationIcon from '@mui/icons-material/Medication';
import ReceiptIcon from '@mui/icons-material/Receipt';
import ImageIcon from '@mui/icons-material/Image';
import StickyNote2Icon from '@mui/icons-material/StickyNote2';
import GestureIcon from '@mui/icons-material/Gesture';
import AssignmentIcon from '@mui/icons-material/Assignment';
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive';
import { motion } from 'framer-motion';
import {
  getPatientByIdAsync,
  archivePatient,
  getAppointmentsByPatientAsync,
  getPendingReminderCountAsync,
  reportReadFailure,
} from '../../services/database';
import QuickActions from './QuickActions';
import MedicalAlertBanner from '../Common/MedicalAlertBanner';
import PatientConsent from './PatientConsent';
import PatientInfo from './PatientInfo';
import DentalChart from './DentalChart';
import TreatmentPlan from './TreatmentPlan';
import Prescriptions from './Prescriptions';
import Billing from './Billing';
import PatientImages from './PatientImages';
import PatientNotes from './PatientNotes';
import PatientInstructions from './PatientInstructions';
import PatientReminders from './PatientReminders';
import PatientLabRequests from './PatientLabRequests';
import AppointmentsHistory from './AppointmentsHistory';
import Timeline from './Timeline';
import ConfirmDialog from '../Common/ConfirmDialog';
import { useAuth } from '../../contexts/AuthContext';
import { formatCurrency } from '../../utils/currency';
import {
  getTemplateForProcedureCategory,
  getCategoryFromProcedureCode,
} from '../../data/instructionTemplates';

const tabItems = [
  { label: 'Overview', shortLabel: 'Overview', value: 'info', icon: <PersonIcon /> },
  { label: 'Timeline', shortLabel: 'Timeline', value: 'timeline', icon: <TimelineIcon /> },
  { label: 'Dental Chart', shortLabel: 'Chart', value: 'chart', icon: <GridViewIcon /> },
  { label: 'Treatments', shortLabel: 'Treat.', value: 'treatments', icon: <MedicalServicesIcon /> },
  { label: 'Appointments', shortLabel: 'Appts', value: 'appointments', icon: <EventIcon /> },
  { label: 'Lab Requests', shortLabel: 'Labs', value: 'lab', icon: <ScienceIcon /> },
  { label: 'Prescriptions', shortLabel: 'Rx', value: 'prescriptions', icon: <MedicationIcon /> },
  { label: 'Billing', shortLabel: 'Billing', value: 'billing', icon: <ReceiptIcon /> },
  { label: 'Images', shortLabel: 'Images', value: 'images', icon: <ImageIcon /> },
  { label: 'Notes', shortLabel: 'Notes', value: 'notes', icon: <StickyNote2Icon /> },
  { label: 'Consent', shortLabel: 'Consent', value: 'consent', icon: <GestureIcon /> },
  {
    label: 'Instructions',
    shortLabel: 'Instruct.',
    value: 'instructions',
    icon: <AssignmentIcon />,
  },
  {
    label: 'Reminders',
    shortLabel: 'Remind.',
    value: 'reminders',
    icon: <NotificationsActiveIcon />,
  },
];

// Generate consistent color based on name
const avatarColors = [
  { bg: '#0ea5e9', shadow: 'rgba(14, 165, 233, 0.4)' },
  { bg: '#8b5cf6', shadow: 'rgba(139, 92, 246, 0.4)' },
  { bg: '#10b981', shadow: 'rgba(16, 185, 129, 0.4)' },
  { bg: '#f59e0b', shadow: 'rgba(245, 158, 11, 0.4)' },
  { bg: '#ec4899', shadow: 'rgba(236, 72, 153, 0.4)' },
  { bg: '#14b8a6', shadow: 'rgba(20, 184, 166, 0.4)' },
];

const getAvatarColor = (name) => {
  const index = name ? name.charCodeAt(0) % avatarColors.length : 0;
  return avatarColors[index];
};

function PatientDetail() {
  const { patientId } = useParams();
  const navigate = useNavigate();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const { hasPermission } = useAuth();
  const canDeletePatient = hasPermission('delete_patient');
  const [tab, setTab] = useState('info');
  const [patient, setPatient] = useState(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const [avatarDataUrl, setAvatarDataUrl] = useState(null);
  const [avatarHover, setAvatarHover] = useState(false);
  const [suggestedInstructionId, setSuggestedInstructionId] = useState(null);
  const [noteTrigger, setNoteTrigger] = useState({ procedureCode: null, seq: 0 });
  const [pendingReminderCount, setPendingReminderCount] = useState(0);

  // Reads from the database rather than the renderer's in-memory copy, which
  // only held rows the patient list happened to have loaded — so opening a
  // patient directly could find nothing.
  const loadPatient = async () => {
    const p = await getPatientByIdAsync(patientId);
    setPatient(p);
    return p;
  };

  const loadAvatar = async (p) => {
    const pt = p || patient;
    if (!pt?.avatar_path) {
      setAvatarDataUrl(null);
      return;
    }
    try {
      const dataUrl = await window.electronAPI?.avatar?.get?.(pt.avatar_path);
      setAvatarDataUrl(dataUrl || null);
    } catch {
      setAvatarDataUrl(null);
    }
  };

  useEffect(() => {
    (async () => {
      const p = await loadPatient();
      loadAvatar(p);

      // Auto-suggest an instruction based on the most recent completed
      // appointment in the last 7 days.
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
      const cutoff = sevenDaysAgo.toISOString().split('T')[0];
      const apts = (await getAppointmentsByPatientAsync(patientId)) || [];
      const recent = apts
        .filter((a) => a.status === 'completed' && a.appointment_date >= cutoff && a.procedure_code)
        .sort((a, b) => b.appointment_date.localeCompare(a.appointment_date));
      if (recent.length > 0) {
        const category = getCategoryFromProcedureCode(recent[0].procedure_code);
        const tpl = getTemplateForProcedureCategory(category);
        setSuggestedInstructionId(tpl?.id || null);
      }
    })();

    getPendingReminderCountAsync()
      .then((count) => setPendingReminderCount(count || 0))
      .catch((e) => reportReadFailure('getPendingReminderCount', e));
  }, [patientId]);

  const handlePickAvatar = async () => {
    try {
      const dataUrl = await window.electronAPI?.avatar?.pick?.(patientId);
      if (dataUrl) {
        setAvatarDataUrl(dataUrl);
        await loadPatient(); // refresh patient record
        setSnackbar({ open: true, message: 'Photo updated', severity: 'success' });
      }
    } catch {
      /* silent */
    }
  };

  const handleRemoveAvatar = async (e) => {
    e.stopPropagation();
    try {
      await window.electronAPI?.avatar?.remove?.(patientId, patient?.avatar_path);
      setAvatarDataUrl(null);
      await loadPatient();
      setSnackbar({ open: true, message: 'Photo removed', severity: 'info' });
    } catch {
      /* silent */
    }
  };

  const handleDelete = async () => {
    // Archives rather than deletes; the records are kept.
    await archivePatient(patientId);
    navigate('/patients');
  };

  const handleAddNoteForProcedure = (procedureCode) => {
    setTab('notes');
    setNoteTrigger((prev) => ({ procedureCode, seq: prev.seq + 1 }));
  };

  const handleQuickAction = (actionType, message) => {
    setSnackbar({ open: true, message, severity: 'success' });
    // Optionally navigate to relevant tab
    if (actionType === 'treatment') setTab('treatments');
    if (actionType === 'prescription') setTab('prescriptions');
    if (actionType === 'billing') setTab('billing');
    if (actionType === 'instructions') setTab('instructions');
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return null;
    try {
      const date = parseISO(dateStr);
      return isValid(date) ? format(date, 'MMM d, yyyy') : dateStr;
    } catch {
      return dateStr;
    }
  };

  const getAge = (dob) => {
    if (!dob) return null;
    try {
      const date = parseISO(dob);
      if (!isValid(date)) return null;
      return differenceInYears(new Date(), date);
    } catch {
      return null;
    }
  };

  if (!patient) {
    return (
      <Box sx={{ textAlign: 'center', py: 8 }}>
        <Typography variant="h6" color="text.secondary">
          Patient not found.
        </Typography>
        <Button onClick={() => navigate('/patients')} sx={{ mt: 2 }}>
          Back to Patients
        </Button>
      </Box>
    );
  }

  const patientName = `${patient.first_name} ${patient.last_name}`;
  const initials = `${patient.first_name?.[0] || ''}${patient.last_name?.[0] || ''}`.toUpperCase();
  const avatarColor = getAvatarColor(patient.first_name);
  const age = getAge(patient.dob);

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
      {/* Unified Header: Patient Info + Quick Actions + Tabs */}
      <Paper
        elevation={0}
        sx={{
          mb: 3,
          borderRadius: 4,
          overflow: 'hidden',
          boxShadow: '0 8px 32px rgba(99,102,241,0.12), 0 2px 8px rgba(0,0,0,0.06)',
        }}
      >
        {/* Header gradient area */}
        <Box
          sx={{
            px: { xs: 2.5, md: 3 },
            pt: { xs: 2.5, md: 3 },
            pb: { xs: 2, md: 2.5 },
            background: 'linear-gradient(135deg, #4F46E5 0%, #7C3AED 50%, #9333EA 100%)',
            color: 'white',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          {/* Decorative elements */}
          <Box
            sx={{
              position: 'absolute',
              right: -60,
              top: -60,
              width: 200,
              height: 200,
              borderRadius: '50%',
              background: 'rgba(255,255,255,0.06)',
            }}
          />
          <Box
            sx={{
              position: 'absolute',
              right: 60,
              bottom: -80,
              width: 160,
              height: 160,
              borderRadius: '50%',
              background: 'rgba(255,255,255,0.04)',
            }}
          />
          <Box
            sx={{
              position: 'absolute',
              left: -30,
              bottom: -40,
              width: 100,
              height: 100,
              borderRadius: '50%',
              background: 'rgba(255,255,255,0.03)',
            }}
          />

          <Stack
            direction={{ xs: 'column', md: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'stretch', md: 'flex-start' }}
            spacing={2}
            sx={{ position: 'relative' }}
          >
            {/* Left: Avatar + Name + Info */}
            <Stack direction="row" spacing={2.5} alignItems="center">
              <Box
                sx={{ position: 'relative', cursor: 'pointer' }}
                onMouseEnter={() => setAvatarHover(true)}
                onMouseLeave={() => setAvatarHover(false)}
                onClick={handlePickAvatar}
              >
                <Avatar
                  src={avatarDataUrl || undefined}
                  sx={{
                    width: 64,
                    height: 64,
                    bgcolor: avatarColor.bg,
                    fontSize: 22,
                    fontWeight: 800,
                    border: '3px solid rgba(255,255,255,0.3)',
                    boxShadow: `0 4px 14px ${avatarColor.shadow}`,
                    letterSpacing: '0.02em',
                  }}
                >
                  {!avatarDataUrl && initials}
                </Avatar>
                {/* Camera overlay on hover */}
                <Box
                  sx={{
                    position: 'absolute',
                    inset: 0,
                    borderRadius: '50%',
                    bgcolor: 'rgba(0,0,0,0.45)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: avatarHover ? 1 : 0,
                    transition: 'opacity 0.15s',
                    border: '3px solid rgba(255,255,255,0.3)',
                  }}
                >
                  <CameraAltIcon sx={{ fontSize: 22, color: 'white' }} />
                </Box>
                {/* Remove photo button when photo exists */}
                {avatarDataUrl && avatarHover && (
                  <Tooltip title="Remove photo">
                    <Box
                      onClick={handleRemoveAvatar}
                      sx={{
                        position: 'absolute',
                        top: -6,
                        right: -6,
                        width: 18,
                        height: 18,
                        borderRadius: '50%',
                        bgcolor: 'error.main',
                        border: '2px solid white',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        zIndex: 2,
                        '&:hover': { bgcolor: 'error.dark' },
                      }}
                    >
                      <Typography
                        sx={{ color: 'white', fontSize: 10, lineHeight: 1, fontWeight: 800 }}
                      >
                        ✕
                      </Typography>
                    </Box>
                  </Tooltip>
                )}
                {/* Online dot (only when no hover) */}
                {!avatarHover && (
                  <Box
                    sx={{
                      position: 'absolute',
                      bottom: -2,
                      right: -2,
                      width: 18,
                      height: 18,
                      borderRadius: '50%',
                      bgcolor: 'success.main',
                      border: '2.5px solid white',
                      boxShadow: '0 1px 4px rgba(0,0,0,0.2)',
                    }}
                  />
                )}
              </Box>
              <Box>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Typography
                    variant="h5"
                    fontWeight={800}
                    sx={{ letterSpacing: '-0.02em', lineHeight: 1.2 }}
                  >
                    {patientName}
                  </Typography>
                  {patient.patient_code && (
                    <Chip
                      label={patient.patient_code}
                      size="small"
                      sx={{
                        height: 22,
                        fontSize: 10,
                        fontWeight: 700,
                        bgcolor: 'rgba(255,255,255,0.15)',
                        color: 'rgba(255,255,255,0.9)',
                        backdropFilter: 'blur(4px)',
                        letterSpacing: '0.03em',
                      }}
                    />
                  )}
                </Stack>
                <Stack direction="row" spacing={0.75} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
                  {age !== null && (
                    <Box
                      sx={{
                        bgcolor: 'rgba(255,255,255,0.12)',
                        borderRadius: 1.5,
                        px: 1.25,
                        py: 0.4,
                        backdropFilter: 'blur(4px)',
                      }}
                    >
                      <Stack direction="row" spacing={0.5} alignItems="center">
                        <CakeIcon sx={{ fontSize: 13, opacity: 0.85 }} />
                        <Typography variant="body2" fontSize={12} fontWeight={500}>
                          {age} yrs
                        </Typography>
                      </Stack>
                    </Box>
                  )}
                  {patient.phone && (
                    <Box
                      sx={{
                        bgcolor: 'rgba(255,255,255,0.12)',
                        borderRadius: 1.5,
                        px: 1.25,
                        py: 0.4,
                        backdropFilter: 'blur(4px)',
                      }}
                    >
                      <Stack direction="row" spacing={0.5} alignItems="center">
                        <PhoneIcon sx={{ fontSize: 13, opacity: 0.85 }} />
                        <Typography variant="body2" fontSize={12} fontWeight={500}>
                          {patient.phone}
                        </Typography>
                      </Stack>
                    </Box>
                  )}
                  {patient.email && (
                    <Box
                      sx={{
                        bgcolor: 'rgba(255,255,255,0.12)',
                        borderRadius: 1.5,
                        px: 1.25,
                        py: 0.4,
                        backdropFilter: 'blur(4px)',
                      }}
                    >
                      <Stack direction="row" spacing={0.5} alignItems="center">
                        <EmailIcon sx={{ fontSize: 13, opacity: 0.85 }} />
                        <Typography variant="body2" fontSize={12} fontWeight={500}>
                          {patient.email}
                        </Typography>
                      </Stack>
                    </Box>
                  )}
                </Stack>
              </Box>
            </Stack>

            {/* Right: Status chips + Actions */}
            <Stack
              direction="row"
              spacing={1}
              alignItems="center"
              flexWrap="wrap"
              useFlexGap
              sx={{ flexShrink: 0 }}
            >
              {patient.last_visit && (
                <Box
                  sx={{
                    bgcolor: 'rgba(255,255,255,0.1)',
                    borderRadius: 2,
                    px: 1.5,
                    py: 0.75,
                    backdropFilter: 'blur(4px)',
                    border: '1px solid rgba(255,255,255,0.1)',
                  }}
                >
                  <Typography
                    variant="caption"
                    sx={{
                      opacity: 0.7,
                      fontSize: 10,
                      fontWeight: 600,
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em',
                      display: 'block',
                      lineHeight: 1,
                    }}
                  >
                    Last Visit
                  </Typography>
                  <Typography variant="body2" fontWeight={600} fontSize={13} sx={{ mt: 0.25 }}>
                    {formatDate(patient.last_visit)}
                  </Typography>
                </Box>
              )}
              {patient.outstanding_balance > 0 && (
                <Chip
                  label={`${formatCurrency(patient.outstanding_balance)} due`}
                  size="small"
                  sx={{
                    height: 28,
                    bgcolor: 'warning.softBorder',
                    color: 'warning.dark',
                    fontWeight: 700,
                    fontSize: 12,
                    border: '1px solid #fde68a',
                  }}
                />
              )}
              {canDeletePatient && (
                <Tooltip title="Archive Patient" arrow>
                  <IconButton
                    onClick={() => setDeleteDialogOpen(true)}
                    sx={{
                      width: 34,
                      height: 34,
                      color: 'rgba(255,255,255,0.7)',
                      bgcolor: 'rgba(255,255,255,0.08)',
                      transition: 'all 0.2s ease',
                      '&:hover': {
                        bgcolor: 'rgba(239,68,68,0.25)',
                        color: '#fca5a5',
                      },
                    }}
                  >
                    <DeleteOutlineIcon sx={{ fontSize: 18 }} />
                  </IconButton>
                </Tooltip>
              )}
            </Stack>
          </Stack>
        </Box>

        {/* Allergies and medical alerts, above the tabs so they are read before
            anything else on the record. */}
        <Box sx={{ px: { xs: 2, md: 3 }, pb: 2 }}>
          <MedicalAlertBanner patient={patient} />
        </Box>

        {/* SpeedDial FAB - fixed position */}
        <QuickActions patient={patient} onActionComplete={handleQuickAction} />

        {/* Tabs - clean white background with modern styling */}
        <Box
          sx={{
            bgcolor: 'background.paper',
            borderTop: '1px solid',
            borderColor: 'divider',
            px: 1,
          }}
        >
          <Tabs
            value={tab}
            onChange={(_, value) => setTab(value)}
            sx={{
              minHeight: 52,
              '& .MuiTabs-indicator': {
                height: 3,
                borderRadius: '3px 3px 0 0',
                background: 'linear-gradient(90deg, #6366f1, #8b5cf6)',
              },
              '& .MuiTabs-scrollButtons': {
                color: 'text.disabled',
                '&:hover': { color: 'primary.main' },
              },
              '& .MuiTabs-flexContainer': {
                gap: 0.25,
              },
            }}
            // Thirteen tabs do not fit at a laptop width. 'standard' does not
            // scroll — it overflows and clips — and `centered` overflowed it
            // equally at both ends, so the selected Overview tab was cut off
            // the left edge and Reminders off the right, with no way to reach
            // either. Scrollable keeps the selected tab in view and shows
            // arrows when there is more to see. centered is dropped because
            // MUI does not support it alongside scrollable.
            variant="scrollable"
            scrollButtons="auto"
            allowScrollButtonsMobile
          >
            {tabItems.map((item) => {
              const tabIcon =
                item.value === 'reminders' && pendingReminderCount > 0 ? (
                  <Badge
                    badgeContent={pendingReminderCount}
                    color="error"
                    sx={{ '& .MuiBadge-badge': { fontSize: 9, height: 14, minWidth: 14 } }}
                  >
                    {item.icon}
                  </Badge>
                ) : (
                  item.icon
                );
              return isMobile ? (
                <Tooltip key={item.value} title={item.label} arrow>
                  <Tab
                    value={item.value}
                    icon={tabIcon}
                    sx={{
                      fontWeight: 600,
                      fontSize: 12,
                      minHeight: 52,
                      minWidth: 'auto',
                      textTransform: 'none',
                      color: 'text.disabled',
                      py: 0,
                      px: 1.5,
                      borderRadius: 2,
                      mx: 0.25,
                      transition: 'all 0.2s ease',
                      '&.Mui-selected': {
                        color: 'primary.main',
                        bgcolor: 'primary.soft',
                      },
                      '&:hover': {
                        bgcolor: 'background.default',
                        color: 'text.secondary',
                      },
                      '& .MuiTab-iconWrapper': { fontSize: 20, mr: 0 },
                    }}
                  />
                </Tooltip>
              ) : (
                <Tab
                  key={item.value}
                  label={item.shortLabel}
                  value={item.value}
                  icon={tabIcon}
                  iconPosition="start"
                  sx={{
                    fontWeight: 600,
                    fontSize: 12.5,
                    minHeight: 52,
                    minWidth: 'auto',
                    textTransform: 'none',
                    color: 'text.disabled',
                    py: 0,
                    px: 1.75,
                    borderRadius: 2,
                    mx: 0.25,
                    transition: 'all 0.2s ease',
                    '&.Mui-selected': {
                      color: 'primary.main',
                      fontWeight: 700,
                      bgcolor: 'primary.soft',
                    },
                    '&:hover': {
                      bgcolor: 'background.default',
                      color: 'text.secondary',
                    },
                    '& .MuiTab-iconWrapper': { fontSize: 16, mr: 0.75 },
                  }}
                />
              );
            })}
          </Tabs>
        </Box>
      </Paper>

      {/* Tab Content */}
      <motion.div
        key={tab}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
      >
        {tab === 'info' && <PatientInfo patient={patient} onUpdated={setPatient} />}
        {tab === 'timeline' && <Timeline patientId={patient.id} />}
        {tab === 'chart' && <DentalChart patientId={patient.id} />}
        {tab === 'treatments' && (
          <TreatmentPlan
            patientId={patient.id}
            patientName={patientName}
            onAddNote={handleAddNoteForProcedure}
          />
        )}
        {tab === 'appointments' && (
          <AppointmentsHistory patientId={patient.id} onAddNote={handleAddNoteForProcedure} />
        )}
        {tab === 'lab' && <PatientLabRequests patientId={patient.id} patientName={patientName} />}
        {tab === 'prescriptions' && (
          <Prescriptions patientId={patient.id} patientName={patientName} patient={patient} />
        )}
        {tab === 'billing' && <Billing patientId={patient.id} patientName={patientName} />}
        {tab === 'images' && <PatientImages patientId={patient.id} />}
        {tab === 'notes' && <PatientNotes patientId={patient.id} noteTrigger={noteTrigger} />}
        {tab === 'consent' && (
          <PatientConsent patientId={patient.id} patientName={patientName} patient={patient} />
        )}
        {tab === 'instructions' && (
          <PatientInstructions
            patientId={patient.id}
            patient={patient}
            suggestedTemplateId={suggestedInstructionId}
          />
        )}
        {tab === 'reminders' && (
          <PatientReminders
            patientId={patient.id}
            patient={patient}
            onCountChange={setPendingReminderCount}
          />
        )}
      </motion.div>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={deleteDialogOpen}
        onClose={() => setDeleteDialogOpen(false)}
        onConfirm={handleDelete}
        title="Archive Patient"
        message={`Archive ${patientName}? They will be removed from your patient list, but their appointments, billing, treatment plans, prescriptions and images are all kept. You can restore them at any time from the Archived filter.`}
        confirmText="Archive"
        variant="warning"
      />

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
          sx={{ borderRadius: 2 }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </motion.div>
  );
}

export default PatientDetail;
