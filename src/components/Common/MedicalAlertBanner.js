import React from 'react';
import { Alert, AlertTitle, Box, Chip, Stack, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';

/**
 * The one thing that must never be missed about a patient.
 *
 * Allergies and medical alerts used to live inside the free-text
 * `medical_history` box, where "Allergic to penicillin" could sit in the middle
 * of a paragraph nobody re-reads before writing a prescription. These have
 * their own columns now, and this banner puts them where they cannot be
 * scrolled past: the top of the patient record, and inside the prescription
 * editor.
 *
 * Colours come from the palette rather than literals so the banner stays
 * readable in dark mode, same approach as theme/statusTokens.js.
 */

// Offered as suggestions everywhere allergies are entered, so the same thing is
// not spelled three ways across three patients. Free text is still allowed.
export const COMMON_ALLERGIES = [
  'Penicillin',
  'Amoxicillin',
  'Latex',
  'Local anaesthetic (lidocaine)',
  'Aspirin / NSAIDs',
  'Codeine',
  'Sulfa drugs',
  'Iodine',
  'Metal / nickel',
];

export const COMMON_MEDICAL_ALERTS = [
  'Anticoagulants (blood thinners)',
  'Bisphosphonates',
  'Pregnancy',
  'Type 1 diabetes',
  'Type 2 diabetes',
  'Hypertension',
  'Heart condition / pacemaker',
  'Infective endocarditis risk',
  'Epilepsy',
  'Asthma',
  'Immunosuppressed',
];

// Split on commas or newlines so "Penicillin, Latex" reads as two chips.
export const parseAlertList = (value) =>
  String(value || '')
    .split(/[,\n]/)
    .map((part) => part.trim())
    .filter(Boolean);

export const hasMedicalAlerts = (patient) =>
  parseAlertList(patient?.allergies).length > 0 ||
  parseAlertList(patient?.medical_alerts).length > 0;

/**
 * A patient whose allergy is still only written in the history paragraph is a
 * silent version of the problem this banner exists to solve, so say so.
 */
export const hasUnstructuredAllergy = (patient) =>
  parseAlertList(patient?.allergies).length === 0 &&
  /allerg/i.test(String(patient?.medical_history || ''));

function MedicalAlertBanner({ patient, dense = false, sx }) {
  const theme = useTheme();
  const allergies = parseAlertList(patient?.allergies);
  const alerts = parseAlertList(patient?.medical_alerts);

  if (allergies.length === 0 && alerts.length === 0) {
    if (!hasUnstructuredAllergy(patient)) return null;
    return (
      <Alert severity="warning" variant="outlined" sx={{ borderRadius: 2, ...sx }}>
        This patient&apos;s medical history mentions an allergy, but the Allergies field is empty.
        Add it there so it shows as an alert wherever it matters.
      </Alert>
    );
  }

  const chip = (label, paletteKey) => (
    <Chip
      key={`${paletteKey}-${label}`}
      label={label}
      size={dense ? 'small' : 'medium'}
      sx={{
        fontWeight: 700,
        bgcolor: alpha(theme.palette[paletteKey].main, theme.palette.mode === 'dark' ? 0.28 : 0.14),
        color:
          theme.palette.mode === 'dark'
            ? theme.palette[paletteKey].light
            : theme.palette[paletteKey].dark,
        border: `1px solid ${alpha(theme.palette[paletteKey].main, 0.35)}`,
      }}
    />
  );

  if (dense) {
    return (
      <Box
        role="alert"
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          columnGap: 1,
          px: 1.75,
          py: 1.25,
          borderRadius: 2,
          bgcolor: 'error.soft',
          color: theme.palette.mode === 'dark' ? 'error.light' : 'error.dark',
          fontWeight: 600,
          fontSize: 15,
          ...sx,
        }}
      >
        <WarningAmberIcon fontSize="small" />
        {allergies.length > 0 && <span>Allergies: {allergies.join(', ')}</span>}
        {alerts.length > 0 && <span>Medical alerts: {alerts.join(', ')}</span>}
      </Box>
    );
  }

  return (
    <Alert
      severity="error"
      variant="outlined"
      icon={<WarningAmberIcon fontSize={dense ? 'small' : 'medium'} />}
      sx={{
        borderRadius: 2,
        borderWidth: 2,
        alignItems: 'flex-start',
        bgcolor: alpha(theme.palette.error.main, theme.palette.mode === 'dark' ? 0.12 : 0.05),
        ...sx,
      }}
    >
      {!dense && <AlertTitle sx={{ fontWeight: 800, mb: 0.5 }}>Medical alert</AlertTitle>}
      <Stack spacing={1}>
        {allergies.length > 0 && (
          <Box>
            <Typography
              variant="caption"
              sx={{ fontWeight: 800, letterSpacing: 0.4, color: 'error.main' }}
            >
              ALLERGIES
            </Typography>
            <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mt: 0.5 }}>
              {allergies.map((item) => chip(item, 'error'))}
            </Stack>
          </Box>
        )}
        {alerts.length > 0 && (
          <Box>
            <Typography
              variant="caption"
              sx={{ fontWeight: 800, letterSpacing: 0.4, color: 'warning.main' }}
            >
              MEDICAL ALERTS
            </Typography>
            <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mt: 0.5 }}>
              {alerts.map((item) => chip(item, 'warning'))}
            </Stack>
          </Box>
        )}
      </Stack>
    </Alert>
  );
}

export default MedicalAlertBanner;
