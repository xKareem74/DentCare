import React, { useState, useEffect } from 'react';
import { currencySymbol } from '../../utils/currency';
import {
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
} from '@mui/material';

const categories = [
  'Consumables',
  'Instruments',
  'Medications',
  'Equipment',
  'Office Supplies',
  'Other',
];

const units = ['pcs', 'boxes', 'packs', 'bottles', 'tubes', 'rolls', 'pairs', 'sets', 'units'];

const initialForm = {
  name: '',
  category: '',
  quantity: 0,
  unit: 'pcs',
  min_stock_level: 0,
  unit_cost: '',
  supplier: '',
  notes: '',
};

function InventoryEditor({ open, onClose, onSave, item }) {
  const [form, setForm] = useState(initialForm);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (item) {
      setForm({
        name: item.name || '',
        category: item.category || '',
        quantity: item.quantity || 0,
        unit: item.unit || 'pcs',
        min_stock_level: item.min_stock_level || 0,
        unit_cost: item.unit_cost || '',
        supplier: item.supplier || '',
        notes: item.notes || '',
      });
    } else {
      setForm(initialForm);
    }
    setErrors({});
  }, [item, open]);

  const validate = () => {
    const newErrors = {};
    if (!form.name.trim()) {
      newErrors.name = 'Name is required';
    }
    if (form.quantity < 0) {
      newErrors.quantity = 'Quantity cannot be negative';
    }
    if (form.min_stock_level < 0) {
      newErrors.min_stock_level = 'Min stock level cannot be negative';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = () => {
    if (!validate()) return;

    onSave({
      ...form,
      quantity: parseInt(form.quantity) || 0,
      min_stock_level: parseInt(form.min_stock_level) || 0,
      unit_cost: parseFloat(form.unit_cost) || 0,
    });
  };

  const handleChange = (field) => (e) => {
    setForm({ ...form, [field]: e.target.value });
    if (errors[field]) {
      setErrors({ ...errors, [field]: null });
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{item ? 'Edit Item' : 'Add New Item'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField
            label="Item Name"
            value={form.name}
            onChange={handleChange('name')}
            error={!!errors.name}
            helperText={errors.name}
            required
            fullWidth
          />

          <Grid container spacing={2}>
            <Grid size={6}>
              <FormControl fullWidth>
                <InputLabel>Category</InputLabel>
                <Select value={form.category} label="Category" onChange={handleChange('category')}>
                  <MenuItem value="">None</MenuItem>
                  {categories.map((cat) => (
                    <MenuItem key={cat} value={cat}>
                      {cat}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid size={6}>
              <FormControl fullWidth>
                <InputLabel>Unit</InputLabel>
                <Select value={form.unit} label="Unit" onChange={handleChange('unit')}>
                  {units.map((u) => (
                    <MenuItem key={u} value={u}>
                      {u}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
          </Grid>

          <Grid container spacing={2}>
            <Grid size={6}>
              <TextField
                label="Current Quantity"
                type="number"
                value={form.quantity}
                onChange={handleChange('quantity')}
                error={!!errors.quantity}
                helperText={errors.quantity}
                inputProps={{ min: 0 }}
                fullWidth
              />
            </Grid>
            <Grid size={6}>
              <TextField
                label="Min Stock Level"
                type="number"
                value={form.min_stock_level}
                onChange={handleChange('min_stock_level')}
                error={!!errors.min_stock_level}
                helperText={errors.min_stock_level || 'Alert when stock falls below this'}
                inputProps={{ min: 0 }}
                fullWidth
              />
            </Grid>
          </Grid>

          <Grid container spacing={2}>
            <Grid size={6}>
              <TextField
                label="Unit Cost"
                type="number"
                value={form.unit_cost}
                onChange={handleChange('unit_cost')}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">{currencySymbol()}</InputAdornment>
                  ),
                }}
                inputProps={{ min: 0, step: 0.01 }}
                fullWidth
              />
            </Grid>
            <Grid size={6}>
              <TextField
                label="Supplier"
                value={form.supplier}
                onChange={handleChange('supplier')}
                fullWidth
              />
            </Grid>
          </Grid>

          <TextField
            label="Notes"
            value={form.notes}
            onChange={handleChange('notes')}
            multiline
            rows={2}
            fullWidth
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={handleSubmit}>
          {item ? 'Save Changes' : 'Add Item'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default InventoryEditor;
