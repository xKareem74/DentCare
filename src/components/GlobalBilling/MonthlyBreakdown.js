import React, { useMemo, useState } from 'react';
import { formatCurrency } from '../../utils/currency';
import { downloadCsv } from '../../utils/csv';
import {
  outstanding as outstandingFor,
  totalBilled as sumBilled,
  totalCollected as sumCollected,
  totalOutstanding as sumOutstanding,
  totalInsurerCollected as sumInsurerCollected,
  totalInsurerOutstanding as sumInsurerOutstanding,
  round2,
} from '../../../public/billing-math';
import { useStatusStyles } from '../../theme/statusTokens';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Collapse,
  Grid,
  IconButton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import FileDownloadIcon from '@mui/icons-material/FileDownload';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import { format, parseISO, isValid } from 'date-fns';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';

// ─── helpers ────────────────────────────────────────────────────────────────

function fmtAmt(v) {
  return `${formatCurrency(parseFloat(v || 0))}`;
}

function fmtDate(s) {
  if (!s) return '—';
  try {
    const d = parseISO(s);
    return isValid(d) ? format(d, 'dd/MM/yyyy') : s;
  } catch {
    return s;
  }
}

function itemDate(item) {
  return item.service_date || (item.created_at ? item.created_at.slice(0, 10) : null);
}

function exportMonthCSV(monthLabel, rows) {
  const headers = [
    'Patient',
    'Description',
    'Category',
    'Date',
    'Amount',
    'Paid',
    'Remaining',
    'Status',
  ];
  const lines = rows.map((r) => [
    r.patient_name || '',
    r.description || '',
    r.category || '',
    r.service_date || '',
    parseFloat(r.amount || 0).toFixed(2),
    parseFloat(r.paid_amount || 0).toFixed(2),
    outstandingFor(r).toFixed(2),
    r.status || '',
  ]);

  downloadCsv(`billing-${monthLabel.replace(' ', '-')}.csv`, headers, lines);
}

// ─── grouped bar chart ───────────────────────────────────────────────────────

function MonthlyChart({ months }) {
  const visible = months.slice(0, 12).reverse();
  const maxVal = Math.max(...visible.map((m) => Math.max(m.billed, m.collected)), 1);

  return (
    <Card sx={{ borderRadius: 3, mb: 3 }}>
      <CardContent sx={{ p: 0 }}>
        <Box sx={{ p: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Box>
              <Typography variant="subtitle1" fontWeight={700}>
                Revenue vs Collections
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Last 12 months
              </Typography>
            </Box>
            <Stack direction="row" spacing={2}>
              <Stack direction="row" spacing={0.75} alignItems="center">
                <Box sx={{ width: 12, height: 12, borderRadius: 1, bgcolor: 'primary.main' }} />
                <Typography variant="caption" color="text.secondary">
                  Billed
                </Typography>
              </Stack>
              <Stack direction="row" spacing={0.75} alignItems="center">
                <Box sx={{ width: 12, height: 12, borderRadius: 1, bgcolor: 'success.main' }} />
                <Typography variant="caption" color="text.secondary">
                  Collected
                </Typography>
              </Stack>
            </Stack>
          </Stack>
        </Box>
        <Box sx={{ p: 2.5, overflowX: 'auto' }}>
          <Stack
            direction="row"
            spacing={1}
            alignItems="flex-end"
            sx={{ minWidth: visible.length * 64, height: 140 }}
          >
            {visible.map((m) => {
              const billedH = Math.round((m.billed / maxVal) * 120);
              const collectedH = Math.round((m.collected / maxVal) * 120);
              return (
                <Box
                  key={m.key}
                  sx={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 0.5,
                  }}
                >
                  <Stack direction="row" spacing={0.5} alignItems="flex-end" sx={{ height: 120 }}>
                    <Tooltip title={`Billed: ${fmtAmt(m.billed)}`}>
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: billedH }}
                        transition={{ duration: 0.5, ease: 'easeOut' }}
                        style={{
                          width: 14,
                          backgroundColor: '#4338CA',
                          borderRadius: '3px 3px 0 0',
                          alignSelf: 'flex-end',
                        }}
                      />
                    </Tooltip>
                    <Tooltip title={`Collected: ${fmtAmt(m.collected)}`}>
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: collectedH }}
                        transition={{ duration: 0.5, delay: 0.1, ease: 'easeOut' }}
                        style={{
                          width: 14,
                          backgroundColor: '#059669',
                          borderRadius: '3px 3px 0 0',
                          alignSelf: 'flex-end',
                        }}
                      />
                    </Tooltip>
                  </Stack>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ fontSize: 9, textAlign: 'center', lineHeight: 1.2 }}
                  >
                    {m.shortLabel}
                  </Typography>
                </Box>
              );
            })}
          </Stack>
        </Box>
      </CardContent>
    </Card>
  );
}

// ─── expandable month row ────────────────────────────────────────────────────

function MonthRow({ month, onExport }) {
  // One shared definition — see src/theme/statusTokens.js.
  const getStatusStyles = useStatusStyles().billing;

  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  const rate = month.billed > 0 ? Math.round((month.collected / month.billed) * 100) : 0;
  const rateColor = rate >= 80 ? '#059669' : rate >= 50 ? '#d97706' : '#dc2626';

  return (
    <>
      <TableRow
        hover
        sx={{ cursor: 'pointer', '&:hover': { bgcolor: 'background.default' } }}
        onClick={() => setOpen((s) => !s)}
      >
        <TableCell padding="checkbox">
          <IconButton
            size="small"
            aria-label={open ? 'Hide this month' : 'Show this month'}
            aria-expanded={open}
          >
            {open ? (
              <KeyboardArrowUpIcon sx={{ fontSize: 18 }} />
            ) : (
              <KeyboardArrowDownIcon sx={{ fontSize: 18 }} />
            )}
          </IconButton>
        </TableCell>
        <TableCell>
          <Typography variant="body2" fontWeight={700}>
            {month.label}
          </Typography>
        </TableCell>
        <TableCell align="right">
          <Typography variant="body2" fontWeight={600}>
            {fmtAmt(month.billed)}
          </Typography>
        </TableCell>
        <TableCell align="right">
          <Typography variant="body2" fontWeight={600} sx={{ color: 'success.dark' }}>
            {fmtAmt(month.collected)}
          </Typography>
        </TableCell>
        <TableCell align="right">
          <Typography
            variant="body2"
            fontWeight={600}
            sx={{ color: month.outstanding > 0 ? '#dc2626' : 'text.disabled' }}
          >
            {fmtAmt(month.outstanding)}
          </Typography>
        </TableCell>
        <TableCell align="right">
          {/* Collection rate bar */}
          <Stack spacing={0.5}>
            <Stack direction="row" justifyContent="space-between">
              <Typography variant="caption" sx={{ color: rateColor, fontWeight: 700 }}>
                {rate}%
              </Typography>
            </Stack>
            <Box
              sx={{
                height: 6,
                bgcolor: 'action.hover',
                borderRadius: 3,
                overflow: 'hidden',
                width: 80,
              }}
            >
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${rate}%` }}
                transition={{ duration: 0.5, ease: 'easeOut' }}
                style={{ height: '100%', backgroundColor: rateColor, borderRadius: 3 }}
              />
            </Box>
          </Stack>
        </TableCell>
        <TableCell align="center">
          <Chip
            label={month.items.length}
            size="small"
            sx={{ height: 20, fontSize: 11, fontWeight: 600 }}
          />
        </TableCell>
        <TableCell align="center">
          <Tooltip title="Export month CSV">
            <IconButton
              size="small"
              onClick={(e) => {
                e.stopPropagation();
                onExport(month);
              }}
              sx={{ bgcolor: 'action.hover', '&:hover': { bgcolor: 'divider' } }}
            >
              <FileDownloadIcon sx={{ fontSize: 16 }} />
            </IconButton>
          </Tooltip>
        </TableCell>
      </TableRow>

      {/* Expanded detail */}
      <TableRow>
        <TableCell colSpan={8} sx={{ p: 0, border: 0 }}>
          <Collapse in={open} timeout="auto">
            <Box
              sx={{
                px: 3,
                py: 2,
                bgcolor: 'background.default',
                borderBottom: '1px solid',
                borderColor: 'divider',
              }}
            >
              {month.items.length === 0 ? (
                <Typography variant="body2" color="text.secondary" sx={{ py: 1 }}>
                  No items for this month.
                </Typography>
              ) : (
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 700, fontSize: 11, color: 'text.secondary' }}>
                        Patient
                      </TableCell>
                      <TableCell sx={{ fontWeight: 700, fontSize: 11, color: 'text.secondary' }}>
                        Description
                      </TableCell>
                      <TableCell sx={{ fontWeight: 700, fontSize: 11, color: 'text.secondary' }}>
                        Category
                      </TableCell>
                      <TableCell sx={{ fontWeight: 700, fontSize: 11, color: 'text.secondary' }}>
                        Service Date
                      </TableCell>
                      <TableCell
                        align="right"
                        sx={{ fontWeight: 700, fontSize: 11, color: 'text.secondary' }}
                      >
                        Amount
                      </TableCell>
                      <TableCell
                        align="right"
                        sx={{ fontWeight: 700, fontSize: 11, color: 'text.secondary' }}
                      >
                        Paid
                      </TableCell>
                      <TableCell
                        align="right"
                        sx={{ fontWeight: 700, fontSize: 11, color: 'text.secondary' }}
                      >
                        Remaining
                      </TableCell>
                      <TableCell sx={{ fontWeight: 700, fontSize: 11, color: 'text.secondary' }}>
                        Status
                      </TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {month.items.map((item) => {
                      const remaining = outstandingFor(item);
                      const st = getStatusStyles(item.status);
                      return (
                        <TableRow key={item.id} hover>
                          <TableCell>
                            <Button
                              size="small"
                              sx={{
                                textTransform: 'none',
                                p: 0,
                                minWidth: 0,
                                fontWeight: 600,
                                fontSize: 12,
                              }}
                              onClick={() =>
                                navigate(`/patients/${item.patient_id}`, {
                                  state: { tab: 'billing' },
                                })
                              }
                            >
                              {item.patient_name || `#${item.patient_id}`}
                            </Button>
                          </TableCell>
                          <TableCell>
                            <Typography variant="body2">{item.description}</Typography>
                          </TableCell>
                          <TableCell>
                            {item.category ? (
                              <Chip
                                label={item.category}
                                size="small"
                                sx={{ height: 16, fontSize: 9 }}
                              />
                            ) : (
                              <Typography variant="body2" color="text.disabled">
                                —
                              </Typography>
                            )}
                          </TableCell>
                          <TableCell>
                            <Typography variant="body2">
                              {fmtDate(item.service_date || item.created_at)}
                            </Typography>
                          </TableCell>
                          <TableCell align="right">
                            <Typography variant="body2" fontWeight={600}>
                              {fmtAmt(item.amount)}
                            </Typography>
                          </TableCell>
                          <TableCell align="right">
                            <Typography variant="body2" sx={{ color: 'success.dark' }}>
                              {fmtAmt(item.paid_amount)}
                            </Typography>
                          </TableCell>
                          <TableCell align="right">
                            <Typography
                              variant="body2"
                              sx={{ color: remaining > 0 ? '#dc2626' : '#059669', fontWeight: 600 }}
                            >
                              {fmtAmt(remaining)}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            <Chip
                              label={item.status}
                              size="small"
                              sx={{
                                fontWeight: 600,
                                fontSize: 10,
                                height: 20,
                                bgcolor: st.bg,
                                color: st.color,
                              }}
                            />
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </Box>
          </Collapse>
        </TableCell>
      </TableRow>
    </>
  );
}

// ─── summary stats row ───────────────────────────────────────────────────────

function YearlySummary({ months }) {
  const totalBilled = months.reduce((s, m) => s + m.billed, 0);
  const totalCollected = months.reduce((s, m) => s + m.collected, 0);
  const totalOutstanding = months.reduce((s, m) => s + m.outstanding, 0);
  const insurerOwes = months.reduce((s, m) => s + m.insurerOutstanding, 0);
  const overallRate = totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 100) : 0;

  const stats = [
    { label: 'Total Billed (12mo)', value: fmtAmt(totalBilled), color: 'primary.main' },
    { label: 'Total Collected', value: fmtAmt(totalCollected), color: 'success.main' },
    { label: 'Patients Owe', value: fmtAmt(totalOutstanding), color: 'warning.dark' },
    // Money an insurer owes is chased in a completely different way from money
    // a patient owes — a claim to follow up rather than a person to ring — so
    // it gets its own figure. It had none here at all: this screen added the
    // two debts together under "Outstanding", which is how reception ends up
    // chasing a patient for the insurer's share.
    //
    // Shown only when there is one, so a clinic that takes no insurance is not
    // given a permanent zero to read past.
    ...(insurerOwes > 0
      ? [{ label: 'Insurers Owe', value: fmtAmt(insurerOwes), color: 'primary.main' }]
      : []),
    {
      label: 'Collection Rate',
      value: `${overallRate}%`,
      color: overallRate >= 80 ? 'success.main' : overallRate >= 50 ? 'warning.dark' : 'error.main',
    },
  ];

  return (
    <Grid container spacing={2} sx={{ mb: 3 }}>
      {stats.map((s) => (
        <Grid
          key={s.label}
          size={{ xs: 6, sm: stats.length > 4 ? 4 : 3, md: stats.length > 4 ? 2.4 : 3 }}
        >
          <Card sx={{ borderRadius: 2 }}>
            <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
              <Typography
                variant="caption"
                color="text.secondary"
                fontWeight={600}
                sx={{ textTransform: 'uppercase', letterSpacing: 0.5, fontSize: 10 }}
              >
                {s.label}
              </Typography>
              <Typography variant="h6" fontWeight={700} sx={{ color: s.color, mt: 0.25 }}>
                {s.value}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      ))}
    </Grid>
  );
}

// ─── main component ───────────────────────────────────────────────────────────

function MonthlyBreakdown({ items }) {
  const months = useMemo(() => {
    const map = {};

    items.forEach((item) => {
      const d = itemDate(item);
      if (!d) return;
      const key = d.slice(0, 7); // YYYY-MM
      if (!map[key]) map[key] = [];
      map[key].push(item);
    });

    // Build last 13 months always, even if empty
    const result = [];
    const now = new Date();
    for (let i = 0; i < 13; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const monthItems = map[key] || [];
      // The shared rules, not a seventh copy of the arithmetic.
      //
      // This screen worked the figures out itself and got three things wrong.
      // `billed` summed the raw amount, so a discount was never taken off.
      // `collected` summed paid_amount, which is the patient's money alone —
      // so every penny an insurer paid was missing from the collection rate
      // and from the bars. And `outstanding` subtracted the two, which counted
      // the insurer's share as money the patient still owed.
      //
      // On an insured clinic that made this screen read low on takings and
      // high on debt, every month, with no sign anything was wrong.
      const billed = sumBilled(monthItems);
      const fromPatients = sumCollected(monthItems);
      const fromInsurers = sumInsurerCollected(monthItems);
      const outstanding = sumOutstanding(monthItems);
      const insurerOutstanding = sumInsurerOutstanding(monthItems);

      result.push({
        key,
        label: format(d, 'MMMM yyyy'),
        shortLabel: format(d, 'MMM yy'),
        items: monthItems,
        billed,
        // Everything actually received, whoever it came from.
        collected: round2(fromPatients + fromInsurers),
        fromPatients,
        fromInsurers,
        outstanding,
        insurerOutstanding,
      });
    }

    return result;
  }, [items]);

  const handleExport = (month) => exportMonthCSV(month.label, month.items);

  const handleExportAll = () => {
    const headers = [
      'Month',
      'Patient',
      'Description',
      'Category',
      'Service Date',
      'Amount',
      'Paid',
      'Remaining',
      'Status',
    ];
    const lines = months.flatMap((m) =>
      m.items.map((r) => [
        m.label,
        r.patient_name || '',
        r.description || '',
        r.category || '',
        r.service_date || '',
        parseFloat(r.amount || 0).toFixed(2),
        parseFloat(r.paid_amount || 0).toFixed(2),
        outstandingFor(r).toFixed(2),
        r.status || '',
      ])
    );
    downloadCsv('billing-monthly-breakdown.csv', headers, lines);
  };

  if (items.length === 0) {
    return (
      <Box sx={{ py: 8, textAlign: 'center' }}>
        <ReceiptLongIcon sx={{ fontSize: 56, color: 'divider', mb: 1 }} />
        <Typography color="text.secondary">No billing data yet</Typography>
      </Box>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      {/* 12-month summary stats */}
      <YearlySummary months={months.slice(0, 12)} />

      {/* Grouped bar chart */}
      <MonthlyChart months={months} />

      {/* Month-by-month table */}
      <Card sx={{ borderRadius: 3, overflow: 'hidden' }}>
        <Box sx={{ p: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Box>
              <Typography variant="subtitle1" fontWeight={700}>
                Monthly Breakdown
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Click a row to see individual charges
              </Typography>
            </Box>
            <Button
              size="small"
              startIcon={<FileDownloadIcon sx={{ fontSize: 14 }} />}
              onClick={handleExportAll}
              variant="outlined"
            >
              Export All
            </Button>
          </Stack>
        </Box>
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow sx={{ bgcolor: 'background.default' }}>
                <TableCell width={40} />
                <TableCell
                  sx={{
                    fontWeight: 700,
                    fontSize: 11,
                    color: 'text.secondary',
                    textTransform: 'uppercase',
                  }}
                >
                  Month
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
                  Billed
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
                  Collected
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
                  Outstanding
                </TableCell>
                <TableCell
                  sx={{
                    fontWeight: 700,
                    fontSize: 11,
                    color: 'text.secondary',
                    textTransform: 'uppercase',
                  }}
                >
                  Collection Rate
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
                  Items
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
                  Export
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {months.map((month) => (
                <MonthRow key={month.key} month={month} onExport={handleExport} />
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Card>
    </motion.div>
  );
}

export default MonthlyBreakdown;
