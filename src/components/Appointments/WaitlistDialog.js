import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import EventAvailableIcon from '@mui/icons-material/EventAvailable';
import PhoneIcon from '@mui/icons-material/Phone';
import CloseIcon from '@mui/icons-material/Close';
import { format, parseISO, isValid } from 'date-fns';
import {
  addToWaitlistAsync,
  deleteWaitlistEntryAsync,
  getWaitlistAsync,
  resolveWaitlistEntryAsync,
} from '../../services/database';

/**
 * Who wants an earlier slot.
 *
 * When a booking was cancelled the freed time simply vanished — there was no
 * record of the people who had asked to be called if something opened up. This
 * is that list, ordered the way it gets worked through: high priority first,
 * then whoever has been waiting longest.
 *
 * Availability is free text on purpose. "Mornings only", "not Fridays",
 * "after 5pm" is what actually gets written on the sticky note this replaces;
 * modelling it properly is a much bigger feature than the problem needs.
 *
 * When opened because a slot just came free, `offeredSlot` describes it and
 * each entry gets a Book button that hands the slot straight to the editor.
 */

const PRIORITIES = [
  { value: 'high', label: 'High' },
  { value: 'normal', label: 'Normal' },
  { value: 'low', label: 'Low' },
];

const EMPTY = {
  patient_id: null,
  reason: '',
  duration: 30,
  priority: 'normal',
  availability: '',
  notes: '',
};

const waitedFor = (createdAt) => {
  if (!createdAt) return '';
  const then = new Date(createdAt);
  if (Number.isNaN(then.getTime())) return '';
  const days = Math.floor((Date.now() - then.getTime()) / 86_400_000);
  if (days <= 0) return 'added today';
  if (days === 1) return 'waiting 1 day';
  return `waiting ${days} days`;
};

function WaitlistDialog({ open, onClose, patients = [], offeredSlot = null, onBook }) {
  const theme = useTheme();
  const [entries, setEntries] = useState([]);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setEntries((await getWaitlistAsync('waiting')) || []);
  }, []);

  useEffect(() => {
    if (open) {
      load();
      setAdding(false);
      setForm(EMPTY);
      setError('');
    }
  }, [open, load]);

  const handleAdd = async () => {
    if (!form.patient_id) {
      setError('Choose a patient first.');
      return;
    }
    try {
      await addToWaitlistAsync(form);
      setForm(EMPTY);
      setAdding(false);
      setError('');
      load();
    } catch {
      setError('Could not add to the waitlist.');
    }
  };

  const handleRemove = async (entry) => {
    await deleteWaitlistEntryAsync(entry.id).catch(() => {});
    load();
  };

  const handleBook = async (entry) => {
    // Mark it booked first so the row cannot be offered twice, then hand the
    // slot to the appointment editor.
    await resolveWaitlistEntryAsync(entry.id, 'booked').catch(() => {});
    onBook?.(entry, offeredSlot);
    onClose?.();
  };

  const slotLabel = () => {
    if (!offeredSlot?.appointment_date) return '';
    const date = parseISO(offeredSlot.appointment_date);
    const day = isValid(date) ? format(date, 'EEEE d MMMM') : offeredSlot.appointment_date;
    return `${day}${offeredSlot.appointment_time ? ` at ${offeredSlot.appointment_time}` : ''}`;
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle component="div" sx={{ pb: 1 }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between">
          <Box>
            <Typography variant="h6" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
              Waitlist
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {entries.length} waiting for an earlier slot
            </Typography>
          </Box>
          <IconButton onClick={onClose} size="small">
            <CloseIcon />
          </IconButton>
        </Stack>
      </DialogTitle>

      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {offeredSlot && (
            <Alert severity="success" sx={{ borderRadius: 2 }}>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                {slotLabel()} just came free
              </Typography>
              <Typography variant="caption">
                Book whoever you reach first — the rest stay on the list.
              </Typography>
            </Alert>
          )}

          {error && (
            <Alert severity="error" sx={{ borderRadius: 2 }}>
              {error}
            </Alert>
          )}

          {!adding && (
            <Button
              startIcon={<AddIcon />}
              onClick={() => setAdding(true)}
              variant="outlined"
              sx={{ textTransform: 'none', borderRadius: 2, alignSelf: 'flex-start' }}
            >
              Add someone
            </Button>
          )}

          {adding && (
            <Paper
              elevation={0}
              sx={{ p: 2, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}
            >
              <Stack spacing={2}>
                <Autocomplete
                  options={patients}
                  getOptionLabel={(p) => `${p.first_name} ${p.last_name}`}
                  value={patients.find((p) => p.id === form.patient_id) || null}
                  onChange={(event, value) =>
                    setForm((f) => ({ ...f, patient_id: value ? value.id : null }))
                  }
                  renderInput={(params) => (
                    <TextField {...params} label="Patient" size="small" autoFocus />
                  )}
                />
                <TextField
                  label="What for"
                  value={form.reason}
                  onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
                  placeholder="Cleaning, filling, consultation..."
                  size="small"
                  fullWidth
                />
                <Stack direction="row" spacing={2}>
                  <TextField
                    label="Priority"
                    select
                    value={form.priority}
                    onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}
                    size="small"
                    sx={{ minWidth: 120 }}
                  >
                    {PRIORITIES.map((p) => (
                      <MenuItem key={p.value} value={p.value}>
                        {p.label}
                      </MenuItem>
                    ))}
                  </TextField>
                  <TextField
                    label="Minutes needed"
                    type="number"
                    value={form.duration}
                    onChange={(e) => setForm((f) => ({ ...f, duration: Number(e.target.value) }))}
                    size="small"
                    sx={{ width: 140 }}
                  />
                </Stack>
                <TextField
                  label="When they can come"
                  value={form.availability}
                  onChange={(e) => setForm((f) => ({ ...f, availability: e.target.value }))}
                  placeholder="Mornings only, not Fridays, after 5pm..."
                  size="small"
                  fullWidth
                />
                <Stack direction="row" spacing={1} justifyContent="flex-end">
                  <Button onClick={() => setAdding(false)} sx={{ textTransform: 'none' }}>
                    Cancel
                  </Button>
                  <Button variant="contained" onClick={handleAdd} sx={{ textTransform: 'none' }}>
                    Add
                  </Button>
                </Stack>
              </Stack>
            </Paper>
          )}

          <Divider />

          {entries.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 4 }}>
              Nobody is waiting. Add a patient here when they ask to be called if something opens
              up.
            </Typography>
          ) : (
            <Stack spacing={1}>
              {entries.map((entry) => (
                <Paper
                  key={entry.id}
                  elevation={0}
                  sx={{
                    p: 1.5,
                    borderRadius: 2,
                    border: '1px solid',
                    borderColor: entry.priority === 'high' ? 'error.main' : 'divider',
                    bgcolor:
                      entry.priority === 'high'
                        ? alpha(theme.palette.error.main, 0.05)
                        : 'background.paper',
                  }}
                >
                  <Stack direction="row" spacing={1} alignItems="flex-start">
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                        <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                          {entry.first_name} {entry.last_name}
                        </Typography>
                        {entry.priority !== 'normal' && (
                          <Chip
                            size="small"
                            label={entry.priority}
                            sx={{ height: 18, fontSize: 10, fontWeight: 700 }}
                            color={entry.priority === 'high' ? 'error' : 'default'}
                          />
                        )}
                      </Stack>
                      <Typography variant="caption" color="text.secondary" display="block">
                        {[entry.reason, `${entry.duration || 30} min`, waitedFor(entry.created_at)]
                          .filter(Boolean)
                          .join(' · ')}
                      </Typography>
                      {entry.availability && (
                        <Typography variant="caption" color="text.secondary" display="block">
                          Available: {entry.availability}
                        </Typography>
                      )}
                      {entry.phone && (
                        <Stack direction="row" spacing={0.5} alignItems="center" sx={{ mt: 0.5 }}>
                          <PhoneIcon sx={{ fontSize: 13, color: 'text.disabled' }} />
                          <Typography variant="caption" color="text.secondary">
                            {entry.phone}
                          </Typography>
                        </Stack>
                      )}
                    </Box>

                    <Stack direction="row" spacing={0.5}>
                      <Tooltip
                        title={offeredSlot ? 'Book into the free slot' : 'Book an appointment'}
                      >
                        <IconButton size="small" color="primary" onClick={() => handleBook(entry)}>
                          <EventAvailableIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Remove from the waitlist">
                        <IconButton size="small" onClick={() => handleRemove(entry)}>
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  </Stack>
                </Paper>
              ))}
            </Stack>
          )}
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} sx={{ textTransform: 'none' }}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default WaitlistDialog;
