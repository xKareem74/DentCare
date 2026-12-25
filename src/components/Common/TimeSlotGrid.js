import React, { useState } from 'react';
import { clickable } from '../../utils/clickable';
import { Box, Button, Chip, Stack, Tooltip, Typography } from '@mui/material';
import { useClinicInfoContext } from '../../contexts/ClinicInfoContext';
import {
  fromMinutes,
  getClinicHours,
  timeLabel,
  toMinutes,
  visibleHours,
} from '../../utils/clinicHours';

export const getTimeLabel = timeLabel;

const SECTIONS = [
  { label: 'Morning', from: 0, to: 12 },
  { label: 'Afternoon', from: 12, to: 17 },
  { label: 'Evening', from: 17, to: 24 },
];

const DURATION_PRESETS = [15, 30, 45, 60, 90, 120];

const formatDuration = (mins) => {
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
};

/**
 * Pick a start time, and how long it takes.
 *
 * Shows the clinic's own hours, from Settings; anything outside them is one
 * press away. A second press used to set the end time instead, so changing your
 * mind from 10:00 to 11:00 quietly made a ninety-minute booking.
 *
 * Props:
 *   value            - Selected start time in "HH:MM" 24h format
 *   onChange         - Callback(timeValue) when a start time is selected
 *   bookedSlots      - Array of { time, patient } for occupied slots
 *   interval         - Slot interval in minutes (default 30)
 *   rangeMode        - Offer lengths, and mark the time taken up (default false)
 *   duration         - Current duration in minutes (used in range mode)
 *   onDurationChange - Callback(durationMinutes)
 */
function TimeSlotGrid({
  value,
  onChange,
  bookedSlots = [],
  interval = 30,
  rangeMode = false,
  duration,
  onDurationChange,
}) {
  const { clinicInfo } = useClinicInfoContext();
  const [allHours, setAllHours] = useState(false);
  const hours = getClinicHours(clinicInfo);
  const startMinutes = toMinutes(value);

  const timeSlots = React.useMemo(() => {
    // The chosen time is always on the grid, even when it is out of hours.
    const range = allHours
      ? { open: Math.min(6, hours.open), close: 24 }
      : visibleHours(hours, value ? [{ appointment_time: value, duration: interval }] : []);
    const slots = [];
    for (let m = range.open * 60; m < range.close * 60; m += interval) {
      slots.push({ value: fromMinutes(m), label: timeLabel(m), hour: Math.floor(m / 60) });
    }
    return slots;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allHours, hours.open, hours.close, value, interval]);

  const bookedTimeSet = new Set(bookedSlots.map((s) => s.time));
  const getBookedPatient = (time) => bookedSlots.find((s) => s.time === time)?.patient || null;

  const isInRange = (slotValue) => {
    if (!rangeMode || startMinutes === null || !duration) return false;
    const at = toMinutes(slotValue);
    return at >= startMinutes && at < startMinutes + duration;
  };

  const handleSlotClick = (slotValue) => onChange?.(slotValue);

  const handlePresetClick = (minutes) => onDurationChange?.(minutes);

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
            Time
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
                  border: '1px solid',
                  borderColor: 'primary.softBorder',
                }}
              />
            )}
            {rangeMode && value && duration > 0 && (
              <>
                <Typography variant="caption" sx={{ lineHeight: '22px', color: 'text.disabled' }}>
                  -
                </Typography>
                <Chip
                  label={timeLabel(startMinutes + duration)}
                  size="small"
                  sx={{
                    height: 22,
                    fontSize: 11,
                    fontWeight: 700,
                    bgcolor: 'primary.soft',
                    color: 'primary.dark',
                    border: '1px solid',
                    borderColor: 'primary.softBorder',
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
                    border: '1px solid',
                    borderColor: 'success.softBorder',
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
              Length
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
                  bgcolor: duration === preset ? 'primary.main' : 'action.hover',
                  color: duration === preset ? 'primary.contrastText' : 'text.secondary',
                  border: '1px solid',
                  borderColor: duration === preset ? 'primary.main' : 'divider',
                  transition: 'all 0.15s',
                  '&:hover':
                    duration !== preset
                      ? {
                          bgcolor: 'primary.soft',
                          borderColor: 'primary.softBorder',
                          color: 'primary.dark',
                        }
                      : {},
                }}
              />
            ))}
          </Stack>
        </Box>
      )}

      <Box sx={{ p: 1.5 }}>
        {SECTIONS.map((section) => {
          const sectionSlots = timeSlots.filter(
            (slot) => slot.hour >= section.from && slot.hour < section.to
          );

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
                {section.label}
              </Typography>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                {sectionSlots.map((slot) => {
                  const isBooked = bookedTimeSet.has(slot.value);
                  const isSelected = value === slot.value;
                  const inRange = isInRange(slot.value);
                  const bookedPatient = isBooked ? getBookedPatient(slot.value) : null;

                  // A taken slot is a warning, not a wall. Two chairs, or a
                  // hygienist working beside a dentist, are ordinary; the grid
                  // used to refuse the click outright so a second booking at
                  // the same hour could never even be selected.
                  const button = (
                    <Box
                      key={slot.value}
                      {...clickable(
                        () => handleSlotClick(slot.value),
                        isBooked ? 'Choose this time anyway' : 'Choose this time'
                      )}
                      sx={{
                        px: 1.25,
                        py: 0.75,
                        borderRadius: 1.5,
                        fontSize: 13,
                        fontWeight: isSelected || inRange ? 700 : 500,
                        cursor: 'pointer',
                        border: '1px solid',
                        // Every state through the palette. An unselected slot
                        // was literally 'white' and a booked one a fixed pale
                        // amber, so the whole grid stayed a bright panel inside
                        // a dark window — the most visible place dark mode was
                        // only three-quarters built.
                        borderColor: isSelected
                          ? 'primary.main'
                          : inRange
                            ? 'primary.softBorder'
                            : isBooked
                              ? 'warning.softBorder'
                              : 'divider',
                        bgcolor: isSelected
                          ? 'primary.main'
                          : inRange
                            ? 'primary.soft'
                            : isBooked
                              ? 'warning.soft'
                              : 'background.paper',
                        color: isSelected
                          ? 'primary.contrastText'
                          : inRange
                            ? 'primary.dark'
                            : isBooked
                              ? 'warning.dark'
                              : 'text.primary',
                        transition: 'all 0.15s',
                        userSelect: 'none',
                        '&:hover': !isSelected
                          ? {
                              borderColor: isBooked ? 'warning.main' : 'primary.light',
                              bgcolor: isBooked ? 'warning.soft' : 'primary.soft',
                              color: isBooked ? 'warning.dark' : 'primary.dark',
                            }
                          : {},
                      }}
                    >
                      {slot.label}
                    </Box>
                  );

                  return isBooked ? (
                    <Tooltip
                      key={slot.value}
                      title={`Booked: ${bookedPatient} - click to book alongside`}
                      arrow
                    >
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

      {!allHours && (
        <Button size="small" onClick={() => setAllHours(true)} sx={{ m: 1, mt: -0.5 }}>
          Show other times
        </Button>
      )}
    </Box>
  );
}

export default TimeSlotGrid;
