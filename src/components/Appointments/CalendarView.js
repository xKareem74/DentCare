import React from 'react';
import { clickable } from '../../utils/clickable';
import { Box, IconButton, Stack, Typography } from '@mui/material';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import {
  format,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  isSameMonth,
  isSameDay,
  isToday,
  addMonths,
  subMonths,
} from 'date-fns';
import { motion } from 'framer-motion';

const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function CalendarView({ currentMonth, appointments, onDateSelect, selectedDate, onMonthChange }) {
  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const calendarStart = startOfWeek(monthStart);
  const calendarEnd = endOfWeek(monthEnd);

  const days = eachDayOfInterval({ start: calendarStart, end: calendarEnd });

  // Count appointments per day
  const appointmentCounts = {};
  appointments.forEach((apt) => {
    const date = apt.appointment_date;
    appointmentCounts[date] = (appointmentCounts[date] || 0) + 1;
  });

  const getStatusColor = (dateStr) => {
    const dayAppointments = appointments.filter((apt) => apt.appointment_date === dateStr);
    if (dayAppointments.length === 0) return null;

    const hasScheduled = dayAppointments.some((apt) => apt.status === 'scheduled');
    const hasCompleted = dayAppointments.some((apt) => apt.status === 'completed');
    const hasCancelled = dayAppointments.some((apt) => apt.status === 'cancelled');

    if (hasScheduled) return '#4338CA';
    if (hasCompleted) return '#059669';
    if (hasCancelled) return '#DC2626';
    return '#5B616E';
  };

  return (
    <Box>
      {/* Header with month navigation */}
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 2.5 }}>
        <IconButton
          aria-label="Previous month"
          onClick={() => onMonthChange(subMonths(currentMonth, 1))}
          sx={{
            bgcolor: 'background.default',
            '&:hover': { bgcolor: 'action.hover' },
          }}
        >
          <ChevronLeftIcon />
        </IconButton>
        <Typography variant="h6" fontWeight={700} sx={{ letterSpacing: '-0.01em' }}>
          {format(currentMonth, 'MMMM yyyy')}
        </Typography>
        <IconButton
          aria-label="Next month"
          onClick={() => onMonthChange(addMonths(currentMonth, 1))}
          sx={{
            bgcolor: 'background.default',
            '&:hover': { bgcolor: 'action.hover' },
          }}
        >
          <ChevronRightIcon />
        </IconButton>
      </Stack>

      {/* Day names header */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          gap: 0.5,
          mb: 1,
        }}
      >
        {dayNames.map((day) => (
          <Box
            key={day}
            sx={{
              textAlign: 'center',
              py: 1,
              fontWeight: 700,
              color: 'text.disabled',
              fontSize: 11,
              textTransform: 'uppercase',
              letterSpacing: 0.5,
            }}
          >
            {day}
          </Box>
        ))}
      </Box>

      {/* Calendar grid */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          gap: 0.5,
        }}
      >
        {days.map((day, index) => {
          const dateStr = format(day, 'yyyy-MM-dd');
          const count = appointmentCounts[dateStr] || 0;
          const isCurrentMonth = isSameMonth(day, currentMonth);
          const isSelected = selectedDate && isSameDay(day, new Date(selectedDate));
          const todayDate = isToday(day);
          const statusColor = getStatusColor(dateStr);

          return (
            <motion.div
              key={dateStr}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: index * 0.008, duration: 0.2 }}
            >
              <Box
                {...clickable(() => onDateSelect(dateStr), 'Select this date')}
                sx={{
                  aspectRatio: '1',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: 2.5,
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                  position: 'relative',
                  backgroundColor: isSelected
                    ? '#4338CA'
                    : todayDate
                      ? 'action.selected'
                      : 'transparent',
                  color: isSelected ? 'white' : !isCurrentMonth ? 'text.disabled' : 'text.primary',
                  border: todayDate && !isSelected ? '2px solid #4338CA' : '2px solid transparent',
                  '&:hover': {
                    backgroundColor: isSelected ? '#4338CA' : 'action.hover',
                    transform: 'scale(1.08)',
                    boxShadow: isSelected ? '0 4px 12px rgba(139, 92, 246, 0.4)' : 'none',
                  },
                }}
              >
                <Typography
                  variant="body2"
                  sx={{
                    fontWeight: todayDate || isSelected ? 700 : 500,
                    fontSize: 13,
                  }}
                >
                  {format(day, 'd')}
                </Typography>
                {count > 0 && (
                  <Box
                    sx={{
                      display: 'flex',
                      gap: 0.3,
                      mt: 0.4,
                    }}
                  >
                    {count <= 3 ? (
                      Array.from({ length: count }).map((_, i) => (
                        <Box
                          key={i}
                          sx={{
                            width: 5,
                            height: 5,
                            borderRadius: '50%',
                            backgroundColor: isSelected ? 'rgba(255,255,255,0.8)' : statusColor,
                          }}
                        />
                      ))
                    ) : (
                      <Typography
                        variant="caption"
                        sx={{
                          fontSize: 9,
                          fontWeight: 700,
                          color: isSelected ? 'rgba(255,255,255,0.9)' : statusColor,
                          bgcolor: isSelected ? 'transparent' : `${statusColor}20`,
                          px: 0.5,
                          borderRadius: 0.5,
                        }}
                      >
                        {count}
                      </Typography>
                    )}
                  </Box>
                )}
              </Box>
            </motion.div>
          );
        })}
      </Box>

      {/* Legend */}
      <Stack
        direction="row"
        spacing={3}
        sx={{ mt: 2.5, pt: 2, borderTop: '1px solid', borderColor: 'divider' }}
        justifyContent="center"
      >
        <Stack direction="row" spacing={0.75} alignItems="center">
          <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: 'primary.main' }} />
          <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: 11 }}>
            Scheduled
          </Typography>
        </Stack>
        <Stack direction="row" spacing={0.75} alignItems="center">
          <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: 'success.main' }} />
          <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: 11 }}>
            Completed
          </Typography>
        </Stack>
        <Stack direction="row" spacing={0.75} alignItems="center">
          <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: 'error.main' }} />
          <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: 11 }}>
            Cancelled
          </Typography>
        </Stack>
      </Stack>
    </Box>
  );
}

export default CalendarView;
