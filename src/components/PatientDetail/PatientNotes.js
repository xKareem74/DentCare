import React, { useState, useEffect, useCallback } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  FormGroup,
  FormLabel,
  Grid,
  IconButton,
  InputAdornment,
  MenuItem,
  Paper,
  Snackbar,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import NoteAltIcon from '@mui/icons-material/NoteAlt';
import MedicalInformationIcon from '@mui/icons-material/MedicalInformation';
import PaymentIcon from '@mui/icons-material/Payment';
import EventIcon from '@mui/icons-material/Event';
import PersonIcon from '@mui/icons-material/Person';
import AssignmentIcon from '@mui/icons-material/Assignment';
import { format, parseISO, isValid } from 'date-fns';
import { motion, AnimatePresence } from 'framer-motion';
import {
  getPatientNotesAsync,
  addPatientNote,
  updatePatientNote,
  deletePatientNote,
  getProcedureTemplatesAsync,
} from '../../services/database';
import ConfirmDialog from '../Common/ConfirmDialog';
import EmptyState from '../Common/EmptyState';
import { getTemplateForCategory } from '../../utils/procedureNoteTemplates';

const noteTypes = [
  { value: 'general', label: 'General', icon: NoteAltIcon, color: 'text.secondary' },
  { value: 'clinical', label: 'Clinical', icon: MedicalInformationIcon, color: '#059669' },
  { value: 'billing', label: 'Billing', icon: PaymentIcon, color: '#B45309' },
  { value: 'appointment', label: 'Appointment', icon: EventIcon, color: '#4F46E5' },
  { value: 'personal', label: 'Personal', icon: PersonIcon, color: '#4F46E5' },
];

const getNoteTypeInfo = (type) => noteTypes.find((t) => t.value === type) || noteTypes[0];

const EMPTY_FORM = { note: '', note_type: 'general', procedure_code: null, structured_data: {} };

function StructuredFields({ template, data, onChange }) {
  const handleChange = (key, value) => onChange({ ...data, [key]: value });

  const handleMultiCheck = (key, option, checked) => {
    const current = Array.isArray(data[key]) ? data[key] : [];
    const next = checked ? [...current, option] : current.filter((o) => o !== option);
    onChange({ ...data, [key]: next });
  };

  return (
    <Box
      sx={{
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 2,
        p: 2,
        bgcolor: 'background.default',
      }}
    >
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
        <AssignmentIcon sx={{ fontSize: 16, color: template.color }} />
        <Typography
          variant="caption"
          fontWeight={700}
          color={template.color}
          sx={{ textTransform: 'uppercase', letterSpacing: 0.5 }}
        >
          {template.label} — Clinical Fields
        </Typography>
      </Stack>
      <Grid container spacing={1.5}>
        {template.fields.map((field) => {
          if (field.type === 'multicheck') {
            const selected = Array.isArray(data[field.key]) ? data[field.key] : [];
            return (
              <Grid size={12} key={field.key}>
                <FormLabel
                  sx={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'text.secondary',
                    display: 'block',
                    mb: 0.5,
                  }}
                >
                  {field.label}
                </FormLabel>
                <FormGroup row>
                  {field.options.map((opt) => (
                    <FormControlLabel
                      key={opt}
                      control={
                        <Checkbox
                          size="small"
                          checked={selected.includes(opt)}
                          onChange={(e) => handleMultiCheck(field.key, opt, e.target.checked)}
                          sx={{ py: 0.25 }}
                        />
                      }
                      label={<Typography variant="caption">{opt}</Typography>}
                      sx={{ mr: 1.5 }}
                    />
                  ))}
                </FormGroup>
              </Grid>
            );
          }

          if (field.type === 'select') {
            return (
              <Grid size={{ xs: 12, sm: 6 }} key={field.key}>
                <TextField
                  select
                  label={field.label}
                  value={data[field.key] || ''}
                  onChange={(e) => handleChange(field.key, e.target.value)}
                  size="small"
                  fullWidth
                >
                  <MenuItem value="">
                    <em>—</em>
                  </MenuItem>
                  {field.options.map((opt) => (
                    <MenuItem key={opt} value={opt}>
                      {opt}
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>
            );
          }

          if (field.type === 'number') {
            return (
              <Grid size={{ xs: 12, sm: 6 }} key={field.key}>
                <TextField
                  label={field.label}
                  type="number"
                  value={data[field.key] || ''}
                  onChange={(e) => handleChange(field.key, e.target.value)}
                  size="small"
                  fullWidth
                  inputProps={{ min: 0, step: 0.5 }}
                  InputProps={
                    field.unit
                      ? {
                          endAdornment: (
                            <InputAdornment position="end">{field.unit}</InputAdornment>
                          ),
                        }
                      : undefined
                  }
                />
              </Grid>
            );
          }

          // text
          return (
            <Grid size={{ xs: 12, sm: 6 }} key={field.key}>
              <TextField
                label={field.label}
                value={data[field.key] || ''}
                onChange={(e) => handleChange(field.key, e.target.value)}
                size="small"
                fullWidth
                placeholder={field.placeholder}
              />
            </Grid>
          );
        })}
      </Grid>
    </Box>
  );
}

function StructuredDataDisplay({ structuredData, template }) {
  if (!structuredData || !template) return null;
  const parts = [];
  for (const field of template.fields) {
    const val = structuredData[field.key];
    if (!val || (Array.isArray(val) && val.length === 0)) continue;
    const display = Array.isArray(val) ? val.join(', ') : val;
    const unit = field.unit ? ` ${field.unit}` : '';
    parts.push({ label: field.label, value: `${display}${unit}` });
  }
  if (parts.length === 0) return null;

  return (
    <Box
      sx={{
        mt: 1,
        p: 1.5,
        borderRadius: 1.5,
        bgcolor: `${template.color}08`,
        border: `1px solid ${template.color}25`,
      }}
    >
      <Grid container spacing={0.5}>
        {parts.map(({ label, value }) => (
          <Grid size={{ xs: 12, sm: 6 }} key={label}>
            <Stack direction="row" spacing={0.5}>
              <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
                {label}:
              </Typography>
              <Typography variant="caption" fontWeight={600} sx={{ wordBreak: 'break-word' }}>
                {value}
              </Typography>
            </Stack>
          </Grid>
        ))}
      </Grid>
    </Box>
  );
}

function PatientNotes({ patientId, noteTrigger }) {
  const [notes, setNotes] = useState([]);
  const [procedures, setProcedures] = useState([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingNote, setEditingNote] = useState(null);
  const [deleteDialog, setDeleteDialog] = useState({ open: false, id: null });
  const [filter, setFilter] = useState('all');
  const [form, setForm] = useState(EMPTY_FORM);
  const [snackbar, setSnackbar] = useState({ open: false, message: '' });

  const loadNotes = useCallback(async () => {
    const data = await getPatientNotesAsync(patientId);
    setNotes(data);
  }, [patientId]);

  useEffect(() => {
    loadNotes();
  }, [loadNotes]);

  useEffect(() => {
    getProcedureTemplatesAsync().then(setProcedures);
  }, []);

  // Open dialog pre-filled with a procedure code when triggered from another tab
  useEffect(() => {
    if (!noteTrigger?.seq) return;
    setEditingNote(null);
    setForm({ ...EMPTY_FORM, procedure_code: noteTrigger.procedureCode || null });
    setDialogOpen(true);
  }, [noteTrigger?.seq]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectedProcedure = procedures.find((p) => p.code === form.procedure_code) || null;
  const activeTemplate = selectedProcedure
    ? getTemplateForCategory(selectedProcedure.category)
    : null;

  const handleOpenDialog = (note = null) => {
    if (note) {
      setEditingNote(note);
      let parsedData = {};
      if (note.structured_data) {
        try {
          parsedData = JSON.parse(note.structured_data);
        } catch {
          parsedData = {};
        }
      }
      setForm({
        note: note.note || '',
        note_type: note.note_type || 'general',
        procedure_code: note.procedure_code || null,
        structured_data: parsedData,
      });
    } else {
      setEditingNote(null);
      setForm(EMPTY_FORM);
    }
    setDialogOpen(true);
  };

  const handleProcedureChange = (proc) => {
    const hasTemplate = proc ? Boolean(getTemplateForCategory(proc.category)) : false;
    setForm((f) => ({
      ...f,
      procedure_code: proc ? proc.code : null,
      structured_data: {},
      // auto-switch to clinical when a templated procedure is selected
      note_type: hasTemplate ? 'clinical' : f.note_type,
    }));
  };

  const handleSave = async () => {
    if (isSaveDisabled()) return;

    const payload = {
      note: form.note,
      note_type: form.note_type,
      procedure_code: form.procedure_code || null,
      structured_data: Object.keys(form.structured_data).length > 0 ? form.structured_data : null,
    };

    if (editingNote) {
      updatePatientNote(editingNote.id, payload);
      setSnackbar({ open: true, message: 'Note updated successfully' });
    } else {
      await addPatientNote(patientId, payload);
      setSnackbar({ open: true, message: 'Note added successfully' });
    }

    setDialogOpen(false);
    loadNotes();
  };

  const handleDelete = async () => {
    if (deleteDialog.id) {
      await deletePatientNote(deleteDialog.id);
      loadNotes();
      setSnackbar({ open: true, message: 'Note deleted' });
    }
    setDeleteDialog({ open: false, id: null });
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    try {
      const date = parseISO(dateStr);
      return isValid(date) ? format(date, 'MMM d, yyyy h:mm a') : dateStr;
    } catch {
      return dateStr;
    }
  };

  const isSaveDisabled = () => {
    const hasNote = form.note.trim().length > 0;
    if (!activeTemplate) return !hasNote;
    const hasStructured = Object.values(form.structured_data).some((v) =>
      Array.isArray(v) ? v.length > 0 : Boolean(v)
    );
    return !hasNote && !hasStructured;
  };

  const filteredNotes = filter === 'all' ? notes : notes.filter((n) => n.note_type === filter);

  return (
    <Card sx={{ borderRadius: 3 }}>
      <CardContent sx={{ p: 0 }}>
        {/* Header */}
        <Box sx={{ p: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Box>
              <Typography variant="h6" fontWeight={700}>
                Patient Notes
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Clinical observations, reminders, and history
              </Typography>
            </Box>
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={() => handleOpenDialog()}
              size="small"
            >
              Add Note
            </Button>
          </Stack>
        </Box>

        {/* Filter Chips */}
        <Box sx={{ px: 2.5, py: 1.5, borderBottom: '1px solid', borderColor: 'divider' }}>
          <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
            <Chip
              label="All"
              size="small"
              onClick={() => setFilter('all')}
              sx={{
                fontWeight: 500,
                bgcolor: filter === 'all' ? '#4F46E5' : 'action.hover',
                color: filter === 'all' ? 'white' : 'text.primary',
                '&:hover': { bgcolor: filter === 'all' ? '#5a67d8' : 'divider' },
              }}
            />
            {noteTypes.map((type) => (
              <Chip
                key={type.value}
                label={type.label}
                size="small"
                onClick={() => setFilter(type.value)}
                sx={{
                  fontWeight: 500,
                  bgcolor: filter === type.value ? type.color : 'action.hover',
                  color: filter === type.value ? 'white' : 'text.primary',
                  '&:hover': { bgcolor: filter === type.value ? type.color : 'divider' },
                }}
              />
            ))}
          </Stack>
        </Box>

        {/* Notes List */}
        <Box sx={{ p: 2 }}>
          {filteredNotes.length === 0 ? (
            <EmptyState
              title="No notes yet"
              subtitle="Add notes to keep track of important patient information"
              actionLabel="Add First Note"
              onAction={() => handleOpenDialog()}
            />
          ) : (
            <Stack spacing={1.5}>
              <AnimatePresence>
                {filteredNotes.map((note, index) => {
                  const typeInfo = getNoteTypeInfo(note.note_type);
                  const Icon = typeInfo.icon;

                  let parsedStructured = null;
                  if (note.structured_data) {
                    try {
                      parsedStructured = JSON.parse(note.structured_data);
                    } catch {
                      parsedStructured = null;
                    }
                  }
                  const noteProcedure = procedures.find((p) => p.code === note.procedure_code);
                  const noteTemplate = noteProcedure
                    ? getTemplateForCategory(noteProcedure.category)
                    : null;

                  return (
                    <motion.div
                      key={note.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, x: -20 }}
                      transition={{ delay: index * 0.03 }}
                    >
                      <Paper
                        elevation={0}
                        sx={{
                          p: 2,
                          borderRadius: 2,
                          border: '1px solid',
                          borderColor: 'divider',
                          transition: 'all 0.2s',
                          '&:hover': {
                            borderColor: typeInfo.color,
                            boxShadow: `0 2px 8px ${typeInfo.color}20`,
                          },
                        }}
                      >
                        <Stack direction="row" spacing={2} alignItems="flex-start">
                          <Box
                            sx={{
                              width: 36,
                              height: 36,
                              borderRadius: 2,
                              bgcolor: `${typeInfo.color}15`,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            <Icon sx={{ fontSize: 18, color: typeInfo.color }} />
                          </Box>

                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Stack
                              direction="row"
                              justifyContent="space-between"
                              alignItems="center"
                              sx={{ mb: 0.5 }}
                            >
                              <Stack
                                direction="row"
                                spacing={1}
                                alignItems="center"
                                flexWrap="wrap"
                                useFlexGap
                              >
                                <Chip
                                  label={typeInfo.label}
                                  size="small"
                                  sx={{
                                    height: 20,
                                    fontSize: 10,
                                    fontWeight: 600,
                                    bgcolor: `${typeInfo.color}15`,
                                    color: typeInfo.color,
                                  }}
                                />
                                {noteProcedure && (
                                  <Chip
                                    label={noteProcedure.name}
                                    size="small"
                                    sx={{
                                      height: 20,
                                      fontSize: 10,
                                      fontWeight: 600,
                                      bgcolor: noteTemplate
                                        ? `${noteTemplate.color}15`
                                        : 'action.hover',
                                      color: noteTemplate ? noteTemplate.color : 'text.secondary',
                                      maxWidth: 200,
                                    }}
                                  />
                                )}
                                <Typography variant="caption" color="text.secondary">
                                  {formatDate(note.created_at)}
                                </Typography>
                              </Stack>

                              <Stack direction="row" spacing={0.5}>
                                <IconButton
                                  aria-label="Edit note"
                                  size="small"
                                  onClick={() => handleOpenDialog(note)}
                                  sx={{ opacity: 0.6, '&:hover': { opacity: 1 } }}
                                >
                                  <EditIcon fontSize="small" />
                                </IconButton>
                                <IconButton
                                  aria-label="Delete note"
                                  size="small"
                                  color="error"
                                  onClick={() => setDeleteDialog({ open: true, id: note.id })}
                                  sx={{ opacity: 0.6, '&:hover': { opacity: 1 } }}
                                >
                                  <DeleteIcon fontSize="small" />
                                </IconButton>
                              </Stack>
                            </Stack>

                            {parsedStructured && noteTemplate && (
                              <StructuredDataDisplay
                                structuredData={parsedStructured}
                                template={noteTemplate}
                              />
                            )}

                            {note.note && (
                              <Typography
                                variant="body2"
                                sx={{
                                  mt: parsedStructured && noteTemplate ? 1 : 0,
                                  whiteSpace: 'pre-wrap',
                                  lineHeight: 1.6,
                                }}
                              >
                                {note.note}
                              </Typography>
                            )}
                          </Box>
                        </Stack>
                      </Paper>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </Stack>
          )}
        </Box>
      </CardContent>

      {/* Add/Edit Dialog */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>{editingNote ? 'Edit Note' : 'Add Note'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                select
                label="Note Type"
                value={form.note_type}
                onChange={(e) => setForm({ ...form, note_type: e.target.value })}
                size="small"
                sx={{ minWidth: 160 }}
              >
                {noteTypes.map((type) => {
                  const Icon = type.icon;
                  return (
                    <MenuItem key={type.value} value={type.value}>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Icon sx={{ fontSize: 18, color: type.color }} />
                        <span>{type.label}</span>
                      </Stack>
                    </MenuItem>
                  );
                })}
              </TextField>

              <Autocomplete
                options={procedures}
                getOptionLabel={(opt) => `${opt.code} – ${opt.name}`}
                groupBy={(opt) => opt.category || 'Other'}
                value={selectedProcedure}
                onChange={(_, val) => handleProcedureChange(val)}
                size="small"
                sx={{ flex: 1 }}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label="Procedure (optional)"
                    placeholder="Search procedure..."
                  />
                )}
                isOptionEqualToValue={(opt, val) => opt.code === val.code}
              />
            </Stack>

            {activeTemplate && (
              <StructuredFields
                template={activeTemplate}
                data={form.structured_data}
                onChange={(data) => setForm((f) => ({ ...f, structured_data: data }))}
              />
            )}

            {activeTemplate && (
              <Divider>
                <Typography variant="caption" color="text.secondary">
                  Additional Notes
                </Typography>
              </Divider>
            )}

            <TextField
              label={activeTemplate ? 'Additional Notes (optional)' : 'Note'}
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              multiline
              rows={activeTemplate ? 2 : 4}
              fullWidth
              placeholder={
                activeTemplate ? 'Any additional observations...' : 'Enter your note here...'
              }
              autoFocus={!activeTemplate}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleSave} disabled={isSaveDisabled()}>
            {editingNote ? 'Save Changes' : 'Add Note'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={deleteDialog.open}
        onClose={() => setDeleteDialog({ open: false, id: null })}
        onConfirm={handleDelete}
        title="Delete Note"
        message="Are you sure you want to delete this note? This action cannot be undone."
        confirmText="Delete"
        variant="danger"
      />

      <Snackbar
        open={snackbar.open}
        autoHideDuration={3000}
        onClose={() => setSnackbar({ ...snackbar, open: false })}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          onClose={() => setSnackbar({ ...snackbar, open: false })}
          severity="success"
          variant="filled"
          sx={{ borderRadius: 2 }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Card>
  );
}

export default PatientNotes;
