import React, { useState, useEffect, useCallback } from 'react';
import { currencySymbol, formatCurrency } from '../../utils/currency';
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  FormHelperText,
  Grid,
  IconButton,
  InputAdornment,
  InputLabel,
  MenuItem,
  Select,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { format, parseISO, addMonths, addWeeks, isValid } from 'date-fns';
import PaymentIcon from '@mui/icons-material/Payment';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ScheduleIcon from '@mui/icons-material/Schedule';
import DeleteIcon from '@mui/icons-material/Delete';
import { colors, gradients } from '../../theme';
import { payInstallmentAsync, unpayInstallmentAsync } from '../../services/database';
import DateField from '../Common/DateField';
import { useAuth } from '../../contexts/AuthContext';

// Check for IPC availability
const hasIPC = typeof window !== 'undefined' && window.electronAPI?.database;

const frequencyOptions = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'biweekly', label: 'Bi-weekly' },
  { value: 'monthly', label: 'Monthly' },
];

// Calculate installment due dates
function calculateInstallmentDates(startDate, installments, frequency) {
  const dates = [];
  let currentDate = new Date(startDate);

  for (let i = 0; i < installments; i++) {
    dates.push(format(currentDate, 'yyyy-MM-dd'));

    switch (frequency) {
      case 'weekly':
        currentDate = addWeeks(currentDate, 1);
        break;
      case 'biweekly':
        currentDate = addWeeks(currentDate, 2);
        break;
      case 'monthly':
      default:
        currentDate = addMonths(currentDate, 1);
        break;
    }
  }

  return dates;
}

function PaymentPlanEditor({
  open,
  onClose,
  patientId,
  billingItem = null,
  existingPlan = null,
  onSaved,
}) {
  const isEditing = !!existingPlan;

  const [formData, setFormData] = useState({
    total_amount: '',
    installments: 3,
    frequency: 'monthly',
    start_date: format(new Date(), 'yyyy-MM-dd'),
    notes: '',
  });

  // A plan has to pay something off. Without a charge behind it, ticking an
  // instalment records no money and the patient's balance never moves — which
  // is exactly how every plan created before this behaved.
  const [openCharges, setOpenCharges] = useState([]);
  const [chargeId, setChargeId] = useState('');

  const [installmentAmount, setInstallmentAmount] = useState(0);
  const [installmentDates, setInstallmentDates] = useState([]);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !hasIPC || !patientId) return;
    let cancelled = false;
    (async () => {
      try {
        const rows = await window.electronAPI.database.getBillingItems(patientId);
        if (cancelled) return;
        const unsettled = (rows || []).filter((r) => r.status !== 'paid');
        setOpenCharges(unsettled);
        // Pre-select when the plan was opened from a specific charge, or when
        // there is only one it could possibly mean.
        const preset = billingItem?.id || existingPlan?.billing_id;
        if (preset) setChargeId(String(preset));
        else if (!existingPlan && unsettled.length === 1) setChargeId(String(unsettled[0].id));
      } catch (error) {
        console.error('Failed to load charges for payment plan:', error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, patientId, billingItem?.id, existingPlan]);

  // Picking a charge sets the plan's total to what is still owed on it.
  useEffect(() => {
    if (isEditing || !chargeId) return;
    const charge = openCharges.find((c) => String(c.id) === String(chargeId));
    if (!charge) return;
    const owed = (charge.amount || 0) - (charge.discount || 0) - (charge.paid_amount || 0);
    setFormData((prev) => ({ ...prev, total_amount: Math.max(0, owed).toFixed(2) }));
  }, [chargeId, openCharges, isEditing]);

  // Initialize form data
  useEffect(() => {
    if (existingPlan) {
      setFormData({
        total_amount: existingPlan.total_amount?.toString() || '',
        installments: existingPlan.installments || 3,
        frequency: existingPlan.frequency || 'monthly',
        start_date: existingPlan.start_date || format(new Date(), 'yyyy-MM-dd'),
        notes: existingPlan.notes || '',
      });
    } else if (billingItem) {
      const balance = (billingItem.amount || 0) - (billingItem.paid_amount || 0);
      setFormData({
        total_amount: balance.toString(),
        installments: 3,
        frequency: 'monthly',
        start_date: format(new Date(), 'yyyy-MM-dd'),
        notes: '',
      });
    } else {
      setFormData({
        total_amount: '',
        installments: 3,
        frequency: 'monthly',
        start_date: format(new Date(), 'yyyy-MM-dd'),
        notes: '',
      });
    }
  }, [existingPlan, billingItem, open]);

  // Calculate installment amount and dates
  useEffect(() => {
    const total = parseFloat(formData.total_amount) || 0;
    const numInstallments = formData.installments || 1;
    const amount = total / numInstallments;
    setInstallmentAmount(amount);

    if (formData.start_date) {
      const dates = calculateInstallmentDates(
        formData.start_date,
        numInstallments,
        formData.frequency
      );
      setInstallmentDates(dates);
    }
  }, [formData.total_amount, formData.installments, formData.frequency, formData.start_date]);

  const validate = () => {
    const newErrors = {};

    const total = parseFloat(formData.total_amount);
    if (!formData.total_amount || isNaN(total) || total <= 0) {
      newErrors.total_amount = 'Please enter a valid amount';
    }

    if (!formData.installments || formData.installments < 2) {
      newErrors.installments = 'Minimum 2 installments required';
    }

    if (formData.installments > 24) {
      newErrors.installments = 'Maximum 24 installments allowed';
    }

    if (!formData.start_date) {
      newErrors.start_date = 'Start date is required';
    }

    if (!isEditing && !chargeId) {
      newErrors.charge = 'Choose the charge this plan pays off';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async () => {
    if (!validate()) return;

    setLoading(true);
    try {
      const planData = {
        patient_id: patientId,
        billing_id: chargeId ? Number(chargeId) : billingItem?.id || null,
        total_amount: parseFloat(formData.total_amount),
        installments: formData.installments,
        installment_amount: installmentAmount,
        frequency: formData.frequency,
        start_date: formData.start_date,
        status: 'active',
        notes: formData.notes,
      };

      if (hasIPC) {
        if (isEditing) {
          await window.electronAPI.database.updatePaymentPlan(existingPlan.id, planData);
        } else {
          // Create the payment plan
          const planId = await window.electronAPI.database.addPaymentPlan(planData);

          // Create individual installments
          for (let i = 0; i < installmentDates.length; i++) {
            await window.electronAPI.database.addPaymentInstallment({
              plan_id: planId,
              amount: installmentAmount,
              due_date: installmentDates[i],
              status: 'pending',
            });
          }
        }
      }

      if (onSaved) {
        onSaved();
      }
      onClose();
    } catch (error) {
      console.error('Failed to save payment plan:', error);
      setErrors({ submit: 'Failed to save payment plan. Please try again.' });
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (dateStr) => {
    try {
      const date = parseISO(dateStr);
      return isValid(date) ? format(date, 'dd/MM/yyyy') : dateStr;
    } catch {
      return dateStr;
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>
        <Stack direction="row" alignItems="center" spacing={1}>
          <PaymentIcon color="primary" />
          <Typography variant="h6" fontWeight={600}>
            {isEditing ? 'Edit Payment Plan' : 'Create Payment Plan'}
          </Typography>
        </Stack>
      </DialogTitle>

      <DialogContent dividers>
        {errors.submit && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {errors.submit}
          </Alert>
        )}

        <Grid container spacing={3}>
          {/* Left Column - Form */}
          <Grid size={{ xs: 12, md: 6 }}>
            <Stack spacing={2.5}>
              <FormControl fullWidth error={!!errors.charge} disabled={isEditing}>
                <InputLabel>Charge this plan pays off</InputLabel>
                <Select
                  value={chargeId}
                  onChange={(e) => setChargeId(e.target.value)}
                  label="Charge this plan pays off"
                >
                  {openCharges.map((charge) => (
                    <MenuItem key={charge.id} value={String(charge.id)}>
                      {charge.description} —{' '}
                      {formatCurrency(
                        (charge.amount || 0) - (charge.discount || 0) - (charge.paid_amount || 0)
                      )}{' '}
                      outstanding
                    </MenuItem>
                  ))}
                </Select>
                <FormHelperText>
                  {errors.charge ||
                    (openCharges.length === 0
                      ? 'This patient has no unpaid charges to spread over instalments'
                      : 'Each instalment marked paid records a payment against this charge')}
                </FormHelperText>
              </FormControl>

              <TextField
                fullWidth
                label="Total Amount"
                type="number"
                value={formData.total_amount}
                onChange={(e) => setFormData({ ...formData, total_amount: e.target.value })}
                error={!!errors.total_amount}
                helperText={errors.total_amount}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">{currencySymbol()}</InputAdornment>
                  ),
                }}
                disabled={isEditing}
              />

              <TextField
                fullWidth
                label="Number of Installments"
                type="number"
                value={formData.installments}
                onChange={(e) =>
                  setFormData({ ...formData, installments: parseInt(e.target.value) || 1 })
                }
                error={!!errors.installments}
                helperText={
                  errors.installments || `${formatCurrency(installmentAmount)} per installment`
                }
                inputProps={{ min: 2, max: 24 }}
                disabled={isEditing}
              />

              <FormControl fullWidth>
                <InputLabel>Payment Frequency</InputLabel>
                <Select
                  value={formData.frequency}
                  onChange={(e) => setFormData({ ...formData, frequency: e.target.value })}
                  label="Payment Frequency"
                  disabled={isEditing}
                >
                  {frequencyOptions.map((option) => (
                    <MenuItem key={option.value} value={option.value}>
                      {option.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              <DateField
                fullWidth
                label="First Payment Date"
                value={formData.start_date}
                onChange={(e) => setFormData({ ...formData, start_date: e.target.value })}
                error={!!errors.start_date}
                helperText={errors.start_date}
                InputLabelProps={{ shrink: true }}
                disabled={isEditing}
              />

              <TextField
                fullWidth
                label="Notes"
                multiline
                rows={3}
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                placeholder="Optional notes about this payment plan..."
              />
            </Stack>
          </Grid>

          {/* Right Column - Preview */}
          <Grid size={{ xs: 12, md: 6 }}>
            <Card
              elevation={0}
              sx={{
                p: 2,
                bgcolor: 'background.paper',
                border: `1px solid ${colors.neutral[200]}`,
                borderRadius: 2,
              }}
            >
              <Typography variant="subtitle2" fontWeight={600} mb={2}>
                Payment Schedule Preview
              </Typography>

              {/* Summary */}
              <Stack spacing={1} mb={2}>
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="body2" color="text.secondary">
                    Total Amount:
                  </Typography>
                  <Typography variant="body2" fontWeight={600}>
                    {formatCurrency(formData.total_amount)}
                  </Typography>
                </Stack>
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="body2" color="text.secondary">
                    Each Payment:
                  </Typography>
                  <Typography variant="body2" fontWeight={600} color="primary.main">
                    {formatCurrency(installmentAmount)}
                  </Typography>
                </Stack>
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="body2" color="text.secondary">
                    Frequency:
                  </Typography>
                  <Typography variant="body2" fontWeight={600}>
                    {frequencyOptions.find((f) => f.value === formData.frequency)?.label}
                  </Typography>
                </Stack>
              </Stack>

              <Divider sx={{ my: 2 }} />

              {/* Installment List */}
              <Box sx={{ maxHeight: 250, overflow: 'auto' }}>
                <Stack spacing={1}>
                  {installmentDates.map((date, index) => (
                    <Box
                      key={index}
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        p: 1.5,
                        bgcolor: 'background.paper',
                        borderRadius: 1.5,
                        border: `1px solid ${colors.neutral[200]}`,
                      }}
                    >
                      <Stack direction="row" alignItems="center" spacing={1.5}>
                        <Box
                          sx={{
                            width: 28,
                            height: 28,
                            borderRadius: '50%',
                            bgcolor: colors.primary[100],
                            color: colors.primary.main,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 12,
                            fontWeight: 600,
                          }}
                        >
                          {index + 1}
                        </Box>
                        <Box>
                          <Typography variant="body2" fontWeight={500}>
                            {formatDate(date)}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            Installment {index + 1} of {formData.installments}
                          </Typography>
                        </Box>
                      </Stack>
                      <Typography variant="body2" fontWeight={600}>
                        {formatCurrency(installmentAmount)}
                      </Typography>
                    </Box>
                  ))}
                </Stack>
              </Box>
            </Card>
          </Grid>
        </Grid>
      </DialogContent>

      <DialogActions sx={{ p: 2 }}>
        <Button onClick={onClose} disabled={loading}>
          Cancel
        </Button>
        <Button
          variant="contained"
          onClick={handleSubmit}
          disabled={loading}
          startIcon={<PaymentIcon />}
          sx={{ background: gradients.primary }}
        >
          {loading ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Payment Plan'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// Component to display and manage a payment plan
export function PaymentPlanCard({ plan, onUpdate, onDelete }) {
  const { hasPermission } = useAuth();
  const canTakePayments = hasPermission('take_payments');
  const canManageBilling = hasPermission('manage_billing');
  const [installments, setInstallments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');

  const loadInstallments = useCallback(async () => {
    if (hasIPC && plan?.id) {
      try {
        const data = await window.electronAPI.database.getPaymentInstallments(plan.id);
        setInstallments(data || []);
      } catch (error) {
        console.error('Failed to load installments:', error);
      }
    }
    setLoading(false);
  }, [plan?.id]);

  useEffect(() => {
    loadInstallments();
  }, [loadInstallments]);

  // Marking an instalment paid takes the money: one call records the payment
  // against the plan's charge and moves the instalment, so the plan and the
  // patient's balance can never disagree. It used to update the progress bar
  // only, which is why a plan could read "3 of 6 paid" on a bill still showing
  // the full amount outstanding.
  const handleMarkPaid = async (installmentId) => {
    if (!hasIPC) return;
    try {
      const result = await payInstallmentAsync(installmentId, {
        paid_at: format(new Date(), 'yyyy-MM-dd'),
        method: 'cash',
      });
      if (result && result.linkedToBill === false) {
        setNotice(
          'Instalment marked paid, but this plan has no charge attached, so no payment was recorded. Delete it and create a new plan against a charge.'
        );
      }
      loadInstallments();
      if (onUpdate) onUpdate();
    } catch (error) {
      console.error('Failed to mark installment paid:', error);
    }
  };

  const handleUndoPaid = async (installmentId) => {
    if (!hasIPC) return;
    try {
      await unpayInstallmentAsync(installmentId);
      loadInstallments();
      if (onUpdate) onUpdate();
    } catch (error) {
      console.error('Failed to reverse installment:', error);
    }
  };

  const formatDate = (dateStr) => {
    try {
      const date = parseISO(dateStr);
      return isValid(date) ? format(date, 'dd/MM/yyyy') : dateStr;
    } catch {
      return dateStr;
    }
  };

  const paidInstallments = installments.filter((i) => i.status === 'paid').length;
  const progress = plan.installments > 0 ? (paidInstallments / plan.installments) * 100 : 0;

  const getStatusColor = (status) => {
    switch (status) {
      case 'paid':
        return 'success';
      case 'pending':
        return 'warning';
      case 'overdue':
        return 'error';
      default:
        return 'default';
    }
  };

  // The instalment rows arrive a moment after the card does; without this the
  // card renders "0 of 4 paid" and a full-width empty bar before correcting
  // itself, which reads as a broken plan.
  if (loading) {
    return (
      <Card
        elevation={0}
        sx={{ p: 2, border: `1px solid ${colors.neutral[200]}`, borderRadius: 3 }}
      >
        <Skeleton variant="text" width="45%" height={28} />
        <Skeleton variant="rectangular" height={8} sx={{ my: 2, borderRadius: 1 }} />
        <Skeleton variant="text" width="70%" />
      </Card>
    );
  }

  return (
    <Card
      elevation={0}
      sx={{
        p: 2,
        border: `1px solid ${colors.neutral[200]}`,
        borderRadius: 3,
      }}
    >
      {/* Header */}
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" mb={2}>
        <Box>
          <Stack direction="row" alignItems="center" spacing={1} mb={0.5}>
            <PaymentIcon sx={{ color: colors.primary.main, fontSize: 20 }} />
            <Typography variant="subtitle1" fontWeight={600}>
              Payment Plan
            </Typography>
            <Chip
              size="small"
              label={plan.status === 'completed' ? 'Completed' : 'Active'}
              color={plan.status === 'completed' ? 'success' : 'primary'}
              sx={{ height: 22 }}
            />
          </Stack>
          <Typography variant="body2" color="text.secondary">
            {formatCurrency(plan.total_amount)} in {plan.installments} {plan.frequency} payments
          </Typography>
        </Box>
        <Stack direction="row" spacing={0.5}>
          {onDelete && canManageBilling && (
            <Tooltip title="Delete Plan">
              <IconButton size="small" color="error" onClick={() => onDelete(plan)}>
                <DeleteIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
        </Stack>
      </Stack>

      {/* Progress */}
      <Box sx={{ mb: 2 }}>
        <Stack direction="row" justifyContent="space-between" mb={0.5}>
          <Typography variant="caption" color="text.secondary">
            Progress: {paidInstallments} of {plan.installments} paid
          </Typography>
          <Typography variant="caption" fontWeight={600}>
            {Math.round(progress)}%
          </Typography>
        </Stack>
        <Box
          sx={{
            width: '100%',
            height: 8,
            bgcolor: colors.neutral[200],
            borderRadius: 1,
            overflow: 'hidden',
          }}
        >
          <Box
            sx={{
              width: `${progress}%`,
              height: '100%',
              bgcolor: progress === 100 ? colors.success.main : colors.primary.main,
              borderRadius: 1,
              transition: 'width 0.3s ease',
            }}
          />
        </Box>
      </Box>

      {/* A plan created before charges could be attached pays nothing off, and
          the only honest thing to do is say so on the card. */}
      {!plan.billing_id && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          This plan is not attached to a charge, so marking instalments paid records no money.
          Delete it and create a new plan against the charge it pays off.
        </Alert>
      )}
      {notice && (
        <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setNotice('')}>
          {notice}
        </Alert>
      )}

      {/* Installments Table */}
      <TableContainer>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell sx={{ fontWeight: 600 }}>#</TableCell>
              <TableCell sx={{ fontWeight: 600 }}>Due Date</TableCell>
              <TableCell sx={{ fontWeight: 600 }}>Amount</TableCell>
              <TableCell sx={{ fontWeight: 600 }}>Status</TableCell>
              <TableCell align="right" sx={{ fontWeight: 600 }}>
                Action
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {installments.map((installment, index) => (
              <TableRow key={installment.id}>
                <TableCell>{index + 1}</TableCell>
                <TableCell>{formatDate(installment.due_date)}</TableCell>
                <TableCell>{formatCurrency(installment.amount)}</TableCell>
                <TableCell>
                  <Chip
                    size="small"
                    label={installment.status}
                    color={getStatusColor(installment.status)}
                    icon={installment.status === 'paid' ? <CheckCircleIcon /> : <ScheduleIcon />}
                    sx={{ height: 24 }}
                  />
                </TableCell>
                <TableCell align="right">
                  {installment.status === 'paid' && canManageBilling && (
                    <Button
                      size="small"
                      color="inherit"
                      onClick={() => handleUndoPaid(installment.id)}
                    >
                      Undo
                    </Button>
                  )}
                  {installment.status !== 'paid' && canTakePayments && (
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() => handleMarkPaid(installment.id)}
                    >
                      Mark Paid
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      {plan.notes && (
        <Box
          sx={{
            mt: 2,
            p: 1.5,
            bgcolor: 'background.paper',
            border: '1px solid',
            borderColor: 'divider',
            borderRadius: 1.5,
          }}
        >
          <Typography variant="caption" color="text.secondary">
            Notes: {plan.notes}
          </Typography>
        </Box>
      )}
    </Card>
  );
}

export default PaymentPlanEditor;
