import React, { useCallback, useEffect, useState } from 'react';
import {
  Avatar,
  Box,
  Button,
  Chip,
  IconButton,
  Paper,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import EventSeatIcon from '@mui/icons-material/EventSeat';
import HowToRegIcon from '@mui/icons-material/HowToReg';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import UndoIcon from '@mui/icons-material/Undo';
import ScheduleIcon from '@mui/icons-material/Schedule';
import MeetingRoomIcon from '@mui/icons-material/MeetingRoom';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { gradients } from '../../theme';
import { parseAlertList } from '../Common/MedicalAlertBanner';
import EmptyState from '../Common/EmptyState';
import CompleteAppointmentDialog from '../Common/CompleteAppointmentDialog';
import { getWaitingRoomAsync, setAppointmentArrivalAsync } from '../../services/database';
import { useDataSync } from '../../hooks/useDataSync';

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
  {
    key: 'expected',
    label: 'Expected',
    caption: 'Booked for today, not arrived yet',
    palette: 'info',
    icon: <ScheduleIcon />,
  },
  {
    key: 'waiting',
    label: 'Waiting',
    caption: 'Arrived, waiting to be seen',
    palette: 'warning',
    icon: <MeetingRoomIcon />,
  },
  {
    key: 'seated',
    label: 'In chair',
    caption: 'Currently being treated',
    palette: 'success',
    icon: <EventSeatIcon />,
  },
];

function WaitingRoom() {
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
  }, [load]);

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

  const renderCard = (apt, columnKey) => {
    const allergies = parseAlertList(apt.allergies);
    const alerts = parseAlertList(apt.medical_alerts);
    const waited = minutesSince(apt.checked_in_at, now);
    const seatedFor = minutesSince(apt.seated_at, now);
    const overdue = columnKey === 'waiting' && waited >= LONG_WAIT_MINUTES;
    const name = `${apt.first_name || ''} ${apt.last_name || ''}`.trim() || 'Unknown patient';
    const initials = `${apt.first_name?.[0] || ''}${apt.last_name?.[0] || ''}`.toUpperCase() || '?';
    const subtitle = [
      to12h(apt.appointment_time),
      apt.procedure_name || apt.type,
      apt.provider_name,
    ]
      .filter(Boolean)
      .join(' · ');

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
            p: 1.5,
            mb: 1.25,
            borderRadius: 2,
            border: '1px solid',
            borderColor: overdue ? 'error.main' : 'divider',
            bgcolor: overdue ? alpha(theme.palette.error.main, 0.06) : 'background.paper',
          }}
        >
          <Stack direction="row" spacing={1.25} alignItems="flex-start">
            <Avatar sx={{ width: 36, height: 36, bgcolor: 'primary.main', fontSize: 14 }}>
              {initials}
            </Avatar>
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography
                variant="subtitle2"
                sx={{ fontWeight: 700, cursor: 'pointer', '&:hover': { color: 'primary.main' } }}
                onClick={() => navigate(`/patients/${apt.patient_id}`)}
                noWrap
              >
                {name}
              </Typography>
              <Typography variant="caption" color="text.secondary" display="block" noWrap>
                {subtitle}
              </Typography>

              {(allergies.length > 0 || alerts.length > 0) && (
                <Tooltip title={[...allergies, ...alerts].join(', ')}>
                  <Chip
                    size="small"
                    icon={<WarningAmberIcon />}
                    label={allergies.length > 0 ? allergies.join(', ') : alerts.join(', ')}
                    sx={{
                      mt: 0.75,
                      maxWidth: '100%',
                      height: 22,
                      fontWeight: 700,
                      fontSize: 11,
                      bgcolor: alpha(theme.palette.error.main, 0.12),
                      color:
                        theme.palette.mode === 'dark'
                          ? theme.palette.error.light
                          : theme.palette.error.dark,
                    }}
                  />
                </Tooltip>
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

              <Stack direction="row" spacing={0.75} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
                {columnKey === 'expected' && (
                  <Button
                    size="small"
                    variant="contained"
                    startIcon={<HowToRegIcon />}
                    onClick={() => move(apt, 'waiting')}
                  >
                    Check in
                  </Button>
                )}
                {columnKey === 'waiting' && (
                  <>
                    <Button
                      size="small"
                      variant="contained"
                      color="success"
                      startIcon={<EventSeatIcon />}
                      onClick={() => move(apt, 'seated')}
                    >
                      Seat
                    </Button>
                    <Tooltip title="Undo check-in">
                      <IconButton size="small" onClick={() => move(apt, null)}>
                        <UndoIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </>
                )}
                {columnKey === 'seated' && (
                  <>
                    <Button
                      size="small"
                      variant="contained"
                      color="success"
                      startIcon={<CheckCircleIcon />}
                      onClick={() => setCompleteTarget(apt)}
                    >
                      Done
                    </Button>
                    <Tooltip title="Back to waiting">
                      <IconButton size="small" onClick={() => move(apt, 'waiting')}>
                        <UndoIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </>
                )}
              </Stack>
            </Box>
          </Stack>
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
      <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1400, mx: 'auto' }}>
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="center"
          flexWrap="wrap"
          useFlexGap
          sx={{ mb: 3, gap: 2 }}
        >
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box
              sx={{
                width: 40,
                height: 40,
                borderRadius: 2,
                background: gradients.primary,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
              }}
            >
              <MeetingRoomIcon />
            </Box>
            <Box>
              <Typography variant="h5" sx={{ fontWeight: 800, lineHeight: 1.2 }}>
                Waiting Room
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {new Date().toLocaleDateString(undefined, {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                })}
              </Typography>
            </Box>
          </Stack>

          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            {longestWait >= LONG_WAIT_MINUTES && (
              <Chip
                icon={<WarningAmberIcon />}
                label={`Longest wait ${formatWait(longestWait)}`}
                sx={{
                  fontWeight: 700,
                  bgcolor: alpha(theme.palette.error.main, 0.12),
                  color:
                    theme.palette.mode === 'dark'
                      ? theme.palette.error.light
                      : theme.palette.error.dark,
                }}
              />
            )}
            <Chip label={`${doneCount} done today`} variant="outlined" sx={{ fontWeight: 700 }} />
          </Stack>
        </Stack>

        {!loading && rows.length === 0 ? (
          <EmptyState
            type="appointments"
            title="Nothing booked today"
            subtitle="Bookings made for today show up here as soon as they exist."
            actionLabel="Go to appointments"
            onAction={() => navigate('/appointments')}
          />
        ) : (
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems="stretch">
            {COLUMNS.map((col) => {
              const items = grouped[col.key];
              return (
                <Paper
                  key={col.key}
                  elevation={0}
                  sx={{
                    flex: 1,
                    minWidth: 0,
                    p: 2,
                    borderRadius: 3,
                    border: '1px solid',
                    borderColor: 'divider',
                    bgcolor: alpha(
                      theme.palette[col.palette].main,
                      theme.palette.mode === 'dark' ? 0.08 : 0.04
                    ),
                  }}
                >
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
                    <Box sx={{ color: `${col.palette}.main`, display: 'flex' }}>{col.icon}</Box>
                    <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
                      {col.label}
                    </Typography>
                    <Chip
                      size="small"
                      label={items.length}
                      sx={{
                        fontWeight: 800,
                        bgcolor: alpha(theme.palette[col.palette].main, 0.18),
                        color:
                          theme.palette.mode === 'dark'
                            ? theme.palette[col.palette].light
                            : theme.palette[col.palette].dark,
                      }}
                    />
                  </Stack>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ mb: 1.5, display: 'block' }}
                  >
                    {col.caption}
                  </Typography>

                  <AnimatePresence initial={false}>
                    {items.map((apt) => renderCard(apt, col.key))}
                  </AnimatePresence>

                  {items.length === 0 && (
                    <Typography
                      variant="body2"
                      color="text.disabled"
                      sx={{ textAlign: 'center', py: 3 }}
                    >
                      Nobody here
                    </Typography>
                  )}
                </Paper>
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
