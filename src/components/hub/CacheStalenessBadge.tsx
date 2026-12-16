'use client';

import { useEffect, useState } from 'react';
import type { Locale } from '@/data/runStore';
import { getHubCopy } from './hubCopy';
import type { RaceCacheOrigin } from './hubStore';
import { formatSyncAge } from './raceTelemetryUtils';

interface CacheStalenessBadgeProps {
  origin: RaceCacheOrigin;
  cachedAt: number | null;
  isFinalized?: boolean;
  locale: Locale;
  className?: string;
}

const STALE_AFTER_MS = 120_000;

export function CacheStalenessBadge({
  origin,
  cachedAt,
  isFinalized = false,
  locale,
  className,
}: CacheStalenessBadgeProps) {
  const copy = getHubCopy(locale);
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    if (cachedAt === null) return;
    const timer = window.setTimeout(() => {
      setNowMs(Date.now());
    }, 1500);
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(id);
    };
  }, [cachedAt, origin]);

  const ageMs =
    nowMs !== null && cachedAt !== null ? Math.max(0, nowMs - cachedAt) : 0;
  const ageLabel =
    nowMs !== null && cachedAt !== null
      ? formatSyncAge(cachedAt, nowMs, copy.race)
      : '';

  let toneClass = 'is-fresh';
  let glyph = '●';
  let label: string = copy.cacheStaleness.live;
  let effectiveOrigin = origin ?? 'network';

  if (isFinalized || origin === 'frozen') {
    toneClass = 'is-frozen';
    glyph = '■';
    effectiveOrigin = 'frozen';
    label = ageLabel
      ? `${copy.cacheStaleness.frozen} · ${ageLabel}`
      : copy.cacheStaleness.frozen;
  } else if (origin === 'indexeddb') {
    const isStale = cachedAt !== null && ageMs >= STALE_AFTER_MS;
    toneClass = isStale ? 'is-stale' : 'is-cached';
    glyph = isStale ? '▲' : '◆';
    const prefix = isStale
      ? copy.cacheStaleness.stale
      : copy.cacheStaleness.cached;
    label = ageLabel ? `${prefix} · ${ageLabel}` : prefix;
  } else if (ageLabel) {
    label = `${copy.cacheStaleness.live} · ${ageLabel}`;
  }

  return (
    <span
      className={['hub-staleness-badge', toneClass, className]
        .filter(Boolean)
        .join(' ')}
      data-cache-origin={effectiveOrigin}
      aria-live="polite"
    >
      <span className="hub-staleness-glyph" aria-hidden="true">
        {glyph}
      </span>
      <span>{label}</span>
    </span>
  );
}
