import React, { useState, useEffect } from 'react';
import { loadPatientTags } from '../../hooks/usePatientTags';
import { currencySymbol, formatCurrency } from '../../utils/currency';
import {
  Alert,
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
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import ListAltIcon from '@mui/icons-material/ListAlt';
import { motion } from 'framer-motion';
import { getProcedureTemplatesAsync } from '../../services/database';

const SETTING_KEY = 'price_lists';
const LEGACY_KEY = 'dentcare_price_lists';

// The same story as the patient tags: these were kept in this machine's
// localStorage, so a price list created at the desk did not exist for anyone
// reaching the app over the network, and their patients were quoted the
// standard fee with nothing to show anything was wrong. Clinic-wide data, so
// it lives in the database and travels over both transports.
const settingsApi = () => window.electronAPI?.database;

const parseLists = (value) => {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};

const readLegacy = () => {
  try {
    return parseLists(localStorage.getItem(LEGACY_KEY));
  } catch {
    return [];
  }
};

/** The clinic's price lists, lifting anything left behind on this machine. */
export async function loadPriceLists() {
  const stored = parseLists(await settingsApi()?.getSetting?.(SETTING_KEY));
  if (stored.length > 0) return stored;

  const legacy = readLegacy();
  if (legacy.length > 0) {
    try {
      await settingsApi()?.setSetting?.(SETTING_KEY, JSON.stringify(legacy));
    } catch {
      /* returned anyway, and the local copy is left where it is */
    }
    return legacy;
  }
  return [];
}

export async function savePriceLists(lists) {
  await settingsApi()?.setSetting?.(SETTING_KEY, JSON.stringify(lists));
}

/**
 * The overridden price for a procedure, or null to use the standard fee.
 *
 * Takes the lists rather than fetching them, so a caller pricing rows while it
 * renders stays synchronous: it loads the lists once and passes them in.
 */
export function priceForProcedure(lists, procedureCode, patientTags = []) {
  if (!patientTags || patientTags.length === 0) return null;
  for (const list of lists || []) {
    const hasMatchingTag = (list.tags || []).some((tag) => patientTags.includes(tag));
    if (hasMatchingTag && list.overrides) {
      const override = list.overrides.find((o) => o.code === procedureCode);
      if (override) return parseFloat(override.price);
    }
  }
  return null;
}

function PriceListManagement() {
  const [priceLists, setPriceLists] = useState([]);
  const [saveError, setSaveError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingList, setEditingList] = useState(null);
  const [form, setForm] = useState({ name: '', tags: [] });
  const [overrides, setOverrides] = useState([]);
  const [procedures, setProcedures] = useState([]);
  const [customTags, setCustomTags] = useState([]);

  // Override form
  const [overrideCode, setOverrideCode] = useState('');
  const [overridePrice, setOverridePrice] = useState('');

  useEffect(() => {
    loadProcedures();
    loadPatientTags()
      .then(setCustomTags)
      .catch(() => setCustomTags([]));
    loadPriceLists()
      .then(setPriceLists)
      .catch(() => setPriceLists([]));
  }, []);

  const loadProcedures = async () => {
    const procs = await getProcedureTemplatesAsync();
    setProcedures(procs);
  };

  const handleOpen = (list = null) => {
    if (list) {
      setEditingList(list);
      setForm({ name: list.name, tags: list.tags || [] });
      setOverrides(list.overrides || []);
    } else {
      setEditingList(null);
      setForm({ name: '', tags: [] });
      setOverrides([]);
    }
    setOverrideCode('');
    setOverridePrice('');
    setDialogOpen(true);
  };

  const handleSave = () => {
    if (!form.name.trim()) return;
    const newList = {
      id: editingList ? editingList.id : Date.now(),
      name: form.name.trim(),
      tags: form.tags,
      overrides,
    };
    let updated;
    if (editingList) {
      updated = priceLists.map((l) => (l.id === editingList.id ? newList : l));
    } else {
      updated = [...priceLists, newList];
    }
    setPriceLists(updated);
    savePriceLists(updated).catch(() =>
      setSaveError('Could not save the price list. You may not have permission to change settings.')
    );
    setDialogOpen(false);
  };

  const handleDelete = (id) => {
    const updated = priceLists.filter((l) => l.id !== id);
    setPriceLists(updated);
    savePriceLists(updated).catch(() =>
      setSaveError('Could not save the price list. You may not have permission to change settings.')
    );
  };

  const handleAddOverride = () => {
    if (!overrideCode || !overridePrice) return;
    const proc = procedures.find((p) => p.code === overrideCode);
    setOverrides((prev) => {
      const existing = prev.findIndex((o) => o.code === overrideCode);
      const entry = {
        code: overrideCode,
        name: proc?.name || overrideCode,
        price: overridePrice,
      };
      if (existing >= 0) {
        const copy = [...prev];
        copy[existing] = entry;
        return copy;
      }
      return [...prev, entry];
    });
    setOverrideCode('');
    setOverridePrice('');
  };

  const handleRemoveOverride = (code) => {
    setOverrides((prev) => prev.filter((o) => o.code !== code));
  };

  const handleTagToggle = (tag) => {
    setForm((prev) => ({
      ...prev,
      tags: prev.tags.includes(tag) ? prev.tags.filter((t) => t !== tag) : [...prev.tags, tag],
    }));
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      <Card sx={{ borderRadius: 3 }}>
        <CardContent sx={{ p: 0 }}>
          {saveError && (
            <Alert severity="error" sx={{ m: 2, borderRadius: 2 }} onClose={() => setSaveError('')}>
              {saveError}
            </Alert>
          )}
          <Box sx={{ p: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={1.5} alignItems="center">
                <Box
                  sx={{
                    width: 36,
                    height: 36,
                    borderRadius: 2,
                    background: 'transparent',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <ListAltIcon sx={{ color: '#64748B', fontSize: 18 }} />
                </Box>
                <Box>
                  <Typography variant="subtitle1" fontWeight={700}>
                    Price Lists
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {priceLists.length} list{priceLists.length !== 1 ? 's' : ''} — Custom pricing
                    per patient tag
                  </Typography>
                </Box>
              </Stack>
              <Button
                variant="contained"
                size="small"
                startIcon={<AddIcon />}
                onClick={() => handleOpen()}
              >
                Add Price List
              </Button>
            </Stack>
          </Box>

          <Box sx={{ p: 2.5 }}>
            {priceLists.length === 0 ? (
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ fontStyle: 'italic', textAlign: 'center', py: 4 }}
              >
                No price lists yet. Create one to set custom procedure prices for patients with
                specific tags.
              </Typography>
            ) : (
              <Stack spacing={2}>
                {priceLists.map((list) => (
                  <Card key={list.id} variant="outlined" sx={{ borderRadius: 2 }}>
                    <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
                      <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                        <Box sx={{ flex: 1 }}>
                          <Typography variant="subtitle2" fontWeight={700}>
                            {list.name}
                          </Typography>
                          <Stack
                            direction="row"
                            spacing={0.5}
                            sx={{ mt: 0.5, flexWrap: 'wrap', gap: 0.5 }}
                          >
                            {(list.tags || []).map((tag) => (
                              <Chip
                                key={tag}
                                label={tag}
                                size="small"
                                sx={{
                                  height: 20,
                                  fontSize: 11,
                                  bgcolor: 'primary.softBorder',
                                  color: 'primary.dark',
                                }}
                              />
                            ))}
                          </Stack>
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ mt: 1, display: 'block' }}
                          >
                            {(list.overrides || []).length} price override
                            {(list.overrides || []).length !== 1 ? 's' : ''}
                          </Typography>
                        </Box>
                        <Stack direction="row" spacing={0.5}>
                          <IconButton
                            size="small"
                            onClick={() => handleOpen(list)}
                            aria-label="Edit price list"
                          >
                            <EditIcon fontSize="small" />
                          </IconButton>
                          <IconButton
                            aria-label="Delete price list"
                            size="small"
                            color="error"
                            onClick={() => handleDelete(list.id)}
                          >
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Stack>
                      </Stack>
                    </CardContent>
                  </Card>
                ))}
              </Stack>
            )}
          </Box>
        </CardContent>
      </Card>

      {/* Price List Editor Dialog */}
      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        maxWidth="sm"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}
      >
        <DialogTitle sx={{ fontWeight: 700 }}>
          {editingList ? 'Edit Price List' : 'New Price List'}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ mt: 1 }}>
            <TextField
              label="List Name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              fullWidth
              size="small"
              placeholder="e.g., Insurance Plan A, VIP Patients"
            />

            {/* Tag Selection */}
            <Box>
              <Typography variant="body2" fontWeight={600} sx={{ mb: 1 }}>
                Assign to Patient Tags
              </Typography>
              {customTags.length === 0 ? (
                <Typography variant="caption" color="text.secondary">
                  No patient tags defined. Add tags in General settings first.
                </Typography>
              ) : (
                <Stack direction="row" spacing={0.5} flexWrap="wrap" sx={{ gap: 0.5 }}>
                  {customTags.map((tag) => (
                    <Chip
                      key={tag}
                      label={tag}
                      size="small"
                      clickable
                      variant={form.tags.includes(tag) ? 'filled' : 'outlined'}
                      color={form.tags.includes(tag) ? 'primary' : 'default'}
                      onClick={() => handleTagToggle(tag)}
                    />
                  ))}
                </Stack>
              )}
            </Box>

            {/* Price Overrides */}
            <Box>
              <Typography variant="body2" fontWeight={600} sx={{ mb: 1 }}>
                Price Overrides ({overrides.length})
              </Typography>
              {overrides.length > 0 && (
                <Stack spacing={0.5} sx={{ mb: 2, maxHeight: 200, overflow: 'auto' }}>
                  {overrides.map((o) => (
                    <Stack
                      key={o.code}
                      direction="row"
                      justifyContent="space-between"
                      alignItems="center"
                      sx={{ p: 1, bgcolor: 'background.default', borderRadius: 1 }}
                    >
                      <Box>
                        <Typography variant="body2" fontWeight={600}>
                          {o.name}
                        </Typography>
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{ fontFamily: 'monospace' }}
                        >
                          {o.code}
                        </Typography>
                      </Box>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Typography variant="body2" fontWeight={700} color="primary">
                          {formatCurrency(parseFloat(o.price))}
                        </Typography>
                        <IconButton
                          size="small"
                          onClick={() => handleRemoveOverride(o.code)}
                          aria-label="Remove price"
                        >
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Stack>
                    </Stack>
                  ))}
                </Stack>
              )}
              <Stack direction="row" spacing={1}>
                <TextField
                  select
                  label="Procedure"
                  value={overrideCode}
                  onChange={(e) => setOverrideCode(e.target.value)}
                  size="small"
                  sx={{ flex: 2 }}
                >
                  {procedures.map((p) => (
                    <MenuItem key={p.code} value={p.code}>
                      {p.name} ({p.code})
                    </MenuItem>
                  ))}
                </TextField>
                <TextField
                  label="Price"
                  type="number"
                  value={overridePrice}
                  onChange={(e) => setOverridePrice(e.target.value)}
                  size="small"
                  sx={{ flex: 1 }}
                  InputProps={{
                    startAdornment: (
                      <Typography sx={{ mr: 0.5, fontSize: 14 }}>{currencySymbol()}</Typography>
                    ),
                  }}
                />
                <Button
                  variant="outlined"
                  size="small"
                  onClick={handleAddOverride}
                  disabled={!overrideCode || !overridePrice}
                  sx={{ minWidth: 60 }}
                >
                  Add
                </Button>
              </Stack>
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 3 }}>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleSave} disabled={!form.name.trim()}>
            {editingList ? 'Save Changes' : 'Create List'}
          </Button>
        </DialogActions>
      </Dialog>
    </motion.div>
  );
}

export default PriceListManagement;
