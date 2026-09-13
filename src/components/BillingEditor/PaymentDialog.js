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
 * The trouble was that there are three numbers here and the form kept trying
 * to be two: how the charge *divides*, what the patient hands over *now*, and
 * what the insurer sends *later*. Any design that ties them together breaks the
 * moment something is partial — and partial is why anyone opens this twice.
 *
 * So they are separated. A tick box asks whether insurance is involved at all,
 * which for most charges it is not, and everything about insurers stays hidden
 * until it is ticked. Under it, one field says how the charge divides. Below a
 * line, "Paying now" gives each payer a box that knows nothing about the other:
 * type £50 from the patient and the insurer's side does not move, because a
 * part payment from one says nothing about what the other is doing.
 *
 * Each box carries its own method — the patient pays cash at the desk, the
 * insurer's money comes in as a claim — and each is recorded as its own
 * payment, which is what they are. The patient's box opens filled with what
 * they owe, since that is the payment the desk takes all day; the insurer's
 * opens empty, because a prefilled box recorded without being read is a claim
 * marked paid that never was.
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
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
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
function PayerRow({ title, owes, amount, onAmount, method, onMethod, hint }) {
  const over = num(amount) > owes + 0.004;
  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="baseline" sx={{ mb: 1 }}>
        <Typography
          variant="caption"
          sx={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, fontSize: 10 }}
        >
          {title}
        </Typography>
        <Stack direction="row" spacing={1} alignItems="baseline">
          <Typography variant="caption" color="text.secondary">
            owes {formatCurrency(owes)}
          </Typography>
          {owes > 0 && (
            <Button
              size="small"
              sx={{ minWidth: 0, p: 0.25, fontSize: 11 }}
              onClick={() => onAmount(owes.toFixed(2))}
            >
              all of it
            </Button>
          )}
        </Stack>
      </Stack>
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
          // Silent clamping is how a receptionist records £300, sees £200 go
          // in, and has no idea why.
          error={over}
          helperText={over ? `Only ${formatCurrency(owes)} is owed` : hint || ' '}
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
  // Most charges have no insurance on them at all, and showing a split, an
  // insurer row and a second method to those is three controls asking about
  // something that does not apply.
  const [insured, setInsured] = useState(false);
  const [coverage, setCoverage] = useState('');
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
    // Ticked when this charge already has a split, or when the patient has a
    // policy that would give it one. Otherwise the insurance half stays out of
    // the way.
    setInsured(suggested > 0 || num(item.claim_paid_amount) > 0);
    setCoverage(suggested > 0 ? suggested.toFixed(2) : '');
    // The patient's box opens with what they owe — the payment the desk takes
    // twenty times a day, one press to record. The insurer's stays empty:
    // their money usually has not arrived yet, and a prefilled box that gets
    // recorded without being read is a claim marked paid that never was.
    setPatientAmount(start.patientOwes > 0 ? start.patientOwes.toFixed(2) : '');
    setInsurerAmount('');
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
   * How the charge divides, from the coverage box — and nothing else.
   *
   * The two payment boxes below are deliberately not wired into this, or into
   * each other. They were, briefly: typing in one filled the other with the
   * remainder, on the assumption that what one side is not paying the other is.
   * That holds only when both settle in full at the same moment. The instant
   * anything is partial it is wrong — £50 from the patient concluded the
   * insurer was sending the other £350 — and partial payments are the whole
   * reason someone opens this dialog twice.
   */
  const split = insured
    ? previewSplit(item, coverage)
    : {
        net,
        coverage: 0,
        patientOwes: round2(Math.max(0, net - alreadyPatient)),
        insurerOwes: 0,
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

          {/* How the charge divides. Above the line, because it describes the
              bill rather than any money arriving — and hidden entirely unless
              there is an insurer, which is most charges. */}
          <Box>
            <FormControlLabel
              control={
                <Checkbox
                  checked={insured}
                  // Not once an insurer has actually paid on it. Unticking then
                  // would drop the coverage to zero and strand that payment
                  // outside every total.
                  disabled={alreadyInsurer > 0}
                  onChange={(e) => {
                    setInsured(e.target.checked);
                    if (!e.target.checked) setInsurerAmount('');
                  }}
                />
              }
              label="This charge is covered by insurance"
            />
            {insured && (
              <Stack spacing={1} sx={{ pl: 4, pt: 0.5 }}>
                <TextField
                  label={`${insurerName} covers`}
                  type="number"
                  size="small"
                  value={coverage}
                  onChange={(e) => setCoverage(e.target.value)}
                  sx={{ maxWidth: 220 }}
                  InputProps={{
                    startAdornment: <Typography sx={{ mr: 0.5 }}>{currencySymbol()}</Typography>,
                  }}
                />
                <Typography variant="caption" color="text.secondary">
                  Patient&apos;s share {formatCurrency(Math.max(0, split.net - split.coverage))}
                </Typography>
              </Stack>
            )}
          </Box>

          <Divider />

          <Typography
            variant="caption"
            sx={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, fontSize: 10 }}
          >
            Paying now
          </Typography>

          {/* Two boxes that know nothing about each other. That independence is
              the point: a partial payment from one side says nothing about what
              the other is doing. */}
          <PayerRow
            title="Patient"
            owes={split.patientOwes}
            amount={patientAmount}
            onAmount={setPatientAmount}
            method={patientMethod}
            onMethod={setPatientMethod}
          />
          {insured && (
            <PayerRow
              title={insurerName}
              owes={split.insurerOwes}
              amount={insurerAmount}
              onAmount={setInsurerAmount}
              method={insurerMethod}
              onMethod={setInsurerMethod}
              hint="Leave empty until the claim is actually paid"
            />
          )}

          <Box sx={{ px: 0.5 }}>
            <Stack direction="row" justifyContent="space-between">
              <Typography variant="caption" color="text.secondary">
                After this, still owed
              </Typography>
              <Typography variant="caption" color="text.secondary">
                patient {formatCurrency(Math.max(0, split.patientOwes - num(patientAmount)))}
                {insured
                  ? ` · ${insurerName} ${formatCurrency(
                      Math.max(0, split.insurerOwes - num(insurerAmount))
                    )}`
                  : ''}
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
