import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import { addDays, format } from 'date-fns';
import {
  acceptQuoteAsync,
  deleteQuoteAsync,
  getDentalChartAsync,
  getProcedureTemplatesAsync,
  getQuotesAsync,
  saveQuoteAsync,
  setQuoteStatusAsync,
} from '../../services/database';
import { syncChartForPlan } from '../../services/chartSync';
import { useDataSync } from '../../hooks/useDataSync';
import { useClinicInfoContext } from '../../contexts/ClinicInfoContext';
import { currencySymbol, formatCurrency } from '../../utils/currency';
import { documentName, patientFullName } from '../../utils/documentName';
import { printHtml } from '../../utils/printHtml';
import { niceDate } from '../../utils/niceDate';
import { loadPriceLists, priceForProcedure } from '../Settings/PriceListManagement';
import ConfirmDialog from '../Common/ConfirmDialog';
import DateField from '../Common/DateField';
import TeethPickerDialog from '../Common/TeethPickerDialog';
import { teethList } from './TreatmentEditor';
import { buildQuoteHtml, quoteTotals } from './quotePrint';
import Section from './Section';

const today = () => format(new Date(), 'yyyy-MM-dd');
const blank = () => ({ procedure_code: '', procedure_name: '', teeth: '', cost: '', unit: '' });

const tagsOf = (patient) => {
  if (Array.isArray(patient.tags)) return patient.tags;
  try {
    return JSON.parse(patient.tags || '[]') || [];
  } catch {
    return [];
  }
};

const money = {
  startAdornment: <InputAdornment position="start">{currencySymbol()}</InputAdornment>,
};

function QuoteEditor({ patient, quote, onClose, onSaved }) {
  const [items, setItems] = useState(() =>
    quote ? quote.items.map((i) => ({ ...blank(), ...i })) : [blank()]
  );
  const [discount, setDiscount] = useState(quote?.discount || '');
  const [validUntil, setValidUntil] = useState(
    quote ? quote.valid_until || '' : format(addDays(new Date(), 30), 'yyyy-MM-dd')
  );
  const [notes, setNotes] = useState(quote?.notes || '');
  const [procedures, setProcedures] = useState([]);
  const [prices, setPrices] = useState([]);
  const [chart, setChart] = useState({});
  const [picking, setPicking] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const [p, lists, c] = await Promise.all([
        getProcedureTemplatesAsync(),
        loadPriceLists(),
        getDentalChartAsync(patient.id),
      ]);
      setProcedures(p || []);
      setPrices(lists || []);
      setChart(c || {});
    })();
  }, [patient.id]);

  const change = (index, patch) =>
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));

  // The price is per tooth, so three fillings cost three times one.
  const priced = (unit, teeth) =>
    unit === '' ? {} : { cost: Number(unit) * Math.max(1, teethList(teeth).length) };

  const chosen = items.filter((i) => i.procedure_name.trim());
  const totals = quoteTotals({ items: chosen, discount });

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const id = await saveQuoteAsync({
        id: quote?.id,
        patient_id: patient.id,
        items: chosen.map(({ unit: _unit, ...item }) => item),
        discount: Number(discount) || 0,
        valid_until: validUntil,
        notes: notes.trim(),
      });
      onSaved(id);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="md">
      <DialogTitle>{quote ? `Change quote ${quote.id}` : 'New price quote'}</DialogTitle>
      <DialogContent>
        <Stack spacing={1.5} sx={{ mt: 1 }}>
          {items.map((item, i) => (
            <Stack
              // Rows have no identity of their own until they are saved.
              // eslint-disable-next-line react/no-array-index-key
              key={i}
              direction={{ xs: 'column', sm: 'row' }}
              spacing={1.5}
              alignItems={{ xs: 'stretch', sm: 'center' }}
            >
              <Autocomplete
                freeSolo
                sx={{ flex: 2 }}
                options={procedures}
                getOptionLabel={(o) => (typeof o === 'string' ? o : o.name || '')}
                getOptionKey={(o) => o.id || o}
                inputValue={item.procedure_name}
                onInputChange={(_, value, reason) =>
                  reason !== 'reset' && change(i, { procedure_name: value, procedure_code: '' })
                }
                onChange={(_, o) => {
                  if (!o || typeof o === 'string') return;
                  const unit = priceForProcedure(prices, o.code, tagsOf(patient)) ?? o.cost ?? '';
                  change(i, {
                    procedure_code: o.code,
                    procedure_name: o.name,
                    unit,
                    ...priced(unit, item.teeth),
                  });
                }}
                renderInput={(params) => <TextField {...params} size="small" label="Treatment" />}
              />
              <TextField
                size="small"
                label="Teeth"
                value={item.teeth}
                onClick={() => setPicking(i)}
                InputProps={{ readOnly: true }}
                sx={{ flex: 1 }}
              />
              <TextField
                size="small"
                type="number"
                label="Price"
                value={item.cost}
                onChange={(e) => change(i, { cost: e.target.value, unit: '' })}
                inputProps={{ min: 0 }}
                InputProps={money}
                InputLabelProps={{ shrink: true }}
                sx={{ flex: 1 }}
              />
              <IconButton
                aria-label={`Remove line ${i + 1}`}
                disabled={items.length === 1}
                onClick={() => setItems((prev) => prev.filter((_, n) => n !== i))}
              >
                <CloseIcon />
              </IconButton>
            </Stack>
          ))}
          <Button
            startIcon={<AddIcon />}
            onClick={() => setItems((prev) => [...prev, blank()])}
            sx={{ alignSelf: 'flex-start' }}
          >
            Add another treatment
          </Button>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              fullWidth
              size="small"
              type="number"
              label="Discount"
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
              inputProps={{ min: 0 }}
              InputProps={money}
              InputLabelProps={{ shrink: true }}
            />
            <DateField
              size="small"
              label="Good until"
              value={validUntil}
              onChange={(e) => setValidUntil(e.target.value)}
            />
          </Stack>
          <TextField
            multiline
            minRows={2}
            label="Notes for the patient (optional)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            inputProps={{ dir: 'auto' }}
          />
          <Typography sx={{ fontSize: 17, fontWeight: 600, textAlign: 'right' }}>
            Total {formatCurrency(totals.due)}
          </Typography>
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant="contained" onClick={save} disabled={busy || chosen.length === 0}>
          Save quote
        </Button>
      </DialogActions>
      {picking !== null && (
        <TeethPickerDialog
          open
          onClose={() => setPicking(null)}
          selectedTeeth={items[picking].teeth}
          dentalChart={chart}
          onSelect={(teeth) => {
            change(picking, { teeth, ...priced(items[picking].unit, teeth) });
            setPicking(null);
          }}
        />
      )}
    </Dialog>
  );
}

/** What treatment would cost, before anybody has agreed to it. */
function Quotes({ patient, onOpenTab }) {
  const { clinicInfo } = useClinicInfoContext();
  const [quotes, setQuotes] = useState(null);
  const [editing, setEditing] = useState(null);
  const [asking, setAsking] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => setQuotes(await getQuotesAsync(patient.id)), [patient.id]);
  useEffect(() => {
    load();
  }, [load]);
  useDataSync(load);

  const attempt = async (action) => {
    setError('');
    try {
      await action();
    } catch (e) {
      setError(e.message);
    }
    load();
  };

  const accept = (quote) =>
    attempt(async () => {
      await acceptQuoteAsync(quote.id);
      // The work is planned now, so the teeth say so on the chart.
      for (const item of quote.items) await syncChartForPlan(patient.id, item);
    });

  const stateOf = (quote) => {
    if (quote.status === 'accepted') {
      return [`Accepted ${niceDate(quote.decided_at)}, on the treatment plan`, 'success.main'];
    }
    if (quote.status === 'declined') {
      return [`Declined ${niceDate(quote.decided_at)}`, 'text.secondary'];
    }
    if (quote.valid_until && quote.valid_until < today()) {
      return [`Ran out ${niceDate(quote.valid_until)}`, 'warning.dark'];
    }
    return [
      quote.valid_until ? `Good until ${niceDate(quote.valid_until)}` : 'Waiting for an answer',
      'text.secondary',
    ];
  };

  return (
    <Section
      title="Price quotes"
      hint="Nothing is charged. When the patient accepts, the work goes on their treatment plan."
      actions={
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing({})}>
          New quote
        </Button>
      }
    >
      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>
          {error}
        </Alert>
      )}
      {quotes?.length === 0 && <Typography color="text.secondary">No quotes yet.</Typography>}
      {(quotes || []).map((quote, i) => {
        const [state, color] = stateOf(quote);
        const open = quote.status === 'open';
        return (
          <Box
            key={quote.id}
            sx={{ py: 1.75, borderTop: i ? '1px solid' : 0, borderColor: 'divider' }}
          >
            <Stack direction="row" justifyContent="space-between" spacing={2}>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontWeight: 600 }}>
                  Quote {quote.id}, {niceDate(quote.quote_date)}
                </Typography>
                <Typography dir="auto" sx={{ fontSize: 14 }}>
                  {quote.items
                    .map((item) => item.procedure_name + (item.teeth ? ` (${item.teeth})` : ''))
                    .join(', ')}
                </Typography>
                <Typography sx={{ fontSize: 14, color }}>{state}</Typography>
              </Box>
              <Typography sx={{ fontSize: 18, fontWeight: 600 }}>
                {formatCurrency(quoteTotals(quote).due)}
              </Typography>
            </Stack>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
              {open && (
                <Button variant="outlined" onClick={() => accept(quote)}>
                  Patient accepts
                </Button>
              )}
              <Button
                onClick={() =>
                  printHtml(buildQuoteHtml(quote, patient, clinicInfo), {
                    filename: documentName(`Quote ${quote.id}`, patientFullName(patient)),
                  })
                }
              >
                Print
              </Button>
              {open && <Button onClick={() => setEditing(quote)}>Change</Button>}
              {open && (
                <Button onClick={() => attempt(() => setQuoteStatusAsync(quote.id, 'declined'))}>
                  Declined
                </Button>
              )}
              {quote.status === 'declined' && (
                <Button onClick={() => attempt(() => setQuoteStatusAsync(quote.id, 'open'))}>
                  Reopen
                </Button>
              )}
              {quote.status === 'accepted' ? (
                <Button onClick={() => onOpenTab('treatments')}>Open treatment plan</Button>
              ) : (
                <Button color="error" onClick={() => setAsking(quote)}>
                  Delete
                </Button>
              )}
            </Stack>
          </Box>
        );
      })}
      {editing && (
        <QuoteEditor
          patient={patient}
          quote={editing.id ? editing : null}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
      <ConfirmDialog
        open={Boolean(asking)}
        onClose={() => setAsking(null)}
        onConfirm={() => {
          const { id } = asking;
          setAsking(null);
          attempt(() => deleteQuoteAsync(id));
        }}
        title="Delete this quote?"
        message="If the patient said no, you can mark it Declined instead and keep the record."
        confirmText="Delete"
        variant="danger"
      />
    </Section>
  );
}

export default Quotes;
