'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Locale } from '@/data/runStore';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { HUB_COPY } from './hubCopy';
import {
  getTodayIso,
  shiftIsoDate,
  useHubStore,
  type LiveDisciplineFilter,
  type LiveFilter,
  type LiveGenderFilter,
} from './hubStore';
import {
  formatDateTimeIso,
  formatRunPhase,
  isFisPointsRace,
  normalizeRaceText,
} from './raceTelemetryUtils';
import type { RaceSelection, RacesListResponse, RaceSummary } from './types';

const NA_COUNTRIES = new Set(['CAN', 'CANADA', 'USA', 'UNITED STATES']);

interface LiveBoardProps {
  locale: Locale;
  onSelectRace: (selection: RaceSelection) => void;
  onLoadDemoMsa: () => void;
  onOpenCalc?: () => void;
}

type UrgencyGroupKey =
  | 'LIVE'
  | 'START_LIST'
  | 'RESULTS'
  | 'SCHEDULED'
  | 'CANCELLED';

function normalizeRaceDisc(race: RaceSummary): string {
  const code = (race.discipline_code || '').trim().toUpperCase();
  if (code === 'SL' || code === 'GS' || code === 'SG' || code === 'DH' || code === 'AC') {
    return code;
  }
  const raw = (race.discipline || '').trim().toUpperCase();
  if (raw.includes('GIANT') || raw.includes('GÉANT') || raw.includes('GEANT') || raw.includes('GS')) {
    return 'GS';
  }
  if (raw.includes('SUPER') || raw.includes('SG')) return 'SG';
  if (raw.includes('DOWNHILL') || raw.includes('DESCENTE') || raw.includes('DH')) return 'DH';
  if (raw.includes('SLALOM') || raw.includes('SL')) return 'SL';
  return code || raw;
}

function normalizeRaceGender(race: RaceSummary): 'M' | 'W' | '' {
  const g = (race.gender || '').trim().toUpperCase();
  if (g === 'M' || g.startsWith('MEN') || g.startsWith('HOM')) return 'M';
  if (g === 'W' || g === 'F' || g === 'L' || g.startsWith('WOM') || g.startsWith('LAD') || g.startsWith('DAM')) {
    return 'W';
  }
  return '';
}

function isRaceOpenable(race: RaceSummary): boolean {
  return Boolean(
    race.lt_id !== null ||
      race.fis_race_id !== null ||
      race.fis_live_codex ||
      race.ficr_id
  );
}

function isCancelledRace(race: RaceSummary): boolean {
  const zone = (race.zone_status || '').trim().toUpperCase();
  const phase = (race.run_phase || '').trim().toUpperCase();
  const msg = (race.message || '').trim().toLowerCase();
  return zone === 'X' || phase === 'CANCELLED' || msg.includes('cancel');
}

function classifyUrgency(
  race: RaceSummary,
  boardDate: string,
  todayIso: string
): UrgencyGroupKey {
  if (isCancelledRace(race)) return 'CANCELLED';
  const zone = (race.zone_status || '').trim().toUpperCase();
  if (zone === 'L') return 'LIVE';
  if (zone === 'C') return 'START_LIST';
  if (zone === 'R') return 'RESULTS';
  // Past unopenable scheduled stubs belong in Cancelled & Archived
  if (boardDate < todayIso && !isRaceOpenable(race)) {
    return 'CANCELLED';
  }
  return 'SCHEDULED';
}

function isActiveBoardDate(boardDate: string, todayIso: string): boolean {
  const bParts = boardDate.split('-').map(Number);
  const tParts = todayIso.split('-').map(Number);
  if (
    bParts.length !== 3 ||
    tParts.length !== 3 ||
    bParts.some((n) => !Number.isFinite(n)) ||
    tParts.some((n) => !Number.isFinite(n))
  ) {
    return boardDate === todayIso;
  }
  const bMs = Date.UTC(bParts[0], bParts[1] - 1, bParts[2]);
  const tMs = Date.UTC(tParts[0], tParts[1] - 1, tParts[2]);
  return Math.abs(bMs - tMs) <= 86_400_000;
}

const LIVE_BOARD_POLL_MS = 25_000;
const LIVE_BOARD_MIN_REFETCH_MS = 15_000;

export function LiveBoard({
  locale,
  onSelectRace,
  onLoadDemoMsa,
  onOpenCalc,
}: LiveBoardProps) {
  const t = HUB_COPY[locale].live;
  const racePhasesCopy = HUB_COPY[locale].race.phases;

  const date = useHubStore((s) => s.liveDate);
  const setDate = useHubStore((s) => s.setLiveDate);
  const fisOnly = useHubStore((s) => s.liveFisOnly);
  const setFisOnly = useHubStore((s) => s.setLiveFisOnly);
  const toggleFisOnly = useHubStore((s) => s.toggleLiveFisOnly);
  const filter = useHubStore((s) => s.liveFilter);
  const setFilter = useHubStore((s) => s.setLiveFilter);
  const discFilter = useHubStore((s) => s.liveDiscipline);
  const setDiscFilter = useHubStore((s) => s.setLiveDiscipline);
  const genderFilter = useHubStore((s) => s.liveGender);
  const setGenderFilter = useHubStore((s) => s.setLiveGender);
  const search = useHubStore((s) => s.liveSearch);
  const setSearch = useHubStore((s) => s.setLiveSearch);
  const data = useHubStore((s) => s.liveRacesData);
  const loadedDate = useHubStore((s) => s.liveRacesLoadedDate);
  const setLiveRacesData = useHubStore((s) => s.setLiveRacesData);

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [jumpingLatest, setJumpingLatest] = useState<boolean>(false);
  const abortRef = useRef<AbortController | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const todayIso = getTodayIso();

  const handleJumpToLatest = useCallback(async () => {
    setJumpingLatest(true);
    try {
      const res = await fetch(
        `/api/hub/races/latest-date?before=${encodeURIComponent(date)}`,
        { cache: 'no-store' }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { date?: string };
      const target =
        json.date && /^\d{4}-\d{2}-\d{2}$/.test(json.date)
          ? json.date
          : '2026-04-11';
      setFilter('ALL');
      setDiscFilter('ALL');
      setGenderFilter('ALL');
      setSearch('');
      setDate(target);
    } catch {
      setFilter('ALL');
      setDiscFilter('ALL');
      setGenderFilter('ALL');
      setSearch('');
      setDate('2026-04-11');
    } finally {
      setJumpingLatest(false);
    }
  }, [date, setDate, setDiscFilter, setFilter, setGenderFilter, setSearch]);

  const loadRaces = useCallback(
    async (targetDate: string, opts?: { silent?: boolean }) => {
      const silent = Boolean(opts?.silent);
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const res = await fetch(
          `/api/hub/races?date=${encodeURIComponent(targetDate)}&fis_only=false`,
          { cache: 'no-store', signal: controller.signal }
        );
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(errBody.detail || `HTTP ${res.status}`);
        }
        const json = (await res.json()) as RacesListResponse;
        if (controller.signal.aborted) return;
        setLiveRacesData(targetDate, json);
        setError(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (controller.signal.aborted) return;
        if (!silent) {
          setError(err instanceof Error ? err.message : t.loadError);
        }
      } finally {
        if (abortRef.current === controller && !silent) {
          setLoading(false);
        }
      }
    },
    [setLiveRacesData, t.loadError]
  );

  const hasLiveOrStartListRaces = useMemo(
    () =>
      Boolean(
        data?.races.some((r) => {
          const z = (r.zone_status || '').trim().toUpperCase();
          return z === 'L' || z === 'C';
        })
      ),
    [data]
  );

  const hasBoardData = data !== null;
  const shouldAutoRefreshBoard =
    isActiveBoardDate(date, todayIso) || hasLiveOrStartListRaces;

  // Fetch when date changes or cache is empty; on active race days also silently refresh stale cached board
  useEffect(() => {
    if (loadedDate === date && hasBoardData) {
      if (shouldAutoRefreshBoard) {
        const loadedAt = useHubStore.getState().liveRacesLoadedAt;
        if (loadedAt === null || Date.now() - loadedAt >= LIVE_BOARD_MIN_REFETCH_MS) {
          void loadRaces(date, { silent: true });
        }
      }
      return;
    }
    void loadRaces(date);
  }, [date, loadedDate, hasBoardData, shouldAutoRefreshBoard, loadRaces]);

  // Background visibility-aware auto-refresh so RUN 1 -> BETWEEN RUNS -> RUN 2 updates without page reload
  useEffect(() => {
    if (!shouldAutoRefreshBoard || loadedDate !== date || !hasBoardData) {
      if (pollTimerRef.current) {
        window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      return;
    }

    let cancelled = false;

    const scheduleNext = () => {
      if (cancelled) return;
      if (pollTimerRef.current) window.clearTimeout(pollTimerRef.current);
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden'
      ) {
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return;
      }
      pollTimerRef.current = window.setTimeout(async () => {
        if (cancelled) return;
        await loadRaces(date, { silent: true });
        if (!cancelled) {
          scheduleNext();
        }
      }, LIVE_BOARD_POLL_MS);
    };

    const refreshOnResume = () => {
      if (cancelled) return;
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden'
      ) {
        if (pollTimerRef.current) {
          window.clearTimeout(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return;
      }
      const loadedAt = useHubStore.getState().liveRacesLoadedAt;
      if (loadedAt === null || Date.now() - loadedAt >= LIVE_BOARD_MIN_REFETCH_MS) {
        if (pollTimerRef.current) window.clearTimeout(pollTimerRef.current);
        void loadRaces(date, { silent: true }).then(() => {
          if (!cancelled) scheduleNext();
        });
      } else {
        scheduleNext();
      }
    };

    scheduleNext();
    document.addEventListener('visibilitychange', refreshOnResume);
    window.addEventListener('online', refreshOnResume);

    return () => {
      cancelled = true;
      if (pollTimerRef.current) {
        window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      document.removeEventListener('visibilitychange', refreshOnResume);
      window.removeEventListener('online', refreshOnResume);
    };
  }, [shouldAutoRefreshBoard, date, loadedDate, hasBoardData, loadRaces]);

  // Unconditional unmount abort — even on cached early-returns or manual retry clicks
  useEffect(() => {
    return () => {
      if (pollTimerRef.current) {
        window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      abortRef.current?.abort();
    };
  }, []);

  // Escape clears search when focused inside search input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && document.activeElement === searchInputRef.current) {
        if (search) {
          setSearch('');
        } else {
          searchInputRef.current?.blur();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [search, setSearch]);

  const baseRaces = useMemo(() => {
    if (!data) return [];
    return fisOnly ? data.races.filter(isFisPointsRace) : data.races;
  }, [data, fisOnly]);

  const { liveCount, resultsCount, cancelledCount } = useMemo(() => {
    let live = 0;
    let res = 0;
    let canc = 0;
    for (const r of baseRaces) {
      const grp = classifyUrgency(r, date, todayIso);
      if (grp === 'LIVE') live += 1;
      else if (grp === 'RESULTS') res += 1;
      else if (grp === 'CANCELLED') canc += 1;
    }
    return { liveCount: live, resultsCount: res, cancelledCount: canc };
  }, [baseRaces, date, todayIso]);

  const filteredRaces = useMemo(() => {
    const q = search.trim().toLowerCase();
    return baseRaces.filter((r) => {
      const grp = classifyUrgency(r, date, todayIso);
      if (filter === 'LIVE' && grp !== 'LIVE') return false;
      if (filter === 'RESULTS' && grp !== 'RESULTS') return false;
      if (filter === 'CANCELLED' && grp !== 'CANCELLED') return false;
      if (
        filter === 'NA' &&
        !NA_COUNTRIES.has((r.country || '').trim().toUpperCase())
      ) {
        return false;
      }
      if (discFilter !== 'ALL' && normalizeRaceDisc(r) !== discFilter) {
        return false;
      }
      if (genderFilter !== 'ALL' && normalizeRaceGender(r) !== genderFilter) {
        return false;
      }
      if (q) {
        const hay = [
          r.name,
          r.resort,
          r.country,
          r.region,
          r.fis_codex,
          r.fis_live_codex,
          r.national_codex,
          r.ficr_id,
          r.discipline,
          r.discipline_code,
          r.fis_category,
          r.lt_id !== null ? String(r.lt_id) : '',
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [baseRaces, date, todayIso, filter, discFilter, genderFilter, search]);

  const groupedRaces = useMemo(() => {
    const buckets: Record<UrgencyGroupKey, RaceSummary[]> = {
      LIVE: [],
      START_LIST: [],
      RESULTS: [],
      SCHEDULED: [],
      CANCELLED: [],
    };
    for (const race of filteredRaces) {
      buckets[classifyUrgency(race, date, todayIso)].push(race);
    }
    const order: UrgencyGroupKey[] = [
      'LIVE',
      'START_LIST',
      'RESULTS',
      'SCHEDULED',
      'CANCELLED',
    ];
    return order
      .map((key) => ({ key, races: buckets[key] }))
      .filter((g) => g.races.length > 0);
  }, [filteredRaces, date, todayIso]);

  const handleOpenRace = (race: RaceSummary) => {
    const zone = (race.zone_status || '').trim().toUpperCase();
    const isActiveOrStartList = zone === 'L' || zone === 'C';
    const normalizedLabel = normalizeRaceText(race.name);

    if (isActiveOrStartList) {
      if (race.lt_id !== null) {
        onSelectRace({
          kind: 'live',
          ltId: race.lt_id,
          sourceType: race.source_type,
          fisRaceId: race.fis_race_id,
          fisLiveCodex: race.fis_live_codex ?? null,
          ficrId: race.ficr_id ?? null,
          label: normalizedLabel,
        });
        return;
      }
      if (race.fis_live_codex) {
        onSelectRace({
          kind: 'fis-live',
          codex: race.fis_live_codex,
          fisRaceId: race.fis_race_id,
          date: race.race_date ?? date,
          label: normalizedLabel,
        });
        return;
      }
      if (race.ficr_id) {
        onSelectRace({
          kind: 'ficr',
          ficrId: race.ficr_id,
          fisRaceId: race.fis_race_id,
          label: normalizedLabel,
        });
        return;
      }
      if (race.fis_race_id !== null) {
        onSelectRace({
          kind: 'fis',
          fisRaceId: race.fis_race_id,
          fisLiveCodex: race.fis_live_codex ?? null,
          ficrId: race.ficr_id ?? null,
          date: race.race_date ?? date,
          label: normalizedLabel,
        });
        return;
      }
      return;
    }

    // Completed / Results or Scheduled-with-ID
    if (race.lt_id !== null) {
      onSelectRace({
        kind: 'live',
        ltId: race.lt_id,
        sourceType: race.source_type,
        fisRaceId: race.fis_race_id,
        fisLiveCodex: race.fis_live_codex ?? null,
        ficrId: race.ficr_id ?? null,
        label: normalizedLabel,
      });
      return;
    }
    if (race.fis_race_id !== null) {
      onSelectRace({
        kind: 'fis',
        fisRaceId: race.fis_race_id,
        fisLiveCodex: race.fis_live_codex ?? null,
        ficrId: race.ficr_id ?? null,
        date: race.race_date ?? date,
        label: normalizedLabel,
      });
      return;
    }
    if (race.fis_live_codex) {
      onSelectRace({
        kind: 'fis-live',
        codex: race.fis_live_codex,
        fisRaceId: null,
        date: race.race_date ?? date,
        label: normalizedLabel,
      });
      return;
    }
    if (race.ficr_id) {
      onSelectRace({
        kind: 'ficr',
        ficrId: race.ficr_id,
        fisRaceId: null,
        label: normalizedLabel,
      });
    }
  };

  const getZoneMeta = (race: RaceSummary) => {
    if (isCancelledRace(race)) {
      return { label: t.statusCancelled, tone: 'is-danger' };
    }
    const zone = (race.zone_status || '').toUpperCase();
    if (zone === 'L') return { label: t.statusLive, tone: 'is-live' };
    if (zone === 'C') return { label: t.statusStartList, tone: 'is-positive' };
    if (zone === 'R') return { label: t.statusResults, tone: 'is-neutral' };
    return { label: t.statusUpcoming, tone: 'is-warning' };
  };

  const getSourceLabel = (race: RaceSummary): string => {
    const src = (race.live_source || '').toLowerCase();
    if (src === 'ficr' || race.ficr_id || race.source_type === 'FICR') {
      return t.sourceLabels.ficr;
    }
    if (src === 'fis-live' || (race.fis_live_codex && !race.fis_race_id)) {
      return t.sourceLabels.fisLive;
    }
    if (race.fis_live_codex && race.fis_race_id) {
      return race.zone_status === 'R'
        ? t.sourceLabels.fisOfficial
        : t.sourceLabels.fisLive;
    }
    if (race.lt_id !== null) {
      return t.sourceLabels.liveTiming;
    }
    if (race.fis_race_id !== null) {
      return t.sourceLabels.fisOfficial;
    }
    return '';
  };

  const resetAllFilters = () => {
    setFilter('ALL');
    setDiscFilter('ALL');
    setGenderFilter('ALL');
    setSearch('');
  };

  const hasActiveSubFilters =
    filter !== 'ALL' ||
    discFilter !== 'ALL' ||
    genderFilter !== 'ALL' ||
    search.trim().length > 0;

  const showDegradedStrip = Boolean(
    data &&
      (!data.sources.live_timing_ok ||
        !data.sources.fis_calendar_ok ||
        data.sources.fis_live_ok === false ||
        data.sources.ficr_ok === false)
  );
  const hasBoardRaces = baseRaces.length > 0;
  const hasHiddenNonFisRaces = Boolean(
    fisOnly && data && data.races.length > 0 && baseRaces.length === 0
  );
  const rawBoardStatus =
    !loading && data
      ? `${filteredRaces.length}/${baseRaces.length} ${t.racesCountUnit}`
      : '';
  const debouncedBoardStatus = useDebouncedValue(rawBoardStatus, 350);

  return (
    <section className="hub-panel hub-live-panel" aria-label={t.boardAria}>
      {/* Command Bar: Date Steppers + Instant Search + Demo Shortcut */}
      <div className="hub-live-command">
        <div className="hub-date-stepper-wrap">
          <label htmlFor="hub-race-date" className="sr-only">
            {t.dateLabel}
          </label>
          <div className="hub-date-stepper">
            <button
              type="button"
              className="hub-stepper-btn"
              aria-label={t.datePrevAria}
              onClick={() => setDate(shiftIsoDate(date, -1))}
            >
              ←
            </button>
            <div className="hub-date-input-cell">
              <input
                id="hub-race-date"
                type="date"
                className="hub-input hub-date-input"
                aria-label={t.dateLabel}
                value={date}
                onChange={(e) => {
                  if (e.target.value) setDate(e.target.value);
                }}
              />
              <span className="hub-date-iso-overlay tabular-nums" aria-hidden="true">
                {date}
              </span>
            </div>
            <button
              type="button"
              className="hub-stepper-btn"
              aria-label={t.dateNextAria}
              onClick={() => setDate(shiftIsoDate(date, 1))}
            >
              →
            </button>
          </div>
          <button
            type="button"
            className={`hub-btn hub-btn-sm ${
              date === todayIso ? 'hub-btn-secondary is-current-day' : 'hub-btn-secondary'
            }`}
            onClick={() => setDate(todayIso)}
          >
            {t.todayBtn}
          </button>
        </div>

        <div className="hub-live-search-wrap">
          <label htmlFor="hub-live-search" className="sr-only">
            {t.searchLabel}
          </label>
          <input
            ref={searchInputRef}
            id="hub-live-search"
            type="search"
            data-hub-search="true"
            className="hub-input hub-search-input"
            placeholder={t.searchPlaceholder}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              className="hub-search-clear-btn"
              aria-label={t.clearSearchAria}
              onClick={() => setSearch('')}
            >
              ×
            </button>
          )}
        </div>

        <button
          type="button"
          className={`hub-btn hub-btn-sm hub-demo-chip ${
            hasBoardRaces ? 'hub-btn-ghost-demo' : 'hub-btn-accent'
          }`}
          onClick={() => {
            setDate('2026-04-11');
            onLoadDemoMsa();
          }}
        >
          {t.demoBtn}
        </button>
      </div>

      {/* Multi-Dimensional Filter Rail */}
      <div className="hub-live-filters-stack">
        <div className="hub-filter-bar" role="group" aria-label={t.filtersAria}>
          <button
            type="button"
            data-fis-only-toggle="true"
            className={`hub-filter-btn hub-fis-toggle ${fisOnly ? 'is-active' : ''}`}
            onClick={toggleFisOnly}
            aria-pressed={fisOnly}
            aria-label={t.fisOnlyAria}
            title={t.fisOnlyTitle}
          >
            <span className="hub-fis-toggle-sq" aria-hidden="true" />
            <span>{t.fisOnlyToggle}</span>
          </button>

          {(
            [
              ['LIVE', liveCount > 0 ? `${t.filters.LIVE} (${liveCount})` : t.filters.LIVE],
              [
                'RESULTS',
                resultsCount > 0
                  ? `${t.filters.RESULTS} (${resultsCount})`
                  : t.filters.RESULTS,
              ],
              ['NA', t.filters.NA],
              [
                'CANCELLED',
                cancelledCount > 0
                  ? `${t.filters.CANCELLED} (${cancelledCount})`
                  : t.filters.CANCELLED,
              ],
              ['ALL', t.filters.ALL],
            ] as Array<[LiveFilter, string]>
          ).map(([key, label]) => (
            <Fragment key={key}>
              <button
                type="button"
                className={`hub-filter-btn ${filter === key ? 'is-active' : ''} ${
                  key === 'LIVE' && liveCount > 0 ? 'has-live-count' : ''
                }`}
                onClick={() => setFilter(key)}
                aria-pressed={filter === key}
              >
                {label}
              </button>{' '}
            </Fragment>
          ))}
        </div>

        <div className="hub-subfilter-row">
          <div className="hub-chip-group" role="group" aria-label={t.discFiltersAria}>
            {(['ALL', 'SL', 'GS', 'SG', 'DH'] as LiveDisciplineFilter[]).map((d) => (
              <Fragment key={d}>
                <button
                  type="button"
                  className={`hub-micro-chip ${discFilter === d ? 'is-active' : ''}`}
                  aria-pressed={discFilter === d}
                  onClick={() => setDiscFilter(d)}
                >
                  {t.disciplines[d]}
                </button>{' '}
              </Fragment>
            ))}
          </div>{' '}

          <div className="hub-chip-group" role="group" aria-label={t.genderFiltersAria}>
            {(['ALL', 'M', 'W'] as LiveGenderFilter[]).map((g) => (
              <Fragment key={g}>
                <button
                  type="button"
                  className={`hub-micro-chip ${genderFilter === g ? 'is-active' : ''}`}
                  aria-pressed={genderFilter === g}
                  onClick={() => setGenderFilter(g)}
                >
                  {t.genders[g]}
                </button>{' '}
              </Fragment>
            ))}
          </div>{' '}

          <span className="hub-board-tally tabular-nums">
            {!loading && data
              ? `${filteredRaces.length}/${baseRaces.length} ${t.racesCountUnit}`
              : `— ${t.racesCountUnit}`}
          </span>
        </div>

        {showDegradedStrip && data && (
          <div className="hub-sources-banner" role="status">
            <div className="hub-sources-badges">
              {!data.sources.live_timing_ok && (
                <span className="hub-badge hub-badge-warning">{t.sourceLtDown}</span>
              )}
              {!data.sources.fis_calendar_ok && (
                <span className="hub-badge hub-badge-warning">{t.sourceFisDown}</span>
              )}
              {data.sources.fis_live_ok === false && (
                <span className="hub-badge hub-badge-warning">{t.sourceFisLiveDown}</span>
              )}
              {data.sources.ficr_ok === false && (
                <span className="hub-badge hub-badge-warning">{t.sourceFicrDown}</span>
              )}
            </div>
            <p className="hub-sources-hint">{t.degradedRecoveryHint}</p>
          </div>
        )}
      </div>

      {/* Geometry-Matched Skeleton Loaders (Zero CLS) */}
      {loading && (
        <div
          className="hub-race-grid"
          role="status"
          aria-live="polite"
          aria-label={t.loading}
        >
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="hub-race-card hub-race-skeleton" aria-hidden="true">
              <div className="hub-race-top">
                <span className="hub-skel-bar hub-skel-w20 hub-skel-h16" />
                <span className="hub-skel-bar hub-skel-w35 hub-skel-h14" />
                <span className="hub-skel-bar hub-skel-w15 hub-skel-h14" />
              </div>
              <span className="hub-skel-bar hub-skel-w80 hub-skel-h20" />
              <div className="hub-race-bottom">
                <span className="hub-skel-bar hub-skel-w45 hub-skel-h14" />
                <span className="hub-skel-bar hub-skel-w10 hub-skel-h14" />
              </div>
            </div>
          ))}
        </div>
      )}

      {error && (
        <div className="hub-state-box hub-state-error" role="alert">
          <div>
            {t.errorPrefix} {error}
          </div>
          <p className="hub-sources-hint">{t.degradedRecoveryHint}</p>
          <div className="hub-empty-actions">
            <button
              type="button"
              className="hub-btn hub-btn-secondary"
              onClick={() => void loadRaces(date)}
            >
              {t.retryBtn}
            </button>
            <button
              type="button"
              className="hub-btn hub-btn-accent"
              onClick={() => {
                setDate('2026-04-11');
                onLoadDemoMsa();
              }}
            >
              {t.demoBtn}
            </button>
            {onOpenCalc && (
              <button
                type="button"
                className="hub-btn hub-btn-secondary"
                onClick={onOpenCalc}
              >
                {t.feedFallbackCalcBtn}
              </button>
            )}
          </div>
        </div>
      )}

      {!loading && !error && filteredRaces.length === 0 && (
        <div className="hub-state-box">
          <div>
            {hasHiddenNonFisRaces && !hasActiveSubFilters ? t.emptyFisOnly : t.empty}
          </div>
          <div className="hub-empty-actions">
            {hasActiveSubFilters && (
              <button
                type="button"
                className="hub-btn hub-btn-secondary"
                onClick={resetAllFilters}
              >
                {t.resetFiltersBtn}
              </button>
            )}
            {hasHiddenNonFisRaces && (
              <button
                type="button"
                className="hub-btn hub-btn-secondary"
                onClick={() => setFisOnly(false)}
              >
                {t.showAllRacesBtn}
              </button>
            )}
            <button
              type="button"
              className="hub-btn hub-btn-secondary"
              disabled={jumpingLatest}
              onClick={() => void handleJumpToLatest()}
            >
              {jumpingLatest ? t.jumpLatestBusy : t.jumpLatestBtn}
            </button>
            <button
              type="button"
              className="hub-btn hub-btn-accent"
              onClick={() => {
                setDate('2026-04-11');
                onLoadDemoMsa();
              }}
            >
              {t.demoBtn}
            </button>
          </div>
        </div>
      )}

      {/* Urgency-Grouped Race Sections */}
      {!loading && !error && groupedRaces.length > 0 && (
        <div className="hub-race-groups">
          {groupedRaces.map((group) => (
            <div
              key={group.key}
              className="hub-race-group"
              data-race-group={group.key}
            >
              <div className="hub-group-head">
                <div className="hub-group-title-wrap">
                  {group.key === 'LIVE' && (
                    <span className="hub-tab-pulse-sq" aria-hidden="true" />
                  )}
                  <h2
                    className={`hub-group-title ${
                      group.key === 'LIVE'
                        ? 'is-live'
                        : group.key === 'CANCELLED'
                        ? 'is-danger'
                        : ''
                    }`}
                  >
                    {t.groups[group.key]}
                  </h2>
                </div>
                <span className="hub-group-count tabular-nums">
                  {group.races.length}
                </span>
              </div>

              <ul className="hub-race-grid">
                {group.races.map((race, idx) => {
                  const key = `${race.lt_id ?? 'x'}-${race.fis_race_id ?? 'x'}-${
                    race.fis_live_codex ?? 'x'
                  }-${race.ficr_id ?? idx}`;
                  const openable = isRaceOpenable(race);
                  const zoneMeta = getZoneMeta(race);
                  const phaseBadge =
                    group.key === 'LIVE'
                      ? formatRunPhase(race.run_phase, racePhasesCopy)
                      : null;
                  const sourceLabel = getSourceLabel(race);
                  const discCode = normalizeRaceDisc(race);
                  const metaTags = [
                    discCode,
                    race.gender,
                    race.fis_category,
                    race.country,
                  ]
                    .map((part) => (part || '').trim())
                    .filter(Boolean);

                  const cleanName = normalizeRaceText(race.name);
                  const cleanResort = normalizeRaceText(race.resort);
                  const isResortInName =
                    Boolean(cleanResort) &&
                    cleanName.toLowerCase().includes(cleanResort.toLowerCase());
                  const resortLine = [
                    isResortInName ? '' : cleanResort,
                    race.fis_codex ? `CODEX ${race.fis_codex}` : '',
                  ]
                    .map((part) => (part || '').trim())
                    .filter(Boolean)
                    .join(' · ');

                  const dateTimeDisplay =
                    formatDateTimeIso(race.race_date ?? date, race.start_time) ||
                    date;

                  const pdfCount = race.pdf_reports?.length ?? 0;

                  const content = (
                    <>
                      <div className="hub-race-top">
                        <div className="hub-race-status-pair">
                          <span className={`hub-zone-badge ${zoneMeta.tone}`}>
                            {zoneMeta.label}
                          </span>
                          {phaseBadge && (
                            <span
                              className={`hub-phase-badge ${phaseBadge.tone}`}
                              data-run-phase={race.run_phase ?? undefined}
                            >
                              {phaseBadge.label}
                            </span>
                          )}
                        </div>
                        <div className="hub-race-tags">
                          {metaTags.map((tag, ti) => (
                            <span
                              key={`${tag}-${ti}`}
                              className={`hub-race-tag ${ti === 0 ? 'is-disc' : ''}`}
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                        <span className="hub-race-time tabular-nums">
                          {dateTimeDisplay}
                        </span>
                      </div>

                      <div className="hub-race-name">{cleanName}</div>

                      <div className="hub-race-bottom">
                        <span className="hub-race-resort">{resortLine || '—'}</span>
                        <span className="hub-race-bottom-right">
                          {sourceLabel && (
                            <span className="hub-race-source-tag">
                              {sourceLabel}
                            </span>
                          )}
                          {pdfCount > 0 && (
                            <span className="hub-race-pdf-tag">
                              {pdfCount} {t.pdfCountLabel}
                            </span>
                          )}
                          {openable && (
                            <span className="hub-race-cta" aria-hidden="true">
                              {t.openRaceCta} →
                            </span>
                          )}
                        </span>
                      </div>
                    </>
                  );

                  return (
                    <li key={key} className="hub-race-item">
                      {openable ? (
                        <button
                          type="button"
                          className={`hub-race-card hub-race-btn ${zoneMeta.tone}`}
                          onClick={() => handleOpenRace(race)}
                        >
                          {content}
                        </button>
                      ) : (
                        <div className={`hub-race-card hub-race-info ${zoneMeta.tone}`}>
                          {content}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}

      <p
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {debouncedBoardStatus}
      </p>
    </section>
  );
}
