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

/**
 * Group digits the way people read them.
 *
 * This was the symbol glued to toFixed(2), so a month's takings rendered as
 * E£1250000.00 — the most-repeated piece of text in the product, and unreadable
 * at exactly the sizes where a misread decimal place turns into a real mistake.
 *
 * Grouping only: the number of decimal places stays fixed at two and the symbol
 * is still the configured one, so this changes how a figure reads without
 * changing which figure it is. Intl is built into the runtime, so this costs
 * nothing.
 */
const grouper = new Intl.NumberFormat(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Symbol plus an amount, grouped and fixed to two decimal places.
 *
 * A negative amount reads as -E£12.00 rather than E£-12.00: the sign belongs to
 * the whole figure, not to the digits after the symbol.
 */
export function formatCurrency(amount) {
  const value = parseFloat(amount);
  const safe = Number.isFinite(value) ? value : 0;
  const sign = safe < 0 ? '-' : '';
  return `${sign}${activeSymbol}${grouper.format(Math.abs(safe))}`;
}

// Kept so existing imports keep working. Prefer currencySymbol(), which
// reflects a change made after this module was first evaluated.
export const CURRENCY_SYMBOL = DEFAULT_CURRENCY_SYMBOL;
