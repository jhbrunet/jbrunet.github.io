'use client';

import type { Locale } from '@/data/runStore';
import { HUB_COPY } from './hubCopy';
import { getTodayIso, useHubStore } from './hubStore';

/** Which FIS points list the site is using, until when it is valid, and whether the feeds are up. */
export function FisListBadge({ locale }: { locale: Locale }) {
  const t = HUB_COPY[locale];
  const health = useHubStore((s) => s.health);
  const healthErr = useHubStore((s) => s.healthErr);

  let tone = '';
  let text: string = t.listLoading;

  if (healthErr) {
    tone = 'is-danger';
    text = t.listOffline;
  } else if (health) {
    const list = health.fis_list;
    const isExpired = Boolean(list.valid_to) && list.valid_to < getTodayIso();
    const isDegraded = Boolean(
      health.upstream_sources &&
        (health.upstream_sources.live_timing !== 'ok' ||
          health.upstream_sources.fis_ski !== 'ok')
    );
    tone = isExpired || isDegraded ? 'is-warning' : 'is-positive';
    text = [
      `${t.listName} ${list.list_number}`,
      list.valid_to
        ? `${isExpired ? t.listExpired : t.listValidTo} ${list.valid_to}`
        : '',
      isDegraded ? t.degradedTag : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }

  return (
    <span className={`hub-health-pill ${tone}`} data-fis-list-badge="true">
      <span className="hub-status-sq" aria-hidden="true" />
      <span className="hub-health-text">{text}</span>
    </span>
  );
}
