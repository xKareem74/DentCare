/**
 * Currency formatting is the most-repeated piece of text in the product, and
 * it was the symbol glued to toFixed(2) — so a month's takings rendered as
 * E£1250000.00, unreadable at exactly the size where a misread decimal place
 * turns into a real mistake.
 */

import {
  formatCurrency,
  currencySymbol,
  setCurrencySymbol,
  DEFAULT_CURRENCY_SYMBOL,
} from '../currency';

afterEach(() => setCurrencySymbol(DEFAULT_CURRENCY_SYMBOL));

describe('reading a figure', () => {
  it('groups the digits of a large amount', () => {
    expect(formatCurrency(1250000)).toBe('£1,250,000.00');
  });

  it('still fixes to two decimal places', () => {
    expect(formatCurrency(12)).toBe('£12.00');
    expect(formatCurrency(12.5)).toBe('£12.50');
  });

  it('rounds to the penny rather than showing more', () => {
    expect(formatCurrency(12.006)).toBe('£12.01');
  });

  it('leaves a small amount looking exactly as it did', () => {
    expect(formatCurrency(62)).toBe('£62.00');
    expect(formatCurrency(999.99)).toBe('£999.99');
  });
});

describe('a negative amount', () => {
  it('puts the sign in front of the whole figure, not the digits', () => {
    // A refund reads as -£100.00; £-100.00 is not how anyone writes it.
    expect(formatCurrency(-100)).toBe('-£100.00');
    expect(formatCurrency(-1250.5)).toBe('-£1,250.50');
  });
});

describe('the configured symbol', () => {
  it('is used instead of the default', () => {
    setCurrencySymbol('E£');
    expect(formatCurrency(1250000)).toBe('E£1,250,000.00');
    expect(currencySymbol()).toBe('E£');
  });

  it('falls back to the default when cleared', () => {
    setCurrencySymbol('');
    expect(currencySymbol()).toBe(DEFAULT_CURRENCY_SYMBOL);
  });
});

describe('values that are not numbers', () => {
  it('treats nothing as zero rather than printing NaN', () => {
    expect(formatCurrency(null)).toBe('£0.00');
    expect(formatCurrency(undefined)).toBe('£0.00');
    expect(formatCurrency('')).toBe('£0.00');
    expect(formatCurrency('not a number')).toBe('£0.00');
  });

  it('accepts the strings that arrive from form fields', () => {
    expect(formatCurrency('1250.5')).toBe('£1,250.50');
  });
});
