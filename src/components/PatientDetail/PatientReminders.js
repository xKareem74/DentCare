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
  IconButton,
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
import { format, parseISO, isValid, isToday, addDays } from 'date-fns';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../../contexts/AuthContext';
import {
  getPatientRemindersAsync,
  addPatientReminder,
  updateReminderStatus,
  updateReminder,
  deleteReminder,
} from '../../services/database';
import ConfirmDialog from '../Common/ConfirmDialog';
import EmptyState from '../Common/EmptyState';
import DateField from '../Common/DateField';

const REMINDER_TYPES = [
  { value: 'call', label: 'Call Patient', icon: '📞', color: '#3b82f6' },
  { value: 'appointment', label: 'Schedule Appt.', icon: '📅', color: '#8b5cf6' },
  { value: 'checkup', label: 'Follow-Up Check', icon: '🔍', color: '#10b981' },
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
    return format(d, 'dd/MM/yyyy');
  } catch {
    return dateStr;
  }
};

const EMPTY_FORM = {
  type: 'call',
  title: '',
  due_date: localTodayStr(),
  due_time: '',
  priority: 'normal',
  notes: '',
};

export default function PatientReminders({ patientId, onCountChange }) {
  const { user } = useAuth();
  const [reminders, setReminders] = useState([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [statusFilter, setStatusFilter] = useState('pending');
  const [deleteDialog, setDeleteDialog] = useState({ open: false, id: null });
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

  const load = useCallback(async () => {
    const data = await getPatientRemindersAsync(patientId);
    setReminders(data || []);
    if (onCountChange) {
      onCountChange((data || []).filter((r) => r.status === 'pending').length);
    }
  }, [patientId, onCountChange]);

  useEffect(() => {
    load();
  }, [load]);

  const openAdd = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (r) => {
    setEditingId(r.id);
    setForm({
      type: r.type,
      title: r.title,
      due_date: r.due_date,
      due_time: r.due_time || '',
      priority: r.priority,
      notes: r.notes || '',
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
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
      // Awaited, or the reload below reads the database before the write lands.
      await updateReminder(editingId, payload);
      setSnackbar({ open: true, message: 'Reminder updated.', severity: 'success' });
    } else {
      await addPatientReminder(patientId, { ...payload, created_by: user?.id || null });
      setSnackbar({ open: true, message: 'Reminder added.', severity: 'success' });
    }
    setDialogOpen(false);
    load();
  };

  const handleStatus = async (id, status) => {
    await updateReminderStatus(id, status);
    load();
    setSnackbar({
      open: true,
      message: status === 'completed' ? 'Marked as done.' : 'Reminder dismissed.',
      severity: status === 'completed' ? 'success' : 'info',
    });
  };

  const handleDelete = () => {
    if (deleteDialog.id) {
      deleteReminder(deleteDialog.id);
      load();
      setSnackbar({ open: true, message: 'Reminder deleted.', severity: 'info' });
    }
    setDeleteDialog({ open: false, id: null });
  };

  const setQuickDate = (daysFromNow) => {
    const d = addDays(new Date(), daysFromNow);
    setForm((f) => ({ ...f, due_date: format(d, 'yyyy-MM-dd') }));
  };

  const filtered = reminders.filter((r) =>
    statusFilter === 'all' ? true : r.status === statusFilter
  );

  const pendingCount = reminders.filter((r) => r.status === 'pending').length;
  const overdueCount = reminders.filter((r) => {
    if (r.status !== 'pending') return false;
    return r.due_date < localTodayStr();
  }).length;

  const getDueBadge = (r) => {
    if (r.status !== 'pending') return null;
    const today = localTodayStr();
    if (r.due_date < today) return { label: 'Overdue', color: '#ef4444', bg: '#fef2f2' };
    if (r.due_date === today) return { label: 'Today', color: '#f59e0b', bg: '#fffbeb' };
    return null;
  };

  return (
    <>
      <Card sx={{ borderRadius: 3 }}>
        <CardContent sx={{ p: 0 }}>
          {/* Header */}
          <Box sx={{ p: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Box>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Typography variant="h6" fontWeight={700}>
                    Reminders & Tasks
                  </Typography>
                  {overdueCount > 0 && (
                    <Chip
                      label={`${overdueCount} overdue`}
                      size="small"
                      sx={{
                        height: 20,
                        fontSize: 10,
                        fontWeight: 700,
                        bgcolor: 'error.soft',
                        color: 'error.main',
                      }}
                    />
                  )}
                  {pendingCount > 0 && overdueCount === 0 && (
                    <Chip
                      label={`${pendingCount} pending`}
                      size="small"
                      sx={{
                        height: 20,
                        fontSize: 10,
                        fontWeight: 700,
                        bgcolor: 'info.soft',
                        color: 'info.main',
                      }}
                    />
                  )}
                </Stack>
                <Typography variant="body2" color="text.secondary">
                  Follow-up tasks and reminders for this patient
                </Typography>
              </Box>
              <Button variant="contained" startIcon={<AddIcon />} onClick={openAdd} size="small">
                Add Reminder
              </Button>
            </Stack>
          </Box>

          {/* Filter */}
          <Box sx={{ px: 2.5, pt: 2 }}>
            <ToggleButtonGroup
              value={statusFilter}
              exclusive
              onChange={(_, v) => {
                if (v) setStatusFilter(v);
              }}
              size="small"
            >
              <ToggleButton value="pending" sx={{ fontWeight: 600, textTransform: 'none', px: 2 }}>
                Pending {pendingCount > 0 && `(${pendingCount})`}
              </ToggleButton>
              <ToggleButton
                value="completed"
                sx={{ fontWeight: 600, textTransform: 'none', px: 2 }}
              >
                Completed
              </ToggleButton>
              <ToggleButton
                value="dismissed"
                sx={{ fontWeight: 600, textTransform: 'none', px: 2 }}
              >
                Dismissed
              </ToggleButton>
              <ToggleButton value="all" sx={{ fontWeight: 600, textTransform: 'none', px: 2 }}>
                All
              </ToggleButton>
            </ToggleButtonGroup>
          </Box>

          {/* List */}
          <Box sx={{ p: 2 }}>
            {filtered.length === 0 ? (
              <EmptyState
                title={statusFilter === 'pending' ? 'No pending reminders' : 'Nothing here yet'}
                subtitle={
                  statusFilter === 'pending' ? 'Add a reminder to follow up with this patient' : ''
                }
                actionLabel={statusFilter === 'pending' ? 'Add Reminder' : undefined}
                onAction={statusFilter === 'pending' ? openAdd : undefined}
              />
            ) : (
              <Stack spacing={1.5}>
                <AnimatePresence>
                  {filtered.map((r, idx) => {
                    const tc = typeConfig(r.type);
                    const pc = PRIORITY_CONFIG[r.priority] || PRIORITY_CONFIG.normal;
                    const dueBadge = getDueBadge(r);
                    const isDone = r.status !== 'pending';
                    return (
                      <motion.div
                        key={r.id}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, x: -16 }}
                        transition={{ delay: idx * 0.03 }}
                      >
                        <Paper
                          elevation={0}
                          sx={{
                            p: 2,
                            borderRadius: 2,
                            border: `1px solid ${dueBadge?.color ? `${dueBadge.color}30` : 'divider'}`,
                            bgcolor: dueBadge ? dueBadge.bg : 'white',
                            opacity: isDone ? 0.65 : 1,
                            transition: 'all 0.2s',
                            '&:hover': {
                              borderColor: tc.color,
                              boxShadow: `0 2px 8px ${tc.color}20`,
                            },
                          }}
                        >
                          <Stack direction="row" spacing={1.5} alignItems="flex-start">
                            {/* Type icon */}
                            <Box
                              sx={{
                                width: 36,
                                height: 36,
                                borderRadius: 2,
                                flexShrink: 0,
                                bgcolor: `${tc.color}15`,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: 18,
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
                                <Box sx={{ flex: 1 }}>
                                  <Typography
                                    variant="body2"
                                    fontWeight={700}
                                    sx={{
                                      textDecoration: isDone ? 'line-through' : 'none',
                                      color: isDone ? 'text.secondary' : 'inherit',
                                    }}
                                  >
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
                                    {r.status === 'completed' && (
                                      <Chip
                                        label="Done"
                                        size="small"
                                        sx={{
                                          height: 18,
                                          fontSize: 10,
                                          bgcolor: 'success.soft',
                                          color: 'success.dark',
                                          fontWeight: 700,
                                        }}
                                      />
                                    )}
                                    {r.status === 'dismissed' && (
                                      <Chip
                                        label="Dismissed"
                                        size="small"
                                        sx={{
                                          height: 18,
                                          fontSize: 10,
                                          bgcolor: 'background.default',
                                          color: 'text.disabled',
                                          fontWeight: 600,
                                        }}
                                      />
                                    )}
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

                                {/* Actions */}
                                <Stack direction="row" spacing={0.25} sx={{ flexShrink: 0, ml: 1 }}>
                                  {r.status === 'pending' && (
                                    <>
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
                                    </>
                                  )}
                                  {r.status !== 'pending' && (
                                    <Tooltip title="Re-open">
                                      <IconButton
                                        size="small"
                                        onClick={() => handleStatus(r.id, 'pending')}
                                        sx={{
                                          opacity: 0.5,
                                          '&:hover': { opacity: 1, color: 'info.main' },
                                        }}
                                      >
                                        <AccessTimeIcon fontSize="small" />
                                      </IconButton>
                                    </Tooltip>
                                  )}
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
        </CardContent>
      </Card>

      {/* Add / Edit Dialog */}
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
            {/* Type picker */}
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
                      <Typography fontSize={16}>{t.icon}</Typography>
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
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              fullWidth
              size="small"
              placeholder="e.g. Call to check post-extraction healing"
              required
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
                <DateField
                  label="Date"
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
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              fullWidth
              size="small"
              multiline
              rows={2}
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
            disabled={!form.title.trim() || !form.due_date}
            sx={{ textTransform: 'none', fontWeight: 700 }}
          >
            {editingId ? 'Save Changes' : 'Add Reminder'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Delete confirm */}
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
    </>
  );
}
