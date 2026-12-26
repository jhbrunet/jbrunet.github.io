'use client';

import {
  Fragment,
  memo,
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import dynamic from 'next/dynamic';
import type { Locale } from '@/data/runStore';
import type { CommunityStartListPayload } from '@/lib/startlist/types';
import { getSharedTimingWorker } from '@/lib/timing/runTimingWorker';
import {
  queryLiveBoard,
  WORKER_ROW_THRESHOLD,
  type BoardQueryInput,
  type BoardQueryOutput,
} from '@/lib/timing/timingEngine';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { scheduleIdle, yieldAfterPaint } from '@/lib/yieldToMain';
import { CacheStalenessBadge } from './CacheStalenessBadge';
import { getHubCopy, HUB_COPY } from './hubCopy';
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
import type {
  CommunityStartListSummary,
  InitialDailyBoardSnapshot,
  RaceFeedLinkSummary,
  RaceSelection,
  RacesListResponse,
  RaceSummary,
} from './types';

const StartListImporter = dynamic(
  () => import('./StartListImporter').then((m) => m.StartListImporter),
  { ssr: false }
);

const NA_COUNTRIES = new Set(['CAN', 'CANADA', 'USA', 'UNITED STATES']);

interface LiveBoardProps {
  locale: Locale;
  initialDailyBoard?: InitialDailyBoardSnapshot;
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
  const hasNaLink = Boolean(
    race.feed_links?.some(
      (l) => l.provider === 'alpinecanadalive' || l.provider === 'vola_ussa'
    )
  );
  return Boolean(
    race.lt_id !== null ||
      race.fis_race_id !== null ||
      race.fis_live_codex ||
      hasNaLink ||
      race.community_startlist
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

const SAMPLE_RACE_DATE = '2026-04-11';

const LIVE_BOARD_POLL_MS = 25_000;
const LIVE_BOARD_MIN_REFETCH_MS = 15_000;

let lastBoardWorkerDatasetRef: RaceSummary[] | null = null;

export const LiveBoard = memo(function LiveBoard({
  locale,
  initialDailyBoard,
  onSelectRace,
  onLoadDemoMsa,
  onOpenCalc,
}: LiveBoardProps) {
  const fullCopy = getHubCopy(locale);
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
  const loadedAt = useHubStore((s) => s.liveRacesLoadedAt);
  const setLiveRacesData = useHubStore((s) => s.setLiveRacesData);
  const recentRaces = useHubStore((s) => s.recentRaces);
  const refreshRecentRaces = useHubStore((s) => s.refreshRecentRaces);

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [jumpingLatest, setJumpingLatest] = useState<boolean>(false);
  const [jumpFellBack, setJumpFellBack] = useState<boolean>(false);
  const [filtersOpen, setFiltersOpen] = useState<boolean>(false);
  const [toolsRaceId, setToolsRaceId] = useState<string | null>(null);
  const [hasHydratedStore, setHasHydratedStore] = useState<boolean>(
    () => useHubStore.getState().liveRacesLoadedDate !== null
  );
  const [searchDraft, setSearchDraft] = useState<string>(search);
  useEffect(() => {
    setSearchDraft(search);
  }, [search]);
  const [liveSyncDates, setLiveSyncDates] = useState<Record<string, boolean>>({});
  const [linkingRaceId, setLinkingRaceId] = useState<string | null>(null);
  const [linkUrlDraft, setLinkUrlDraft] = useState<string>('');
  const [linkSaving, setLinkSaving] = useState<boolean>(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [locallyLinkedMap, setLocallyLinkedMap] = useState<
    Record<string, RaceFeedLinkSummary>
  >({});
  const [importerOpen, setImporterOpen] = useState<boolean>(false);
  const [importerRaceId, setImporterRaceId] = useState<string | null>(null);
  const [localStartListMap, setLocalStartListMap] = useState<
    Record<string, CommunityStartListSummary>
  >({});
  const [workerBoardOut, setWorkerBoardOut] = useState<{
    racesRef: RaceSummary[];
    output: BoardQueryOutput;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const filtersBtnRef = useRef<HTMLButtonElement | null>(null);
  const hasSeededInitialRef = useRef<boolean>(false);

  const runBoardTransition = useCallback((fn: () => void) => {
    void (async () => {
      await yieldAfterPaint();
      startTransition(() => {
        fn();
      });
    })();
  }, []);

  const todayIso = initialDailyBoard?.date ?? getTodayIso();
  const useSsrSnapshot =
    loadedDate === null &&
    data === null &&
    initialDailyBoard !== undefined &&
    date === initialDailyBoard.date;
  const activeDate =
    useSsrSnapshot && initialDailyBoard ? initialDailyBoard.date : date;
  const preCachedBoard = !liveSyncDates[activeDate]
    ? initialDailyBoard?.racesByDate[activeDate]
    : undefined;
  const activeData =
    useSsrSnapshot && initialDailyBoard
      ? initialDailyBoard.defaultBoard
      : loadedDate === activeDate && data !== null
      ? data
      : preCachedBoard ?? null;
  const isPreCachedBoardActive = Boolean(preCachedBoard) && !liveSyncDates[activeDate];

  const handleJumpToLatest = useCallback(async () => {
    setJumpingLatest(true);
    setJumpFellBack(false);
    try {
      const res = await fetch(
        `/api/hub/races/latest-date?before=${encodeURIComponent(activeDate)}`,
        { cache: 'no-store' }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { date?: string };
      const target =
        json.date && /^\d{4}-\d{2}-\d{2}$/.test(json.date)
          ? json.date
          : SAMPLE_RACE_DATE;
      if (target !== json.date) setJumpFellBack(true);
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
      setDate(SAMPLE_RACE_DATE);
      setJumpFellBack(true);
    } finally {
      setJumpingLatest(false);
    }
  }, [activeDate, setDate, setDiscFilter, setFilter, setGenderFilter, setSearch]);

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

  // Seed Zustand store from SSR pre-cached daily_races after hydration without triggering hydration re-renders
  useEffect(() => {
    if (hasSeededInitialRef.current) return;
    hasSeededInitialRef.current = true;
    let cancelled = false;

    const urlDate =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('date')?.trim()
        : null;

    const runSeed = () => {
      if (cancelled) return;
      startTransition(() => {
        const st = useHubStore.getState();

        if (
          initialDailyBoard &&
          st.liveRacesLoadedDate === null &&
          st.liveRacesData === null &&
          (!urlDate || urlDate === initialDailyBoard.date)
        ) {
          if (st.liveDate !== initialDailyBoard.date) {
            setDate(initialDailyBoard.date);
          }
          setLiveRacesData(initialDailyBoard.date, initialDailyBoard.defaultBoard);
        }
        setHasHydratedStore(true);
      });
    };

    if (Boolean(urlDate) || !initialDailyBoard) {
      runSeed();
      return () => {
        cancelled = true;
      };
    }

    const timer = window.setTimeout(runSeed, 1800);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [initialDailyBoard, setDate, setLiveRacesData]);

  const hasLiveOrStartListRaces = useMemo(
    () =>
      Boolean(
        activeData?.races.some((r) => {
          const z = (r.zone_status || '').trim().toUpperCase();
          return z === 'L' || z === 'C';
        })
      ),
    [activeData]
  );

  const hasBoardData = activeData !== null;
  const shouldAutoRefreshBoard =
    !isPreCachedBoardActive &&
    (isActiveBoardDate(activeDate, todayIso) || hasLiveOrStartListRaces);

  // Fetch when switching outside the pre-cached daily_races window or after manual SYNC LIVE
  useEffect(() => {
    if (!hasHydratedStore && (!initialDailyBoard || date === initialDailyBoard.date)) {
      return;
    }

    const cachedWindowBoard = !liveSyncDates[date]
      ? initialDailyBoard?.racesByDate[date]
      : undefined;
    if (cachedWindowBoard) {
      if (loadedDate !== date || data === null) {
        setLiveRacesData(date, cachedWindowBoard);
      }
      return;
    }

    if (loadedDate === date && data !== null) {
      if (shouldAutoRefreshBoard) {
        const loadedAt = useHubStore.getState().liveRacesLoadedAt;
        if (loadedAt === null || Date.now() - loadedAt >= LIVE_BOARD_MIN_REFETCH_MS) {
          void loadRaces(date, { silent: true });
        }
      }
      return;
    }
    void loadRaces(date);
  }, [
    hasHydratedStore,
    date,
    loadedDate,
    data,
    liveSyncDates,
    initialDailyBoard,
    shouldAutoRefreshBoard,
    setLiveRacesData,
    loadRaces,
  ]);

  // Background visibility-aware auto-refresh (disabled on pre-cached morning board or inactive tab)
  useEffect(() => {
    if (
      !hasHydratedStore ||
      isPreCachedBoardActive ||
      !shouldAutoRefreshBoard ||
      loadedDate !== date ||
      data === null
    ) {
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
        if (useHubStore.getState().mode !== 'LIVE') {
          scheduleNext();
          return;
        }
        await loadRaces(date, { silent: true });
        if (!cancelled) {
          scheduleNext();
        }
      }, LIVE_BOARD_POLL_MS);
    };

    const refreshOnResume = () => {
      if (cancelled) return;
      if (useHubStore.getState().mode !== 'LIVE') return;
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
  }, [
    hasHydratedStore,
    isPreCachedBoardActive,
    shouldAutoRefreshBoard,
    date,
    loadedDate,
    data,
    loadRaces,
  ]);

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
      if (useHubStore.getState().mode !== 'LIVE') return;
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

  const closeFilters = useCallback(() => {
    setFiltersOpen(false);
    filtersBtnRef.current?.focus();
  }, []);

  // Escape closes the phone filter panel and returns focus to its button.
  // A search field that still holds text, or the open importer, handles Escape first.
  useEffect(() => {
    if (!filtersOpen || importerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || useHubStore.getState().mode !== 'LIVE') return;
      if (document.activeElement === searchInputRef.current && search) return;
      closeFilters();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeFilters, filtersOpen, importerOpen, search]);

  // The "sample day" notice only makes sense while that day is on screen
  useEffect(() => {
    if (activeDate !== SAMPLE_RACE_DATE) setJumpFellBack(false);
  }, [activeDate]);

  const baseRaces = useMemo(() => {
    if (!activeData) return [];
    const merged = activeData.races.map((rawRace) => {
      const id = rawRace.daily_race_id;
      const localLink = id ? locallyLinkedMap[id] : undefined;
      if (localLink) {
        const mergedLinks = [
          localLink,
          ...(rawRace.feed_links ?? []).filter(
            (l) => l.provider !== localLink.provider
          ),
        ];
        return {
          ...rawRace,
          lt_id:
            rawRace.lt_id ??
            (localLink.provider === 'livetiming_com' &&
            /^\d{4,10}$/.test(localLink.external_race_id)
              ? Number.parseInt(localLink.external_race_id, 10)
              : null),
          fis_live_codex:
            rawRace.fis_live_codex ??
            (localLink.provider === 'fis_live'
              ? localLink.external_race_id
              : null),
          live_source:
            localLink.provider === 'livetiming_com'
              ? 'live-timing'
              : localLink.provider === 'fis_live'
              ? 'fis-live'
              : localLink.provider,
          source_type:
            localLink.provider === 'livetiming_com'
              ? 'U'
              : localLink.provider === 'fis_live'
              ? 'FIS_LIVE'
              : localLink.provider === 'alpinecanadalive'
              ? 'ACA_LIVE'
              : 'VOLA_USSA',
          feed_links: mergedLinks,
          awaiting_timing_link: false,
          community_startlist: undefined,
        };
      }

      const localSl = id ? localStartListMap[id] : undefined;
      const hasLiveTiming =
        (rawRace.feed_links && rawRace.feed_links.length > 0) ||
        rawRace.lt_id !== null ||
        Boolean(rawRace.fis_live_codex) ||
        (rawRace.freeze_state && rawRace.freeze_state !== 'scheduled');

      if (localSl && !hasLiveTiming && !isCancelledRace(rawRace)) {
        return {
          ...rawRace,
          zone_status: 'C',
          run_phase: 'START_LIST',
          community_startlist: localSl,
        };
      }
      return rawRace;
    });
    return fisOnly ? merged.filter(isFisPointsRace) : merged;
  }, [activeData, fisOnly, locallyLinkedMap, localStartListMap]);

  const { liveCount, resultsCount, cancelledCount } = useMemo(() => {
    let live = 0;
    let res = 0;
    let canc = 0;
    for (const r of baseRaces) {
      const grp = classifyUrgency(r, activeDate, todayIso);
      if (grp === 'LIVE') live += 1;
      else if (grp === 'RESULTS') res += 1;
      else if (grp === 'CANCELLED') canc += 1;
    }
    return { liveCount: live, resultsCount: res, cancelledCount: canc };
  }, [baseRaces, activeDate, todayIso]);

  const handleSubmitCoachLink = async (
    e: React.FormEvent,
    dailyRaceId: string
  ) => {
    e.preventDefault();
    const trimmedUrl = linkUrlDraft.trim();
    if (!trimmedUrl) {
      setLinkError(t.linkTimingError);
      return;
    }

    setLinkSaving(true);
    setLinkError(null);
    try {
      const res = await fetch('/api/internal/race-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ raceId: dailyRaceId, url: trimmedUrl }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        detail?: string;
        link?: RaceFeedLinkSummary;
      };
      if (!res.ok || !json.ok || !json.link) {
        setLinkError(json.detail || t.linkTimingError);
        return;
      }
      setLocallyLinkedMap((prev) => ({
        ...prev,
        [dailyRaceId]: json.link!,
      }));
      setLinkingRaceId(null);
      setLinkUrlDraft('');
      setLinkError(null);
    } catch {
      setLinkError(t.linkTimingError);
    } finally {
      setLinkSaving(false);
    }
  };

  const handleSharedStartList = useCallback(
    (raceId: string, payload: CommunityStartListPayload) => {
      setLocalStartListMap((prev) => ({
        ...prev,
        [raceId]: {
          starter_count: payload.starter_count,
          verified_fis_pct: payload.verified_fis_pct,
          source_kind: payload.source_kind,
          codex: payload.codex,
        },
      }));
    },
    []
  );

  const boardQuery: BoardQueryInput = useMemo(
    () => ({
      boardDate: activeDate,
      todayIso,
      fisOnly: false,
      filter,
      discFilter,
      genderFilter,
      search,
    }),
    [activeDate, todayIso, filter, discFilter, genderFilter, search]
  );

  useEffect(() => {
    if (baseRaces.length <= WORKER_ROW_THRESHOLD) {
      return;
    }
    let cancelled = false;
    const isDefaultBoardQuery =
      boardQuery.filter === 'ALL' &&
      boardQuery.discFilter === 'ALL' &&
      boardQuery.genderFilter === 'ALL' &&
      boardQuery.search.trim().length === 0;

    const runWorker = () => {
      if (cancelled) return;
      const client = getSharedTimingWorker();
      const datasetChanged = lastBoardWorkerDatasetRef !== baseRaces;
      lastBoardWorkerDatasetRef = baseRaces;

      const run = async () => {
        const res = datasetChanged
          ? await client.setBoardDataset(baseRaces, boardQuery)
          : await client.queryBoard(boardQuery);
        if (cancelled || !res) return;
        startTransition(() => {
          setWorkerBoardOut({ racesRef: baseRaces, output: res.result });
        });
      };
      void run();
    };

    if (!isDefaultBoardQuery) {
      const cancelIdle = scheduleIdle(runWorker, 150);
      return () => {
        cancelled = true;
        cancelIdle();
      };
    }

    const timer = window.setTimeout(runWorker, 2200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [baseRaces, boardQuery]);

  const activeWorkerBoardOut =
    baseRaces.length > WORKER_ROW_THRESHOLD &&
    workerBoardOut?.racesRef === baseRaces
      ? workerBoardOut.output
      : null;

  const {
    filteredCount,
    groupedRaces,
  } = useMemo(() => {
    const out = activeWorkerBoardOut ?? queryLiveBoard(baseRaces, boardQuery);
    return {
      filteredCount: out.filteredCount,
      groupedRaces: out.groups.map((g) => ({
        key: g.key,
        races: g.indices
          .map((idx) => baseRaces[idx])
          .filter((r): r is RaceSummary => Boolean(r)),
      })),
    };
  }, [activeWorkerBoardOut, baseRaces, boardQuery]);

  const handleOpenRace = (race: RaceSummary) => {
    const zone = (race.zone_status || '').trim().toUpperCase();
    const isActiveOrStartList = zone === 'L' || zone === 'C';
    const normalizedLabel = normalizeRaceText(race.name);

    const naFeedLink = race.feed_links?.find(
      (l) => l.provider === 'alpinecanadalive' || l.provider === 'vola_ussa'
    );

    if (isActiveOrStartList) {
      if (race.lt_id !== null) {
        onSelectRace({
          kind: 'live',
          ltId: race.lt_id,
          sourceType: race.source_type,
          fisRaceId: race.fis_race_id,
          fisLiveCodex: race.fis_live_codex ?? null,
          label: normalizedLabel,
        });
        return;
      }
      if (race.fis_live_codex) {
        onSelectRace({
          kind: 'fis-live',
          codex: race.fis_live_codex,
          fisRaceId: race.fis_race_id,
          date: race.race_date ?? activeDate,
          label: normalizedLabel,
        });
        return;
      }
      if (naFeedLink) {
        onSelectRace({
          kind: 'feed',
          provider: naFeedLink.provider,
          raceId: naFeedLink.external_race_id,
          fisRaceId: race.fis_race_id,
          date: race.race_date ?? activeDate,
          label: normalizedLabel,
        });
        return;
      }
      if (race.fis_race_id !== null) {
        onSelectRace({
          kind: 'fis',
          fisRaceId: race.fis_race_id,
          fisLiveCodex: race.fis_live_codex ?? null,
          date: race.race_date ?? activeDate,
          label: normalizedLabel,
        });
        return;
      }
      if (race.community_startlist && race.daily_race_id) {
        onSelectRace({
          kind: 'startlist',
          dailyRaceId: race.daily_race_id,
          codex: race.community_startlist.codex,
          discipline: normalizeRaceDisc(race),
          category: race.fis_category || 'FIS',
          gender: normalizeRaceGender(race) || 'M',
          resort: normalizeRaceText(race.resort || race.name),
          date: race.race_date ?? activeDate,
          fisResultsUrl: race.fis_results_url,
          label: normalizedLabel,
        });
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
        label: normalizedLabel,
      });
      return;
    }
    if (race.fis_race_id !== null) {
      onSelectRace({
        kind: 'fis',
        fisRaceId: race.fis_race_id,
        fisLiveCodex: race.fis_live_codex ?? null,
        date: race.race_date ?? activeDate,
        label: normalizedLabel,
      });
      return;
    }
    if (race.fis_live_codex) {
      onSelectRace({
        kind: 'fis-live',
        codex: race.fis_live_codex,
        fisRaceId: null,
        date: race.race_date ?? activeDate,
        label: normalizedLabel,
      });
      return;
    }
    if (naFeedLink) {
      onSelectRace({
        kind: 'feed',
        provider: naFeedLink.provider,
        raceId: naFeedLink.external_race_id,
        fisRaceId: null,
        date: race.race_date ?? activeDate,
        label: normalizedLabel,
      });
      return;
    }
    if (race.community_startlist && race.daily_race_id) {
      onSelectRace({
        kind: 'startlist',
        dailyRaceId: race.daily_race_id,
        codex: race.community_startlist.codex,
        discipline: normalizeRaceDisc(race),
        category: race.fis_category || 'FIS',
        gender: normalizeRaceGender(race) || 'M',
        resort: normalizeRaceText(race.resort || race.name),
        date: race.race_date ?? activeDate,
        fisResultsUrl: race.fis_results_url,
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
    if (src === 'alpinecanadalive') {
      return t.sourceLabels.alpineCanada;
    }
    if (src === 'vola_ussa') {
      return t.sourceLabels.volaUssa;
    }
    if (src === 'fis-calendar') {
      return t.sourceLabels.fisCalendar;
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

  const getFeedProviderLabel = (provider: RaceFeedLinkSummary['provider']): string => {
    if (provider === 'alpinecanadalive') return t.sourceLabels.alpineCanada;
    if (provider === 'livetiming_com') return t.sourceLabels.liveTiming;
    if (provider === 'fis_live') return t.sourceLabels.fisLive;
    return t.sourceLabels.volaUssa;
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

  const activeFilterCount =
    (fisOnly ? 1 : 0) +
    (filter !== 'ALL' ? 1 : 0) +
    (discFilter !== 'ALL' ? 1 : 0) +
    (genderFilter !== 'ALL' ? 1 : 0);
  // Everything that differs from the default board (search stays visible in its own field)
  const filterSummary = [
    filter !== 'ALL' ? t.filters[filter] : '',
    discFilter !== 'ALL' ? t.disciplineNames[discFilter] : '',
    genderFilter !== 'ALL' ? t.genders[genderFilter] : '',
    fisOnly ? '' : t.nonFisIncluded,
  ].filter(Boolean);

  const showDegradedStrip = Boolean(
    activeData &&
      (!activeData.sources.live_timing_ok ||
        !activeData.sources.fis_calendar_ok ||
        activeData.sources.fis_live_ok === false ||
        activeData.sources.aca_live_ok === false)
  );
  const hasHiddenNonFisRaces = Boolean(
    fisOnly &&
      activeData &&
      activeData.races.length > 0 &&
      baseRaces.length === 0
  );
  const boardTally =
    !loading && activeData
      ? `${
          filteredCount === baseRaces.length
            ? filteredCount
            : `${filteredCount} ${t.ofCount} ${baseRaces.length}`
        } ${baseRaces.length === 1 ? t.racesCountUnitOne : t.racesCountUnit}`
      : '';
  const rawBoardStatus = boardTally;
  const debouncedBoardStatus = useDebouncedValue(rawBoardStatus, 350);

  return (
    <section className="hub-panel hub-live-panel" aria-label={t.boardAria}>
      {/* Always visible: date stepper + today, then search + filters button (phones) */}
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
              onClick={() =>
                runBoardTransition(() => setDate(shiftIsoDate(activeDate, -1)))
              }
            >
              ←
            </button>
            <div className="hub-date-input-cell">
              <input
                id="hub-race-date"
                type="date"
                className="hub-input hub-date-input"
                aria-label={t.dateLabel}
                value={activeDate}
                onChange={(e) => {
                  if (e.target.value) {
                    const next = e.target.value;
                    runBoardTransition(() => setDate(next));
                  }
                }}
              />
              <span className="hub-date-iso-overlay tabular-nums" aria-hidden="true">
                {activeDate}
              </span>
            </div>
            <button
              type="button"
              className="hub-stepper-btn"
              aria-label={t.dateNextAria}
              onClick={() =>
                runBoardTransition(() => setDate(shiftIsoDate(activeDate, 1)))
              }
            >
              →
            </button>
          </div>
          <button
            type="button"
            className={`hub-btn hub-btn-sm ${
              activeDate === todayIso
                ? 'hub-btn-secondary is-current-day'
                : 'hub-btn-secondary'
            }`}
            onClick={() => runBoardTransition(() => setDate(todayIso))}
          >
            {t.todayBtn}
          </button>
        </div>

        <div className="hub-live-search-row">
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
              value={searchDraft}
              onChange={(e) => {
                const next = e.target.value;
                setSearchDraft(next);
                startTransition(() => setSearch(next));
              }}
            />
            {searchDraft && (
              <button
                type="button"
                className="hub-search-clear-btn"
                aria-label={t.clearSearchAria}
                onClick={() => {
                  setSearchDraft('');
                  startTransition(() => setSearch(''));
                }}
              >
                ×
              </button>
            )}
          </div>
          <button
            ref={filtersBtnRef}
            type="button"
            className={`hub-btn hub-btn-sm hub-btn-secondary hub-filter-open-btn ${
              filtersOpen ? 'is-open' : ''
            }`}
            aria-expanded={filtersOpen}
            aria-controls="hub-live-filter-panel"
            aria-label={`${t.filtersBtn} (${activeFilterCount}): ${t.filtersBtnScope}`}
            onClick={() => setFiltersOpen((open) => !open)}
          >
            {t.filtersBtn}
            {activeFilterCount > 0 && (
              <span className="hub-filter-open-count tabular-nums">{activeFilterCount}</span>
            )}
          </button>
        </div>

        {/* Collapsible on phones; hub.css keeps it open from 768px up */}
        <div
          id="hub-live-filter-panel"
          className={`hub-live-filter-panel ${filtersOpen ? 'is-open' : ''}`}
        >
          <div className="hub-live-tools">
            <button
              type="button"
              data-startlist-import-trigger="true"
              className="hub-btn hub-btn-sm hub-btn-secondary"
              onClick={() => {
                setImporterRaceId(null);
                setImporterOpen(true);
              }}
            >
              {t.importStartListBtn}
            </button>

            <button
              type="button"
              className="hub-btn hub-btn-sm hub-btn-secondary hub-demo-chip"
              aria-label={t.demoAria}
              onClick={() => {
                setDate(SAMPLE_RACE_DATE);
                onLoadDemoMsa();
              }}
            >
              {t.demoBtn}
            </button>
          </div>

          <div className="hub-live-filters">
            <div className="hub-filter-bar" role="group" aria-label={t.filtersAria}>
              <button
                type="button"
                data-fis-only-toggle="true"
                className={`hub-filter-btn hub-fis-toggle ${fisOnly ? 'is-active' : ''}`}
                onClick={() => runBoardTransition(toggleFisOnly)}
                aria-pressed={fisOnly}
                aria-label={t.fisOnlyAria}
                title={t.fisOnlyTitle}
              >
                <span className="hub-fis-toggle-sq" aria-hidden="true" />
                <span>{t.fisOnlyToggle}</span>
              </button>
              <span className="hub-filter-label" aria-hidden="true">
                {t.statusGroupLabel}
              </span>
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
                    onClick={() => runBoardTransition(() => setFilter(key))}
                    aria-pressed={filter === key}
                  >
                    {label}
                  </button>{' '}
                </Fragment>
              ))}
            </div>

            <div className="hub-subfilter-row">
              <span className="hub-filter-label" aria-hidden="true">
                {t.discGroupLabel}
              </span>
              <div className="hub-chip-group" role="group" aria-label={t.discFiltersAria}>
                {(['ALL', 'SL', 'GS', 'SG', 'DH'] as LiveDisciplineFilter[]).map((d) => (
                  <Fragment key={d}>
                    <button
                      type="button"
                      className={`hub-micro-chip ${discFilter === d ? 'is-active' : ''}`}
                      aria-pressed={discFilter === d}
                      title={t.disciplineNames[d]}
                      onClick={() => runBoardTransition(() => setDiscFilter(d))}
                    >
                      {t.disciplines[d]}
                    </button>{' '}
                  </Fragment>
                ))}
              </div>{' '}
              <span className="hub-filter-label" aria-hidden="true">
                {t.genderGroupLabel}
              </span>
              <div className="hub-chip-group" role="group" aria-label={t.genderFiltersAria}>
                {(['ALL', 'M', 'W'] as LiveGenderFilter[]).map((g) => (
                  <Fragment key={g}>
                    <button
                      type="button"
                      className={`hub-micro-chip ${genderFilter === g ? 'is-active' : ''}`}
                      aria-pressed={genderFilter === g}
                      onClick={() => runBoardTransition(() => setGenderFilter(g))}
                    >
                      {t.genders[g]}
                    </button>{' '}
                  </Fragment>
                ))}
              </div>
            </div>

            <button
              type="button"
              className="hub-btn hub-btn-sm hub-btn-secondary hub-filter-done-btn"
              onClick={closeFilters}
            >
              {t.filtersShowPrefix} {boardTally || t.racesCountUnit}
            </button>
          </div>
        </div>
      </div>

      <div className="hub-board-meta-strip">
        <span className="hub-board-tally tabular-nums">
          {boardTally || `— ${t.racesCountUnit}`}
          {fisOnly && <span className="hub-board-tally-fis"> · {t.fisOnlyToggle}</span>}
        </span>
        <CacheStalenessBadge
          origin={isPreCachedBoardActive ? 'indexeddb' : 'network'}
          cachedAt={loadedAt}
          locale={locale}
        />
        {isPreCachedBoardActive && (
          <button
            type="button"
            className="hub-btn hub-btn-sm hub-live-refresh-btn"
            onClick={() => {
              setLiveSyncDates((prev) => ({ ...prev, [activeDate]: true }));
              void loadRaces(activeDate);
            }}
          >
            {t.syncLiveFeedsBtn}
          </button>
        )}
        {filterSummary.length > 0 && (
          <div className="hub-filter-summary">
            <span>{filterSummary.join(' · ')}</span>
            <button
              type="button"
              className="hub-filter-reset-btn"
              aria-label={t.resetFiltersBtn}
              onClick={() =>
                runBoardTransition(() => {
                  resetAllFilters();
                  setFisOnly(true);
                })
              }
            >
              {t.resetFiltersShort}
            </button>
          </div>
        )}
      </div>

      {jumpFellBack && activeDate === SAMPLE_RACE_DATE && (
        <p className="hub-live-notice" role="alert">
          {t.jumpLatestFallback}
        </p>
      )}

      {showDegradedStrip && activeData && (
        <div className="hub-sources-banner" role="status">
          <div className="hub-sources-badges">
            {!activeData.sources.live_timing_ok && (
              <span className="hub-badge hub-badge-warning">{t.sourceLtDown}</span>
            )}
            {!activeData.sources.fis_calendar_ok && (
              <span className="hub-badge hub-badge-warning">{t.sourceFisDown}</span>
            )}
            {activeData.sources.fis_live_ok === false && (
              <span className="hub-badge hub-badge-warning">{t.sourceFisLiveDown}</span>
            )}
            {activeData.sources.aca_live_ok === false && (
              <span className="hub-badge hub-badge-warning">{t.sourceAcaLiveDown}</span>
            )}
          </div>
          <p className="hub-sources-hint">{t.degradedRecoveryHint}</p>
        </div>
      )}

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
              onClick={() => void loadRaces(activeDate)}
            >
              {t.retryBtn}
            </button>
            <button
              type="button"
              className="hub-btn hub-btn-accent"
              aria-label={t.demoAria}
              onClick={() => {
                setDate(SAMPLE_RACE_DATE);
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

      {!loading && !error && filteredCount === 0 && (
        <div className="hub-state-box">
          <div>
            {hasActiveSubFilters
              ? t.empty
              : hasHiddenNonFisRaces
              ? t.emptyFisOnly
              : t.emptyDay}
          </div>
          <div className="hub-empty-actions">
            {hasActiveSubFilters && (
              <button
                type="button"
                className="hub-btn hub-btn-secondary"
                onClick={() => runBoardTransition(resetAllFilters)}
              >
                {t.resetFiltersBtn}
              </button>
            )}
            {hasHiddenNonFisRaces && (
              <button
                type="button"
                className="hub-btn hub-btn-secondary"
                onClick={() => runBoardTransition(() => setFisOnly(false))}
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
              aria-label={t.demoAria}
              onClick={() => {
                setDate(SAMPLE_RACE_DATE);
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
                  const mergedLinks = race.feed_links ?? [];
                  const key = `${race.daily_race_id ?? 'x'}-${race.lt_id ?? 'x'}-${
                    race.fis_race_id ?? 'x'
                  }-${race.fis_live_codex ?? 'x'}-${idx}`;
                  const openable = isRaceOpenable(race);
                  const zoneMeta = getZoneMeta(race);
                  const phaseBadge =
                    group.key === 'LIVE'
                      ? formatRunPhase(race.run_phase, racePhasesCopy)
                      : null;
                  const sourceLabel = getSourceLabel(race);
                  const discCode = normalizeRaceDisc(race);
                  const raceGender = normalizeRaceGender(race);
                  const metaTags = [
                    discCode,
                    raceGender ? t.genders[raceGender] : race.gender,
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
                    race.fis_codex ? `Codex ${race.fis_codex}` : '',
                    // The footer already links the source when a feed is attached
                    mergedLinks.length > 0 ? '' : sourceLabel,
                  ]
                    .map((part) => (part || '').trim())
                    .filter(Boolean)
                    .join(' · ');

                  const dateTimeDisplay =
                    formatDateTimeIso(race.race_date ?? activeDate, race.start_time) ||
                    activeDate;
                  // The board already shows its date: keep only the start time on the card
                  const cardTime = dateTimeDisplay.startsWith(activeDate)
                    ? dateTimeDisplay.slice(activeDate.length).trim()
                    : dateTimeDisplay;

                  const pdfCount = race.pdf_reports?.length ?? 0;
                  const hasLiveLink =
                    mergedLinks.length > 0 ||
                    race.lt_id !== null ||
                    Boolean(race.fis_live_codex) ||
                    (Boolean(race.freeze_state) && race.freeze_state !== 'scheduled');
                  const showCommunityStartList = Boolean(
                    race.community_startlist && !hasLiveLink && !isCancelledRace(race)
                  );
                  const showAwaitingBadge = Boolean(
                    race.awaiting_timing_link &&
                      !isCancelledRace(race) &&
                      !showCommunityStartList &&
                      mergedLinks.length === 0
                  );
                  const canShowLinkControl = Boolean(
                    race.daily_race_id && !isCancelledRace(race)
                  );
                  const canImportStartList = Boolean(
                    race.daily_race_id && !isCancelledRace(race) && !hasLiveLink
                  );
                  const showActionsStrip = Boolean(
                    race.fis_results_url ||
                      mergedLinks.length > 0 ||
                      canShowLinkControl
                  );
                  const isToolsOpen =
                    Boolean(race.daily_race_id) && toolsRaceId === race.daily_race_id;
                  const isLinkingThisRace =
                    Boolean(race.daily_race_id) &&
                    linkingRaceId === race.daily_race_id;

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
                          {race.freeze_state === 'official_frozen' && (
                            <span
                              className="hub-badge hub-badge-frozen"
                              data-freeze-state="official_frozen"
                            >
                              {t.freezeOfficial}
                            </span>
                          )}
                          {race.freeze_state === 'provisional_complete' && (
                            <span
                              className="hub-badge hub-badge-provisional"
                              data-freeze-state="provisional_complete"
                            >
                              {t.freezeProvisional}
                            </span>
                          )}
                          {showCommunityStartList && (
                            <span
                              className="hub-badge hub-badge-community"
                              data-community-startlist="true"
                            >
                              {t.communityStartListBadge}
                            </span>
                          )}
                          {showAwaitingBadge && (
                            <span
                              className="hub-badge hub-badge-awaiting"
                              data-awaiting-timing-link="true"
                            >
                              {t.awaitingTimingLink}
                            </span>
                          )}
                        </div>
                        <span className="hub-race-time tabular-nums">
                          {cardTime}
                        </span>
                      </div>

                      <div className="hub-race-name">{cleanName}</div>

                      <div className="hub-race-bottom">
                        <div className="hub-race-meta">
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
                          {resortLine && (
                            <span className="hub-race-resort">{resortLine}</span>
                          )}
                        </div>
                        <span className="hub-race-bottom-right">
                          {showCommunityStartList && race.community_startlist && (
                            <span className="hub-race-pdf-tag tabular-nums">
                              {race.community_startlist.starter_count}{' '}
                              {t.startListStartersUnit}
                            </span>
                          )}
                          {pdfCount > 0 && (
                            <span className="hub-race-pdf-tag">
                              {pdfCount} {t.pdfCountLabel}
                            </span>
                          )}
                          {openable && (
                            <span className="hub-race-cta" aria-hidden="true">
                              {showCommunityStartList
                                ? t.startListOpenBtn
                                : t.openRaceCta}{' '}
                              →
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

                      {showActionsStrip && (
                        <div className="hub-race-actions-strip">
                          <div className="hub-race-ext-links">
                            {race.fis_results_url && (
                              <a
                                href={race.fis_results_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hub-fis-ext-link"
                              >
                                {t.fisAttributionLink} ↗
                              </a>
                            )}
                            {mergedLinks.map((lnk) => (
                              <a
                                key={`${lnk.provider}-${lnk.external_race_id}`}
                                href={lnk.external_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hub-fis-ext-link"
                              >
                                {getFeedProviderLabel(lnk.provider)} ↗
                              </a>
                            ))}
                          </div>

                          {canShowLinkControl && race.daily_race_id && (
                            <button
                              type="button"
                              className="hub-race-more-btn"
                              aria-expanded={isToolsOpen}
                              aria-controls={
                                isToolsOpen
                                  ? `hub-race-tools-${race.daily_race_id}`
                                  : undefined
                              }
                              onClick={() =>
                                setToolsRaceId(isToolsOpen ? null : race.daily_race_id!)
                              }
                            >
                              {t.coachToolsBtn}
                              <span aria-hidden="true">{isToolsOpen ? '−' : '+'}</span>
                            </button>
                          )}
                        </div>
                      )}

                      {isToolsOpen && (
                        <div
                          id={`hub-race-tools-${race.daily_race_id}`}
                          className="hub-race-card-btns"
                        >
                          {canImportStartList && race.daily_race_id && (
                            <button
                              type="button"
                              className="hub-link-timing-btn"
                              onClick={() => {
                                setImporterRaceId(race.daily_race_id!);
                                setImporterOpen(true);
                              }}
                            >
                              {t.importStartListBtn}
                            </button>
                          )}
                          {canShowLinkControl && race.daily_race_id && (
                            <button
                              type="button"
                              className="hub-link-timing-btn"
                              aria-expanded={isLinkingThisRace}
                              onClick={() => {
                                if (isLinkingThisRace) {
                                  setLinkingRaceId(null);
                                  setLinkUrlDraft('');
                                  setLinkError(null);
                                } else {
                                  setLinkingRaceId(race.daily_race_id!);
                                  setLinkUrlDraft('');
                                  setLinkError(null);
                                }
                              }}
                            >
                              {isLinkingThisRace
                                ? t.linkTimingCancel
                                : t.linkTimingBtn}
                            </button>
                          )}
                        </div>
                      )}

                      {isToolsOpen && isLinkingThisRace && race.daily_race_id && (
                        <form
                          className="hub-link-form"
                          onSubmit={(e) =>
                            void handleSubmitCoachLink(e, race.daily_race_id!)
                          }
                        >
                          <label
                            htmlFor={`hub-link-input-${race.daily_race_id}`}
                            className="sr-only"
                          >
                            {t.linkTimingBtn}
                          </label>
                          <input
                            id={`hub-link-input-${race.daily_race_id}`}
                            type="url"
                            className="hub-input hub-link-input"
                            placeholder={t.linkTimingPlaceholder}
                            value={linkUrlDraft}
                            onChange={(e) => setLinkUrlDraft(e.target.value)}
                            disabled={linkSaving}
                          />
                          <button
                            type="submit"
                            className="hub-btn hub-btn-accent hub-btn-sm"
                            disabled={linkSaving}
                          >
                            {linkSaving ? t.linkTimingSaving : t.linkTimingSubmit}
                          </button>
                          {linkError && (
                            <p className="hub-link-error" role="alert">
                              {linkError}
                            </p>
                          )}
                        </form>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}

      {/* Recently Viewed Races Strip (Hybrid IndexedDB) */}
      {recentRaces.length > 0 && (
        <section
          className="hub-recent-races-strip"
          aria-label={fullCopy.recentRaces.title}
        >
          <div className="hub-recent-races-head">
            <span className="hub-field-label">
              {fullCopy.recentRaces.title}
            </span>
          </div>
          <div className="hub-recent-races-list">
            {recentRaces.map((rec) => (
              <div key={rec.cacheKey} className="hub-roster-chip-wrap">
                <button
                  type="button"
                  className="hub-recent-race-card"
                  aria-label={`${fullCopy.recentRaces.openAriaPrefix}: ${rec.title}`}
                  onClick={() => onSelectRace(rec.selection)}
                >
                  <div className="hub-recent-race-top">
                    <span className="hub-badge">{rec.discipline}</span>
                    <CacheStalenessBadge
                      origin="indexeddb"
                      cachedAt={rec.savedAt}
                      isFinalized={rec.isFinalized}
                      locale={locale}
                    />
                  </div>
                  <span className="hub-recent-race-title">{rec.title}</span>
                  <span className="hub-recent-race-meta">{rec.metaLine}</span>
                </button>
                <button
                  type="button"
                  className="hub-roster-remove-btn"
                  aria-label={`${fullCopy.recentRaces.removeAriaPrefix}: ${rec.title}`}
                  onClick={() => {
                    void import('@/lib/raceClientDb')
                      .then((db) => db.removeRecentRace(rec.cacheKey))
                      .then(() => refreshRecentRaces());
                  }}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {importerOpen && (
        <StartListImporter
          locale={locale}
          races={baseRaces}
          initialRaceId={importerRaceId}
          onClose={() => setImporterOpen(false)}
          onSharedStartList={handleSharedStartList}
          onSelectRace={onSelectRace}
        />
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
});
