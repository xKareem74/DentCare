export const CURRENCY_SYMBOL = '£';

export function formatCurrency(amount) {
  return `${CURRENCY_SYMBOL}${parseFloat(amount || 0).toFixed(2)}`;
}
