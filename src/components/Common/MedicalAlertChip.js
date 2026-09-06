import React from 'react';
import { Chip, Stack, Tooltip, Typography } from '@mui/material';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { parseAlertList } from './MedicalAlertBanner';

/**
 * An allergy warning small enough to sit on an appointment card.
 *
 * The full banner belongs on the patient's own record, where there is room to
 * list everything. But the schedule is where a provider looks before the
 * patient walks in, and it said nothing at all — so "penicillin allergy" was
 * only ever seen by someone who thought to go and open the record first.
 *
 * The chip states the count and the tooltip names them, which keeps a crowded
 * card readable while putting the actual words one hover away.
 */
function MedicalAlertChip({ patient, dense = false }) {
  const allergies = parseAlertList(patient?.allergies);
  const alerts = parseAlertList(patient?.medical_alerts);
  const all = [...allergies, ...alerts];
  if (all.length === 0) return null;

  // One item is worth naming outright; several would overflow the card.
  const label = all.length === 1 ? all[0] : `${all.length} alerts`;

  return (
    <Tooltip
      title={
        <Stack spacing={0.25}>
          {allergies.length > 0 && (
            <Typography variant="caption">Allergies: {allergies.join(', ')}</Typography>
          )}
          {alerts.length > 0 && (
            <Typography variant="caption">Medical: {alerts.join(', ')}</Typography>
          )}
        </Stack>
      }
    >
      <Chip
        icon={<WarningAmberIcon sx={{ fontSize: `${dense ? 12 : 13}px !important` }} />}
        label={label}
        size="small"
        sx={{
          height: dense ? 18 : 20,
          fontSize: dense ? 9 : 10,
          fontWeight: 700,
          maxWidth: 160,
          bgcolor: 'error.soft',
          color: 'error.dark',
          '& .MuiChip-icon': { color: 'inherit', ml: 0.5 },
        }}
      />
    </Tooltip>
  );
}

export default MedicalAlertChip;
