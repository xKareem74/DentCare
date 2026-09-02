/**
 * Currency formatting.
 *
 * The symbol used to be a hardcoded '£' here, and was also written directly
 * into JSX and template strings in twenty-two other files — so a clinic
 * anywhere else had no way to change it, and the Settings page that configures
 * everything else about the practice had no field for it.
 *
 * The symbol now comes from clinic settings. It is module state rather than
 * React context because these helpers are called from print templates and
 * plain functions as well as components; ClinicInfoContext pushes the
 * configured value in on load.
 */

export const DEFAULT_CURRENCY_SYMBOL = '£';

// A few common ones, offered in Settings. Anything else can be typed in.
export const CURRENCY_PRESETS = [
  { symbol: '£', label: 'Pound (£)' },
  { symbol: '$', label: 'Dollar ($)' },
  { symbol: '€', label: 'Euro (€)' },
  { symbol: 'E£', label: 'Egyptian Pound (E£)' },
  { symbol: 'AED', label: 'Dirham (AED)' },
  { symbol: 'SAR', label: 'Riyal (SAR)' },
  { symbol: '₹', label: 'Rupee (₹)' },
];

let activeSymbol = DEFAULT_CURRENCY_SYMBOL;

/** Called by ClinicInfoContext whenever clinic settings load or change. */
export function setCurrencySymbol(symbol) {
  activeSymbol = (symbol || '').trim() || DEFAULT_CURRENCY_SYMBOL;
}

/** The configured symbol, for places that render it beside their own number. */
export function currencySymbol() {
  return activeSymbol;
}

/** Symbol plus an amount fixed to two decimal places. */
export function formatCurrency(amount) {
  return `${activeSymbol}${parseFloat(amount || 0).toFixed(2)}`;
}

// Kept so existing imports keep working. Prefer currencySymbol(), which
// reflects a change made after this module was first evaluated.
export const CURRENCY_SYMBOL = DEFAULT_CURRENCY_SYMBOL;
