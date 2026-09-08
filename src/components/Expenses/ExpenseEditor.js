import React, { useState, useEffect } from 'react';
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
} from '@mui/material';
import { format } from 'date-fns';
import { getInventoryItemsAsync } from '../../services/database';
import DateField from '../Common/DateField';

const initialForm = {
  category: '',
  description: '',
  amount: '',
  expense_date: format(new Date(), 'yyyy-MM-dd'),
  inventory_id: null,
  receipt_ref: '',
  notes: '',
};

function ExpenseEditor({ open, onClose, onSave, expense, categories }) {
  const [form, setForm] = useState(initialForm);
  const [errors, setErrors] = useState({});
  const [inventoryItems, setInventoryItems] = useState([]);
  const [selectedInventory, setSelectedInventory] = useState(null);

  useEffect(() => {
    const loadInventory = async () => {
      const items = await getInventoryItemsAsync();
      setInventoryItems(items);
    };
    if (open) {
      loadInventory();
    }
  }, [open]);

  useEffect(() => {
    if (expense) {
      setForm({
        category: expense.category || '',
        description: expense.description || '',
        amount: expense.amount || '',
        expense_date: expense.expense_date || format(new Date(), 'yyyy-MM-dd'),
        inventory_id: expense.inventory_id || null,
        receipt_ref: expense.receipt_ref || '',
        notes: expense.notes || '',
      });
      if (expense.inventory_id) {
        const inv = inventoryItems.find((i) => i.id === expense.inventory_id);
        setSelectedInventory(inv || null);
      } else {
        setSelectedInventory(null);
      }
    } else {
      setForm(initialForm);
      setSelectedInventory(null);
    }
    setErrors({});
  }, [expense, open, inventoryItems]);

  const validate = () => {
    const newErrors = {};
    if (!form.category) {
      newErrors.category = 'Category is required';
    }
    if (!form.amount || parseFloat(form.amount) <= 0) {
      newErrors.amount = 'Amount must be greater than 0';
    }
    if (!form.expense_date) {
      newErrors.expense_date = 'Date is required';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = () => {
    if (!validate()) return;

    onSave({
      ...form,
      amount: parseFloat(form.amount) || 0,
      inventory_id: selectedInventory?.id || null,
    });
  };

  const handleChange = (field) => (e) => {
    setForm({ ...form, [field]: e.target.value });
    if (errors[field]) {
      setErrors({ ...errors, [field]: null });
    }
  };

  const handleInventoryChange = (event, newValue) => {
    setSelectedInventory(newValue);
    if (newValue) {
      // Auto-fill description if empty
      if (!form.description) {
        setForm((prev) => ({
          ...prev,
          description: `Purchase: ${newValue.name}`,
          category: 'Inventory Purchase',
        }));
      }
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{expense ? 'Edit Expense' : 'Add New Expense'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <Grid container spacing={2}>
            <Grid size={6}>
              <FormControl fullWidth error={!!errors.category} required>
                <InputLabel>Category</InputLabel>
                <Select value={form.category} label="Category" onChange={handleChange('category')}>
                  {categories.map((cat) => (
                    <MenuItem key={cat.id} value={cat.name}>
                      <Stack direction="row" alignItems="center" spacing={1}>
                        <span
                          style={{
                            width: 12,
                            height: 12,
                            borderRadius: '50%',
                            backgroundColor: cat.color,
                            display: 'inline-block',
                          }}
                        />
                        <span>{cat.name}</span>
                      </Stack>
                    </MenuItem>
                  ))}
                </Select>
                {errors.category && (
                  <span style={{ color: '#d32f2f', fontSize: '0.75rem', marginTop: 3 }}>
                    {errors.category}
                  </span>
                )}
              </FormControl>
            </Grid>
            <Grid size={6}>
              <DateField
                label="Date"
                value={form.expense_date}
                onChange={handleChange('expense_date')}
                error={!!errors.expense_date}
                helperText={errors.expense_date}
                InputLabelProps={{ shrink: true }}
                required
                fullWidth
              />
            </Grid>
          </Grid>

          <TextField
            label="Amount"
            type="number"
            value={form.amount}
            onChange={handleChange('amount')}
            error={!!errors.amount}
            helperText={errors.amount}
            InputProps={{
              startAdornment: <InputAdornment position="start">{currencySymbol()}</InputAdornment>,
            }}
            inputProps={{ min: 0, step: 0.01 }}
            required
            fullWidth
          />

          <TextField
            label="Description"
            value={form.description}
            onChange={handleChange('description')}
            fullWidth
          />

          <Autocomplete
            options={inventoryItems}
            getOptionLabel={(option) => option.name || ''}
            value={selectedInventory}
            onChange={handleInventoryChange}
            renderInput={(params) => (
              <TextField
                {...params}
                label="Link to Inventory (optional)"
                placeholder="Search inventory items..."
              />
            )}
          />

          <TextField
            label="Receipt Reference"
            value={form.receipt_ref}
            onChange={handleChange('receipt_ref')}
            placeholder="Invoice #, receipt #, etc."
            fullWidth
          />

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
          {expense ? 'Save Changes' : 'Add Expense'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default ExpenseEditor;
