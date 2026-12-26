import type { Locale } from '@/home/data/runStore';

const FR_CA_FORMATTERS = new Map<number, Intl.NumberFormat>();

function getFrCaFormatter(fractionDigits: number): Intl.NumberFormat {
  let fmt = FR_CA_FORMATTERS.get(fractionDigits);
  if (!fmt) {
    fmt = new Intl.NumberFormat('fr-CA', {
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
      useGrouping: false,
    });
    FR_CA_FORMATTERS.set(fractionDigits, fmt);
  }
  return fmt;
}

/**
 * Format a numeric value to fixed decimals using locale decimal conventions:
 * - en: period decimal (e.g. 24.25)
 * - fr: Intl.NumberFormat('fr-CA') comma decimal (e.g. 24,25)
 */
export function formatDecimal(
  value: number | null | undefined,
  locale: Locale,
  fractionDigits = 2
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  if (locale === 'fr') {
    return getFrCaFormatter(fractionDigits).format(value);
  }
  return value.toFixed(fractionDigits);
}

/**
 * Format a signed numeric delta (e.g. +1.25 / +1,25 or -0.50 / -0,50).
 */
export function formatSignedDecimal(
  value: number | null | undefined,
  locale: Locale,
  fractionDigits = 2
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  const absFormatted = formatDecimal(Math.abs(value), locale, fractionDigits);
  if (value > 0) return `+${absFormatted}`;
  if (value < 0) return `−${absFormatted}`;
  return absFormatted;
}

/**
 * Localize a formatted alpine timing string (e.g. "1:50.63", "+1.16", "53.67")
 * by swapping the decimal separator to a comma in French.
 */
export function formatTimeDisplayLocale(
  display: string | null | undefined,
  locale: Locale
): string {
  if (!display) return '—';
  if (locale === 'fr') {
    return display.replace(/\./g, ',');
  }
  return display;
}

/**
 * Localize a static numeric token string from tables (e.g. "165.00", "+8.00", "0.00").
 */
export function formatNumericToken(raw: string, locale: Locale): string {
  if (locale === 'fr') {
    return raw.replace(/(\d)\.(\d)/g, '$1,$2');
  }
  return raw;
}

/**
 * Parse a user-entered numeric string accepting either period or comma decimals.
 */
export function parseLocaleNumber(raw: string): number | undefined {
  const normalized = raw.trim().replace(',', '.');
  if (!normalized) return undefined;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : undefined;
}
