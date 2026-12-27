'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BrandLogoMark } from '@/components/BrandLogoMark';
import type { Locale } from '@/data/runStore';
import { HUB_COPY } from './hubCopy';
import { useHubStore, type RaceSubTab } from './hubStore';
import { PenaltyBreakdown } from './PenaltyBreakdown';
import {
  RaceHeaderBar,
  RaceLiveStrips,
  RaceSubTabs,
  RaceTelemetryRibbon,
} from './RaceHeaderStrips';
import {
  readCachedFisRace,
  readCachedLiveRace,
  writeCachedFisRace,
  writeCachedLiveRace,
} from '@/lib/raceClientDb';
import {
  buildSandboxRows,
  formatAdaptivePollLabel,
  formatDateIso,
  formatDateTimeIso,
  formatRunPhase,
  formatSyncAge,
  formatSyncStatusPill,
  getActiveOnCourseRacers,
  mergeLiveRaceResponse,
  normalizeRacers,
  normalizeRaceText,
  resolveEffectiveRunPhase,
  sanitizePdfReports,
  sortNormalizedRacers,
} from './raceTelemetryUtils';
import { RaceTimingSheet } from './RaceTimingSheet';
import type {
  FisRaceResponse,
  LiveRaceResponse,
  LiveRacerRow,
  PenaltyBreakdownData,
  RaceSelection,
} from './types';

interface RaceTelemetryProps {
  locale: Locale;
  selection: RaceSelection | null;
  seasonOverride: number | null;
  onSeasonChange: (season: number | null) => void;
  categoryOverride: string | null;
  onCategoryChange: (cat: string | null) => void;
  subTab: RaceSubTab;
  onSubTabChange: (tab: RaceSubTab) => void;
  liveData: LiveRaceResponse | null;
  fisData: FisRaceResponse | null;
  loadedRaceKey: string | null;
  onRaceDataLoaded: (
    key: string,
    live: LiveRaceResponse | null,
    fis: FisRaceResponse | null
  ) => void;
  onSelectRace: (selection: RaceSelection) => void;
  onBackToLive: () => void;
  onLoadDemoMsa: () => void;
  onOpenTargetCalc: (params: {
    discipline: string;
    leaderDisplay: string;
    penalty: number;
    run1Display?: string;
    targetPts?: number;
  }) => void;
  onLookupAthlete: (fisCode: string) => void;
  onOpenCalc?: () => void;
}

const SEASONS = [2027, 2026];
const CATEGORIES = [
  'WC',
  'OWG',
  'WSC',
  'WJC',
  'NAC',
  'EC',
  'EQUA',
  'SAC',
  'ANC',
  'FEC',
  'NC',
  'FIS',
  'NJR',
  'NJC',
  'JUN',
  'UNI',
  'CHL',
  'CIT',
  'ENL',
];

/** Error code of the API for a race that is neither a FIS race nor a CJP. */
const NOT_COVERED = 'race_not_covered';

async function readRaceError(res: Response): Promise<Error> {
  const body = (await res.json().catch(() => ({}))) as {
    error?: string;
    detail?: string;
  };
  return new Error(
    body.error === NOT_COVERED ? NOT_COVERED : body.detail || `HTTP ${res.status}`
  );
}

export function RaceTelemetry({
  locale,
  selection,
  seasonOverride,
  onSeasonChange,
  categoryOverride,
  onCategoryChange,
  subTab,
  onSubTabChange,
  liveData,
  fisData,
  loadedRaceKey,
  onRaceDataLoaded,
  onSelectRace,
  onBackToLive,
  onLoadDemoMsa,
  onOpenTargetCalc,
  onLookupAthlete,
  onOpenCalc,
}: RaceTelemetryProps) {
  const t = HUB_COPY[locale].race;

  const polling = useHubStore((s) => s.pollingEnabled);
  const setPolling = useHubStore((s) => s.setPollingEnabled);
  const lastSyncAt = useHubStore((s) => s.lastSyncAt);
  const search = useHubStore((s) => s.raceSearch);
  const setSearch = useHubStore((s) => s.setRaceSearch);
  const statusFilter = useHubStore((s) => s.raceStatusFilter);
  const setStatusFilter = useHubStore((s) => s.setRaceStatusFilter);
  const sortKey = useHubStore((s) => s.raceSortKey);
  const sortDir = useHubStore((s) => s.raceSortDir);
  const toggleRaceSort = useHubStore((s) => s.toggleRaceSort);
  const timeMode = useHubStore((s) => s.raceTimeMode);
  const setTimeMode = useHubStore((s) => s.setRaceTimeMode);
  const selectedRacerKey = useHubStore((s) => s.selectedRacerKey);
  const setSelectedRacerKey = useHubStore((s) => s.setSelectedRacerKey);
  const pinnedTokens = useHubStore((s) => s.pinnedTokens);
  const togglePinnedToken = useHubStore((s) => s.togglePinnedToken);
  const clearPinnedTokens = useHubStore((s) => s.clearPinnedTokens);
  const myFisCode = useHubStore((s) => s.myFisCode);
  const sendFieldToPenaltySandbox = useHubStore(
    (s) => s.sendFieldToPenaltySandbox
  );

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [pollError, setPollError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [reportsOpen, setReportsOpen] = useState<boolean>(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState<boolean>(false);
  const [mobileRulesOpen, setMobileRulesOpen] = useState<boolean>(false);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [flashedKeys, setFlashedKeys] = useState<Record<string, boolean>>({});
  const [isDesktopSplit, setIsDesktopSplit] = useState<boolean>(false);
  const [showDesktopPin, setShowDesktopPin] = useState<boolean>(false);

  const stampRef = useRef<number>(liveData?.server_stamp ?? 0);
  const pollCountRef = useRef<number>(0);
  const liveSnapshotRef = useRef<{ key: string; data: LiveRaceResponse } | null>(
    liveData && loadedRaceKey ? { key: loadedRaceKey, data: liveData } : null
  );
  const abortRef = useRef<AbortController | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const consecutiveErrorsRef = useRef<number>(0);
  const prevSigsRef = useRef<Map<string, string>>(new Map());
  const flashTimerRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const currentRaceKey = selection
    ? selection.kind === 'live'
      ? `live-${selection.ltId}-${seasonOverride ?? 'auto'}-${categoryOverride ?? 'auto'}`
      : selection.kind === 'fis-live'
      ? `fislive-${selection.codex}-${seasonOverride ?? 'auto'}-${categoryOverride ?? 'auto'}`
      : selection.kind === 'ficr'
      ? `ficr-${selection.ficrId}-${seasonOverride ?? 'auto'}-${categoryOverride ?? 'auto'}`
      : `fis-${selection.fisRaceId}`
    : null;

  // Keep liveSnapshotRef aligned whenever liveData updates externally (e.g. tab switch)
  useEffect(() => {
    if (liveData && loadedRaceKey) {
      liveSnapshotRef.current = { key: loadedRaceKey, data: liveData };
      stampRef.current = liveData.server_stamp;
    }
  }, [liveData, loadedRaceKey]);

  // Track responsive breakpoints cleanly (avoids duplicate drawer/inspector DOM)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const splitMq = window.matchMedia('(min-width: 1200px)');
    const pinMq = window.matchMedia('(min-width: 480px)');
    const update = () => {
      setIsDesktopSplit(splitMq.matches);
      setShowDesktopPin(pinMq.matches);
    };
    update();
    splitMq.addEventListener('change', update);
    pinMq.addEventListener('change', update);
    return () => {
      splitMq.removeEventListener('change', update);
      pinMq.removeEventListener('change', update);
    };
  }, []);

  // Lightweight 5s ticker for Sync Age badge and stale on-course expiration
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);

  // Unconditional unmount abort — guarantees zero in-flight fetches or timers survive mode switches
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (pollTimerRef.current) window.clearTimeout(pollTimerRef.current);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    };
  }, []);

  // Stable fetchRace with compact incremental DB patch merging & automatic self-healing / source fallback
  const fetchRace = useCallback(
    async (
      sel: RaceSelection,
      reqKey: string,
      mode: 'initial' | 'delta' | 'full_resync'
    ): Promise<LiveRaceResponse | null> => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      if (mode === 'initial') {
        setLoading(true);
        setError(null);
      }

      try {
        if (sel.kind === 'live') {
          const prevSnap =
            liveSnapshotRef.current?.key === reqKey
              ? liveSnapshotRef.current.data
              : null;
          const canSendCompact =
            mode !== 'full_resync' &&
            Boolean(prevSnap?.sync?.db_epoch) &&
            Number(prevSnap?.sync?.revision ?? 0) > 0;

          const m =
            mode === 'full_resync'
              ? 0
              : canSendCompact
              ? prevSnap?.server_stamp ?? stampRef.current
              : mode === 'delta'
              ? stampRef.current
              : 0;

          const qs = new URLSearchParams({ m: String(m) });
          if (seasonOverride !== null) {
            qs.set('season', String(seasonOverride));
          }
          if (categoryOverride !== null) {
            qs.set('category', categoryOverride);
          }
          if (sel.sourceType) {
            qs.set('source_type', sel.sourceType);
          }
          if (canSendCompact && prevSnap?.sync) {
            qs.set('compact', '1');
            qs.set('known_rev', String(prevSnap.sync.revision));
            qs.set('known_epoch', prevSnap.sync.db_epoch);
            if (prevSnap.sync.rules_sig) {
              qs.set('known_rules', prevSnap.sync.rules_sig);
            }
          }

          const res = await fetch(
            `/api/hub/races/${sel.ltId}/live?${qs.toString()}`,
            { cache: 'no-store', signal: controller.signal }
          );
          if (!res.ok) {
            throw await readRaceError(res);
          }
          const json = (await res.json()) as LiveRaceResponse;
          if (controller.signal.aborted) return null;

          const { merged, needsFullResync } = mergeLiveRaceResponse(
            prevSnap,
            json
          );
          if (needsFullResync && mode !== 'full_resync') {
            return await fetchRace(sel, reqKey, 'full_resync');
          }

          consecutiveErrorsRef.current = 0;
          stampRef.current = merged.server_stamp;
          liveSnapshotRef.current = { key: reqKey, data: merged };
          setError(null);
          setPollError(null);
          onRaceDataLoaded(reqKey, merged, null);
          void writeCachedLiveRace(reqKey, merged);
          return merged;
        }

        if (sel.kind === 'fis-live') {
          const qs = new URLSearchParams();
          if (seasonOverride !== null) qs.set('season', String(seasonOverride));
          if (categoryOverride !== null) qs.set('category', categoryOverride);
          if (sel.date) qs.set('date', sel.date);
          const querySuffix = qs.toString() ? `?${qs.toString()}` : '';
          const res = await fetch(
            `/api/hub/fis-live/${encodeURIComponent(sel.codex)}${querySuffix}`,
            { cache: 'no-store', signal: controller.signal }
          );
          if (!res.ok) {
            throw await readRaceError(res);
          }
          const rawJson = (await res.json()) as LiveRaceResponse;
          if (controller.signal.aborted) return null;
          const json: LiveRaceResponse = {
            ...rawJson,
            run_phase: resolveEffectiveRunPhase(rawJson),
          };
          consecutiveErrorsRef.current = 0;
          stampRef.current = json.server_stamp;
          liveSnapshotRef.current = { key: reqKey, data: json };
          setError(null);
          setPollError(null);
          onRaceDataLoaded(reqKey, json, null);
          void writeCachedLiveRace(reqKey, json);
          return json;
        }

        if (sel.kind === 'ficr') {
          const parts = sel.ficrId.split('/');
          if (parts.length !== 4) {
            throw new Error(`Invalid FICr identifier: ${sel.ficrId}`);
          }
          const [yr, eq, gara, cat] = parts;
          const qs = new URLSearchParams();
          if (seasonOverride !== null) qs.set('season', String(seasonOverride));
          if (categoryOverride !== null) {
            qs.set('fis_category', categoryOverride);
          }
          const querySuffix = qs.toString() ? `?${qs.toString()}` : '';
          const res = await fetch(
            `/api/hub/ficr/${encodeURIComponent(yr)}/${encodeURIComponent(
              eq
            )}/${encodeURIComponent(gara)}/${encodeURIComponent(cat)}${querySuffix}`,
            { cache: 'no-store', signal: controller.signal }
          );
          if (!res.ok) {
            throw await readRaceError(res);
          }
          const rawJson = (await res.json()) as LiveRaceResponse;
          if (controller.signal.aborted) return null;
          const json: LiveRaceResponse = {
            ...rawJson,
            run_phase: resolveEffectiveRunPhase(rawJson),
          };
          consecutiveErrorsRef.current = 0;
          stampRef.current = json.server_stamp;
          liveSnapshotRef.current = { key: reqKey, data: json };
          setError(null);
          setPollError(null);
          onRaceDataLoaded(reqKey, json, null);
          void writeCachedLiveRace(reqKey, json);
          return json;
        }

        const res = await fetch(`/api/hub/fis/race/${sel.fisRaceId}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res.ok) {
          throw await readRaceError(res);
        }
        const json = (await res.json()) as FisRaceResponse;
        if (controller.signal.aborted) return null;
        consecutiveErrorsRef.current = 0;
        setError(null);
        setPollError(null);
        onRaceDataLoaded(reqKey, null, json);
        void writeCachedFisRace(sel.fisRaceId, json);
        return null;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return null;
        if (controller.signal.aborted) return null;

        const msg = err instanceof Error ? err.message : t.loadError;
        if (msg === NOT_COVERED) {
          setError(NOT_COVERED);
          return null;
        }

        // Automatic fallback to Official FIS or FIS Live on initial load failure so results are never unviewable
        if (mode === 'initial') {
          if (
            (sel.kind === 'live' ||
              sel.kind === 'fis-live' ||
              sel.kind === 'ficr') &&
            sel.fisRaceId
          ) {
            onSelectRace({
              kind: 'fis',
              fisRaceId: sel.fisRaceId,
              label: sel.label,
            });
            return null;
          }
          if (sel.kind === 'fis' && sel.fisLiveCodex) {
            onSelectRace({
              kind: 'fis-live',
              codex: sel.fisLiveCodex,
              fisRaceId: null,
              date: sel.date ?? null,
              label: sel.label,
            });
            return null;
          }
        }

        consecutiveErrorsRef.current = Math.min(
          6,
          consecutiveErrorsRef.current + 1
        );
        const { cachedLiveData, cachedFisData } = useHubStore.getState();
        if (cachedLiveData || cachedFisData) {
          setPollError(msg);
        } else {
          setError(msg);
        }
        return null;
      } finally {
        if (abortRef.current === controller) {
          setLoading(false);
        }
      }
    },
    [seasonOverride, categoryOverride, onRaceDataLoaded, onSelectRace, t.loadError]
  );

  // Initial load on race/override change: instant IndexedDB paint + lightweight DB conditional sync
  useEffect(() => {
    if (!selection || !currentRaceKey) return;
    const { cachedLiveData, cachedFisData } = useHubStore.getState();
    if (loadedRaceKey === currentRaceKey && (cachedLiveData || cachedFisData)) {
      stampRef.current = cachedLiveData?.server_stamp ?? 0;
      if (cachedLiveData) {
        liveSnapshotRef.current = { key: currentRaceKey, data: cachedLiveData };
      }
      return;
    }
    let cancelled = false;
    setError(null);
    stampRef.current = 0;
    pollCountRef.current = 0;
    liveSnapshotRef.current = null;
    consecutiveErrorsRef.current = 0;
    prevSigsRef.current.clear();

    const hydrateAndSync = async () => {
      if (
        selection.kind === 'live' ||
        selection.kind === 'fis-live' ||
        selection.kind === 'ficr'
      ) {
        const cached = await readCachedLiveRace(currentRaceKey);
        if (cancelled) return;
        if (cached?.payload) {
          stampRef.current = cached.payload.server_stamp;
          liveSnapshotRef.current = {
            key: currentRaceKey,
            data: cached.payload,
          };
          onRaceDataLoaded(currentRaceKey, cached.payload, null);
          await fetchRace(selection, currentRaceKey, 'delta');
          return;
        }
        await fetchRace(selection, currentRaceKey, 'initial');
      } else {
        const cachedFis = await readCachedFisRace(selection.fisRaceId);
        if (cancelled) return;
        if (cachedFis) {
          onRaceDataLoaded(currentRaceKey, null, cachedFis);
          await fetchRace(selection, currentRaceKey, 'delta');
          return;
        }
        await fetchRace(selection, currentRaceKey, 'initial');
      }
    };

    void hydrateAndSync();
    return () => {
      cancelled = true;
    };
  }, [selection, currentRaceKey, loadedRaceKey, fetchRace, onRaceDataLoaded]);

  // Smart Adaptive Visibility-Aware Polling (keeps unfinished Run 2 active, stops completely when FINALIZED!)
  const hasLiveData = Boolean(liveData);
  const resolvedLivePhase = resolveEffectiveRunPhase(liveData);
  const hasActivePhase = Boolean(
    resolvedLivePhase &&
      resolvedLivePhase !== 'OFFICIAL' &&
      resolvedLivePhase !== 'CANCELLED'
  );
  const hasPendingRunRacers = Boolean(
    liveData &&
      liveData.racers.some(
        (r) =>
          r.is_on_course ||
          r.status === 'ON_COURSE' ||
          r.status === 'RUN1_FINISHED' ||
          r.status === 'PENDING_R2' ||
          r.status === 'PENDING_R3'
      )
  );
  const isLiveOnline = Boolean(
    liveData && (liveData.online || hasPendingRunRacers || hasActivePhase)
  );
  const isFinalizedDb = Boolean(
    liveData &&
      !liveData.online &&
      !hasPendingRunRacers &&
      !hasActivePhase &&
      (liveData.sync?.is_finalized ||
        resolvedLivePhase === 'OFFICIAL' ||
        resolvedLivePhase === 'CANCELLED')
  );
  const syncRecommendedPollMs = liveData?.sync?.recommended_poll_ms ?? null;
  const syncRateGuarded = Boolean(liveData?.sync?.rate_guarded);
  const syncRetryAfterSec = liveData?.sync?.retry_after_seconds ?? null;
  const fallbackRefreshMs =
    Math.min(15, Math.max(5, liveData?.refresh_seconds || 10)) * 1000;
  const isLiveKind = Boolean(
    selection &&
      (selection.kind === 'live' ||
        selection.kind === 'fis-live' ||
        selection.kind === 'ficr')
  );
  const shouldAutoPoll = Boolean(
    selection &&
      currentRaceKey &&
      isLiveKind &&
      polling &&
      hasLiveData &&
      !isFinalizedDb &&
      (isLiveOnline ||
        (typeof syncRecommendedPollMs === 'number' &&
          syncRecommendedPollMs > 0))
  );

  useEffect(() => {
    if (!shouldAutoPoll || !selection || !currentRaceKey) {
      if (pollTimerRef.current) {
        window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      return;
    }

    let cancelled = false;

    const computeNextDelayMs = (latest: LiveRaceResponse | null): number => {
      if (latest?.sync?.rate_guarded && latest.sync.retry_after_seconds) {
        return Math.min(
          60000,
          Math.max(15000, Math.round(latest.sync.retry_after_seconds * 1000))
        );
      }
      const base =
        typeof latest?.sync?.recommended_poll_ms === 'number' &&
        latest.sync.recommended_poll_ms > 0
          ? latest.sync.recommended_poll_ms
          : typeof syncRecommendedPollMs === 'number' &&
            syncRecommendedPollMs > 0
          ? syncRecommendedPollMs
          : fallbackRefreshMs;
      if (syncRateGuarded && syncRetryAfterSec) {
        return Math.min(
          60000,
          Math.max(15000, Math.round(syncRetryAfterSec * 1000))
        );
      }
      const errs = consecutiveErrorsRef.current;
      if (errs > 0) {
        return Math.min(60000, Math.round(base * Math.pow(1.6, errs)));
      }
      return Math.max(2500, Math.min(90000, base));
    };

    const scheduleNext = (delayMs: number) => {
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
        pollCountRef.current += 1;
        // Periodically verify full snapshot from server DB every 4th live tick (server still uses canonical DB delta upstream)
        const mode = pollCountRef.current % 4 === 0 ? 'full_resync' : 'delta';
        const latest = await fetchRace(selection, currentRaceKey, mode);
        if (cancelled) return;
        if (latest && !latest.online && latest.sync?.is_finalized) {
          // Race transitioned to FINALIZED — stop auto-polling permanently!
          return;
        }
        scheduleNext(computeNextDelayMs(latest));
      }, delayMs);
    };

    const triggerImmediateAndResume = () => {
      if (cancelled) return;
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden'
      ) {
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return;
      }
      if (pollTimerRef.current) window.clearTimeout(pollTimerRef.current);
      void fetchRace(selection, currentRaceKey, 'delta').then((latest) => {
        if (cancelled) return;
        if (latest && !latest.online && latest.sync?.is_finalized) return;
        scheduleNext(computeNextDelayMs(latest));
      });
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (pollTimerRef.current) {
          window.clearTimeout(pollTimerRef.current);
          pollTimerRef.current = null;
        }
      } else {
        triggerImmediateAndResume();
      }
    };

    const onOnline = () => triggerImmediateAndResume();

    scheduleNext(computeNextDelayMs(null));
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('online', onOnline);

    return () => {
      cancelled = true;
      if (pollTimerRef.current) {
        window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('online', onOnline);
      abortRef.current?.abort();
    };
  }, [
    shouldAutoPoll,
    selection,
    currentRaceKey,
    syncRecommendedPollMs,
    syncRateGuarded,
    syncRetryAfterSec,
    fallbackRefreshMs,
    fetchRace,
  ]);

  const normalizedRacers = useMemo(
    () => normalizeRacers(liveData, fisData),
    [liveData, fisData]
  );

  // Detect poll tick row updates -> subtle <200ms highlight flash
  useEffect(() => {
    if (normalizedRacers.length === 0) return;
    const prev = prevSigsRef.current;
    const changed: Record<string, boolean> = {};
    if (prev.size > 0) {
      for (const r of normalizedRacers) {
        const oldSig = prev.get(r.rowKey);
        if (oldSig !== undefined && oldSig !== r.signature) {
          changed[r.rowKey] = true;
        }
      }
    }
    const nextMap = new Map<string, string>();
    for (const r of normalizedRacers) {
      nextMap.set(r.rowKey, r.signature);
    }
    prevSigsRef.current = nextMap;

    if (Object.keys(changed).length > 0) {
      setFlashedKeys(changed);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      flashTimerRef.current = window.setTimeout(() => {
        setFlashedKeys({});
      }, 190);
    }
  }, [normalizedRacers]);

  const pinnedSet = useMemo(() => new Set(pinnedTokens), [pinnedTokens]);

  const activeDiscipline =
    liveData?.race.discipline_code ?? fisData?.discipline_code ?? 'GS';

  const onCourseItems = useMemo(
    () =>
      getActiveOnCourseRacers(normalizedRacers, {
        online: Boolean(liveData?.online),
        discipline: activeDiscipline,
        lastSyncAt,
        nowMs: nowTick,
      }),
    [normalizedRacers, liveData?.online, activeDiscipline, lastSyncAt, nowTick]
  );

  const activeOnCourseKeySet = useMemo(
    () => new Set(onCourseItems.map((item) => item.racer.rowKey)),
    [onCourseItems]
  );

  const myWatchlistRacers = useMemo(
    () =>
      normalizedRacers.filter(
        (r) =>
          pinnedSet.has(r.pinToken) ||
          (myFisCode !== '' && r.fisCode === myFisCode)
      ),
    [normalizedRacers, pinnedSet, myFisCode]
  );

  const displayedRacers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = normalizedRacers.filter((r) => {
      if (statusFilter === 'QLF' && (r.isDnfDnsDsq || r.rank === null)) {
        return false;
      }
      if (statusFilter === 'ON_COURSE' && !activeOnCourseKeySet.has(r.rowKey)) {
        return false;
      }
      if (statusFilter === 'DNF_DNS' && !r.isDnfDnsDsq) {
        return false;
      }
      if (q) {
        const hay = [
          r.name,
          r.bib !== null ? String(r.bib) : '',
          r.club,
          r.nation,
          r.fisCode ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return sortNormalizedRacers(filtered, sortKey, sortDir);
  }, [
    normalizedRacers,
    activeOnCourseKeySet,
    search,
    statusFilter,
    sortKey,
    sortDir,
  ]);

  const selectedRacer = useMemo(
    () => normalizedRacers.find((r) => r.rowKey === selectedRacerKey) ?? null,
    [normalizedRacers, selectedRacerKey]
  );

  const safePdfReports = useMemo(
    () => sanitizePdfReports(liveData?.race.pdf_reports),
    [liveData?.race.pdf_reports]
  );

  const sandboxCandidateRows = useMemo(
    () => buildSandboxRows(normalizedRacers),
    [normalizedRacers]
  );

  // Keyboard navigation: ↑↓ scans leaderboard rows; Esc closes popovers/drawer/inspector
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;
      const isEditing =
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          activeEl.isContentEditable);

      if (e.key === 'Escape') {
        if (reportsOpen) {
          e.preventDefault();
          setReportsOpen(false);
          return;
        }
        if (mobileFiltersOpen) {
          e.preventDefault();
          setMobileFiltersOpen(false);
          return;
        }
        if (mobileRulesOpen) {
          e.preventDefault();
          setMobileRulesOpen(false);
          return;
        }
        if (activeEl === searchInputRef.current) {
          if (search) setSearch('');
          else searchInputRef.current?.blur();
          return;
        }
        if (selectedRacerKey) {
          e.preventDefault();
          setSelectedRacerKey(null);
        }
        return;
      }

      if (
        subTab === 'SHEET' &&
        !isEditing &&
        (e.key === 'ArrowDown' || e.key === 'ArrowUp') &&
        displayedRacers.length > 0
      ) {
        e.preventDefault();
        const curIdx = displayedRacers.findIndex(
          (r) => r.rowKey === selectedRacerKey
        );
        const nextIdx =
          e.key === 'ArrowDown'
            ? curIdx < 0
              ? 0
              : Math.min(displayedRacers.length - 1, curIdx + 1)
            : curIdx <= 0
            ? 0
            : curIdx - 1;
        const nextKey = displayedRacers[nextIdx].rowKey;
        setSelectedRacerKey(nextKey);
        const rowEl = document.querySelector<HTMLElement>(
          `[data-racer-key="${CSS.escape(nextKey)}"]`
        );
        rowEl?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    subTab,
    reportsOpen,
    mobileFiltersOpen,
    mobileRulesOpen,
    search,
    setSearch,
    selectedRacerKey,
    setSelectedRacerKey,
    displayedRacers,
  ]);

  const handleSelectRow = useCallback(
    (rowKey: string) => {
      setSelectedRacerKey(selectedRacerKey === rowKey ? null : rowKey);
    },
    [selectedRacerKey, setSelectedRacerKey]
  );

  const handleCopyRaceLink = async () => {
    if (typeof window === 'undefined') return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  };

  const baseRaceId = selection
    ? selection.kind === 'live'
      ? `live-${selection.ltId}`
      : selection.kind === 'fis-live'
      ? `fislive-${selection.codex}`
      : selection.kind === 'ficr'
      ? `ficr-${selection.ficrId}`
      : `fis-${selection.fisRaceId}`
    : null;

  const [raceDefaults, setRaceDefaults] = useState<{
    raceId: string;
    season: number;
    category: string;
  } | null>(null);

  useEffect(() => {
    if (!baseRaceId || !liveData) return;
    if (seasonOverride === null && categoryOverride === null) {
      setRaceDefaults((prev) =>
        prev &&
        prev.raceId === baseRaceId &&
        prev.season === liveData.race.season &&
        prev.category === liveData.race.category
          ? prev
          : {
              raceId: baseRaceId,
              season: liveData.race.season,
              category: liveData.race.category,
            }
      );
    }
  }, [baseRaceId, liveData, seasonOverride, categoryOverride]);

  if (!selection) {
    return (
      <section className="hub-panel" aria-label={t.telemetryAria}>
        <div className="hub-state-box">
          <p>{t.noSelection}</p>
          <div className="hub-empty-actions">
            <button
              type="button"
              className="hub-btn hub-btn-secondary"
              onClick={onBackToLive}
            >
              {t.backToLive}
            </button>
            <button
              type="button"
              className="hub-btn hub-btn-accent"
              onClick={onLoadDemoMsa}
            >
              {t.loadDemoBtn}
            </button>
          </div>
        </div>
      </section>
    );
  }

  const penalty: PenaltyBreakdownData | null =
    liveData?.penalty ?? fisData?.penalty_audit ?? null;

  const matchedDefaults =
    raceDefaults && raceDefaults.raceId === baseRaceId ? raceDefaults : null;

  const displayedSeason =
    seasonOverride ?? liveData?.race.season ?? fisData?.season ?? 2027;
  const displayedCategory =
    categoryOverride ?? liveData?.race.category ?? fisData?.category ?? 'FIS';
  const isSeasonModified =
    seasonOverride !== null &&
    (matchedDefaults ? seasonOverride !== matchedDefaults.season : true);
  const isCategoryModified =
    categoryOverride !== null &&
    (matchedDefaults ? categoryOverride !== matchedDefaults.category : true);

  const handleSeasonSelect = (nextSeason: number) => {
    if (matchedDefaults && nextSeason === matchedDefaults.season) {
      onSeasonChange(null);
    } else {
      onSeasonChange(nextSeason);
    }
  };

  const handleCategorySelect = (nextCat: string) => {
    if (matchedDefaults && nextCat === matchedDefaults.category) {
      onCategoryChange(null);
    } else {
      onCategoryChange(nextCat);
    }
  };

  const handleResetRules = () => {
    onSeasonChange(null);
    onCategoryChange(null);
  };

  const categoryOptions = CATEGORIES.includes(displayedCategory)
    ? CATEGORIES
    : [displayedCategory, ...CATEGORIES];
  const seasonOptions = SEASONS.includes(displayedSeason)
    ? SEASONS
    : [displayedSeason, ...SEASONS];

  const fisDateIso = fisData ? formatDateIso(fisData.date) : '';
  const liveDateTimeIso = liveData
    ? formatDateTimeIso(liveData.race.race_date, liveData.race.start_time)
    : '';

  const raceTitle = normalizeRaceText(
    liveData
      ? liveData.race.name
      : fisData
      ? `${fisData.resort} · ${fisData.discipline}${fisDateIso ? ` (${fisDateIso})` : ''}`
      : selection.label
  );

  const raceMetaLine = liveData
    ? [
        liveDateTimeIso,
        normalizeRaceText(liveData.race.resort),
        liveData.race.discipline_code || liveData.race.discipline,
        liveData.race.gender,
        liveData.race.category,
        liveData.race.fis_codex ? `CODEX ${liveData.race.fis_codex}` : '',
      ]
        .map((p) => (p || '').trim())
        .filter(Boolean)
        .join(' · ')
    : fisData
    ? [
        fisDateIso,
        fisData.nation,
        fisData.discipline_code,
        fisData.gender,
        fisData.category,
        fisData.codex ? `CODEX ${fisData.codex}` : '',
      ]
        .map((p) => (p || '').trim())
        .filter(Boolean)
        .join(' · ')
    : '';

  const effectiveRunPhase = liveData
    ? resolvedLivePhase
    : fisData
    ? fisData.results.some((r) => r.status === 'QLF' && r.total_ms !== null)
      ? 'OFFICIAL'
      : 'START_LIST'
    : null;
  const runPhaseBadge = formatRunPhase(effectiveRunPhase, t.phases);

  const sourceBadgeLabel =
    selection.kind === 'fis'
      ? t.sourceOfficialFis
      : selection.kind === 'fis-live'
      ? t.sourceFisLive
      : selection.kind === 'ficr'
      ? t.sourceFicr
      : t.sourceLiveTiming;

  const linkedFisRaceId =
    selection.kind === 'fis'
      ? selection.fisRaceId
      : selection.fisRaceId ?? liveData?.race.fis_race_id ?? null;

  let altSourceAction: { label: string; onClick: () => void } | null = null;
  if (selection.kind === 'fis') {
    if (selection.ltId) {
      altSourceAction = {
        label: t.switchToLiveSplits,
        onClick: () =>
          onSelectRace({
            kind: 'live',
            ltId: selection.ltId!,
            sourceType: selection.ltSourceType || 'U',
            fisRaceId: selection.fisRaceId,
            fisLiveCodex: selection.fisLiveCodex ?? null,
            ficrId: selection.ficrId ?? null,
            label: raceTitle,
          }),
      };
    } else if (selection.fisLiveCodex) {
      altSourceAction = {
        label: t.switchToLiveSplits,
        onClick: () =>
          onSelectRace({
            kind: 'fis-live',
            codex: selection.fisLiveCodex!,
            fisRaceId: selection.fisRaceId,
            date: selection.date ?? (fisDateIso || null),
            label: raceTitle,
          }),
      };
    } else if (selection.ficrId) {
      altSourceAction = {
        label: t.sourceFicr,
        onClick: () =>
          onSelectRace({
            kind: 'ficr',
            ficrId: selection.ficrId!,
            fisRaceId: selection.fisRaceId,
            label: raceTitle,
          }),
      };
    }
  } else if (linkedFisRaceId) {
    altSourceAction = {
      label: t.switchToOfficial,
      onClick: () =>
        onSelectRace({
          kind: 'fis',
          fisRaceId: linkedFisRaceId,
          ltId: selection.kind === 'live' ? selection.ltId : null,
          ltSourceType: selection.kind === 'live' ? selection.sourceType : null,
          fisLiveCodex:
            selection.kind === 'fis-live'
              ? selection.codex
              : selection.kind === 'live'
              ? selection.fisLiveCodex ?? liveData?.race.fis_live_codex ?? null
              : liveData?.race.fis_live_codex ?? null,
          ficrId:
            selection.kind === 'ficr'
              ? selection.ficrId
              : selection.kind === 'live'
              ? selection.ficrId ?? liveData?.race.ficr_id ?? null
              : liveData?.race.ficr_id ?? null,
          date:
            formatDateIso(liveData?.race.race_date ?? liveData?.race.start_time) ||
            null,
          label: raceTitle,
        }),
    };
  }

  const leaderDisplay =
    liveData?.leader_time_display ?? fisData?.leader_time_display ?? '—';
  const fValue = liveData?.race.f_value ?? fisData?.f_value ?? null;
  const maxPoints = liveData?.race.max_points ?? null;
  const displayPenaltyValue =
    penalty?.applied_penalty ??
    penalty?.provisional_calc ??
    fisData?.applied_penalty ??
    fisData?.calculated_penalty ??
    null;
  const disciplineForCalc =
    liveData?.race.discipline_code ?? fisData?.discipline_code ?? 'GS';
  const genderForCalc = liveData?.race.gender ?? fisData?.gender ?? 'M';
  const isOfflineArchived = Boolean(
    liveData &&
      !isLiveOnline &&
      (!liveData.sync ||
        liveData.sync.is_finalized ||
        resolvedLivePhase === 'OFFICIAL' ||
        resolvedLivePhase === 'CANCELLED')
  );
  const syncAgeText = formatSyncAge(lastSyncAt, nowTick, t);
  const syncPill = formatSyncStatusPill(liveData, t);
  const pollLabel = formatAdaptivePollLabel(liveData, polling, t);

  const handleSendToSandbox = () => {
    if (sandboxCandidateRows.length === 0) return;
    sendFieldToPenaltySandbox({
      discipline: disciplineForCalc,
      gender: genderForCalc,
      category: displayedCategory,
      season: displayedSeason,
      rows: sandboxCandidateRows,
      sourceLabel: raceTitle,
    });
  };

  const canShowFlip30Divider =
    sortKey === 'rank' &&
    sortDir === 'asc' &&
    statusFilter === 'ALL' &&
    !search.trim();

  const statusToneClass =
    penalty?.status === 'OFFICIAL' || (!penalty && fisData)
      ? 'is-positive'
      : penalty?.status === 'LIVE'
      ? 'is-accent'
      : 'is-warning';

  const isNotCovered = error === NOT_COVERED;
  const hasSheetData = Boolean(liveData || fisData) && !isNotCovered;
  // Provincial junior races (CJP) have times and ranks, but no FIS penalty or points
  const isProvincial = penalty?.status === 'NON_FIS';
  const hasFisRules = isLiveKind && !isProvincial;
  const activeSubTab: RaceSubTab = isProvincial ? 'SHEET' : subTab;
  const hasRulesOverride = isSeasonModified || isCategoryModified;

  const flip30Racers: LiveRacerRow[] = liveData
    ? liveData.racers
    : normalizedRacers.map((r) => ({
        bib: r.bib ?? 0,
        name: r.name,
        nation: r.nation,
        club: r.club,
        category_class: '',
        fis_code: r.fisCode,
        fis_points: r.startPts,
        points_enriched: false,
        national_id: null,
        national_points: null,
        r1_display: r.r1Display,
        r1_ms: r.r1Ms,
        r2_display: r.r2Display,
        r2_ms: r.r2Ms,
        r3_display: r.r3Display,
        r3_ms: r.r3Ms,
        total_display: r.totalDisplay,
        total_ms: r.totalMs,
        diff_ms: r.diffMs,
        rank: r.rank,
        status: r.status,
        is_on_course: false,
        elapsed_live_ms: null,
        intermediates_cs: {},
        speeds: {},
        race_points: r.racePts,
        expected_fis_points: r.expPts,
      }));

  return (
    <section className="hub-panel hub-race-panel" aria-label={t.telemetryAria}>
      <RaceHeaderBar
        t={t}
        selection={selection}
        liveData={liveData}
        raceTitle={raceTitle}
        raceMetaLine={raceMetaLine}
        runPhaseCode={effectiveRunPhase}
        runPhaseBadge={runPhaseBadge}
        sourceBadgeLabel={sourceBadgeLabel}
        altSourceAction={altSourceAction}
        syncAgeText={syncAgeText}
        syncPill={syncPill}
        pollLabel={pollLabel}
        pollError={pollError}
        displayedSeason={displayedSeason}
        displayedCategory={displayedCategory}
        seasonOptions={seasonOptions}
        categoryOptions={categoryOptions}
        displayPenaltyValue={displayPenaltyValue}
        leaderDisplay={leaderDisplay}
        disciplineForCalc={disciplineForCalc}
        canSendToSandbox={!isProvincial && sandboxCandidateRows.length > 0}
        showRuleControls={hasFisRules}
        pdfReports={safePdfReports}
        reportsOpen={reportsOpen}
        copiedLink={copiedLink}
        isOfflineArchived={isOfflineArchived}
        isFinalizedDb={isFinalizedDb}
        polling={polling}
        loading={loading}
        onBackToLive={onBackToLive}
        onOpenTargetCalc={onOpenTargetCalc}
        onSendToSandbox={handleSendToSandbox}
        onToggleReports={() => setReportsOpen((o) => !o)}
        onCloseReports={() => setReportsOpen(false)}
        onCopyLink={() => void handleCopyRaceLink()}
        onTogglePolling={() => setPolling(!polling)}
        onManualRefresh={() =>
          currentRaceKey &&
          void fetchRace(selection, currentRaceKey, 'full_resync')
        }
        onSeasonChange={handleSeasonSelect}
        onCategoryChange={handleCategorySelect}
      />

      {!isNotCovered && (
        <RaceTelemetryRibbon
          t={t}
          displayPenaltyValue={displayPenaltyValue}
          leaderDisplay={leaderDisplay}
          fValue={fValue}
          maxPoints={maxPoints}
          penalty={penalty}
          fisData={fisData}
          statusToneClass={statusToneClass}
        />
      )}

      {!isProvincial && !isNotCovered && (
        <RaceSubTabs
          t={t}
          subTab={subTab}
          threatsCount={penalty?.threats.length ?? 0}
          onSubTabChange={onSubTabChange}
        />
      )}

      {/* Compact Collapsible Mobile Rules Override Bar on Penalty / Threats Tabs */}
      {hasSheetData && hasFisRules && activeSubTab !== 'SHEET' && (
        <div className="hub-mobile-rules-bar">
          <button
            type="button"
            className={`hub-mobile-rules-toggle ${
              mobileRulesOpen || hasRulesOverride ? 'is-active' : ''
            }`}
            aria-expanded={mobileRulesOpen}
            onClick={() => setMobileRulesOpen((v) => !v)}
          >
            <span className="hub-mobile-rules-label">
              {hasRulesOverride && (
                <span className="hub-filter-active-dot" aria-hidden="true" />
              )}
              <span>
                {t.rulesToggleLabel} · {displayedSeason} · {displayedCategory}
              </span>
            </span>
            <span aria-hidden="true">{mobileRulesOpen ? '▴' : '▾'}</span>
          </button>
          {mobileRulesOpen && (
            <div className="hub-mobile-rules-body">
              <div className="hub-drawer-rules-grid">
                <div className="hub-field-inline is-compact">
                  <label
                    htmlFor="hub-race-season-rules"
                    className={`hub-field-label ${
                      isSeasonModified ? 'is-modified' : ''
                    }`}
                  >
                    {t.seasonLabel}
                  </label>
                  <select
                    id="hub-race-season-rules"
                    className={`hub-select is-compact ${
                      isSeasonModified ? 'is-modified' : ''
                    }`}
                    value={displayedSeason}
                    onChange={(e) => handleSeasonSelect(Number(e.target.value))}
                  >
                    {seasonOptions.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="hub-field-inline is-compact">
                  <label
                    htmlFor="hub-race-cat-rules"
                    className={`hub-field-label ${
                      isCategoryModified ? 'is-modified' : ''
                    }`}
                  >
                    {t.catLabel}
                  </label>
                  <select
                    id="hub-race-cat-rules"
                    className={`hub-select is-compact ${
                      isCategoryModified ? 'is-modified' : ''
                    }`}
                    value={displayedCategory}
                    onChange={(e) => handleCategorySelect(e.target.value)}
                  >
                    {categoryOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {hasRulesOverride && (
                <button
                  type="button"
                  className="hub-drawer-reset-btn"
                  onClick={handleResetRules}
                >
                  {t.resetRulesBtn}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {loading && !hasSheetData && (
        <div
          className="hub-state-box hub-state-loading"
          role="status"
          aria-live="polite"
        >
          <BrandLogoMark variant="inline" loop />
          <span>{t.loading}</span>
        </div>
      )}

      {isNotCovered && (
        <div className="hub-state-box" role="status">
          <div>{t.notCoveredTitle}</div>
          <p className="hub-sources-hint">{t.notCoveredBody}</p>
          <div className="hub-empty-actions">
            <button
              type="button"
              className="hub-btn hub-btn-accent"
              onClick={onBackToLive}
            >
              {t.backToLive}
            </button>
          </div>
        </div>
      )}

      {error && !isNotCovered && !hasSheetData && (
        <div className="hub-state-box hub-state-error" role="alert">
          <div>{error}</div>
          <p className="hub-sources-hint">{t.rateLimitedHint}</p>
          <div className="hub-empty-actions">
            <button
              type="button"
              className="hub-btn hub-btn-secondary"
              onClick={() =>
                currentRaceKey &&
                void fetchRace(selection, currentRaceKey, 'initial')
              }
            >
              {t.retryBtn}
            </button>
            <button
              type="button"
              className="hub-btn hub-btn-secondary"
              onClick={onBackToLive}
            >
              {t.backToLive}
            </button>
            <button
              type="button"
              className="hub-btn hub-btn-accent"
              onClick={onLoadDemoMsa}
            >
              {t.loadDemoBtn}
            </button>
            {onOpenCalc && (
              <button
                type="button"
                className="hub-btn hub-btn-secondary"
                onClick={onOpenCalc}
              >
                {t.openCalcBtn}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Resilient Stale-Feed Banner (Keeps Last Leaderboard Intact) */}
      {pollError && hasSheetData && (
        <div className="hub-stale-banner" role="status">
          <span>
            {t.pollErrorPrefix} {pollError}
          </span>
          <button
            type="button"
            className="hub-btn hub-btn-sm hub-btn-secondary"
            onClick={() =>
              currentRaceKey &&
              void fetchRace(selection, currentRaceKey, 'full_resync')
            }
          >
            {t.retryBtn}
          </button>
        </div>
      )}

      {hasSheetData && (
        <p className="hub-provisional-notice" role="note">
          {isProvincial ? t.provincialNotice : t.provisionalNotice}
        </p>
      )}

      {hasSheetData && activeSubTab === 'PENALTY' && penalty && (
        <PenaltyBreakdown locale={locale} penalty={penalty} />
      )}

      {hasSheetData && activeSubTab === 'THREATS' && penalty && (
        <PenaltyBreakdown
          locale={locale}
          penalty={penalty}
          showThreatsOnly
          racers={flip30Racers}
        />
      )}

      {hasSheetData && activeSubTab === 'SHEET' && (
        <>
          <RaceLiveStrips
            t={t}
            onCourseItems={onCourseItems}
            myWatchlistRacers={myWatchlistRacers}
            hasPinnedTokens={pinnedTokens.length > 0}
            myFisCode={myFisCode}
            selectedRacerKey={selectedRacerKey}
            timeMode={timeMode}
            onSelectRacer={setSelectedRacerKey}
            onClearPins={clearPinnedTokens}
          />

          <RaceTimingSheet
            t={t}
            search={search}
            statusFilter={statusFilter}
            sortKey={sortKey}
            sortDir={sortDir}
            timeMode={timeMode}
            mobileFiltersOpen={mobileFiltersOpen}
            isLiveFeed={Boolean(liveData)}
            showRuleControls={hasFisRules}
            isHiddenMode={liveData?.hide_times_mode === 2}
            isFisArchive={Boolean(!liveData && fisData)}
            displayedSeason={displayedSeason}
            displayedCategory={displayedCategory}
            seasonOptions={seasonOptions}
            categoryOptions={categoryOptions}
            isSeasonModified={isSeasonModified}
            isCategoryModified={isCategoryModified}
            numRuns={liveData?.num_runs ?? 2}
            disciplineForCalc={disciplineForCalc}
            leaderDisplay={leaderDisplay}
            displayPenaltyValue={displayPenaltyValue}
            normalizedCount={normalizedRacers.length}
            displayedRacers={displayedRacers}
            selectedRacerKey={selectedRacerKey}
            selectedRacer={selectedRacer}
            pinnedSet={pinnedSet}
            myFisCode={myFisCode}
            flashedKeys={flashedKeys}
            isDesktopSplit={isDesktopSplit}
            showDesktopPin={showDesktopPin}
            canShowFlip30Divider={canShowFlip30Divider}
            searchInputRef={searchInputRef}
            onSearchChange={setSearch}
            onStatusFilterChange={setStatusFilter}
            onToggleSort={toggleRaceSort}
            onTimeModeChange={setTimeMode}
            onToggleMobileFilters={() => setMobileFiltersOpen((v) => !v)}
            onSeasonChange={handleSeasonSelect}
            onCategoryChange={handleCategorySelect}
            onResetRules={handleResetRules}
            onSelectRow={handleSelectRow}
            onCloseSelected={() => setSelectedRacerKey(null)}
            onTogglePin={togglePinnedToken}
            onOpenTargetCalc={onOpenTargetCalc}
            onLookupAthlete={onLookupAthlete}
          />
        </>
      )}
    </section>
  );
}
