import React, { useMemo } from 'react';
import { Box, ButtonBase, Paper, Typography } from '@mui/material';
import { addDays, eachDayOfInterval, format, isToday } from 'date-fns';
import {
  fromMinutes,
  hourLabel,
  isClosedOn,
  layOut,
  timeLabel,
  visibleHours,
} from '../../utils/clinicHours';
import { stageOf, useStageLook } from './DayView';

const HOUR_HEIGHT = 56;
const GUTTER = 56;

/** Seven days side by side. Press a day's name to open it, a gap to book it. */
function WeekView({ currentWeekStart, appointments, hours, onDateSelect, onBook, onSelect }) {
  const looks = useStageLook();
  const days = useMemo(
    () => eachDayOfInterval({ start: currentWeekStart, end: addDays(currentWeekStart, 6) }),
    [currentWeekStart]
  );
  const shown = useMemo(() => appointments.filter((a) => a.status !== 'cancelled'), [appointments]);
  const { open, close } = visibleHours(hours, shown);
  const height = (close - open) * HOUR_HEIGHT;
  const grid = `${GUTTER}px repeat(7, minmax(110px, 1fr))`;

  return (
    <Paper
      elevation={0}
      sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3, overflowX: 'auto' }}
    >
      <Box sx={{ minWidth: GUTTER + 7 * 110 }}>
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
          {days.map((day) => {
            const date = format(day, 'yyyy-MM-dd');
            const closed = isClosedOn(hours, date);
            return (
              <ButtonBase
                key={date}
                onClick={() => onDateSelect(date)}
                sx={{
                  py: 1.25,
                  flexDirection: 'column',
                  borderLeft: '1px solid',
                  borderColor: 'divider',
                  color: isToday(day) ? 'primary.onSoft' : 'text.primary',
                  bgcolor: isToday(day) ? 'primary.soft' : 'transparent',
                  '&:hover': { bgcolor: isToday(day) ? 'primary.soft' : 'action.hover' },
                }}
              >
                <Typography sx={{ fontWeight: 600 }}>{format(day, 'EEE d')}</Typography>
                {closed && (
                  <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>Closed</Typography>
                )}
              </ButtonBase>
            );
          })}
        </Box>

        <Box sx={{ display: 'grid', gridTemplateColumns: grid }}>
          <Box>
            {Array.from({ length: close - open }, (_, i) => open + i).map((hour) => (
              <Typography
                key={hour}
                sx={{
                  height: HOUR_HEIGHT,
                  pr: 1,
                  textAlign: 'right',
                  fontSize: 12,
                  lineHeight: 1,
                  color: 'text.secondary',
                }}
              >
                {hourLabel(hour)}
              </Typography>
            ))}
          </Box>
          {days.map((day) => {
            const date = format(day, 'yyyy-MM-dd');
            return (
              <Box
                key={date}
                onClick={(e) => {
                  const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
                  const half = Math.floor(y / (HOUR_HEIGHT / 2));
                  onBook({
                    appointment_date: date,
                    appointment_time: fromMinutes(open * 60 + half * 30),
                  });
                }}
                sx={(theme) => ({
                  position: 'relative',
                  height,
                  cursor: 'pointer',
                  borderLeft: '1px solid',
                  borderColor: 'divider',
                  bgcolor: isClosedOn(hours, date) ? 'action.hover' : 'transparent',
                  backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${
                    HOUR_HEIGHT - 1
                  }px, ${theme.palette.divider} ${HOUR_HEIGHT - 1}px, ${
                    theme.palette.divider
                  } ${HOUR_HEIGHT}px)`,
                })}
              >
                {layOut(shown.filter((a) => a.appointment_date === date)).map(
                  ({ apt, start, end, column, columns }) => {
                    const look = looks[stageOf(apt)];
                    return (
                      <Box
                        key={apt.id}
                        component="button"
                        type="button"
                        title={`${timeLabel(start)} ${apt.patient_name || ''}${
                          apt.provider_name ? `, ${apt.provider_name}` : ''
                        }`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelect(apt, e.currentTarget);
                        }}
                        sx={{
                          position: 'absolute',
                          top: ((start - open * 60) / 60) * HOUR_HEIGHT + 1,
                          height: Math.max(((end - start) / 60) * HOUR_HEIGHT - 3, 20),
                          left: `calc(${(100 / columns) * column}% + 2px)`,
                          width: `calc(${100 / columns}% - 4px)`,
                          px: 0.75,
                          py: 0,
                          overflow: 'hidden',
                          textAlign: 'left',
                          font: 'inherit',
                          fontSize: 12,
                          lineHeight: 1.35,
                          borderRadius: 1.5,
                          border: '1px solid',
                          cursor: 'pointer',
                        }}
                        style={{ background: look.bg, color: look.ink, borderColor: look.line }}
                      >
                        <Box
                          component="span"
                          dir="auto"
                          sx={{
                            display: 'block',
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {apt.patient_name || `Patient #${apt.patient_id}`}
                        </Box>
                        {end - start >= 45 && timeLabel(start)}
                      </Box>
                    );
                  }
                )}
              </Box>
            );
          })}
        </Box>
      </Box>
    </Paper>
  );
}

export default WeekView;
