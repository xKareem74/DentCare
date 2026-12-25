import React, { useEffect, useState } from 'react';
import { clickable } from '../../utils/clickable';
import { currencySymbol } from '../../utils/currency';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  InputAdornment,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import HealthAndSafetyIcon from '@mui/icons-material/HealthAndSafety';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';
import DateField from '../Common/DateField';
import { getProvidersAsync } from '../../services/database';
import { validateAmount, validateDate } from '../../utils/validation';

const CATEGORIES = [
  'Examination',
  'X-Ray',
  'Cleaning',
  'Filling',
  'Crown',
  'Root Canal',
  'Extraction',
  'Orthodontics',
  'Whitening',
  'Surgery',
  'Consultation',
  'Other',
];

const emptyForm = {
  description: '',
  amount: '',
  discount: '',
  insurance_portion: '',
  patient_portion: '',
  category: '',
  provider_id: '',
  notes: '',
  service_date: (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })(),
};

function BillingEditor({ open, onClose, onSave, initialData, patientInsurance }) {
  const [form, setForm] = useState(emptyForm);
  const [dentists, setDentists] = useState([]);
  useEffect(() => {
    if (open) getProvidersAsync().then((rows) => setDentists(rows || []));
  }, [open]);
  const hasInsurance = patientInsurance?.insurer_name && patientInsurance?.coverage_percent > 0;

  useEffect(() => {
    if (open) {
      if (initialData) {
        setForm({
          description: initialData.description || '',
          amount: initialData.amount ?? '',
          discount: initialData.discount ?? '',
          insurance_portion: initialData.insurance_portion ?? '',
          patient_portion: initialData.patient_portion ?? '',
          category: initialData.category || '',
          provider_id: initialData.provider_id || '',
          notes: initialData.notes || '',
          service_date:
            initialData.service_date ||
            (() => {
              const d = new Date();
              return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            })(),
        });
      } else {
        setForm(emptyForm);
      }
    }
  }, [open, initialData]);

  const netAmount = parseFloat(form.amount || 0) - parseFloat(form.discount || 0);
  // Set once somebody edits either side of the split by hand, so the automatic
  // one stops fighting them.
  const [splitTouched, setSplitTouched] = useState(false);

  const applyInsuranceCoverage = (net, discountVal) => {
    if (!hasInsurance) return {};
    const netVal = parseFloat(net || 0) - parseFloat(discountVal ?? form.discount ?? 0);
    const pct = patientInsurance.coverage_percent / 100;
    const ins = Math.round(netVal * pct * 100) / 100;
    const pat = Math.max(0, netVal - ins);
    return { insurance_portion: ins.toFixed(2), patient_portion: pat.toFixed(2) };
  };

  // An insured patient's charge splits itself as the amount is typed. It used to
  // wait for someone to press "Auto-apply", and if nobody did, the whole charge
  // landed on the patient — the split existed but only when remembered.
  // A hand-typed split is left alone: `splitTouched` records that someone has
  // overridden it deliberately.
  const handleAmountChange = (val) => {
    const newNet = parseFloat(val || 0) - parseFloat(form.discount || 0);
    const ins = parseFloat(form.insurance_portion || 0);
    if (hasInsurance && !splitTouched) {
      setForm((f) => ({ ...f, amount: val, ...applyInsuranceCoverage(val, f.discount) }));
      return;
    }
    setForm((f) => ({
      ...f,
      amount: val,
      patient_portion: ins > 0 ? Math.max(0, newNet - ins).toFixed(2) : f.patient_portion,
    }));
  };

  const handleAutoApply = () => {
    const applied = applyInsuranceCoverage(form.amount, form.discount);
    setForm((f) => ({ ...f, ...applied }));
  };

  const handleDiscountChange = (val) => {
    const newNet = parseFloat(form.amount || 0) - parseFloat(val || 0);
    const ins = parseFloat(form.insurance_portion || 0);
    if (hasInsurance && !splitTouched) {
      setForm((f) => ({ ...f, discount: val, ...applyInsuranceCoverage(f.amount, val) }));
      return;
    }
    setForm((f) => ({
      ...f,
      discount: val,
      patient_portion: ins > 0 ? Math.max(0, newNet - ins).toFixed(2) : f.patient_portion,
    }));
  };

  const handleInsuranceChange = (val) => {
    const ins = parseFloat(val || 0);
    setSplitTouched(true);
    setForm((f) => ({
      ...f,
      insurance_portion: val,
      patient_portion: val === '' ? '' : Math.max(0, netAmount - ins).toFixed(2),
    }));
  };

  const handlePatientChange = (val) => {
    setSplitTouched(true);
    const pat = parseFloat(val || 0);
    setForm((f) => ({
      ...f,
      patient_portion: val,
      insurance_portion: val === '' ? '' : Math.max(0, netAmount - pat).toFixed(2),
    }));
  };

  /**
   * What is wrong with the figures, if anything.
   *
   * The only check before this was that the description was not blank and the
   * amount was not empty. A negative charge saved. So did a 1,000 discount on a
   * 100 charge — and because the shared rules floor a line at zero, that became
   * a 0 charge that looked entirely deliberate, with nothing on screen having
   * objected. Meanwhile validateAmount() sat in utils/validation.js with
   * passing tests and no callers at all.
   */
  const errors = (() => {
    const found = {};
    const amountError = validateAmount(form.amount, {
      required: true,
      min: 0,
      fieldName: 'Amount',
    });
    if (amountError) found.amount = amountError;

    const net = parseFloat(form.amount || 0);
    const discountError = validateAmount(form.discount, {
      min: 0,
      // Capped at the charge: a bigger discount cannot make the clinic owe the
      // patient money, so it is a typo every time.
      max: Number.isFinite(net) && net > 0 ? net : undefined,
      fieldName: 'Discount',
    });
    if (discountError) found.discount = discountError;

    const insuranceError = validateAmount(form.insurance_portion, {
      min: 0,
      max: Number.isFinite(netAmount) && netAmount > 0 ? netAmount : undefined,
      fieldName: 'Insurance portion',
    });
    if (insuranceError) found.insurance_portion = insuranceError;

    const dateError = validateDate(form.service_date, { fieldName: 'Date' });
    if (dateError) found.service_date = dateError;

    return found;
  })();

  const hasErrors = Object.keys(errors).length > 0;

  const handleSubmit = () => {
    if (!form.description.trim() || hasErrors) return;
    const { provider_id, ...rest } = form;
    onSave({
      ...rest,
      // Left out of a new charge, the database works out who saw them that day.
      ...(provider_id || initialData ? { provider_id: provider_id || null } : {}),
      amount: parseFloat(form.amount),
      discount: parseFloat(form.discount) || 0,
      insurance_portion: parseFloat(form.insurance_portion) || 0,
      patient_portion: parseFloat(form.patient_portion) || 0,
      category: form.category || null,
      notes: form.notes || null,
      // Which company owes the insurer's share. Stamped on the charge rather
      // than read from the patient later: a patient can change insurer, and the
      // claim stays owed by whoever was covering them when the work was done.
      insurer_id:
        parseFloat(form.insurance_portion) > 0 ? patientInsurance?.insurer_id || null : null,
    });
  };

  const isEdit = Boolean(initialData);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      PaperProps={{ sx: { borderRadius: 3 } }}
    >
      <DialogTitle sx={{ fontWeight: 700, pb: 1 }}>
        {isEdit ? 'Edit Charge' : 'Add Charge'}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField
            label="Description"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            fullWidth
            required
          />

          <Grid container spacing={2}>
            <Grid size={6}>
              <TextField
                label="Amount"
                type="number"
                value={form.amount}
                onChange={(e) => handleAmountChange(e.target.value)}
                error={Boolean(errors.amount)}
                helperText={errors.amount}
                fullWidth
                required
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">{currencySymbol()}</InputAdornment>
                  ),
                }}
              />
            </Grid>
            <Grid size={6}>
              <TextField
                label="Category"
                select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                fullWidth
              >
                <MenuItem value="">None</MenuItem>
                {CATEGORIES.map((c) => (
                  <MenuItem key={c} value={c}>
                    {c}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
          </Grid>

          <Grid container spacing={2}>
            <Grid size={6}>
              <DateField
                label="Date"
                value={form.service_date}
                onChange={(e) => setForm({ ...form, service_date: e.target.value })}
                fullWidth
                InputLabelProps={{ shrink: true }}
                error={Boolean(errors.service_date)}
                helperText={errors.service_date || 'The day the work was done'}
              />
            </Grid>
            <Grid size={6}>
              <TextField
                label="Discount"
                type="number"
                value={form.discount}
                onChange={(e) => handleDiscountChange(e.target.value)}
                error={Boolean(errors.discount)}
                helperText={errors.discount}
                fullWidth
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">{currencySymbol()}</InputAdornment>
                  ),
                }}
              />
            </Grid>
          </Grid>

          {dentists.length > 0 && (
            <TextField
              label="Dentist"
              select
              value={dentists.some((d) => d.id === form.provider_id) ? form.provider_id : ''}
              onChange={(e) => setForm({ ...form, provider_id: e.target.value })}
              fullWidth
              InputLabelProps={{ shrink: true }}
              SelectProps={{ displayEmpty: true }}
            >
              <MenuItem value="">
                {initialData ? 'Not set' : 'Whoever saw the patient that day'}
              </MenuItem>
              {dentists
                .filter((d) => d.is_active || d.id === form.provider_id)
                .map((d) => (
                  <MenuItem key={d.id} value={d.id}>
                    {d.name}
                  </MenuItem>
                ))}
            </TextField>
          )}

          {/* Insurance split section */}
          <Stack spacing={0.5}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.5 }}
              >
                Insurance Split (optional)
              </Typography>
              {hasInsurance && (
                <Tooltip
                  title={`Apply ${patientInsurance.coverage_percent}% coverage from ${patientInsurance.insurer_name}`}
                >
                  <Box
                    component="button"
                    {...clickable(handleAutoApply)}
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 0.5,
                      border: 'none',
                      background: 'none',
                      cursor: 'pointer',
                      color: 'info.main',
                      fontSize: 11,
                      fontWeight: 600,
                      p: 0,
                      '&:hover': { color: 'info.dark' },
                    }}
                  >
                    <AutoFixHighIcon sx={{ fontSize: 14 }} />
                    Auto-apply {patientInsurance.coverage_percent}%
                  </Box>
                </Tooltip>
              )}
            </Stack>
            {hasInsurance && (
              <Alert
                icon={<HealthAndSafetyIcon sx={{ fontSize: 16 }} />}
                severity="info"
                sx={{
                  py: 0.5,
                  px: 1.5,
                  borderRadius: 1.5,
                  fontSize: 12,
                  '& .MuiAlert-message': { py: 0.5 },
                }}
              >
                {patientInsurance.insurer_name}
                {patientInsurance.policy_number ? ` · ${patientInsurance.policy_number}` : ''}
                {' · '}
                {patientInsurance.coverage_percent}% covered
              </Alert>
            )}
            <Grid container spacing={2}>
              <Grid size={6}>
                <TextField
                  label="Insurance Portion"
                  type="number"
                  value={form.insurance_portion}
                  onChange={(e) => handleInsuranceChange(e.target.value)}
                  error={Boolean(errors.insurance_portion)}
                  helperText={errors.insurance_portion}
                  fullWidth
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">{currencySymbol()}</InputAdornment>
                    ),
                  }}
                />
              </Grid>
              <Grid size={6}>
                <TextField
                  label="Patient Portion"
                  type="number"
                  value={form.patient_portion}
                  onChange={(e) => handlePatientChange(e.target.value)}
                  fullWidth
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">{currencySymbol()}</InputAdornment>
                    ),
                  }}
                />
              </Grid>
            </Grid>
          </Stack>

          <TextField
            label="Notes"
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            fullWidth
            multiline
            rows={2}
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 3 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          onClick={handleSubmit}
          disabled={!form.description.trim() || hasErrors}
        >
          {isEdit ? 'Save Changes' : 'Add Charge'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default BillingEditor;
