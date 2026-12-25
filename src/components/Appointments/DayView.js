import React, { useEffect, useMemo, useState } from 'react';
import {
  DndContext,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { Box, Paper, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import {
  fromMinutes,
  hourLabel,
  layOut,
  timeLabel,
  toMinutes,
  visibleHours,
} from '../../utils/clinicHours';

const HOUR_HEIGHT = 84;
const SNAP_MINUTES = 15;
const SNAP_PX = (HOUR_HEIGHT * SNAP_MINUTES) / 60;
const GUTTER = 64;
const NO_DENTIST = 'none';

/** Move in quarter hours, so the block shows exactly where it will land. */
const snap = ({ transform }) => ({
  ...transform,
  y: Math.round(transform.y / SNAP_PX) * SNAP_PX,
});

const columnKey = (providerId) =>
  providerId === null || providerId === undefined || providerId === ''
    ? NO_DENTIST
    : String(providerId);

export const stageOf = (apt) => {
  if (apt.status === 'completed') return 'done';
  if (apt.status === 'no-show') return 'noshow';
  if (apt.seated_at) return 'chair';
  if (apt.checked_in_at) return 'waiting';
  return 'booked';
};

const STAGE_LABEL = { done: 'Done', noshow: 'No-show', chair: 'In chair', waiting: 'Waiting' };

export const useStageLook = () => {
  const { palette } = useTheme();
  return {
    done: { bg: palette.action.hover, ink: palette.text.secondary, line: palette.border.control },
    noshow: { bg: 'transparent', ink: palette.text.secondary, line: palette.border.control },
    chair: {
      bg: palette.primary.main,
      ink: palette.primary.contrastText,
      line: palette.primary.main,
    },
    waiting: {
      bg: palette.warning.soft,
      ink: palette.mode === 'dark' ? palette.warning.light : palette.warning.dark,
      line: palette.warning.main,
    },
    booked: {
      bg: palette.primary.soft,
      ink: palette.primary.onSoft,
      line: palette.primary.softBorder,
    },
  };
};

function Block({ item, open, onSelect }) {
  const { apt, start, end, column, columns } = item;
  const stage = stageOf(apt);
  const look = useStageLook()[stage];
  // Finished work stays where it happened.
  const movable = stage === 'booked' || stage === 'waiting';
  const { listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: apt.id,
    disabled: !movable,
    data: { apt },
  });
  const shownStart = isDragging
    ? start + Math.round((transform?.y || 0) / SNAP_PX) * SNAP_MINUTES
    : start;
  const height = Math.max(((end - start) / 60) * HOUR_HEIGHT - 3, 20);
  const detail = [timeLabel(shownStart), apt.procedure_name || apt.type, STAGE_LABEL[stage]]
    .filter(Boolean)
    .join(', ');
  const oneLine = height < 38;

  return (
    <Box
      ref={setNodeRef}
      component="button"
      type="button"
      onClick={(e) => onSelect(apt, e.currentTarget)}
      {...listeners}
      sx={{
        position: 'absolute',
        top: ((start - open * 60) / 60) * HOUR_HEIGHT + 1,
        height,
        left: `calc(${(100 / columns) * column}% + 4px)`,
        width: `calc(${100 / columns}% - 8px)`,
        zIndex: isDragging ? 5 : 2,
        px: 1.25,
        py: height < 48 ? 0 : 0.5,
        display: 'flex',
        flexDirection: oneLine ? 'row' : 'column',
        alignItems: oneLine ? 'center' : 'stretch',
        justifyContent: oneLine ? 'flex-start' : 'center',
        gap: oneLine ? 1 : 0,
        overflow: 'hidden',
        textAlign: 'left',
        font: 'inherit',
        fontSize: 13,
        lineHeight: 1.3,
        whiteSpace: oneLine ? 'nowrap' : 'normal',
        borderRadius: 2,
        border: '1px solid',
        borderStyle: stage === 'noshow' ? 'dashed' : 'solid',
        cursor: isDragging ? 'grabbing' : 'pointer',
        boxShadow: isDragging ? 6 : 0,
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
        // A long press starts a move on a tablet; it must not also select text.
        userSelect: 'none',
        WebkitTouchCallout: 'none',
      }}
      style={{ background: look.bg, color: look.ink, borderColor: look.line }}
    >
      <Box
        component="span"
        dir="auto"
        sx={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' }}
      >
        {apt.patient_name || `Patient #${apt.patient_id}`}
      </Box>
      <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {detail}
      </Box>
    </Box>
  );
}

function Column({ id, name, items, open, close, onBook, onSelect }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  const slots = [];
  for (let m = open * 60; m < close * 60; m += 30) slots.push(m);

  return (
    <Box
      ref={setNodeRef}
      sx={{
        position: 'relative',
        height: (close - open) * HOUR_HEIGHT,
        borderLeft: '1px solid',
        borderColor: 'divider',
        bgcolor: isOver ? 'action.hover' : 'transparent',
      }}
    >
      {slots.map((m) => (
        <Box
          key={m}
          component="button"
          type="button"
          // Reached by pointer. From the keyboard, New appointment does the same
          // job without thirty stops on the way.
          tabIndex={-1}
          aria-label={`Book ${timeLabel(m)} with ${name}`}
          onClick={() => onBook(fromMinutes(m))}
          sx={{
            display: 'block',
            width: '100%',
            height: HOUR_HEIGHT / 2,
            p: 0,
            border: 0,
            borderBottom: '1px solid',
            borderBottomColor: 'divider',
            borderBottomStyle: m % 60 === 0 ? 'dotted' : 'solid',
            bgcolor: 'transparent',
            font: 'inherit',
            fontSize: 14,
            fontWeight: 600,
            color: 'transparent',
            cursor: 'pointer',
            '@media (hover: hover)': {
              '&:hover': { color: 'primary.onSoft', bgcolor: 'primary.soft' },
            },
          }}
        >
          Book {timeLabel(m)}
        </Box>
      ))}
      {items.map((item) => (
        <Block key={item.apt.id} item={item} open={open} onSelect={onSelect} />
      ))}
    </Box>
  );
}

/**
 * One day, one column per dentist.
 *
 * Press an empty time to book it; drag a booking to move it, up and down for
 * the time, sideways for the dentist.
 */
function DayView({ date, appointments, providers, hours, onBook, onSelect, onMove }) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // A press held a moment, so a swipe still scrolls the page.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } })
  );
  const shown = useMemo(() => appointments.filter((a) => a.status !== 'cancelled'), [appointments]);
  const { open, close } = visibleHours(hours, shown);

  const columns = useMemo(() => {
    const list = providers.map((p) => ({ id: String(p.id), providerId: p.id, name: p.name }));
    shown.forEach((apt) => {
      const key = columnKey(apt.provider_id);
      if (list.some((c) => c.id === key)) return;
      // Someone who has since left, or a booking nobody is down for: still a
      // person in the chair today, so still a column.
      list.push({
        id: key,
        providerId: key === NO_DENTIST ? null : apt.provider_id,
        name: key === NO_DENTIST ? 'No dentist set' : apt.provider_name || 'Dentist',
      });
    });
    if (list.length === 0) list.push({ id: NO_DENTIST, providerId: null, name: 'All bookings' });
    return list.map((c) => ({
      ...c,
      items: layOut(shown.filter((a) => columnKey(a.provider_id) === c.id)),
    }));
  }, [providers, shown]);

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const showNow = date === today && nowMinutes >= open * 60 && nowMinutes < close * 60;

  const handleDragEnd = ({ active, over, delta }) => {
    const { apt } = active.data.current;
    const target = columns.find((c) => c.id === over?.id);
    if (!target) return; // let go outside the calendar: nothing moves
    const start = toMinutes(apt.appointment_time);
    const length = Number(apt.duration) || 30;
    const moved = start + Math.round(delta.y / SNAP_PX) * SNAP_MINUTES;
    const next = Math.max(open * 60, Math.min(moved, close * 60 - length));
    const sameColumn = target.id === columnKey(apt.provider_id);
    if (next === start && sameColumn) return;
    onMove(apt, {
      appointment_time: fromMinutes(next),
      provider_id: target.providerId,
      provider_name: target.providerId ? target.name : '',
    });
  };

  const grid = `${GUTTER}px repeat(${columns.length}, minmax(150px, 1fr))`;

  return (
    <Paper
      elevation={0}
      sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3, overflowX: 'auto' }}
    >
      <Box sx={{ minWidth: GUTTER + columns.length * 150 }}>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: grid,
            borderBottom: '1px solid',
            borderColor: 'divider',
            mb: 1.5,
          }}
        >
          <span />
          {columns.map((c) => (
            <Box
              key={c.id}
              sx={{ px: 1.75, py: 1.5, borderLeft: '1px solid', borderColor: 'divider' }}
            >
              <Typography component="span" dir="auto" sx={{ fontWeight: 600, mr: 1 }}>
                {c.name}
              </Typography>
              <Typography component="span" sx={{ fontSize: 13, color: 'text.secondary' }}>
                {c.items.length} patient{c.items.length === 1 ? '' : 's'}
              </Typography>
            </Box>
          ))}
        </Box>

        <DndContext
          sensors={sensors}
          modifiers={[snap]}
          collisionDetection={pointerWithin}
          onDragEnd={handleDragEnd}
        >
          <Box sx={{ position: 'relative', display: 'grid', gridTemplateColumns: grid }}>
            <Box>
              {Array.from({ length: close - open }, (_, i) => open + i).map((hour) => (
                <Typography
                  key={hour}
                  sx={{
                    height: HOUR_HEIGHT,
                    pr: 1.25,
                    textAlign: 'right',
                    fontSize: 13,
                    lineHeight: 1,
                    color: 'text.secondary',
                  }}
                >
                  {hourLabel(hour)}
                </Typography>
              ))}
            </Box>
            {columns.map((c) => (
              <Column
                key={c.id}
                id={c.id}
                name={c.name}
                items={c.items}
                open={open}
                close={close}
                onSelect={onSelect}
                onBook={(time) =>
                  onBook({ appointment_time: time, provider_id: c.providerId || '' })
                }
              />
            ))}
            {showNow && (
              <Box
                aria-hidden
                sx={{
                  position: 'absolute',
                  zIndex: 3,
                  left: GUTTER - 8,
                  right: 0,
                  top: ((nowMinutes - open * 60) / 60) * HOUR_HEIGHT,
                  height: 2,
                  bgcolor: 'error.main',
                  pointerEvents: 'none',
                }}
              />
            )}
          </Box>
        </DndContext>
      </Box>
    </Paper>
  );
}

export default DayView;
