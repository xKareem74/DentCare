import React, { useMemo } from 'react';
import { clickable } from '../../utils/clickable';
import { useStatusStyles } from '../../theme/statusTokens';
import { Box, Chip, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import HowToRegIcon from '@mui/icons-material/HowToReg';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { format, addWeeks, subWeeks, eachDayOfInterval, addDays, isToday } from 'date-fns';
import { motion } from 'framer-motion';
import { getColorByProcedureCode } from '../../data/procedures';

const HOUR_HEIGHT = 60;
// The grid has to span everything the time picker can book, or a late evening
// appointment is saved and then never drawn.
const START_HOUR = 6; // 6 AM
const END_HOUR = 24; // midnight
const HOURS = Array.from({ length: END_HOUR - START_HOUR }, (_, i) => START_HOUR + i);

const formatHourLabel = (hour) => {
  const period = hour >= 12 ? 'PM' : 'AM';
  const h = hour % 12 || 12;
  return `${h} ${period}`;
};

// Parse "HH:MM" or "H:MM AM/PM" to fractional hours (e.g. 9.5 for 9:30)
const parseTimeToHours = (time) => {
  if (!time || typeof time !== 'string') return null;
  // Handle 12-hour format
  const ampmMatch = time.match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (ampmMatch) {
    let h = parseInt(ampmMatch[1], 10);
    const m = parseInt(ampmMatch[2], 10);
    const period = ampmMatch[3].toUpperCase();
    if (period === 'PM' && h !== 12) h += 12;
    if (period === 'AM' && h === 12) h = 0;
    return h + m / 60;
  }
  // Handle 24-hour format
  const [hours, minutes] = time.split(':').map(Number);
  if (isNaN(hours)) return null;
  return hours + (minutes || 0) / 60;
};

const formatTime12 = (time24) => {
  if (!time24 || typeof time24 !== 'string') return time24;
  if (time24.includes('AM') || time24.includes('PM')) return time24;
  const [hours, minutes] = time24.split(':').map(Number);
  if (isNaN(hours) || isNaN(minutes)) return time24;
  const period = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 || 12;
  return `${hour12}:${minutes.toString().padStart(2, '0')} ${period}`;
};

function WeekView({
  currentWeekStart,
  appointments,
  patientsMap,
  selectedDate,
  onDateSelect,
  onWeekChange,
  onEditAppointment,
}) {
  // One shared definition — see src/theme/statusTokens.js.
  const getStatusColor = useStatusStyles().appointment;

  const weekDays = useMemo(
    () => eachDayOfInterval({ start: currentWeekStart, end: addDays(currentWeekStart, 6) }),
    [currentWeekStart]
  );

  // Group appointments by day
  const appointmentsByDay = useMemo(() => {
    const map = {};
    weekDays.forEach((day) => {
      const dateStr = format(day, 'yyyy-MM-dd');
      map[dateStr] = [];
    });
    appointments.forEach((apt) => {
      if (map[apt.appointment_date]) {
        map[apt.appointment_date].push(apt);
      }
    });
    return map;
  }, [appointments, weekDays]);

  // Current time indicator position
  const now = new Date();
  const nowHours = now.getHours() + now.getMinutes() / 60;
  const showNowLine = nowHours >= START_HOUR && nowHours < END_HOUR;
  const nowTop = (nowHours - START_HOUR) * HOUR_HEIGHT;

  const weekLabel = `${format(currentWeekStart, 'd MMM')} – ${format(addDays(currentWeekStart, 6), 'd MMM yyyy')}`;

  return (
    <Box>
      {/* Week Navigation Header */}
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 2 }}>
        <IconButton
          aria-label="Previous week"
          onClick={() => onWeekChange(subWeeks(currentWeekStart, 1))}
          sx={{ bgcolor: 'background.default', '&:hover': { bgcolor: 'action.hover' } }}
        >
          <ChevronLeftIcon />
        </IconButton>
        <Typography variant="h6" fontWeight={700} sx={{ letterSpacing: '-0.01em' }}>
          {weekLabel}
        </Typography>
        <IconButton
          aria-label="Next week"
          onClick={() => onWeekChange(addWeeks(currentWeekStart, 1))}
          sx={{ bgcolor: 'background.default', '&:hover': { bgcolor: 'action.hover' } }}
        >
          <ChevronRightIcon />
        </IconButton>
      </Stack>

      {/* Time Grid */}
      <Box
        sx={{
          overflowX: 'auto',
          border: '1px solid',
          borderColor: 'divider',
          borderRadius: 3,
          bgcolor: 'background.paper',
        }}
      >
        {/* Day Column Headers */}
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: '60px repeat(7, 1fr)',
            borderBottom: '2px solid',
            borderColor: 'divider',
            position: 'sticky',
            top: 0,
            bgcolor: 'background.paper',
            zIndex: 2,
          }}
        >
          {/* Empty corner cell */}
          <Box sx={{ p: 1, borderRight: '1px solid', borderColor: 'divider' }} />
          {weekDays.map((day) => {
            const dateStr = format(day, 'yyyy-MM-dd');
            const today = isToday(day);
            const selected = selectedDate === dateStr;
            return (
              <Box
                key={dateStr}
                {...clickable(() => onDateSelect(dateStr))}
                sx={{
                  p: 1.5,
                  textAlign: 'center',
                  cursor: 'pointer',
                  borderRight: '1px solid',
                  borderColor: 'divider',
                  bgcolor: selected ? '#f5f3ff' : today ? '#fafafe' : 'transparent',
                  borderBottom: selected
                    ? '3px solid #4F46E5'
                    : today
                      ? '3px solid #E0E7FF'
                      : '3px solid transparent',
                  transition: 'all 0.15s ease',
                  '&:hover': { bgcolor: 'background.default' },
                }}
              >
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 600,
                    fontSize: 11,
                    textTransform: 'uppercase',
                    color: selected ? '#7c3aed' : today ? '#8b5cf6' : 'text.disabled',
                    letterSpacing: 0.5,
                  }}
                >
                  {format(day, 'EEE')}
                </Typography>
                <Typography
                  variant="h6"
                  sx={{
                    fontWeight: today || selected ? 800 : 600,
                    fontSize: 18,
                    color: selected ? '#7c3aed' : today ? '#8b5cf6' : '#334155',
                    lineHeight: 1.3,
                  }}
                >
                  {format(day, 'd')}
                </Typography>
                {today && (
                  <Box
                    sx={{
                      width: 6,
                      height: 6,
                      borderRadius: '50%',
                      bgcolor: 'primary.main',
                      mx: 'auto',
                      mt: 0.25,
                    }}
                  />
                )}
              </Box>
            );
          })}
        </Box>

        {/* Time Rows + Appointment Grid */}
        <Box sx={{ position: 'relative' }}>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: '60px repeat(7, 1fr)',
            }}
          >
            {/* Time label column + day columns for each hour */}
            {HOURS.map((hour) => (
              <React.Fragment key={hour}>
                {/* Time label */}
                <Box
                  sx={{
                    height: HOUR_HEIGHT,
                    borderRight: '1px solid',
                    borderColor: 'divider',
                    borderBottom: '1px solid',
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'flex-end',
                    pr: 1,
                    pt: 0.25,
                  }}
                >
                  <Typography
                    variant="caption"
                    sx={{ fontSize: 10, color: 'text.disabled', fontWeight: 500 }}
                  >
                    {formatHourLabel(hour)}
                  </Typography>
                </Box>
                {/* Day cells */}
                {weekDays.map((day) => {
                  const dateStr = format(day, 'yyyy-MM-dd');
                  const today = isToday(day);
                  const selected = selectedDate === dateStr;
                  return (
                    <Box
                      key={`${dateStr}-${hour}`}
                      sx={{
                        height: HOUR_HEIGHT,
                        borderRight: '1px solid',
                        borderColor: 'divider',
                        borderBottom: '1px solid',
                        position: 'relative',
                        bgcolor: selected
                          ? 'rgba(139,92,246,0.03)'
                          : today
                            ? 'rgba(139,92,246,0.015)'
                            : 'transparent',
                      }}
                    />
                  );
                })}
              </React.Fragment>
            ))}
          </Box>

          {/* Appointment blocks overlay */}
          <Box
            sx={{
              position: 'absolute',
              top: 0,
              left: 60,
              right: 0,
              bottom: 0,
              pointerEvents: 'none',
            }}
          >
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: 'repeat(7, 1fr)',
                height: '100%',
                position: 'relative',
              }}
            >
              {weekDays.map((day) => {
                const dateStr = format(day, 'yyyy-MM-dd');
                const dayApts = appointmentsByDay[dateStr] || [];
                const today = isToday(day);

                return (
                  <Box key={dateStr} sx={{ position: 'relative' }}>
                    {/* Now indicator for today */}
                    {today && showNowLine && (
                      <Box
                        sx={{
                          position: 'absolute',
                          top: nowTop,
                          left: 0,
                          right: 0,
                          zIndex: 1,
                          pointerEvents: 'none',
                        }}
                      >
                        <Box sx={{ display: 'flex', alignItems: 'center' }}>
                          <Box
                            sx={{
                              width: 8,
                              height: 8,
                              borderRadius: '50%',
                              bgcolor: 'error.main',
                              flexShrink: 0,
                              ml: '-4px',
                            }}
                          />
                          <Box sx={{ height: 2, bgcolor: 'error.main', flex: 1 }} />
                        </Box>
                      </Box>
                    )}

                    {/* Appointment blocks with overlap detection */}
                    {(() => {
                      // Compute overlap columns for side-by-side rendering
                      const parsed = dayApts
                        .map((apt) => {
                          const startH = parseTimeToHours(apt.appointment_time);
                          if (startH === null || startH < START_HOUR) return null;
                          const dur = apt.duration || 30;
                          return { ...apt, startH, endH: startH + dur / 60 };
                        })
                        .filter(Boolean)
                        .sort((a, b) => a.startH - b.startH || a.endH - b.endH);

                      // Greedy column assignment + cluster grouping
                      const colMap = new Map();
                      const clusters = [];
                      parsed.forEach((apt) => {
                        // Find or create cluster
                        let cluster = clusters.find((c) => c.some((a) => a.endH > apt.startH));
                        if (!cluster) {
                          cluster = [];
                          clusters.push(cluster);
                        }
                        // Assign column: find first free column
                        const usedCols = new Set(
                          cluster
                            .filter((a) => a.endH > apt.startH)
                            .map((a) => colMap.get(a.id).col)
                        );
                        let col = 0;
                        while (usedCols.has(col)) col++;
                        cluster.push(apt);
                        colMap.set(apt.id, { col });
                      });
                      // Compute totalCols per cluster
                      clusters.forEach((cluster) => {
                        const maxCol = Math.max(...cluster.map((a) => colMap.get(a.id).col)) + 1;
                        cluster.forEach((a) => {
                          colMap.get(a.id).totalCols = maxCol;
                        });
                      });

                      return parsed.map((apt, aptIndex) => {
                        const top = (apt.startH - START_HOUR) * HOUR_HEIGHT;
                        const height = Math.max((apt.endH - apt.startH) * HOUR_HEIGHT, 24);
                        const procColor = apt.procedure_code
                          ? getColorByProcedureCode(apt.procedure_code)
                          : '#4F46E5';
                        const statusColors = getStatusColor(apt.status);
                        const patient = patientsMap[apt.patient_id];
                        const isCompact = height < 44;
                        const { col, totalCols } = colMap.get(apt.id) || { col: 0, totalCols: 1 };
                        const colWidth = 100 / totalCols;

                        return (
                          <motion.div
                            key={apt.id}
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ delay: aptIndex * 0.03, duration: 0.2 }}
                            style={{
                              position: 'absolute',
                              top,
                              left: `${col * colWidth}%`,
                              width: `${colWidth}%`,
                              height,
                              zIndex: 1,
                              pointerEvents: 'auto',
                              paddingLeft: 2,
                              paddingRight: 2,
                              boxSizing: 'border-box',
                            }}
                          >
                            <Box
                              {...clickable(() => {
                                if (onEditAppointment) onEditAppointment(apt);
                              })}
                              sx={{
                                height: '100%',
                                borderRadius: 1.5,
                                borderLeft: `3px solid ${procColor}`,
                                bgcolor: `${procColor}12`,
                                px: 0.75,
                                py: 0.25,
                                overflow: 'hidden',
                                cursor: 'pointer',
                                transition: 'all 0.15s ease',
                                border: `1px solid ${procColor}30`,
                                borderLeftWidth: 3,
                                borderLeftColor: procColor,
                                '&:hover': {
                                  bgcolor: `${procColor}22`,
                                  boxShadow: `0 2px 8px ${procColor}25`,
                                  transform: 'scale(1.02)',
                                },
                              }}
                            >
                              {isCompact ? (
                                <Stack
                                  direction="row"
                                  spacing={0.5}
                                  alignItems="center"
                                  sx={{ height: '100%' }}
                                >
                                  <Typography
                                    noWrap
                                    sx={{
                                      fontSize: 10,
                                      fontWeight: 600,
                                      color: 'text.primary',
                                      lineHeight: 1.2,
                                    }}
                                  >
                                    {formatTime12(apt.appointment_time)}{' '}
                                    {patient
                                      ? `${patient.first_name} ${patient.last_name?.[0] || ''}.`
                                      : ''}
                                  </Typography>
                                </Stack>
                              ) : (
                                <>
                                  <Stack
                                    direction="row"
                                    justifyContent="space-between"
                                    alignItems="center"
                                    spacing={0.5}
                                  >
                                    <Stack
                                      direction="row"
                                      spacing={0.25}
                                      alignItems="center"
                                      sx={{ minWidth: 0 }}
                                    >
                                      <Typography
                                        noWrap
                                        sx={{
                                          fontSize: 10,
                                          fontWeight: 600,
                                          color: 'text.secondary',
                                          lineHeight: 1.2,
                                        }}
                                      >
                                        {formatTime12(apt.appointment_time)}
                                      </Typography>
                                      {/* Read-only here — the blocks are too
                                          small to click accurately. Toggling
                                          lives on the day and agenda cards. */}
                                      {Boolean(apt.confirmed) && (
                                        <Tooltip title="Patient confirmed">
                                          <HowToRegIcon sx={{ fontSize: 11, color: 'info.main' }} />
                                        </Tooltip>
                                      )}
                                    </Stack>
                                    <Chip
                                      label={apt.status}
                                      size="small"
                                      sx={{
                                        height: 14,
                                        fontSize: 8,
                                        fontWeight: 700,
                                        bgcolor: statusColors.bg,
                                        color: statusColors.color,
                                        textTransform: 'capitalize',
                                        '& .MuiChip-label': { px: 0.5 },
                                      }}
                                    />
                                  </Stack>
                                  <Typography
                                    noWrap
                                    sx={{
                                      fontSize: 11,
                                      fontWeight: 700,
                                      color: 'text.primary',
                                      lineHeight: 1.3,
                                      mt: 0.25,
                                    }}
                                  >
                                    {patient
                                      ? `${patient.first_name} ${patient.last_name}`
                                      : `Patient #${apt.patient_id}`}
                                  </Typography>
                                  {/* Whose block it is. A coloured dot rather
                                      than the name: these blocks are minutes
                                      wide and the provider's own colour already
                                      identifies them on the grid. */}
                                  {apt.provider_name && (
                                    <Stack
                                      direction="row"
                                      spacing={0.4}
                                      alignItems="center"
                                      sx={{ mt: 0.25, minWidth: 0 }}
                                    >
                                      <Box
                                        sx={{
                                          width: 6,
                                          height: 6,
                                          borderRadius: '50%',
                                          flexShrink: 0,
                                          bgcolor: apt.provider_color || '#4F46E5',
                                        }}
                                      />
                                      <Typography
                                        noWrap
                                        sx={{
                                          fontSize: 9,
                                          color: 'text.secondary',
                                          lineHeight: 1.2,
                                        }}
                                      >
                                        {apt.provider_name}
                                      </Typography>
                                    </Stack>
                                  )}
                                  {!isCompact && apt.procedure_name && height >= 58 && (
                                    <Typography
                                      noWrap
                                      sx={{
                                        fontSize: 9,
                                        color: procColor,
                                        fontWeight: 500,
                                        lineHeight: 1.2,
                                        mt: 0.25,
                                      }}
                                    >
                                      {apt.procedure_name}
                                    </Typography>
                                  )}
                                </>
                              )}
                            </Box>
                          </motion.div>
                        );
                      });
                    })()}
                  </Box>
                );
              })}
            </Box>
          </Box>
        </Box>
      </Box>
    </Box>
  );
}

export default WeekView;
