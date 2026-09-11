import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  InputAdornment,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import { currencySymbol } from '../../utils/currency';
import {
  addBillingItemAsync,
  updateAppointmentAsync,
  updatePatient,
} from '../../services/database';

/**
 * Mark an appointment complete, and optionally raise a charge for it.
 *
 * There are four ways to complete an appointment — the editor, the
 * appointments list, the dashboard schedule and the waiting room — and only
 * the editor ever offered to bill for it. The same action therefore billed or
 * did not bill depending on which screen you happened to be looking at.
 *
 * Every route goes through this now, so completing an appointment does the
 * same three things wherever it is done: set the status, stamp last_visit
 * (which is what recall runs off), and offer a charge that is never
 * automatic.
 */

/** The charge an appointment suggests, if any. Shared with the editor. */
export const chargeFromAppointment = (apt = {}) => ({
  description: apt.procedure_name
    ? `${apt.procedure_code ? `${apt.procedure_code} - ` : ''}${apt.procedure_name}`
    : `Appointment - ${apt.type || 'General Visit'}`,
  amount: Number(apt.procedure_cost) || 0,
});

function CompleteAppointmentDialog({ open, appointment, patientName, onClose, onCompleted }) {
  const [addCharge, setAddCharge] = useState(false);
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const suggested = chargeFromAppointment(appointment || {});

  useEffect(() => {
    if (!open) return;
    // Never on by default: a bill is raised deliberately, not as a side effect
    // of finishing an appointment.
    setAddCharge(false);
    setAmount(suggested.amount ? String(suggested.amount) : '');
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, appointment?.id]);

  const handleConfirm = async () => {
    if (!appointment) return;
    setSaving(true);
    setError('');
    try {
      // Just the status. Posting the whole appointment back writes every
      // other column too, from whatever copy of the row this screen happened
      // to be holding — so a note added on the tablet a moment ago would be
      // overwritten with the stale value by someone completing the
      // appointment at the front desk.
      await updateAppointmentAsync(appointment.id, { status: 'completed' });
      // Recall is driven off last_visit; every completion route must stamp it.
      updatePatient(appointment.patient_id, { last_visit: appointment.appointment_date });

      if (addCharge && Number(amount) > 0) {
        await addBillingItemAsync(appointment.patient_id, {
          description: suggested.description,
          amount: Number(amount),
          status: 'unpaid',
          service_date: appointment.appointment_date,
        });
      }
      onCompleted?.({ charged: addCharge && Number(amount) > 0 });
      onClose?.();
    } catch {
      setError('Could not complete the appointment. Nothing was changed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} fullWidth maxWidth="xs">
      <DialogTitle component="div" sx={{ pb: 1 }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <CheckCircleIcon color="success" />
          <Box>
            <Typography variant="h6" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
              Complete appointment
            </Typography>
            {patientName && (
              <Typography variant="caption" color="text.secondary">
                {patientName}
              </Typography>
            )}
          </Box>
        </Stack>
      </DialogTitle>

      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {error && (
            <Alert severity="error" sx={{ borderRadius: 2 }}>
              {error}
            </Alert>
          )}

          <FormControlLabel
            control={
              <Checkbox
                checked={addCharge}
                onChange={(e) => setAddCharge(e.target.checked)}
                size="small"
              />
            }
            label={<Typography variant="body2">Add charge for this appointment</Typography>}
          />

          <Collapse in={addCharge}>
            <TextField
              label="Amount"
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              size="small"
              fullWidth
              autoFocus
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">{currencySymbol()}</InputAdornment>
                ),
              }}
              helperText={
                suggested.amount > 0
                  ? `Suggested from the procedure price. Change it if the bill differs.`
                  : 'No procedure price on this appointment — enter the amount.'
              }
            />
          </Collapse>

          {!addCharge && (
            <Typography variant="caption" color="text.secondary">
              No charge will be raised. Bills can always be added later from the patient&apos;s
              Billing tab.
            </Typography>
          )}
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={saving} sx={{ textTransform: 'none' }}>
          Cancel
        </Button>
        <Button
          variant="contained"
          color="success"
          onClick={handleConfirm}
          disabled={saving || (addCharge && !(Number(amount) > 0))}
          sx={{ textTransform: 'none' }}
        >
          {addCharge ? 'Complete and charge' : 'Mark complete'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default CompleteAppointmentDialog;
