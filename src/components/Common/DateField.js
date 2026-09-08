import React from 'react';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import { enGB } from 'date-fns/locale';
import { format, parseISO, isValid } from 'date-fns';

/**
 * A date field that reads day first, everywhere.
 *
 * The app used the browser's own `<input type="date">` in 27 places. That
 * control takes its display order from the operating system, not from the page,
 * so on a US-English Windows it showed 09/08/2026 for the eighth of September —
 * the one ordering the rest of the app had just been changed away from, and
 * nothing in the code could override it. A clinic reading a due date backwards
 * is a real appointment on the wrong day.
 *
 * The interface is deliberately identical to the TextField it replaces: it
 * takes a 'YYYY-MM-DD' string and calls onChange with an event-shaped object
 * carrying the same, so every call site keeps working and storage is untouched.
 */
function DateField({
  label,
  value,
  onChange,
  fullWidth = true,
  size,
  required,
  disabled,
  helperText,
  error,
  minDate,
  maxDate,
  sx,
  ...rest
}) {
  const parsed = React.useMemo(() => {
    if (!value) return null;
    const date = value instanceof Date ? value : parseISO(String(value));
    return isValid(date) ? date : null;
  }, [value]);

  const handleChange = (date) => {
    if (!onChange) return;
    // Storage stays 'YYYY-MM-DD'; only the display order changed. An
    // incomplete or cleared date sends an empty string, exactly as the native
    // control did, so callers that check for one keep working.
    const next = date && isValid(date) ? format(date, 'yyyy-MM-dd') : '';
    onChange({ target: { value: next } });
  };

  return (
    <LocalizationProvider dateAdapter={AdapterDateFns} adapterLocale={enGB}>
      <DatePicker
        label={label}
        value={parsed}
        onChange={handleChange}
        format="dd/MM/yyyy"
        minDate={minDate}
        maxDate={maxDate}
        disabled={disabled}
        slotProps={{
          textField: {
            fullWidth,
            size,
            required,
            helperText,
            error,
            sx,
            // The placeholder says which order to type in, which the native
            // control never did.
            inputProps: { placeholder: 'dd/mm/yyyy' },
            ...rest,
          },
        }}
      />
    </LocalizationProvider>
  );
}

export default DateField;
