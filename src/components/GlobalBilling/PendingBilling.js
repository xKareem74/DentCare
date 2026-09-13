/**
 * Everything still owed, oldest first.
 *
 * The Dashboard has always had a "Pending Payments" card, and pressing it sent
 * you to Billing — which, since Today became the opening tab, meant landing on
 * a day sheet that says nothing about a debt from March. The figure was a
 * question the screen it led to could not answer.
 *
 * Two debts, kept apart, because they are chased by different people in
 * different ways: what a *patient* still owes is a conversation at the desk,
 * and what an *insurer* still owes is a claim. Adding them into one "pending"
 * number tells reception to chase a patient for money an insurer is sitting on.
 * The Patients owe figure here is the same arithmetic as the Dashboard card, so
 * the two always agree.
 *
 * Age is counted from the day the work was done, not the day the row was
 * created, so a charge entered late does not read as brand new.
 */

import React, { useMemo, useState } from 'react';
import {
  Box,
  Card,
  CardContent,
  Chip,
  Grid,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import AccountBalanceIcon from '@mui/icons-material/AccountBalance';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { useNavigate } from 'react-router-dom';
import { format, parseISO, isValid, differenceInCalendarDays } from 'date-fns';
import { formatCurrency } from '../../utils/currency';
import { clickable } from '../../utils/clickable';
import {
  outstanding as patientOutstanding,
  insurerOutstanding as insurerOutstandingFor,
  totalOutstanding as sumOutstanding,
  totalInsurerOutstanding as sumInsurerOutstanding,
  round2,
} from '../../../public/billing-math';
import EmptyState from '../Common/EmptyState';

/** The day a charge belongs to: when the work was done. */
const chargeDay = (item) => item.service_date || (item.created_at || '').slice(0, 10);

/** Anything older than this is worth chasing before the rest. */
export const OVERDUE_DAYS = 30;

/**
 * How long a charge has been outstanding, in days.
 *
 * Returns null rather than 0 when there is no usable date — an undated charge
 * is not a charge raised today, and sorting it to the bottom as "new" is how it
 * stays unchased.
 */
export function ageInDays(item, today = new Date()) {
  const day = chargeDay(item);
  if (!day) return null;
  const parsed = parseISO(day);
  if (!isValid(parsed)) return null;
  return Math.max(0, differenceInCalendarDays(today, parsed));
}

/**
 * The unsettled charges, oldest first.
 *
 * `which` narrows to one payer: 'patient', 'insurer', or 'all'. A line where
 * the patient has paid their share but the insurer has not is still pending —
 * it is simply pending from the insurer, which is why the default shows both.
 */
export function pendingItems(items, which = 'all', today = new Date()) {
  const rows = (items || [])
    .map((item) => ({
      item,
      patientOwes: patientOutstanding(item),
      insurerOwes: insurerOutstandingFor(item),
      age: ageInDays(item, today),
    }))
    .filter(({ patientOwes, insurerOwes }) => {
      if (which === 'patient') return patientOwes > 0;
      if (which === 'insurer') return insurerOwes > 0;
      return patientOwes > 0 || insurerOwes > 0;
    });

  // Oldest first: the point of this screen is what has been waiting longest.
  // An undated charge sorts to the top rather than the bottom, because unknown
  // age is a reason to look at it, not a reason to ignore it.
  rows.sort((a, b) => {
    if (a.age === null) return -1;
    if (b.age === null) return 1;
    return b.age - a.age;
  });
  return rows;
}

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

const prettyDate = (value) => {
  if (!value) return '—';
  const parsed = parseISO(value);
  return isValid(parsed) ? format(parsed, 'd MMM yyyy') : value;
};

/** "Today", "Yesterday", "34 days" — the phrase a person would say. */
const ageLabel = (age) => {
  if (age === null) return 'No date';
  if (age === 0) return 'Today';
  if (age === 1) return 'Yesterday';
  return `${age} days`;
};

function PendingBilling({ items = [] }) {
  const navigate = useNavigate();
  const [which, setWhich] = useState('all');

  const rows = useMemo(() => pendingItems(items, which), [items, which]);

  const totals = useMemo(() => {
    const unsettled = pendingItems(items, 'all');
    const overdue = unsettled.filter(({ age }) => age === null || age >= OVERDUE_DAYS);
    return {
      // Deliberately over every unsettled row, not over the filtered view: the
      // headline is the clinic's position, and it must not change when someone
      // narrows the list below it.
      patientsOwe: sumOutstanding(unsettled.map((r) => r.item)),
      insurersOwe: sumInsurerOutstanding(unsettled.map((r) => r.item)),
      overdue: round2(overdue.reduce((sum, r) => sum + r.patientOwes + r.insurerOwes, 0)),
      overdueCount: overdue.length,
      count: unsettled.length,
    };
  }, [items]);

  if (totals.count === 0) {
    return (
      <EmptyState
        type="billing"
        title="Nothing outstanding"
        description="Every charge has been settled — by the patient or by their insurer. Anything still owed will appear here, oldest first."
      />
    );
  }

  return (
    <Stack spacing={3}>
      <Grid container spacing={2}>
        <Grid size={{ xs: 6, md: 3 }}>
          <StatCard
            label="Patients owe"
            value={formatCurrency(totals.patientsOwe)}
            hint="To collect at the desk"
            tone="warning.dark"
          />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <StatCard
            label="Insurers owe"
            value={formatCurrency(totals.insurersOwe)}
            hint="To claim, not to chase the patient for"
            tone="primary.main"
          />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <StatCard
            label={`Over ${OVERDUE_DAYS} days`}
            value={formatCurrency(totals.overdue)}
            hint={`${totals.overdueCount} of ${totals.count} unsettled`}
            tone={totals.overdue > 0 ? 'error.main' : 'text.primary'}
          />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <StatCard
            label="Unsettled bills"
            value={String(totals.count)}
            hint="Oldest listed first"
          />
        </Grid>
      </Grid>

      <Card sx={{ borderRadius: 3 }}>
        <CardContent sx={{ p: 0 }}>
          <Box sx={{ p: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={1.5}
              alignItems={{ xs: 'flex-start', sm: 'center' }}
              justifyContent="space-between"
            >
              <Box>
                <Typography variant="subtitle1" fontWeight={700}>
                  Still owed
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Longest waiting at the top
                </Typography>
              </Box>
              <ToggleButtonGroup
                size="small"
                exclusive
                value={which}
                onChange={(_, v) => v && setWhich(v)}
              >
                <ToggleButton value="all" sx={{ textTransform: 'none', px: 1.5 }}>
                  Everything
                </ToggleButton>
                <ToggleButton value="patient" sx={{ textTransform: 'none', px: 1.5 }}>
                  Patient owes
                </ToggleButton>
                <ToggleButton value="insurer" sx={{ textTransform: 'none', px: 1.5 }}>
                  Insurer owes
                </ToggleButton>
              </ToggleButtonGroup>
            </Stack>
          </Box>

          {rows.length === 0 ? (
            <Box sx={{ p: 3 }}>
              <Typography variant="body2" color="text.secondary">
                {which === 'patient'
                  ? 'No patient owes anything — what is left is with the insurers.'
                  : 'No insurer owes anything — what is left is with the patients.'}
              </Typography>
            </Box>
          ) : (
            <TableContainer sx={{ overflowX: 'auto' }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Patient</TableCell>
                    <TableCell>For</TableCell>
                    <TableCell>Date of work</TableCell>
                    <TableCell>Waiting</TableCell>
                    <TableCell align="right">Patient owes</TableCell>
                    <TableCell align="right">Insurer owes</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.map(({ item, patientOwes, insurerOwes, age }) => {
                    const isOverdue = age === null || age >= OVERDUE_DAYS;
                    return (
                      <TableRow
                        key={item.id}
                        hover
                        {...clickable(
                          () =>
                            item.patient_id &&
                            navigate(`/patients/${item.patient_id}`, { state: { tab: 'billing' } }),
                          item.patient_name ? `Open ${item.patient_name}` : undefined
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
                          <Typography variant="body2" color="text.secondary">
                            {prettyDate(chargeDay(item))}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            {...(isOverdue
                              ? { icon: <WarningAmberIcon sx={{ fontSize: 13 }} /> }
                              : {})}
                            label={ageLabel(age)}
                            sx={{
                              fontWeight: 600,
                              fontSize: 11,
                              height: 22,
                              ...(isOverdue
                                ? { bgcolor: 'error.soft', color: 'error.dark' }
                                : { bgcolor: 'action.hover' }),
                            }}
                          />
                        </TableCell>
                        <TableCell align="right">
                          <Typography
                            variant="body2"
                            fontWeight={patientOwes > 0 ? 700 : 400}
                            sx={{
                              fontVariantNumeric: 'tabular-nums',
                              color: patientOwes > 0 ? 'warning.dark' : 'text.disabled',
                            }}
                          >
                            {patientOwes > 0 ? formatCurrency(patientOwes) : '—'}
                          </Typography>
                        </TableCell>
                        <TableCell align="right">
                          {insurerOwes > 0 ? (
                            <Tooltip title="Owed by the insurer — claim this rather than asking the patient">
                              <Stack
                                direction="row"
                                spacing={0.5}
                                alignItems="center"
                                justifyContent="flex-end"
                              >
                                <AccountBalanceIcon
                                  sx={{ fontSize: 13, color: 'text.secondary' }}
                                />
                                <Typography
                                  variant="body2"
                                  fontWeight={700}
                                  sx={{
                                    fontVariantNumeric: 'tabular-nums',
                                    color: 'primary.main',
                                  }}
                                >
                                  {formatCurrency(insurerOwes)}
                                </Typography>
                              </Stack>
                            </Tooltip>
                          ) : (
                            <Typography variant="body2" color="text.disabled">
                              —
                            </Typography>
                          )}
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
    </Stack>
  );
}

export default PendingBilling;
