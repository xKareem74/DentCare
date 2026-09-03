import React, { useEffect, useState } from 'react';
import { currencySymbol } from '../../utils/currency';
import {
  Autocomplete,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import PriorityHighIcon from '@mui/icons-material/PriorityHigh';
import { getCategoryColor } from '../../data/procedures';
import { getProcedureTemplatesAsync } from '../../services/database';

const initialState = {
  procedure_code: '',
  procedure_name: '',
  status: 'planned',
  priority: 'medium',
  planned_date: '',
  cost: '',
  tooth: '',
  notes: '',
};

const priorityOptions = [
  { value: 'low', label: 'Low', color: 'text.secondary' },
  { value: 'medium', label: 'Medium', color: '#f59e0b' },
  { value: 'high', label: 'High', color: '#ef4444' },
  { value: 'urgent', label: 'Urgent', color: '#dc2626' },
];

// Common tooth selections
const toothQuickSelect = [
  { label: 'All', teeth: [] },
  { label: 'Upper Molars', teeth: [16, 17, 18, 26, 27, 28] },
  { label: 'Lower Molars', teeth: [36, 37, 38, 46, 47, 48] },
  { label: 'Upper Front', teeth: [11, 12, 13, 21, 22, 23] },
  { label: 'Lower Front', teeth: [31, 32, 33, 41, 42, 43] },
];

function TreatmentPlanEditor({ open, onClose, onSave, editPlan }) {
  const [form, setForm] = useState(initialState);
  const [selectedProcedure, setSelectedProcedure] = useState(null);
  const [procedures, setProcedures] = useState([]);
  const isEditMode = !!editPlan;

  // Load procedures from database when dialog opens
  useEffect(() => {
    const loadProcedures = async () => {
      if (open) {
        const procs = await getProcedureTemplatesAsync();
        setProcedures(procs);
      }
    };
    loadProcedures();
  }, [open]);

  useEffect(() => {
    if (editPlan) {
      setForm({
        procedure_code: editPlan.procedure_code || '',
        procedure_name: editPlan.procedure_name || '',
        status: editPlan.status || 'planned',
        priority: editPlan.priority || 'medium',
        planned_date: editPlan.planned_date || '',
        cost: editPlan.cost || '',
        tooth: editPlan.tooth || '',
        notes: editPlan.notes || '',
      });
      const existingProc = procedures.find((p) => p.code === editPlan.procedure_code);
      setSelectedProcedure(existingProc || null);
    } else {
      setForm(initialState);
      setSelectedProcedure(null);
    }
  }, [editPlan, open, procedures]);

  const handleProcedureChange = (event, value) => {
    setSelectedProcedure(value);
    if (value) {
      setForm({
        ...form,
        procedure_code: value.code,
        procedure_name: value.name,
        cost: value.cost || '',
      });
    } else {
      setForm({
        ...form,
        procedure_code: '',
        procedure_name: '',
        cost: '',
      });
    }
  };

  const handleSubmit = () => {
    onSave(form, isEditMode ? editPlan.id : null);
    setForm(initialState);
    setSelectedProcedure(null);
  };

  const handleClose = () => {
    setForm(initialState);
    setSelectedProcedure(null);
    onClose();
  };

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="md">
      <DialogTitle sx={{ pb: 1 }}>
        <Typography variant="h6" fontWeight={600}>
          {isEditMode ? 'Edit Treatment Plan' : 'New Treatment Plan'}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Add procedure details, priority, and scheduling information
        </Typography>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={3} sx={{ mt: 1 }}>
          {/* Procedure Selection */}
          <Box>
            <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 600 }}>
              Procedure
            </Typography>
            <Autocomplete
              value={selectedProcedure}
              onChange={handleProcedureChange}
              options={procedures}
              groupBy={(option) => option.category}
              getOptionLabel={(option) => `${option.code} - ${option.name}`}
              renderOption={(props, option) => (
                <Box component="li" {...props} key={option.code}>
                  <Box sx={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                    <Typography variant="body2" fontWeight={500}>
                      {option.code} - {option.name}
                    </Typography>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Chip
                        label={option.category}
                        size="small"
                        sx={{
                          height: 20,
                          fontSize: 11,
                          backgroundColor: getCategoryColor(option.category),
                          color: 'white',
                        }}
                      />
                      <Typography variant="caption" color="text.secondary">
                        ${option.cost}
                      </Typography>
                    </Stack>
                  </Box>
                </Box>
              )}
              renderInput={(params) => (
                <TextField
                  {...params}
                  placeholder="Search by code, name, or category..."
                  size="small"
                />
              )}
              isOptionEqualToValue={(option, value) => option.code === value.code}
            />

            {/* Quick Procedure Chips */}
            <Stack direction="row" spacing={1} sx={{ mt: 1.5 }} flexWrap="wrap" useFlexGap>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ alignSelf: 'center', mr: 0.5 }}
              >
                Common:
              </Typography>
              {procedures.slice(0, 6).map((proc) => (
                <Chip
                  key={proc.code}
                  label={proc.name}
                  size="small"
                  onClick={() => handleProcedureChange(null, proc)}
                  sx={{
                    cursor: 'pointer',
                    fontSize: 11,
                    bgcolor: form.procedure_code === proc.code ? '#667eea' : 'action.hover',
                    color: form.procedure_code === proc.code ? 'white' : 'text.primary',
                    '&:hover': {
                      bgcolor: form.procedure_code === proc.code ? '#5a67d8' : 'divider',
                    },
                  }}
                />
              ))}
            </Stack>
          </Box>

          <Divider />

          {/* Details Grid */}
          <Grid container spacing={2}>
            {/* Tooth Selection */}
            <Grid size={{ xs: 12, sm: 4 }}>
              <TextField
                label="Tooth Number(s)"
                value={form.tooth}
                onChange={(e) => setForm({ ...form, tooth: e.target.value })}
                placeholder="e.g., 11, 21, 36"
                size="small"
                fullWidth
                helperText="FDI notation"
              />
            </Grid>

            {/* Date */}
            <Grid size={{ xs: 12, sm: 4 }}>
              <TextField
                label="Planned Date"
                type="date"
                InputLabelProps={{ shrink: true }}
                value={form.planned_date}
                onChange={(e) => setForm({ ...form, planned_date: e.target.value })}
                size="small"
                fullWidth
              />
            </Grid>

            {/* Cost */}
            <Grid size={{ xs: 12, sm: 4 }}>
              <TextField
                label="Estimated Cost ($)"
                type="number"
                value={form.cost}
                onChange={(e) => setForm({ ...form, cost: e.target.value })}
                size="small"
                fullWidth
              />
            </Grid>
          </Grid>

          {/* Priority & Status */}
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 600 }}>
                Priority
              </Typography>
              <ToggleButtonGroup
                value={form.priority}
                exclusive
                onChange={(e, val) => val && setForm({ ...form, priority: val })}
                size="small"
                fullWidth
              >
                {priorityOptions.map((opt) => (
                  <ToggleButton
                    key={opt.value}
                    value={opt.value}
                    sx={{
                      flex: 1,
                      py: 1,
                      '&.Mui-selected': {
                        bgcolor: `${opt.color}15`,
                        color: opt.color,
                        borderColor: opt.color,
                        '&:hover': { bgcolor: `${opt.color}25` },
                      },
                    }}
                  >
                    {(opt.value === 'high' || opt.value === 'urgent') && (
                      <PriorityHighIcon sx={{ fontSize: 16, mr: 0.5 }} />
                    )}
                    {opt.label}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
            </Grid>

            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 600 }}>
                Status
              </Typography>
              <TextField
                select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                size="small"
                fullWidth
              >
                <MenuItem value="planned">Planned</MenuItem>
                <MenuItem value="in_progress">In Progress</MenuItem>
                <MenuItem value="completed">Completed</MenuItem>
                <MenuItem value="cancelled">Cancelled</MenuItem>
              </TextField>
            </Grid>
          </Grid>

          {/* Notes */}
          <Box>
            <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 600 }}>
              Notes
            </Typography>
            <TextField
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              multiline
              rows={3}
              fullWidth
              placeholder="Additional notes, special instructions, or observations..."
              size="small"
            />
          </Box>

          {/* Summary Preview */}
          {(form.procedure_code || form.tooth || form.cost) && (
            <Box
              sx={{
                p: 2,
                bgcolor: 'background.default',
                borderRadius: 2,
                border: '1px solid',
                borderColor: 'divider',
              }}
            >
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
                Preview
              </Typography>
              <Typography variant="body2" fontWeight={500}>
                {form.procedure_code && `${form.procedure_code} - `}
                {form.procedure_name || 'Procedure'}
                {form.tooth && ` (Tooth ${form.tooth})`}
                {form.cost && ` — ${currencySymbol()}${form.cost}`}
              </Typography>
            </Box>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2, pt: 0 }}>
        <Button onClick={handleClose} color="inherit">
          Cancel
        </Button>
        <Button variant="contained" onClick={handleSubmit} disabled={!form.procedure_name}>
          {isEditMode ? 'Save Changes' : 'Add Treatment Plan'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default TreatmentPlanEditor;
