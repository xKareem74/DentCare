import React from 'react';
import { Chip, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { DAY_NAMES, getClinicHours, hourLabel } from '../../utils/clinicHours';

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** When the clinic is open. The calendar and every booking form follow this. */
function ClinicHoursFields({ clinicInfo, onChange }) {
  const hours = getClinicHours(clinicInfo);

  const toggleDay = (day) =>
    onChange({
      ...hours,
      closedDays: hours.closedDays.includes(day)
        ? hours.closedDays.filter((d) => d !== day)
        : [...hours.closedDays, day],
    });

  return (
    <Stack spacing={1.5}>
      <Typography sx={{ fontWeight: 600 }}>Opening hours</Typography>
      <Stack direction="row" spacing={2}>
        <TextField
          select
          fullWidth
          size="small"
          label="Opens"
          value={hours.open}
          onChange={(e) => {
            const open = Number(e.target.value);
            onChange({ ...hours, open, close: Math.max(hours.close, open + 1) });
          }}
        >
          {range(0, 23).map((h) => (
            <MenuItem key={h} value={h}>
              {hourLabel(h)}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          fullWidth
          size="small"
          label="Closes"
          value={hours.close}
          onChange={(e) => onChange({ ...hours, close: Number(e.target.value) })}
        >
          {range(hours.open + 1, 24).map((h) => (
            <MenuItem key={h} value={h}>
              {h === 24 ? 'Midnight' : hourLabel(h)}
            </MenuItem>
          ))}
        </TextField>
      </Stack>
      <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>
        Closed every week on (press a day)
      </Typography>
      <Stack direction="row" flexWrap="wrap" useFlexGap spacing={0.75}>
        {DAY_NAMES.map((name, day) => {
          const closed = hours.closedDays.includes(day);
          return (
            <Chip
              key={name}
              label={name.slice(0, 3)}
              aria-label={name}
              aria-pressed={closed}
              color={closed ? 'primary' : 'default'}
              variant={closed ? 'filled' : 'outlined'}
              onClick={() => toggleDay(day)}
            />
          );
        })}
      </Stack>
    </Stack>
  );
}

export default ClinicHoursFields;
