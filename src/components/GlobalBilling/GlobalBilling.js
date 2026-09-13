import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { currencySymbol } from '../../utils/currency';
import { downloadCsv } from '../../utils/csv';
import { useStatusStyles } from '../../theme/statusTokens';
import {
  totalBilled as sumBilled,
  totalCollected as sumCollected,
  totalOutstanding as sumOutstanding,
  totalInsurerCollected as sumInsurerCollected,
  outstanding as outstandingFor,
  collected as collectedFor,
  insurerCollected as insurerCollectedFor,
  insurerOutstanding as insurerOutstandingFor,
} from '../../../public/billing-math';
import {
  Box,
  Pagination,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  Grid,
  IconButton,
  InputAdornment,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import PaymentIcon from '@mui/icons-material/Payment';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import HealthAndSafetyIcon from '@mui/icons-material/HealthAndSafety';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import PendingIcon from '@mui/icons-material/Pending';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import FileDownloadIcon from '@mui/icons-material/FileDownload';
import SearchIcon from '@mui/icons-material/Search';
import ClearIcon from '@mui/icons-material/Clear';
import DoneAllIcon from '@mui/icons-material/DoneAll';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import TodayIcon from '@mui/icons-material/Today';
import DateRangeIcon from '@mui/icons-material/DateRange';
import { format, parseISO, isValid } from 'date-fns';
import { useLocation, useNavigate } from 'react-router-dom';
import MonthlyBreakdown from './MonthlyBreakdown';
import PeriodBilling, { localDay, currentMonthRange } from './PeriodBilling';
import PendingBilling from './PendingBilling';
import { motion } from 'framer-motion';
import { gradients, animations, colors } from '../../theme';
import {
  getAllBillingItemsAsync,
  getInsuranceClaimSummaryAsync,
  updateBillingStatus,
} from '../../services/database';
import { useDataSync } from '../../hooks/useDataSync';
import { useAuth } from '../../contexts/AuthContext';
import ConfirmDialog from '../Common/ConfirmDialog';
import EmptyState from '../Common/EmptyState';
import DateField from '../Common/DateField';
import PatientAvatar from '../Common/PatientAvatar';

/**
 * The tabs, by name.
 *
 * Bare indices are what made inserting a tab in Reports a hunt for every
 * `activeTab === 3` that had shifted, and they are how a conditional block ends
 * up rendering under the wrong heading. Named from the start here.
 */
const TAB = {
  TODAY: 0,
  THIS_MONTH: 1,
  PENDING: 2,
  ALL: 3,
  MONTHLY: 4,
};

/** Tabs another screen can ask for by name, via navigate('/billing', { state }). */
const TAB_BY_NAME = {
  today: TAB.TODAY,
  month: TAB.THIS_MONTH,
  pending: TAB.PENDING,
  all: TAB.ALL,
  monthly: TAB.MONTHLY,
};

const containerVariants = animations.container;
const itemVariants = animations.item;
// Panels revealed by a tab click mount after the page's entrance animation
// has run, so they must animate themselves in. See theme.js.
const itemOnMount = animations.itemOnMount;

// No module-level 'today'. It was computed once when the module loaded, so a
// clinic that leaves DentCare open overnight exported a file named for
// yesterday. localDay() is read at the moment it is needed.

function fmtDate(s) {
  if (!s) return '—';
  try {
    const d = parseISO(s);
    return isValid(d) ? format(d, 'dd/MM/yyyy') : s;
  } catch {
    return s;
  }
}

function fmtAmt(v) {
  return `${currencySymbol()}${parseFloat(v || 0).toFixed(2)}`;
}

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

function itemIsOverdue(item) {
  if (item.status === 'paid') return false;
  const charged = item.service_date || (item.created_at || '').split('T')[0];
  return Boolean(charged) && charged < overdueCutoff();
}

function exportCSV(rows) {
  const headers = [
    'Patient',
    'Code',
    'Description',
    'Category',
    'Date',
    'Amount',
    'Discount',
    'Billed to insurance',
    'Billed to patient',
    'Patient paid',
    'Insurance paid',
    'Remaining from patient',
    'Remaining from insurance',
    'Status',
  ];
  const lines = rows.map((r) => [
    r.patient_name || '',
    r.patient_code || '',
    r.description || '',
    r.category || '',
    r.service_date || '',
    parseFloat(r.amount || 0).toFixed(2),
    parseFloat(r.discount || 0).toFixed(2),
    parseFloat(r.insurance_portion || 0).toFixed(2),
    parseFloat(r.patient_portion || 0).toFixed(2),
    collectedFor(r).toFixed(2),
    insurerCollectedFor(r).toFixed(2),
    outstandingFor(r).toFixed(2),
    insurerOutstandingFor(r).toFixed(2),
    r.status || '',
  ]);

  downloadCsv(`billing-export-${localDay()}.csv`, headers, lines);
}

function SummaryCards({ items, claimSummary = { count: 0, outstanding: 0 } }) {
  // One shared definition — see public/billing-math.js.
  const totalBilled = sumBilled(items);
  // Everything actually received, patient money and insurer money together.
  // sumCollected alone counts only the patient's side, so on an insured charge
  // this card reported less than the clinic had really taken.
  const totalCollected = sumCollected(items) + sumInsurerCollected(items);
  const outstanding = sumOutstanding(items);
  const overdueCount = items.filter(itemIsOverdue).length;

  // Flat rather than gradient, matching the Dashboard: these are the largest
  // blocks of colour on the screen and they are read, not admired.
  const cards = [
    {
      title: 'Total Billed',
      value: fmtAmt(totalBilled),
      icon: <ReceiptLongIcon />,
      tone: 'primary.main',
    },
    {
      title: 'Collected',
      value: fmtAmt(totalCollected),
      icon: <TrendingUpIcon />,
      tone: 'success.main',
    },
    {
      title: 'Outstanding',
      value: fmtAmt(outstanding),
      icon: <PendingIcon />,
      tone: 'warning.main',
    },
    {
      title: 'Overdue Items',
      value: overdueCount,
      icon: <WarningAmberIcon />,
      tone: overdueCount > 0 ? 'error.main' : colors.neutral[500],
    },
    {
      // Money an insurer owes is money outstanding, but it is chased in a
      // completely different way from money a patient owes, so it gets its
      // own figure rather than being folded into Outstanding.
      title: 'Awaiting Insurers',
      value: fmtAmt(claimSummary.outstanding),
      subtitle: `${claimSummary.count} claim${claimSummary.count === 1 ? '' : 's'}`,
      icon: <HealthAndSafetyIcon />,
      tone: claimSummary.count > 0 ? 'info.main' : colors.neutral[500],
    },
  ];

  return (
    <Grid container spacing={2.5} sx={{ mb: 3 }}>
      {cards.map((c) => (
        <Grid key={c.title} size={{ xs: 12, sm: 6, md: 2.4 }}>
          <Card sx={{ borderRadius: 3, bgcolor: c.tone, color: 'white', border: 'none' }}>
            <CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
              <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                <Box>
                  <Typography
                    variant="body2"
                    sx={{ opacity: 0.9, fontWeight: 500, mb: 0.5, fontSize: 12 }}
                  >
                    {c.title}
                  </Typography>
                  <Typography variant="h5" fontWeight={700}>
                    {c.value}
                  </Typography>
                  {c.subtitle && (
                    <Typography variant="caption" sx={{ opacity: 0.85 }}>
                      {c.subtitle}
                    </Typography>
                  )}
                </Box>
                <Box
                  sx={{
                    width: 38,
                    height: 38,
                    borderRadius: 2,
                    bgcolor: 'rgba(255,255,255,0.2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {c.icon}
                </Box>
              </Stack>
            </CardContent>
          </Card>
        </Grid>
      ))}
    </Grid>
  );
}

function GlobalBilling() {
  // One shared definition — see src/theme/statusTokens.js.
  const getStatusStyles = useStatusStyles().billing;

  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const canManageBilling = hasPermission('manage_billing');

  // Today first, because that is what the desk is looking at most of the time —
  // unless another screen asked for a particular tab. The Dashboard's Pending
  // Payments card does: without that it landed on today's takings, which cannot
  // answer the question the card just raised.
  const location = useLocation();
  const [tab, setTab] = useState(() => TAB_BY_NAME[location.state?.tab] ?? TAB.TODAY);
  // Computed once per mount rather than per render, so the range cannot shift
  // underneath a comparison mid-render. A clinic open past midnight sees the
  // day roll over on its next visit to the screen, which is the same behaviour
  // as every other date on the dashboard.
  const today = useMemo(() => localDay(), []);
  const thisMonth = useMemo(() => currentMonthRange(), []);
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  // The table rendered every filtered row. After a couple of years of
  // billing that is thousands of DOM nodes on a screen people leave open all
  // day, so it pages like the patient list does.
  const [page, setPage] = useState(1);
  const ROWS_PER_PAGE = 50;
  const [sortBy, setSortBy] = useState('date');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);

  const [paymentOpen, setPaymentOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState('');

  const [claimSummary, setClaimSummary] = useState({ count: 0, outstanding: 0 });

  const loadData = useCallback(async () => {
    const [data, claims] = await Promise.all([
      getAllBillingItemsAsync(),
      getInsuranceClaimSummaryAsync(),
    ]);
    setItems(data || []);
    setClaimSummary(claims || { count: 0, outstanding: 0 });
    setSelectedIds(new Set());
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);
  useDataSync(loadData);

  const filtered = useMemo(() => {
    let rows = items;

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      rows = rows.filter(
        (r) =>
          (r.patient_name || '').toLowerCase().includes(q) ||
          (r.description || '').toLowerCase().includes(q) ||
          (r.category || '').toLowerCase().includes(q) ||
          (r.patient_code || '').toLowerCase().includes(q)
      );
    }

    if (statusFilter !== 'all') {
      if (statusFilter === 'overdue') {
        rows = rows.filter(itemIsOverdue);
      } else if (statusFilter === 'pending') {
        rows = rows.filter((r) => r.status !== 'paid');
      } else {
        rows = rows.filter((r) => r.status === statusFilter);
      }
    }

    if (dateFrom)
      rows = rows.filter((r) => (r.service_date || r.created_at?.slice(0, 10)) >= dateFrom);
    if (dateTo) rows = rows.filter((r) => (r.service_date || r.created_at?.slice(0, 10)) <= dateTo);

    return [...rows].sort((a, b) => {
      switch (sortBy) {
        case 'amount':
          return parseFloat(b.amount || 0) - parseFloat(a.amount || 0);
        case 'patient':
          return (a.patient_name || '').localeCompare(b.patient_name || '');
        case 'status':
          return (a.status || '').localeCompare(b.status || '');
        default:
          return (b.service_date || b.created_at || '').localeCompare(
            a.service_date || a.created_at || ''
          );
      }
    });
  }, [items, search, statusFilter, dateFrom, dateTo, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ROWS_PER_PAGE));
  const pageRows = filtered.slice((page - 1) * ROWS_PER_PAGE, page * ROWS_PER_PAGE);

  // A filter change can leave you past the end of the new result set.
  useEffect(() => {
    if (page > totalPages) setPage(1);
  }, [page, totalPages]);

  const overdueInFiltered = filtered.filter(itemIsOverdue).length;
  const allSelected = filtered.length > 0 && filtered.every((r) => selectedIds.has(r.id));
  const someSelected = selectedIds.size > 0;

  const toggleSelect = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((r) => r.id)));
    }
  };

  const handleBulkMarkPaid = () => {
    filtered
      .filter((r) => selectedIds.has(r.id))
      .forEach((r) => {
        const remaining = outstandingFor(r);
        // The database clamps and derives the status, so a repeated click
        // cannot post twice.
        if (remaining > 0) updateBillingStatus(r.id, null, remaining);
      });
    setBulkConfirmOpen(false);
    loadData();
  };

  const handleBulkExport = () => {
    const rows = filtered.filter((r) => selectedIds.has(r.id));
    exportCSV(rows);
  };

  const handlePayment = (item) => {
    setSelectedItem(item);
    setPaymentAmount(outstandingFor(item).toFixed(2));
    setPaymentOpen(true);
  };

  const handlePaymentSubmit = async () => {
    if (!selectedItem || !paymentAmount) return;
    await updateBillingStatus(selectedItem.id, null, parseFloat(paymentAmount));
    loadData();
    setPaymentOpen(false);
    setSelectedItem(null);
    setPaymentAmount('');
  };

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setDateFrom('');
    setDateTo('');
  };

  const hasActiveFilters = search || statusFilter !== 'all' || dateFrom || dateTo;

  return (
    <motion.div variants={containerVariants} initial="hidden" animate="visible">
      {/* Header */}
      <motion.div variants={animations.header}>
        <Paper
          elevation={0}
          sx={{
            p: 3,
            mb: 3,
            borderRadius: 4,
            background: '#059669',
            color: 'white',
            position: 'relative',
            overflow: 'hidden',
            '&::before': {
              content: '""',
              position: 'absolute',
              inset: 0,
              background:
                'radial-gradient(circle at 30% 50%, rgba(255,255,255,0.15) 0%, transparent 50%)',
              pointerEvents: 'none',
            },
          }}
        >
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            sx={{ position: 'relative', zIndex: 1 }}
          >
            <Stack direction="row" spacing={2} alignItems="center">
              <Box
                sx={{
                  width: 52,
                  height: 52,
                  borderRadius: 3,
                  background: 'rgba(255,255,255,0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <PaymentIcon sx={{ fontSize: 28 }} />
              </Box>
              <Box>
                <Typography variant="h4" fontWeight={800} sx={{ letterSpacing: '-0.02em' }}>
                  Billing
                </Typography>
                <Typography variant="body2" sx={{ opacity: 0.9 }}>
                  Manage all patient billing and payments
                </Typography>
              </Box>
            </Stack>
            <Button
              variant="contained"
              startIcon={<FileDownloadIcon />}
              onClick={() => exportCSV(filtered)}
              sx={{
                bgcolor: 'rgba(255,255,255,0.2)',
                backdropFilter: 'blur(4px)',
                '&:hover': { bgcolor: 'rgba(255,255,255,0.3)' },
                boxShadow: 'none',
              }}
            >
              Export CSV
            </Button>
          </Stack>
        </Paper>
      </motion.div>

      {/* Tab switcher */}
      <motion.div variants={itemVariants}>
        <Card sx={{ mb: 3, borderRadius: 3 }}>
          <Tabs
            value={tab}
            onChange={(_, v) => setTab(v)}
            sx={{ px: 2, borderBottom: '1px solid', borderColor: 'divider', minHeight: 48 }}
          >
            <Tab
              icon={<TodayIcon sx={{ fontSize: 18 }} />}
              label="Today"
              iconPosition="start"
              sx={{ minHeight: 48, fontSize: 13 }}
            />
            <Tab
              icon={<DateRangeIcon sx={{ fontSize: 18 }} />}
              label="This Month"
              iconPosition="start"
              sx={{ minHeight: 48, fontSize: 13 }}
            />
            <Tab
              icon={<PendingIcon sx={{ fontSize: 18 }} />}
              label="Pending"
              iconPosition="start"
              sx={{ minHeight: 48, fontSize: 13 }}
            />
            <Tab
              icon={<ReceiptLongIcon sx={{ fontSize: 18 }} />}
              label="All Transactions"
              iconPosition="start"
              sx={{ minHeight: 48, fontSize: 13 }}
            />
            <Tab
              icon={<CalendarMonthIcon sx={{ fontSize: 18 }} />}
              label="Monthly Breakdown"
              iconPosition="start"
              sx={{ minHeight: 48, fontSize: 13 }}
            />
          </Tabs>
        </Card>
      </motion.div>

      {/* Today, and this month. Same view, different range — see
          PeriodBilling for why they are one component. */}
      {tab === TAB.TODAY && (
        <motion.div {...itemOnMount}>
          <PeriodBilling
            items={items}
            start={today}
            end={today}
            label="Today"
            emptyHint="No money has come in and nothing has been charged yet today. It will appear here as the day goes on."
          />
        </motion.div>
      )}

      {tab === TAB.THIS_MONTH && (
        <motion.div {...itemOnMount}>
          <PeriodBilling
            items={items}
            start={thisMonth.start}
            end={thisMonth.end}
            label="This month"
            emptyHint="Nothing has been charged or received so far this month."
          />
        </motion.div>
      )}

      {/* Everything still owed, whoever owes it. Where the Dashboard's Pending
          Payments card lands. */}
      {tab === TAB.PENDING && (
        <motion.div {...itemOnMount}>
          <PendingBilling items={items} />
        </motion.div>
      )}

      {/* Monthly breakdown tab */}
      {tab === TAB.MONTHLY && (
        <motion.div {...itemOnMount}>
          <MonthlyBreakdown items={items} />
        </motion.div>
      )}

      {/* All transactions tab */}
      {
        tab === TAB.ALL && (
          <>
            {/* Summary cards */}
            <motion.div {...itemOnMount}>
              <SummaryCards items={items} claimSummary={claimSummary} />
            </motion.div>

            {/* Filters */}
            <motion.div {...itemOnMount}>
              <Card sx={{ mb: 2, borderRadius: 3 }}>
                <CardContent sx={{ py: 2 }}>
                  <Stack spacing={2}>
                    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems="center">
                      <TextField
                        size="small"
                        placeholder="Search patient, description, category…"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        sx={{ flex: 1, minWidth: 200 }}
                        InputProps={{
                          startAdornment: (
                            <InputAdornment position="start">
                              <SearchIcon sx={{ fontSize: 18, color: 'text.secondary' }} />
                            </InputAdornment>
                          ),
                          endAdornment: search && (
                            <InputAdornment position="end">
                              <IconButton
                                size="small"
                                onClick={() => setSearch('')}
                                aria-label="Clear search"
                              >
                                <ClearIcon sx={{ fontSize: 16 }} />
                              </IconButton>
                            </InputAdornment>
                          ),
                        }}
                      />
                      <FormControl size="small" sx={{ minWidth: 140 }}>
                        <InputLabel>Status</InputLabel>
                        <Select
                          value={statusFilter}
                          label="Status"
                          onChange={(e) => setStatusFilter(e.target.value)}
                        >
                          <MenuItem value="all">All</MenuItem>
                          <MenuItem value="unpaid">Unpaid</MenuItem>
                          <MenuItem value="partial">Partial</MenuItem>
                          <MenuItem value="paid">Paid</MenuItem>
                          <MenuItem value="pending">Pending (any)</MenuItem>
                          <MenuItem value="overdue">Overdue</MenuItem>
                        </Select>
                      </FormControl>
                      <FormControl size="small" sx={{ minWidth: 150 }}>
                        <InputLabel>Sort By</InputLabel>
                        <Select
                          value={sortBy}
                          label="Sort By"
                          onChange={(e) => setSortBy(e.target.value)}
                        >
                          <MenuItem value="date">Date (newest)</MenuItem>
                          <MenuItem value="amount">Amount (highest)</MenuItem>
                          <MenuItem value="patient">Patient name</MenuItem>
                          <MenuItem value="status">Status</MenuItem>
                        </Select>
                      </FormControl>
                    </Stack>

                    <Stack direction="row" spacing={2} alignItems="center">
                      <DateField
                        size="small"
                        label="From"
                        value={dateFrom}
                        onChange={(e) => setDateFrom(e.target.value)}
                        InputLabelProps={{ shrink: true }}
                        sx={{ width: 160 }}
                      />
                      <DateField
                        size="small"
                        label="To"
                        value={dateTo}
                        onChange={(e) => setDateTo(e.target.value)}
                        InputLabelProps={{ shrink: true }}
                        sx={{ width: 160 }}
                      />
                      {hasActiveFilters && (
                        <Button
                          size="small"
                          onClick={clearFilters}
                          startIcon={<ClearIcon sx={{ fontSize: 14 }} />}
                        >
                          Clear filters
                        </Button>
                      )}
                      <Stack direction="row" spacing={1} sx={{ ml: 'auto' }} alignItems="center">
                        {overdueInFiltered > 0 && (
                          <Chip
                            icon={<WarningAmberIcon sx={{ fontSize: 14 }} />}
                            label={`${overdueInFiltered} overdue`}
                            size="small"
                            sx={{ bgcolor: 'error.soft', color: 'error.dark', fontWeight: 600 }}
                          />
                        )}
                        <Chip
                          label={`${filtered.length} of ${items.length} items`}
                          size="small"
                          sx={{ fontWeight: 500 }}
                        />
                      </Stack>
                    </Stack>
                  </Stack>
                </CardContent>
              </Card>
            </motion.div>

            {/* Bulk action bar */}
            <Collapse in={someSelected}>
              <Card
                sx={{
                  mb: 2,
                  borderRadius: 3,
                  background: '#4F46E5',
                  color: 'white',
                }}
              >
                <CardContent sx={{ py: 1.5 }}>
                  <Stack direction="row" spacing={2} alignItems="center">
                    <Typography variant="body2" fontWeight={600} sx={{ color: 'white' }}>
                      {selectedIds.size} selected
                    </Typography>
                    <Divider
                      orientation="vertical"
                      flexItem
                      sx={{ bgcolor: 'rgba(255,255,255,0.3)' }}
                    />
                    {canManageBilling && (
                      <Button
                        size="small"
                        startIcon={<DoneAllIcon />}
                        onClick={() => setBulkConfirmOpen(true)}
                        sx={{
                          color: 'white',
                          borderColor: 'rgba(255,255,255,0.5)',
                          '&:hover': { bgcolor: 'rgba(255,255,255,0.1)' },
                        }}
                        variant="outlined"
                      >
                        Mark Paid
                      </Button>
                    )}
                    <Button
                      size="small"
                      startIcon={<FileDownloadIcon />}
                      onClick={handleBulkExport}
                      sx={{
                        color: 'white',
                        borderColor: 'rgba(255,255,255,0.5)',
                        '&:hover': { bgcolor: 'rgba(255,255,255,0.1)' },
                      }}
                      variant="outlined"
                    >
                      Export Selected
                    </Button>
                    <Button
                      size="small"
                      startIcon={<ClearIcon />}
                      onClick={() => setSelectedIds(new Set())}
                      sx={{ color: 'rgba(255,255,255,0.8)', ml: 'auto !important' }}
                    >
                      Clear
                    </Button>
                  </Stack>
                </CardContent>
              </Card>
            </Collapse>

            {/* Table */}
            <motion.div {...itemOnMount}>
              <Card sx={{ borderRadius: 3, overflow: 'hidden' }}>
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow sx={{ bgcolor: 'background.default' }}>
                        <TableCell padding="checkbox">
                          <Checkbox
                            size="small"
                            checked={allSelected}
                            indeterminate={someSelected && !allSelected}
                            onChange={toggleAll}
                          />
                        </TableCell>
                        <TableCell
                          sx={{
                            fontWeight: 700,
                            fontSize: 11,
                            color: 'text.secondary',
                            textTransform: 'uppercase',
                          }}
                        >
                          Patient
                        </TableCell>
                        <TableCell
                          sx={{
                            fontWeight: 700,
                            fontSize: 11,
                            color: 'text.secondary',
                            textTransform: 'uppercase',
                          }}
                        >
                          Description
                        </TableCell>
                        <TableCell
                          sx={{
                            fontWeight: 700,
                            fontSize: 11,
                            color: 'text.secondary',
                            textTransform: 'uppercase',
                          }}
                        >
                          Service Date
                        </TableCell>
                        <TableCell
                          align="right"
                          sx={{
                            fontWeight: 700,
                            fontSize: 11,
                            color: 'text.secondary',
                            textTransform: 'uppercase',
                          }}
                        >
                          Amount
                        </TableCell>
                        <TableCell
                          align="right"
                          sx={{
                            fontWeight: 700,
                            fontSize: 11,
                            color: 'text.secondary',
                            textTransform: 'uppercase',
                          }}
                        >
                          Patient paid
                        </TableCell>
                        <TableCell
                          align="right"
                          sx={{
                            fontWeight: 700,
                            fontSize: 11,
                            color: 'text.secondary',
                            textTransform: 'uppercase',
                          }}
                        >
                          Insurance paid
                        </TableCell>
                        <TableCell
                          align="right"
                          sx={{
                            fontWeight: 700,
                            fontSize: 11,
                            color: 'text.secondary',
                            textTransform: 'uppercase',
                          }}
                        >
                          Remaining
                        </TableCell>
                        <TableCell
                          sx={{
                            fontWeight: 700,
                            fontSize: 11,
                            color: 'text.secondary',
                            textTransform: 'uppercase',
                          }}
                        >
                          Status
                        </TableCell>
                        <TableCell
                          align="center"
                          sx={{
                            fontWeight: 700,
                            fontSize: 11,
                            color: 'text.secondary',
                            textTransform: 'uppercase',
                          }}
                        >
                          Action
                        </TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {filtered.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={11} sx={{ borderBottom: 'none' }}>
                            {/* Two different situations, and they used to read
                                the same: a filter that matches nothing is a
                                dead end to back out of, while an empty ledger
                                is a clinic that has not billed anything yet. */}
                            <EmptyState
                              type="billing"
                              title={
                                hasActiveFilters
                                  ? 'Nothing matches those filters'
                                  : 'No charges yet'
                              }
                              description={
                                hasActiveFilters
                                  ? 'Try a wider date range, or clear the filters to see everything.'
                                  : 'Charges raised against any patient will appear here.'
                              }
                              actionLabel={hasActiveFilters ? 'Clear filters' : undefined}
                              onAction={hasActiveFilters ? clearFilters : undefined}
                            />
                          </TableCell>
                        </TableRow>
                      ) : (
                        pageRows.map((item) => {
                          const overdue = itemIsOverdue(item);
                          const styles = getStatusStyles(item.status, overdue);
                          const label = overdue ? 'overdue' : item.status;
                          const remaining = outstandingFor(item);

                          return (
                            <TableRow
                              key={item.id}
                              hover
                              selected={selectedIds.has(item.id)}
                              sx={{
                                borderLeft: overdue ? '3px solid #DC2626' : '3px solid transparent',
                                bgcolor: selectedIds.has(item.id) ? '#EEF2FF' : undefined,
                                '&:hover': {
                                  bgcolor: selectedIds.has(item.id) ? '#EEF2FF' : 'action.hover',
                                },
                              }}
                            >
                              <TableCell padding="checkbox">
                                <Checkbox
                                  size="small"
                                  checked={selectedIds.has(item.id)}
                                  onChange={() => toggleSelect(item.id)}
                                />
                              </TableCell>
                              <TableCell>
                                <Stack direction="row" spacing={1} alignItems="center">
                                  <PatientAvatar size={28} iconSize={16} />
                                  <Box>
                                    <Button
                                      size="small"
                                      sx={{
                                        textTransform: 'none',
                                        p: 0,
                                        minWidth: 0,
                                        fontWeight: 600,
                                        fontSize: 12,
                                        display: 'block',
                                      }}
                                      onClick={() =>
                                        navigate(`/patients/${item.patient_id}`, {
                                          state: { tab: 'billing' },
                                        })
                                      }
                                    >
                                      {item.patient_name || `#${item.patient_id}`}
                                    </Button>
                                    {item.patient_code && (
                                      <Typography variant="caption" color="text.secondary">
                                        {item.patient_code}
                                      </Typography>
                                    )}
                                  </Box>
                                </Stack>
                              </TableCell>
                              <TableCell>
                                <Typography variant="body2" sx={{ fontWeight: 500 }}>
                                  {item.description}
                                </Typography>
                                {item.category && (
                                  <Chip
                                    label={item.category}
                                    size="small"
                                    sx={{
                                      mt: 0.25,
                                      height: 16,
                                      fontSize: 9,
                                      bgcolor: 'action.hover',
                                    }}
                                  />
                                )}
                                {item.notes && (
                                  <Typography
                                    variant="caption"
                                    color="text.secondary"
                                    display="block"
                                    sx={{ fontStyle: 'italic', mt: 0.25 }}
                                  >
                                    {item.notes}
                                  </Typography>
                                )}
                              </TableCell>
                              <TableCell>
                                <Typography
                                  variant="body2"
                                  sx={{
                                    color: overdue ? '#DC2626' : 'text.primary',
                                    fontWeight: overdue ? 600 : 400,
                                  }}
                                >
                                  {fmtDate(item.service_date || item.created_at)}
                                </Typography>
                              </TableCell>
                              <TableCell align="right">
                                <Typography variant="body2" fontWeight={700}>
                                  {fmtAmt(item.amount)}
                                </Typography>
                                {parseFloat(item.discount || 0) > 0 && (
                                  <Typography variant="caption" color="text.secondary">
                                    -{fmtAmt(item.discount)}
                                  </Typography>
                                )}
                              </TableCell>
                              <TableCell align="right">
                                <Typography
                                  variant="body2"
                                  sx={{ color: 'success.dark', fontWeight: 500 }}
                                >
                                  {fmtAmt(collectedFor(item))}
                                </Typography>
                              </TableCell>
                              <TableCell align="right">
                                {item.insurance_portion > 0 ? (
                                  <>
                                    <Typography
                                      variant="body2"
                                      sx={{ color: 'primary.main', fontWeight: 500 }}
                                    >
                                      {fmtAmt(insurerCollectedFor(item))}
                                    </Typography>
                                    {insurerOutstandingFor(item) > 0 && (
                                      <Typography variant="caption" color="text.secondary">
                                        {fmtAmt(insurerOutstandingFor(item))} due
                                      </Typography>
                                    )}
                                  </>
                                ) : (
                                  <Typography variant="body2" color="text.disabled">
                                    &mdash;
                                  </Typography>
                                )}
                              </TableCell>
                              <TableCell align="right">
                                <Typography
                                  variant="body2"
                                  sx={{
                                    color: remaining > 0 ? '#dc2626' : '#059669',
                                    fontWeight: 600,
                                  }}
                                >
                                  {fmtAmt(remaining)}
                                </Typography>
                              </TableCell>
                              <TableCell>
                                <Chip
                                  label={label}
                                  size="small"
                                  sx={{
                                    fontWeight: 600,
                                    fontSize: 10,
                                    height: 22,
                                    bgcolor: styles.bg,
                                    color: styles.color,
                                  }}
                                />
                              </TableCell>
                              <TableCell align="center">
                                {item.status !== 'paid' ? (
                                  canManageBilling ? (
                                    <Tooltip title="Record payment">
                                      <IconButton
                                        size="small"
                                        onClick={() => handlePayment(item)}
                                        sx={{
                                          bgcolor: 'success.soft',
                                          color: 'success.dark',
                                          '&:hover': { bgcolor: 'success.softBorder' },
                                        }}
                                      >
                                        <CheckCircleIcon sx={{ fontSize: 16 }} />
                                      </IconButton>
                                    </Tooltip>
                                  ) : (
                                    <Typography variant="caption" color="text.disabled">
                                      —
                                    </Typography>
                                  )
                                ) : (
                                  <CheckCircleIcon sx={{ fontSize: 18, color: 'success.dark' }} />
                                )}
                              </TableCell>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </TableContainer>
                {totalPages > 1 && (
                  <Box
                    sx={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      px: 2,
                      py: 1.5,
                      borderTop: 1,
                      borderColor: 'divider',
                    }}
                  >
                    <Typography variant="caption" color="text.secondary">
                      Showing {(page - 1) * ROWS_PER_PAGE + 1}&ndash;
                      {Math.min(page * ROWS_PER_PAGE, filtered.length)} of {filtered.length}
                    </Typography>
                    <Pagination
                      count={totalPages}
                      page={page}
                      onChange={(event, value) => setPage(value)}
                      size="small"
                      shape="rounded"
                    />
                  </Box>
                )}
              </Card>
            </motion.div>

            {/* Payment dialog */}
            <Dialog
              open={paymentOpen}
              onClose={() => setPaymentOpen(false)}
              PaperProps={{ sx: { borderRadius: 3 } }}
            >
              <DialogTitle sx={{ fontWeight: 700 }}>Record Payment</DialogTitle>
              <DialogContent>
                <Stack spacing={2.5} sx={{ mt: 1, minWidth: 320 }}>
                  <Box sx={{ p: 2, bgcolor: 'background.default', borderRadius: 2 }}>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
                      Patient
                    </Typography>
                    <Typography variant="subtitle1" fontWeight={600}>
                      {selectedItem?.patient_name}
                    </Typography>
                    {selectedItem?.description && (
                      <Typography variant="body2" color="text.secondary">
                        {selectedItem.description}
                      </Typography>
                    )}
                  </Box>
                  <Stack direction="row" spacing={2}>
                    <Box sx={{ p: 2, bgcolor: 'action.hover', borderRadius: 2, flex: 1 }}>
                      <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
                        Total
                      </Typography>
                      <Typography variant="h6" fontWeight={600}>
                        {fmtAmt(selectedItem?.amount)}
                      </Typography>
                    </Box>
                    {parseFloat(selectedItem?.paid_amount || 0) > 0 && (
                      <Box sx={{ p: 2, bgcolor: 'success.soft', borderRadius: 2, flex: 1 }}>
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
                          Already Paid
                        </Typography>
                        <Typography variant="h6" fontWeight={600} color="#059669">
                          {fmtAmt(selectedItem?.paid_amount)}
                        </Typography>
                      </Box>
                    )}
                  </Stack>
                  {parseFloat(selectedItem?.insurance_portion || 0) > 0 && (
                    <Stack direction="row" spacing={2}>
                      <Box sx={{ p: 2, bgcolor: 'primary.soft', borderRadius: 2, flex: 1 }}>
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
                          Insurance
                        </Typography>
                        <Typography variant="h6" fontWeight={600} color="#4F46E5">
                          {fmtAmt(selectedItem?.insurance_portion)}
                        </Typography>
                      </Box>
                      <Box sx={{ p: 2, bgcolor: 'success.soft', borderRadius: 2, flex: 1 }}>
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
                          Patient Portion
                        </Typography>
                        <Typography variant="h6" fontWeight={600} color="#059669">
                          {fmtAmt(selectedItem?.patient_portion)}
                        </Typography>
                      </Box>
                    </Stack>
                  )}
                  <Box sx={{ p: 2, bgcolor: 'warning.softBorder', borderRadius: 2 }}>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
                      Remaining Balance
                    </Typography>
                    <Typography variant="h5" fontWeight={700} color="#b45309">
                      {fmtAmt(
                        Math.max(
                          0,
                          parseFloat(selectedItem?.amount || 0) -
                            parseFloat(selectedItem?.paid_amount || 0)
                        )
                      )}
                    </Typography>
                  </Box>
                  <TextField
                    label="Payment Amount"
                    type="number"
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(e.target.value)}
                    fullWidth
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start">{currencySymbol()}</InputAdornment>
                      ),
                    }}
                  />
                </Stack>
              </DialogContent>
              <DialogActions sx={{ px: 3, pb: 3 }}>
                <Button onClick={() => setPaymentOpen(false)}>Cancel</Button>
                <Button
                  variant="contained"
                  onClick={handlePaymentSubmit}
                  disabled={!paymentAmount || parseFloat(paymentAmount) <= 0}
                  sx={{
                    background: gradients.secondary,
                    '&:hover': { background: gradients.secondary },
                  }}
                >
                  Record Payment
                </Button>
              </DialogActions>
            </Dialog>

            {/* Bulk mark paid confirm */}
            <ConfirmDialog
              open={bulkConfirmOpen}
              onClose={() => setBulkConfirmOpen(false)}
              onConfirm={handleBulkMarkPaid}
              title="Mark Selected as Paid"
              message={`Mark ${selectedIds.size} item(s) as fully paid? This will record the remaining balance as paid for each selected unpaid item.`}
              confirmText="Mark Paid"
              variant="warning"
            />
          </>
        ) /* end tab === TAB.ALL */
      }
    </motion.div>
  );
}

export default GlobalBilling;
