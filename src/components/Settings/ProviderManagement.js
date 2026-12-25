import React, { useState, useEffect, useCallback } from 'react';
import { clickable } from '../../utils/clickable';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Grid,
  IconButton,
  Snackbar,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { motion } from 'framer-motion';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import MedicalServicesIcon from '@mui/icons-material/MedicalServices';
import PhoneIcon from '@mui/icons-material/Phone';
import EmailIcon from '@mui/icons-material/Email';
import {
  getProvidersAsync,
  addProviderAsync,
  updateProviderAsync,
  deleteProviderAsync,
} from '../../services/database';
import { animations, colors, gradients } from '../../theme';
import ConfirmDialog from '../Common/ConfirmDialog';
import EmptyState from '../Common/EmptyState';

// Provider color options
const colorOptions = [
  { value: '#4338CA', label: 'Blue' },
  { value: '#14b8a6', label: 'Teal' },
  { value: '#059669', label: 'Green' },
  { value: '#7C3AED', label: 'Purple' },
  { value: '#B45309', label: 'Amber' },
  { value: '#DC2626', label: 'Rose' },
  { value: '#ec4899', label: 'Pink' },
  { value: '#5B616E', label: 'Slate' },
];

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.02, delayChildren: 0.02 },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.15, ease: [0.25, 0.1, 0.25, 1] } },
};

function ProviderDialog({ open, onClose, provider = null, onSave }) {
  const [formData, setFormData] = useState({
    name: '',
    title: '',
    specialty: '',
    phone: '',
    email: '',
    color: '#4338CA',
    is_active: true,
  });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  const isEditing = !!provider;

  useEffect(() => {
    if (provider) {
      setFormData({
        name: provider.name || '',
        title: provider.title || '',
        specialty: provider.specialty || '',
        phone: provider.phone || '',
        email: provider.email || '',
        color: provider.color || '#4338CA',
        is_active: provider.is_active !== 0,
      });
    } else {
      setFormData({
        name: '',
        title: '',
        specialty: '',
        phone: '',
        email: '',
        color: '#4338CA',
        is_active: true,
      });
    }
    setErrors({});
  }, [provider, open]);

  const validate = () => {
    const newErrors = {};

    if (!formData.name.trim()) {
      newErrors.name = 'Name is required';
    }

    if (formData.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      newErrors.email = 'Invalid email address';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async () => {
    if (!validate()) return;

    setLoading(true);
    try {
      await onSave(formData);
      onClose();
    } catch (error) {
      setErrors({ submit: 'Failed to save provider. Please try again.' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>
        <Stack direction="row" alignItems="center" spacing={1}>
          <MedicalServicesIcon color="primary" />
          <Typography variant="h6" fontWeight={600}>
            {isEditing ? 'Edit Provider' : 'Add Provider'}
          </Typography>
        </Stack>
      </DialogTitle>
      <DialogContent dividers>
        {errors.submit && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {errors.submit}
          </Alert>
        )}

        <Stack spacing={2.5} sx={{ mt: 1 }}>
          <TextField
            fullWidth
            label="Full Name"
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            error={!!errors.name}
            helperText={errors.name}
            placeholder="Dr. John Smith"
          />

          <Grid container spacing={2}>
            <Grid size={6}>
              <TextField
                fullWidth
                label="Title"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                placeholder="DDS, DMD, etc."
              />
            </Grid>
            <Grid size={6}>
              <TextField
                fullWidth
                label="Specialty"
                value={formData.specialty}
                onChange={(e) => setFormData({ ...formData, specialty: e.target.value })}
                placeholder="General Dentistry"
              />
            </Grid>
          </Grid>

          <Grid container spacing={2}>
            <Grid size={6}>
              <TextField
                fullWidth
                label="Phone"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                placeholder="(555) 123-4567"
              />
            </Grid>
            <Grid size={6}>
              <TextField
                fullWidth
                label="Email"
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                error={!!errors.email}
                helperText={errors.email}
              />
            </Grid>
          </Grid>

          {/* Color Selection */}
          <Box>
            <Typography variant="subtitle2" fontWeight={600} mb={1}>
              Calendar Color
            </Typography>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {colorOptions.map((color) => (
                <Tooltip key={color.value} title={color.label}>
                  <Box
                    {...clickable(() => setFormData({ ...formData, color: color.value }))}
                    sx={{
                      width: 36,
                      height: 36,
                      borderRadius: 2,
                      bgcolor: color.value,
                      cursor: 'pointer',
                      border:
                        formData.color === color.value
                          ? '3px solid #1F2229'
                          : '3px solid transparent',
                      transition: 'all 0.2s',
                      '&:hover': {
                        transform: 'scale(1.1)',
                      },
                    }}
                  />
                </Tooltip>
              ))}
            </Stack>
          </Box>

          <FormControlLabel
            control={
              <Switch
                checked={formData.is_active}
                onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
              />
            }
            label="Active Provider"
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button onClick={onClose} disabled={loading}>
          Cancel
        </Button>
        <Button
          variant="contained"
          onClick={handleSubmit}
          disabled={loading}
          sx={{ background: gradients.primary }}
        >
          {loading ? 'Saving...' : isEditing ? 'Save Changes' : 'Add Provider'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function ProviderManagement() {
  const [providers, setProviders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingProvider, setEditingProvider] = useState(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [providerToDelete, setProviderToDelete] = useState(null);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

  const loadProviders = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getProvidersAsync();
      setProviders(data || []);
    } catch (error) {
      console.error('Failed to load providers:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProviders();
  }, [loadProviders]);

  const handleAddProvider = () => {
    setEditingProvider(null);
    setDialogOpen(true);
  };

  const handleEditProvider = (provider) => {
    setEditingProvider(provider);
    setDialogOpen(true);
  };

  const handleDeleteClick = (provider) => {
    setProviderToDelete(provider);
    setDeleteDialogOpen(true);
  };

  // Say it worked only once it has. This announced success before knowing, so a
  // save that threw still showed "Provider added successfully".
  const handleSaveProvider = async (providerData) => {
    try {
      if (editingProvider) {
        await updateProviderAsync(editingProvider.id, providerData);
        setSnackbar({ open: true, message: 'Provider updated', severity: 'success' });
      } else {
        await addProviderAsync(providerData);
        setSnackbar({ open: true, message: 'Provider added', severity: 'success' });
      }
    } catch (e) {
      setSnackbar({
        open: true,
        message: `Could not save the provider: ${e?.message || 'unknown error'}`,
        severity: 'error',
      });
    }
    loadProviders();
  };

  const handleConfirmDelete = async () => {
    if (!providerToDelete) return;

    try {
      await deleteProviderAsync(providerToDelete.id);
      setSnackbar({ open: true, message: 'Provider deleted successfully', severity: 'success' });
      loadProviders();
    } catch (error) {
      setSnackbar({
        open: true,
        message: error?.message || 'Failed to delete provider',
        severity: 'error',
      });
    }

    setDeleteDialogOpen(false);
    setProviderToDelete(null);
  };

  const getInitials = (name) => {
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  if (providers.length === 0 && !loading) {
    return (
      <Box>
        <Stack direction="row" justifyContent="space-between" alignItems="center" mb={3}>
          <Box>
            <Typography variant="h5" fontWeight={700}>
              Provider Management
            </Typography>
            <Typography variant="body2" color="text.secondary">
              How each dentist is paid is set in Reports, under Dentist pay
            </Typography>
          </Box>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={handleAddProvider}
            sx={{ background: gradients.primary }}
          >
            Add Provider
          </Button>
        </Stack>

        <EmptyState
          icon={<MedicalServicesIcon sx={{ fontSize: 48, color: colors.neutral[400] }} />}
          title="No Providers Yet"
          description="Add your dentists, hygienists, and other providers to assign them to appointments and track their schedules."
          action={
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={handleAddProvider}
              sx={{ background: gradients.primary }}
            >
              Add First Provider
            </Button>
          }
        />

        <ProviderDialog
          open={dialogOpen}
          onClose={() => setDialogOpen(false)}
          provider={editingProvider}
          onSave={handleSaveProvider}
        />
      </Box>
    );
  }

  return (
    <motion.div variants={containerVariants} initial="hidden" animate="visible">
      {/* Header */}
      <motion.div variants={itemVariants}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" mb={3}>
          <Box>
            <Typography variant="h5" fontWeight={700}>
              Provider Management
            </Typography>
            <Typography variant="body2" color="text.secondary">
              How each dentist is paid is set in Reports, under Dentist pay
            </Typography>
          </Box>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={handleAddProvider}
            sx={{ background: gradients.primary }}
          >
            Add Provider
          </Button>
        </Stack>
      </motion.div>

      {/* Providers Grid */}
      <Grid container spacing={2}>
        {providers.map((provider) => (
          <Grid key={provider.id} size={{ xs: 12, sm: 6, md: 4 }}>
            {/* Animates itself in rather than waiting to be told by the parent.
                The parent's entrance runs once, on mount, when the providers
                have not loaded yet — so cards arriving afterwards inherited
                "hidden" and were never moved to "visible". They were on the
                page at zero opacity: present, findable, and completely
                invisible, which reads exactly like nothing having saved. */}
            <motion.div {...animations.itemOnMount}>
              <Card
                elevation={0}
                sx={{
                  p: 2,
                  border: `1px solid ${colors.neutral[200]}`,
                  borderRadius: 3,
                  borderTop: `4px solid ${provider.color || colors.primary.main}`,
                  transition: 'all 0.2s',
                  '&:hover': {
                    boxShadow: `0 4px 20px ${provider.color}20`,
                  },
                }}
              >
                <Stack direction="row" spacing={2} alignItems="flex-start">
                  <Avatar
                    sx={{
                      width: 56,
                      height: 56,
                      bgcolor: provider.color || colors.primary.main,
                      fontWeight: 700,
                      fontSize: 18,
                    }}
                  >
                    {getInitials(provider.name)}
                  </Avatar>

                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                      <Box>
                        <Typography variant="subtitle1" fontWeight={700} noWrap>
                          {provider.name}
                        </Typography>
                        {provider.title && (
                          <Typography variant="caption" color="text.secondary">
                            {provider.title}
                          </Typography>
                        )}
                      </Box>
                      <Chip
                        size="small"
                        label={provider.is_active ? 'Active' : 'Inactive'}
                        color={provider.is_active ? 'success' : 'default'}
                        sx={{ height: 22, fontSize: 10 }}
                      />
                    </Stack>

                    {provider.specialty && (
                      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                        {provider.specialty}
                      </Typography>
                    )}

                    <Stack direction="row" spacing={2} sx={{ mt: 1.5 }}>
                      {provider.phone && (
                        <Stack direction="row" alignItems="center" spacing={0.5}>
                          <PhoneIcon sx={{ fontSize: 14, color: colors.neutral[400] }} />
                          <Typography variant="caption" color="text.secondary">
                            {provider.phone}
                          </Typography>
                        </Stack>
                      )}
                      {provider.email && (
                        <Stack direction="row" alignItems="center" spacing={0.5}>
                          <EmailIcon sx={{ fontSize: 14, color: colors.neutral[400] }} />
                          <Typography variant="caption" color="text.secondary" noWrap>
                            {provider.email}
                          </Typography>
                        </Stack>
                      )}
                    </Stack>

                    <Stack direction="row" spacing={0.5} sx={{ mt: 2 }}>
                      <Tooltip title="Edit">
                        <IconButton size="small" onClick={() => handleEditProvider(provider)}>
                          <EditIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Delete">
                        <IconButton
                          size="small"
                          color="error"
                          onClick={() => handleDeleteClick(provider)}
                        >
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  </Box>
                </Stack>
              </Card>
            </motion.div>
          </Grid>
        ))}
      </Grid>

      {/* Provider Dialog */}
      <ProviderDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        provider={editingProvider}
        onSave={handleSaveProvider}
      />

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={deleteDialogOpen}
        onClose={() => setDeleteDialogOpen(false)}
        onConfirm={handleConfirmDelete}
        title="Delete Provider"
        message={`Are you sure you want to delete "${providerToDelete?.name}"? This action cannot be undone.`}
        confirmText="Delete"
        variant="danger"
      />

      {/* Snackbar */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={() => setSnackbar({ ...snackbar, open: false })}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          onClose={() => setSnackbar({ ...snackbar, open: false })}
          severity={snackbar.severity}
          variant="filled"
          sx={{ borderRadius: 2 }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </motion.div>
  );
}

export default ProviderManagement;
