import React, { useCallback, useEffect, useState } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  Snackbar,
  Alert,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import HealthAndSafetyIcon from '@mui/icons-material/HealthAndSafety';
import PhoneIcon from '@mui/icons-material/Phone';
import EmailIcon from '@mui/icons-material/Email';
import { motion } from 'framer-motion';
import {
  getInsurersAsync,
  addInsurerAsync,
  updateInsurerAsync,
  deleteInsurerAsync,
} from '../../services/database';
import ConfirmDialog from '../Common/ConfirmDialog';
import EmptyState from '../Common/EmptyState';

/**
 * The insurance companies the clinic deals with.
 *
 * The insurer used to be typed into each patient's record, so the same company
 * existed under several spellings and none of them could be listed, totalled or
 * chased. Here they are one list, each with the cover it usually gives, which
 * fills in when a patient is put on that company.
 */

const emptyForm = {
  name: '',
  contact_person: '',
  phone: '',
  email: '',
  address: '',
  default_coverage_percent: '',
  notes: '',
};

function InsurerManagement() {
  const [insurers, setInsurers] = useState([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [snackbar, setSnackbar] = useState(null);

  const load = useCallback(async () => {
    // Retired companies stay on the list here, greyed, because their claims and
    // last year's figures still name them.
    setInsurers(await getInsurersAsync(true));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = () => {
    setEditing(null);
    setForm(emptyForm);
    setError('');
    setDialogOpen(true);
  };

  const openEdit = (insurer) => {
    setEditing(insurer);
    setForm({
      name: insurer.name || '',
      contact_person: insurer.contact_person || '',
      phone: insurer.phone || '',
      email: insurer.email || '',
      address: insurer.address || '',
      default_coverage_percent: insurer.default_coverage_percent ?? '',
      notes: insurer.notes || '',
    });
    setError('');
    setDialogOpen(true);
  };

  const save = async () => {
    if (!form.name.trim()) {
      setError('Give the company a name');
      return;
    }
    const payload = {
      ...form,
      name: form.name.trim(),
      default_coverage_percent: Number(form.default_coverage_percent) || 0,
    };
    try {
      if (editing) await updateInsurerAsync(editing.id, payload);
      else await addInsurerAsync(payload);
      setDialogOpen(false);
      load();
    } catch (e) {
      // A duplicate name is the likely one, and the point of the list is that
      // each company appears once.
      setError(
        /UNIQUE/i.test(e?.message || '')
          ? 'There is already a company with that name'
          : `Could not save: ${e?.message || 'unknown error'}`
      );
    }
  };

  const remove = async () => {
    const insurer = confirmDelete;
    setConfirmDelete(null);
    if (!insurer) return;
    const result = await deleteInsurerAsync(insurer.id);
    setSnackbar(
      result?.deactivated
        ? `${insurer.name} has ${result.claims} charge${
            result.claims === 1 ? '' : 's'
          } against it, so it has been retired rather than deleted — the history stays.`
        : `${insurer.name} removed`
    );
    load();
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <Card sx={{ borderRadius: 3 }}>
        <CardContent sx={{ p: 0 }}>
          <Box sx={{ p: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={1.5} alignItems="center">
                <HealthAndSafetyIcon sx={{ color: 'primary.main' }} />
                <Box>
                  <Typography variant="subtitle1" fontWeight={700}>
                    Insurance companies
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {insurers.length} on file · patients are put on one of these
                  </Typography>
                </Box>
              </Stack>
              <Button variant="contained" size="small" startIcon={<AddIcon />} onClick={openNew}>
                Add company
              </Button>
            </Stack>
          </Box>

          <Box sx={{ p: 2.5 }}>
            {insurers.length === 0 ? (
              <EmptyState
                type="default"
                title="No insurance companies yet"
                subtitle="Add the companies this clinic bills, and patients can be put on one."
                actionLabel="Add company"
                onAction={openNew}
              />
            ) : (
              <Stack spacing={1.5}>
                {insurers.map((insurer) => (
                  <Box
                    key={insurer.id}
                    sx={{
                      p: 2,
                      borderRadius: 2,
                      border: '1px solid',
                      borderColor: 'divider',
                      opacity: insurer.is_active ? 1 : 0.6,
                    }}
                  >
                    <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                      <Box sx={{ minWidth: 0 }}>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Typography variant="subtitle2" fontWeight={700}>
                            {insurer.name}
                          </Typography>
                          {insurer.default_coverage_percent > 0 && (
                            <Chip
                              label={`covers ${insurer.default_coverage_percent}%`}
                              size="small"
                              sx={{
                                height: 20,
                                fontSize: 11,
                                fontWeight: 700,
                                bgcolor: 'primary.soft',
                                color: 'primary.dark',
                              }}
                            />
                          )}
                          {!insurer.is_active && (
                            <Chip
                              label="Retired"
                              size="small"
                              sx={{ height: 20, fontSize: 11, bgcolor: 'action.hover' }}
                            />
                          )}
                        </Stack>
                        <Stack direction="row" spacing={2} sx={{ mt: 0.5 }} flexWrap="wrap">
                          {insurer.contact_person && (
                            <Typography variant="caption" color="text.secondary">
                              {insurer.contact_person}
                            </Typography>
                          )}
                          {insurer.phone && (
                            <Stack direction="row" spacing={0.5} alignItems="center">
                              <PhoneIcon sx={{ fontSize: 13, color: 'text.disabled' }} />
                              <Typography variant="caption" color="text.secondary">
                                {insurer.phone}
                              </Typography>
                            </Stack>
                          )}
                          {insurer.email && (
                            <Stack direction="row" spacing={0.5} alignItems="center">
                              <EmailIcon sx={{ fontSize: 13, color: 'text.disabled' }} />
                              <Typography variant="caption" color="text.secondary">
                                {insurer.email}
                              </Typography>
                            </Stack>
                          )}
                        </Stack>
                      </Box>
                      <Stack direction="row" spacing={0.5}>
                        <Tooltip title="Edit">
                          <IconButton size="small" onClick={() => openEdit(insurer)}>
                            <EditIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Remove">
                          <IconButton
                            size="small"
                            color="error"
                            onClick={() => setConfirmDelete(insurer)}
                          >
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </Stack>
                    </Stack>
                  </Box>
                ))}
              </Stack>
            )}
          </Box>
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>
          {editing ? 'Edit company' : 'Add insurance company'}
        </DialogTitle>
        <DialogContent>
          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField
              label="Company name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              fullWidth
              required
              size="small"
            />
            <TextField
              label="Usual cover"
              type="number"
              value={form.default_coverage_percent}
              onChange={(e) => setForm({ ...form, default_coverage_percent: e.target.value })}
              fullWidth
              size="small"
              inputProps={{ min: 0, max: 100 }}
              InputProps={{ endAdornment: <InputAdornment position="end">%</InputAdornment> }}
              helperText="Fills in when a patient is put on this company; each patient can differ"
            />
            <TextField
              label="Contact person"
              value={form.contact_person}
              onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
              fullWidth
              size="small"
            />
            <Stack direction="row" spacing={2}>
              <TextField
                label="Phone"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                fullWidth
                size="small"
              />
              <TextField
                label="Email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                fullWidth
                size="small"
              />
            </Stack>
            <TextField
              label="Notes"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              fullWidth
              size="small"
              multiline
              minRows={2}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={save}>
            {editing ? 'Save' : 'Add'}
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={remove}
        title={`Remove ${confirmDelete?.name || ''}?`}
        message="If any charges are billed to this company it will be retired instead of deleted, so the history and anything still owed stay intact."
        confirmText="Remove"
        variant="danger"
      />

      <Snackbar
        open={Boolean(snackbar)}
        autoHideDuration={6000}
        onClose={() => setSnackbar(null)}
        message={snackbar}
      />
    </motion.div>
  );
}

export default InsurerManagement;
