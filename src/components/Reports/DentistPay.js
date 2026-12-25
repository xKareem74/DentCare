import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  MenuItem,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { addMonths, format, parseISO } from 'date-fns';
import {
  addDentistPayoutAsync,
  deleteDentistPayoutAsync,
  getDentistPayReportAsync,
  setDentistPayAsync,
  setLabRequestDentistAsync,
  updateBillingItemAsync,
} from '../../services/database';
import { useDataSync } from '../../hooks/useDataSync';
import { currencySymbol, formatCurrency } from '../../utils/currency';
import { niceDate } from '../../utils/niceDate';
import ConfirmDialog from '../Common/ConfirmDialog';
import DateField from '../Common/DateField';
import Section from '../PatientDetail/Section';

const monthKey = (date) => format(date, 'yyyy-MM');
const monthName = (key) => format(parseISO(`${key}-01`), 'MMMM yyyy');

const describeTerms = (d) => {
  if (d.pay_type === 'percent') {
    return `${d.rate}% of ${d.basis === 'done' ? 'work done' : 'money collected'}, after lab costs`;
  }
  if (d.pay_type === 'salary') return `Salary of ${formatCurrency(d.rate)} a month`;
  return 'Pay not set';
};

function TermsDialog({ dentist, month, onClose }) {
  const [type, setType] = useState(dentist.pay_type === 'none' ? 'percent' : dentist.pay_type);
  const [rate, setRate] = useState(dentist.rate || '');
  const [basis, setBasis] = useState(dentist.basis);
  const [from, setFrom] = useState(month);
  const [error, setError] = useState('');

  const save = async () => {
    try {
      await setDentistPayAsync({
        provider_id: dentist.provider_id,
        pay_type: type,
        rate: Number(rate),
        basis,
        from_month: from,
      });
      onClose();
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>How {dentist.name} is paid</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <RadioGroup value={type} onChange={(e) => setType(e.target.value)}>
            <FormControlLabel value="percent" control={<Radio />} label="A percentage" />
            <FormControlLabel value="salary" control={<Radio />} label="A monthly salary" />
            <FormControlLabel value="none" control={<Radio />} label="Not worked out here" />
          </RadioGroup>
          {type !== 'none' && (
            <TextField
              type="number"
              label={type === 'percent' ? 'Percentage' : 'Salary each month'}
              value={rate}
              onChange={(e) => setRate(e.target.value)}
              inputProps={{ min: 0 }}
              InputLabelProps={{ shrink: true }}
              InputProps={
                type === 'percent'
                  ? { endAdornment: <InputAdornment position="end">%</InputAdornment> }
                  : {
                      startAdornment: (
                        <InputAdornment position="start">{currencySymbol()}</InputAdornment>
                      ),
                    }
              }
            />
          )}
          {type === 'percent' && (
            <TextField
              select
              label="A percentage of"
              value={basis}
              onChange={(e) => setBasis(e.target.value)}
              helperText={
                basis === 'collected'
                  ? 'They earn when the patient or insurer pays. Lab costs come off first.'
                  : 'They earn as soon as the work is charged, paid or not. Lab costs come off first.'
              }
            >
              <MenuItem value="collected">Money collected</MenuItem>
              <MenuItem value="done">Work done</MenuItem>
            </TextField>
          )}
          <TextField
            select
            label="Starting from"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            helperText="Earlier months keep what was set before."
          >
            {[-6, -5, -4, -3, -2, -1, 0, 1].map((n) => {
              const key = monthKey(addMonths(parseISO(`${month}-01`), n));
              return (
                <MenuItem key={key} value={key}>
                  {monthName(key)}
                </MenuItem>
              );
            })}
          </TextField>
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save}>
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function PayoutDialog({ dentist, month, onClose }) {
  const [amount, setAmount] = useState(dentist.owed > 0 ? dentist.owed.toFixed(2) : '');
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [method, setMethod] = useState('cash');
  const [asExpense, setAsExpense] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const over = Number(amount) > dentist.owed + 0.004;

  const save = async () => {
    setBusy(true);
    try {
      await addDentistPayoutAsync({
        provider_id: dentist.provider_id,
        month,
        amount: Number(amount),
        paid_at: date,
        method,
        add_expense: asExpense,
      });
      onClose();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="xs">
      <DialogTitle>
        Pay {dentist.name} for {monthName(month)}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField
            type="number"
            label="Amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputProps={{ min: 0 }}
            InputLabelProps={{ shrink: true }}
            InputProps={{
              startAdornment: <InputAdornment position="start">{currencySymbol()}</InputAdornment>,
            }}
            helperText={
              over
                ? `More than the ${formatCurrency(Math.max(0, dentist.owed))} still owed`
                : dentist.earlier > 0
                  ? `Includes ${formatCurrency(dentist.earlier)} from earlier months`
                  : ' '
            }
          />
          <DateField label="Paid on" value={date} onChange={(e) => setDate(e.target.value)} />
          <TextField select label="How" value={method} onChange={(e) => setMethod(e.target.value)}>
            <MenuItem value="cash">Cash</MenuItem>
            <MenuItem value="transfer">Bank transfer</MenuItem>
            <MenuItem value="cheque">Cheque</MenuItem>
          </TextField>
          <FormControlLabel
            control={
              <Checkbox checked={asExpense} onChange={(e) => setAsExpense(e.target.checked)} />
            }
            label="Add it to Expenses, under Salaries"
          />
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant="contained" onClick={save} disabled={busy || !(Number(amount) > 0)}>
          Record payment
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function Amount({ label, value, strong }) {
  return (
    <Box sx={{ minWidth: 96 }}>
      <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>{label}</Typography>
      <Typography sx={{ fontSize: strong ? 20 : 16, fontWeight: 600 }}>
        {formatCurrency(value)}
      </Typography>
    </Box>
  );
}

function Line({ children, amount }) {
  return (
    <Stack
      direction="row"
      justifyContent="space-between"
      spacing={2}
      sx={{ py: 0.75, borderTop: '1px solid', borderColor: 'divider', fontSize: 14 }}
    >
      <span>{children}</span>
      <span>{formatCurrency(amount)}</span>
    </Stack>
  );
}

function Dentist({ dentist, onTerms, onPay, onUndo }) {
  const [open, setOpen] = useState(false);
  const d = dentist;
  const hasPay = d.pay_type !== 'none';
  const share = d.pay_type === 'percent';
  const details = share ? d.lines.length + d.lab_lines.length : 0;
  return (
    <Box sx={{ py: 2, borderTop: '1px solid', borderColor: 'divider' }}>
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={2}
        alignItems={{ xs: 'flex-start', md: 'center' }}
      >
        <Box sx={{ flex: 1, minWidth: 180 }}>
          <Typography dir="auto" sx={{ fontSize: 16, fontWeight: 600 }}>
            {d.name}
          </Typography>
          <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>{describeTerms(d)}</Typography>
        </Box>
        {(hasPay || d.paid > 0 || d.earlier !== 0) && (
          <Stack direction="row" spacing={2.5} flexWrap="wrap" useFlexGap>
            {d.pay_type === 'percent' && (
              <Amount label={d.basis === 'done' ? 'Work done' : 'Collected'} value={d.base} />
            )}
            {d.lab > 0 && <Amount label="Lab costs" value={-d.lab} />}
            <Amount label="Earned" value={d.earned} />
            {d.earlier !== 0 && <Amount label="From earlier months" value={d.earlier} />}
            <Amount label="Paid" value={d.paid} />
            {d.paid_later > 0 && <Amount label="Paid since" value={d.paid_later} />}
            {d.owed < 0 ? (
              <Amount label="Comes off next month" value={-d.owed} strong />
            ) : (
              <Amount label="Still owed" value={d.owed} strong />
            )}
          </Stack>
        )}
        <Stack direction="row" spacing={1}>
          {d.owed > 0 && (
            <Button variant="contained" onClick={() => onPay(d)}>
              Pay
            </Button>
          )}
          <Button variant={hasPay ? 'text' : 'outlined'} onClick={() => onTerms(d)}>
            {hasPay ? 'Change' : 'Set pay'}
          </Button>
        </Stack>
      </Stack>
      {details + d.payouts.length > 0 && (
        <>
          <Button size="small" onClick={() => setOpen(!open)} aria-expanded={open} sx={{ mt: 0.5 }}>
            {open ? 'Hide details' : 'Show details'}
          </Button>
          <Collapse in={open} unmountOnExit>
            <Box sx={{ mt: 1, pl: { md: 2 } }}>
              {d.pay_type === 'percent' &&
                d.lines.map((l) => (
                  <Line key={l.id} amount={l.amount}>
                    {niceDate(l.date)}, <bdi>{l.patient_name}</bdi>, {l.description}
                    {l.amount < 0 ? ' (money given back)' : ''}
                  </Line>
                ))}
              {share &&
                d.lab_lines.map((l) => (
                  <Line key={`lab-${l.id}`} amount={-l.amount}>
                    {niceDate(l.date)}, <bdi>{l.patient_name}</bdi>, lab cost for {l.description}
                  </Line>
                ))}
              {d.payouts.map((p) => (
                <Line key={`paid-${p.id}`} amount={p.amount}>
                  <strong>Paid to dentist</strong> {niceDate(p.paid_at)}
                  <Button size="small" onClick={() => onUndo(p)} sx={{ ml: 1 }}>
                    Undo
                  </Button>
                </Line>
              ))}
            </Box>
          </Collapse>
        </>
      )}
    </Box>
  );
}

/** What each dentist earned in a month, and what is left to pay them. */
function DentistPay() {
  const months = useMemo(
    () => Array.from({ length: 24 }, (_, i) => monthKey(addMonths(new Date(), -i))),
    []
  );
  const [month, setMonth] = useState(months[0]);
  const [report, setReport] = useState(null);
  const [terms, setTerms] = useState(null);
  const [paying, setPaying] = useState(null);
  const [undoing, setUndoing] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => setReport(await getDentistPayReportAsync(month)), [month]);
  useEffect(() => {
    load();
  }, [load]);
  useDataSync(load);

  const dentists = report?.dentists || [];
  const unassigned = report?.unassigned || [];
  const byShare = dentists.some((d) => d.pay_type === 'percent');

  return (
    <Stack spacing={3}>
      {error && (
        <Alert severity="error" onClose={() => setError('')}>
          {error}
        </Alert>
      )}
      <Section
        title="Dentist pay"
        hint={
          month === months[0]
            ? 'This month so far. Only the administrator can see this.'
            : 'Only the administrator can see this.'
        }
        actions={
          <TextField
            select
            size="small"
            label="Month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            sx={{ minWidth: 180 }}
          >
            {months.map((m) => (
              <MenuItem key={m} value={m}>
                {monthName(m)}
              </MenuItem>
            ))}
          </TextField>
        }
      >
        {report && dentists.length === 0 && (
          <Typography color="text.secondary">
            Add your dentists in Settings, under Providers.
          </Typography>
        )}
        {dentists.map((d) => (
          <Dentist
            key={d.provider_id}
            dentist={d}
            onTerms={setTerms}
            onPay={setPaying}
            onUndo={setUndoing}
          />
        ))}
      </Section>

      {byShare && unassigned.length > 0 && (
        <Section
          title="Whose work was this?"
          hint="These don't say which dentist they belong to, so they count for nobody yet."
        >
          {unassigned.map((u) => (
            <Stack
              key={u.lab_request_id ? `lab-${u.lab_request_id}` : u.billing_id}
              direction={{ xs: 'column', sm: 'row' }}
              alignItems={{ xs: 'stretch', sm: 'center' }}
              spacing={2}
              sx={{ py: 1.25, borderTop: '1px solid', borderColor: 'divider' }}
            >
              <Typography sx={{ flex: 1, fontSize: 14 }}>
                {niceDate(u.date)}, <bdi>{u.patient_name}</bdi>,{' '}
                {u.lab_request_id ? `lab cost for ${u.description}` : u.description},{' '}
                {formatCurrency(u.amount)}
              </Typography>
              <TextField
                select
                size="small"
                label="Dentist"
                value=""
                onChange={async (e) => {
                  try {
                    if (u.lab_request_id) {
                      await setLabRequestDentistAsync(u.lab_request_id, e.target.value);
                    } else {
                      await updateBillingItemAsync(u.billing_id, { provider_id: e.target.value });
                    }
                  } catch (err) {
                    setError(err.message);
                  }
                  load();
                }}
                sx={{ minWidth: 200 }}
              >
                {dentists.map((d) => (
                  <MenuItem key={d.provider_id} value={d.provider_id}>
                    {d.name}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
          ))}
        </Section>
      )}

      {terms && (
        <TermsDialog
          dentist={terms}
          month={month}
          onClose={() => {
            setTerms(null);
            load();
          }}
        />
      )}
      {paying && (
        <PayoutDialog
          dentist={paying}
          month={month}
          onClose={() => {
            setPaying(null);
            load();
          }}
        />
      )}
      <ConfirmDialog
        open={Boolean(undoing)}
        onClose={() => setUndoing(null)}
        onConfirm={async () => {
          const { id } = undoing;
          setUndoing(null);
          await deleteDentistPayoutAsync(id).catch((e) => setError(e.message));
          load();
        }}
        title="Undo this payment?"
        message="Use this if the money was never handed over. If it was added to Expenses, it is taken off there too."
        confirmText="Undo payment"
        cancelText="Keep it"
        variant="warning"
      />
    </Stack>
  );
}

export default DentistPay;
