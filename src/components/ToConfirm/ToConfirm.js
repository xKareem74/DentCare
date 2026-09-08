import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Avatar,
  Box,
  Collapse,
  Button,
  Chip,
  IconButton,
  Menu,
  MenuItem,
  Paper,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import HowToRegIcon from '@mui/icons-material/HowToReg';
import PhoneMissedIcon from '@mui/icons-material/PhoneMissed';
import MoreHorizIcon from '@mui/icons-material/MoreHoriz';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import CheckIcon from '@mui/icons-material/Check';
import HistoryIcon from '@mui/icons-material/History';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import PhoneIcon from '@mui/icons-material/Phone';
import { addDays, format, parseISO, isValid } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { gradients } from '../../theme';
import EmptyState from '../Common/EmptyState';
import RemindDialog from '../Appointments/RemindDialog';
import ProviderChip from '../Appointments/ProviderChip';
import {
  addContactLogAsync,
  getAppointmentsToConfirmAsync,
  getContactLogAsync,
  toggleAppointmentConfirmedAsync,
} from '../../services/database';
import { useDataSync } from '../../hooks/useDataSync';

/**
 * The day's chasing list.
 *
 * The clinic confirms bookings by phone and WhatsApp, by hand — there is no
 * cloud service behind this and nothing is sent automatically. So the app's job
 * is not to send: it is to put the work in one ordered list, hand over the
 * number without making anyone go and look it up, and remember what happened,
 * so the same patient is not rung twice and nobody is skipped on the assumption
 * a colleague did it.
 *
 * WhatsApp is the one channel the app can actually act on — it opens the chat
 * with the message written. A call it cannot place, so it shows the number
 * large enough to dial from and records the outcome afterwards.
 */

const localDateStr = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const OUTCOME_LABELS = {
  confirmed: 'Confirmed',
  no_answer: 'No answer',
  left_message: 'Left a message',
  reschedule: 'Wants to reschedule',
  sent: 'WhatsApp sent',
};

const CHANNEL_LABELS = { phone: 'Called', whatsapp: 'WhatsApp', other: 'Contacted' };

// "Called yesterday — no answer", in the words someone would actually use.
function describeAttempt(row) {
  if (!row?.last_outcome) return null;
  const channel = CHANNEL_LABELS[row.last_channel] || 'Contacted';
  const outcome = OUTCOME_LABELS[row.last_outcome] || row.last_outcome;
  const when = relativeDay(row.last_attempt_at);
  const by = row.last_attempt_by ? ` · ${row.last_attempt_by}` : '';
  // "WhatsApp sent" already says the channel; saying it twice reads badly.
  const text = row.last_outcome === 'sent' ? outcome : `${channel} — ${outcome.toLowerCase()}`;
  return `${text} ${when}${by}`;
}

function relativeDay(iso) {
  if (!iso) return '';
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return '';
  const days = Math.round(
    (new Date(localDateStr()).getTime() - new Date(localDateStr(then)).getTime()) / 86400000
  );
  if (days === 0) return `today ${format(then, 'HH:mm')}`;
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return format(then, 'd MMM');
}

function formatTime(time24) {
  if (!time24) return '';
  const [h, m] = time24.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour = h % 12 || 12;
  return `${hour}:${String(m || 0).padStart(2, '0')} ${suffix}`;
}

function ToConfirm() {
  const theme = useTheme();
  const navigate = useNavigate();

  const [when, setWhen] = useState('tomorrow');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [remindTarget, setRemindTarget] = useState(null);
  const [menu, setMenu] = useState({ anchor: null, row: null });
  const [copied, setCopied] = useState(null);
  const [historyFor, setHistoryFor] = useState(null);
  const [showConfirmed, setShowConfirmed] = useState(false);
  const [history, setHistory] = useState([]);

  const targetDate = useMemo(
    () => (when === 'today' ? localDateStr() : localDateStr(addDays(new Date(), 1))),
    [when]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setRows(await getAppointmentsToConfirmAsync(targetDate));
    setLoading(false);
  }, [targetDate]);

  useEffect(() => {
    load();
  }, [load]);
  useDataSync(load);

  const log = async (row, channel, outcome) => {
    // Confirming used to take the row off the list, which lost the desk its
    // view of the day halfway through working it and made an accidental
    // confirm impossible to see. Flip it in place instead; the confirmed ones
    // gather in their own section below.
    if (outcome === 'confirmed') {
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, confirmed: 1 } : r)));
    }
    try {
      await addContactLogAsync({
        patient_id: row.patient_id,
        appointment_id: row.id,
        channel,
        outcome,
      });
    } finally {
      load();
    }
  };

  const unconfirm = async (row) => {
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, confirmed: 0 } : r)));
    try {
      await toggleAppointmentConfirmedAsync(row.id, 0);
    } finally {
      load();
    }
  };

  const copyNumber = async (row) => {
    try {
      await navigator.clipboard.writeText(row.phone || '');
      setCopied(row.id);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      // Clipboard refused; the number is on screen to read off anyway.
    }
  };

  const openHistory = async (row) => {
    if (historyFor === row.id) {
      setHistoryFor(null);
      return;
    }
    setHistoryFor(row.id);
    setHistory(await getContactLogAsync(row.id));
  };

  // The two halves of the day. Only the outstanding ones are work.
  const outstanding = rows.filter((row) => !row.confirmed);
  const confirmed = rows.filter((row) => row.confirmed);

  const dayLabel = (() => {
    const parsed = parseISO(targetDate);
    return isValid(parsed) ? format(parsed, 'EEEE, d MMMM') : targetDate;
  })();

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <Paper
        elevation={0}
        sx={{
          p: 3,
          mb: 3,
          borderRadius: 4,
          background: gradients.primary,
          color: 'white',
        }}
      >
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          spacing={2}
        >
          <Box>
            <Typography variant="h5" fontWeight={800}>
              To Confirm
            </Typography>
            <Typography variant="body2" sx={{ opacity: 0.9 }}>
              {dayLabel} · {outstanding.length} still to reach
              {confirmed.length > 0 && ` · ${confirmed.length} confirmed`}
            </Typography>
          </Box>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={when}
            onChange={(_, value) => value && setWhen(value)}
            sx={{
              bgcolor: alpha('#fff', 0.15),
              '& .MuiToggleButton-root': {
                color: 'white',
                border: 'none',
                px: 2,
                textTransform: 'none',
                fontWeight: 700,
              },
              '& .Mui-selected': {
                bgcolor: alpha('#fff', 0.9) + ' !important',
                color: theme.palette.primary.main + ' !important',
              },
            }}
          >
            <ToggleButton value="tomorrow">Tomorrow</ToggleButton>
            <ToggleButton value="today">Today</ToggleButton>
          </ToggleButtonGroup>
        </Stack>
      </Paper>

      {!loading && outstanding.length === 0 && (
        <EmptyState
          type="appointments"
          title={confirmed.length > 0 ? 'Everyone is confirmed' : 'Nothing booked'}
          subtitle={
            confirmed.length > 0
              ? `All ${confirmed.length} of ${dayLabel.toLowerCase()}'s appointments have been reached.`
              : `Nothing is booked for ${dayLabel.toLowerCase()} yet.`
          }
        />
      )}

      <Stack spacing={1.5}>
        <AnimatePresence initial={false}>
          {outstanding.map((row) => {
            const attempt = describeAttempt(row);
            const initials = `${row.first_name?.[0] || '?'}${row.last_name?.[0] || ''}`;
            const chased = row.attempts > 0;

            return (
              <motion.div
                key={row.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: 40 }}
                transition={{ duration: 0.15 }}
              >
                <Paper
                  elevation={0}
                  sx={{
                    p: 2,
                    borderRadius: 3,
                    border: '1px solid',
                    borderColor: chased ? 'warning.softBorder' : 'divider',
                    bgcolor: 'background.paper',
                  }}
                >
                  <Stack
                    direction={{ xs: 'column', md: 'row' }}
                    spacing={2}
                    alignItems={{ xs: 'stretch', md: 'center' }}
                  >
                    <Stack
                      direction="row"
                      spacing={1.5}
                      alignItems="center"
                      sx={{ minWidth: 0, flex: 1 }}
                    >
                      <Typography
                        variant="subtitle2"
                        fontWeight={800}
                        sx={{ width: 74, flexShrink: 0, color: 'text.secondary' }}
                      >
                        {formatTime(row.appointment_time)}
                      </Typography>
                      <Avatar sx={{ width: 38, height: 38, bgcolor: 'primary.main', fontSize: 14 }}>
                        {initials}
                      </Avatar>
                      <Box sx={{ minWidth: 0 }}>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Typography
                            variant="subtitle2"
                            fontWeight={700}
                            noWrap
                            sx={{ cursor: 'pointer' }}
                            onClick={() => navigate(`/patients/${row.patient_id}`)}
                          >
                            {row.patient_name}
                          </Typography>
                          {row.procedure_name && (
                            <Chip
                              label={row.procedure_name}
                              size="small"
                              sx={{ height: 18, fontSize: 10, bgcolor: 'action.hover' }}
                            />
                          )}
                          <ProviderChip appointment={row} dense />
                        </Stack>

                        {/* The number, large enough to dial from a handset
                            without opening the patient record. */}
                        <Stack direction="row" spacing={0.5} alignItems="center" sx={{ mt: 0.25 }}>
                          <PhoneIcon sx={{ fontSize: 14, color: 'text.disabled' }} />
                          <Typography
                            variant="body2"
                            sx={{
                              fontWeight: 700,
                              letterSpacing: 0.3,
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {row.phone || 'No number on file'}
                          </Typography>
                          {row.phone && (
                            <Tooltip title={copied === row.id ? 'Copied' : 'Copy number'}>
                              <IconButton size="small" onClick={() => copyNumber(row)}>
                                {copied === row.id ? (
                                  <CheckIcon sx={{ fontSize: 14, color: 'success.main' }} />
                                ) : (
                                  <ContentCopyIcon sx={{ fontSize: 14 }} />
                                )}
                              </IconButton>
                            </Tooltip>
                          )}
                        </Stack>

                        {attempt && (
                          <Stack
                            direction="row"
                            spacing={0.5}
                            alignItems="center"
                            sx={{ mt: 0.25 }}
                          >
                            <Typography
                              variant="caption"
                              sx={{ color: 'warning.dark', fontWeight: 600 }}
                            >
                              {attempt}
                            </Typography>
                            {row.attempts > 1 && (
                              <Tooltip title="Every attempt on this booking">
                                <IconButton size="small" onClick={() => openHistory(row)}>
                                  <HistoryIcon sx={{ fontSize: 14 }} />
                                </IconButton>
                              </Tooltip>
                            )}
                          </Stack>
                        )}
                      </Box>
                    </Stack>

                    <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                      {row.phone && (
                        <Button
                          size="small"
                          startIcon={<WhatsAppIcon sx={{ fontSize: 16 }} />}
                          onClick={() => setRemindTarget({ appointment: row, patient: row })}
                          sx={{
                            borderRadius: 5,
                            px: 1.5,
                            textTransform: 'none',
                            fontWeight: 700,
                            fontSize: 12,
                            bgcolor: 'success.soft',
                            color: 'success.dark',
                            '&:hover': { bgcolor: 'success.softBorder' },
                          }}
                        >
                          WhatsApp
                        </Button>
                      )}
                      <Button
                        size="small"
                        startIcon={<HowToRegIcon sx={{ fontSize: 16 }} />}
                        onClick={() => log(row, 'phone', 'confirmed')}
                        sx={{
                          borderRadius: 5,
                          px: 1.5,
                          textTransform: 'none',
                          fontWeight: 700,
                          fontSize: 12,
                          bgcolor: 'info.soft',
                          color: 'info.main',
                          '&:hover': { bgcolor: 'info.softBorder' },
                        }}
                      >
                        Confirmed
                      </Button>
                      <Button
                        size="small"
                        startIcon={<PhoneMissedIcon sx={{ fontSize: 16 }} />}
                        onClick={() => log(row, 'phone', 'no_answer')}
                        sx={{
                          borderRadius: 5,
                          px: 1.5,
                          textTransform: 'none',
                          fontWeight: 700,
                          fontSize: 12,
                          bgcolor: 'action.hover',
                          color: 'text.secondary',
                          '&:hover': { bgcolor: 'divider' },
                        }}
                      >
                        No answer
                      </Button>
                      <Tooltip title="Other outcomes">
                        <IconButton
                          size="small"
                          onClick={(e) => setMenu({ anchor: e.currentTarget, row })}
                        >
                          <MoreHorizIcon sx={{ fontSize: 18 }} />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  </Stack>

                  {historyFor === row.id && (
                    <Box sx={{ mt: 1.5, pt: 1.5, borderTop: '1px solid', borderColor: 'divider' }}>
                      {history.map((entry) => (
                        <Stack
                          key={entry.id}
                          direction="row"
                          spacing={1.5}
                          sx={{ py: 0.25 }}
                          alignItems="center"
                        >
                          <Typography variant="caption" color="text.secondary" sx={{ width: 110 }}>
                            {format(new Date(entry.created_at), 'd MMM HH:mm')}
                          </Typography>
                          <Typography variant="caption" sx={{ fontWeight: 600 }}>
                            {entry.outcome === 'sent'
                              ? OUTCOME_LABELS.sent
                              : `${CHANNEL_LABELS[entry.channel]} — ${(
                                  OUTCOME_LABELS[entry.outcome] || entry.outcome
                                ).toLowerCase()}`}
                          </Typography>
                          <Box sx={{ flex: 1 }} />
                          {entry.logged_by && (
                            <Typography variant="caption" color="text.secondary">
                              {entry.logged_by}
                            </Typography>
                          )}
                        </Stack>
                      ))}
                    </Box>
                  )}
                </Paper>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </Stack>

      {/* Confirmed, folded away. Still there to check or undo, but not work. */}
      {confirmed.length > 0 && (
        <Box sx={{ mt: 3 }}>
          <Button
            onClick={() => setShowConfirmed((open) => !open)}
            startIcon={showConfirmed ? <ExpandLessIcon /> : <ExpandMoreIcon />}
            sx={{
              textTransform: 'none',
              fontWeight: 700,
              color: 'success.dark',
              borderRadius: 2,
            }}
          >
            {confirmed.length} confirmed
          </Button>
          <Collapse in={showConfirmed}>
            <Stack spacing={1} sx={{ mt: 1 }}>
              {confirmed.map((row) => (
                <Paper
                  key={row.id}
                  elevation={0}
                  sx={{
                    p: 1.5,
                    borderRadius: 3,
                    border: '1px solid',
                    borderColor: 'success.softBorder',
                    bgcolor: 'success.soft',
                  }}
                >
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <HowToRegIcon sx={{ fontSize: 18, color: 'success.dark' }} />
                    <Typography
                      variant="subtitle2"
                      fontWeight={800}
                      sx={{ width: 74, color: 'success.dark' }}
                    >
                      {formatTime(row.appointment_time)}
                    </Typography>
                    <Typography
                      variant="body2"
                      fontWeight={700}
                      noWrap
                      sx={{ cursor: 'pointer', minWidth: 0, flex: 1 }}
                      onClick={() => navigate(`/patients/${row.patient_id}`)}
                    >
                      {row.patient_name}
                    </Typography>
                    {describeAttempt(row) && (
                      <Typography variant="caption" color="text.secondary" noWrap>
                        {describeAttempt(row)}
                      </Typography>
                    )}
                    <Button
                      size="small"
                      onClick={() => unconfirm(row)}
                      sx={{ textTransform: 'none', fontWeight: 600, fontSize: 12 }}
                    >
                      Undo
                    </Button>
                  </Stack>
                </Paper>
              ))}
            </Stack>
          </Collapse>
        </Box>
      )}

      <Menu
        anchorEl={menu.anchor}
        open={Boolean(menu.anchor)}
        onClose={() => setMenu({ anchor: null, row: null })}
      >
        <MenuItem
          onClick={() => {
            log(menu.row, 'phone', 'left_message');
            setMenu({ anchor: null, row: null });
          }}
        >
          Left a message
        </MenuItem>
        <MenuItem
          onClick={() => {
            log(menu.row, 'phone', 'reschedule');
            setMenu({ anchor: null, row: null });
          }}
        >
          Wants to reschedule
        </MenuItem>
        <MenuItem
          onClick={() => {
            const row = menu.row;
            setMenu({ anchor: null, row: null });
            openHistory(row);
          }}
        >
          Show every attempt
        </MenuItem>
      </Menu>

      <RemindDialog
        open={Boolean(remindTarget)}
        onClose={() => setRemindTarget(null)}
        appointment={remindTarget?.appointment}
        patient={remindTarget?.patient}
        onSent={() => {
          // Pressing send hands the message to WhatsApp; recording it here is
          // what stops the next person repeating it.
          if (remindTarget) log(remindTarget.appointment, 'whatsapp', 'sent');
        }}
      />
    </motion.div>
  );
}

export default ToConfirm;
