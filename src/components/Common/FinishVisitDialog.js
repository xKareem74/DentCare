import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  InputAdornment,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { addDays, addMonths, format, parseISO } from 'date-fns';
import {
  finishVisitAsync,
  getAppointmentsAsync,
  getBillingItemsAsync,
  getPatientByIdAsync,
  getPaymentPlansAsync,
  getProvidersAsync,
  getTreatmentPlansAsync,
} from '../../services/database';
import { syncChartForPlan } from '../../services/chartSync';
import { netAmount, outstanding, round2 } from '../../../public/billing-math';
import { currencySymbol, formatCurrency } from '../../utils/currency';
import {
  fromMinutes,
  getClinicHours,
  isClosedOn,
  timeLabel,
  toMinutes,
  visibleHours,
} from '../../utils/clinicHours';
import { useAuth } from '../../contexts/AuthContext';
import { useClinicInfoContext } from '../../contexts/ClinicInfoContext';
import DateField from './DateField';

/**
 * The end of a visit, on one screen: what was done, what it cost, what was
 * paid, and when they are coming back.
 *
 * That used to be four places — the calendar to complete it, the treatment
 * plan to tick the work, Billing to take the money and the calendar again to
 * book. Every "Finish visit" button opens this, so they all do the same.
 *
 * Nothing is charged by surprise. Work on the treatment plan brings the price
 * already agreed there, shown and editable; any other charge starts empty.
 * It is saved in one go, or not at all.
 */

const METHODS = [
  ['cash', 'Cash'],
  ['card', 'Card'],
  ['transfer', 'Bank transfer'],
  ['cheque', 'Cheque'],
  ['other', 'Other'],
];

const SOON = [
  ['1 week', (d) => addDays(d, 7)],
  ['2 weeks', (d) => addDays(d, 14)],
  ['1 month', (d) => addMonths(d, 1)],
  ['3 months', (d) => addMonths(d, 3)],
  ['6 months', (d) => addMonths(d, 6)],
];

const num = (value) => {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : 0;
};

const teethOf = (value) =>
  String(value || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

/** What a charge for this appointment would be called. */
export const chargeFromAppointment = (apt = {}) => ({
  description: apt.procedure_name
    ? `${apt.procedure_code ? `${apt.procedure_code} - ` : ''}${apt.procedure_name}`
    : `Appointment - ${apt.type || 'General Visit'}`,
});

/** A plan step with what is left of it: teeth still to do, money not yet charged. */
export function describeStep(step, bills) {
  const teeth = teethOf(step.teeth);
  let status = {};
  try {
    status = JSON.parse(step.teeth_status || '{}') || {};
  } catch {
    status = {};
  }
  const charged = bills
    .filter((b) => b.treatment_plan_id === step.id)
    .reduce((sum, b) => sum + netAmount(b), 0);
  return {
    ...step,
    remaining: teeth.filter((t) => status[t] !== 'completed'),
    perTooth: teeth.length > 0 ? num(step.cost) / teeth.length : num(step.cost),
    leftToCharge: round2(Math.max(0, num(step.cost) - charged)),
  };
}

/** The agreed price of the teeth done today, never past what is left to charge. */
export const suggestedPrice = (step, teeth) =>
  round2(Math.min(step.leftToCharge, step.perTooth * Math.max(1, teeth.length)));

const readable = (error) => {
  const text = String(error?.message || '').replace(/^.*?Error: /, '');
  if (/conflict/i.test(text))
    return 'The next visit clashes with another booking. Pick another time.';
  return text || 'Could not finish the visit.';
};

function Section({ title, children }) {
  return (
    <Box component="section">
      <Typography component="h3" sx={{ mb: 1, fontSize: 16, fontWeight: 600 }}>
        {title}
      </Typography>
      {children}
    </Box>
  );
}

const money = {
  startAdornment: <InputAdornment position="start">{currencySymbol()}</InputAdornment>,
};

function MoneyLine({ label, value, strong }) {
  return (
    <Stack direction="row" justifyContent="space-between" sx={{ fontWeight: strong ? 600 : 400 }}>
      <span>{label}</span>
      <span>{formatCurrency(value)}</span>
    </Stack>
  );
}

function FinishVisitDialog({ open, appointment, patientName, onClose, onCompleted }) {
  const { hasPermission } = useAuth();
  const { clinicInfo } = useClinicInfoContext();
  const canBill = hasPermission('manage_billing');
  const hours = getClinicHours(clinicInfo);

  const [record, setRecord] = useState(null);
  // { [step id]: { teeth: [...], amount: string | null } } — null follows the plan.
  const [work, setWork] = useState({});
  const [other, setOther] = useState({ description: '', amount: '' });
  const [insured, setInsured] = useState(false);
  const [pay, setPay] = useState({ amount: '', method: 'cash' });
  const [booking, setBooking] = useState(false);
  const [next, setNext] = useState({});
  const [dayBookings, setDayBookings] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !appointment) return undefined;
    let live = true;
    setRecord(null);
    setWork({});
    setOther({ description: chargeFromAppointment(appointment).description, amount: '' });
    setPay({ amount: '', method: 'cash' });
    setBooking(false);
    setNext({
      appointment_date: format(addDays(new Date(), 7), 'yyyy-MM-dd'),
      appointment_time: appointment.appointment_time || fromMinutes(hours.open * 60),
      duration: 30,
      provider_id: appointment.provider_id || '',
      procedure_name: '',
    });
    setError('');
    (async () => {
      const id = appointment.patient_id;
      const [patient, plans, bills, instalments, providers] = await Promise.all([
        getPatientByIdAsync(id),
        getTreatmentPlansAsync(id),
        getBillingItemsAsync(id),
        getPaymentPlansAsync(id),
        getProvidersAsync(),
      ]);
      if (!live) return;
      const onPlan = new Set(
        (instalments || [])
          .filter((p) => p.billing_id && (p.status || 'active') === 'active')
          .map((p) => p.billing_id)
      );
      const owed = (list) => round2(list.reduce((sum, b) => sum + outstanding(b), 0));
      setInsured(num(patient?.coverage_percent) > 0);
      setRecord({
        patient,
        steps: (plans || [])
          .filter(
            (p) => (p.type === 'step' || !p.type) && !['completed', 'cancelled'].includes(p.status)
          )
          .sort((a, b) => (a.step_order || 0) - (b.step_order || 0))
          .map((p) => describeStep(p, bills || [])),
        owed: owed((bills || []).filter((b) => !onPlan.has(b.id))),
        owedOnPlan: owed((bills || []).filter((b) => onPlan.has(b.id))),
        providers: (providers || []).filter((p) => p.is_active !== 0),
      });
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, appointment?.id]);

  useEffect(() => {
    if (!open || !booking || !next.appointment_date) return undefined;
    let live = true;
    getAppointmentsAsync(next.appointment_date).then((rows) => live && setDayBookings(rows || []));
    return () => {
      live = false;
    };
  }, [open, booking, next.appointment_date]);

  const steps = record?.steps || [];
  const chosen = steps.filter((s) => work[s.id]);
  const amountFor = (step) =>
    work[step.id].amount ?? String(suggestedPrice(step, work[step.id].teeth));

  const coverage = insured ? num(record?.patient?.coverage_percent) : 0;
  const charges = !canBill
    ? []
    : [
        ...chosen.map((step) => ({
          description: `${step.procedure_code ? `${step.procedure_code} - ` : ''}${
            step.procedure_name || 'Treatment'
          }${work[step.id].teeth.length > 0 ? ` (Teeth: ${work[step.id].teeth.join(', ')})` : ''}`,
          amount: round2(num(amountFor(step))),
          treatment_plan_id: step.id,
        })),
        {
          description:
            other.description.trim() || chargeFromAppointment(appointment || {}).description,
          amount: round2(num(other.amount)),
        },
      ]
        .filter((c) => c.amount > 0)
        .map((c) =>
          coverage > 0
            ? {
                ...c,
                insurance_portion: round2((c.amount * Math.min(coverage, 100)) / 100),
                insurer_id: record.patient.insurer_id || null,
              }
            : c
        );

  const todayTotal = round2(charges.reduce((sum, c) => sum + c.amount, 0));
  const insurerPays = round2(charges.reduce((sum, c) => sum + num(c.insurance_portion), 0));
  const toPay = round2((record?.owed || 0) + todayTotal - insurerPays);
  const paying = round2(num(pay.amount));
  const tooMuch = paying > toPay + 0.004;

  const clash = useMemo(() => {
    if (!booking) return null;
    const start = toMinutes(next.appointment_time);
    return dayBookings.find((a) => {
      if (['cancelled', 'no-show'].includes(a.status)) return false;
      if (String(a.provider_id ?? '') !== String(next.provider_id ?? '')) return false;
      const at = toMinutes(a.appointment_time);
      return start < at + (a.duration || 30) && start + Number(next.duration) > at;
    });
  }, [booking, dayBookings, next]);

  const times = [];
  const range = visibleHours(hours, next.appointment_time ? [{ ...next }] : []);
  for (let m = range.open * 60; m < range.close * 60; m += 15) times.push(fromMinutes(m));
  if (next.appointment_time && !times.includes(next.appointment_time)) {
    times.push(next.appointment_time);
    times.sort();
  }

  const needsDentist = booking && (record?.providers.length || 0) > 0 && !next.provider_id;
  const cannotSave =
    saving || !record || tooMuch || needsDentist || (booking && !next.appointment_date);

  const toggleStep = (step) =>
    setWork((prev) => {
      const copy = { ...prev };
      if (copy[step.id]) delete copy[step.id];
      else copy[step.id] = { teeth: step.remaining, amount: null };
      return copy;
    });

  const toggleTooth = (step, tooth) =>
    setWork((prev) => {
      const { teeth } = prev[step.id];
      const now = teeth.includes(tooth) ? teeth.filter((t) => t !== tooth) : [...teeth, tooth];
      // Doing none of the teeth is not doing the step.
      if (now.length === 0) return prev;
      return { ...prev, [step.id]: { teeth: now, amount: null } };
    });

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      await finishVisitAsync(appointment.id, {
        steps: chosen.map((s) => ({ id: s.id, teeth: work[s.id].teeth.join(', ') })),
        charges,
        payment: canBill && paying > 0 ? { amount: paying, method: pay.method } : undefined,
        next: booking
          ? {
              ...next,
              provider_id: next.provider_id || null,
              type: '',
              // The clash is on screen, with what saving will do.
              allow_overlap: clash ? true : undefined,
            }
          : undefined,
      });
    } catch (e) {
      setError(readable(e));
      setSaving(false);
      return;
    }
    // Saved. The chart follows the plan; if it cannot, the visit still stands.
    for (const step of chosen) {
      try {
        await syncChartForPlan(appointment.patient_id, {
          ...step,
          teeth: work[step.id].teeth.join(', '),
        });
      } catch (e) {
        console.warn('Could not update the dental chart:', e);
      }
    }
    setSaving(false);
    onCompleted?.({ charged: todayTotal > 0 });
    onClose?.();
  };

  const setNextField = (field) => (e) => setNext((prev) => ({ ...prev, [field]: e.target.value }));

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>
        Finish visit{patientName ? ': ' : ''}
        <span dir="auto">{patientName}</span>
      </DialogTitle>

      <DialogContent dividers>
        <Stack spacing={3}>
          <Section title="Work done today">
            {record && steps.length === 0 && (
              <Typography color="text.secondary" sx={{ fontSize: 14 }}>
                Nothing is waiting on the treatment plan.
              </Typography>
            )}
            <Stack spacing={0.5}>
              {steps.map((step) => {
                const done = work[step.id];
                return (
                  <Box key={step.id}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <FormControlLabel
                        sx={{ flex: 1, minWidth: 0, mr: 0 }}
                        control={
                          <Checkbox checked={Boolean(done)} onChange={() => toggleStep(step)} />
                        }
                        label={
                          <>
                            <span dir="auto">{step.procedure_name || 'Treatment'}</span>
                            {step.remaining.length > 0 && (
                              <Typography
                                component="span"
                                sx={{ ml: 1, fontSize: 14, color: 'text.secondary' }}
                              >
                                {step.remaining.length === 1 ? 'tooth' : 'teeth'}{' '}
                                {step.remaining.join(', ')}
                              </Typography>
                            )}
                          </>
                        }
                      />
                      {done && canBill && step.leftToCharge <= 0 && num(step.cost) > 0 && (
                        <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>
                          Already charged
                        </Typography>
                      )}
                      {done && canBill && !(step.leftToCharge <= 0 && num(step.cost) > 0) && (
                        <TextField
                          size="small"
                          type="number"
                          value={amountFor(step)}
                          onChange={(e) =>
                            setWork((prev) => ({
                              ...prev,
                              [step.id]: { ...prev[step.id], amount: e.target.value },
                            }))
                          }
                          inputProps={{ min: 0, 'aria-label': `Charge for ${step.procedure_name}` }}
                          InputProps={money}
                          sx={{ width: 130 }}
                        />
                      )}
                    </Stack>
                    {done && step.remaining.length > 1 && (
                      <Stack
                        direction="row"
                        flexWrap="wrap"
                        useFlexGap
                        spacing={0.75}
                        alignItems="center"
                        sx={{ pl: 4, pb: 1 }}
                      >
                        <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>
                          Which teeth?
                        </Typography>
                        {step.remaining.map((tooth) => {
                          const on = done.teeth.includes(tooth);
                          return (
                            <Chip
                              key={tooth}
                              label={tooth}
                              aria-pressed={on}
                              color={on ? 'primary' : 'default'}
                              variant={on ? 'filled' : 'outlined'}
                              onClick={() => toggleTooth(step, tooth)}
                            />
                          );
                        })}
                      </Stack>
                    )}
                  </Box>
                );
              })}
            </Stack>
            {canBill && (
              <Stack direction="row" spacing={1.5} sx={{ mt: 1.5 }}>
                <TextField
                  size="small"
                  fullWidth
                  label={steps.length > 0 ? 'Anything else to charge for' : 'Charge for'}
                  value={other.description}
                  onChange={(e) => setOther({ ...other, description: e.target.value })}
                  inputProps={{ dir: 'auto' }}
                />
                <TextField
                  size="small"
                  type="number"
                  label="Amount"
                  value={other.amount}
                  onChange={(e) => setOther({ ...other, amount: e.target.value })}
                  inputProps={{ min: 0 }}
                  InputProps={money}
                  InputLabelProps={{ shrink: true }}
                  sx={{ width: 160, flexShrink: 0 }}
                />
              </Stack>
            )}
          </Section>

          {canBill && record && (
            <Section title="Payment">
              <Stack spacing={0.75} sx={{ mb: 2 }}>
                {record.owed > 0 && <MoneyLine label="Owed from before" value={record.owed} />}
                {todayTotal > 0 && <MoneyLine label="Today" value={todayTotal} />}
                {num(record.patient?.coverage_percent) > 0 && todayTotal > 0 && (
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <FormControlLabel
                      control={
                        <Checkbox
                          size="small"
                          checked={insured}
                          onChange={(e) => setInsured(e.target.checked)}
                        />
                      }
                      label={`${record.patient.insurer_name || 'Insurance'} covers ${record.patient.coverage_percent}% of today`}
                    />
                    <span>{insurerPays > 0 ? `-${formatCurrency(insurerPays)}` : ''}</span>
                  </Stack>
                )}
                <MoneyLine label="To pay" value={toPay} strong />
                {record.owedOnPlan > 0 && (
                  <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>
                    Another {formatCurrency(record.owedOnPlan)} is being paid in instalments. Take
                    those in the patient&apos;s Billing tab.
                  </Typography>
                )}
              </Stack>
              {toPay > 0 && (
                <Stack direction="row" spacing={1.5} alignItems="flex-start">
                  <TextField
                    size="small"
                    type="number"
                    label="Paid now"
                    value={pay.amount}
                    onChange={(e) => setPay({ ...pay, amount: e.target.value })}
                    error={tooMuch}
                    helperText={tooMuch ? `Only ${formatCurrency(toPay)} is owed` : ''}
                    inputProps={{ min: 0 }}
                    InputProps={money}
                    InputLabelProps={{ shrink: true }}
                    sx={{ flex: 1 }}
                  />
                  <TextField
                    size="small"
                    select
                    label="How"
                    value={pay.method}
                    onChange={(e) => setPay({ ...pay, method: e.target.value })}
                    sx={{ flex: 1 }}
                  >
                    {METHODS.map(([value, label]) => (
                      <MenuItem key={value} value={value}>
                        {label}
                      </MenuItem>
                    ))}
                  </TextField>
                  <Button
                    variant="outlined"
                    onClick={() => setPay({ ...pay, amount: toPay.toFixed(2) })}
                    sx={{ flexShrink: 0 }}
                  >
                    All of it
                  </Button>
                </Stack>
              )}
            </Section>
          )}

          <Box component="section">
            <FormControlLabel
              control={<Switch checked={booking} onChange={(e) => setBooking(e.target.checked)} />}
              label={
                <Typography sx={{ fontSize: 16, fontWeight: 600 }}>Book the next visit</Typography>
              }
            />
            {booking && (
              <Stack spacing={2} sx={{ mt: 1.5 }}>
                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                  {SOON.map(([label, from]) => {
                    const date = format(from(new Date()), 'yyyy-MM-dd');
                    const on = next.appointment_date === date;
                    return (
                      <Chip
                        key={label}
                        label={label}
                        aria-pressed={on}
                        color={on ? 'primary' : 'default'}
                        variant={on ? 'filled' : 'outlined'}
                        onClick={() => setNext({ ...next, appointment_date: date })}
                      />
                    );
                  })}
                </Stack>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                  <DateField
                    label="Date"
                    size="small"
                    value={next.appointment_date}
                    onChange={setNextField('appointment_date')}
                  />
                  <TextField
                    select
                    fullWidth
                    size="small"
                    label="Time"
                    value={next.appointment_time}
                    onChange={setNextField('appointment_time')}
                  >
                    {times.map((t) => (
                      <MenuItem key={t} value={t}>
                        {timeLabel(t)}
                      </MenuItem>
                    ))}
                  </TextField>
                  <TextField
                    select
                    fullWidth
                    size="small"
                    label="Length"
                    value={next.duration}
                    onChange={setNextField('duration')}
                  >
                    {[15, 30, 45, 60, 90, 120].map((m) => (
                      <MenuItem key={m} value={m}>
                        {m} minutes
                      </MenuItem>
                    ))}
                  </TextField>
                </Stack>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                  {record?.providers.length > 0 && (
                    <TextField
                      select
                      fullWidth
                      size="small"
                      label="Dentist"
                      value={
                        record.providers.some((p) => p.id === next.provider_id)
                          ? next.provider_id
                          : ''
                      }
                      onChange={setNextField('provider_id')}
                      error={needsDentist}
                    >
                      {record.providers.map((p) => (
                        <MenuItem key={p.id} value={p.id}>
                          {p.name}
                        </MenuItem>
                      ))}
                    </TextField>
                  )}
                  <Autocomplete
                    freeSolo
                    fullWidth
                    size="small"
                    options={[
                      ...new Set(
                        steps
                          .filter(
                            (s) => !work[s.id] || work[s.id].teeth.length < s.remaining.length
                          )
                          .map((s) => s.procedure_name)
                          .filter(Boolean)
                      ),
                    ]}
                    inputValue={next.procedure_name || ''}
                    onInputChange={(_, value) =>
                      setNext((prev) => ({ ...prev, procedure_name: value }))
                    }
                    renderInput={(params) => <TextField {...params} label="What for (optional)" />}
                  />
                </Stack>
                {isClosedOn(hours, next.appointment_date) && (
                  <Alert severity="info">
                    The clinic is closed on {format(parseISO(next.appointment_date), 'EEEE')}s.
                  </Alert>
                )}
                {clash && (
                  <Alert severity="warning">
                    {clash.patient_name} is already booked at {timeLabel(clash.appointment_time)}.
                    Pick another time, or save to book both.
                  </Alert>
                )}
              </Stack>
            )}
          </Box>

          {error && <Alert severity="error">{error} Nothing was saved.</Alert>}
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button variant="contained" onClick={handleSave} disabled={cannotSave}>
          {paying > 0 && !tooMuch ? `Finish and take ${formatCurrency(paying)}` : 'Finish visit'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default FinishVisitDialog;
