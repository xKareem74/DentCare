import React, { useState, useEffect, useCallback } from 'react';
import { currencySymbol } from '../../utils/currency';
import {
  Autocomplete,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  Grid,
  InputAdornment,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { format, addDays } from 'date-fns';
import PatientPicker from '../Common/PatientPicker';

import { getLabPriceAsync } from '../../services/database';
import DateField from '../Common/DateField';

// Exported so the price list offers exactly the kinds of work a request can
// name — two lists that drift apart would price work nobody can order.
export const LAB_REQUEST_TYPES = [
  'Crown',
  'Bridge',
  'Denture',
  'Partial Denture',
  'Implant Crown',
  'Veneer',
  'Night Guard',
  'Retainer',
  'Other',
];

const materials = [
  'PFM (Porcelain Fused to Metal)',
  'Full Zirconia',
  'E-Max',
  'Gold',
  'Acrylic',
  'Chrome Cobalt',
  'Composite',
  'Other',
];

// Vita 3D Master shade guide
const shades = [
  // Lightness 0 (Bleach shades)
  '0M1',
  '0M2',
  '0M3',
  // Lightness 1
  '1M1',
  '1M2',
  // Lightness 2
  '2L1.5',
  '2L2.5',
  '2M1',
  '2M2',
  '2M3',
  '2R1.5',
  '2R2.5',
  // Lightness 3
  '3L1.5',
  '3L2.5',
  '3M1',
  '3M2',
  '3M3',
  '3R1.5',
  '3R2.5',
  // Lightness 4
  '4L1.5',
  '4L2.5',
  '4M1',
  '4M2',
  '4M3',
  '4R1.5',
  '4R2.5',
  // Lightness 5
  '5M1',
  '5M2',
  '5M3',
  // Bleached shades
  'BL1',
  'BL2',
  'BL3',
  'BL4',
];

const initialForm = {
  patient_id: '',
  lab_id: '',
  request_type: '',
  teeth: '',
  shade: '',
  material: '',
  due_date: format(addDays(new Date(), 14), 'yyyy-MM-dd'),
  status: 'pending',
  special_instructions: '',
  cost: '',
};

function LabRequestEditor({ open, onClose, onSave, request, labs, patients }) {
  const [form, setForm] = useState(initialForm);
  const [errors, setErrors] = useState({});
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [selectedLab, setSelectedLab] = useState(null);

  useEffect(() => {
    if (request) {
      setForm({
        patient_id: request.patient_id || '',
        lab_id: request.lab_id || '',
        request_type: request.request_type || '',
        teeth: request.teeth || '',
        shade: request.shade || '',
        material: request.material || '',
        due_date: request.due_date || format(addDays(new Date(), 14), 'yyyy-MM-dd'),
        status: request.status || 'pending',
        special_instructions: request.special_instructions || '',
        cost: request.cost !== null && request.cost !== undefined ? String(request.cost) : '',
      });
      const patient = patients.find((p) => p.id === request.patient_id);
      setSelectedPatient(patient || null);
      const lab = labs.find((l) => l.id === request.lab_id);
      setSelectedLab(lab || null);
    } else {
      setForm(initialForm);
      setSelectedPatient(null);
      setSelectedLab(null);
    }
    setErrors({});
  }, [request, open, patients, labs]);

  const validate = () => {
    const newErrors = {};
    if (!form.patient_id) {
      newErrors.patient_id = 'Patient is required';
    }
    if (!form.request_type) {
      newErrors.request_type = 'Request type is required';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = () => {
    if (!validate()) return;

    onSave({
      ...form,
      patient_id: selectedPatient?.id || form.patient_id,
      lab_id: selectedLab?.id || null,
      cost: parseFloat(form.cost) || null,
    });
  };

  // Use useCallback to prevent stale closure issues with form updates
  // Picking a lab and a type fills in what that lab charges for it, so a
  // request does not go out priced from memory. Typed-over values stay: the
  // price list is a starting point, not a rule.
  useEffect(() => {
    let cancelled = false;
    if (!form.lab_id || !form.request_type) return undefined;
    (async () => {
      const price = await getLabPriceAsync(form.lab_id, form.request_type);
      if (cancelled || price === null || price === undefined) return;
      setForm((prev) =>
        // Only when the cost is still blank or matches the previous list price,
        // so a deliberate figure is never overwritten.
        !prev.cost || Number(prev.cost) === Number(prev._listPrice)
          ? { ...prev, cost: price, _listPrice: price }
          : { ...prev, _listPrice: price }
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [form.lab_id, form.request_type]);

  const handleChange = useCallback(
    (field) => (e) => {
      const value = e.target.value;
      setForm((prevForm) => ({ ...prevForm, [field]: value }));
      setErrors((prevErrors) => {
        if (prevErrors[field]) {
          return { ...prevErrors, [field]: null };
        }
        return prevErrors;
      });
    },
    []
  );

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>{request ? 'Edit Lab Request' : 'New Lab Request'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <PatientPicker
                patients={patients}
                value={form.patient_id}
                onChange={(id, patient) => {
                  setSelectedPatient(patient);
                  setForm({ ...form, patient_id: id });
                  if (errors.patient_id) setErrors({ ...errors, patient_id: null });
                }}
                required
                error={!!errors.patient_id}
                helperText={errors.patient_id || undefined}
                disabled={!!request}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Autocomplete
                options={labs}
                getOptionLabel={(option) => option.name || ''}
                value={selectedLab}
                onChange={(e, newValue) => {
                  setSelectedLab(newValue);
                  setForm({ ...form, lab_id: newValue?.id || '' });
                }}
                renderInput={(params) => (
                  <TextField {...params} label="Lab" placeholder="Select lab..." />
                )}
              />
            </Grid>
          </Grid>

          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <FormControl fullWidth required error={!!errors.request_type}>
                <InputLabel>Request Type</InputLabel>
                <Select
                  value={form.request_type}
                  label="Request Type"
                  onChange={handleChange('request_type')}
                >
                  {LAB_REQUEST_TYPES.map((type) => (
                    <MenuItem key={type} value={type}>
                      {type}
                    </MenuItem>
                  ))}
                </Select>
                {errors.request_type && (
                  <Typography variant="caption" color="error" sx={{ mt: 0.5, ml: 1.5 }}>
                    {errors.request_type}
                  </Typography>
                )}
              </FormControl>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField
                label="Teeth (e.g., 11, 21-23)"
                value={form.teeth}
                onChange={handleChange('teeth')}
                placeholder="Enter tooth numbers"
                fullWidth
              />
            </Grid>
          </Grid>

          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 4 }}>
              <FormControl fullWidth>
                <InputLabel>Shade</InputLabel>
                <Select value={form.shade} label="Shade" onChange={handleChange('shade')}>
                  <MenuItem value="">None</MenuItem>
                  {shades.map((shade) => (
                    <MenuItem key={shade} value={shade}>
                      {shade}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <FormControl fullWidth>
                <InputLabel>Material</InputLabel>
                <Select value={form.material} label="Material" onChange={handleChange('material')}>
                  <MenuItem value="">None</MenuItem>
                  {materials.map((mat) => (
                    <MenuItem key={mat} value={mat}>
                      {mat}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <DateField
                label="Due Date"
                value={form.due_date}
                onChange={handleChange('due_date')}
                InputLabelProps={{ shrink: true }}
                fullWidth
              />
            </Grid>
          </Grid>

          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField
                label="Estimated Cost"
                type="number"
                value={form.cost}
                onChange={handleChange('cost')}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">{currencySymbol()}</InputAdornment>
                  ),
                }}
                inputProps={{ min: 0, step: 0.01 }}
                fullWidth
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <FormControl fullWidth>
                <InputLabel>Status</InputLabel>
                <Select value={form.status} label="Status" onChange={handleChange('status')}>
                  <MenuItem value="pending">Pending</MenuItem>
                  <MenuItem value="sent">Sent</MenuItem>
                  <MenuItem value="in_progress">In Progress</MenuItem>
                  <MenuItem value="ready">Ready</MenuItem>
                  <MenuItem value="received">Received</MenuItem>
                  <MenuItem value="delivered">Delivered to Patient</MenuItem>
                </Select>
              </FormControl>
            </Grid>
          </Grid>

          <TextField
            label="Special Instructions"
            value={form.special_instructions}
            onChange={handleChange('special_instructions')}
            multiline
            rows={3}
            placeholder="Enter any special instructions for the lab..."
            fullWidth
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={handleSubmit}>
          {request ? 'Save Changes' : 'Create Request'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default LabRequestEditor;
