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
  Box,
  IconButton,
  InputAdornment,
  Tooltip,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { format, addDays } from 'date-fns';
import GridViewIcon from '@mui/icons-material/GridView';
import TeethPickerDialog from '../Common/TeethPickerDialog';
import PatientPicker from '../Common/PatientPicker';

import { getLabPriceAsync, getProvidersAsync } from '../../services/database';
import DateField from '../Common/DateField';
import { bidiInputProps, bidiFieldSx } from '../../utils/bidi';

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
  'Layered Zirconia',
  'E-Max',
  'PMMA',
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

// Stored as JSON on the row; may arrive as either a string or an object.
const parseShadeMap = (value) => {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

// A tooth is matched in thirds. The biting third is called incisal on the
// front teeth and occlusal on the back ones, which is what a technician
// expects to read - so the label follows the tooth rather than being fixed.
const toothZones = (fdi) => {
  const position = Number(fdi) % 10;
  const biting = position <= 3 ? 'Incisal' : 'Occlusal';
  return [
    { key: 'cervical', label: 'Cervical' },
    { key: 'middle', label: 'Middle' },
    { key: 'incisal', label: biting },
  ];
};

const initialForm = {
  patient_id: '',
  lab_id: '',
  request_type: '',
  teeth: '',
  shade: '',
  // Per tooth, per third. Empty until someone sets one.
  shade_map: {},
  material: '',
  due_date: format(addDays(new Date(), 14), 'yyyy-MM-dd'),
  status: 'pending',
  special_instructions: '',
  cost: '',
};

function LabRequestEditor({ open, onClose, onSave, request, labs, patients }) {
  const [form, setForm] = useState(initialForm);
  const [teethPickerOpen, setTeethPickerOpen] = useState(false);

  // The teeth the shade table asks about, in the order they were chosen.
  const selectedTeethList = (form.teeth || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  const handleZoneShade = (tooth, zone, value) => {
    setForm((prev) => {
      const next = { ...(prev.shade_map || {}) };
      const forTooth = { ...(next[tooth] || {}) };
      if (value) forTooth[zone] = value;
      else delete forTooth[zone];
      // A tooth with nothing set is dropped rather than stored empty, so the
      // printed sheet does not list a tooth with three blanks against it.
      if (Object.keys(forTooth).length > 0) next[tooth] = forTooth;
      else delete next[tooth];
      return { ...prev, shade_map: next };
    });
  };
  const [errors, setErrors] = useState({});
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [selectedLab, setSelectedLab] = useState(null);
  const [dentists, setDentists] = useState([]);

  useEffect(() => {
    if (open) getProvidersAsync().then((rows) => setDentists(rows || []));
  }, [open]);

  useEffect(() => {
    if (request) {
      setForm({
        patient_id: request.patient_id || '',
        lab_id: request.lab_id || '',
        request_type: request.request_type || '',
        teeth: request.teeth || '',
        shade: request.shade || '',
        shade_map: parseShadeMap(request.shade_map),
        material: request.material || '',
        due_date: request.due_date || format(addDays(new Date(), 14), 'yyyy-MM-dd'),
        status: request.status || 'pending',
        special_instructions: request.special_instructions || '',
        provider_id: request.provider_id || '',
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
                label="Teeth"
                value={form.teeth}
                placeholder="Pick on the chart"
                fullWidth
                onClick={() => setTeethPickerOpen(true)}
                InputProps={{
                  readOnly: true,
                  endAdornment: (
                    <InputAdornment position="end">
                      <Tooltip title="Choose teeth on the chart">
                        <IconButton size="small">
                          <GridViewIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </InputAdornment>
                  ),
                }}
                sx={{ '& .MuiInputBase-root': { cursor: 'pointer' } }}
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
                <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, ml: 1.5 }}>
                  Whole tooth, unless set per third below
                </Typography>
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

          <TextField
            select
            label="Dentist"
            value={form.provider_id || ''}
            onChange={handleChange('provider_id')}
            helperText={
              request
                ? 'Whose case this is'
                : 'Whose case this is. Left blank, it is the dentist seen today.'
            }
            fullWidth
          >
            <MenuItem value="">Not said</MenuItem>
            {dentists
              .filter((d) => d.is_active !== 0 || d.id === form.provider_id)
              .map((d) => (
                <MenuItem key={d.id} value={d.id}>
                  {d.name}
                </MenuItem>
              ))}
          </TextField>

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

          {/* Shade per third of each tooth.
              A natural tooth is darker at the neck and more translucent at the
              tip, so a single shade for the whole crown is what makes lab work
              read as false. Only shown once teeth have been chosen, and every
              field is optional - leave them and the overall shade applies. */}
          {selectedTeethList.length > 0 && (
            <Box>
              <Typography variant="subtitle2" fontWeight={700}>
                Shade by third
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Optional. Anything left blank uses the shade above.
              </Typography>
              <Stack spacing={1.5} sx={{ mt: 1.5 }}>
                {selectedTeethList.map((tooth) => (
                  <Stack
                    key={tooth}
                    direction={{ xs: 'column', sm: 'row' }}
                    spacing={1.5}
                    alignItems={{ sm: 'center' }}
                  >
                    <Typography
                      variant="body2"
                      fontWeight={700}
                      sx={{ minWidth: 64, flexShrink: 0 }}
                    >
                      Tooth {tooth}
                    </Typography>
                    {toothZones(tooth).map((zone) => (
                      <TextField
                        key={zone.key}
                        select
                        size="small"
                        label={zone.label}
                        value={form.shade_map?.[tooth]?.[zone.key] || ''}
                        onChange={(e) => handleZoneShade(tooth, zone.key, e.target.value)}
                        SelectProps={{ native: true }}
                        sx={{ minWidth: 120 }}
                      >
                        <option value="" />
                        {shades.map((shade) => (
                          <option key={shade} value={shade}>
                            {shade}
                          </option>
                        ))}
                      </TextField>
                    ))}
                  </Stack>
                ))}
              </Stack>
            </Box>
          )}

          <TextField
            label="Special Instructions"
            value={form.special_instructions}
            onChange={handleChange('special_instructions')}
            multiline
            rows={3}
            placeholder="Enter any special instructions for the lab..."
            fullWidth
            inputProps={bidiInputProps}
            sx={bidiFieldSx}
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={handleSubmit}>
          {request ? 'Save Changes' : 'Create Request'}
        </Button>
      </DialogActions>

      {/* Teeth are chosen on the chart, not typed. */}
      <TeethPickerDialog
        open={teethPickerOpen}
        onClose={() => setTeethPickerOpen(false)}
        selectedTeeth={form.teeth}
        onSelect={(teeth) => {
          setForm((prev) => {
            // Shades set against a tooth that has just been unpicked would
            // otherwise sit in the record invisibly and print later.
            const kept = (teeth || '')
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean);
            const map = {};
            for (const [tooth, zones] of Object.entries(prev.shade_map || {})) {
              if (kept.includes(tooth)) map[tooth] = zones;
            }
            return { ...prev, teeth, shade_map: map };
          });
          setTeethPickerOpen(false);
        }}
      />
    </Dialog>
  );
}

export default LabRequestEditor;
