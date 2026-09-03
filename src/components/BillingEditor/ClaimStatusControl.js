import React, { useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  InputAdornment,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import HealthAndSafetyIcon from '@mui/icons-material/HealthAndSafety';
import { format, parseISO, isValid } from 'date-fns';
import { useStatusStyles } from '../../theme/statusTokens';
import { currencySymbol } from '../../utils/currency';
import { updateClaimStatusAsync } from '../../services/database';

/**
 * Where an insurance claim has got to.
 *
 * The app already worked out how a bill splits between insurer and patient,
 * but nothing recorded whether the insurer had been asked or had paid — so
 * money owed by insurers was invisible, and chasing it depended on someone's
 * memory.
 *
 * Timestamps are stamped by the transition rather than typed, so "submitted"
 * always means the day it actually went.
 */

export const CLAIM_STATUSES = [
  { value: 'none', label: 'No claim' },
  { value: 'draft', label: 'To submit' },
  { value: 'submitted', label: 'Submitted' },
  { value: 'approved', label: 'Approved' },
  { value: 'paid', label: 'Paid' },
  { value: 'rejected', label: 'Rejected' },
];

const labelFor = (value) =>
  CLAIM_STATUSES.find((s) => s.value === (value || 'none'))?.label || 'No claim';

const prettyDate = (value) => {
  if (!value) return '';
  const date = parseISO(value);
  return isValid(date) ? format(date, 'd MMM yyyy') : value;
};

function ClaimStatusControl({ item, onChanged, disabled = false }) {
  const statusStyles = useStatusStyles();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(item.claim_status || 'none');
  const [reference, setReference] = useState(item.claim_reference || '');
  const [paidAmount, setPaidAmount] = useState(item.claim_paid_amount ?? '');
  const [notes, setNotes] = useState(item.claim_notes || '');

  // Only a bill with an insurer's share on it is a claim. A self-funded
  // treatment for an insured patient is not.
  if (!(item.insurance_portion > 0)) return null;

  const current = item.claim_status || 'none';
  const tone = statusStyles.claim(current);

  const openDialog = () => {
    setStatus(current);
    setReference(item.claim_reference || '');
    setPaidAmount(item.claim_paid_amount ?? '');
    setNotes(item.claim_notes || '');
    setOpen(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateClaimStatusAsync(item.id, status, {
        claim_reference: reference.trim() || null,
        // An insurer that pays part of a claim is common; default a paid claim
        // to the full insurer share rather than making someone retype it.
        claim_paid_amount:
          status === 'paid'
            ? Number(paidAmount === '' ? item.insurance_portion : paidAmount) || 0
            : Number(paidAmount) || 0,
        claim_notes: notes.trim() || null,
      });
      setOpen(false);
      onChanged?.();
    } finally {
      setSaving(false);
    }
  };

  const settled = ['paid', 'rejected'].includes(current);
  const outstanding = (item.insurance_portion || 0) - (item.claim_paid_amount || 0);

  return (
    <>
      <Tooltip
        title={
          current === 'submitted' && item.claim_submitted_at
            ? `Submitted ${prettyDate(item.claim_submitted_at)}`
            : settled && item.claim_settled_at
              ? `${labelFor(current)} ${prettyDate(item.claim_settled_at)}`
              : 'Update the insurance claim'
        }
      >
        <Chip
          size="small"
          icon={<HealthAndSafetyIcon />}
          label={`${labelFor(current)}${
            !settled && outstanding > 0 ? ` · ${currencySymbol()}${outstanding.toFixed(2)}` : ''
          }`}
          onClick={disabled ? undefined : openDialog}
          sx={{
            height: 22,
            fontSize: 11,
            fontWeight: 700,
            cursor: disabled ? 'default' : 'pointer',
            bgcolor: tone.bg,
            color: tone.color,
            border: `1px solid ${tone.border}`,
          }}
        />
      </Tooltip>

      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle component="div" sx={{ pb: 1 }}>
          <Typography variant="h6" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
            Insurance claim
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {item.description} · insurer share {currencySymbol()}
            {(item.insurance_portion || 0).toFixed(2)}
          </Typography>
        </DialogTitle>

        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField
              select
              label="Status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              size="small"
              fullWidth
            >
              {CLAIM_STATUSES.map((s) => (
                <MenuItem key={s.value} value={s.value}>
                  {s.label}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              label="Claim reference"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Whatever the insurer calls it"
              size="small"
              fullWidth
            />

            {(status === 'paid' || status === 'approved') && (
              <TextField
                label="Amount the insurer paid"
                type="number"
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
                size="small"
                fullWidth
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">{currencySymbol()}</InputAdornment>
                  ),
                }}
                helperText={
                  status === 'paid'
                    ? `Leave blank to record the full ${currencySymbol()}${(item.insurance_portion || 0).toFixed(2)}`
                    : 'Fill in once the money arrives'
                }
              />
            )}

            <TextField
              label="Notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              multiline
              minRows={2}
              size="small"
              fullWidth
              placeholder={status === 'rejected' ? 'Why it was rejected' : ''}
            />

            {item.claim_submitted_at && (
              <Box>
                <Typography variant="caption" color="text.secondary">
                  Submitted {prettyDate(item.claim_submitted_at)}
                  {item.claim_settled_at ? ` · settled ${prettyDate(item.claim_settled_at)}` : ''}
                </Typography>
              </Box>
            )}
          </Stack>
        </DialogContent>

        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setOpen(false)} sx={{ textTransform: 'none' }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleSave}
            disabled={saving}
            sx={{ textTransform: 'none' }}
          >
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

export default ClaimStatusControl;
