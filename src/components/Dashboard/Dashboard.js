import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  Checkbox,
  Menu,
  MenuItem,
  Snackbar,
  Stack,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import { Link, useNavigate } from 'react-router-dom';
import { addDays, format } from 'date-fns';
import { formatCurrency } from '../../utils/currency';
import {
  addContactLogAsync,
  getAllPendingRemindersAsync,
  getAppointmentsToConfirmAsync,
  getLowStockItemsAsync,
  getOverdueBillingPatientsAsync,
  getPaymentsInRangeAsync,
  getPendingBillingTotalAsync,
  getPendingLabRequestCountAsync,
  toggleAppointmentConfirmedAsync,
  updateAppointmentAsync,
  updateReminderStatus,
} from '../../services/database';
import { useDataSync } from '../../hooks/useDataSync';
import PageBar from '../Layout/PageBar';
import WaitingRoom from '../WaitingRoom/WaitingRoom';
import BackupNotice from './BackupNotice';
import SetupChecklist from './SetupChecklist';
import FinishVisitDialog from '../Common/FinishVisitDialog';
import ConfirmDialog from '../Common/ConfirmDialog';
import RemindDialog from '../Appointments/RemindDialog';

/**
 * Today, on one screen.
 *
 * The left side is the people: who is in the chair, who is waiting, who is
 * still to come. The right side is the work: calls to make for tomorrow,
 * reminders that are due, and the day's money. Those used to be four separate
 * pages, and the front desk spent the day moving between them.
 */

/** A read whose failure should dim one card, not empty the whole screen. */
const safely = (promise, fallback) => promise.then((v) => v ?? fallback).catch(() => fallback);

const dayStr = (date) => format(date, 'yyyy-MM-dd');

const to12h = (time) => {
  const [h, m] = String(time || '')
    .split(':')
    .map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return time || '';
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
};

const CALL_OUTCOMES = [
  ['confirmed', 'Confirmed'],
  ['no_answer', 'No answer'],
  ['left_message', 'Left a message'],
  ['reschedule', 'Wants to reschedule'],
];

// How many calls and reminders to list before pointing at the full page.
const LIST_LIMIT = 5;

function SideCard({ title, note, linkLabel, to, children }) {
  return (
    <Card component="section" sx={{ p: 2.25 }}>
      <Stack
        direction="row"
        justifyContent="space-between"
        alignItems="baseline"
        spacing={1.5}
        sx={{ mb: 1.25 }}
      >
        <Typography component="h2" sx={{ fontSize: 17, fontWeight: 600 }}>
          {title}
        </Typography>
        <SideLink to={to}>{linkLabel}</SideLink>
      </Stack>
      {note && (
        <Typography sx={{ mt: -0.75, mb: 1.5, fontSize: 13, color: 'text.secondary' }}>
          {note}
        </Typography>
      )}
      {children}
    </Card>
  );
}

function SideLink({ to, state, children }) {
  return (
    <Typography
      component={Link}
      to={to}
      state={state}
      sx={{
        fontSize: 14,
        fontWeight: 600,
        color: 'primary.onSoft',
        textDecoration: 'none',
        whiteSpace: 'nowrap',
        '&:hover': { textDecoration: 'underline' },
      }}
    >
      {children}
    </Typography>
  );
}

function MoneyRow({ label, amount, alert = false }) {
  return (
    <Stack
      direction="row"
      justifyContent="space-between"
      sx={{ py: 0.5, color: alert ? 'error.main' : 'text.primary' }}
    >
      <Typography sx={{ fontSize: 15 }}>{label}</Typography>
      <Typography sx={{ fontSize: 15, fontWeight: 600 }}>{formatCurrency(amount)}</Typography>
    </Stack>
  );
}

const Quiet = ({ children }) => (
  <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>{children}</Typography>
);

function Dashboard() {
  const navigate = useNavigate();
  const [day, setDay] = useState({ total: 0, done: 0, longestWait: 0 });
  const [calls, setCalls] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [money, setMoney] = useState({ collected: 0, owed: 0, overdue: 0, overduePatients: 0 });
  const [lowStock, setLowStock] = useState([]);
  const [labPending, setLabPending] = useState(0);
  const [callMenu, setCallMenu] = useState({ anchor: null, row: null });
  const [doneReminder, setDoneReminder] = useState(null);
  const [statusConfirm, setStatusConfirm] = useState({ open: false, apt: null, newStatus: null });
  const [completeTarget, setCompleteTarget] = useState(null);
  const [remindTarget, setRemindTarget] = useState(null);
  // Bumped after a change made here, so the board beside it reads again.
  const [refreshKey, setRefreshKey] = useState(0);

  const loadData = useCallback(async () => {
    const today = dayStr(new Date());
    // Asked for all at once: none of these depends on another.
    const [toConfirm, pending, payments, owed, overdue, stock, labs] = await Promise.all([
      safely(getAppointmentsToConfirmAsync(dayStr(addDays(new Date(), 1))), []),
      safely(getAllPendingRemindersAsync(), []),
      safely(getPaymentsInRangeAsync({ start: today, end: today }), []),
      safely(getPendingBillingTotalAsync(), 0),
      safely(getOverdueBillingPatientsAsync(30), { patientCount: 0, totalAmount: 0 }),
      safely(getLowStockItemsAsync(), []),
      safely(getPendingLabRequestCountAsync(), 0),
    ]);
    setCalls(toConfirm);
    setReminders(pending);
    setMoney({
      // Refunds are negative here, so this is what is actually in the till.
      collected: payments.reduce((sum, p) => sum + (Number(p.signed_amount) || 0), 0),
      owed,
      overdue: overdue.totalAmount,
      overduePatients: overdue.patientCount,
    });
    setLowStock(stock);
    setLabPending(labs);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);
  useDataSync(loadData);

  const reload = () => {
    loadData();
    setRefreshKey((k) => k + 1);
  };

  const handleQuickStatusChange = (apt, newStatus) => {
    if (newStatus === 'completed') setCompleteTarget(apt);
    else setStatusConfirm({ open: true, apt, newStatus });
  };

  const confirmStatusChange = async () => {
    const { apt, newStatus } = statusConfirm;
    setStatusConfirm({ open: false, apt: null, newStatus: null });
    try {
      await updateAppointmentAsync(apt.id, { ...apt, status: newStatus });
    } catch (e) {
      console.error('Failed to update status:', e);
    }
    reload();
  };

  const handleToggleConfirmed = async (apt) => {
    try {
      await toggleAppointmentConfirmedAsync(apt.id, apt.confirmed ? 0 : 1);
    } catch (e) {
      console.error('Failed to toggle confirmation:', e);
    }
    reload();
  };

  const logCall = async (outcome) => {
    const { row } = callMenu;
    setCallMenu({ anchor: null, row: null });
    try {
      await addContactLogAsync({
        patient_id: row.patient_id,
        appointment_id: row.id,
        channel: 'phone',
        outcome,
      });
    } catch (e) {
      console.error('Failed to log the call:', e);
    }
    loadData();
  };

  const finishReminder = async (reminder) => {
    setReminders((prev) => prev.filter((r) => r.id !== reminder.id));
    setDoneReminder(reminder);
    await updateReminderStatus(reminder.id, 'completed');
  };

  const undoReminder = async () => {
    const reminder = doneReminder;
    setDoneReminder(null);
    await updateReminderStatus(reminder.id, 'pending');
    loadData();
  };

  const today = dayStr(new Date());
  const callsLeft = calls.filter((row) => !row.confirmed);
  const dueReminders = reminders.filter((r) => r.due_date <= today);

  const subtitle = [
    `${day.total} appointment${day.total === 1 ? '' : 's'}, ${day.done} done`,
    day.longestWait >= 15 ? `longest wait ${day.longestWait} min` : '',
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <>
      <PageBar title={format(new Date(), 'EEEE d MMMM')} subtitle={subtitle}>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => navigate('/appointments', { state: { newAppointment: true } })}
        >
          New appointment
        </Button>
      </PageBar>

      {/* On a new install there is nothing to show below, and this says why and
          what to do about it. Removes itself once the clinic is set up. */}
      <SetupChecklist />
      <BackupNotice />

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) 340px' },
          gap: 4,
          alignItems: 'start',
        }}
      >
        <WaitingRoom
          refreshKey={refreshKey}
          onSummary={setDay}
          onRemind={(a, p) => setRemindTarget({ appointment: a, patient: p })}
          onStatusChange={handleQuickStatusChange}
          onToggleConfirmed={handleToggleConfirmed}
          onEdit={(a) => navigate('/appointments', { state: { editAppointment: a } })}
        />

        <Stack component="aside" spacing={2.5}>
          <SideCard
            title="Call to confirm"
            note={calls.length > 0 ? `Tomorrow, ${callsLeft.length} left of ${calls.length}` : ''}
            linkLabel="See all"
            to="/to-confirm"
          >
            {callsLeft.length === 0 ? (
              <Quiet>
                {calls.length > 0
                  ? 'Everyone tomorrow is confirmed.'
                  : 'Nothing is booked tomorrow.'}
              </Quiet>
            ) : (
              <Stack spacing={1.5}>
                {callsLeft.slice(0, LIST_LIMIT).map((row) => (
                  <Stack key={row.id} direction="row" spacing={1.5} alignItems="center">
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography
                        dir="auto"
                        sx={{ fontSize: 15, fontWeight: 600, textAlign: 'left' }}
                        noWrap
                      >
                        {row.patient_name}
                      </Typography>
                      <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>
                        {[to12h(row.appointment_time), row.phone || 'No phone number']
                          .filter(Boolean)
                          .join(', ')}
                      </Typography>
                      {row.attempts > 0 && (
                        <Typography sx={{ fontSize: 13, color: 'warning.main' }}>
                          Tried {row.attempts === 1 ? 'once' : `${row.attempts} times`}
                        </Typography>
                      )}
                    </Box>
                    <Button
                      variant="outlined"
                      aria-haspopup="menu"
                      aria-label={`Log call with ${row.patient_name}`}
                      onClick={(e) => setCallMenu({ anchor: e.currentTarget, row })}
                      sx={{ flexShrink: 0 }}
                    >
                      Log call
                    </Button>
                  </Stack>
                ))}
                {callsLeft.length > LIST_LIMIT && (
                  <Quiet>and {callsLeft.length - LIST_LIMIT} more</Quiet>
                )}
              </Stack>
            )}
          </SideCard>

          <SideCard title="Reminders" linkLabel="See all" to="/reminders">
            {dueReminders.length === 0 ? (
              <Quiet>Nothing is due today.</Quiet>
            ) : (
              <Stack spacing={0.75}>
                {dueReminders.slice(0, LIST_LIMIT).map((r) => (
                  <Stack
                    key={r.id}
                    component="label"
                    direction="row"
                    spacing={1}
                    alignItems="flex-start"
                    sx={{ cursor: 'pointer' }}
                  >
                    <Checkbox
                      checked={false}
                      onChange={() => finishReminder(r)}
                      sx={{ p: 0.5, ml: -0.5 }}
                    />
                    <Box sx={{ minWidth: 0, pt: 0.5 }}>
                      <Typography dir="auto" sx={{ fontSize: 15, textAlign: 'left' }}>
                        {r.title}
                      </Typography>
                      <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>
                        {r.first_name} {r.last_name}
                        {r.due_date < today && (
                          <Box component="span" sx={{ color: 'error.main', fontWeight: 600 }}>
                            , overdue
                          </Box>
                        )}
                      </Typography>
                    </Box>
                  </Stack>
                ))}
                {dueReminders.length > LIST_LIMIT && (
                  <Quiet>and {dueReminders.length - LIST_LIMIT} more</Quiet>
                )}
              </Stack>
            )}
            <Box sx={{ mt: 1.25 }}>
              <SideLink to="/reminders" state={{ add: true }}>
                Add a reminder
              </SideLink>
            </Box>
          </SideCard>

          <SideCard title="Money today" linkLabel="Open billing" to="/billing">
            <MoneyRow label="Collected today" amount={money.collected} />
            <MoneyRow label="Owed by all patients" amount={money.owed} />
            {money.overduePatients > 0 && (
              <MoneyRow
                alert
                label={`Overdue, ${money.overduePatients} patient${
                  money.overduePatients === 1 ? '' : 's'
                }`}
                amount={money.overdue}
              />
            )}
          </SideCard>

          {lowStock.length > 0 && (
            <SideCard title="Low stock" linkLabel="Open inventory" to="/inventory">
              <Quiet>
                {lowStock
                  .slice(0, 3)
                  .map((i) => i.name)
                  .join(', ')}
                {lowStock.length > 3 && ` and ${lowStock.length - 3} more`}
              </Quiet>
            </SideCard>
          )}
          {labPending > 0 && (
            <SideCard title="Lab" linkLabel="Open lab requests" to="/lab-requests">
              <Quiet>
                {labPending} request{labPending === 1 ? '' : 's'} not back yet
              </Quiet>
            </SideCard>
          )}
        </Stack>
      </Box>

      <Menu
        anchorEl={callMenu.anchor}
        open={Boolean(callMenu.anchor)}
        onClose={() => setCallMenu({ anchor: null, row: null })}
      >
        {CALL_OUTCOMES.map(([value, label]) => (
          <MenuItem key={value} onClick={() => logCall(value)}>
            {label}
          </MenuItem>
        ))}
      </Menu>

      <Snackbar
        open={Boolean(doneReminder)}
        autoHideDuration={6000}
        onClose={(_, reason) => reason !== 'clickaway' && setDoneReminder(null)}
      >
        <Alert
          severity="success"
          action={
            <Button color="inherit" size="small" onClick={undoReminder}>
              Undo
            </Button>
          }
        >
          Reminder done
        </Alert>
      </Snackbar>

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
        cancelText="Go back"
        confirmText={
          statusConfirm.newStatus === 'completed' ? 'Mark Complete' : 'Cancel Appointment'
        }
        onConfirm={confirmStatusChange}
        onClose={() => setStatusConfirm({ open: false, apt: null, newStatus: null })}
      />

      <FinishVisitDialog
        open={Boolean(completeTarget)}
        appointment={completeTarget}
        patientName={
          completeTarget
            ? `${completeTarget.first_name || ''} ${completeTarget.last_name || ''}`.trim()
            : ''
        }
        onClose={() => setCompleteTarget(null)}
        onCompleted={reload}
      />
    </>
  );
}

export default Dashboard;
