'use client';

import type { Locale } from '@/data/runStore';
import type { HUB_COPY } from './hubCopy';
import type { RankDeltaSource } from './raceTelemetryUtils';

interface RankDeltaBadgeProps {
  delta: number | null;
  source: RankDeltaSource | null;
  baselinePos: number | null;
  copy: (typeof HUB_COPY)[Locale]['race'];
}

export function RankDeltaBadge({
  delta,
  source,
  baselinePos,
  copy,
}: RankDeltaBadgeProps) {
  if (delta === null || delta === 0) return null;

  const isUp = delta > 0;
  const magnitude = Math.abs(delta);
  const dirPrefix = isUp ? copy.rankDeltaUpPrefix : copy.rankDeltaDownPrefix;
  const refLabel =
    source === 'r1'
      ? baselinePos !== null
        ? `${copy.rankDeltaFromR1} (#${baselinePos})`
        : copy.rankDeltaFromR1
      : source === 'bib'
      ? baselinePos !== null
        ? `${copy.rankDeltaFromBib} ${baselinePos}`
        : copy.rankDeltaFromBib
      : '';
  const description = refLabel
    ? `${dirPrefix} ${magnitude} ${refLabel}`
    : `${dirPrefix} ${magnitude}`;

  return (
    <span
      className={`hub-rk-delta ${isUp ? 'is-up' : 'is-down'}`}
      data-rank-delta={delta}
      data-rank-delta-dir={isUp ? 'up' : 'down'}
      data-rank-delta-from={source ?? undefined}
      title={description}
    >
      <span className="hub-rk-delta-glyph" aria-hidden="true">
        {isUp ? '▲' : '▼'}
      </span>
      <span aria-hidden="true">{magnitude}</span>
      <span className="sr-only">{description}</span>
    </span>
  );
}
