'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useWindowVirtualizer } from '@tanstack/react-virtual';
import type { Locale } from '@/data/runStore';
import {
  calculateStartListPenaltyFloor,
  type StartListPenaltyFloorResult,
} from '@/lib/fis/math';
import { formatDecimal } from '@/lib/formatLocale';
import type {
  CommunityStartListPayload,
  CommunityStartListStarter,
} from '@/lib/startlist/types';
import { VIRTUALIZE_ROW_THRESHOLD } from '@/lib/timing/timingEngine';
import { HUB_COPY } from './hubCopy';
import type { ManualCompetitorRow } from './hubStore';
import type { RaceFeedLinkSummary, RaceSelection } from './types';

function VirtualizedStartersTbody({
  starters,
  locale,
  raceT,
  t,
  onLookupAthlete,
}: {
  starters: CommunityStartListStarter[];
  locale: Locale;
  raceT: (typeof HUB_COPY)[Locale]['race'];
  t: (typeof HUB_COPY)[Locale]['startlist'];
  onLookupAthlete: (fisCode: string) => void;
}) {
  const tbodyRef = useRef<HTMLTableSectionElement | null>(null);
  const topSpacerRef = useRef<HTMLTableCellElement | null>(null);
  const botSpacerRef = useRef<HTMLTableCellElement | null>(null);
  const [scrollMargin, setScrollMargin] = useState(0);

  useLayoutEffect(() => {
    const measure = () => {
      if (!tbodyRef.current) return;
      const top = Math.round(
        tbodyRef.current.getBoundingClientRect().top + window.scrollY
      );
      setScrollMargin((prev) => (Math.abs(prev - top) >= 1 ? top : prev));
    };
    measure();
    window.addEventListener('resize', measure, { passive: true });
    return () => window.removeEventListener('resize', measure);
  }, [starters.length]);

  const virtualizer = useWindowVirtualizer({
    count: starters.length,
    estimateSize: () => 48,
    overscan: 8,
    scrollMargin,
    initialRect: { width: 390, height: 844 },
    getItemKey: (idx) => `${starters[idx].b}-${starters[idx].f}`,
  });

  const vItems = virtualizer.getVirtualItems();
  const totalSize = virtualizer.getTotalSize();
  const paddingTop =
    vItems.length > 0
      ? Math.max(0, Math.round(vItems[0].start - virtualizer.options.scrollMargin))
      : 0;
  const paddingBottom =
    vItems.length > 0
      ? Math.max(
          0,
          Math.round(
            totalSize -
              (vItems[vItems.length - 1].end - virtualizer.options.scrollMargin)
          )
        )
      : 0;

  useLayoutEffect(() => {
    if (topSpacerRef.current) {
      topSpacerRef.current.style.height = `${paddingTop}px`;
    }
    if (botSpacerRef.current) {
      botSpacerRef.current.style.height = `${paddingBottom}px`;
    }
  }, [paddingTop, paddingBottom]);

  return (
    <tbody ref={tbodyRef} data-virtualized="true">
      {paddingTop > 0 && (
        <tr className="hub-table-spacer-row" aria-hidden="true">
          <td ref={topSpacerRef} colSpan={6} className="hub-table-spacer-cell" />
        </tr>
      )}
      {vItems.map((vRow) => {
        const s = starters[vRow.index];
        if (!s) return null;
        return (
          <tr
            key={`${s.b}-${s.f}`}
            data-index={vRow.index}
            ref={virtualizer.measureElement}
          >
            <td className="hub-mono">{s.b}</td>
            <td className="hub-mono">
              {s.verified_u18 ? (
                <button
                  type="button"
                  className="hub-link-timing-btn"
                  onClick={() => onLookupAthlete(s.f)}
                >
                  {s.f}
                </button>
              ) : (
                s.f
              )}
            </td>
            <td className="hub-cell-name">
              <span className="hub-cell-primary">
                {s.full_name || `FIS ${s.f}`}
              </span>
            </td>
            <td className="hub-mono hub-col-desktop-only">
              {s.nation || '—'}
            </td>
            <td className="hub-mono hub-col-num">
              {formatDecimal(s.fis_points, locale, 2)}
            </td>
            <td>
              <span
                className={`hub-badge ${
                  s.verified_u18 ? 'hub-badge-positive' : 'hub-badge-warning'
                }`}
              >
                {s.verified_u18 ? t.verifiedTag : t.unmatchedTag}
              </span>
            </td>
          </tr>
        );
      })}
      {paddingBottom > 0 && (
        <tr className="hub-table-spacer-row" aria-hidden="true">
          <td ref={botSpacerRef} colSpan={6} className="hub-table-spacer-cell" />
        </tr>
      )}
    </tbody>
  );
}

type StartListSelection = Extract<RaceSelection, { kind: 'startlist' }>;

interface StartListCockpitProps {
  locale: Locale;
  selection: StartListSelection;
  onSelectRace: (selection: RaceSelection) => void;
  onBackToLive: () => void;
  onLookupAthlete: (fisCode: string) => void;
  onSendToSandbox: (params: {
    discipline: string;
    gender: string;
    category: string;
    season: number;
    rows: ManualCompetitorRow[];
    sourceLabel: string;
  }) => void;
}

interface StartListGetResponse {
  ok?: boolean;
  overridden_by_live?: boolean;
  startlist?: CommunityStartListPayload | null;
  feed_links?: RaceFeedLinkSummary[];
  detail?: string;
}

function resolveOverrideSelection(
  sel: StartListSelection,
  links: RaceFeedLinkSummary[] | undefined,
  fisResultsUrl?: string
): RaceSelection | null {
  const primary = links?.[0];
  if (primary) {
    if (
      primary.provider === 'livetiming_com' &&
      /^\d{4,10}$/.test(primary.external_race_id)
    ) {
      return {
        kind: 'live',
        ltId: Number.parseInt(primary.external_race_id, 10),
        sourceType: 'U',
        fisRaceId: null,
        fisLiveCodex: sel.codex,
        label: sel.label,
      };
    }
    if (primary.provider === 'fis_live') {
      return {
        kind: 'fis-live',
        codex: primary.external_race_id,
        fisRaceId: null,
        date: sel.date ?? null,
        label: sel.label,
      };
    }
    return {
      kind: 'feed',
      provider: primary.provider,
      raceId: primary.external_race_id,
      fisRaceId: null,
      date: sel.date ?? null,
      label: sel.label,
    };
  }

  const m = /[?&]raceid=(\d{4,9})\b/i.exec(fisResultsUrl || sel.fisResultsUrl || '');
  if (m) {
    return {
      kind: 'fis',
      fisRaceId: Number.parseInt(m[1], 10),
      date: sel.date ?? null,
      label: sel.label,
    };
  }
  return null;
}

export function StartListCockpit({
  locale,
  selection,
  onSelectRace,
  onBackToLive,
  onLookupAthlete,
  onSendToSandbox,
}: StartListCockpitProps) {
  const t = HUB_COPY[locale].startlist;
  const raceT = HUB_COPY[locale].race;

  const [loading, setLoading] = useState<boolean>(!selection.localPreview);
  const [error, setError] = useState<string | null>(null);
  const [serverData, setServerData] =
    useState<CommunityStartListPayload | null>(null);
  const [overridden, setOverridden] = useState<boolean>(false);
  const [search, setSearch] = useState<string>('');

  const fetchCommunityStartList = useCallback(async () => {
    if (selection.localPreview) {
      setLoading(false);
      setServerData(null);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/internal/startlist?raceId=${encodeURIComponent(selection.dailyRaceId)}`,
        { cache: 'no-store' }
      );
      const json = (await res.json().catch(() => ({}))) as StartListGetResponse;
      if (!res.ok || !json.ok) {
        setError(json.detail || t.noEntriesError);
        return;
      }

      if (json.overridden_by_live) {
        setOverridden(true);
        const nextSel = resolveOverrideSelection(
          selection,
          json.feed_links,
          selection.fisResultsUrl
        );
        if (nextSel) {
          onSelectRace(nextSel);
        }
        return;
      }

      if (!json.startlist) {
        setError(t.noEntriesError);
        return;
      }

      setServerData(json.startlist);
    } catch {
      setError(t.errors.generic);
    } finally {
      setLoading(false);
    }
  }, [onSelectRace, selection, t.errors.generic, t.noEntriesError]);

  useEffect(() => {
    void fetchCommunityStartList();
  }, [fetchCommunityStartList]);

  const localFloorData = useMemo<{
    penaltyFloor: StartListPenaltyFloorResult;
    starters: CommunityStartListStarter[];
  } | null>(() => {
    if (!selection.localPreview) return null;
    const starters: CommunityStartListStarter[] =
      selection.localPreview.entries.map((entry) => ({
        b: entry.b,
        f: entry.f,
        full_name: `FIS ${entry.f}`,
        nation: null,
        gender: selection.gender || null,
        fis_points: selection.localPreview!.localPointsByBib[entry.b] ?? null,
        verified_u18: false,
      }));
    const penaltyFloor = calculateStartListPenaltyFloor({
      discipline: selection.discipline,
      category: selection.category,
      season: 2027,
      starters: starters.map((s) => ({
        bib: s.b,
        fis_code: s.f,
        name: `FIS ${s.f}`,
        list_points: s.fis_points,
      })),
    });
    return { penaltyFloor, starters };
  }, [selection]);

  const isLocal = Boolean(selection.localPreview);
  const starters = serverData?.starters ?? localFloorData?.starters ?? [];
  const penaltyFloor =
    serverData?.penalty_floor ?? localFloorData?.penaltyFloor ?? null;

  const filteredStarters = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return starters;
    return starters.filter((s) => {
      const hay = [
        String(s.b),
        s.f,
        s.full_name ?? '',
        s.nation ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [starters, search]);

  const attributionUrl =
    serverData?.race.fis_results_url ||
    selection.fisResultsUrl ||
    'https://www.fis-ski.com/DB/alpine-skiing/calendar-results.html';

  const metaParts = [
    serverData?.race.race_date || selection.date || '',
    serverData?.race.place || selection.resort || '',
    serverData?.race.discipline || selection.discipline,
    serverData?.race.gender || selection.gender,
    serverData?.race.category || selection.category,
    serverData?.codex || selection.codex
      ? `CODEX ${serverData?.codex || selection.codex}`
      : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const handleOpenSandbox = () => {
    if (starters.length === 0) return;
    onSendToSandbox({
      discipline: serverData?.race.discipline || selection.discipline,
      gender: serverData?.race.gender || selection.gender,
      category: serverData?.race.category || selection.category,
      season: serverData?.race.season_code || 2027,
      rows: starters.slice(0, 60).map((s) => ({
        bib: String(s.b),
        name: s.full_name || `FIS ${s.f}`,
        list_points:
          s.fis_points !== null && Number.isFinite(s.fis_points)
            ? s.fis_points.toFixed(2)
            : '',
        time_display: '',
        status: 'QLF',
      })),
      sourceLabel: selection.label,
    });
  };

  return (
    <section className="hub-panel hub-race-panel" aria-label={raceT.telemetryAria}>
      <div className="hub-race-header is-compact">
        <div className="hub-action-strip-wrap">
          <div className="hub-race-header-top">
            <button
              type="button"
              className="hub-btn hub-btn-secondary hub-btn-compact"
              onClick={onBackToLive}
            >
              {raceT.backToLive}
            </button>
            <div className="hub-poll-controls">
              {starters.length > 0 && (
                <button
                  type="button"
                  className="hub-btn hub-btn-secondary hub-btn-compact"
                  onClick={handleOpenSandbox}
                >
                  {raceT.sandboxBtn}
                </button>
              )}
              {!isLocal && (
                <button
                  type="button"
                  className="hub-btn hub-btn-secondary hub-btn-compact"
                  disabled={loading}
                  onClick={() => void fetchCommunityStartList()}
                >
                  {raceT.refreshNow}
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="hub-race-title-bar">
          <div className="hub-race-title-group">
            <div className="hub-race-heading-row">
              <h2 className="hub-race-heading">{selection.label}</h2>
              <span
                className="hub-badge hub-badge-community"
                data-startlist-badge={isLocal ? 'local' : 'community'}
              >
                {isLocal ? t.badgeLocal : t.badgeCommunity}
              </span>
            </div>
            <div className="hub-race-subline-row">
              {metaParts && <span className="hub-race-subline">{metaParts}</span>}
              <a
                href={attributionUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hub-fis-ext-link"
              >
                fis-ski.com ↗
              </a>
            </div>
          </div>
        </div>
      </div>

      {overridden && (
        <div className="hub-note-bar is-warning" role="status">
          {t.autoOverrideBanner}
        </div>
      )}

      {loading && (
        <div className="hub-state-box" role="status" aria-live="polite">
          {t.loadingList}
        </div>
      )}

      {error && !loading && (
        <div className="hub-state-box hub-state-error" role="alert">
          <p>{error}</p>
          <div className="hub-empty-actions">
            <button
              type="button"
              className="hub-btn hub-btn-secondary"
              onClick={onBackToLive}
            >
              {raceT.backToLive}
            </button>
          </div>
        </div>
      )}

      {!loading && !error && penaltyFloor && (
        <>
          <p className="hub-provisional-notice" role="note">
            {isLocal ? t.localNotice : t.unverifiedNotice}
          </p>

          <div className="hub-telemetry-strip is-ribbon tabular-nums">
            <div className="hub-stat-cell">
              <span className="hub-stat-label">{t.floorValLabel}</span>{' '}
              <span
                className="hub-stat-value is-accent"
                data-penalty-floor={penaltyFloor.penalty_floor.toFixed(2)}
              >
                {formatDecimal(penaltyFloor.penalty_floor, locale, 2)}
              </span>{' '}
              <div className="hub-badge-row">
                {penaltyFloor.adder > 0 && (
                  <span className="hub-badge hub-badge-warning">
                    {raceT.adderBadge}
                  </span>
                )}{' '}
                {penaltyFloor.clamped && (
                  <span className="hub-badge hub-badge-warning">
                    {raceT.clampedBadge}
                  </span>
                )}{' '}
                {penaltyFloor.double_max_triggered && (
                  <span className="hub-badge hub-badge-danger">
                    {raceT.doubleMaxBadge}
                  </span>
                )}
              </div>
            </div>

            <div className="hub-stat-cell">
              <span className="hub-stat-label">{t.floorSumBLabel}</span>{' '}
              <span className="hub-stat-value">
                {formatDecimal(penaltyFloor.sum_b, locale, 2)}
              </span>
            </div>

            <div className="hub-stat-cell">
              <span className="hub-stat-label">{t.floorRawLabel}</span>{' '}
              <span className="hub-stat-value">
                {formatDecimal(penaltyFloor.raw_floor, locale, 2)}
              </span>
            </div>

            <div className="hub-stat-cell">
              <span className="hub-stat-label">{t.floorVerifiedLabel}</span>{' '}
              <span className="hub-stat-value">
                {serverData
                  ? `${formatDecimal(serverData.verified_fis_pct, locale, 1)}${
                      locale === 'fr' ? '\u00a0%' : '%'
                    }`
                  : `${starters.length}`}
              </span>
            </div>
          </div>

          <div className="hub-equation-card hub-startlist-floor-card tabular-nums">
            <div className="hub-equation-head">
              <span className="hub-field-label">{t.floorTitle}</span>{' '}
              <span className="hub-badge">
                {raceT.boundsLabel}{' '}
                {formatDecimal(penaltyFloor.category_min, locale, 0)}–
                {formatDecimal(penaltyFloor.category_max, locale, 0)}
              </span>
            </div>
            <p className="hub-confidence-note">{t.floorSubtitle}</p>

            <div className="hub-equation-strip">
              <div className="hub-eq-group">
                <span className="hub-eq-paren">(</span>{' '}
                <div className="hub-eq-term">
                  <span className="hub-eq-label">2 × {raceT.sumBLabel}</span>{' '}
                  <span className="hub-eq-val">
                    {formatDecimal(penaltyFloor.sum_b * 2, locale, 2)}
                  </span>
                </div>{' '}
                <span className="hub-eq-paren">)</span>{' '}
                <span className="hub-eq-op">÷ 10</span>
              </div>{' '}
              <span className="hub-eq-op">=</span>{' '}
              <div className="hub-eq-term">
                <span className="hub-eq-label">{t.floorRawLabel}</span>{' '}
                <span className="hub-eq-val">
                  {formatDecimal(penaltyFloor.raw_floor, locale, 2)}
                </span>
              </div>{' '}
              <span className="hub-eq-op">+</span>{' '}
              <div className="hub-eq-term">
                <span className="hub-eq-label">{raceT.zTermLabel}</span>{' '}
                <span className="hub-eq-val">
                  {formatDecimal(penaltyFloor.z_value, locale, 2)}
                </span>
              </div>{' '}
              {penaltyFloor.adder > 0 && (
                <>
                  <span className="hub-eq-op">+</span>{' '}
                  <div className="hub-eq-term is-warning">
                    <span className="hub-eq-label">{raceT.adderTermLabel}</span>{' '}
                    <span className="hub-eq-val">
                      {formatDecimal(penaltyFloor.adder, locale, 2)}
                    </span>
                  </div>{' '}
                </>
              )}
              <span className="hub-eq-arrow">→</span>{' '}
              <div className="hub-eq-term is-result">
                <span className="hub-eq-label">{t.floorValLabel}</span>{' '}
                <span className="hub-eq-val is-accent">
                  {formatDecimal(penaltyFloor.penalty_floor, locale, 2)}
                </span>
              </div>
            </div>
          </div>

          <div className="hub-pool-block">
            <h3 className="hub-subhead">{t.floorPoolBTitle}</h3>
            <div className="hub-table-wrap">
              <table className="hub-table hub-pool-table tabular-nums">
                <thead>
                  <tr>
                    <th>{raceT.colBib}</th>
                    <th>{raceT.colName}</th>
                    <th className="hub-col-desktop-only">{raceT.colNat}</th>
                    <th>{raceT.drawerFisCode}</th>
                    <th className="hub-col-num">{raceT.colListPts}</th>
                    <th className="hub-col-num">{raceT.colCapped}</th>
                  </tr>
                </thead>
                <tbody>
                  {penaltyFloor.b_pool.map((row, idx) => (
                    <tr key={`${row.bib ?? 'pad'}-${row.fis_code ?? idx}`}>
                      <td className="hub-mono">{row.bib ?? '—'}</td>
                      <td className="hub-cell-name">
                        <span className="hub-cell-primary">
                          {row.name}
                          {row.is_padding ? raceT.padSuffix : ''}
                        </span>
                      </td>
                      <td className="hub-mono hub-col-desktop-only">
                        {row.nation || '—'}
                      </td>
                      <td className="hub-mono">{row.fis_code || '—'}</td>
                      <td className="hub-mono hub-col-num">
                        {formatDecimal(row.list_points_raw, locale, 2)}
                      </td>
                      <td className="hub-mono hub-col-num">
                        {formatDecimal(row.list_points_capped, locale, 2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="hub-pool-block">
            <div className="hub-group-head">
              <h3 className="hub-subhead">{t.floorStarterListTitle}</h3>
              <span className="hub-group-count tabular-nums">
                {filteredStarters.length}
              </span>
            </div>

            <div className="hub-sheet-search-wrap">
              <label htmlFor="hub-startlist-search" className="sr-only">
                {raceT.searchAria}
              </label>
              <input
                id="hub-startlist-search"
                type="search"
                className="hub-input hub-sheet-search"
                placeholder={raceT.searchPlaceholder}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="hub-table-wrap">
              <table className="hub-table tabular-nums">
                <thead>
                  <tr>
                    <th>{raceT.colBib}</th>
                    <th>{raceT.drawerFisCode}</th>
                    <th>{raceT.colAthlete}</th>
                    <th className="hub-col-desktop-only">{raceT.colNat}</th>
                    <th className="hub-col-num">{raceT.colListPts}</th>
                    <th>{t.colVerified}</th>
                  </tr>
                </thead>
                {filteredStarters.length > VIRTUALIZE_ROW_THRESHOLD ? (
                  <VirtualizedStartersTbody
                    starters={filteredStarters}
                    locale={locale}
                    raceT={raceT}
                    t={t}
                    onLookupAthlete={onLookupAthlete}
                  />
                ) : (
                  <tbody>
                    {filteredStarters.map((s) => (
                      <tr key={`${s.b}-${s.f}`}>
                        <td className="hub-mono">{s.b}</td>
                        <td className="hub-mono">
                          {s.verified_u18 ? (
                            <button
                              type="button"
                              className="hub-link-timing-btn"
                              onClick={() => onLookupAthlete(s.f)}
                            >
                              {s.f}
                            </button>
                          ) : (
                            s.f
                          )}
                        </td>
                        <td className="hub-cell-name">
                          <span className="hub-cell-primary">
                            {s.full_name || `FIS ${s.f}`}
                          </span>
                        </td>
                        <td className="hub-mono hub-col-desktop-only">
                          {s.nation || '—'}
                        </td>
                        <td className="hub-mono hub-col-num">
                          {formatDecimal(s.fis_points, locale, 2)}
                        </td>
                        <td>
                          <span
                            className={`hub-badge ${
                              s.verified_u18
                                ? 'hub-badge-positive'
                                : 'hub-badge-warning'
                            }`}
                          >
                            {s.verified_u18 ? t.verifiedTag : t.unmatchedTag}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                )}
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
