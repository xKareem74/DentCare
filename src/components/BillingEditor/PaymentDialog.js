/**
 * Taking money, from either payer, in one place.
 *
 * A charge can be owed by two people at once: the patient owes their share and
 * the insurer owes the claim. The old dialog had a single amount box and a
 * "Paid by" dropdown, and the two were wired together — typing in the coverage
 * box silently rewrote the amount, switching the payer rewrote it again. To
 * record "the insurance paid £200" you touched three controls in the right
 * order and watched a number move underneath you twice.
 *
 * So the two payers get a box each, and the two add up to the bill: type what
 * one side handed over and the other fills itself in. Whatever is in a box is
 * money that arrived, recorded as its own payment with its own method — the
 * patient pays cash at the desk, the insurer's money comes in as a claim.
 *
 * One asymmetry, and it is the one to remember. An *empty* insurer box means
 * "nothing from them right now", so it leaves the charge's split alone —
 * otherwise taking the patient's share while a claim was outstanding would
 * slide the insurer's share onto the patient's bill. A complement of zero is
 * written as 0.00 for exactly that reason: blank and zero mean opposite things
 * here, and must not look alike.
 *
 * This replaces two dialogs. The one on the Billing list had no payer control
 * at all, so every payment recorded there was booked as the patient's, and its
 * "Remaining Balance" was the charge less what the patient had paid — ignoring
 * both the discount and the insurer's share. The same bill gave two different
 * answers depending on which screen you started from.
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { currencySymbol, formatCurrency } from '../../utils/currency';
import { round2 } from '../../../public/billing-math';
import {
  getPatientByIdAsync,
  recordPayment,
  updateBillingItemAsync,
} from '../../services/database';
import DateField from '../Common/DateField';

const METHODS = [
  ['cash', 'Cash'],
  ['card', 'Card'],
  ['transfer', 'Bank transfer'],
  ['cheque', 'Cheque'],
  ['insurance', 'Insurance'],
  ['other', 'Other'],
];

/** Today, in the clinic's own timezone rather than UTC. */
const localToday = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const num = (value) => {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : 0;
};

/**
 * What each side would still owe, against the coverage currently on screen.
 *
 * Computed from the typed coverage rather than the stored split, so the figures
 * move as the split is corrected instead of after saving and reopening.
 *
 * Coverage never drops below what the insurer has already paid: pushing the
 * split under money already received would strand that payment outside every
 * total.
 */
export function previewSplit(item, coverageText) {
  if (!item) return { patientOwes: 0, insurerOwes: 0, coverage: 0, net: 0 };
  const net = Math.max(0, num(item.amount) - num(item.discount));
  const alreadyClaimed = num(item.claim_paid_amount);
  const coverage = Math.min(Math.max(alreadyClaimed, num(coverageText)), net);
  return {
    net,
    coverage: round2(coverage),
    patientOwes: round2(Math.max(0, net - coverage - num(item.paid_amount))),
    insurerOwes: round2(Math.max(0, coverage - alreadyClaimed)),
  };
}

/** One payer's row: how much they are handing over, and how. */
function PayerRow({ title, amount, onAmount, method, onMethod, hint }) {
  return (
    <Box>
      <Typography
        variant="caption"
        sx={{
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: 0.5,
          fontSize: 10,
          display: 'block',
          mb: 1,
        }}
      >
        {title}
      </Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
        <TextField
          label="Amount"
          type="number"
          size="small"
          value={amount}
          onChange={(e) => onAmount(e.target.value)}
          sx={{ flex: 1 }}
          // "Amount" twice on one form says nothing about which is which to
          // anyone who cannot see the heading above it.
          inputProps={{ 'aria-label': `Amount ${title.toLowerCase()}` }}
          InputProps={{
            startAdornment: <Typography sx={{ mr: 0.5 }}>{currencySymbol()}</Typography>,
          }}
          helperText={hint || ' '}
        />
        <TextField
          label="Method"
          size="small"
          select
          SelectProps={{ native: true }}
          value={method}
          onChange={(e) => onMethod(e.target.value)}
          sx={{ flex: 1 }}
          inputProps={{ 'aria-label': `Method ${title.toLowerCase()}` }}
          helperText=" "
        >
          {METHODS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </TextField>
      </Stack>
    </Box>
  );
}

function PaymentDialog({ open, item, patientInsurance, onClose, onRecorded }) {
  const [insurance, setInsurance] = useState(patientInsurance || null);
  const [patientAmount, setPatientAmount] = useState('');
  const [insurerAmount, setInsurerAmount] = useState('');
  const [patientMethod, setPatientMethod] = useState('cash');
  // Insurer money is insurer money. Making someone pick that every time was a
  // dropdown asking a question with one sensible answer.
  const [insurerMethod, setInsurerMethod] = useState('insurance');
  const [date, setDate] = useState(localToday());
  const [reference, setReference] = useState('');
  const [saving, setSaving] = useState(false);

  // The insurer's name, for the row heading. Billing already has it; the
  // Billing list does not, so it is fetched rather than left as "the insurance
  // company" on one screen and named on the other.
  useEffect(() => {
    if (!open) return;
    if (patientInsurance) {
      setInsurance(patientInsurance);
      return;
    }
    let live = true;
    (async () => {
      if (!item?.patient_id) return;
      const patient = await getPatientByIdAsync(item.patient_id);
      if (live) setInsurance(patient || null);
    })();
    return () => {
      live = false;
    };
  }, [open, item?.patient_id, patientInsurance]);

  const reset = useCallback(() => {
    if (!item) return;
    const stored = num(item.insurance_portion);
    const net = Math.max(0, num(item.amount) - num(item.discount));
    const percent = num(insurance?.coverage_percent);
    // The charge's own split wins; a policy percentage is only a suggestion for
    // a charge that has never been split.
    const suggested = stored > 0 ? stored : percent > 0 ? round2((net * percent) / 100) : 0;
    const start = previewSplit(item, suggested);

    setDate(localToday());
    setReference('');
    // Both sides filled in, adding up to what is left on the bill. Whatever is
    // in a box is money that arrived — so clear the insurer's box when the
    // claim has not been paid yet.
    setPatientAmount(start.patientOwes > 0 ? start.patientOwes.toFixed(2) : '');
    setInsurerAmount(start.insurerOwes > 0 ? start.insurerOwes.toFixed(2) : '');
  }, [item, insurance]);

  useEffect(() => {
    if (open) reset();
  }, [open, reset]);

  if (!item) return null;

  const insurerName = insurance?.insurer_name || 'The insurance company';
  const total = num(item.amount);
  const discount = num(item.discount);
  const net = Math.max(0, total - discount);
  const alreadyPatient = num(item.paid_amount);
  const alreadyInsurer = num(item.claim_paid_amount);
  /** What is left on the bill, whoever ends up paying it. */
  const remaining = round2(Math.max(0, net - alreadyPatient - alreadyInsurer));
  const nothingEntered = num(patientAmount) <= 0 && num(insurerAmount) <= 0;

  /**
   * The two boxes are one number split in two, so typing in one fills the
   * other: what the patient is not paying, the insurer is.
   *
   * Emptying a box is the exception, and it is the important one. An empty
   * insurer box means "nothing from them right now" — the claim is still
   * outstanding — so it leaves the charge's split alone rather than sliding
   * their share onto the patient's bill.
   */
  const typeInto = (side) => (value) => {
    const setMine = side === 'patient' ? setPatientAmount : setInsurerAmount;
    const setOther = side === 'patient' ? setInsurerAmount : setPatientAmount;
    setMine(value);
    if (value === '') return;
    // Written as 0.00 rather than left blank. Blank is the deliberate "nothing
    // from them right now" that protects an outstanding claim; a complement of
    // zero means the opposite — this side really is covering none of it — and
    // the two must not look the same.
    setOther(round2(Math.max(0, remaining - num(value))).toFixed(2));
  };

  // What the charge will be split as once this is recorded. Shown, because
  // moving a share between payers silently is how a patient ends up owing
  // money an insurer was covering.
  const nextCoverage =
    insurerAmount === ''
      ? round2(num(item.insurance_portion))
      : round2(alreadyInsurer + num(insurerAmount));
  const split = {
    net,
    coverage: nextCoverage,
    patientOwes: round2(Math.max(0, net - nextCoverage - alreadyPatient)),
    insurerOwes: round2(Math.max(0, nextCoverage - alreadyInsurer)),
  };

  const handleRecord = async () => {
    setSaving(true);
    try {
      // The split is saved first, so the payments below are clamped against the
      // shares that are actually on screen rather than the stored ones.
      const storedCoverage = num(item.insurance_portion);
      if (Math.abs(split.coverage - storedCoverage) > 0.004) {
        await updateBillingItemAsync(item.id, {
          insurance_portion: split.coverage,
          patient_portion: Math.max(0, split.net - split.coverage),
          // Whoever was already covering this charge keeps it: a patient can
          // change insurer, and the claim stays owed by the company that was
          // covering them when the work was done.
          insurer_id: split.coverage > 0 ? item.insurer_id || insurance?.insurer_id || null : null,
        });
      }

      // Two payments where two payers paid. One row each, so the day sheet can
      // say a patient handed over cash and an insurer sent a transfer.
      if (num(patientAmount) > 0) {
        await recordPayment(item.id, {
          amount: num(patientAmount),
          paid_at: date,
          method: patientMethod,
          reference: reference.trim() || null,
          payer: 'patient',
        });
      }
      if (num(insurerAmount) > 0) {
        await recordPayment(item.id, {
          amount: num(insurerAmount),
          paid_at: date,
          method: insurerMethod,
          reference: reference.trim() || null,
          payer: 'insurer',
        });
      }

      await onRecorded?.();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="sm"
      fullWidth
      PaperProps={{ sx: { borderRadius: 3 } }}
    >
      <DialogTitle sx={{ fontWeight: 700, pb: 1 }}>
        Record payment
        <Typography variant="body2" color="text.secondary">
          {[item.patient_name, item.description].filter(Boolean).join(' — ') || 'Charge'}
        </Typography>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2.5} sx={{ mt: 1 }}>
          {/* What the charge is, and how it splits. */}
          <Box sx={{ p: 2, bgcolor: 'action.hover', borderRadius: 2 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="baseline">
              <Typography variant="body2" color="text.secondary">
                Charge{discount > 0 ? ` (less ${formatCurrency(discount)} off)` : ''}
              </Typography>
              <Typography variant="h6" fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums' }}>
                {formatCurrency(split.net)}
              </Typography>
            </Stack>
            {discount > 0 && (
              <Typography variant="caption" color="text.secondary">
                {formatCurrency(total)} before the discount
              </Typography>
            )}
          </Box>

          {/* One box each, and they add up to the bill: type what one side
              handed over and the other fills itself in. There is no separate
              "insurance covers" field — the number you put in the insurer's box
              is both what they paid and what they were covering. */}
          <PayerRow
            title="Patient"
            amount={patientAmount}
            onAmount={typeInto('patient')}
            method={patientMethod}
            onMethod={setPatientMethod}
          />
          <PayerRow
            title={insurerName}
            amount={insurerAmount}
            onAmount={typeInto('insurer')}
            method={insurerMethod}
            onMethod={setInsurerMethod}
            hint="Leave empty if the claim has not been paid yet"
          />

          <Box sx={{ px: 0.5 }}>
            <Stack direction="row" justifyContent="space-between">
              <Typography variant="caption" color="text.secondary">
                Left on this bill
              </Typography>
              <Typography
                variant="caption"
                fontWeight={700}
                sx={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {formatCurrency(remaining)}
              </Typography>
            </Stack>
            {/* Said out loud, because moving a share from one payer to the other
                silently is how a patient ends up owing money an insurer covers. */}
            <Stack direction="row" justifyContent="space-between">
              <Typography variant="caption" color="text.secondary">
                After this, still owed
              </Typography>
              <Typography variant="caption" color="text.secondary">
                patient {formatCurrency(Math.max(0, split.patientOwes - num(patientAmount)))} ·{' '}
                {insurerName} {formatCurrency(Math.max(0, split.insurerOwes - num(insurerAmount)))}
              </Typography>
            </Stack>
          </Box>

          {remaining <= 0 && (
            <Alert severity="success" sx={{ borderRadius: 2 }}>
              This charge is fully settled — by the patient and by their insurer.
            </Alert>
          )}

          <Divider />

          <DateField
            label="Date received"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            fullWidth
            size="small"
            InputLabelProps={{ shrink: true }}
            helperText="When the money arrived, which may not be today"
          />
          <TextField
            label="Reference"
            size="small"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            fullWidth
            helperText="Receipt or transaction number, if there is one"
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 3 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={handleRecord} disabled={nothingEntered || saving}>
          {saving ? 'Recording…' : 'Record payment'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default PaymentDialog;
