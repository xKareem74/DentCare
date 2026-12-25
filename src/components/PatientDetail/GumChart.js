import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, MenuItem, Stack, TextField, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import { format } from 'date-fns';
import {
  deleteGumExamAsync,
  getDentalChartAsync,
  getGumExamsAsync,
  saveGumExamAsync,
} from '../../services/database';
import {
  DEEP,
  LOWER,
  UPPER,
  VERY_DEEP,
  cleanMm,
  emptyTooth,
  isEmptyTooth,
  summarise,
} from '../../utils/gumChart';
import { isConditionDone } from '../../data/toothConditions';
import { niceDate } from '../../utils/niceDate';
import ConfirmDialog from '../Common/ConfirmDialog';
import Section from './Section';

const ROW = 30;
const cell = {
  width: 24,
  height: ROW - 4,
  p: 0,
  border: '1px solid',
  borderColor: 'border.control',
  borderRadius: 1,
  textAlign: 'center',
  font: 'inherit',
  fontSize: 14,
  color: 'text.primary',
  bgcolor: 'background.paper',
  '&:focus': { outline: '2px solid', outlineColor: 'primary.main' },
  '&:disabled': { bgcolor: 'action.hover', borderColor: 'transparent' },
};

const depthLook = (mm) =>
  mm >= VERY_DEEP
    ? { bgcolor: 'error.main', color: 'error.contrastText', fontWeight: 700 }
    : mm !== '' && mm >= DEEP
      ? { bgcolor: 'warning.soft', color: 'warning.dark', fontWeight: 700 }
      : null;

/** Move to the next or previous box in the same line of the chart. */
const step = (input, by) => {
  const line = [
    ...input
      .closest('[data-gum-chart]')
      .querySelectorAll(`input[data-line="${input.dataset.line}"]:not(:disabled)`),
  ];
  const next = line[line.indexOf(input) + by];
  next?.focus();
  next?.select();
};

/**
 * "Three, bleeding": by the time B is pressed the cursor has moved on, so in a
 * box that is still empty it means the figure just typed.
 */
const toggleBleeding = (input) => {
  let place = input;
  if (input.value === '') {
    const line = [
      ...input
        .closest('[data-gum-chart]')
        .querySelectorAll(`input[data-line="${input.dataset.line}"]:not(:disabled)`),
    ];
    place = line[line.indexOf(input) - 1] || input;
  }
  input.closest('[data-gum-chart]').querySelector(`[data-bleed="${place.dataset.place}"]`).click();
};

const ToothColumn = memo(({ tooth, value, missing, insideFirst, onChange }) => {
  const data = value || emptyTooth();
  const change = (field, index, next) =>
    onChange(tooth, { ...data, [field]: data[field].map((v, i) => (i === index ? next : v)) });

  const numbers = (field, side, places) => (
    <Stack direction="row" spacing={0.25} sx={{ height: ROW, alignItems: 'center' }}>
      {places.map((i) => (
        <Box
          key={i}
          component="input"
          inputMode="numeric"
          disabled={missing}
          data-place={`${tooth}-${i}`}
          data-line={`${field}-${side}-${insideFirst ? 'lower' : 'upper'}`}
          aria-label={`Tooth ${tooth}, ${side}, ${field === 'depth' ? 'pocket' : 'gum line'} ${(i % 3) + 1}`}
          value={data[field][i]}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const mm = cleanMm(e.target.value);
            change(field, i, mm);
            // One figure and on to the next, the way they are called out. The
            // up arrow reaches 10 and over.
            if (mm !== '') step(e.target, 1);
          }}
          onKeyDown={(e) => {
            const now = Number(data[field][i]) || 0;
            if (e.key === 'ArrowRight') step(e.target, 1);
            else if (e.key === 'ArrowLeft') step(e.target, -1);
            else if (e.key === 'ArrowUp') change(field, i, Math.min(15, now + 1));
            else if (e.key === 'ArrowDown') change(field, i, Math.max(0, now - 1));
            else if (e.key.toLowerCase() === 'b') toggleBleeding(e.target);
            else return;
            e.preventDefault();
          }}
          sx={[cell, field === 'depth' && depthLook(data.depth[i])]}
        />
      ))}
    </Stack>
  );

  const bleeding = (side, places) => (
    <Stack direction="row" spacing={0.25} sx={{ height: ROW, alignItems: 'center' }}>
      {places.map((i) => (
        <Box
          key={i}
          component="button"
          type="button"
          data-bleed={`${tooth}-${i}`}
          tabIndex={-1}
          disabled={missing}
          aria-label={`Tooth ${tooth}, ${side}, bleeding ${(i % 3) + 1}`}
          aria-pressed={data.bleed[i]}
          onClick={() => change('bleed', i, !data.bleed[i])}
          sx={{
            width: 24,
            height: ROW,
            p: 0,
            border: 0,
            bgcolor: 'transparent',
            cursor: 'pointer',
            '&::before': {
              content: '""',
              display: 'block',
              m: 'auto',
              width: 12,
              height: 12,
              borderRadius: '50%',
              border: '1.5px solid',
              borderColor: data.bleed[i] ? 'error.main' : 'border.control',
              bgcolor: data.bleed[i] ? 'error.main' : 'transparent',
            },
          }}
        />
      ))}
    </Stack>
  );

  // The figures always sit nearest the tooth.
  const above = insideFirst ? ['inside', [3, 4, 5]] : ['outside', [0, 1, 2]];
  const below = insideFirst ? ['outside', [0, 1, 2]] : ['inside', [3, 4, 5]];

  return (
    <Box sx={{ px: 0.5, opacity: missing ? 0.45 : 1 }}>
      {bleeding(...above)}
      {numbers('gum', ...above)}
      {numbers('depth', ...above)}
      <Box
        component="button"
        type="button"
        tabIndex={-1}
        disabled={missing}
        aria-label={`Tooth ${tooth}, looseness ${data.loose}`}
        onClick={() => onChange(tooth, { ...data, loose: (data.loose + 1) % 4 })}
        sx={{
          width: '100%',
          height: ROW + 6,
          border: 0,
          borderRadius: 1,
          my: 0.25,
          font: 'inherit',
          fontWeight: 700,
          fontSize: 14,
          cursor: 'pointer',
          color: data.loose ? 'error.dark' : 'text.primary',
          bgcolor: data.loose ? 'error.soft' : 'action.hover',
        }}
      >
        {tooth}
        {data.loose > 0 && ` L${data.loose}`}
      </Box>
      {numbers('depth', ...below)}
      {numbers('gum', ...below)}
      {bleeding(...below)}
    </Box>
  );
});
ToothColumn.displayName = 'ToothColumn';

function Arch({ teeth, name, insideFirst, data, missing, onChange }) {
  const side = (label) => ({ text: label, strong: true });
  const labels = [
    side(insideFirst ? 'Inside, bleeding' : 'Outside, bleeding'),
    { text: 'Gum line' },
    { text: 'Pocket' },
    { text: name, tall: true },
    { text: 'Pocket' },
    { text: 'Gum line' },
    side(insideFirst ? 'Outside, bleeding' : 'Inside, bleeding'),
  ];
  return (
    <Stack direction="row" sx={{ width: 'max-content' }}>
      <Box sx={{ width: 128, position: 'sticky', left: 0, zIndex: 1, bgcolor: 'background.paper' }}>
        {labels.map((l, i) => (
          <Typography
            // eslint-disable-next-line react/no-array-index-key
            key={i}
            sx={{
              height: l.tall ? ROW + 6 : ROW,
              my: l.tall ? 0.25 : 0,
              display: 'flex',
              alignItems: 'center',
              fontSize: 13,
              fontWeight: l.strong || l.tall ? 600 : 400,
              color: l.strong || l.tall ? 'text.primary' : 'text.secondary',
            }}
          >
            {l.text}
          </Typography>
        ))}
      </Box>
      {teeth.map((tooth) => (
        <ToothColumn
          key={tooth}
          tooth={tooth}
          value={data[tooth]}
          missing={missing.has(String(tooth))}
          insideFirst={insideFirst}
          onChange={onChange}
        />
      ))}
    </Stack>
  );
}

function Figure({ label, value, before, alert }) {
  return (
    <Box>
      <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>{label}</Typography>
      <Typography sx={{ fontSize: 20, fontWeight: 600, color: alert ? 'error.main' : 'inherit' }}>
        {value}
      </Typography>
      {before !== undefined && (
        <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>was {before}</Typography>
      )}
    </Box>
  );
}

/**
 * Gum measurements for one visit, beside the last ones.
 *
 * Saved as it is typed. A full mouth is 192 pockets read out loud by one person
 * to another, and losing them to a closed tab is not something to risk on
 * anybody remembering to press Save.
 */
function GumChart({ patientId }) {
  const [exams, setExams] = useState(null);
  // The exam on screen. `id` is null until its first figure has been saved.
  const [exam, setExam] = useState(null);
  const [missing, setMissing] = useState(new Set());
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const waiting = useRef(null);
  const timer = useRef(null);
  const queue = useRef(Promise.resolve());

  const load = useCallback(async () => {
    const [rows, chart] = await Promise.all([
      getGumExamsAsync(patientId),
      getDentalChartAsync(patientId),
    ]);
    setExams(rows);
    setMissing(
      new Set(
        Object.entries(chart || {})
          .filter(([, t]) =>
            (t.conditions || []).some(
              (c) => c.id === 'missing' || (c.id === 'extraction' && isConditionDone(c.status))
            )
          )
          .map(([tooth]) => tooth)
      )
    );
    return rows;
  }, [patientId]);

  useEffect(() => {
    load().then((rows) => rows[0] && setExam({ ref: { id: rows[0].id }, ...rows[0] }));
  }, [load]);

  /** Send what is waiting. One at a time, so a new chart is only created once. */
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const next = waiting.current;
    waiting.current = null;
    if (!next) return queue.current;
    queue.current = queue.current.then(async () => {
      try {
        const id = await saveGumExamAsync({
          id: next.ref.id,
          patient_id: patientId,
          exam_date: next.exam_date,
          data: next.data,
        });
        next.ref.id = id;
        setStatus('Saved');
        setError('');
      } catch (e) {
        // Kept, so the next figure typed tries again with everything in it.
        if (!waiting.current) waiting.current = next;
        setStatus('');
        setError(`${e.message} The last figures are not saved yet.`);
      }
    });
    return queue.current;
  }, [patientId]);

  useEffect(
    () => () => {
      flush();
    },
    [flush]
  );

  const update = useCallback(
    (patch) => {
      setExam((now) => {
        const next = { ...now, ...patch(now) };
        waiting.current = next;
        return next;
      });
      setStatus('Saving');
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, 700);
    },
    [flush]
  );

  const changeTooth = useCallback(
    (tooth, value) =>
      update((now) => {
        const data = { ...now.data, [tooth]: value };
        if (isEmptyTooth(value)) delete data[tooth];
        return { data };
      }),
    [update]
  );

  const open = async (row) => {
    await flush();
    const rows = await load();
    const fresh = row.id ? rows.find((r) => r.id === row.id) || row : row;
    setExam({ ...fresh, ref: { id: row.id || null } });
    setStatus('');
  };

  const startNew = () => open({ id: null, exam_date: format(new Date(), 'yyyy-MM-dd'), data: {} });

  const remove = async () => {
    setDeleting(false);
    clearTimeout(timer.current);
    waiting.current = null;
    await queue.current;
    try {
      if (exam.ref.id) await deleteGumExamAsync(exam.ref.id);
      const rows = await load();
      setExam(rows[0] ? { ...rows[0], ref: { id: rows[0].id } } : null);
      setStatus('');
    } catch (e) {
      setError(e.message);
    }
  };

  if (!exams) return null;

  const currentId = exam?.ref.id;
  const now = summarise(exam?.data);
  const earlier = exams.find((e) => e.id !== currentId && e.exam_date <= (exam?.exam_date || ''));
  const before = earlier ? summarise(earlier.data) : null;
  const listed = exams.some((e) => e.id === currentId);

  return (
    <Section
      title="Gum chart"
      hint="Pocket depth and gum line in millimetres, at six places round each tooth."
      actions={
        <>
          {exam && (exams.length > 1 || !listed) && (
            <TextField
              select
              size="small"
              label="Date"
              value={listed ? currentId : 'new'}
              onChange={(e) => open(exams.find((x) => x.id === e.target.value))}
              sx={{ minWidth: 150 }}
            >
              {!listed && <MenuItem value="new">{niceDate(exam.exam_date)} (this one)</MenuItem>}
              {exams.map((e) => (
                <MenuItem key={e.id} value={e.id}>
                  {niceDate(e.exam_date)}
                </MenuItem>
              ))}
            </TextField>
          )}
          <Button variant="contained" startIcon={<AddIcon />} onClick={startNew}>
            New gum chart
          </Button>
        </>
      }
    >
      {error && (
        <Alert
          severity="error"
          sx={{ mb: 2 }}
          action={
            <Button color="inherit" onClick={flush}>
              Try again
            </Button>
          }
        >
          {error}
        </Alert>
      )}
      {!exam && <Typography color="text.secondary">No gum chart yet.</Typography>}
      {exam && (
        <>
          <Stack
            direction="row"
            flexWrap="wrap"
            alignItems="flex-start"
            sx={{ columnGap: 5, rowGap: 1.5, mb: 2 }}
          >
            <Figure label="Measured on" value={niceDate(exam.exam_date)} />
            <Figure
              label={`Pockets ${DEEP} mm or more`}
              value={now.deep}
              before={before?.deep}
              alert={now.veryDeep > 0}
            />
            <Figure label="Deepest" value={`${now.deepest} mm`} before={before?.deepest} />
            <Figure
              label="Places that bled"
              value={`${now.bleeding}%`}
              before={before ? `${before.bleeding}%` : undefined}
            />
          </Stack>
          <Box data-gum-chart sx={{ overflowX: 'auto', pb: 1 }}>
            <Arch
              teeth={UPPER}
              name="Upper teeth"
              data={exam.data}
              missing={missing}
              onChange={changeTooth}
            />
            <Box sx={{ height: 24 }} />
            <Arch
              teeth={LOWER}
              name="Lower teeth"
              insideFirst
              data={exam.data}
              missing={missing}
              onChange={changeTooth}
            />
          </Box>
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            flexWrap="wrap"
            useFlexGap
            spacing={1}
            sx={{ mt: 1.5 }}
          >
            <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>
              Type a figure and it moves on by itself. Press B if it bled, or up for 10 and over.
              Press a tooth number to mark it loose (L1 to L3).
            </Typography>
            <Stack direction="row" spacing={1} alignItems="center">
              <Typography role="status" sx={{ fontSize: 14, color: 'text.secondary' }}>
                {status}
              </Typography>
              <Button color="error" onClick={() => setDeleting(true)}>
                Delete this chart
              </Button>
            </Stack>
          </Stack>
        </>
      )}
      <ConfirmDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        onConfirm={remove}
        title="Delete this gum chart?"
        message={`Everything measured on ${niceDate(exam?.exam_date)} will be lost. This cannot be undone.`}
        confirmText="Delete"
        variant="danger"
      />
    </Section>
  );
}

export default GumChart;
