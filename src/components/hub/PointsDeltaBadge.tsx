'use client';

import type { Locale } from '@/data/runStore';
import { formatDecimal, formatSignedDecimal } from '@/lib/formatLocale';
import { getHubCopy } from './hubCopy';

interface PointsDeltaBadgeProps {
  delta: number | null | undefined;
  locale: Locale;
  variant?: 'chip' | 'inline';
  wrapParens?: boolean;
  className?: string;
}

export function PointsDeltaBadge({
  delta,
  locale,
  variant = 'chip',
  wrapParens = false,
  className,
}: PointsDeltaBadgeProps) {
  if (delta === null || delta === undefined || !Number.isFinite(delta)) {
    return null;
  }

  const copy = getHubCopy(locale);
  const isBetter = delta <= -0.005;
  const isWorse = delta >= 0.005;
  const glyph = isBetter ? '▼' : isWorse ? '▲' : '•';

  const baseClass =
    variant === 'inline' ? 'hub-inline-delta' : 'hub-pts-delta';
  const toneClass = isBetter
    ? 'is-positive'
    : isWorse
    ? 'is-worse'
    : 'is-neutral';

  const signedText = formatSignedDecimal(delta, locale, 2);
  const absText = formatDecimal(Math.abs(delta), locale, 2);
  const srText = isBetter
    ? `${copy.deltaArrows.ptsBetter} ${absText}`
    : isWorse
    ? `${copy.deltaArrows.ptsWorse} ${absText}`
    : copy.deltaArrows.neutralPrefix;

  const classes = [baseClass, 'hub-pts-delta-badge', toneClass, className]
    .filter(Boolean)
    .join(' ');

  return (
    <span
      className={classes}
      data-pts-delta={delta.toFixed(2)}
      data-pts-delta-dir={isBetter ? 'better' : isWorse ? 'worse' : 'neutral'}
      title={srText}
    >
      {wrapParens ? <span aria-hidden="true">(</span> : null}
      <span className="hub-rk-delta-glyph" aria-hidden="true">
        {glyph}
      </span>
      <span aria-hidden="true">{signedText}</span>
      {wrapParens ? <span aria-hidden="true">)</span> : null}
      <span className="sr-only">{srText}</span>
    </span>
  );
}
