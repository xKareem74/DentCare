import React from 'react';
import { Chip } from '@mui/material';
import { alpha } from '@mui/material/styles';

/**
 * Who the patient is seeing, on an appointment.
 *
 * This existed in exactly one place — the agenda list — and even there it was
 * hidden unless the clinic had registered two or more providers, so a practice
 * with one dentist never saw it at all. The day list, the week grid, the
 * dashboard and the confirmation list showed nothing.
 *
 * The name and colour now travel on the appointment itself (see
 * APPOINTMENTS_SELECT), so this only needs the row it is given, and any screen
 * showing an appointment can say who it is with.
 */
function ProviderChip({ appointment, dense = false }) {
  const name = appointment?.provider_name;
  if (!name) return null;

  const colour = appointment.provider_color || '#6366F1';

  return (
    <Chip
      size="small"
      label={name}
      sx={{
        height: dense ? 18 : 20,
        fontSize: dense ? 10 : 11,
        fontWeight: 600,
        maxWidth: 150,
        flexShrink: 0,
        bgcolor: alpha(colour, 0.14),
        color: colour,
      }}
    />
  );
}

export default ProviderChip;
