import React, { useEffect, useState } from 'react';
import { currencySymbol, formatCurrency } from '../../utils/currency';
import { useStatusStyles } from '../../theme/statusTokens';
import {
  totalBilled as sumBilled,
  totalCollected as sumCollected,
  totalOutstanding as sumOutstanding,
  totalInsurerOutstanding as sumInsurerOutstanding,
  totalInsurerCollected as sumInsurerCollected,
  insurerOutstanding as insurerOutstandingFor,
  outstanding as outstandingFor,
  collected as collectedFor,
  insurerCollected as insurerCollectedFor,
} from '../../../public/billing-math';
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
  Divider,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import DeleteIcon from '@mui/icons-material/Delete';
import UndoIcon from '@mui/icons-material/Undo';
import BlockIcon from '@mui/icons-material/Block';
import EditIcon from '@mui/icons-material/Edit';
import PaymentIcon from '@mui/icons-material/Payment';
import DownloadIcon from '@mui/icons-material/Download';
import PrintIcon from '@mui/icons-material/Print';
import ReceiptIcon from '@mui/icons-material/Receipt';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { format, parseISO, isValid } from 'date-fns';
import { motion } from 'framer-motion';
import {
  addBillingItemAsync,
  deleteBillingItem,
  getBillingItemsAsync,
  getPaymentPlansAsync,
  deletePaymentPlanAsync,
  updateBillingItemAsync,
  recordPayment,
  getPaymentsAsync,
  deletePaymentAsync,
  refundPaymentAsync,
  voidBillingItemAsync,
  getPatientByIdAsync,
} from '../../services/database';
import { useDataSync } from '../../hooks/useDataSync';
import { gradients } from '../../theme';
import BillingEditor from '../BillingEditor/BillingEditor';
import PaymentPlanEditor, { PaymentPlanCard } from '../BillingEditor/PaymentPlanEditor';
import ClaimStatusControl from '../BillingEditor/ClaimStatusControl';
import ConfirmDialog from '../Common/ConfirmDialog';
import EmptyState from '../Common/EmptyState';
import { printInvoice, invoiceNumberFor } from '../Invoice/InvoiceTemplate';
import { printReceipt } from '../Invoice/ReceiptTemplate';
import { downloadInvoicePDF } from '../../utils/pdfUtils';
import { useClinicInfoContext } from '../../contexts/ClinicInfoContext';
import DateField from '../Common/DateField';

function formatDate(dateStr) {
  if (!dateStr) return '';
  try {
    const d = parseISO(dateStr);
    return isValid(d) ? format(d, 'dd/MM/yyyy') : dateStr;
  } catch {
    return dateStr;
  }
}

const _td = new Date();
const today = `${_td.getFullYear()}-${String(_td.getMonth() + 1).padStart(2, '0')}-${String(_td.getDate()).padStart(2, '0')}`;

// Overdue without a due date: unpaid, and the work was done more than a month
// ago. Charges used to carry a separate due date purely to answer this, which
// was a second date to type on every charge and usually left blank - so most
// bills could never be overdue at all. This is the same rule the dashboard's
// overdue-balance alert already fell back on.
const OVERDUE_AFTER_DAYS = 30;

function overdueCutoff() {
  const d = new Date();
  d.setDate(d.getDate() - OVERDUE_AFTER_DAYS);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function isOverdue(item) {
  if (item.status === 'paid') return false;
  const charged = item.service_date || (item.created_at || '').split('T')[0];
  return Boolean(charged) && charged < overdueCutoff();
}

function SummaryBar({ items }) {
  // One shared definition — see public/billing-math.js.
  const totalBilled = sumBilled(items);
  // Everything actually received, patient money and insurer money together.
  // sumCollected alone counts only the patient's side, so on an insured charge
  // this card reported less than the clinic had really taken.
  const totalCollected = sumCollected(items) + sumInsurerCollected(items);
  const outstanding = sumOutstanding(items);
  const overdueCount = items.filter(isOverdue).length;

  // Two debts, shown as two. "Outstanding" used to mean the whole unpaid charge
  // including the insurer's share, so reception chased patients for money that
  // was never theirs.
  const insurerOwes = sumInsurerOutstanding(items);

  const stats = [
    {
      label: 'Total Billed',
      value: `${formatCurrency(totalBilled)}`,
      color: 'text.primary',
    },
    {
      label: 'Collected',
      value: `${formatCurrency(totalCollected)}`,
      color: 'success.main',
    },
    {
      label: 'Patient Owes',
      value: `${formatCurrency(outstanding)}`,
      color: 'warning.dark',
    },
    insurerOwes > 0
      ? {
          label: 'Insurer Owes',
          value: `${formatCurrency(insurerOwes)}`,
          color: 'primary.main',
        }
      : {
          label: 'Overdue Items',
          value: overdueCount,
          color: overdueCount > 0 ? 'error.main' : 'text.disabled',
        },
  ];

  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 3 }}>
      {stats.map((s) => (
        <Card key={s.label} sx={{ flex: 1, borderRadius: 2 }}>
          <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
            <Typography
              variant="caption"
              color="text.secondary"
              fontWeight={600}
              sx={{ textTransform: 'uppercase', letterSpacing: 0.5 }}
            >
              {s.label}
            </Typography>
            <Typography variant="h6" fontWeight={700} sx={{ color: s.color, mt: 0.25 }}>
              {s.value}
            </Typography>
          </CardContent>
        </Card>
      ))}
    </Stack>
  );
}

function Billing({ patientId }) {
  // One shared definition — see src/theme/statusTokens.js.
  const getStatusStyles = useStatusStyles().billing;

  const { clinicInfo } = useClinicInfoContext();
  const [items, setItems] = useState([]);
  const [addOpen, setAddOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [plans, setPlans] = useState([]);
  const [editItem, setEditItem] = useState(null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  // The date money arrived and how it was taken are recorded now, rather than
  // inferred from when the bill was raised.
  const [paymentDate, setPaymentDate] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [paymentReference, setPaymentReference] = useState('');
  // Who is handing over the money. Every payment taken here was filed as the
  // patient's, so an insurer settling a claim had to be recorded on a separate
  // screen that asks for no date and no method.
  const [paymentPayer, setPaymentPayer] = useState('patient');
  // What insurance covers on this charge. It was only editable from Edit
  // Charge, so recording a payment on a charge whose split had not been set
  // meant paying first and correcting the split afterwards.
  const [paymentCoverage, setPaymentCoverage] = useState('');
  const [deleteDialog, setDeleteDialog] = useState({ open: false, id: null });
  // What has actually been paid against each charge. Every payment was already
  // stored with its date, method and who took it; nothing ever showed them, so
  // "when did she pay, and how?" was a question the app could not answer.
  const [openHistory, setOpenHistory] = useState(null);
  const [payments, setPayments] = useState([]);
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [removeDialog, setRemoveDialog] = useState({ open: false, payment: null });
  const [refundTarget, setRefundTarget] = useState(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [voidTarget, setVoidTarget] = useState(null);
  const [voidReason, setVoidReason] = useState('');
  const [patientInsurance, setPatientInsurance] = useState(null);
  // Every charge carried six coloured icon buttons - green, indigo, grey,
  // grey, amber, red - repeated down the page, which is most of what made the
  // billing tab read as noise. Recording a payment is the thing anyone
  // actually came to do; the rest live behind one quiet menu.
  const [rowMenu, setRowMenu] = useState({ anchor: null, item: null });
  const closeRowMenu = () => setRowMenu({ anchor: null, item: null });

  const loadItems = React.useCallback(async () => {
    const data = await getBillingItemsAsync(patientId);
    setItems(data || []);
  }, [patientId]);

  const loadPlans = React.useCallback(async () => {
    setPlans((await getPaymentPlansAsync(patientId)) || []);
  }, [patientId]);

  const loadPayments = React.useCallback(async (billingId) => {
    setPaymentsLoading(true);
    setPayments((await getPaymentsAsync(billingId)) || []);
    setPaymentsLoading(false);
  }, []);

  const toggleHistory = (item) => {
    if (openHistory === item.id) {
      setOpenHistory(null);
      return;
    }
    setOpenHistory(item.id);
    setPayments([]);
    loadPayments(item.id);
  };

  const submitRefund = async () => {
    const payment = refundTarget;
    setRefundTarget(null);
    if (!payment) return;
    await refundPaymentAsync(payment.id, {
      amount: parseFloat(refundAmount) || 0,
      reason: refundReason.trim() || null,
      paid_at: today,
    });
    await Promise.all([loadItems(), loadPlans(), loadPayments(payment.billing_id)]);
  };

  // Cancelling a charge somebody has paid needs the money dealt with, or the
  // patient is out of pocket with nothing on the record to show it.
  const submitVoid = async (refundFirst) => {
    const item = voidTarget;
    setVoidTarget(null);
    if (!item) return;
    const result = await voidBillingItemAsync(item.id, {
      reason: voidReason.trim() || null,
      refundFirst,
    });
    if (result && result.outstandingPayments) {
      // Money is held against it, so ask again with that fact on the screen.
      setVoidTarget({ ...item, _held: result.outstandingPayments });
      return;
    }
    await Promise.all([loadItems(), loadPlans()]);
  };

  const handleDeletePayment = async () => {
    const { payment } = removeDialog;
    setRemoveDialog({ open: false, payment: null });
    if (!payment) return;
    await deletePaymentAsync(payment.id);
    await Promise.all([loadItems(), loadPlans(), loadPayments(payment.billing_id)]);
  };

  useEffect(() => {
    (async () => {
      const p = await getPatientByIdAsync(patientId);
      if (p?.insurer_name || p?.coverage_percent > 0) {
        setPatientInsurance({
          insurer_id: p.insurer_id || null,
          insurer_name: p.insurer_name,
          policy_number: p.policy_number,
          coverage_percent: p.coverage_percent || 0,
        });
      } else {
        setPatientInsurance(null);
      }
      loadItems();
    })();
  }, [patientId, loadItems]);

  useEffect(() => {
    loadItems();
    loadPlans();
  }, [loadItems, loadPlans]);
  useDataSync(loadItems);

  const handleAdd = async (form) => {
    await addBillingItemAsync(patientId, form);
    await loadItems();
    setAddOpen(false);
  };

  const handleEditSave = async (form) => {
    await updateBillingItemAsync(editItem.id, form);
    await loadItems();
    setEditItem(null);
  };

  const handleDeleteConfirm = async () => {
    if (deleteDialog.id) {
      await deleteBillingItem(deleteDialog.id);
      loadItems();
    }
    setDeleteDialog({ open: false, id: null });
  };

  const handlePayment = (item) => {
    setSelectedItem(item);
    setPaymentDate(today);
    setPaymentMethod('cash');
    setPaymentReference('');
    // Open on whoever still owes something. If the patient's share is settled
    // and only the claim is outstanding, this is an insurer payment.
    const insurerOwes = insurerOutstandingFor(item);
    const payer = outstandingFor(item) <= 0 && insurerOwes > 0 ? 'insurer' : 'patient';
    setPaymentPayer(payer);
    setPaymentAmount((payer === 'insurer' ? insurerOwes : outstandingFor(item)).toFixed(2));
    // Prefill from the charge, or from the patient's policy when the charge
    // has no split yet, so the usual case is one keystroke away.
    const existing = parseFloat(item.insurance_portion || 0);
    const suggested =
      existing > 0
        ? existing
        : patientInsurance?.coverage_percent > 0
          ? Math.round(
              (parseFloat(item.amount || 0) - parseFloat(item.discount || 0)) *
                (patientInsurance.coverage_percent / 100) *
                100
            ) / 100
          : 0;
    setPaymentCoverage(suggested > 0 ? suggested.toFixed(2) : '');
    setPaymentOpen(true);
  };

  // Switching payer re-aims the amount at what that payer still owes, using the
  // coverage currently showing rather than what is stored - the two move
  // together while the dialog is open.
  const previewSplit = (item, coverageText) => {
    if (!item) return { patientOwes: 0, insurerOwes: 0 };
    const net = Math.max(0, parseFloat(item.amount || 0) - parseFloat(item.discount || 0));
    // Never below what the insurer has already paid: dropping the split under
    // money already received would strand that payment outside every total.
    const alreadyClaimed = parseFloat(item.claim_paid_amount || 0) || 0;
    const coverage = Math.min(Math.max(alreadyClaimed, parseFloat(coverageText || 0) || 0), net);
    const patientOwes = Math.max(0, net - coverage - (parseFloat(item.paid_amount || 0) || 0));
    const insurerOwes = Math.max(0, coverage - (parseFloat(item.claim_paid_amount || 0) || 0));
    return { patientOwes, insurerOwes, coverage, net };
  };

  const handlePayerChange = (payer) => {
    setPaymentPayer(payer);
    const { patientOwes, insurerOwes } = previewSplit(selectedItem, paymentCoverage);
    setPaymentAmount((payer === 'insurer' ? insurerOwes : patientOwes).toFixed(2));
  };

  const handleCoverageChange = (value) => {
    setPaymentCoverage(value);
    const { patientOwes, insurerOwes } = previewSplit(selectedItem, value);
    setPaymentAmount((paymentPayer === 'insurer' ? insurerOwes : patientOwes).toFixed(2));
  };

  const handlePaymentSubmit = async () => {
    if (!selectedItem || !paymentAmount) return;
    const billingId = selectedItem.id;
    setPaymentOpen(false);

    // Save a changed split before the payment, so the charge already knows what
    // the insurer owes when the amount is clamped against it.
    const { coverage, net } = previewSplit(selectedItem, paymentCoverage);
    const storedCoverage = parseFloat(selectedItem.insurance_portion || 0) || 0;
    if (Math.abs(coverage - storedCoverage) > 0.004) {
      await updateBillingItemAsync(billingId, {
        insurance_portion: coverage,
        patient_portion: Math.max(0, net - coverage),
        // Whoever was already covering this charge keeps it: a patient can
        // change insurer, and the claim stays owed by the company that was
        // covering them when the work was done.
        insurer_id:
          coverage > 0 ? selectedItem.insurer_id || patientInsurance?.insurer_id || null : null,
      });
    }

    // The database clamps the amount and derives the status; passing one
    // here would only be a guess it overrides.
    // Awaited: reloading before the write landed showed the old balance, which
    // reads as the payment having been lost.
    await recordPayment(billingId, {
      amount: parseFloat(paymentAmount),
      paid_at: paymentDate,
      method: paymentMethod,
      reference: paymentReference.trim() || null,
      payer: paymentPayer,
    });
    await Promise.all([loadItems(), loadPlans()]);
    if (openHistory === billingId) loadPayments(billingId);
    setSelectedItem(null);
    setPaymentAmount('');
    setPaymentReference('');
    setPaymentCoverage('');
    setPaymentPayer('patient');
  };

  const handlePrint = async (item) => {
    const patient = await getPatientByIdAsync(patientId);
    await printInvoice(patient, [item], clinicInfo);
  };

  /**
   * Print proof that this money changed hands.
   *
   * The charge goes along with the payment so the receipt can say what it was
   * for and what, if anything, is still owed on it — the two things a patient
   * asks about while the paper is still in their hand.
   */
  const handlePrintReceipt = async (payment, item) => {
    const patient = await getPatientByIdAsync(patientId);
    await printReceipt(patient, payment, item, clinicInfo);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      {/* Summary bar */}
      {items.length > 0 && <SummaryBar items={items} />}

      {/* Header */}
      <Card sx={{ mb: 3, borderRadius: 3 }}>
        <CardContent sx={{ p: 2.5 }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'stretch', sm: 'center' }}
            spacing={2}
          >
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Box
                sx={{
                  width: 40,
                  height: 40,
                  borderRadius: 2,
                  background: 'transparent',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <PaymentIcon sx={{ color: 'text.secondary', fontSize: 20 }} />
              </Box>
              <Typography variant="subtitle1" fontWeight={700}>
                Billing — {items.length} item{items.length !== 1 ? 's' : ''}
              </Typography>
            </Stack>
            <Stack direction="row" spacing={1}>
              {items.length > 0 && (
                <>
                  <Button
                    startIcon={<DownloadIcon sx={{ fontSize: 16 }} />}
                    variant="outlined"
                    size="small"
                    onClick={async () => {
                      const p = await getPatientByIdAsync(patientId);
                      // The same reference the printed copy carries: one
                      // invoice, two formats, not two invoices.
                      const number = await invoiceNumberFor(p, items);
                      downloadInvoicePDF(p, items, clinicInfo, number);
                    }}
                  >
                    Download PDF
                  </Button>
                  <Button
                    startIcon={<ReceiptIcon sx={{ fontSize: 16 }} />}
                    variant="outlined"
                    size="small"
                    onClick={async () => {
                      const p = await getPatientByIdAsync(patientId);
                      printInvoice(p, items, clinicInfo);
                    }}
                  >
                    Invoice
                  </Button>
                </>
              )}
              <Button
                startIcon={<CalendarMonthIcon sx={{ fontSize: 16 }} />}
                variant="outlined"
                size="small"
                onClick={() => setPlanOpen(true)}
              >
                Payment Plan
              </Button>
              <Button
                startIcon={<AddIcon />}
                variant="contained"
                size="small"
                onClick={() => setAddOpen(true)}
              >
                Add Charge
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      {/* Instalment plans, above the charges they pay off */}
      {plans.length > 0 && (
        <Stack spacing={2} sx={{ mb: 2 }}>
          {plans.map((plan) => (
            <PaymentPlanCard
              key={plan.id}
              plan={plan}
              onUpdate={loadPlans}
              onDelete={async () => {
                await deletePaymentPlanAsync(plan.id).catch(() => {});
                loadPlans();
              }}
            />
          ))}
        </Stack>
      )}

      {/* Items list */}
      <Stack spacing={2}>
        {items.map((item, index) => {
          const overdue = isOverdue(item);
          const statusStyles = getStatusStyles(item.status, overdue);
          const statusLabel = overdue ? 'overdue' : item.status;
          const remaining = outstandingFor(item);
          // Two payers, two figures. The card showed only paid_amount, which is
          // the patient's money alone, so an insurer's payment left no trace on
          // the charge it settled.
          const paidByPatient = collectedFor(item);
          const paidByInsurance = insurerCollectedFor(item);
          const insurerRemaining = insurerOutstandingFor(item);

          return (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.05 }}
            >
              <Card
                sx={{
                  borderRadius: 3,
                  transition: 'all 0.2s',
                  '&:hover': { boxShadow: 3 },
                  borderLeft: overdue ? '4px solid' : undefined,
                  borderLeftColor: overdue ? 'error.main' : undefined,
                }}
              >
                <CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
                  <Stack
                    direction="row"
                    justifyContent="space-between"
                    alignItems="flex-start"
                    spacing={2}
                  >
                    {/* Left: info */}
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
                        {overdue && (
                          <Tooltip title="Payment overdue">
                            <WarningAmberIcon sx={{ fontSize: 16, color: 'error.dark' }} />
                          </Tooltip>
                        )}
                        <Typography variant="subtitle2" fontWeight={700} noWrap>
                          {item.description}
                        </Typography>
                        {item.category && (
                          <Chip
                            label={item.category}
                            size="small"
                            sx={{ height: 18, fontSize: 10, bgcolor: 'action.hover' }}
                          />
                        )}
                      </Stack>

                      <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
                        <Typography variant="caption" color="text.secondary">
                          {formatDate(item.service_date || item.created_at)}
                        </Typography>
                        {overdue && (
                          <>
                            <Divider orientation="vertical" flexItem />
                            <Typography
                              variant="caption"
                              sx={{ color: 'error.main', fontWeight: 600 }}
                            >
                              Overdue
                            </Typography>
                          </>
                        )}
                        {(item.insurance_portion > 0 || item.patient_portion > 0) && (
                          <>
                            <Divider orientation="vertical" flexItem />
                            <Tooltip title="What each side is billed for">
                              <Typography
                                variant="caption"
                                sx={{ color: 'primary.main', fontWeight: 600 }}
                              >
                                Billed &mdash; Ins:{' '}
                                {formatCurrency(parseFloat(item.insurance_portion || 0))} | Pat:{' '}
                                {formatCurrency(parseFloat(item.patient_portion || 0))}
                              </Typography>
                            </Tooltip>
                            <ClaimStatusControl item={item} onChanged={loadItems} />
                          </>
                        )}
                        {item.discount > 0 && (
                          <>
                            <Divider orientation="vertical" flexItem />
                            <Typography variant="caption" sx={{ color: 'success.dark' }}>
                              Discount: {formatCurrency(parseFloat(item.discount))}
                            </Typography>
                          </>
                        )}
                      </Stack>

                      {item.notes && (
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{ mt: 0.5, display: 'block', fontStyle: 'italic' }}
                        >
                          {item.notes}
                        </Typography>
                      )}

                      {(paidByPatient > 0 || paidByInsurance > 0) && (
                        <Stack
                          direction="row"
                          spacing={1.5}
                          flexWrap="wrap"
                          sx={{ mt: 0.5 }}
                          divider={<Divider orientation="vertical" flexItem />}
                        >
                          <Typography
                            variant="caption"
                            sx={{ color: 'success.dark', fontWeight: 600 }}
                          >
                            Patient paid {formatCurrency(paidByPatient)}
                          </Typography>
                          {item.insurance_portion > 0 && (
                            <Typography
                              variant="caption"
                              sx={{ color: 'primary.main', fontWeight: 600 }}
                            >
                              Insurance paid {formatCurrency(paidByInsurance)}
                            </Typography>
                          )}
                          {remaining > 0 && (
                            <Typography
                              variant="caption"
                              sx={{ color: 'warning.dark', fontWeight: 600 }}
                            >
                              {formatCurrency(remaining)} still from patient
                            </Typography>
                          )}
                          {insurerRemaining > 0 && (
                            <Typography
                              variant="caption"
                              sx={{ color: 'warning.dark', fontWeight: 600 }}
                            >
                              {formatCurrency(insurerRemaining)} still from insurance
                            </Typography>
                          )}
                        </Stack>
                      )}
                    </Box>

                    {/* Right: amount + status + actions */}
                    <Stack direction="row" spacing={2} alignItems="center" flexShrink={0}>
                      <Box sx={{ textAlign: 'right' }}>
                        <Typography variant="h6" fontWeight={700} sx={{ color: 'text.primary' }}>
                          {formatCurrency(parseFloat(item.amount))}
                        </Typography>
                        {item.discount > 0 && (
                          <Typography variant="caption" color="text.secondary">
                            Net:{' '}
                            {formatCurrency(parseFloat(item.amount) - parseFloat(item.discount))}
                          </Typography>
                        )}
                      </Box>

                      <Chip
                        label={statusLabel}
                        size="small"
                        sx={{
                          fontWeight: 600,
                          fontSize: 11,
                          height: 24,
                          bgcolor: statusStyles.bg,
                          color: statusStyles.color,
                        }}
                      />

                      <Stack direction="row" spacing={0.5} alignItems="center">
                        {item.status !== 'paid' && (
                          <Button
                            size="small"
                            variant="outlined"
                            onClick={() => handlePayment(item)}
                            sx={{ whiteSpace: 'nowrap' }}
                          >
                            Record payment
                          </Button>
                        )}
                        <Tooltip title="More">
                          <IconButton
                            size="small"
                            onClick={(e) => setRowMenu({ anchor: e.currentTarget, item })}
                          >
                            <MoreVertIcon sx={{ fontSize: 18 }} />
                          </IconButton>
                        </Tooltip>
                      </Stack>
                    </Stack>
                  </Stack>

                  {openHistory === item.id && (
                    <Box sx={{ mt: 2, pt: 2, borderTop: '1px solid', borderColor: 'divider' }}>
                      <Typography
                        variant="caption"
                        fontWeight={700}
                        color="text.secondary"
                        sx={{ display: 'block', mb: 1 }}
                      >
                        PAYMENTS TAKEN
                      </Typography>
                      {paymentsLoading && (
                        <Typography variant="caption" color="text.secondary">
                          Loading…
                        </Typography>
                      )}
                      {!paymentsLoading && payments.length === 0 && (
                        <Typography variant="caption" color="text.secondary">
                          Nothing recorded against this charge yet.
                        </Typography>
                      )}
                      <Stack spacing={1}>
                        {payments.map((p) => (
                          <Stack
                            key={p.id}
                            direction="row"
                            alignItems="center"
                            spacing={1.5}
                            sx={{ p: 1, borderRadius: 1.5, bgcolor: 'action.hover' }}
                          >
                            <Typography
                              variant="body2"
                              fontWeight={700}
                              sx={{
                                minWidth: 90,
                                color: p.kind === 'refund' ? 'error.main' : undefined,
                              }}
                            >
                              {p.kind === 'refund' ? '− ' : ''}
                              {formatCurrency(parseFloat(p.amount || 0))}
                            </Typography>
                            {p.kind === 'refund' && (
                              <Chip
                                label="Refunded"
                                size="small"
                                sx={{
                                  height: 18,
                                  fontSize: 10,
                                  fontWeight: 700,
                                  bgcolor: 'error.soft',
                                  color: 'error.dark',
                                }}
                              />
                            )}
                            <Typography variant="caption" color="text.secondary">
                              {formatDate(p.paid_at)}
                            </Typography>
                            {p.method && (
                              <Chip
                                label={p.method}
                                size="small"
                                sx={{
                                  height: 18,
                                  fontSize: 10,
                                  textTransform: 'capitalize',
                                  bgcolor: 'background.paper',
                                }}
                              />
                            )}
                            {p.reference && (
                              <Typography variant="caption" color="text.secondary">
                                Ref {p.reference}
                              </Typography>
                            )}
                            <Box sx={{ flex: 1 }} />
                            {p.taken_by && (
                              <Typography variant="caption" color="text.secondary">
                                Taken by {p.taken_by}
                              </Typography>
                            )}
                            {p.kind !== 'refund' && (
                              <Tooltip title="Money went back to the patient">
                                <IconButton
                                  size="small"
                                  onClick={() => {
                                    setRefundTarget(p);
                                    setRefundAmount(String(p.amount));
                                    setRefundReason('');
                                  }}
                                  sx={{ color: 'warning.dark' }}
                                >
                                  <UndoIcon sx={{ fontSize: 16 }} />
                                </IconButton>
                              </Tooltip>
                            )}
                            <Tooltip
                              title={
                                p.kind === 'refund'
                                  ? 'Print a refund receipt'
                                  : 'Print a receipt for this payment'
                              }
                            >
                              <IconButton
                                size="small"
                                aria-label={
                                  p.kind === 'refund'
                                    ? 'Print refund receipt'
                                    : 'Print receipt for this payment'
                                }
                                onClick={() => handlePrintReceipt(p, item)}
                                sx={{ color: 'success.dark' }}
                              >
                                <ReceiptIcon sx={{ fontSize: 16 }} />
                              </IconButton>
                            </Tooltip>
                            <Tooltip
                              title={
                                p.kind === 'refund'
                                  ? 'Remove this refund — it was never given'
                                  : 'Remove — this payment was never taken'
                              }
                            >
                              <IconButton
                                aria-label="Remove this payment"
                                size="small"
                                onClick={() => setRemoveDialog({ open: true, payment: p })}
                                sx={{ color: 'error.main' }}
                              >
                                <DeleteIcon sx={{ fontSize: 16 }} />
                              </IconButton>
                            </Tooltip>
                          </Stack>
                        ))}
                      </Stack>
                    </Box>
                  )}
                </CardContent>
              </Card>
            </motion.div>
          );
        })}

        {items.length === 0 && (
          <EmptyState type="billing" actionLabel="Add Charge" onAction={() => setAddOpen(true)} />
        )}
      </Stack>

      {/* Add dialog */}
      <BillingEditor
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onSave={handleAdd}
        patientInsurance={patientInsurance}
      />

      {/* Instalments. The editor, its queries, IPC handlers and service
          wrappers were all built and working; nothing opened it. */}
      <PaymentPlanEditor
        open={planOpen}
        onClose={() => setPlanOpen(false)}
        patientId={patientId}
        onSaved={() => {
          setPlanOpen(false);
          loadItems();
          loadPlans();
        }}
      />

      {/* Edit dialog */}
      <BillingEditor
        open={Boolean(editItem)}
        onClose={() => setEditItem(null)}
        onSave={handleEditSave}
        initialData={editItem}
        patientInsurance={patientInsurance}
      />

      {/* The actions that were six buttons on every row. */}
      <Menu anchorEl={rowMenu.anchor} open={Boolean(rowMenu.anchor)} onClose={closeRowMenu}>
        {rowMenu.item && parseFloat(rowMenu.item.paid_amount || 0) > 0 && (
          <MenuItem
            onClick={() => {
              toggleHistory(rowMenu.item);
              closeRowMenu();
            }}
          >
            <ListItemIcon>
              <ReceiptIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText>Payments taken</ListItemText>
          </MenuItem>
        )}
        <MenuItem
          onClick={() => {
            setEditItem(rowMenu.item);
            closeRowMenu();
          }}
        >
          <ListItemIcon>
            <EditIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText>Edit charge</ListItemText>
        </MenuItem>
        <MenuItem
          onClick={() => {
            handlePrint(rowMenu.item);
            closeRowMenu();
          }}
        >
          <ListItemIcon>
            <PrintIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText>Print invoice</ListItemText>
        </MenuItem>
        <Divider />
        <MenuItem
          onClick={() => {
            setVoidTarget(rowMenu.item);
            setVoidReason('');
            closeRowMenu();
          }}
        >
          <ListItemIcon>
            <BlockIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText>Cancel this charge</ListItemText>
        </MenuItem>
        <MenuItem
          onClick={() => {
            setDeleteDialog({ open: true, id: rowMenu.item.id });
            closeRowMenu();
          }}
          sx={{ color: 'error.main' }}
        >
          <ListItemIcon>
            <DeleteIcon fontSize="small" sx={{ color: 'error.main' }} />
          </ListItemIcon>
          <ListItemText>Delete</ListItemText>
        </MenuItem>
      </Menu>

      {/* Payment dialog */}
      <Dialog
        open={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        PaperProps={{ sx: { borderRadius: 3 } }}
      >
        <DialogTitle sx={{ fontWeight: 700 }}>Record Payment</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ mt: 1, minWidth: 320 }}>
            <Stack direction="row" spacing={2}>
              <Box sx={{ p: 2, bgcolor: 'action.hover', borderRadius: 2, flex: 1 }}>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
                  Total
                </Typography>
                <Typography variant="h6" fontWeight={600}>
                  {formatCurrency(parseFloat(selectedItem?.amount || 0))}
                </Typography>
              </Box>
              {parseFloat(selectedItem?.paid_amount || 0) > 0 && (
                <Box sx={{ p: 2, bgcolor: 'success.soft', borderRadius: 2, flex: 1 }}>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
                    Already Paid
                  </Typography>
                  <Typography variant="h6" fontWeight={600} color="success.main">
                    {formatCurrency(parseFloat(selectedItem?.paid_amount || 0))}
                  </Typography>
                </Box>
              )}
            </Stack>
            {selectedItem?.insurance_portion > 0 && (
              <Stack direction="row" spacing={2}>
                <Box sx={{ p: 2, bgcolor: 'primary.soft', borderRadius: 2, flex: 1 }}>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
                    Insurance
                  </Typography>
                  <Typography variant="h6" fontWeight={600} color="primary.main">
                    {formatCurrency(parseFloat(selectedItem.insurance_portion))}
                  </Typography>
                </Box>
                <Box sx={{ p: 2, bgcolor: 'success.soft', borderRadius: 2, flex: 1 }}>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
                    Patient
                  </Typography>
                  <Typography variant="h6" fontWeight={600} color="success.main">
                    {formatCurrency(parseFloat(selectedItem.patient_portion || 0))}
                  </Typography>
                </Box>
              </Stack>
            )}
            {/* Both debts, live against whatever coverage is showing, so the
                split can be corrected here instead of in a second visit to
                Edit Charge. */}
            <Stack direction="row" spacing={2}>
              <Box sx={{ p: 2, bgcolor: 'warning.softBorder', borderRadius: 2, flex: 1 }}>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
                  Patient still owes
                </Typography>
                <Typography variant="h5" fontWeight={700} color="warning.dark">
                  {formatCurrency(previewSplit(selectedItem, paymentCoverage).patientOwes)}
                </Typography>
              </Box>
              {previewSplit(selectedItem, paymentCoverage).insurerOwes > 0 && (
                <Box sx={{ p: 2, bgcolor: 'primary.soft', borderRadius: 2, flex: 1 }}>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
                    Insurer still owes
                  </Typography>
                  <Typography variant="h5" fontWeight={700} color="primary.main">
                    {formatCurrency(previewSplit(selectedItem, paymentCoverage).insurerOwes)}
                  </Typography>
                </Box>
              )}
            </Stack>

            <TextField
              label="Insurance covers"
              type="number"
              value={paymentCoverage}
              onChange={(e) => handleCoverageChange(e.target.value)}
              fullWidth
              InputProps={{
                startAdornment: <Typography sx={{ mr: 0.5 }}>{currencySymbol()}</Typography>,
              }}
              helperText={
                patientInsurance?.coverage_percent > 0
                  ? `${patientInsurance.insurer_name || 'Insurer'} covers ${
                      patientInsurance.coverage_percent
                    }% — change it here if this charge is different`
                  : 'Leave empty if the patient is paying the whole charge'
              }
            />

            <TextField
              label="Paid by"
              value={paymentPayer}
              onChange={(e) => handlePayerChange(e.target.value)}
              select
              SelectProps={{ native: true }}
              fullWidth
              helperText={
                paymentPayer === 'insurer'
                  ? 'Settles the claim, not the patient’s share'
                  : 'Money taken from the patient'
              }
            >
              <option value="patient">The patient</option>
              <option value="insurer">
                {patientInsurance?.insurer_name || 'The insurance company'}
              </option>
            </TextField>

            <TextField
              label="Payment Amount"
              type="number"
              value={paymentAmount}
              onChange={(e) => setPaymentAmount(e.target.value)}
              fullWidth
              InputProps={{
                startAdornment: <Typography sx={{ mr: 0.5 }}>{currencySymbol()}</Typography>,
              }}
            />
            <DateField
              label="Date Received"
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              fullWidth
              InputLabelProps={{ shrink: true }}
              helperText="When the money arrived, which may not be today"
            />
            <TextField
              label="Method"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              select
              SelectProps={{ native: true }}
              fullWidth
            >
              <option value="cash">Cash</option>
              <option value="card">Card</option>
              <option value="transfer">Bank transfer</option>
              <option value="cheque">Cheque</option>
              <option value="insurance">Insurance</option>
              <option value="other">Other</option>
            </TextField>
            <TextField
              label="Reference"
              value={paymentReference}
              onChange={(e) => setPaymentReference(e.target.value)}
              fullWidth
              helperText="Receipt or transaction number, if there is one"
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 3 }}>
          <Button onClick={() => setPaymentOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            onClick={handlePaymentSubmit}
            disabled={!paymentAmount || parseFloat(paymentAmount) <= 0}
            sx={{ background: gradients.secondary, '&:hover': { background: gradients.secondary } }}
          >
            Record Payment
          </Button>
        </DialogActions>
      </Dialog>

      {/* Delete confirmation */}
      <ConfirmDialog
        open={deleteDialog.open}
        onClose={() => setDeleteDialog({ open: false, id: null })}
        onConfirm={handleDeleteConfirm}
        title="Delete Billing Item"
        message="Are you sure you want to delete this billing item? This action cannot be undone."
        confirmText="Delete"
        variant="danger"
      />

      <ConfirmDialog
        open={removeDialog.open}
        onClose={() => setRemoveDialog({ open: false, payment: null })}
        onConfirm={handleDeletePayment}
        title="Remove this payment?"
        message={
          removeDialog.payment
            ? `Remove the ${formatCurrency(removeDialog.payment.amount)} payment taken on ${formatDate(
                removeDialog.payment.paid_at
              )}? The charge goes back to owing that amount. Use this to correct a mistake, not to record a refund.`
            : ''
        }
        confirmText="Remove"
        variant="danger"
      />

      {/* A refund is not a correction: the payment happened, and this records
          that the money went back out. Both stay on the patient's record. */}
      <Dialog
        open={Boolean(refundTarget)}
        onClose={() => setRefundTarget(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 700 }}>Give money back</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {refundTarget &&
              `${currencySymbol()}${parseFloat(refundTarget.amount || 0).toFixed(
                2
              )} was taken on ${formatDate(refundTarget.paid_at)}. Recording a refund keeps that
               payment on the record and adds the money going back out.`}
          </Typography>
          <Stack spacing={2}>
            <TextField
              label="Amount to give back"
              type="number"
              value={refundAmount}
              onChange={(e) => setRefundAmount(e.target.value)}
              fullWidth
              InputProps={{
                startAdornment: <Typography sx={{ mr: 0.5 }}>{currencySymbol()}</Typography>,
              }}
              helperText="Part of it is fine — the rest stays paid"
            />
            <TextField
              label="Reason"
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              fullWidth
              placeholder="Treatment cancelled, patient unhappy…"
            />
          </Stack>
          <Typography variant="caption" color="text.secondary" sx={{ mt: 2, display: 'block' }}>
            The charge goes back to owing this amount, unless you cancel it too.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 3 }}>
          <Button onClick={() => setRefundTarget(null)}>Cancel</Button>
          <Button
            variant="contained"
            color="warning"
            onClick={submitRefund}
            disabled={!refundAmount || parseFloat(refundAmount) <= 0}
          >
            Record refund
          </Button>
        </DialogActions>
      </Dialog>

      {/* Cancelling keeps the charge on file — it stops counting, it does not
          disappear. */}
      <Dialog
        open={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 700 }}>Cancel this charge?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {voidTarget?.description} — {formatCurrency(parseFloat(voidTarget?.amount || 0))}
          </Typography>
          {voidTarget?._held > 0 && (
            <Alert severity="warning" sx={{ mb: 2 }}>
              {formatCurrency(voidTarget._held)} has been paid against this charge. Cancel and give
              it back, or deal with the money first.
            </Alert>
          )}
          <TextField
            label="Reason"
            value={voidReason}
            onChange={(e) => setVoidReason(e.target.value)}
            fullWidth
            placeholder="Charged in error, work not done…"
          />
          <Typography variant="caption" color="text.secondary" sx={{ mt: 2, display: 'block' }}>
            It stops counting towards what the patient owes and drops out of reports, but stays on
            file with who cancelled it and why.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 3 }}>
          <Button onClick={() => setVoidTarget(null)}>Keep it</Button>
          <Button
            variant="contained"
            color="warning"
            onClick={() => submitVoid(Boolean(voidTarget?._held))}
          >
            {voidTarget?._held > 0 ? 'Cancel and refund' : 'Cancel charge'}
          </Button>
        </DialogActions>
      </Dialog>
    </motion.div>
  );
}

export default Billing;
