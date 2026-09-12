import { alpha } from '@mui/material/styles';
import { useTheme } from '@mui/material/styles';
import { useMemo } from 'react';

/**
 * One definition of what a status looks like.
 *
 * Six components each carried their own getStatusColor/getStatusStyles with
 * hardcoded hex values that had drifted apart — "cancelled" was #dc2626 in one
 * place and #ef4444 in another, and the same status could be a different
 * colour on two screens showing the same row.
 *
 * Colours are derived from the MUI palette rather than written as literals, so
 * they follow the theme instead of staying light-mode forever. That is also
 * the first real step of the dark-mode work: these chips were a large share of
 * the hardcoded values in the app.
 */

const tone = (theme, paletteKey) => {
  const swatch = theme.palette[paletteKey];
  const isDark = theme.palette.mode === 'dark';
  return {
    // Outlined rather than filled.
    //
    // A tinted block behind every status was fine on one chip and overwhelming
    // on a list of forty: each row carried a solid patch of colour, and the
    // patches were what the eye landed on instead of the names beside them.
    // The colour still tells you the status, it just does it with the text and
    // a hairline rather than a filled swatch.
    bg: 'transparent',
    color: isDark ? swatch.light : swatch.dark,
    border: alpha(swatch.main, isDark ? 0.45 : 0.35),
  };
};

// Which palette entry each status borrows. Keeping this as data means adding a
// status is one line, not six edits across six files.
const APPOINTMENT_TONES = {
  scheduled: 'info',
  confirmed: 'success',
  completed: 'success',
  cancelled: 'error',
  'no-show': 'warning',
};

const BILLING_TONES = {
  paid: 'success',
  partial: 'warning',
  unpaid: 'error',
  overdue: 'error',
};

const PAYMENT_PLAN_TONES = {
  active: 'info',
  completed: 'success',
  cancelled: 'error',
  defaulted: 'error',
};

// A treatment step's progress. TreatmentPlan.js carried its own map of these,
// written as literal hexes — a fourth copy of the arithmetic this file exists
// to hold once, and one that stayed light-mode blue and green whatever theme
// the rest of the screen was in.
const TREATMENT_TONES = {
  pending: 'neutral',
  in_progress: 'info',
  completed: 'success',
  cancelled: 'error',
};

// An insurance claim's journey. 'none' has no tone on purpose — a bill with
// no claim raised falls through to neutral rather than shouting.
const CLAIM_TONES = {
  draft: 'warning',
  submitted: 'info',
  approved: 'secondary',
  paid: 'success',
  rejected: 'error',
};

const neutral = (theme) => ({
  bg: 'transparent',
  color: theme.palette.text.secondary,
  border: alpha(theme.palette.text.primary, 0.2),
});

const lookup = (map, theme) => (status) => {
  const key = map[String(status || '').toLowerCase()];
  // 'neutral' is a deliberate entry, not a missing one: a step that has not
  // been started should not shout in any colour.
  if (key === 'neutral') return neutral(theme);
  return key ? tone(theme, key) : neutral(theme);
};

/**
 * Status styles for the current theme.
 *
 * @returns {{appointment: fn, billing: fn, paymentPlan: fn, claim: fn}} each
 *   taking a status string and returning `{ bg, color, border }`.
 */
export function useStatusStyles() {
  const theme = useTheme();
  return useMemo(
    () => ({
      appointment: lookup(APPOINTMENT_TONES, theme),
      // `overdue` is derived from the due date rather than stored, so callers
      // pass it separately.
      billing: (status, overdue) => lookup(BILLING_TONES, theme)(overdue ? 'overdue' : status),
      paymentPlan: lookup(PAYMENT_PLAN_TONES, theme),
      treatment: lookup(TREATMENT_TONES, theme),
      claim: lookup(CLAIM_TONES, theme),
    }),
    [theme]
  );
}

export default useStatusStyles;
