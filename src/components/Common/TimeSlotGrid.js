import React, { useState, useCallback } from 'react';
import { clickable } from '../../utils/clickable';
import { Box, Chip, Stack, Tooltip, Typography } from '@mui/material';

// Generate time slots in 12-hour format
const generateTimeSlots = (startHour = 6, endHour = 21, interval = 30) => {
  const slots = [];
  for (let hour = startHour; hour <= endHour; hour++) {
    for (let min = 0; min < 60; min += interval) {
      if (hour === endHour && min > 0) break;
      const h12 = hour > 12 ? hour - 12 : hour === 0 ? 12 : hour;
      const period = hour >= 12 ? 'PM' : 'AM';
      const label = `${h12}:${min.toString().padStart(2, '0')} ${period}`;
      const value = `${hour.toString().padStart(2, '0')}:${min.toString().padStart(2, '0')}`;
      slots.push({ label, value });
    }
  }
  return slots;
};

// Time grid sections
const timeGridSections = [
  { label: 'Morning', start: 6, end: 11, icon: '\u{1F305}' },
  { label: 'Afternoon', start: 12, end: 16, icon: '\u{2600}\u{FE0F}' },
  { label: 'Evening', start: 17, end: 21, icon: '\u{1F319}' },
];

// Convert "HH:MM" to total minutes for comparison
const timeToMinutes = (time) => {
  if (!time) return 0;
  const [h, m] = time.split(':').map(Number);
  return h * 60 + (m || 0);
};

// Convert 24h time to display label
export const getTimeLabel = (time24) => {
  if (!time24) return '';
  const [hours, minutes] = time24.split(':').map(Number);
  if (isNaN(hours)) return time24;
  const h12 = hours > 12 ? hours - 12 : hours === 0 ? 12 : hours;
  const period = hours >= 12 ? 'PM' : 'AM';
  return `${h12}:${(minutes || 0).toString().padStart(2, '0')} ${period}`;
};

const DURATION_PRESETS = [15, 30, 45, 60, 90, 120];

const formatDuration = (mins) => {
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
};

/**
 * TimeSlotGrid - Visual time slot picker with morning/afternoon/evening sections.
 *
 * Props:
 *   value          - Selected start time in "HH:MM" 24h format
 *   onChange        - Callback(timeValue) when start time is selected
 *   bookedSlots     - Array of { time, patient } for occupied slots
 *   interval        - Slot interval in minutes (default 30)
 *   maxHeight       - Max height of scrollable area (default 200)
 *   rangeMode       - Enable click-to-click range selection (default false)
 *   duration        - Current duration in minutes (used in range mode)
 *   onDurationChange - Callback(durationMinutes) when duration changes via range or preset
 */
function TimeSlotGrid({
  value,
  onChange,
  bookedSlots = [],
  interval = 30,
  maxHeight = 200,
  rangeMode = false,
  duration,
  onDurationChange,
}) {
  const timeSlots = React.useMemo(() => generateTimeSlots(6, 21, interval), [interval]);
  const [pendingStart, setPendingStart] = useState(null); // waiting for second click

  const bookedTimeSet = new Set(bookedSlots.map((s) => s.time));
  const getBookedPatient = (time) => {
    const slot = bookedSlots.find((s) => s.time === time);
    return slot ? slot.patient : null;
  };

  // Compute end time from value + duration for range highlight
  const startMinutes = value ? timeToMinutes(value) : null;
  const endMinutes = startMinutes !== null && duration ? startMinutes + duration : null;

  const isInRange = useCallback(
    (slotValue) => {
      if (!rangeMode || startMinutes === null || endMinutes === null) return false;
      const slotMin = timeToMinutes(slotValue);
      return slotMin >= startMinutes && slotMin < endMinutes;
    },
    [rangeMode, startMinutes, endMinutes]
  );

  const handleSlotClick = useCallback(
    (slotValue) => {
      if (!rangeMode) {
        // Simple mode: just select the time
        if (onChange) onChange(slotValue);
        return;
      }

      // Range mode
      if (!pendingStart) {
        // First click: set start time
        setPendingStart(slotValue);
        if (onChange) onChange(slotValue);
      } else {
        // Second click: calculate duration from pendingStart to this slot
        const startMin = timeToMinutes(pendingStart);
        const endMin = timeToMinutes(slotValue);

        if (endMin > startMin) {
          // Valid range: end is after start
          const dur = endMin - startMin + interval; // include the clicked slot
          if (onDurationChange) onDurationChange(dur);
        } else if (endMin < startMin) {
          // Clicked before start: treat as new start
          if (onChange) onChange(slotValue);
          setPendingStart(slotValue);
          return;
        } else {
          // Same slot clicked: set minimum duration
          if (onDurationChange) onDurationChange(interval);
        }
        setPendingStart(null);
      }
    },
    [rangeMode, pendingStart, onChange, onDurationChange, interval]
  );

  const handlePresetClick = useCallback(
    (presetMins) => {
      if (onDurationChange) onDurationChange(presetMins);
      setPendingStart(null);
    },
    [onDurationChange]
  );

  // Build header label
  const headerLabel = rangeMode && pendingStart ? 'SELECT END TIME' : 'SELECT TIME';

  return (
    <Box
      sx={{
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 2,
        bgcolor: 'background.paper',
        overflow: 'hidden',
      }}
    >
      <Box
        sx={{
          px: 2,
          py: 1,
          bgcolor: 'background.default',
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Typography variant="caption" fontWeight={600} color="text.secondary">
            {headerLabel}
          </Typography>
          <Stack direction="row" spacing={0.5}>
            {value && (
              <Chip
                label={getTimeLabel(value)}
                size="small"
                sx={{
                  height: 22,
                  fontSize: 11,
                  fontWeight: 700,
                  bgcolor: 'primary.soft',
                  color: 'primary.dark',
                  border: '1px solid #ddd6fe',
                }}
              />
            )}
            {rangeMode && value && duration > 0 && (
              <>
                <Typography variant="caption" sx={{ lineHeight: '22px', color: 'text.disabled' }}>
                  -
                </Typography>
                <Chip
                  label={getTimeLabel(
                    (() => {
                      const endMin = timeToMinutes(value) + duration;
                      const h = Math.floor(endMin / 60);
                      const m = endMin % 60;
                      return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
                    })()
                  )}
                  size="small"
                  sx={{
                    height: 22,
                    fontSize: 11,
                    fontWeight: 700,
                    bgcolor: '#faf5ff',
                    color: '#9333ea',
                    border: '1px solid #e9d5ff',
                  }}
                />
                <Chip
                  label={formatDuration(duration)}
                  size="small"
                  sx={{
                    height: 22,
                    fontSize: 11,
                    fontWeight: 700,
                    bgcolor: 'success.soft',
                    color: 'success.dark',
                    border: '1px solid #a7f3d0',
                  }}
                />
              </>
            )}
          </Stack>
        </Stack>
      </Box>

      {/* Duration presets */}
      {rangeMode && (
        <Box
          sx={{
            px: 2,
            py: 1,
            bgcolor: 'background.default',
            borderBottom: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Stack direction="row" spacing={0.5} alignItems="center">
            <Typography
              variant="caption"
              sx={{ fontSize: 10, color: 'text.disabled', fontWeight: 600, mr: 0.5 }}
            >
              DURATION:
            </Typography>
            {DURATION_PRESETS.map((preset) => (
              <Chip
                key={preset}
                label={formatDuration(preset)}
                size="small"
                onClick={() => handlePresetClick(preset)}
                sx={{
                  height: 22,
                  fontSize: 11,
                  fontWeight: duration === preset ? 700 : 500,
                  cursor: 'pointer',
                  bgcolor: duration === preset ? '#7c3aed' : 'action.hover',
                  color: duration === preset ? 'white' : 'text.secondary',
                  border: '1px solid',
                  borderColor: duration === preset ? '#7c3aed' : 'divider',
                  transition: 'all 0.15s',
                  '&:hover':
                    duration !== preset
                      ? {
                          bgcolor: 'primary.soft',
                          borderColor: '#a78bfa',
                          color: 'primary.dark',
                        }
                      : {},
                }}
              />
            ))}
          </Stack>
        </Box>
      )}

      <Box sx={{ maxHeight, overflow: 'auto', p: 1.5 }}>
        {timeGridSections.map((section) => {
          const sectionSlots = timeSlots.filter((slot) => {
            const hour = parseInt(slot.value.split(':')[0]);
            return hour >= section.start && hour <= section.end;
          });

          if (sectionSlots.length === 0) return null;

          return (
            <Box key={section.label} sx={{ mb: 1.5, '&:last-child': { mb: 0 } }}>
              <Typography
                variant="caption"
                fontWeight={600}
                color="text.secondary"
                sx={{
                  mb: 0.5,
                  display: 'block',
                  fontSize: 10,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                }}
              >
                {section.icon} {section.label}
              </Typography>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                {sectionSlots.map((slot) => {
                  const isBooked = bookedTimeSet.has(slot.value);
                  const isSelected = value === slot.value;
                  const inRange = isInRange(slot.value);
                  const isPending = pendingStart === slot.value;
                  const bookedPatient = isBooked ? getBookedPatient(slot.value) : null;

                  const button = (
                    <Box
                      key={slot.value}
                      {...clickable(() => {
                        if (!isBooked) {
                          handleSlotClick(slot.value);
                        }
                      }, 'Choose this time')}
                      sx={{
                        px: 1,
                        py: 0.4,
                        borderRadius: 1,
                        fontSize: 11,
                        fontWeight: isSelected || inRange ? 700 : 500,
                        cursor: isBooked ? 'not-allowed' : 'pointer',
                        border: '1px solid',
                        borderColor:
                          isSelected || isPending ? '#7c3aed' : inRange ? '#c4b5fd' : 'divider',
                        bgcolor:
                          isSelected || isPending
                            ? '#7c3aed'
                            : inRange
                              ? '#ede9fe'
                              : isBooked
                                ? 'action.hover'
                                : 'white',
                        color:
                          isSelected || isPending
                            ? 'white'
                            : inRange
                              ? '#6d28d9'
                              : isBooked
                                ? 'text.disabled'
                                : '#374151',
                        transition: 'all 0.15s',
                        userSelect: 'none',
                        textDecoration: isBooked ? 'line-through' : 'none',
                        '&:hover':
                          !isBooked && !isSelected
                            ? {
                                borderColor: '#a78bfa',
                                bgcolor: inRange ? '#ddd6fe' : '#f5f3ff',
                                color: 'primary.dark',
                              }
                            : {},
                      }}
                    >
                      {slot.label}
                    </Box>
                  );

                  return isBooked ? (
                    <Tooltip key={slot.value} title={`Booked: ${bookedPatient}`} arrow>
                      {button}
                    </Tooltip>
                  ) : (
                    button
                  );
                })}
              </Box>
            </Box>
          );
        })}
      </Box>

      {/* Range mode hint */}
      {rangeMode && (
        <Box
          sx={{
            px: 2,
            py: 0.75,
            bgcolor: 'background.default',
            borderTop: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Typography variant="caption" sx={{ fontSize: 10, color: 'text.disabled' }}>
            {pendingStart
              ? 'Click an end time to set the duration, or use presets above'
              : 'Click a start time, then click an end time to set duration'}
          </Typography>
        </Box>
      )}
    </Box>
  );
}

export default TimeSlotGrid;
