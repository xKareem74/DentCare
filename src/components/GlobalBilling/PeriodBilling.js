/**
 * What happened to the money in one period — today, or this month.
 *
 * Two things happen to money in a clinic and they are not the same thing:
 *
 *   - work is charged for, which creates a debt
 *   - money arrives, which settles one
 *
 * They happen on different days. A patient pays today for a crown fitted last
 * month; a crown fitted today will be paid for next week. A screen that shows
 * only one of them is missing the half somebody needs: the front desk counting
 * the drawer at six wants what *arrived*, and whoever is looking at how busy
 * the clinic was wants what was *charged*.
 *
 * So this shows both, apart, clearly labelled. The same charge can appear in
 * both halves on the day it is raised and paid — that is two real events, not
 * a number counted twice, and the headings say which is which.
 *
 * Today and This Month are the same view over a different range, and are one
 * component for that reason: two implementations of "the day's money" would
 * drift, and this codebase has the scars to prove it.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Box,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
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
import PaymentsIcon from '@mui/icons-material/Payments';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import UndoIcon from '@mui/icons-material/Undo';
import { useNavigate } from 'react-router-dom';
import { format, parseISO, isValid } from 'date-fns';
import { formatCurrency } from '../../utils/currency';
import { clickable } from '../../utils/clickable';
import { useStatusStyles } from '../../theme/statusTokens';
import {
  totalBilled as sumBilled,
  totalOutstanding as sumOutstanding,
  totalInsurerOutstanding as sumInsurerOutstanding,
  netAmount,
  round2,
} from '../../../public/billing-math';
import { getPaymentsInRangeAsync } from '../../services/database';
import { useDataSync } from '../../hooks/useDataSync';
import EmptyState from '../Common/EmptyState';

/** Today in the clinic's own timezone. `toISOString()` is UTC and shifts the
 *  date for anyone east of it — this app has been caught by that before. */
export function localDay(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The whole of the current calendar month.
 *
 *  Deliberately to the month's end rather than to today: a charge dated later
 *  this month is unusual but legal, and a period called "this month" that hides
 *  one would be exactly the kind of quiet omission this screen exists to avoid.
 */
export function currentMonthRange(now = new Date()) {
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { start: localDay(first), end: localDay(last) };
}

/** The day a charge belongs to: when the work was done. */
const chargeDay = (item) => item.service_date || (item.created_at || '').slice(0, 10);

const prettyDate = (value) => {
  if (!value) return '—';
  const parsed = parseISO(value);
  return isValid(parsed) ? format(parsed, 'd MMM yyyy') : value;
};

/** How the money moved, in the words a person would use. */
const METHOD_LABELS = {
  cash: 'Cash',
  card: 'Card',
  transfer: 'Transfer',
  cheque: 'Cheque',
  insurance: 'Insurance',
  other: 'Other',
};
const methodLabel = (method) => METHOD_LABELS[String(method || '').toLowerCase()] || method || '—';

function StatCard({ label, value, hint, tone = 'text.primary' }) {
  return (
    <Card
      elevation={0}
      sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, height: '100%' }}
    >
      <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.5, fontSize: 10 }}
        >
          {label}
        </Typography>
        <Typography
          variant="h5"
          fontWeight={700}
          sx={{ color: tone, mt: 0.25, fontVariantNumeric: 'tabular-nums' }}
        >
          {value}
        </Typography>
        {hint && (
          <Typography variant="caption" color="text.secondary">
            {hint}
          </Typography>
        )}
      </CardContent>
    </Card>
  );
}

function PeriodBilling({ items = [], start, end, label, emptyHint }) {
  const navigate = useNavigate();
  const getStatusStyles = useStatusStyles().billing;
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadPayments = useCallback(async () => {
    setLoading(true);
    try {
      setPayments(await getPaymentsInRangeAsync({ start, end }));
    } finally {
      // In a finally, so anything that goes wrong above leaves a screen saying
      // "nothing here" rather than a spinner that turns for ever. A stuck
      // spinner is the worst of both: it reports no error and never finishes,
      // so there is nothing to act on and nothing to read.
      setLoading(false);
    }
  }, [start, end]);

  useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  // Taking a payment elsewhere in the app must move these figures, or the desk
  // is reading a stale till.
  useDataSync(loadPayments);

  /** Charges raised in this period. Voided ones are already excluded upstream. */
  const charges = useMemo(
    () =>
      items.filter((item) => {
        const day = chargeDay(item);
        return day && day >= start && day <= end;
      }),
    [items, start, end]
  );

  const money = useMemo(() => {
    // Refunds are negative, so a day that gave money back reads lower rather
    // than pretending it did not happen.
    const net = (rows) => round2(rows.reduce((sum, p) => sum + (Number(p.signed_amount) || 0), 0));

    const fromPatients = net(payments.filter((p) => p.payer !== 'insurer'));
    const fromInsurers = net(payments.filter((p) => p.payer === 'insurer'));
    const refunds = round2(
      payments.filter((p) => p.kind === 'refund').reduce((sum, p) => sum + Number(p.amount || 0), 0)
    );

    // Grouped by method for counting the drawer against the screen.
    const byMethod = {};
    payments.forEach((p) => {
      const key = methodLabel(p.method);
      byMethod[key] = round2((byMethod[key] || 0) + (Number(p.signed_amount) || 0));
    });

    return {
      taken: round2(fromPatients + fromInsurers),
      fromPatients,
      fromInsurers,
      refunds,
      byMethod: Object.entries(byMethod).sort((a, b) => b[1] - a[1]),
      charged: sumBilled(charges),
      // What the charges raised in this period left unpaid. Not the clinic's
      // whole debt — just what this period added to it.
      patientsOwe: sumOutstanding(charges),
      insurersOwe: sumInsurerOutstanding(charges),
    };
  }, [payments, charges]);

  const nothingHappened = !loading && payments.length === 0 && charges.length === 0;

  if (nothingHappened) {
    return (
      <EmptyState
        type="billing"
        title={`Nothing yet ${label.toLowerCase()}`}
        description={emptyHint}
      />
    );
  }

  return (
    <Stack spacing={3}>
      {/* Money that arrived */}
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard
            label={`Taken ${label.toLowerCase()}`}
            value={formatCurrency(money.taken)}
            hint={
              money.fromInsurers !== 0
                ? `${formatCurrency(money.fromPatients)} patients · ${formatCurrency(money.fromInsurers)} insurers`
                : `${payments.length} payment${payments.length === 1 ? '' : 's'}`
            }
            tone="success.main"
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard
            label={`Charged ${label.toLowerCase()}`}
            value={formatCurrency(money.charged)}
            hint={`${charges.length} charge${charges.length === 1 ? '' : 's'}, after discounts`}
            tone="primary.main"
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard
            label="Left unpaid"
            value={formatCurrency(money.patientsOwe)}
            hint={
              money.insurersOwe > 0
                ? `plus ${formatCurrency(money.insurersOwe)} from insurers`
                : 'from these charges'
            }
            tone={money.patientsOwe > 0 ? 'warning.dark' : 'text.disabled'}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard
            label="Refunded"
            value={formatCurrency(money.refunds)}
            hint={money.refunds > 0 ? 'already taken off the total' : 'nothing given back'}
            tone={money.refunds > 0 ? 'error.main' : 'text.disabled'}
          />
        </Grid>
      </Grid>

      {/* How it arrived — the line that reconciles against the drawer. */}
      {money.byMethod.length > 0 && (
        <Card sx={{ borderRadius: 3 }}>
          <CardContent sx={{ p: 2.5 }}>
            <Typography variant="subtitle2" fontWeight={700} gutterBottom>
              How it was paid
            </Typography>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {money.byMethod.map(([method, amount]) => (
                <Chip
                  key={method}
                  label={`${method} · ${formatCurrency(amount)}`}
                  sx={{ fontWeight: 600, bgcolor: 'action.hover' }}
                />
              ))}
            </Stack>
          </CardContent>
        </Card>
      )}

      {/* Payments received */}
      <Card sx={{ borderRadius: 3 }}>
        <CardContent sx={{ p: 0 }}>
          <Box sx={{ p: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <PaymentsIcon sx={{ color: 'text.secondary', fontSize: 20 }} />
              <Box>
                <Typography variant="subtitle1" fontWeight={700}>
                  Money received
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  By the day it arrived, whatever it was for
                </Typography>
              </Box>
            </Stack>
          </Box>

          {payments.length === 0 ? (
            <Box sx={{ p: 3 }}>
              <Typography variant="body2" color="text.secondary">
                No money has come in {label.toLowerCase()}.
              </Typography>
            </Box>
          ) : (
            <TableContainer sx={{ overflowX: 'auto' }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Patient</TableCell>
                    <TableCell>For</TableCell>
                    <TableCell>Date</TableCell>
                    <TableCell>Method</TableCell>
                    <TableCell>Taken by</TableCell>
                    <TableCell align="right">Amount</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {payments.map((p) => {
                    const isRefund = p.kind === 'refund';
                    return (
                      <TableRow
                        key={p.id}
                        hover
                        {...clickable(
                          () =>
                            p.patient_id &&
                            navigate(`/patients/${p.patient_id}`, { state: { tab: 'billing' } })
                        )}
                        sx={{ cursor: p.patient_id ? 'pointer' : 'default' }}
                      >
                        <TableCell>
                          <Typography variant="body2" fontWeight={600}>
                            {p.patient_name || '—'}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Stack direction="row" spacing={0.75} alignItems="center">
                            <Typography variant="body2" color="text.secondary" noWrap>
                              {p.billing_description || '—'}
                            </Typography>
                            {isRefund && (
                              <Tooltip title="Money given back to the patient">
                                <Chip
                                  icon={<UndoIcon sx={{ fontSize: 12 }} />}
                                  label="Refund"
                                  size="small"
                                  sx={{
                                    height: 18,
                                    fontSize: 10,
                                    fontWeight: 700,
                                    bgcolor: 'error.soft',
                                    color: 'error.dark',
                                  }}
                                />
                              </Tooltip>
                            )}
                            {p.payer === 'insurer' && (
                              <Chip
                                label="Insurer"
                                size="small"
                                sx={{
                                  height: 18,
                                  fontSize: 10,
                                  fontWeight: 700,
                                  bgcolor: 'primary.soft',
                                  color: 'primary.dark',
                                }}
                              />
                            )}
                          </Stack>
                        </TableCell>
                        <TableCell>
                          <Typography variant="caption" color="text.secondary">
                            {prettyDate(p.paid_at)}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="caption">{methodLabel(p.method)}</Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="caption" color="text.secondary">
                            {p.taken_by || '—'}
                          </Typography>
                        </TableCell>
                        <TableCell align="right">
                          <Typography
                            variant="body2"
                            fontWeight={700}
                            sx={{
                              fontVariantNumeric: 'tabular-nums',
                              color: isRefund ? 'error.main' : 'success.dark',
                            }}
                          >
                            {isRefund ? '− ' : ''}
                            {formatCurrency(p.amount)}
                          </Typography>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </CardContent>
      </Card>

      {/* Charges raised */}
      <Card sx={{ borderRadius: 3 }}>
        <CardContent sx={{ p: 0 }}>
          <Box sx={{ p: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <ReceiptLongIcon sx={{ color: 'text.secondary', fontSize: 20 }} />
              <Box>
                <Typography variant="subtitle1" fontWeight={700}>
                  Work charged for
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  By the day the work was done — some of it will be paid later
                </Typography>
              </Box>
            </Stack>
          </Box>

          {charges.length === 0 ? (
            <Box sx={{ p: 3 }}>
              <Typography variant="body2" color="text.secondary">
                Nothing was charged {label.toLowerCase()}.
              </Typography>
            </Box>
          ) : (
            <TableContainer sx={{ overflowX: 'auto' }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Patient</TableCell>
                    <TableCell>Description</TableCell>
                    <TableCell>Date</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell align="right">Charge</TableCell>
                    <TableCell align="right">Still owed</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {charges.map((item) => {
                    const styles = getStatusStyles(item.status);
                    return (
                      <TableRow
                        key={item.id}
                        hover
                        {...clickable(
                          () =>
                            item.patient_id &&
                            navigate(`/patients/${item.patient_id}`, { state: { tab: 'billing' } })
                        )}
                        sx={{ cursor: item.patient_id ? 'pointer' : 'default' }}
                      >
                        <TableCell>
                          <Typography variant="body2" fontWeight={600}>
                            {item.patient_name || '—'}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" color="text.secondary" noWrap>
                            {item.description || '—'}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="caption" color="text.secondary">
                            {prettyDate(chargeDay(item))}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Chip
                            label={item.status || 'unpaid'}
                            size="small"
                            sx={{
                              height: 20,
                              fontSize: 10,
                              fontWeight: 700,
                              textTransform: 'capitalize',
                              bgcolor: styles.bg,
                              color: styles.color,
                              border: '1px solid',
                              borderColor: styles.border,
                            }}
                          />
                        </TableCell>
                        <TableCell align="right">
                          <Typography
                            variant="body2"
                            fontWeight={600}
                            sx={{ fontVariantNumeric: 'tabular-nums' }}
                          >
                            {formatCurrency(netAmount(item))}
                          </Typography>
                        </TableCell>
                        <TableCell align="right">
                          <Typography
                            variant="body2"
                            fontWeight={600}
                            sx={{
                              fontVariantNumeric: 'tabular-nums',
                              color: sumOutstanding([item]) > 0 ? 'warning.dark' : 'text.disabled',
                            }}
                          >
                            {formatCurrency(sumOutstanding([item]))}
                          </Typography>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </CardContent>
      </Card>

      <Divider />
      <Typography variant="caption" color="text.secondary" sx={{ px: 0.5 }}>
        A charge raised and paid on the same day appears in both lists. They are two separate events
        — work done, and money received — not the same amount counted twice.
      </Typography>
    </Stack>
  );
}

export default PeriodBilling;
