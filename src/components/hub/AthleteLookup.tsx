'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BrandLogoMark } from '@/components/BrandLogoMark';
import type { Locale } from '@/data/runStore';
import { AthleteTrajectoryChart } from './AthleteTrajectoryChart';
import { HUB_COPY } from './hubCopy';
import { CURRENT_SEASON_START_ISO, useHubStore } from './hubStore';
import { PointsDeltaBadge } from './PointsDeltaBadge';
import { formatDateIso } from './raceTelemetryUtils';
import type {
  AthleteDetailResponse,
  AthleteResultEntry,
  AthleteSearchItem,
} from './types';

interface AthleteLookupProps {
  locale: Locale;
  initialQuery?: string | null;
}

const DISCIPLINES = ['GS', 'SL', 'SG', 'DH', 'AC'] as const;

function normalizeShortDisc(raw: string): string {
  const k = (raw || '').trim().toLowerCase();
  if (k.includes('giant') || k === 'gs') return 'GS';
  if (k.includes('super') || k === 'sg') return 'SG';
  if (k.includes('downhill') || k === 'dh') return 'DH';
  if (k.includes('combined') || k === 'ac') return 'AC';
  if (k.includes('slalom') || k === 'sl') return 'SL';
  return (raw || '').trim().toUpperCase();
}

export function AthleteLookup({ locale, initialQuery }: AthleteLookupProps) {
  const t = HUB_COPY[locale].athletes;

  const query = useHubStore((s) => s.athleteQuery);
  const setQuery = useHubStore((s) => s.setAthleteQuery);
  const searchNonce = useHubStore((s) => s.athleteSearchNonce);
  const results = useHubStore((s) => s.athleteResults);
  const hasSearched = useHubStore((s) => s.athleteHasSearched);
  const setSearchResults = useHubStore((s) => s.setAthleteSearchResults);
  const detail = useHubStore((s) => s.athleteDetail);
  const setDetail = useHubStore((s) => s.setAthleteDetail);
  const h2hBaseline = useHubStore((s) => s.h2hBaseline);
  const setH2hBaseline = useHubStore((s) => s.setH2hBaseline);
  const h2hSearchOpen = useHubStore((s) => s.h2hSearchOpen);
  const setH2hSearchOpen = useHubStore((s) => s.setH2hSearchOpen);
  const myFisCode = useHubStore((s) => s.myFisCode);
  const selectRace = useHubStore((s) => s.selectRace);
  const openListSimFromAthlete = useHubStore((s) => s.openListSimFromAthlete);

  const [searching, setSearching] = useState<boolean>(false);
  const [searchErr, setSearchErr] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);
  const [detailErr, setDetailErr] = useState<string | null>(null);

  // Inline Second-Athlete Search state for instant H2H discovery
  const [h2hQuery, setH2hQuery] = useState<string>('');
  const [h2hResults, setH2hResults] = useState<AthleteSearchItem[]>([]);
  const [h2hSearching, setH2hSearching] = useState<boolean>(false);

  const searchAbortRef = useRef<AbortController | null>(null);
  const detailAbortRef = useRef<AbortController | null>(null);
  const h2hAbortRef = useRef<AbortController | null>(null);
  const lastHandledNonceRef = useRef<number>(0);
  const mainSearchRef = useRef<HTMLInputElement | null>(null);
  const h2hInputRef = useRef<HTMLInputElement | null>(null);

  const [attributionUrl, setAttributionUrl] = useState<string>(
    'https://www.fis-ski.com/DB/alpine-skiing/biographies.html'
  );

  const mapInternalAthlete = useCallback((raw: Record<string, unknown>): AthleteSearchItem => {
    const fisCode = String(raw.fis_code ?? raw.competitor_id ?? '').trim();
    const rawPts = (raw.points as Record<string, number | null> | undefined) ?? {
      SL: (raw.sl_pts as number | null | undefined) ?? null,
      GS: (raw.gs_pts as number | null | undefined) ?? null,
      SG: (raw.sg_pts as number | null | undefined) ?? null,
      DH: (raw.dh_pts as number | null | undefined) ?? null,
      AC: (raw.ac_pts as number | null | undefined) ?? null,
    };
    const rawRanks = (raw.ranks as Record<string, number | null> | undefined) ?? {
      SL: (raw.sl_rank as number | null | undefined) ?? null,
      GS: (raw.gs_rank as number | null | undefined) ?? null,
      SG: (raw.sg_rank as number | null | undefined) ?? null,
      DH: (raw.dh_rank as number | null | undefined) ?? null,
      AC: (raw.ac_rank as number | null | undefined) ?? null,
    };
    return {
      competitor_id: (raw.competitor_id as number | string | undefined) ?? fisCode,
      fis_code: fisCode,
      name: String(raw.name ?? raw.full_name ?? ''),
      nation: String(raw.nation ?? ''),
      gender: String(raw.gender ?? ''),
      active: typeof raw.active === 'boolean' ? raw.active : true,
      points: rawPts,
      ranks: rawRanks,
    };
  }, []);

  const loadDetail = useCallback(
    async (competitorId: number | string) => {
      detailAbortRef.current?.abort();
      const controller = new AbortController();
      detailAbortRef.current = controller;

      setDetailLoading(true);
      setDetailErr(null);
      try {
        const res = await fetch(
          `/api/hub/athletes/${encodeURIComponent(String(competitorId))}`,
          {
            cache: 'no-store',
            signal: controller.signal,
          }
        );
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.detail || `HTTP ${res.status}`);
        }
        setDetail((await res.json()) as AthleteDetailResponse);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setDetail(null);
        setDetailErr(err instanceof Error ? err.message : t.profileError);
      } finally {
        if (detailAbortRef.current === controller) {
          setDetailLoading(false);
        }
      }
    },
    [setDetail, t.profileError]
  );

  const runSearch = useCallback(
    async (q: string) => {
      const trimmed = q.trim();
      if (!trimmed) return;
      if (trimmed.length < 3) {
        searchAbortRef.current?.abort();
        setSearching(false);
        setSearchResults([], false);
        setSearchErr(t.minCharsHint);
        return;
      }
      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;

      setSearching(true);
      setSearchErr(null);
      try {
        const res = await fetch(
          `/api/internal/athletes?q=${encodeURIComponent(trimmed)}&limit=25`,
          { cache: 'no-store', signal: controller.signal }
        );
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.detail || `HTTP ${res.status}`);
        }
        const json = (await res.json()) as {
          attribution_url?: string;
          athletes?: Array<Record<string, unknown>>;
        };
        if (json.attribution_url) {
          setAttributionUrl(json.attribution_url);
        }
        const mapped = Array.isArray(json.athletes)
          ? json.athletes.map(mapInternalAthlete)
          : [];
        setSearchResults(mapped, true);
        if (mapped.length === 1) {
          void loadDetail(mapped[0].competitor_id);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setSearchErr(err instanceof Error ? err.message : t.searchError);
      } finally {
        if (searchAbortRef.current === controller) {
          setSearching(false);
        }
      }
    },
    [loadDetail, mapInternalAthlete, setSearchResults, t.minCharsHint, t.searchError]
  );

  // Trigger search on external lookup handoff (from RACE row or ?q= URL param)
  useEffect(() => {
    if (
      searchNonce > 0 &&
      searchNonce !== lastHandledNonceRef.current &&
      query.trim()
    ) {
      lastHandledNonceRef.current = searchNonce;
      void runSearch(query);
    } else if (
      initialQuery &&
      initialQuery.trim() &&
      !hasSearched &&
      results.length === 0
    ) {
      setQuery(initialQuery.trim());
      void runSearch(initialQuery.trim());
    }
  }, [
    searchNonce,
    initialQuery,
    query,
    hasSearched,
    results.length,
    runSearch,
    setQuery,
  ]);

  useEffect(() => {
    if (h2hSearchOpen) {
      requestAnimationFrame(() => h2hInputRef.current?.focus());
    }
  }, [h2hSearchOpen]);

  // Escape closes inline H2H picker
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (h2hSearchOpen) {
          e.preventDefault();
          setH2hSearchOpen(false);
        } else if (document.activeElement === mainSearchRef.current) {
          mainSearchRef.current?.blur();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [h2hSearchOpen, setH2hSearchOpen]);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
      detailAbortRef.current?.abort();
      h2hAbortRef.current?.abort();
    };
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(query);
  };

  const runH2hSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = h2hQuery.trim();
    if (trimmed.length < 3) {
      h2hAbortRef.current?.abort();
      setH2hResults([]);
      return;
    }
    h2hAbortRef.current?.abort();
    const controller = new AbortController();
    h2hAbortRef.current = controller;

    setH2hSearching(true);
    try {
      const res = await fetch(
        `/api/internal/athletes?q=${encodeURIComponent(trimmed)}&limit=10`,
        { cache: 'no-store', signal: controller.signal }
      );
      if (!res.ok) return;
      const json = (await res.json()) as {
        attribution_url?: string;
        athletes?: Array<Record<string, unknown>>;
      };
      if (json.attribution_url) {
        setAttributionUrl(json.attribution_url);
      }
      const mapped = Array.isArray(json.athletes)
        ? json.athletes.map(mapInternalAthlete)
        : [];
      setH2hResults(mapped);
      if (mapped.length === 1) {
        void loadDetail(mapped[0].competitor_id);
        setH2hSearchOpen(false);
      }
    } catch {
      // Ignore abort / network errors
    } finally {
      if (h2hAbortRef.current === controller) {
        setH2hSearching(false);
      }
    }
  };

  const handleOpenRecentRace = (r: AthleteResultEntry) => {
    if (!r.race_id) return;
    const shortDisc = normalizeShortDisc(r.discipline);
    const isoDate = formatDateIso(r.date);
    selectRace({
      kind: 'fis',
      fisRaceId: r.race_id,
      date: isoDate || null,
      label: `${r.place} · ${shortDisc} (${isoDate})`,
    });
  };

  const handleSimulateDiscipline = (disc: string) => {
    if (!detail) return;
    const recentList = Array.isArray(detail.recent_results)
      ? detail.recent_results
      : [];
    // Only this season's results count towards the next list
    const discResults = recentList
      .filter(
        (r) =>
          normalizeShortDisc(r.discipline) === disc &&
          r.fis_points !== null &&
          Number.isFinite(r.fis_points) &&
          formatDateIso(r.date) >= CURRENT_SEASON_START_ISO
      )
      .map((r) => r.fis_points as number)
      .sort((a, b) => a - b)
      .slice(0, 6);
    const currentPts = detail.current_points?.[disc] ?? null;

    openListSimFromAthlete({
      discipline: disc,
      currentPts,
      // The FIS list marks "+" or "^" when results are missing and there are no base points
      hasBasePoints:
        currentPts !== null && !/[+^]/.test(detail.current_flags?.[disc] ?? ''),
      results: discResults,
      athleteName: detail.profile.name,
    });
  };

  const handleSwapH2h = () => {
    if (!h2hBaseline || !detail) return;
    const prevBase = h2hBaseline;
    setH2hBaseline(detail);
    setDetail(prevBase);
  };

  const showActiveH2hTable = Boolean(
    h2hBaseline &&
      detail &&
      h2hBaseline.profile.competitor_id !== detail.profile.competitor_id
  );

  const detailRecent = Array.isArray(detail?.recent_results)
    ? detail.recent_results
    : [];
  const detailHistory = Array.isArray(detail?.points_history)
    ? detail.points_history
    : [];

  return (
    <section className="hub-panel hub-athletes-panel" aria-label={t.sectionAria}>
      {/* Persistent Comparing vs. [Athlete] Bar */}
      {h2hBaseline && (
        <div className="hub-h2h-banner">
          <div className="hub-h2h-banner-info">
            <span className="hub-badge hub-badge-accent">H2H</span>
            <span className="hub-mono">
              {t.h2hComparingBanner}{' '}
              <strong>{h2hBaseline.profile.name}</strong> (FIS{' '}
              {h2hBaseline.profile.fis_code})
            </span>
          </div>
          <div className="hub-h2h-banner-actions">
            <button
              type="button"
              className="hub-btn hub-btn-sm hub-btn-secondary"
              onClick={() => setH2hSearchOpen(!h2hSearchOpen)}
            >
              {t.h2hPickSecondBtn}
            </button>
            {showActiveH2hTable && (
              <button
                type="button"
                className="hub-btn hub-btn-sm hub-btn-secondary"
                onClick={handleSwapH2h}
              >
                {t.h2hSwapBtn}
              </button>
            )}
            <button
              type="button"
              className="hub-btn hub-btn-sm hub-btn-secondary"
              onClick={() => {
                setH2hBaseline(null);
                setH2hSearchOpen(false);
                setH2hResults([]);
              }}
            >
              {t.h2hClear}
            </button>
          </div>
        </div>
      )}

      {/* Inline Second-Athlete Search Picker for H2H */}
      {h2hBaseline && h2hSearchOpen && (
        <div className="hub-h2h-picker">
          <form className="hub-search-row" onSubmit={runH2hSearch}>
            <input
              ref={h2hInputRef}
              type="text"
              inputMode="search"
              className="hub-input"
              placeholder={t.h2hPickSecondPlaceholder}
              value={h2hQuery}
              onChange={(e) => setH2hQuery(e.target.value)}
            />
            <button
              type="submit"
              className="hub-btn hub-btn-accent hub-btn-sm"
              disabled={h2hSearching}
            >
              {t.searchBtn}
            </button>
          </form>
          {h2hResults.length > 0 && (
            <ul className="hub-h2h-pick-list">
              {h2hResults.map((ath) => (
                <li key={ath.competitor_id}>
                  <button
                    type="button"
                    className="hub-h2h-pick-btn"
                    onClick={() => {
                      void loadDetail(ath.competitor_id);
                      setH2hSearchOpen(false);
                    }}
                  >
                    <span className="hub-h2h-pick-name">{ath.name}</span>
                    <span className="hub-mono">
                      {ath.nation} · FIS {ath.fis_code}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Primary Athlete Search Command Bar */}
      <form className="hub-toolbar hub-athlete-toolbar" onSubmit={handleSubmit}>
        <div className="hub-field hub-field-grow">
          <label htmlFor="athlete-search-input" className="hub-field-label">
            {t.searchLabel}
          </label>
          <div className="hub-search-row">
            <input
              ref={mainSearchRef}
              id="athlete-search-input"
              type="text"
              inputMode="search"
              enterKeyHint="search"
              data-hub-search="true"
              className="hub-input"
              placeholder={t.searchPlaceholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button
              type="submit"
              className="hub-btn hub-btn-accent"
              disabled={searching}
            >
              {t.searchBtn}
            </button>
          </div>
        </div>

        <div className="hub-athlete-shortcuts">
          <button
            type="button"
            className="hub-btn hub-btn-secondary"
            onClick={() => {
              setQuery('6100596');
              void runSearch('6100596');
            }}
          >
            {t.quickJulian}
          </button>
          {myFisCode && myFisCode !== '6100596' && (
            <button
              type="button"
              className="hub-btn hub-btn-secondary"
              onClick={() => {
                setQuery(myFisCode);
                void runSearch(myFisCode);
              }}
            >
              {t.quickMyFis} · {myFisCode}
            </button>
          )}
        </div>
      </form>

      {searchErr && (
        <div className="hub-state-box hub-state-error" role="alert">
          {searchErr}
        </div>
      )}

      {hasSearched && !searching && results.length === 0 && !searchErr && (
        <div className="hub-state-box">{t.noResults}</div>
      )}

      {results.length > 0 && (
        <ul className="hub-athlete-results hub-athlete-results-grid">
          {results.map((ath) => (
            <li key={ath.competitor_id} className="hub-athlete-item">
              <button
                type="button"
                className={`hub-athlete-btn ${
                  detail?.profile.competitor_id === ath.competitor_id
                    ? 'is-active'
                    : ''
                }`}
                onClick={() => void loadDetail(ath.competitor_id)}
              >
                <div className="hub-race-top">
                  <span className="hub-mono">FIS {ath.fis_code}</span>
                  <span className="hub-mono">
                    {[ath.nation, ath.gender].filter(Boolean).join(' · ')}
                  </span>
                  <span
                    className={`hub-badge ${
                      ath.active ? 'hub-badge-positive' : ''
                    }`}
                  >
                    {ath.active ? t.activeTag : t.inactiveTag}
                  </span>
                </div>
                <div className="hub-race-name">{ath.name}</div>{' '}
                <div className="hub-athlete-pts-mini tabular-nums">
                  {DISCIPLINES.map((d) => {
                    const pVal = ath.points?.[d];
                    return (
                      <span key={d} className="hub-mono">
                        {d}:{' '}
                        {pVal !== null && pVal !== undefined
                          ? pVal.toFixed(2)
                          : '—'}{' '}
                      </span>
                    );
                  })}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      {results.length > 0 && (
        <div className="hub-race-subline">
          <a href={attributionUrl} target="_blank" rel="noopener noreferrer">
            {t.fisAttributionLabel}
          </a>
        </div>
      )}

      {detailLoading && (
        <div
          className="hub-state-box hub-state-loading"
          role="status"
          aria-live="polite"
        >
          <BrandLogoMark variant="inline" loop />
          <span>{t.loadingProfile}</span>
        </div>
      )}
      {detailErr && (
        <div className="hub-state-box hub-state-error" role="alert">
          {detailErr}
        </div>
      )}

      {detail && !detailLoading && (
        <article className="hub-card hub-athlete-profile">
          <div className="hub-profile-head">
            <div>
              <div className="hub-mono hub-profile-code">
                {detail.profile.nation} · FIS {detail.profile.fis_code} · ID{' '}
                {detail.profile.competitor_id}
              </div>
              <h2 className="hub-race-heading">{detail.profile.name}</h2>
              <div className="hub-race-subline">
                {[
                  detail.profile.nation,
                  detail.profile.gender,
                  detail.profile.team || '',
                ]
                  .filter(Boolean)
                  .join(' · ') || 'FIS U18+'}
                {' · '}
                <a
                  href={detail.fis_profile_url ?? attributionUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t.fisAttributionLabel}
                </a>
              </div>
            </div>
            <div className="hub-profile-actions">
              <span
                className={`hub-badge ${
                  detail.profile.active ? 'hub-badge-positive' : ''
                }`}
              >
                {detail.profile.active ? t.activeTag : t.inactiveTag}
              </span>
              <button
                type="button"
                className="hub-btn hub-btn-secondary"
                onClick={() => {
                  setH2hBaseline(detail);
                  setH2hSearchOpen(true);
                }}
              >
                {t.h2hBtn}
              </button>
            </div>
          </div>

          {/* Side-by-Side 5-Discipline FIS Points Matrix + D3 Progression Trajectory */}
          <div className="hub-scouting-split">
            <div className="hub-scouting-matrix-col">
              <h3 className="hub-subhead">{t.pointsTitle}</h3>
              <div className="hub-scouting-matrix tabular-nums">
                {DISCIPLINES.map((d) => {
                  const pts = detail.current_points?.[d] ?? null;
                  const rk = detail.current_ranks?.[d] ?? null;
                  const hasRecentInDisc = detailRecent.some(
                    (r) =>
                      normalizeShortDisc(r.discipline) === d &&
                      r.fis_points !== null
                  );
                  const canSim = pts !== null || hasRecentInDisc;
                  return (
                    <div key={d} className="hub-disc-card">
                      <div className="hub-disc-card-top">
                        <span className="hub-stat-label">{d}</span>{' '}
                        <span className="hub-stat-sub">
                          {rk ? `#${rk}` : '—'}
                        </span>
                      </div>{' '}
                      <span className="hub-stat-value">
                        {pts !== null ? pts.toFixed(2) : '—'}
                      </span>
                      {canSim && (
                        <>
                          {' '}
                          <button
                            type="button"
                            className="hub-disc-sim-btn"
                            aria-label={`${t.simListAriaPrefix} ${d}`}
                            onClick={() => handleSimulateDiscipline(d)}
                          >
                            {t.simListBtn}
                          </button>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="hub-scouting-chart-col">
              <AthleteTrajectoryChart
                locale={locale}
                athleteName={detail.profile.name}
                history={detailHistory}
              />
            </div>
          </div>

          {/* Head-to-Head Comparison Table */}
          {showActiveH2hTable && h2hBaseline && (
            <div className="hub-h2h-box">
              <div className="hub-h2h-head">
                <h3 className="hub-subhead">
                  {t.h2hTitle}: {detail.profile.name} {t.h2hVs}{' '}
                  {h2hBaseline.profile.name}
                </h3>
                <button
                  type="button"
                  className="hub-btn hub-btn-sm hub-btn-secondary"
                  onClick={() => setH2hBaseline(null)}
                >
                  {t.h2hClear}
                </button>
              </div>
              <div className="hub-table-wrap">
                <table className="hub-table tabular-nums">
                  <thead>
                    <tr>
                      <th>{t.colDisc}</th>
                      <th className="hub-col-num">{detail.profile.name}</th>
                      <th className="hub-col-num">{h2hBaseline.profile.name}</th>
                      <th className="hub-col-num">{t.colDelta}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {DISCIPLINES.map((d) => {
                      const a = detail.current_points?.[d] ?? null;
                      const b = h2hBaseline.current_points?.[d] ?? null;
                      const delta = a !== null && b !== null ? a - b : null;
                      return (
                        <tr key={d}>
                          <td className="hub-mono">{d}</td>
                          <td className="hub-mono hub-col-num">
                            {a !== null ? a.toFixed(2) : '—'}
                          </td>
                          <td className="hub-mono hub-col-num">
                            {b !== null ? b.toFixed(2) : '—'}
                          </td>
                          <td className="hub-mono hub-col-num">
                            {delta !== null ? (
                              <PointsDeltaBadge
                                delta={delta}
                                locale={locale}
                                variant="inline"
                              />
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Clickable Recent FIS Results (race_id -> Jump directly to RACE) */}
          {detailRecent.length > 0 && (
            <div className="hub-pool-block">
              <div className="hub-group-head">
                <h3 className="hub-subhead">{t.recentTitle}</h3>
                <span className="hub-mono hub-recent-hint">
                  {t.recentClickHint}
                </span>
              </div>
              <div className="hub-recent-list tabular-nums">
                <div className="hub-recent-head">
                  <span>{t.colDate}</span>
                  <span>{t.colPlace}</span>
                  <span className="hub-col-desktop-only">{t.colCat}</span>
                  <span className="hub-col-desktop-only">{t.colDisc}</span>
                  <span className="hub-col-num">{t.colRank}</span>
                  <span className="hub-col-num">{t.colFisPts}</span>
                </div>
                {detailRecent.slice(0, 15).map((r, i) => {
                  const shortDisc = normalizeShortDisc(r.discipline);
                  const mobileSub = [r.category, shortDisc]
                    .filter(Boolean)
                    .join(' · ');
                  const isClickable = Boolean(r.race_id);

                  const rowCells = (
                    <>
                      <span className="hub-mono hub-recent-date">
                        {formatDateIso(r.date)}
                      </span>
                      <span className="hub-recent-place">
                        <span className="hub-cell-primary">
                          {r.place}
                          {r.nation ? ` (${r.nation})` : ''}
                        </span>
                        {mobileSub && (
                          <span className="hub-cell-sub">{mobileSub}</span>
                        )}
                      </span>
                      <span className="hub-mono hub-col-desktop-only">
                        {r.category}
                      </span>
                      <span className="hub-mono hub-col-desktop-only">
                        {r.discipline}
                      </span>
                      <span className="hub-mono hub-col-num">{r.rank}</span>
                      <span className="hub-mono hub-col-num hub-recent-pts">
                        {r.fis_points !== null && r.fis_points !== undefined
                          ? r.fis_points.toFixed(2)
                          : '—'}
                        {isClickable && (
                          <span className="hub-recent-arrow" aria-hidden="true">
                            →
                          </span>
                        )}
                      </span>
                    </>
                  );

                  return isClickable ? (
                    <button
                      key={`${r.date}-${r.race_id ?? i}`}
                      type="button"
                      className="hub-recent-row is-clickable"
                      onClick={() => handleOpenRecentRace(r)}
                    >
                      {rowCells}
                    </button>
                  ) : (
                    <div
                      key={`${r.date}-${r.race_id ?? i}`}
                      className="hub-recent-row"
                    >
                      {rowCells}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {detailHistory.length > 0 && (
            <div className="hub-pool-block">
              <h3 className="hub-subhead">{t.historyTitle}</h3>
              <div className="hub-table-wrap">
                <table className="hub-table tabular-nums">
                  <thead>
                    <tr>
                      <th>{t.colList}</th>
                      <th className="hub-col-num">GS</th>
                      <th className="hub-col-num">SL</th>
                      <th className="hub-col-num">SG</th>
                      <th className="hub-col-num hub-col-desktop-only">DH</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detailHistory.slice(0, 12).map((h, i) => {
                      const listLabel =
                        h.list_name ||
                        ((h as unknown as { list?: string; season?: string }).list
                          ? `${(h as unknown as { list?: string }).list} ${
                              (h as unknown as { season?: string }).season || ''
                            }`.trim()
                          : '—');
                      return (
                        <tr key={`${h.list_id ?? listLabel}-${i}`}>
                          <td className="hub-mono hub-cell-name">{listLabel}</td>
                          <td className="hub-mono hub-col-num">
                            {h.points?.GS !== null && h.points?.GS !== undefined
                              ? h.points.GS.toFixed(2)
                              : '—'}
                          </td>
                          <td className="hub-mono hub-col-num">
                            {h.points?.SL !== null && h.points?.SL !== undefined
                              ? h.points.SL.toFixed(2)
                              : '—'}
                          </td>
                          <td className="hub-mono hub-col-num">
                            {h.points?.SG !== null && h.points?.SG !== undefined
                              ? h.points.SG.toFixed(2)
                              : '—'}
                          </td>
                          <td className="hub-mono hub-col-num hub-col-desktop-only">
                            {h.points?.DH !== null && h.points?.DH !== undefined
                              ? h.points.DH.toFixed(2)
                              : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </article>
      )}

      <aside className="hub-shop-bridge" aria-label={t.shopBridgeCta}>
        <p className="hub-shop-bridge-lead">{t.shopBridgeLead}</p>
        <Link
          href={locale === 'fr' ? '/fr/coaching' : '/coaching'}
          prefetch={false}
          className="hub-btn hub-btn-secondary"
        >
          {t.shopBridgeCta}
        </Link>
      </aside>
    </section>
  );
}
