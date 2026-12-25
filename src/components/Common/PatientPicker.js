import React, { useMemo } from 'react';
import { Autocomplete, Box, Stack, TextField, Typography } from '@mui/material';
import { matchesPatient } from '../../utils/patientSearch';

/**
 * Choose a patient by typing part of anything you know about them.
 *
 * The reminder dialog used a plain dropdown, so finding someone meant
 * scrolling the whole patient list — fine at twenty patients, unusable at
 * several hundred. The Autocompletes elsewhere searched only the text they
 * happened to display, so a patient code or a phone number found nothing.
 *
 * This matches on first name, last name, the two in either order, the patient
 * code and the phone number, so whatever the person on the phone has told you
 * is enough to find them.
 */

export const patientLabel = (p) =>
  p
    ? `${p.first_name || ''} ${p.last_name || ''}`.trim() +
      (p.patient_code ? ` (${p.patient_code})` : '')
    : '';

export const matchesQuery = matchesPatient;

function PatientPicker({
  patients = [],
  value = null,
  onChange,
  label = 'Patient',
  size = 'small',
  required = false,
  autoFocus = false,
  error = false,
  helperText,
  disabled = false,
}) {
  const selected = useMemo(
    () => patients.find((p) => String(p.id) === String(value)) || null,
    [patients, value]
  );

  return (
    <Autocomplete
      options={patients}
      value={selected}
      disabled={disabled}
      onChange={(event, next) => onChange?.(next ? next.id : '', next)}
      getOptionLabel={patientLabel}
      isOptionEqualToValue={(option, val) => option.id === val?.id}
      filterOptions={(options, { inputValue }) =>
        options.filter((p) => matchesQuery(p, inputValue))
      }
      renderOption={(props, option) => {
        const { key, ...rest } = props;
        const detail = [option.patient_code, option.phone].filter(Boolean).join(' · ');
        return (
          <Box component="li" key={option.id ?? key} {...rest}>
            <Stack sx={{ minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                {`${option.first_name || ''} ${option.last_name || ''}`.trim()}
              </Typography>
              {detail && (
                <Typography variant="caption" color="text.secondary" noWrap>
                  {detail}
                </Typography>
              )}
            </Stack>
          </Box>
        );
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          size={size}
          required={required}
          autoFocus={autoFocus}
          error={error}
          helperText={helperText ?? 'Type a name, patient code or phone number'}
        />
      )}
    />
  );
}

export default PatientPicker;
