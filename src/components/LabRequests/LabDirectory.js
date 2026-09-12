import React, { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  IconButton,
  InputAdornment,
  Tooltip,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import PriceChangeIcon from '@mui/icons-material/PriceChange';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import PhoneIcon from '@mui/icons-material/Phone';
import EmailIcon from '@mui/icons-material/Email';
import LocationOnIcon from '@mui/icons-material/LocationOn';
import BusinessIcon from '@mui/icons-material/Business';
import { motion, AnimatePresence } from 'framer-motion';
import {
  getLabsAsync,
  addLab,
  updateLab,
  deleteLab,
  getLabPricesAsync,
  setLabPriceAsync,
} from '../../services/database';
import { LAB_REQUEST_TYPES } from './LabRequestEditor';
import { currencySymbol } from '../../utils/currency';
import ConfirmDialog from '../Common/ConfirmDialog';
import EmptyState from '../Common/EmptyState';

const initialForm = {
  name: '',
  contact_person: '',
  phone: '',
  email: '',
  address: '',
  notes: '',
};

function LabDirectory({ open, onClose, onLabsChange }) {
  const [labs, setLabs] = useState([]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingLab, setEditingLab] = useState(null);
  const [form, setForm] = useState(initialForm);
  const [errors, setErrors] = useState({});
  const [deleteDialog, setDeleteDialog] = useState({ open: false, lab: null });
  const [pricesFor, setPricesFor] = useState(null);
  const [priceDraft, setPriceDraft] = useState({});

  const openPrices = async (lab) => {
    const rows = await getLabPricesAsync(lab.id);
    const draft = {};
    rows.forEach((row) => {
      draft[row.request_type] = row.price;
    });
    setPriceDraft(draft);
    setPricesFor(lab);
  };

  const savePrices = async () => {
    const lab = pricesFor;
    setPricesFor(null);
    if (!lab) return;
    // A blank means "they do not do this", which is different from zero, so the
    // row is removed rather than stored as free of charge.
    await Promise.all(
      LAB_REQUEST_TYPES.map((type) => {
        const value = priceDraft[type];
        if (value === '' || value === null || value === undefined) return Promise.resolve();
        return setLabPriceAsync(lab.id, type, Number(value) || 0);
      })
    );
  };

  const loadLabs = async () => {
    const data = await getLabsAsync();
    setLabs(data);
  };

  useEffect(() => {
    if (open) {
      loadLabs();
    }
  }, [open]);

  const handleAddNew = () => {
    setEditingLab(null);
    setForm(initialForm);
    setErrors({});
    setEditorOpen(true);
  };

  const handleEdit = (lab) => {
    setEditingLab(lab);
    setForm({
      name: lab.name || '',
      contact_person: lab.contact_person || '',
      phone: lab.phone || '',
      email: lab.email || '',
      address: lab.address || '',
      notes: lab.notes || '',
    });
    setErrors({});
    setEditorOpen(true);
  };

  const handleDelete = (lab) => {
    setDeleteDialog({ open: true, lab });
  };

  const confirmDelete = async () => {
    if (deleteDialog.lab) {
      await deleteLab(deleteDialog.lab.id);
      loadLabs();
      if (onLabsChange) onLabsChange();
    }
    setDeleteDialog({ open: false, lab: null });
  };

  const validate = () => {
    const newErrors = {};
    if (!form.name.trim()) {
      newErrors.name = 'Lab name is required';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) return;

    if (editingLab) {
      await updateLab(editingLab.id, form);
    } else {
      await addLab(form);
    }
    setEditorOpen(false);
    setEditingLab(null);
    loadLabs();
    if (onLabsChange) onLabsChange();
  };

  const handleChange = (field) => (e) => {
    setForm({ ...form, [field]: e.target.value });
    if (errors[field]) {
      setErrors({ ...errors, [field]: null });
    }
  };

  return (
    <>
      <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
        <DialogTitle>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="h6">Lab Directory</Typography>
            <Button startIcon={<AddIcon />} onClick={handleAddNew}>
              Add Lab
            </Button>
          </Stack>
        </DialogTitle>
        <DialogContent>
          {labs.length === 0 ? (
            <EmptyState
              icon={<BusinessIcon sx={{ fontSize: 48 }} />}
              title="No labs added"
              description="Add your first dental lab to the directory"
              action={
                <Button variant="contained" startIcon={<AddIcon />} onClick={handleAddNew}>
                  Add Lab
                </Button>
              }
            />
          ) : (
            <Grid container spacing={2} sx={{ mt: 0 }}>
              <AnimatePresence>
                {labs.map((lab) => (
                  <Grid key={lab.id} size={{ xs: 12, sm: 6 }}>
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                    >
                      <Card sx={{ borderRadius: 2 }}>
                        <CardContent>
                          <Stack
                            direction="row"
                            justifyContent="space-between"
                            alignItems="flex-start"
                          >
                            <Box sx={{ flex: 1 }}>
                              <Typography variant="subtitle1" fontWeight={600}>
                                {lab.name}
                              </Typography>
                              {lab.contact_person && (
                                <Typography variant="body2" color="text.secondary">
                                  Contact: {lab.contact_person}
                                </Typography>
                              )}
                            </Box>
                            <Stack direction="row" spacing={0.5}>
                              <Tooltip title="What this lab charges">
                                <IconButton size="small" onClick={() => openPrices(lab)}>
                                  <PriceChangeIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                              <IconButton size="small" onClick={() => handleEdit(lab)}>
                                <EditIcon fontSize="small" />
                              </IconButton>
                              <IconButton
                                aria-label="Delete lab"
                                size="small"
                                color="error"
                                onClick={() => handleDelete(lab)}
                              >
                                <DeleteIcon fontSize="small" />
                              </IconButton>
                            </Stack>
                          </Stack>

                          <Stack spacing={0.5} sx={{ mt: 1.5 }}>
                            {lab.phone && (
                              <Stack direction="row" alignItems="center" spacing={1}>
                                <PhoneIcon sx={{ fontSize: 16, color: 'text.secondary' }} />
                                <Typography variant="body2">{lab.phone}</Typography>
                              </Stack>
                            )}
                            {lab.email && (
                              <Stack direction="row" alignItems="center" spacing={1}>
                                <EmailIcon sx={{ fontSize: 16, color: 'text.secondary' }} />
                                <Typography variant="body2">{lab.email}</Typography>
                              </Stack>
                            )}
                            {lab.address && (
                              <Stack direction="row" alignItems="center" spacing={1}>
                                <LocationOnIcon sx={{ fontSize: 16, color: 'text.secondary' }} />
                                <Typography variant="body2">{lab.address}</Typography>
                              </Stack>
                            )}
                          </Stack>
                        </CardContent>
                      </Card>
                    </motion.div>
                  </Grid>
                ))}
              </AnimatePresence>
            </Grid>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose}>Close</Button>
        </DialogActions>
      </Dialog>

      {/* Lab Editor Dialog */}
      <Dialog open={editorOpen} onClose={() => setEditorOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{editingLab ? 'Edit Lab' : 'Add New Lab'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField
              label="Lab Name"
              value={form.name}
              onChange={handleChange('name')}
              error={!!errors.name}
              helperText={errors.name}
              required
              fullWidth
            />
            <TextField
              label="Contact Person"
              value={form.contact_person}
              onChange={handleChange('contact_person')}
              fullWidth
            />
            <Grid container spacing={2}>
              <Grid size={6}>
                <TextField
                  label="Phone"
                  value={form.phone}
                  onChange={handleChange('phone')}
                  fullWidth
                />
              </Grid>
              <Grid size={6}>
                <TextField
                  label="Email"
                  type="email"
                  value={form.email}
                  onChange={handleChange('email')}
                  fullWidth
                />
              </Grid>
            </Grid>
            <TextField
              label="Address"
              value={form.address}
              onChange={handleChange('address')}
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
          <Button onClick={() => setEditorOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleSave}>
            {editingLab ? 'Save Changes' : 'Add Lab'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={deleteDialog.open}
        title="Delete Lab"
        message={`Are you sure you want to delete "${deleteDialog.lab?.name}"? This will not affect existing lab requests.`}
        confirmText="Delete"
        confirmColor="error"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteDialog({ open: false, lab: null })}
      />

      {/* Each lab quotes its own prices — two labs charge differently for the
          same crown — so a request can be costed from the list rather than from
          memory. */}
      <Dialog open={Boolean(pricesFor)} onClose={() => setPricesFor(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>{pricesFor?.name} — prices</DialogTitle>
        <DialogContent>
          <Typography variant="caption" color="text.secondary">
            Leave a row blank if this lab does not do that work. These fill in the cost when a
            request is raised; it can still be changed on the request itself.
          </Typography>
          <Stack spacing={1.5} sx={{ mt: 2 }}>
            {LAB_REQUEST_TYPES.map((type) => (
              <TextField
                key={type}
                label={type}
                type="number"
                size="small"
                value={priceDraft[type] ?? ''}
                onChange={(e) => setPriceDraft((prev) => ({ ...prev, [type]: e.target.value }))}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">{currencySymbol()}</InputAdornment>
                  ),
                }}
                fullWidth
              />
            ))}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setPricesFor(null)} sx={{ textTransform: 'none' }}>
            Cancel
          </Button>
          <Button variant="contained" onClick={savePrices} sx={{ textTransform: 'none' }}>
            Save prices
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

export default LabDirectory;
