import React, { useCallback, useEffect, useState } from 'react';
import { Box, Button, ButtonBase, Paper, Stack, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { format, isValid, parseISO } from 'date-fns';
import {
  getBillingItemsAsync,
  getDentalChartAsync,
  getPatientNotesAsync,
  getTreatmentPlansAsync,
} from '../../services/database';
import { invoiceTotals } from '../../../public/billing-math';
import { useDataSync } from '../../hooks/useDataSync';
import { formatCurrency } from '../../utils/currency';
import { timeLabel } from '../../utils/clinicHours';
import PatientInfo from './PatientInfo';

const ROWS = [
  [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28],
  [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38],
];
const MILK_ROWS = [
  [55, 54, 53, 52, 51, 61, 62, 63, 64, 65],
  [85, 84, 83, 82, 81, 71, 72, 73, 74, 75],
];

const teethOf = (value) =>
  String(value || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

const isStep = (plan) => plan.type === 'step' || !plan.type;

/** Where one tooth of a step stands: a step can be half done, tooth by tooth. */
function toothStatus(plan, tooth) {
  if (plan.status !== 'in_progress') return plan.status;
  try {
    const each = JSON.parse(plan.teeth_status || '{}') || {};
    if (each[tooth] === 'completed') return 'completed';
    // Others are finished and this one is not begun.
    return Object.values(each).includes('completed') ? each[tooth] || 'pending' : 'in_progress';
  } catch {
    return 'in_progress';
  }
}

/**
 * What one tooth needs, from the chart and the plan together. Work under way
 * says more than work planned, and that says more than work finished.
 */
export function toothNeeds(tooth, chart, plans) {
  const conditions = chart?.[tooth]?.conditions || [];
  if (conditions.some((c) => c.id === 'missing')) return 'missing';
  const mine = plans
    .filter((p) => isStep(p) && teethOf(p.teeth).includes(String(tooth)))
    .map((p) => toothStatus(p, tooth));
  if (mine.includes('in_progress')) return 'progress';
  const isDone = (c) => c.status === 'done' || c.status === 'completed';
  if (mine.includes('pending') || conditions.some((c) => !isDone(c))) {
    return 'planned';
  }
  return conditions.length > 0 || mine.includes('completed') ? 'treated' : 'healthy';
}

const NEED_LABEL = {
  progress: 'In progress',
  planned: 'Planned',
  treated: 'Treated before',
  missing: 'Missing',
  healthy: 'Healthy',
};

const PLAN_STATUS = {
  completed: ['Done', 'success.main'],
  in_progress: ['In progress', 'primary.onSoft'],
  pending: ['Planned', 'warning.dark'],
  cancelled: ['Cancelled', 'text.secondary'],
};

const niceDate = (value) => {
  const date = value ? parseISO(value) : null;
  return date && isValid(date) ? format(date, 'd MMM yyyy') : '';
};

function Card({ title, action, onAction, children }) {
  return (
    <Paper
      component="section"
      elevation={0}
      sx={{ p: 2.5, border: '1px solid', borderColor: 'divider', borderRadius: 3 }}
    >
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.25 }}>
        <Typography component="h2" sx={{ fontSize: 17, fontWeight: 600 }}>
          {title}
        </Typography>
        {action && (
          <Button size="small" onClick={onAction}>
            {action}
          </Button>
        )}
      </Stack>
      {children}
    </Paper>
  );
}

const quiet = { fontSize: 14, color: 'text.secondary' };

/** The patient at a glance: teeth, plan, money, next visit, last note. */
function PatientOverview({ patient, next, onUpdated, onOpenTab, onBook }) {
  const { palette } = useTheme();
  const [data, setData] = useState(null);

  const load = useCallback(async () => {
    const [chart, plans, bills, notes] = await Promise.all([
      getDentalChartAsync(patient.id),
      getTreatmentPlansAsync(patient.id),
      getBillingItemsAsync(patient.id),
      getPatientNotesAsync(patient.id),
    ]);
    setData({
      chart: chart || {},
      plans: plans || [],
      totals: invoiceTotals(bills || []),
      note: (notes || []).find((n) => n.note),
    });
  }, [patient.id]);

  useEffect(() => {
    load();
  }, [load]);
  useDataSync(load);

  const looks = {
    progress: [palette.primary.main, palette.primary.main, palette.primary.contrastText],
    planned: [
      alpha(palette.warning.main, 0.14),
      palette.warning.main,
      palette.mode === 'dark' ? palette.warning.light : palette.warning.dark,
    ],
    treated: [palette.action.selected, palette.text.secondary, palette.text.primary],
    missing: ['transparent', palette.text.disabled, palette.text.disabled],
    healthy: ['transparent', palette.border?.control || palette.divider, palette.text.secondary],
  };

  const age = patient.dob
    ? (Date.now() - new Date(patient.dob).getTime()) / (365.25 * 24 * 3600 * 1000)
    : null;
  const charted = Object.keys(data?.chart || {}).map(Number);
  // Milk teeth for a young child, or as soon as one of them is on the chart.
  const milk = (age !== null && age < 6) || charted.some((t) => t > 50);
  const adult = !milk || age === null || age >= 6 || charted.some((t) => t < 50);
  const rows = [...(adult ? ROWS : []), ...(milk ? MILK_ROWS : [])];

  const steps = (data?.plans || [])
    .filter((p) => isStep(p) && p.status !== 'cancelled')
    .sort((a, b) => (a.step_order || 0) - (b.step_order || 0));
  // What is left to do first; the finished ones are in the full plan.
  const shown = [
    ...steps.filter((s) => s.status !== 'completed'),
    ...steps.filter((s) => s.status === 'completed'),
  ].slice(0, 5);
  const totals = data?.totals;

  return (
    <Stack direction={{ xs: 'column', lg: 'row' }} spacing={3} alignItems="flex-start">
      <Stack spacing={3} sx={{ flex: 2, minWidth: 0, width: '100%' }}>
        <Card title="Teeth" action="Open full chart" onAction={() => onOpenTab('chart')}>
          <Box sx={{ overflowX: 'auto' }}>
            <Stack spacing={1} sx={{ minWidth: 560 }}>
              {rows.map((row, r) => (
                <Box
                  key={row[0]}
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))`,
                    gap: 0.6,
                  }}
                >
                  {row.map((tooth) => {
                    const need = toothNeeds(tooth, data?.chart, data?.plans || []);
                    const [fill, line, ink] = looks[need];
                    return (
                      <ButtonBase
                        key={tooth}
                        tabIndex={-1}
                        aria-label={`Tooth ${tooth}, ${NEED_LABEL[need].toLowerCase()}`}
                        onClick={() => onOpenTab('chart')}
                        sx={{
                          height: 46,
                          fontSize: 13,
                          fontWeight: 600,
                          border: '1.5px solid',
                          borderStyle: need === 'missing' ? 'dashed' : 'solid',
                          borderRadius: r % 2 === 0 ? '8px 8px 14px 14px' : '14px 14px 8px 8px',
                        }}
                        style={{ background: fill, borderColor: line, color: ink }}
                      >
                        {tooth}
                      </ButtonBase>
                    );
                  })}
                </Box>
              ))}
            </Stack>
          </Box>
          <Stack direction="row" flexWrap="wrap" sx={{ mt: 1.5, columnGap: 2.5, rowGap: 1 }}>
            {Object.keys(NEED_LABEL).map((need) => (
              <Stack key={need} direction="row" spacing={0.75} alignItems="center">
                <Box
                  aria-hidden
                  sx={{
                    width: 14,
                    height: 14,
                    borderRadius: 1,
                    border: '1.5px solid',
                    borderStyle: need === 'missing' ? 'dashed' : 'solid',
                  }}
                  style={{ background: looks[need][0], borderColor: looks[need][1] }}
                />
                <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>
                  {NEED_LABEL[need]}
                </Typography>
              </Stack>
            ))}
          </Stack>
        </Card>

        <Card
          title="Treatment plan"
          action={steps.length > 0 ? 'Open plan' : 'Add treatment'}
          onAction={() => onOpenTab('treatments')}
        >
          {data && shown.length === 0 && <Typography sx={quiet}>Nothing planned.</Typography>}
          {shown.map((s, i) => {
            const [label, color] = PLAN_STATUS[s.status] || PLAN_STATUS.pending;
            return (
              <Stack
                key={s.id}
                direction="row"
                alignItems="center"
                spacing={2}
                sx={{ py: 1.25, borderTop: i ? '1px solid' : 0, borderColor: 'divider' }}
              >
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography dir="auto" sx={{ fontWeight: 600 }}>
                    {s.procedure_name || 'Treatment'}
                  </Typography>
                  <Typography sx={quiet}>
                    {[
                      s.teeth &&
                        `${teethOf(s.teeth).length === 1 ? 'Tooth' : 'Teeth'} ${teethOf(s.teeth).join(', ')}`,
                      niceDate(s.date_performed || s.planned_date),
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </Typography>
                </Box>
                <Typography sx={{ width: 90, fontSize: 14, fontWeight: 600, color }}>
                  {label}
                </Typography>
                <Typography sx={{ minWidth: 64, textAlign: 'right', fontWeight: 600 }}>
                  {Number(s.cost) > 0 ? formatCurrency(s.cost) : ''}
                </Typography>
              </Stack>
            );
          })}
          {steps.length > shown.length && (
            <Typography sx={{ ...quiet, mt: 1 }}>and {steps.length - shown.length} more</Typography>
          )}
        </Card>

        <PatientInfo patient={patient} onUpdated={onUpdated} />
      </Stack>

      <Stack spacing={3} sx={{ flex: 1, minWidth: 0, width: '100%', maxWidth: { lg: 360 } }}>
        <Card title="Balance" action="See all bills" onAction={() => onOpenTab('billing')}>
          {totals && (
            <Stack spacing={1}>
              {[
                ['Charged', totals.net],
                ['Paid', totals.paidByPatient],
                totals.insurance > 0 && ['Insurance share', totals.insurance],
              ]
                .filter(Boolean)
                .map(([label, value]) => (
                  <Stack key={label} direction="row" justifyContent="space-between">
                    <span>{label}</span>
                    <span>{formatCurrency(value)}</span>
                  </Stack>
                ))}
              <Stack
                direction="row"
                justifyContent="space-between"
                alignItems="baseline"
                sx={{ pt: 1.25, borderTop: '1px solid', borderColor: 'divider' }}
              >
                <Typography sx={{ fontWeight: 600 }}>Still owes</Typography>
                <Typography
                  sx={{
                    fontSize: 22,
                    fontWeight: 700,
                    color: totals.due > 0 ? 'error.main' : 'text.primary',
                  }}
                >
                  {formatCurrency(totals.due)}
                </Typography>
              </Stack>
              {totals.due > 0 && (
                <Button variant="outlined" onClick={() => onOpenTab('billing')}>
                  Take payment
                </Button>
              )}
            </Stack>
          )}
        </Card>

        <Card
          title="Next visit"
          action={next ? 'See visits' : 'Book'}
          onAction={next ? () => onOpenTab('appointments') : onBook}
        >
          {next ? (
            <>
              <Typography sx={{ fontWeight: 600 }}>
                {format(parseISO(next.appointment_date), 'EEEE d MMMM')},{' '}
                {timeLabel(next.appointment_time)}
              </Typography>
              <Typography sx={quiet}>
                {[
                  next.procedure_name || next.type,
                  next.provider_name,
                  `${next.duration || 30} minutes`,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </Typography>
            </>
          ) : (
            <Typography sx={quiet}>Nothing booked.</Typography>
          )}
        </Card>

        <Card
          title="Latest note"
          action={data?.note ? 'All notes' : 'Add note'}
          onAction={() => onOpenTab('notes')}
        >
          {data?.note ? (
            <>
              <Typography
                dir="auto"
                sx={{
                  whiteSpace: 'pre-line',
                  display: '-webkit-box',
                  WebkitLineClamp: 5,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                }}
              >
                {data.note.note}
              </Typography>
              <Typography sx={{ ...quiet, mt: 0.5 }}>{niceDate(data.note.created_at)}</Typography>
            </>
          ) : (
            <Typography sx={quiet}>No notes yet.</Typography>
          )}
        </Card>
      </Stack>
    </Stack>
  );
}

export default PatientOverview;
