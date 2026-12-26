import type { Locale } from '@/home/data/runStore';

/** 1 -> ['1', 'ST'] / ['1', 'er'] */
export function ordinalParts(place: number, locale: Locale): [string, string] {
  if (locale === 'fr') return [String(place), place === 1 ? 'er' : 'e'];
  const tens = place % 100;
  const suffix = tens > 10 && tens < 14 ? 'TH' : (['TH', 'ST', 'ND', 'RD'][place % 10] ?? 'TH');
  return [String(place), suffix];
}

export const ordinal = (place: number, locale: Locale): string => ordinalParts(place, locale).join('');
