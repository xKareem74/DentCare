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
  status: 'unpaid',
  category: '',
  notes: '',
  service_date: (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })(),
  due_date: '',
};

function BillingEditor({ open, onClose, onSave, initialData, patientInsurance }) {
  const [form, setForm] = useState(emptyForm);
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
          status: initialData.status || 'unpaid',
          category: initialData.category || '',
          notes: initialData.notes || '',
          service_date:
            initialData.service_date ||
            (() => {
              const d = new Date();
              return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            })(),
          due_date: initialData.due_date || '',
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

  const handleSubmit = () => {
    if (!form.description.trim() || !form.amount) return;
    onSave({
      ...form,
      amount: parseFloat(form.amount),
      discount: parseFloat(form.discount) || 0,
      insurance_portion: parseFloat(form.insurance_portion) || 0,
      patient_portion: parseFloat(form.patient_portion) || 0,
      due_date: form.due_date || null,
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
              <TextField
                label="Service Date"
                type="date"
                value={form.service_date}
                onChange={(e) => setForm({ ...form, service_date: e.target.value })}
                fullWidth
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
            <Grid size={6}>
              <TextField
                label="Due Date"
                type="date"
                value={form.due_date}
                onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                fullWidth
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
          </Grid>

          <Grid container spacing={2}>
            <Grid size={6}>
              <TextField
                label="Discount"
                type="number"
                value={form.discount}
                onChange={(e) => handleDiscountChange(e.target.value)}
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
                label="Status"
                select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                fullWidth
              >
                <MenuItem value="unpaid">Unpaid</MenuItem>
                <MenuItem value="partial">Partial</MenuItem>
                <MenuItem value="paid">Paid</MenuItem>
              </TextField>
            </Grid>
          </Grid>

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
          disabled={!form.description.trim() || !form.amount}
        >
          {isEdit ? 'Save Changes' : 'Add Charge'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default BillingEditor;
