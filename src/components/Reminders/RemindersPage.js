import React, { useState, useEffect, useCallback } from 'react';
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
  Grid,
  IconButton,
  MenuItem,
  Paper,
  Snackbar,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import DoDisturbIcon from '@mui/icons-material/DoDisturb';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import CloseIcon from '@mui/icons-material/Close';
import PersonIcon from '@mui/icons-material/Person';
import FilterListIcon from '@mui/icons-material/FilterList';
import { format, parseISO, isValid, isToday, addDays } from 'date-fns';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { gradients } from '../../theme';
import {
  getAllPendingRemindersAsync,
  getPatientsDueForRecallAsync,
  createRecallRemindersAsync,
  addPatientReminder,
  updateReminderStatus,
  updateReminder,
  deleteReminder,
  getPatientsAsync,
} from '../../services/database';
import ConfirmDialog from '../Common/ConfirmDialog';
import EmptyState from '../Common/EmptyState';

const REMINDER_TYPES = [
  { value: 'call', label: 'Call Patient', icon: '📞', color: '#3b82f6' },
  { value: 'appointment', label: 'Schedule Appt.', icon: '📅', color: '#8b5cf6' },
  { value: 'checkup', label: 'Follow-Up Check', icon: '🔍', color: '#10b981' },
  { value: 'recall', label: 'Recall / Check-up', icon: '🔁', color: '#0ea5e9' },
  { value: 'xray', label: 'Request X-Ray', icon: '🩻', color: '#f59e0b' },
  { value: 'prescription', label: 'Check Prescription', icon: '💊', color: '#ec4899' },
  { value: 'other', label: 'Other', icon: '📋', color: 'text.secondary' },
];

const PRIORITY_CONFIG = {
  low: { label: 'Low', color: 'text.disabled', bg: 'action.hover' },
  normal: { label: 'Normal', color: '#3b82f6', bg: '#eff6ff' },
  high: { label: 'High', color: '#ef4444', bg: '#fef2f2' },
};

const typeConfig = (type) => REMINDER_TYPES.find((t) => t.value === type) || REMINDER_TYPES[5];

const localTodayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const quickDateLabel = (dateStr) => {
  if (!dateStr) return '';
  try {
    const d = parseISO(dateStr);
    if (!isValid(d)) return dateStr;
    if (isToday(d)) return 'Today';
    const tomorrow = addDays(new Date(), 1);
    if (format(d, 'yyyy-MM-dd') === format(tomorrow, 'yyyy-MM-dd')) return 'Tomorrow';
    return format(d, 'MMM d, yyyy');
  } catch {
    return dateStr;
  }
};

const EMPTY_FORM = {
  patient_id: '',
  type: 'call',
  title: '',
  due_date: localTodayStr(),
  due_time: '',
  priority: 'normal',
  notes: '',
};

export default function RemindersPage() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [reminders, setReminders] = useState([]);
  const [patients, setPatients] = useState([]);
  const [statusFilter, setStatusFilter] = useState('pending');
  const [typeFilter, setTypeFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [deleteDialog, setDeleteDialog] = useState({ open: false, id: null });
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const [showFilters, setShowFilters] = useState(false);
  const [recallDue, setRecallDue] = useState([]);
  const [creatingRecalls, setCreatingRecalls] = useState(false);

  const today = localTodayStr();

  const loadReminders = useCallback(async () => {
    if (statusFilter === 'pending') {
      const data = await getAllPendingRemindersAsync();
      setReminders(data || []);
    } else {
      // Load ALL and filter client-side for non-pending states
      const all = await getAllPendingRemindersAsync();
      // For completed/dismissed we need all — use a fallback that loads from memoryStore
      setReminders(all || []);
    }
  }, [statusFilter]);

  const loadRecalls = useCallback(async () => {
    setRecallDue((await getPatientsDueForRecallAsync()) || []);
  }, []);

  useEffect(() => {
    loadReminders();
    loadRecalls();
    getPatientsAsync().then(setPatients);
  }, [loadReminders, loadRecalls]);

  // Turn the due list into reminders. Idempotent on the database side, so
  // pressing it twice is harmless.
  const handleCreateRecalls = async () => {
    setCreatingRecalls(true);
    try {
      const result = await createRecallRemindersAsync();
      await Promise.all([loadReminders(), loadRecalls()]);
      setSnackbar({
        open: true,
        severity: 'success',
        message:
          result.created > 0
            ? `${result.created} recall reminder${result.created === 1 ? '' : 's'} created` +
              (result.skipped > 0 ? ` (${result.skipped} already had one)` : '')
            : 'Everyone due already has a recall reminder',
      });
    } catch {
      setSnackbar({ open: true, severity: 'error', message: 'Could not create recall reminders' });
    } finally {
      setCreatingRecalls(false);
    }
  };

  const openAdd = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (r) => {
    setEditingId(r.id);
    setForm({
      patient_id: r.patient_id,
      type: r.type,
      title: r.title,
      due_date: r.due_date,
      due_time: r.due_time || '',
      priority: r.priority,
      notes: r.notes || '',
    });
    setDialogOpen(true);
  };

  const handleSave = () => {
    if (!form.title.trim() || !form.due_date) return;
    const payload = {
      type: form.type,
      title: form.title.trim(),
      due_date: form.due_date,
      due_time: form.due_time || null,
      priority: form.priority,
      notes: form.notes.trim() || null,
    };
    if (editingId) {
      updateReminder(editingId, payload);
      setSnackbar({ open: true, message: 'Reminder updated.', severity: 'success' });
    } else {
      if (!form.patient_id) return;
      addPatientReminder(form.patient_id, { ...payload, created_by: user?.id || null });
      setSnackbar({ open: true, message: 'Reminder added.', severity: 'success' });
    }
    setDialogOpen(false);
    loadReminders();
  };

  const handleStatus = (id, status) => {
    updateReminderStatus(id, status);
    setReminders((prev) => prev.filter((r) => r.id !== id));
    setSnackbar({
      open: true,
      message: status === 'completed' ? 'Marked as done.' : 'Reminder dismissed.',
      severity: status === 'completed' ? 'success' : 'info',
    });
  };

  const handleDelete = () => {
    if (deleteDialog.id) {
      deleteReminder(deleteDialog.id);
      setReminders((prev) => prev.filter((r) => r.id !== deleteDialog.id));
      setSnackbar({ open: true, message: 'Reminder deleted.', severity: 'info' });
    }
    setDeleteDialog({ open: false, id: null });
  };

  const setQuickDate = (daysFromNow) => {
    setForm((f) => ({ ...f, due_date: format(addDays(new Date(), daysFromNow), 'yyyy-MM-dd') }));
  };

  const filtered = reminders.filter((r) => {
    if (typeFilter !== 'all' && r.type !== typeFilter) return false;
    if (priorityFilter !== 'all' && r.priority !== priorityFilter) return false;
    return true;
  });

  const overdueCount = reminders.filter((r) => r.due_date < today).length;
  const todayCount = reminders.filter((r) => r.due_date === today).length;

  const getDueBadge = (r) => {
    if (r.due_date < today) return { label: 'Overdue', color: '#ef4444', bg: '#fef2f2' };
    if (r.due_date === today) return { label: 'Today', color: '#f59e0b', bg: '#fffbeb' };
    return null;
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
    >
      <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1100, mx: 'auto' }}>
        {/* Page header */}
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="flex-start"
          sx={{ mb: 3 }}
        >
          <Box>
            <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 0.5 }}>
              <Box
                sx={{
                  width: 40,
                  height: 40,
                  borderRadius: 2,
                  background: gradients.primary,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Typography fontSize={20}>🔔</Typography>
              </Box>
              <Box>
                <Typography variant="h5" fontWeight={800}>
                  Reminders & Tasks
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  All pending follow-up tasks across patients
                </Typography>
              </Box>
            </Stack>
          </Box>
          <Stack direction="row" spacing={1}>
            <Button
              variant="outlined"
              size="small"
              startIcon={<FilterListIcon />}
              onClick={() => setShowFilters((f) => !f)}
              sx={{ textTransform: 'none', borderRadius: 2 }}
            >
              Filters
            </Button>
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={openAdd}
              sx={{ textTransform: 'none', borderRadius: 2 }}
            >
              Add Reminder
            </Button>
          </Stack>
        </Stack>

        {/* Recall: patients whose check-up is due and who have nothing booked */}
        {recallDue.length > 0 && (
          <Alert
            severity="info"
            variant="outlined"
            sx={{ borderRadius: 2, mb: 2, alignItems: 'center' }}
            action={
              <Button
                size="small"
                variant="contained"
                disabled={creatingRecalls}
                onClick={handleCreateRecalls}
                sx={{ textTransform: 'none', borderRadius: 2, whiteSpace: 'nowrap' }}
              >
                Create reminders
              </Button>
            }
          >
            <Typography variant="body2" sx={{ fontWeight: 700 }}>
              {recallDue.length} patient{recallDue.length === 1 ? ' is' : 's are'} due for a
              check-up
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Last seen long enough ago to be due, with nothing booked since.{' '}
              {recallDue
                .slice(0, 3)
                .map((p) => `${p.first_name} ${p.last_name}`)
                .join(', ')}
              {recallDue.length > 3 ? ` and ${recallDue.length - 3} more` : ''}.
            </Typography>
          </Alert>
        )}

        {/* Summary chips */}
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
          {overdueCount > 0 && (
            <Chip
              icon={<AccessTimeIcon sx={{ fontSize: 14 }} />}
              label={`${overdueCount} overdue`}
              size="small"
              sx={{ bgcolor: 'error.soft', color: 'error.main', fontWeight: 700, fontSize: 12 }}
            />
          )}
          {todayCount > 0 && (
            <Chip
              label={`${todayCount} due today`}
              size="small"
              sx={{ bgcolor: 'warning.soft', color: 'warning.dark', fontWeight: 700, fontSize: 12 }}
            />
          )}
          {reminders.length > 0 && (
            <Chip
              label={`${reminders.length} total pending`}
              size="small"
              sx={{ bgcolor: 'info.soft', color: 'info.main', fontWeight: 600, fontSize: 12 }}
            />
          )}
        </Stack>

        {/* Filters panel */}
        {showFilters && (
          <Paper
            elevation={0}
            sx={{
              p: 2,
              mb: 2,
              borderRadius: 2,
              border: '1px solid',
              borderColor: 'divider',
              bgcolor: 'background.default',
            }}
          >
            <Grid container spacing={2} alignItems="center">
              <Grid item xs={12} sm={4}>
                <Typography
                  variant="caption"
                  fontWeight={700}
                  color="text.secondary"
                  sx={{ display: 'block', mb: 0.5 }}
                >
                  TYPE
                </Typography>
                <TextField
                  select
                  size="small"
                  fullWidth
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                >
                  <MenuItem value="all">All Types</MenuItem>
                  {REMINDER_TYPES.map((t) => (
                    <MenuItem key={t.value} value={t.value}>
                      {t.icon} {t.label}
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>
              <Grid item xs={12} sm={4}>
                <Typography
                  variant="caption"
                  fontWeight={700}
                  color="text.secondary"
                  sx={{ display: 'block', mb: 0.5 }}
                >
                  PRIORITY
                </Typography>
                <TextField
                  select
                  size="small"
                  fullWidth
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value)}
                >
                  <MenuItem value="all">All Priorities</MenuItem>
                  {Object.entries(PRIORITY_CONFIG).map(([k, cfg]) => (
                    <MenuItem key={k} value={k}>
                      {cfg.label}
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>
              <Grid item xs={12} sm={4}>
                <Typography
                  variant="caption"
                  fontWeight={700}
                  color="text.secondary"
                  sx={{ display: 'block', mb: 0.5 }}
                >
                  STATUS
                </Typography>
                <ToggleButtonGroup
                  value={statusFilter}
                  exclusive
                  size="small"
                  fullWidth
                  onChange={(_, v) => {
                    if (v) setStatusFilter(v);
                  }}
                >
                  <ToggleButton value="pending" sx={{ textTransform: 'none', fontWeight: 600 }}>
                    Pending
                  </ToggleButton>
                  <ToggleButton value="all" sx={{ textTransform: 'none', fontWeight: 600 }}>
                    All
                  </ToggleButton>
                </ToggleButtonGroup>
              </Grid>
            </Grid>
          </Paper>
        )}

        {/* Reminders list */}
        {filtered.length === 0 ? (
          <Card sx={{ borderRadius: 3 }}>
            <CardContent>
              <EmptyState
                title="No reminders found"
                subtitle="Add a reminder to follow up with a patient"
                actionLabel="Add Reminder"
                onAction={openAdd}
              />
            </CardContent>
          </Card>
        ) : (
          <Stack spacing={1.5}>
            <AnimatePresence>
              {filtered.map((r, idx) => {
                const tc = typeConfig(r.type);
                const pc = PRIORITY_CONFIG[r.priority] || PRIORITY_CONFIG.normal;
                const dueBadge = getDueBadge(r);
                return (
                  <motion.div
                    key={r.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, x: -16 }}
                    transition={{ delay: idx * 0.02 }}
                  >
                    <Paper
                      elevation={0}
                      sx={{
                        p: 2,
                        borderRadius: 2,
                        border: `1px solid ${dueBadge?.color ? `${dueBadge.color}30` : 'divider'}`,
                        bgcolor: dueBadge ? `${dueBadge.bg}` : 'white',
                        transition: 'all 0.15s',
                        '&:hover': { borderColor: tc.color, boxShadow: `0 2px 8px ${tc.color}20` },
                      }}
                    >
                      <Stack direction="row" spacing={2} alignItems="flex-start">
                        <Box
                          sx={{
                            width: 38,
                            height: 38,
                            borderRadius: 2,
                            flexShrink: 0,
                            bgcolor: `${tc.color}15`,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 19,
                          }}
                        >
                          {tc.icon}
                        </Box>
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Stack
                            direction="row"
                            justifyContent="space-between"
                            alignItems="flex-start"
                          >
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                              <Typography variant="body2" fontWeight={700} noWrap>
                                {r.title}
                              </Typography>
                              <Stack
                                direction="row"
                                spacing={0.75}
                                alignItems="center"
                                flexWrap="wrap"
                                useFlexGap
                                sx={{ mt: 0.5 }}
                              >
                                <Chip
                                  label={tc.label}
                                  size="small"
                                  sx={{
                                    height: 18,
                                    fontSize: 10,
                                    bgcolor: `${tc.color}15`,
                                    color: tc.color,
                                    fontWeight: 600,
                                  }}
                                />
                                <Chip
                                  label={pc.label}
                                  size="small"
                                  sx={{
                                    height: 18,
                                    fontSize: 10,
                                    bgcolor: pc.bg,
                                    color: pc.color,
                                    fontWeight: 600,
                                  }}
                                />
                                <Stack direction="row" spacing={0.5} alignItems="center">
                                  <AccessTimeIcon
                                    sx={{
                                      fontSize: 11,
                                      color: dueBadge?.color || 'text.secondary',
                                    }}
                                  />
                                  <Typography
                                    variant="caption"
                                    sx={{
                                      color: dueBadge?.color || 'text.secondary',
                                      fontWeight: dueBadge ? 700 : 400,
                                    }}
                                  >
                                    {quickDateLabel(r.due_date)}
                                    {r.due_time ? ` at ${r.due_time}` : ''}
                                  </Typography>
                                </Stack>
                                {dueBadge && (
                                  <Chip
                                    label={dueBadge.label}
                                    size="small"
                                    sx={{
                                      height: 18,
                                      fontSize: 10,
                                      fontWeight: 700,
                                      bgcolor: dueBadge.bg,
                                      color: dueBadge.color,
                                    }}
                                  />
                                )}
                              </Stack>
                              {/* Patient name */}
                              <Stack
                                direction="row"
                                spacing={0.5}
                                alignItems="center"
                                sx={{ mt: 0.75 }}
                              >
                                <PersonIcon sx={{ fontSize: 12, color: 'text.secondary' }} />
                                <Typography
                                  variant="caption"
                                  color="primary"
                                  fontWeight={600}
                                  sx={{
                                    cursor: 'pointer',
                                    '&:hover': { textDecoration: 'underline' },
                                  }}
                                  onClick={() =>
                                    navigate(`/patients/${r.patient_id}?tab=reminders`)
                                  }
                                >
                                  {r.first_name} {r.last_name}
                                  {r.patient_code ? ` · ${r.patient_code}` : ''}
                                </Typography>
                              </Stack>
                              {r.notes && (
                                <Typography
                                  variant="caption"
                                  color="text.secondary"
                                  sx={{ display: 'block', mt: 0.5, fontStyle: 'italic' }}
                                >
                                  {r.notes}
                                </Typography>
                              )}
                            </Box>
                            <Stack direction="row" spacing={0.25} sx={{ flexShrink: 0, ml: 1 }}>
                              <Tooltip title="Mark as done">
                                <IconButton
                                  size="small"
                                  onClick={() => handleStatus(r.id, 'completed')}
                                  sx={{
                                    color: 'success.dark',
                                    '&:hover': { bgcolor: 'success.soft' },
                                  }}
                                >
                                  <CheckCircleIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title="Dismiss">
                                <IconButton
                                  size="small"
                                  onClick={() => handleStatus(r.id, 'dismissed')}
                                  sx={{ opacity: 0.5, '&:hover': { opacity: 1 } }}
                                >
                                  <DoDisturbIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title="Edit">
                                <IconButton
                                  size="small"
                                  onClick={() => openEdit(r)}
                                  sx={{ opacity: 0.5, '&:hover': { opacity: 1 } }}
                                >
                                  <EditIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title="Delete">
                                <IconButton
                                  size="small"
                                  color="error"
                                  onClick={() => setDeleteDialog({ open: true, id: r.id })}
                                  sx={{ opacity: 0.5, '&:hover': { opacity: 1 } }}
                                >
                                  <DeleteIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                            </Stack>
                          </Stack>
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

      {/* Add/Edit Dialog */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ pb: 1 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="h6" fontWeight={700}>
              {editingId ? 'Edit Reminder' : 'Add Reminder'}
            </Typography>
            <IconButton size="small" onClick={() => setDialogOpen(false)}>
              <CloseIcon />
            </IconButton>
          </Stack>
        </DialogTitle>
        <DialogContent dividers sx={{ pt: 2 }}>
          <Stack spacing={2.5}>
            {/* Patient picker — only when adding new */}
            {!editingId && (
              <TextField
                select
                label="Patient"
                size="small"
                fullWidth
                value={form.patient_id}
                onChange={(e) => setForm((f) => ({ ...f, patient_id: e.target.value }))}
                required
              >
                {patients.map((p) => (
                  <MenuItem key={p.id} value={p.id}>
                    {p.first_name} {p.last_name}
                    {p.patient_code ? ` (${p.patient_code})` : ''}
                  </MenuItem>
                ))}
              </TextField>
            )}

            {/* Type */}
            <Box>
              <Typography
                variant="caption"
                fontWeight={700}
                color="text.secondary"
                sx={{ textTransform: 'uppercase', letterSpacing: 0.5, mb: 1, display: 'block' }}
              >
                Reminder Type
              </Typography>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                {REMINDER_TYPES.map((t) => (
                  <Paper
                    key={t.value}
                    onClick={() =>
                      setForm((f) => ({ ...f, type: t.value, title: f.title || t.label }))
                    }
                    elevation={0}
                    sx={{
                      px: 1.5,
                      py: 1,
                      borderRadius: 2,
                      cursor: 'pointer',
                      border: `2px solid ${form.type === t.value ? t.color : 'divider'}`,
                      bgcolor: form.type === t.value ? `${t.color}10` : 'white',
                      transition: 'all 0.12s',
                      '&:hover': { borderColor: t.color },
                    }}
                  >
                    <Stack direction="row" spacing={0.75} alignItems="center">
                      <Typography fontSize={15}>{t.icon}</Typography>
                      <Typography
                        variant="caption"
                        fontWeight={700}
                        sx={{ color: form.type === t.value ? t.color : 'text.primary' }}
                      >
                        {t.label}
                      </Typography>
                    </Stack>
                  </Paper>
                ))}
              </Stack>
            </Box>

            {/* Title */}
            <TextField
              label="Title / Task Description"
              size="small"
              fullWidth
              required
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="e.g. Call to check post-extraction healing"
            />

            {/* Due date */}
            <Box>
              <Typography
                variant="caption"
                fontWeight={700}
                color="text.secondary"
                sx={{ textTransform: 'uppercase', letterSpacing: 0.5, mb: 1, display: 'block' }}
              >
                Due Date
              </Typography>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 1.5 }}>
                {[
                  { label: 'Today', days: 0 },
                  { label: 'Tomorrow', days: 1 },
                  { label: '+3 days', days: 3 },
                  { label: '+1 week', days: 7 },
                  { label: '+2 weeks', days: 14 },
                ].map((q) => {
                  const dateStr = format(addDays(new Date(), q.days), 'yyyy-MM-dd');
                  const active = form.due_date === dateStr;
                  return (
                    <Chip
                      key={q.label}
                      label={q.label}
                      size="small"
                      onClick={() => setQuickDate(q.days)}
                      sx={{
                        cursor: 'pointer',
                        fontWeight: 600,
                        fontSize: 11,
                        bgcolor: active ? '#6366f1' : 'action.hover',
                        color: active ? 'white' : 'text.primary',
                        '&:hover': { bgcolor: active ? '#4f46e5' : 'divider' },
                      }}
                    />
                  );
                })}
              </Stack>
              <Stack direction="row" spacing={1.5}>
                <TextField
                  label="Date"
                  type="date"
                  size="small"
                  value={form.due_date}
                  onChange={(e) => setForm((f) => ({ ...f, due_date: e.target.value }))}
                  InputLabelProps={{ shrink: true }}
                  sx={{ flex: 1 }}
                />
                <TextField
                  label="Time (optional)"
                  type="time"
                  size="small"
                  value={form.due_time}
                  onChange={(e) => setForm((f) => ({ ...f, due_time: e.target.value }))}
                  InputLabelProps={{ shrink: true }}
                  sx={{ flex: 1 }}
                />
              </Stack>
            </Box>

            {/* Priority */}
            <Box>
              <Typography
                variant="caption"
                fontWeight={700}
                color="text.secondary"
                sx={{ textTransform: 'uppercase', letterSpacing: 0.5, mb: 1, display: 'block' }}
              >
                Priority
              </Typography>
              <ToggleButtonGroup
                value={form.priority}
                exclusive
                size="small"
                onChange={(_, v) => {
                  if (v) setForm((f) => ({ ...f, priority: v }));
                }}
              >
                {Object.entries(PRIORITY_CONFIG).map(([k, cfg]) => (
                  <ToggleButton
                    key={k}
                    value={k}
                    sx={{ px: 2.5, fontWeight: 600, textTransform: 'none' }}
                  >
                    {cfg.label}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
            </Box>

            {/* Notes */}
            <TextField
              label="Notes (optional)"
              size="small"
              fullWidth
              multiline
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="Any additional details..."
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setDialogOpen(false)} sx={{ textTransform: 'none' }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleSave}
            disabled={!form.title.trim() || !form.due_date || (!editingId && !form.patient_id)}
            sx={{ textTransform: 'none', fontWeight: 700 }}
          >
            {editingId ? 'Save Changes' : 'Add Reminder'}
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={deleteDialog.open}
        onClose={() => setDeleteDialog({ open: false, id: null })}
        onConfirm={handleDelete}
        title="Delete Reminder"
        message="Permanently delete this reminder?"
        confirmText="Delete"
        variant="danger"
      />

      <Snackbar
        open={snackbar.open}
        autoHideDuration={3000}
        onClose={() => setSnackbar((s) => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          severity={snackbar.severity}
          variant="filled"
          sx={{ borderRadius: 2 }}
          onClose={() => setSnackbar((s) => ({ ...s, open: false }))}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </motion.div>
  );
}
