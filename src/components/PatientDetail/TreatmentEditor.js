/**
 * One form for treatment, planned or already done.
 *
 * There were two dialogs. "Add Treatment Step" and "Record Procedure" asked
 * for the same six things — procedure, teeth, date, cost, notes — and then did
 * opposite things with money: a step raised no charge, while recording a
 * procedure billed the patient immediately, with no tick box and no
 * confirmation. You found out from a snackbar afterwards.
 *
 * Two near-identical forms is also how they drifted. Only the step form had
 * the tooth picker and the per-tooth price multiplier, so logging work that had
 * already been done was the poorer of the two experiences, for no reason.
 *
 * So: one form, with a switch at the top saying whether the work is planned or
 * already done. The only differences that survive are the ones that are really
 * different — what the date means, and whether there is anything to charge for
 * yet.
 *
 * Charging is opt-in, like completing an appointment. A bill is raised
 * deliberately, never as a side effect of recording clinical work.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Grid,
  InputAdornment,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import EventIcon from '@mui/icons-material/Event';
import HistoryIcon from '@mui/icons-material/History';
import { format } from 'date-fns';
import { currencySymbol, formatCurrency } from '../../utils/currency';
import { priceForProcedure } from '../Settings/PriceListManagement';
import DateField from '../Common/DateField';
import TeethPickerDialog from '../Common/TeethPickerDialog';

/** Teeth as a list, from the comma-separated string the form holds. */
export const teethList = (teeth) =>
  String(teeth || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

/**
 * A planned step that looks like the work being logged.
 *
 * The double-charge path this exists to close: a filling is on the plan, the
 * patient comes in, the appointment is completed *and* charged, then the same
 * work is logged here — which used to raise a second charge silently. Nothing
 * connected the two, because logging created a brand new record every time.
 *
 * Matched on the procedure and on the teeth overlapping, because that is what
 * "the same work" means to a dentist. Deliberately a warning rather than a
 * block: a patient really can have the same procedure twice on the same tooth,
 * months apart, and the app should not pretend otherwise.
 */
export function findMatchingStep(pendingSteps = [], form = {}) {
  const wantedTeeth = teethList(form.teeth);
  const code = (form.procedure_code || '').trim();
  const name = (form.procedure_name || '').trim().toLowerCase();
  if (!code && !name) return null;

  return (
    pendingSteps.find((step) => {
      if (step.status === 'completed' || step.status === 'cancelled') return false;
      const sameProcedure = code
        ? step.procedure_code === code
        : (step.procedure_name || '').trim().toLowerCase() === name;
      if (!sameProcedure) return false;

      const stepTeeth = teethList(step.teeth);
      // No teeth named on the work being logged: the procedure is match
      // enough. Requiring an overlap here would stay silent in the most
      // likely case of all — somebody logging "a filling" without stopping to
      // pick the tooth, when there is a planned filling sitting right there.
      if (wantedTeeth.length === 0) return true;
      if (stepTeeth.length === 0) return true;
      return stepTeeth.some((t) => wantedTeeth.includes(t));
    }) || null
  );
}

const emptyForm = () => ({
  procedure_code: '',
  procedure_name: '',
  teeth: '',
  planned_date: '',
  date_performed: format(new Date(), 'yyyy-MM-dd'),
  cost: '',
  unit_cost: '',
  notes: '',
  status: 'pending',
});

function TreatmentEditor({
  open,
  initialMode = 'planned',
  step = null,
  procedures = [],
  priceFor,
  priceLists = [],
  patientTags = [],
  dentalChart = {},
  pendingSteps = [],
  onClose,
  onSave,
  onCompleteStepInstead,
}) {
  const isEdit = Boolean(step);
  const [mode, setMode] = useState(initialMode);
  const [form, setForm] = useState(emptyForm);
  const [teethPickerOpen, setTeethPickerOpen] = useState(false);
  const [addCharge, setAddCharge] = useState(false);
  const [chargeAmount, setChargeAmount] = useState('');

  useEffect(() => {
    if (!open) return;

    if (step) {
      // The per-tooth price is not stored — it is derived back out of the
      // total so the multiplier below keeps working on an edit.
      const count = teethList(step.teeth).length || 1;
      const total = parseFloat(step.cost) || 0;
      setForm({
        ...emptyForm(),
        procedure_code: step.procedure_code || '',
        procedure_name: step.procedure_name || '',
        teeth: step.teeth || step.tooth || '',
        planned_date: step.planned_date || '',
        date_performed: step.date_performed || format(new Date(), 'yyyy-MM-dd'),
        cost: step.cost || '',
        unit_cost: count > 1 ? total / count : total,
        notes: step.notes || '',
        status: step.status || 'pending',
      });
      // Editing an existing step never changes what kind of record it is.
      setMode(step.type === 'procedure' ? 'done' : 'planned');
    } else {
      setForm(emptyForm());
      setMode(initialMode);
    }

    // Never on by default, whichever mode this opened in.
    setAddCharge(false);
    setChargeAmount('');
  }, [open, step, initialMode]);

  const isDone = mode === 'done';

  const priceOf = (option) =>
    typeof priceFor === 'function' ? priceFor(option) : option?.cost || 0;

  const handleProcedurePicked = (newValue) => {
    if (!newValue) {
      setForm((f) => ({ ...f, procedure_code: '', procedure_name: '', unit_cost: '', cost: '' }));
      return;
    }
    const unit = priceOf(newValue);
    const count = teethList(form.teeth).length || 1;
    setForm((f) => ({
      ...f,
      procedure_code: newValue.code,
      procedure_name: newValue.name,
      unit_cost: unit,
      cost: count > 1 ? unit * count : unit,
    }));
  };

  const handleTeethPicked = (teeth) => {
    const count = teethList(teeth).length || 1;
    const unit = form.unit_cost || form.cost || 0;
    setForm((f) => ({
      ...f,
      teeth,
      unit_cost: unit,
      cost: count > 1 ? parseFloat(unit) * count : unit,
    }));
    setTeethPickerOpen(false);
  };

  // Only worth warning about when logging work as already done: a plan can
  // legitimately hold two steps for the same tooth.
  const clash = useMemo(
    () => (isDone && !isEdit ? findMatchingStep(pendingSteps, form) : null),
    [isDone, isEdit, pendingSteps, form]
  );

  const count = teethList(form.teeth).length;
  const unit = parseFloat(form.unit_cost) || 0;

  const canSave = Boolean(form.procedure_name || form.procedure_code);
  const chargeIsValid = !addCharge || Number(chargeAmount) > 0;

  const handleSave = () => {
    if (!canSave || !chargeIsValid) return;
    onSave?.(
      { ...form, type: isDone ? 'procedure' : 'step' },
      { addCharge, chargeAmount: Number(chargeAmount) || 0 }
    );
  };

  return (
    <>
      <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ pb: 1 }}>
          {isEdit ? 'Edit treatment' : isDone ? 'Log completed work' : 'Plan treatment'}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {/* The one real difference between what used to be two dialogs. */}
            {!isEdit && (
              <ToggleButtonGroup
                value={mode}
                exclusive
                size="small"
                fullWidth
                onChange={(_, next) => next && setMode(next)}
              >
                <ToggleButton value="planned" sx={{ textTransform: 'none', gap: 0.75 }}>
                  <EventIcon sx={{ fontSize: 16 }} />
                  Planned
                </ToggleButton>
                <ToggleButton value="done" sx={{ textTransform: 'none', gap: 0.75 }}>
                  <HistoryIcon sx={{ fontSize: 16 }} />
                  Already done
                </ToggleButton>
              </ToggleButtonGroup>
            )}

            {clash && (
              <Alert
                severity="warning"
                action={
                  onCompleteStepInstead && (
                    <Button
                      size="small"
                      color="inherit"
                      onClick={() => onCompleteStepInstead(clash)}
                      sx={{ textTransform: 'none', fontWeight: 700 }}
                    >
                      Complete it
                    </Button>
                  )
                }
              >
                <Typography variant="body2">
                  This is already on the treatment plan
                  {clash.teeth ? ` for ${clash.teeth}` : ''}. Completing that step keeps the plan
                  and the history as one record — logging it again creates a second one, and can
                  charge the patient twice.
                </Typography>
              </Alert>
            )}

            <Autocomplete
              options={procedures}
              getOptionLabel={(option) => (option.code ? `${option.code} - ${option.name}` : '')}
              value={procedures.find((p) => p.code === form.procedure_code) || null}
              onChange={(event, newValue) => handleProcedurePicked(newValue)}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Procedure"
                  placeholder="Search procedures..."
                  size="small"
                />
              )}
              renderOption={(props, option) => (
                <li {...props} key={option.id}>
                  <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                    <Typography variant="body2" fontWeight={600}>
                      {option.code} - {option.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {option.category} • {formatCurrency(priceOf(option))}
                      {priceForProcedure(priceLists, option.code, patientTags) !== null && (
                        <Box component="span" sx={{ ml: 0.5, color: 'primary.main' }}>
                          (price list)
                        </Box>
                      )}
                    </Typography>
                  </Box>
                </li>
              )}
              isOptionEqualToValue={(option, value) => option.code === value?.code}
              fullWidth
              freeSolo
              onInputChange={(event, newInputValue, reason) => {
                if (reason === 'input') setForm((f) => ({ ...f, procedure_name: newInputValue }));
              }}
            />

            <Grid container spacing={2}>
              <Grid size={6}>
                <TextField
                  label="Procedure code"
                  value={form.procedure_code}
                  fullWidth
                  size="small"
                  placeholder="Selected from above"
                  InputProps={{ readOnly: true }}
                />
              </Grid>
              <Grid size={6}>
                <TextField
                  label="Teeth (FDI)"
                  value={form.teeth}
                  placeholder="Click to select teeth"
                  fullWidth
                  size="small"
                  onClick={() => setTeethPickerOpen(true)}
                  InputProps={{ readOnly: true, sx: { cursor: 'pointer' } }}
                />
              </Grid>
            </Grid>

            <Grid container spacing={2}>
              <Grid size={6}>
                <DateField
                  // What the date means is the other real difference.
                  label={isDone ? 'Date performed' : 'Planned date'}
                  InputLabelProps={{ shrink: true }}
                  value={isDone ? form.date_performed : form.planned_date}
                  onChange={(e) =>
                    setForm((f) =>
                      isDone
                        ? { ...f, date_performed: e.target.value }
                        : { ...f, planned_date: e.target.value }
                    )
                  }
                  fullWidth
                  size="small"
                />
              </Grid>
              <Grid size={6}>
                <TextField
                  // Was labelled "Estimated Cost ($)" — a hardcoded dollar on a
                  // screen whose currency is configurable.
                  label={isDone ? 'Cost' : 'Estimated cost'}
                  type="number"
                  value={form.cost}
                  onChange={(e) => setForm((f) => ({ ...f, cost: e.target.value }))}
                  fullWidth
                  size="small"
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">{currencySymbol()}</InputAdornment>
                    ),
                  }}
                />
                {count > 1 && unit > 0 && (
                  <Typography
                    variant="caption"
                    sx={{ color: 'text.secondary', mt: 0.5, display: 'block' }}
                  >
                    {formatCurrency(unit)} × {count} teeth = {formatCurrency(unit * count)}
                  </Typography>
                )}
              </Grid>
            </Grid>

            {isEdit && (
              <TextField
                label="Status"
                select
                value={form.status}
                onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                fullWidth
                size="small"
              >
                <MenuItem value="pending">Pending</MenuItem>
                <MenuItem value="in_progress">In progress</MenuItem>
                <MenuItem value="completed">Completed</MenuItem>
              </TextField>
            )}

            <TextField
              label="Notes"
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              multiline
              rows={2}
              fullWidth
              size="small"
            />

            {/* Charging, only where there is something to charge for, and never
                automatic. Recording a procedure used to bill immediately. */}
            {isDone && !isEdit && (
              <Box>
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={addCharge}
                      size="small"
                      onChange={(e) => {
                        setAddCharge(e.target.checked);
                        // Taken from the cost typed a moment ago in this same
                        // form — not from a figure stored months earlier, which
                        // is the version that went stale on appointments.
                        if (e.target.checked && !chargeAmount && form.cost) {
                          setChargeAmount(String(form.cost));
                        }
                      }}
                    />
                  }
                  label={<Typography variant="body2">Also add a charge for this work</Typography>}
                />
                <Collapse in={addCharge}>
                  <TextField
                    label="Amount"
                    type="number"
                    value={chargeAmount}
                    onChange={(e) => setChargeAmount(e.target.value)}
                    size="small"
                    fullWidth
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start">{currencySymbol()}</InputAdornment>
                      ),
                    }}
                    helperText="This will be added to the patient's bills."
                  />
                </Collapse>
                {!addCharge && (
                  <Typography variant="caption" color="text.secondary">
                    No charge will be raised. Bills can be added any time from the Billing tab.
                  </Typography>
                )}
              </Box>
            )}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={onClose} sx={{ textTransform: 'none' }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleSave}
            disabled={!canSave || !chargeIsValid}
            sx={{ textTransform: 'none' }}
          >
            {isEdit ? 'Save changes' : isDone ? 'Log work' : 'Add to plan'}
          </Button>
        </DialogActions>
      </Dialog>

      <TeethPickerDialog
        open={teethPickerOpen}
        onClose={() => setTeethPickerOpen(false)}
        selectedTeeth={form.teeth}
        onSelect={handleTeethPicked}
        dentalChart={dentalChart}
      />
    </>
  );
}

export default TreatmentEditor;
