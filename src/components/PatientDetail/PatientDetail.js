import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  IconButton,
  Paper,
  Snackbar,
  Stack,
  Tab,
  Tabs,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import { useLocation, useParams, useNavigate } from 'react-router-dom';
import { format, parseISO, isValid, differenceInYears } from 'date-fns';
import ArchiveOutlinedIcon from '@mui/icons-material/ArchiveOutlined';
import { motion } from 'framer-motion';
import {
  getAppointmentsByPatientAsync,
  getPatientByIdAsync,
  archivePatient,
} from '../../services/database';
import { useDataSync } from '../../hooks/useDataSync';
import PageBar from '../Layout/PageBar';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import QuickActions from './QuickActions';
import MedicalAlertBanner from '../Common/MedicalAlertBanner';
import PatientOverview from './PatientOverview';
import FinishVisitDialog from '../Common/FinishVisitDialog';
import AppointmentEditor from '../Appointments/AppointmentEditor';
import DentalChart from './DentalChart';
import TreatmentPlan from './TreatmentPlan';
import Prescriptions from './Prescriptions';
import Billing from './Billing';
import PatientImages from './PatientImages';
import PatientNotes from './PatientNotes';
import PatientLabRequests from './PatientLabRequests';
import AppointmentsHistory from './AppointmentsHistory';
import Timeline from './Timeline';
import CallHistory from './CallHistory';
import ConsentForms from './ConsentForms';
import GumChart from './GumChart';
import Quotes from './Quotes';
import ConfirmDialog from '../Common/ConfirmDialog';
import { useAuth } from '../../contexts/AuthContext';
import { formatCurrency } from '../../utils/currency';

/**
 * Five places instead of ten.
 *
 * Ten tabs ran off the side of a tablet, and there they were icons with no
 * names. Related ones share a tab now, with a second row to choose between
 * them. The values are unchanged, so a screen that opens a patient on
 * 'notes' or 'treatments' still lands in the right place.
 */
const TAB_GROUPS = [
  { label: 'Overview', tabs: [{ value: 'info', label: 'Overview' }] },
  {
    label: 'Chart and treatment',
    tabs: [
      { value: 'chart', label: 'Tooth chart' },
      { value: 'gums', label: 'Gum chart' },
      { value: 'treatments', label: 'Treatment plan' },
      { value: 'quotes', label: 'Price quotes' },
    ],
  },
  {
    label: 'Visits',
    tabs: [
      { value: 'appointments', label: 'Appointments' },
      { value: 'timeline', label: 'Full history' },
      { value: 'calls', label: 'Calls' },
    ],
  },
  { label: 'Billing', tabs: [{ value: 'billing', label: 'Billing' }] },
  {
    label: 'Files and notes',
    tabs: [
      { value: 'notes', label: 'Notes' },
      { value: 'images', label: 'Photos and X-rays' },
      { value: 'prescriptions', label: 'Prescriptions' },
      { value: 'lab', label: 'Lab requests' },
      { value: 'consent', label: 'Consent forms' },
    ],
  },
];

const groupOf = (tab) => TAB_GROUPS.find((g) => g.tabs.some((t) => t.value === tab));

/** The tabs another screen may ask to open the patient on. */
const TAB_VALUES = new Set(TAB_GROUPS.flatMap((g) => g.tabs.map((t) => t.value)));

const to12h = (time) => {
  const [h, m] = String(time || '')
    .split(':')
    .map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return time || '';
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
};

const todayStr = () => format(new Date(), 'yyyy-MM-dd');

/** A label over a value, in the strip that stays above every tab. */
function Fact({ label, children, alert = false, onClick }) {
  return (
    <Box
      component={onClick ? 'button' : 'div'}
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      sx={{
        p: 0,
        border: 0,
        bgcolor: 'transparent',
        font: 'inherit',
        textAlign: 'left',
        color: 'inherit',
        cursor: onClick ? 'pointer' : 'default',
      }}
    >
      <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>{label}</Typography>
      <Typography
        sx={{ fontSize: 16, fontWeight: 600, color: alert ? 'error.main' : 'text.primary' }}
      >
        {children}
      </Typography>
    </Box>
  );
}

function PatientDetail() {
  const { patientId } = useParams();
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const canDeletePatient = hasPermission('delete_patient');
  // Overview unless the screen that sent you here asked for something else.
  // Clicking an unpaid bill in Billing used to open this patient on Overview,
  // leaving you to find the Billing tab yourself — the answer was one click
  // further away than the question.
  const location = useLocation();
  const [tab, setTab] = useState(() =>
    TAB_VALUES.has(location.state?.tab) ? location.state.tab : 'info'
  );
  const [patient, setPatient] = useState(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const [noteTrigger, setNoteTrigger] = useState({ procedureCode: null, seq: 0 });

  // Reads from the database rather than the renderer's in-memory copy, which
  // only held rows the patient list happened to have loaded — so opening a
  // patient directly could find nothing.
  const loadPatient = async () => {
    const p = await getPatientByIdAsync(patientId);
    setPatient(p);
    return p;
  };

  useEffect(() => {
    loadPatient();
  }, [patientId]);

  // Kept apart from `patient` on purpose: this is re-read whenever anything
  // changes, and handing the Overview form a new patient object while someone
  // is typing in it would throw their edit away.
  const [summary, setSummary] = useState({ balance: 0, lastVisit: null, next: null, here: null });
  const [finishing, setFinishing] = useState(null);
  const [booking, setBooking] = useState(null);
  const loadSummary = useCallback(async () => {
    const [fresh, visits] = await Promise.all([
      getPatientByIdAsync(patientId),
      getAppointmentsByPatientAsync(patientId),
    ]);
    const today = todayStr();
    const next = (visits || [])
      .filter((v) => v.status === 'scheduled' && !v.seated_at && v.appointment_date >= today)
      .sort((a, b) =>
        `${a.appointment_date} ${a.appointment_time}`.localeCompare(
          `${b.appointment_date} ${b.appointment_time}`
        )
      )[0];
    setSummary({
      balance: Number(fresh?.outstanding_balance) || 0,
      lastVisit: fresh?.last_visit || null,
      next: next || null,
      // In the clinic now, so the visit can be ended from here.
      here:
        (visits || []).find(
          (v) =>
            v.status === 'scheduled' &&
            v.appointment_date === today &&
            (v.checked_in_at || v.seated_at)
        ) || null,
    });
  }, [patientId]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary, tab]);
  useDataSync(loadSummary);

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
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return null;
    try {
      const date = parseISO(dateStr);
      return isValid(date) ? format(date, 'dd/MM/yyyy') : dateStr;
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
  const age = getAge(patient.dob);
  const group = groupOf(tab);

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
      <PageBar
        title={patientName}
        before={
          <Tooltip title="Back to patients">
            <IconButton
              aria-label="Back to patients"
              edge="start"
              onClick={() => navigate('/patients')}
            >
              <ChevronLeftIcon />
            </IconButton>
          </Tooltip>
        }
        subtitle={[
          age !== null ? `${age} years` : '',
          patient.phone,
          patient.email,
          patient.patient_code,
        ]
          .filter(Boolean)
          .join(', ')}
      >
        {summary.here && (
          <Button variant="contained" onClick={() => setFinishing(summary.here)}>
            Finish visit
          </Button>
        )}
        <QuickActions patient={patient} onActionComplete={handleQuickAction} />
        {canDeletePatient && (
          <Tooltip title="Archive patient">
            <IconButton aria-label="Archive patient" onClick={() => setDeleteDialogOpen(true)}>
              <ArchiveOutlinedIcon />
            </IconButton>
          </Tooltip>
        )}
      </PageBar>

      {/* What must be seen whatever tab is open: allergies, money, visits. */}
      <Paper
        elevation={0}
        sx={{ mb: 3, border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}
      >
        <Box sx={{ px: { xs: 2, md: 3 }, pt: 2 }}>
          <MedicalAlertBanner patient={patient} dense sx={{ mb: 2 }} />
          <Stack direction="row" flexWrap="wrap" sx={{ columnGap: 6, rowGap: 1.5 }}>
            <Fact label="Owes" alert={summary.balance > 0} onClick={() => setTab('billing')}>
              {summary.balance > 0 ? formatCurrency(summary.balance) : 'Nothing'}
            </Fact>
            <Fact label="Last visit">{formatDate(summary.lastVisit) || 'None yet'}</Fact>
            <Fact label="Next visit">
              {summary.next
                ? `${format(parseISO(summary.next.appointment_date), 'EEE d MMM')}, ${to12h(summary.next.appointment_time)}`
                : 'Not booked'}
            </Fact>
            {summary.next?.provider_name && (
              <Fact label="Dentist">{summary.next.provider_name}</Fact>
            )}
          </Stack>
        </Box>
        <Tabs
          value={group.label}
          onChange={(_, label) => setTab(TAB_GROUPS.find((g) => g.label === label).tabs[0].value)}
          variant="scrollable"
          scrollButtons="auto"
          allowScrollButtonsMobile
          sx={{ mt: 1, px: { xs: 0.5, md: 1.5 } }}
        >
          {TAB_GROUPS.map((g) => (
            <Tab
              key={g.label}
              value={g.label}
              label={g.label}
              sx={{ fontSize: 15, fontWeight: 600, minWidth: 0, px: 1.5 }}
            />
          ))}
        </Tabs>
      </Paper>

      {group.tabs.length > 1 && (
        <ToggleButtonGroup
          exclusive
          size="small"
          value={tab}
          onChange={(_, value) => value && setTab(value)}
          aria-label={group.label}
          sx={{ mb: 2.5, flexWrap: 'wrap', bgcolor: 'background.paper' }}
        >
          {group.tabs.map((t) => (
            <ToggleButton key={t.value} value={t.value} sx={{ px: 2 }}>
              {t.label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      )}

      {/* Tab Content */}
      <motion.div
        key={tab}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
      >
        {tab === 'info' && (
          <PatientOverview
            patient={patient}
            next={summary.next}
            onUpdated={setPatient}
            onOpenTab={setTab}
            onBook={() => setBooking({ patient_id: patient.id })}
          />
        )}
        {tab === 'timeline' && <Timeline patientId={patient.id} />}
        {tab === 'chart' && <DentalChart patientId={patient.id} patient={patient} />}
        {tab === 'gums' && <GumChart key={patient.id} patientId={patient.id} />}
        {tab === 'quotes' && <Quotes patient={patient} onOpenTab={setTab} />}
        {tab === 'calls' && <CallHistory patientId={patient.id} />}
        {tab === 'consent' && <ConsentForms patient={patient} />}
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
        {tab === 'images' && <PatientImages patientId={patient.id} patientName={patientName} />}
        {tab === 'notes' && <PatientNotes patientId={patient.id} noteTrigger={noteTrigger} />}
      </motion.div>

      <FinishVisitDialog
        open={Boolean(finishing)}
        appointment={finishing}
        patientName={patientName}
        onClose={() => setFinishing(null)}
        onCompleted={() =>
          setSnackbar({ open: true, message: 'Visit finished', severity: 'success' })
        }
      />

      {booking && (
        <AppointmentEditor
          open
          appointment={booking}
          onClose={() => setBooking(null)}
          onSave={() => {
            setBooking(null);
            loadSummary();
            setSnackbar({ open: true, message: 'Appointment booked', severity: 'success' });
          }}
        />
      )}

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
