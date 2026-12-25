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
 * So: one amount box per payer, and they know nothing about each other. Type
 * £50 from the patient and the insurer's side does not move, because a part
 * payment from one says nothing about what the other is doing. A tick box asks
 * whether insurance is involved at all — for most charges it is not — and the
 * insurer's row stays hidden until it is ticked.
 *
 * The division is not a field you fill in. An insurer paying £300 is proof they
 * were covering £300, so the coverage follows the payment; typing that figure
 * twice was the last thing this form still asked for. The link runs one way and
 * upwards only — setting coverage records nothing, and an insurer who covers
 * £300 but has sent £120 stays covering £300, because lowering it would move
 * £180 of their debt onto the patient. That case is the only one the payment
 * cannot express, so the coverage sits behind a "change" link rather than in
 * everybody's way.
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
import { useAuth } from '../../contexts/AuthContext';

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
  // Taking money is not the same as deciding who owes it: without permission to
  // change bills, the split stays as whoever raised the charge set it.
  const canSplit = useAuth().hasPermission('manage_billing');
  const [insurance, setInsurance] = useState(patientInsurance || null);
  // Most charges have no insurance on them at all, and showing a split, an
  // insurer row and a second method to those is three controls asking about
  // something that does not apply.
  const [insured, setInsured] = useState(false);
  const [coverage, setCoverage] = useState('');
  // Hidden behind a link: paying £300 already says they cover £300, so the only
  // time this is needed is a claim part paid.
  const [editingCoverage, setEditingCoverage] = useState(false);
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
    const suggested =
      stored > 0 ? stored : canSplit && percent > 0 ? round2((net * percent) / 100) : 0;
    const start = previewSplit(item, suggested);

    setDate(localToday());
    setReference('');
    // Ticked when this charge already has a split, or when the patient has a
    // policy that would give it one. Otherwise the insurance half stays out of
    // the way.
    setInsured(suggested > 0 || num(item.claim_paid_amount) > 0);
    setCoverage(suggested > 0 ? suggested.toFixed(2) : '');
    setEditingCoverage(false);
    // The patient's box opens with what they owe — the payment the desk takes
    // twenty times a day, one press to record. The insurer's stays empty:
    // their money usually has not arrived yet, and a prefilled box that gets
    // recorded without being read is a claim marked paid that never was.
    setPatientAmount(start.patientOwes > 0 ? start.patientOwes.toFixed(2) : '');
    setInsurerAmount('');
  }, [item, insurance, canSplit]);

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
   * How the charge divides.
   *
   * One link between the halves, and it runs one way only: an insurer paying
   * £300 is proof they were covering at least £300, so the coverage follows
   * the payment. That is what stops the same number being typed twice, which
   * is all the separate coverage field was really asking for.
   *
   * It never runs backwards — setting coverage does not record a payment — and
   * the patient's box moves nothing at all. A two-way link cannot survive a
   * part payment: tying the boxes together meant £50 from the patient
   * concluded the insurer was sending the other £350, and part payments are
   * most of the reason anyone opens this twice.
   *
   * Raising only, never lowering. An insurer who covers £300 and sends £120 is
   * still covering £300; dropping it to £120 would move £180 of their debt
   * onto the patient's bill.
   */
  const coverageFromPayment = canSplit ? round2(alreadyInsurer + num(insurerAmount)) : 0;
  const effectiveCoverage = insured
    ? Math.min(net, Math.max(num(coverage), coverageFromPayment))
    : 0;
  const split = insured
    ? previewSplit(item, effectiveCoverage)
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
      if (canSplit && Math.abs(split.coverage - storedCoverage) > 0.004) {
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
        <Stack spacing={2} sx={{ mt: 1 }}>
          {/* Where this charge stands, moving as you type, so the answer to
              "where does this leave us" is never a sum done in your head. */}
          <Box sx={{ p: 2, bgcolor: 'action.hover', borderRadius: 2 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="baseline">
              <Typography variant="body2" color="text.secondary">
                Charge{discount > 0 ? ` (less ${formatCurrency(discount)} off)` : ''}
              </Typography>
              <Typography variant="h6" fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums' }}>
                {formatCurrency(split.net)}
              </Typography>
            </Stack>
            <Typography variant="caption" color="text.secondary">
              After this — patient owes{' '}
              <strong>{formatCurrency(Math.max(0, split.patientOwes - num(patientAmount)))}</strong>
              {insured && (
                <>
                  {' · '}
                  {insurerName} owes{' '}
                  <strong>
                    {formatCurrency(Math.max(0, split.insurerOwes - num(insurerAmount)))}
                  </strong>
                </>
              )}
            </Typography>
          </Box>

          {/* Two boxes that know nothing about each other. That independence is
              the point: a part payment from one side says nothing about what the
              other is doing. */}
          <PayerRow
            title="Patient"
            owes={split.patientOwes}
            amount={patientAmount}
            onAmount={setPatientAmount}
            method={patientMethod}
            onMethod={setPatientMethod}
          />

          {canSplit && (
            <FormControlLabel
              sx={{ ml: -1 }}
              control={
                <Checkbox
                  size="small"
                  checked={insured}
                  // Not once an insurer has actually paid on it. Unticking then
                  // would drop the coverage to zero and strand that payment
                  // outside every total.
                  disabled={alreadyInsurer > 0}
                  onChange={(e) => {
                    setInsured(e.target.checked);
                    if (!e.target.checked) {
                      setInsurerAmount('');
                      setCoverage('');
                    }
                  }}
                />
              }
              // Fixed wording. A label that rewrites itself when you tick it
              // makes you re-read the thing you just decided.
              label={<Typography variant="body2">Covered by insurance</Typography>}
            />
          )}

          {insured && (
            <>
              <PayerRow
                title={insurerName}
                owes={split.insurerOwes > 0 || !canSplit ? split.insurerOwes : remaining}
                amount={insurerAmount}
                onAmount={setInsurerAmount}
                method={insurerMethod}
                onMethod={setInsurerMethod}
                hint="Leave empty until the claim is actually paid"
              />

              {/* The coverage, which most of the time nobody needs to touch —
                  paying £300 says they cover £300. It is here for the case the
                  payment cannot express: covering £300 and having sent £120 so
                  far. */}
              {editingCoverage ? (
                <TextField
                  label={`${insurerName} covers, in total`}
                  type="number"
                  size="small"
                  autoFocus
                  value={coverage}
                  onChange={(e) => setCoverage(e.target.value)}
                  onBlur={() => setEditingCoverage(false)}
                  sx={{ maxWidth: 260 }}
                  InputProps={{
                    startAdornment: <Typography sx={{ mr: 0.5 }}>{currencySymbol()}</Typography>,
                  }}
                  helperText="Set this higher than the payment if more is still to come"
                />
              ) : (
                <Stack direction="row" spacing={1} alignItems="baseline" sx={{ mt: -1 }}>
                  <Typography variant="caption" color="text.secondary">
                    Covering {formatCurrency(split.coverage)} of {formatCurrency(split.net)}
                  </Typography>
                  {canSplit && (
                    <Button
                      size="small"
                      sx={{ minWidth: 0, p: 0.25, fontSize: 11 }}
                      onClick={() => {
                        setCoverage(split.coverage ? split.coverage.toFixed(2) : '');
                        setEditingCoverage(true);
                      }}
                    >
                      change
                    </Button>
                  )}
                </Stack>
              )}
            </>
          )}

          {remaining <= 0 && (
            <Alert severity="success" sx={{ borderRadius: 2 }}>
              This charge is fully settled — by the patient and by their insurer.
            </Alert>
          )}

          <Divider />

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
            <DateField
              label="Date received"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              size="small"
              sx={{ flex: 1 }}
              InputLabelProps={{ shrink: true }}
            />
            <TextField
              label="Reference"
              size="small"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              sx={{ flex: 1 }}
              placeholder="Receipt or transaction no."
            />
          </Stack>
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
