import React, { useCallback, useEffect, useState } from 'react';
import { Box, Button, IconButton, Paper, Stack, Tooltip, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import UndoIcon from '@mui/icons-material/Undo';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { parseAlertList } from '../Common/MedicalAlertBanner';
import EmptyState from '../Common/EmptyState';
import CompleteAppointmentDialog from '../Common/CompleteAppointmentDialog';
import { getWaitingRoomAsync, setAppointmentArrivalAsync } from '../../services/database';
import { useDataSync } from '../../hooks/useDataSync';
import AppointmentActions from '../Appointments/AppointmentActions';

/**
 * Who is here, right now.
 *
 * A booking used to go straight from 'scheduled' to 'completed', so between
 * those two points nothing on screen answered the two questions the front desk
 * is asked all day: has this patient arrived, and how long have they been
 * sitting there? Arrival is two timestamps on the appointment (checked_in_at,
 * seated_at), which is enough to sort today into three columns and run a wait
 * timer.
 */

const localDateStr = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Which column a booking belongs in, derived rather than stored — a stored
// stage would be a third thing to keep in step with the two timestamps.
const stageOf = (apt) => {
  if (apt.status === 'completed') return 'done';
  if (apt.seated_at) return 'seated';
  if (apt.checked_in_at) return 'waiting';
  return 'expected';
};

const minutesSince = (iso, now) => {
  if (!iso) return 0;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return 0;
  return Math.max(0, Math.round((now - then) / 60000));
};

const formatWait = (mins) => (mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h ${mins % 60}m`);

const to12h = (time24) => {
  if (!time24 || typeof time24 !== 'string' || !time24.includes(':')) return time24 || '';
  const [h, m] = time24.split(':').map(Number);
  if (Number.isNaN(h)) return time24;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m || 0).padStart(2, '0')} ${suffix}`;
};

// A wait this long should be visible from across the room.
const LONG_WAIT_MINUTES = 15;

const COLUMNS = [
  { key: 'seated', label: 'In chair', caption: 'Being treated now' },
  { key: 'waiting', label: 'Waiting', caption: 'Arrived, not seen yet' },
  { key: 'expected', label: 'Expected', caption: 'Still to arrive today' },
];

/**
 * Drawn by the Dashboard, which is where the front desk already is. It keeps
 * its own data and timers; `onSummary` tells the page above how the day is
 * going, and the remaining handlers fill each card's "More" menu.
 */
function WaitingRoom({
  onSummary,
  onRemind,
  onStatusChange,
  onToggleConfirmed,
  onEdit,
  refreshKey,
}) {
  const theme = useTheme();
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  // Wait timers have to tick without a database round trip.
  const [now, setNow] = useState(Date.now());

  const load = useCallback(async () => {
    const data = await getWaitingRoomAsync(localDateStr());
    setRows(data || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  useDataSync(load);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const move = async (apt, stage) => {
    const stamp = new Date().toISOString();
    // Optimistic: the front desk clicks these with a patient standing there.
    setRows((prev) =>
      prev.map((row) => {
        if (row.id !== apt.id) return row;
        if (stage === null) return { ...row, checked_in_at: null, seated_at: null };
        if (stage === 'waiting')
          return { ...row, checked_in_at: row.checked_in_at || stamp, seated_at: null };
        return { ...row, checked_in_at: row.checked_in_at || stamp, seated_at: stamp };
      })
    );
    try {
      await setAppointmentArrivalAsync(apt.id, stage);
    } catch {
      load(); // put the real state back
    }
  };

  // Completing goes through the shared dialog, which owns the status change,
  // the last_visit stamp and the optional charge — so the waiting room bills
  // on the same terms as every other route.
  const [completeTarget, setCompleteTarget] = useState(null);

  const grouped = COLUMNS.reduce((acc, col) => {
    acc[col.key] = rows.filter((row) => stageOf(row) === col.key);
    return acc;
  }, {});
  const doneCount = rows.filter((row) => stageOf(row) === 'done').length;

  const longestWait = grouped.waiting.reduce(
    (max, row) => Math.max(max, minutesSince(row.checked_in_at, now)),
    0
  );

  useEffect(() => {
    onSummary?.({ total: rows.length, done: doneCount, longestWait });
  }, [onSummary, rows.length, doneCount, longestWait]);

  const renderCard = (apt, columnKey) => {
    const allergies = parseAlertList(apt.allergies);
    const alerts = parseAlertList(apt.medical_alerts);
    const waited = minutesSince(apt.checked_in_at, now);
    const seatedFor = minutesSince(apt.seated_at, now);
    const overdue = columnKey === 'waiting' && waited >= LONG_WAIT_MINUTES;
    const name = `${apt.first_name || ''} ${apt.last_name || ''}`.trim() || 'Unknown patient';
    const subtitle = [apt.procedure_name || apt.type, apt.provider_name]
      .filter(Boolean)
      .join(' with ');

    return (
      <motion.div
        key={apt.id}
        layout
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97 }}
        transition={{ duration: 0.15 }}
      >
        <Paper
          elevation={0}
          sx={{
            p: 1.75,
            mb: 1.25,
            borderRadius: 3,
            border: '1px solid',
            borderColor: overdue ? 'error.main' : 'divider',
            bgcolor: overdue ? alpha(theme.palette.error.main, 0.06) : 'background.paper',
          }}
        >
          <Box>
            <Box>
              <Stack direction="row" spacing={1} justifyContent="space-between">
                <Typography
                  component={Link}
                  to={`/patients/${apt.patient_id}`}
                  dir="auto"
                  sx={{
                    fontSize: 16,
                    fontWeight: 600,
                    minWidth: 0,
                    overflowWrap: 'anywhere',
                    color: 'text.primary',
                    textDecoration: 'none',
                    '&:hover': { color: 'primary.onSoft', textDecoration: 'underline' },
                  }}
                >
                  {name}
                </Typography>
                <Typography sx={{ fontSize: 15, fontWeight: 600, whiteSpace: 'nowrap' }}>
                  {to12h(apt.appointment_time)}
                </Typography>
              </Stack>
              {subtitle && (
                <Typography sx={{ mt: 0.25, fontSize: 14 }} color="text.secondary">
                  {subtitle}
                </Typography>
              )}

              {(allergies.length > 0 || alerts.length > 0) && (
                <Stack
                  direction="row"
                  spacing={0.75}
                  sx={{
                    mt: 0.75,
                    color: theme.palette.mode === 'dark' ? 'error.light' : 'error.dark',
                  }}
                >
                  <WarningAmberIcon sx={{ fontSize: 18 }} />
                  <Typography sx={{ fontSize: 14, fontWeight: 600 }}>
                    {[...allergies.map((a) => `Allergy: ${a}`), ...alerts].join(', ')}
                  </Typography>
                </Stack>
              )}

              {columnKey === 'expected' && (
                <Typography
                  sx={{
                    mt: 0.5,
                    fontSize: 13,
                    color: apt.confirmed ? 'success.main' : 'text.secondary',
                  }}
                >
                  {apt.confirmed ? 'Confirmed' : 'Not confirmed yet'}
                </Typography>
              )}
              {columnKey === 'waiting' && (
                <Typography
                  variant="caption"
                  sx={{
                    display: 'block',
                    mt: 0.75,
                    fontWeight: 700,
                    color: overdue ? 'error.main' : 'text.secondary',
                  }}
                >
                  Waiting {formatWait(waited)}
                </Typography>
              )}
              {columnKey === 'seated' && (
                <Typography
                  variant="caption"
                  sx={{ display: 'block', mt: 0.75, fontWeight: 700, color: 'text.secondary' }}
                >
                  In chair {formatWait(seatedFor)}
                </Typography>
              )}

              <Stack direction="row" spacing={0.5} alignItems="center" sx={{ mt: 1.25 }}>
                {columnKey === 'expected' && (
                  <Button fullWidth variant="outlined" onClick={() => move(apt, 'waiting')}>
                    Check in
                  </Button>
                )}
                {columnKey === 'waiting' && (
                  <>
                    <Button fullWidth variant="outlined" onClick={() => move(apt, 'seated')}>
                      Seat patient
                    </Button>
                    <Tooltip title="Undo check-in">
                      <IconButton aria-label="Undo check-in" onClick={() => move(apt, null)}>
                        <UndoIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </>
                )}
                {columnKey === 'seated' && (
                  <>
                    <Button fullWidth variant="contained" onClick={() => setCompleteTarget(apt)}>
                      Finish visit
                    </Button>
                    <Tooltip title="Back to waiting">
                      <IconButton aria-label="Back to waiting" onClick={() => move(apt, 'waiting')}>
                        <UndoIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </>
                )}
                <AppointmentActions
                  menuOnly
                  appointment={apt}
                  patient={{ ...apt, id: apt.patient_id }}
                  onRemind={onRemind}
                  onStatusChange={onStatusChange}
                  onToggleConfirmed={onToggleConfirmed}
                  onEdit={onEdit}
                />
              </Stack>
            </Box>
          </Box>
        </Paper>
      </motion.div>
    );
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
    >
      <Box>
        {!loading && rows.length === 0 ? (
          <EmptyState
            type="appointments"
            title="Nothing booked today"
            description="Bookings made for today show up here as soon as they exist."
            actionLabel="Book an appointment"
            onAction={() => navigate('/appointments', { state: { newAppointment: true } })}
          />
        ) : (
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2.5} alignItems="flex-start">
            {COLUMNS.map((col) => {
              const items = grouped[col.key];
              return (
                <Box
                  key={col.key}
                  component="section"
                  sx={{ flex: 1, minWidth: 0, width: { xs: '100%', md: 'auto' } }}
                >
                  <Stack direction="row" spacing={1} alignItems="baseline">
                    <Typography component="h2" sx={{ fontSize: 17, fontWeight: 600 }}>
                      {col.label}
                    </Typography>
                    <Typography sx={{ fontSize: 17, color: 'text.secondary' }}>
                      {items.length}
                    </Typography>
                  </Stack>
                  <Typography color="text.secondary" sx={{ mt: 0.25, mb: 1.5, fontSize: 13 }}>
                    {col.caption}
                  </Typography>

                  <AnimatePresence initial={false}>
                    {items.map((apt) => renderCard(apt, col.key))}
                  </AnimatePresence>

                  {items.length === 0 && (
                    <Typography
                      color="text.secondary"
                      sx={{
                        py: 3,
                        fontSize: 14,
                        textAlign: 'center',
                        border: '1px dashed',
                        borderColor: 'border.control',
                        borderRadius: 3,
                      }}
                    >
                      Nobody here
                    </Typography>
                  )}
                </Box>
              );
            })}
          </Stack>
        )}

        <CompleteAppointmentDialog
          open={Boolean(completeTarget)}
          appointment={completeTarget}
          patientName={
            completeTarget
              ? `${completeTarget.first_name || ''} ${completeTarget.last_name || ''}`.trim()
              : ''
          }
          onClose={() => setCompleteTarget(null)}
          onCompleted={load}
        />
      </Box>
    </motion.div>
  );
}

export default WaitingRoom;
