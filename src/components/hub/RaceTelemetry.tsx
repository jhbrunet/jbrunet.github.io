'use client';

import {
  memo,
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import dynamic from 'next/dynamic';
import { BrandLogoMark } from '@/components/BrandLogoMark';

const StartListCockpit = dynamic(
  () => import('./StartListCockpit').then((m) => m.StartListCockpit),
  { ssr: false }
);
import type { Locale } from '@/data/runStore';
import { isEditableTarget } from '@/lib/keyboardGuards';
import {
  readCachedFisRaceRecord,
  readCachedLiveRace,
  writeCachedFisRace,
  writeCachedLiveRace,
} from '@/lib/raceClientDb';
import { getSharedTimingWorker } from '@/lib/timing/runTimingWorker';
import {
  queryRaceSheet,
  WORKER_ROW_THRESHOLD,
  type RaceQueryInput,
  type RaceQueryOutput,
} from '@/lib/timing/timingEngine';
import { yieldAfterPaint } from '@/lib/yieldToMain';
import { getHubCopy, HUB_COPY } from './hubCopy';
import {
  useHubStore,
  type RaceCacheOrigin,
  type RaceSubTab,
} from './hubStore';
import { PenaltyBreakdown } from './PenaltyBreakdown';
import {
  RaceHeaderBar,
  RaceLiveStrips,
  RaceSubTabs,
  RaceTelemetryRibbon,
} from './RaceHeaderStrips';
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
  type NormalizedRacer,
} from './raceTelemetryUtils';
import { RaceTimingSheet } from './RaceTimingSheet';
import type {
  FisRaceResponse,
  LiveRaceResponse,
  LiveRacerRow,
  PenaltyBreakdownData,
  RaceSelection,
} from './types';
import type { VirtualWindowListHandle } from './VirtualWindowList';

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
    fis: FisRaceResponse | null,
    cacheMeta?: { origin: RaceCacheOrigin; cachedAt: number | null }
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
    reason?: string;
    detail?: string;
  };
  return new Error(
    body.error === NOT_COVERED
      ? NOT_COVERED
      : body.reason || body.detail || `HTTP ${res.status}`
  );
}

let lastRaceQueryCache: {
  racersRef: NormalizedRacer[];
  querySig: string;
  output: RaceQueryOutput;
} | null = null;
let lastWorkerDatasetRef: NormalizedRacer[] | null = null;

export const RaceTelemetry = memo(function RaceTelemetry({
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
  const fullCopy = getHubCopy(locale);
  const t = HUB_COPY[locale].race;

  const polling = useHubStore((s) => s.pollingEnabled);
  const setPolling = useHubStore((s) => s.setPollingEnabled);
  const lastSyncAt = useHubStore((s) => s.lastSyncAt);
  const raceCacheOrigin = useHubStore((s) => s.raceCacheOrigin);
  const raceCachedAt = useHubStore((s) => s.raceCachedAt);
  const search = useHubStore((s) => s.raceSearch);
  const setSearch = useHubStore((s) => s.setRaceSearch);
  const statusFilter = useHubStore((s) => s.raceStatusFilter);
  const setStatusFilter = useHubStore((s) => s.setRaceStatusFilter);
  const racePinnedOnly = useHubStore((s) => s.racePinnedOnly);
  const setRacePinnedOnly = useHubStore((s) => s.setRacePinnedOnly);
  const run1Doubled = useHubStore((s) => s.run1Doubled);
  const toggleRun1Doubled = useHubStore((s) => s.toggleRun1Doubled);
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
  const teamRosters = useHubStore((s) => s.teamRosters);
  const addTeamRoster = useHubStore((s) => s.addTeamRoster);
  const refreshRecentRaces = useHubStore((s) => s.refreshRecentRaces);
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
  const [workerRaceOut, setWorkerRaceOut] = useState<{
    racersRef: NormalizedRacer[];
    querySig: string;
    output: RaceQueryOutput;
  } | null>(null);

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
  const virtualListRef = useRef<VirtualWindowListHandle | null>(null);

  const currentRaceKey = selection
    ? selection.kind === 'live'
      ? `live-${selection.ltId}-${seasonOverride ?? 'auto'}-${categoryOverride ?? 'auto'}`
      : selection.kind === 'fis-live'
      ? `fislive-${selection.codex}-${seasonOverride ?? 'auto'}-${categoryOverride ?? 'auto'}`
      : selection.kind === 'feed'
      ? `feed-${selection.provider}-${selection.raceId}-${seasonOverride ?? 'auto'}-${categoryOverride ?? 'auto'}`
      : selection.kind === 'startlist'
      ? `startlist-${selection.dailyRaceId}`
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
    const id = window.setInterval(() => {
      if (useHubStore.getState().mode === 'RACE') {
        setNowTick(Date.now());
      }
    }, 5000);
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
        if (sel.kind === 'startlist') {
          return null;
        }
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
          const isMergedFinal = Boolean(
            !merged.online && merged.sync?.is_finalized
          );
          onRaceDataLoaded(reqKey, merged, null, {
            origin: isMergedFinal ? 'frozen' : 'network',
            cachedAt: Date.now(),
          });
          void writeCachedLiveRace(reqKey, merged, {
            selection: sel,
            title: normalizeRaceText(merged.race.name) || sel.label,
            metaLine: [
              normalizeRaceText(merged.race.resort),
              merged.race.discipline_code || merged.race.discipline,
              merged.race.gender,
              merged.race.fis_codex ? `CODEX ${merged.race.fis_codex}` : '',
            ]
              .map((p) => (p || '').trim())
              .filter(Boolean)
              .join(' · '),
            discipline:
              merged.race.discipline_code || merged.race.discipline || 'ALP',
          }).then(() => refreshRecentRaces());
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
          const isFinal = Boolean(!json.online && json.sync?.is_finalized);
          onRaceDataLoaded(reqKey, json, null, {
            origin: isFinal ? 'frozen' : 'network',
            cachedAt: Date.now(),
          });
          void writeCachedLiveRace(reqKey, json, {
            selection: sel,
            title: normalizeRaceText(json.race.name) || sel.label,
            metaLine: [
              normalizeRaceText(json.race.resort),
              json.race.discipline_code || json.race.discipline,
              json.race.gender,
              json.race.fis_codex ? `CODEX ${json.race.fis_codex}` : '',
            ]
              .map((p) => (p || '').trim())
              .filter(Boolean)
              .join(' · '),
            discipline:
              json.race.discipline_code || json.race.discipline || 'ALP',
          }).then(() => refreshRecentRaces());
          return json;
        }

        if (sel.kind === 'feed') {
          const qs = new URLSearchParams();
          if (seasonOverride !== null) qs.set('season', String(seasonOverride));
          if (categoryOverride !== null) {
            qs.set('category', categoryOverride);
          }
          const querySuffix = qs.toString() ? `?${qs.toString()}` : '';
          const res = await fetch(
            `/api/hub/feeds/${encodeURIComponent(sel.provider)}/${encodeURIComponent(
              sel.raceId
            )}${querySuffix}`,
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
          const isFinal = Boolean(!json.online && json.sync?.is_finalized);
          onRaceDataLoaded(reqKey, json, null, {
            origin: isFinal ? 'frozen' : 'network',
            cachedAt: Date.now(),
          });
          void writeCachedLiveRace(reqKey, json, {
            selection: sel,
            title: normalizeRaceText(json.race.name) || sel.label,
            metaLine: [
              normalizeRaceText(json.race.resort),
              json.race.discipline_code || json.race.discipline,
              json.race.gender,
              json.race.fis_codex ? `CODEX ${json.race.fis_codex}` : '',
            ]
              .map((p) => (p || '').trim())
              .filter(Boolean)
              .join(' · '),
            discipline:
              json.race.discipline_code || json.race.discipline || 'ALP',
          }).then(() => refreshRecentRaces());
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
        onRaceDataLoaded(reqKey, null, json, {
          origin: 'frozen',
          cachedAt: Date.now(),
        });
        void writeCachedFisRace(sel.fisRaceId, json, {
          selection: sel,
          title: normalizeRaceText(`${json.resort} · ${json.discipline}`),
          metaLine: [
            formatDateIso(json.date),
            json.nation,
            json.discipline_code,
            json.gender,
            json.codex ? `CODEX ${json.codex}` : '',
          ]
            .map((p) => (p || '').trim())
            .filter(Boolean)
            .join(' · '),
          discipline: json.discipline_code || 'ALP',
        }).then(() => refreshRecentRaces());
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
              sel.kind === 'feed') &&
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
    [
      seasonOverride,
      categoryOverride,
      onRaceDataLoaded,
      onSelectRace,
      refreshRecentRaces,
      t.loadError,
    ]
  );

  // Initial load on race/override change: instant IndexedDB paint + lightweight DB conditional sync
  useEffect(() => {
    if (!selection || !currentRaceKey || selection.kind === 'startlist') return;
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
        selection.kind === 'feed'
      ) {
        const cached = await readCachedLiveRace(currentRaceKey);
        if (cancelled) return;
        if (cached?.payload) {
          stampRef.current = cached.payload.server_stamp;
          liveSnapshotRef.current = {
            key: currentRaceKey,
            data: cached.payload,
          };
          onRaceDataLoaded(currentRaceKey, cached.payload, null, {
            origin: cached.isFinalized ? 'frozen' : 'indexeddb',
            cachedAt: cached.savedAt,
          });
          await fetchRace(selection, currentRaceKey, 'delta');
          return;
        }
        await fetchRace(selection, currentRaceKey, 'initial');
      } else {
        const cachedFis = await readCachedFisRaceRecord(selection.fisRaceId);
        if (cancelled) return;
        if (cachedFis?.payload) {
          onRaceDataLoaded(currentRaceKey, null, cachedFis.payload, {
            origin: 'frozen',
            cachedAt: cachedFis.savedAt,
          });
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
        selection.kind === 'feed')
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
        if (useHubStore.getState().mode !== 'RACE') {
          scheduleNext(computeNextDelayMs(null));
          return;
        }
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
      if (useHubStore.getState().mode !== 'RACE') return;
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

  const penalty: PenaltyBreakdownData | null =
    liveData?.penalty ?? fisData?.penalty_audit ?? null;
  const fValue = liveData?.race.f_value ?? fisData?.f_value ?? null;
  const displayPenaltyValue =
    penalty?.applied_penalty ??
    penalty?.provisional_calc ??
    fisData?.applied_penalty ??
    fisData?.calculated_penalty ??
    null;

  const activeOnCourseKeys = useMemo(
    () => onCourseItems.map((item) => item.racer.rowKey),
    [onCourseItems]
  );

  const raceQuery: RaceQueryInput = useMemo(
    () => ({
      search,
      statusFilter,
      sortKey,
      sortDir,
      activeOnCourseKeys,
      pinnedOnly: racePinnedOnly,
      pinnedTokens,
      myFisCode,
      rosters: teamRosters,
      run1Doubled,
      fValue,
      penaltyValue: displayPenaltyValue,
    }),
    [
      search,
      statusFilter,
      sortKey,
      sortDir,
      activeOnCourseKeys,
      racePinnedOnly,
      pinnedTokens,
      myFisCode,
      teamRosters,
      run1Doubled,
      fValue,
      displayPenaltyValue,
    ]
  );

  const raceQuerySig = useMemo(() => JSON.stringify(raceQuery), [raceQuery]);

  useEffect(() => {
    if (normalizedRacers.length <= WORKER_ROW_THRESHOLD) {
      return;
    }
    if (
      lastRaceQueryCache &&
      lastRaceQueryCache.racersRef === normalizedRacers &&
      lastRaceQueryCache.querySig === raceQuerySig
    ) {
      return;
    }
    let cancelled = false;
    const client = getSharedTimingWorker();
    const datasetChanged = lastWorkerDatasetRef !== normalizedRacers;
    lastWorkerDatasetRef = normalizedRacers;

    const run = async () => {
      const res = datasetChanged
        ? await client.setRaceDataset(normalizedRacers, raceQuery)
        : await client.queryRace(raceQuery);
      if (cancelled || !res) return;
      lastRaceQueryCache = {
        racersRef: normalizedRacers,
        querySig: raceQuerySig,
        output: res.result,
      };
      startTransition(() => {
        setWorkerRaceOut({
          racersRef: normalizedRacers,
          querySig: raceQuerySig,
          output: res.result,
        });
      });
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [normalizedRacers, raceQuery, raceQuerySig]);

  const racerByKey = useMemo(() => {
    const map = new Map<string, NormalizedRacer>();
    for (const r of normalizedRacers) {
      map.set(r.rowKey, r);
    }
    return map;
  }, [normalizedRacers]);

  const rosterNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const roster of teamRosters) {
      map.set(roster.id, roster.name);
    }
    return map;
  }, [teamRosters]);

  const activeWorkerRaceOut =
    lastRaceQueryCache?.racersRef === normalizedRacers &&
    lastRaceQueryCache.querySig === raceQuerySig
      ? lastRaceQueryCache.output
      : normalizedRacers.length > WORKER_ROW_THRESHOLD
      ? workerRaceOut?.racersRef === normalizedRacers
        ? workerRaceOut.output
        : lastRaceQueryCache?.racersRef === normalizedRacers
        ? lastRaceQueryCache.output
        : null
      : null;

  const {
    displayedRacers,
    matchedRosterNamesByKey,
    doubledEstimates,
    doubledLeaderDisplay,
    queryOutput,
  } = useMemo(() => {
    const out =
      activeWorkerRaceOut ?? queryRaceSheet(normalizedRacers, raceQuery);
    const ordered: NormalizedRacer[] = [];
    for (const key of out.orderedKeys) {
      const item = racerByKey.get(key);
      if (item) ordered.push(item);
    }
    const namesByKey: Record<string, string[]> = {};
    for (const [rowKey, ids] of Object.entries(out.matchedRosterIds)) {
      const names = ids
        .map((id) => rosterNameById.get(id))
        .filter((n): n is string => Boolean(n));
      if (names.length > 0) {
        namesByKey[rowKey] = names;
      }
    }
    return {
      displayedRacers: ordered,
      matchedRosterNamesByKey: namesByKey,
      doubledEstimates: out.doubledEstimates,
      doubledLeaderDisplay: out.doubledLeaderDisplay,
      queryOutput: out,
    };
  }, [
    activeWorkerRaceOut,
    normalizedRacers,
    raceQuery,
    racerByKey,
    rosterNameById,
  ]);

  useEffect(() => {
    if (normalizedRacers.length === 0) return;
    if (
      lastRaceQueryCache?.racersRef === normalizedRacers &&
      lastRaceQueryCache.querySig === raceQuerySig
    ) {
      return;
    }
    if (
      normalizedRacers.length <= WORKER_ROW_THRESHOLD ||
      !lastRaceQueryCache ||
      lastRaceQueryCache.racersRef !== normalizedRacers
    ) {
      lastRaceQueryCache = {
        racersRef: normalizedRacers,
        querySig: raceQuerySig,
        output: queryOutput,
      };
    }
  }, [normalizedRacers, raceQuerySig, queryOutput]);

  const myWatchlistRacers = useMemo(
    () =>
      normalizedRacers.filter(
        (r) =>
          pinnedSet.has(r.pinToken) ||
          (myFisCode !== '' && r.fisCode === myFisCode) ||
          (matchedRosterNamesByKey[r.rowKey]?.length ?? 0) > 0
      ),
    [normalizedRacers, pinnedSet, myFisCode, matchedRosterNamesByKey]
  );

  const selectedRacer = useMemo(
    () => normalizedRacers.find((r) => r.rowKey === selectedRacerKey) ?? null,
    [normalizedRacers, selectedRacerKey]
  );

  const safePdfReports = useMemo(
    () => sanitizePdfReports(liveData?.race.pdf_reports),
    [liveData?.race.pdf_reports]
  );

  // Keyboard navigation: ↑↓ scans leaderboard rows; Esc closes popovers/drawer/inspector
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (useHubStore.getState().mode !== 'RACE') return;
      const activeEl = document.activeElement as HTMLElement | null;
      const isEditing =
        isEditableTarget(e.target) || isEditableTarget(activeEl);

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
        if (displayedRacers.length > WORKER_ROW_THRESHOLD) {
          virtualListRef.current?.scrollToIndex(nextIdx, 'auto');
        } else {
          const rowEl = document.querySelector<HTMLElement>(
            `[data-racer-key="${CSS.escape(nextKey)}"]`
          );
          rowEl?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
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
      void (async () => {
        await yieldAfterPaint();
        startTransition(() => {
          const cur = useHubStore.getState().selectedRacerKey;
          setSelectedRacerKey(cur === rowKey ? null : rowKey);
        });
      })();
    },
    [setSelectedRacerKey]
  );

  const handleCopyRaceLink = useCallback(async () => {
    if (typeof window === 'undefined') return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  }, []);

  const handleCopyLinkCb = useCallback(() => {
    void handleCopyRaceLink();
  }, [handleCopyRaceLink]);

  const handleToggleReports = useCallback(() => {
    setReportsOpen((o) => !o);
  }, []);

  const handleCloseReports = useCallback(() => {
    setReportsOpen(false);
  }, []);

  const handleTogglePolling = useCallback(() => {
    setPolling(!useHubStore.getState().pollingEnabled);
  }, [setPolling]);

  const handleManualRefresh = useCallback(() => {
    if (currentRaceKey && selection) {
      void fetchRace(selection, currentRaceKey, 'full_resync');
    }
  }, [currentRaceKey, selection, fetchRace]);

  const handleCloseSelected = useCallback(() => {
    setSelectedRacerKey(null);
  }, [setSelectedRacerKey]);

  const baseRaceId = selection
    ? selection.kind === 'live'
      ? `live-${selection.ltId}`
      : selection.kind === 'fis-live'
      ? `fislive-${selection.codex}`
      : selection.kind === 'feed'
      ? `feed-${selection.provider}-${selection.raceId}`
      : selection.kind === 'startlist'
      ? `startlist-${selection.dailyRaceId}`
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

  if (selection.kind === 'startlist') {
    return (
      <StartListCockpit
        locale={locale}
        selection={selection}
        onSelectRace={onSelectRace}
        onBackToLive={onBackToLive}
        onLookupAthlete={onLookupAthlete}
        onSendToSandbox={sendFieldToPenaltySandbox}
      />
    );
  }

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
      : selection.kind === 'feed'
      ? selection.provider === 'alpinecanadalive'
        ? t.sourceAcaLive
        : selection.provider === 'vola_ussa'
        ? t.sourceVolaUssa
        : selection.provider === 'fis_live'
        ? t.sourceFisLive
        : t.sourceLiveTiming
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
          date:
            formatDateIso(liveData?.race.race_date ?? liveData?.race.start_time) ||
            null,
          label: raceTitle,
        }),
    };
  }

  const leaderDisplay =
    liveData?.leader_time_display ?? fisData?.leader_time_display ?? '—';
  const effectiveLeaderDisplay =
    run1Doubled && doubledLeaderDisplay ? doubledLeaderDisplay : leaderDisplay;
  const canToggleRun1Doubled =
    (liveData?.num_runs ?? 2) >= 2 &&
    normalizedRacers.some((r) => r.r1Ms !== null && r.r1Ms > 0);
  const maxPoints = liveData?.race.max_points ?? null;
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

  const handlePinClub = useCallback(
    (club: string) => {
      const clean = club.trim();
      if (!clean) return;
      addTeamRoster({
        name: clean,
        fisCodes: [],
        clubMatch: clean,
      });
    },
    [addTeamRoster]
  );

  const handleSendToSandbox = () => {
    const rows = buildSandboxRows(normalizedRacers);
    if (rows.length === 0) return;
    sendFieldToPenaltySandbox({
      discipline: disciplineForCalc,
      gender: genderForCalc,
      category: displayedCategory,
      season: displayedSeason,
      rows,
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

  const flip30Racers: LiveRacerRow[] = useMemo(() => {
    if (subTab !== 'THREATS') return [];
    if (liveData) return liveData.racers;
    return normalizedRacers.map((r) => ({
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
  }, [subTab, liveData, normalizedRacers]);

  return (
    <section className="hub-panel hub-race-panel" aria-label={t.telemetryAria}>
      <RaceHeaderBar
        locale={locale}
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
        leaderDisplay={effectiveLeaderDisplay}
        disciplineForCalc={disciplineForCalc}
        canSendToSandbox={!isProvincial && normalizedRacers.length > 0}
        showRuleControls={hasFisRules}
        pdfReports={safePdfReports}
        reportsOpen={reportsOpen}
        copiedLink={copiedLink}
        isOfflineArchived={isOfflineArchived}
        isFinalizedDb={isFinalizedDb}
        cacheOrigin={raceCacheOrigin}
        cachedAt={raceCachedAt}
        run1Doubled={run1Doubled}
        doubledLeaderDisplay={doubledLeaderDisplay}
        polling={polling}
        loading={loading}
        onBackToLive={onBackToLive}
        onOpenTargetCalc={onOpenTargetCalc}
        onSendToSandbox={handleSendToSandbox}
        onToggleReports={handleToggleReports}
        onCloseReports={handleCloseReports}
        onCopyLink={handleCopyLinkCb}
        onTogglePolling={handleTogglePolling}
        onManualRefresh={handleManualRefresh}
        onSeasonChange={handleSeasonSelect}
        onCategoryChange={handleCategorySelect}
      />

      {!isNotCovered && (
        <RaceTelemetryRibbon
          locale={locale}
          t={t}
          displayPenaltyValue={displayPenaltyValue}
          leaderDisplay={effectiveLeaderDisplay}
          fValue={fValue}
          maxPoints={maxPoints}
          penalty={penalty}
          fisData={fisData}
          statusToneClass={statusToneClass}
          run1Doubled={run1Doubled}
        />
      )}

      {!isNotCovered && run1Doubled && canToggleRun1Doubled && (
        <div className="hub-run1-doubled-banner" role="status">
          <span>{fullCopy.run1Doubled.banner}</span>
          <button
            type="button"
            className="hub-btn hub-btn-sm hub-btn-secondary"
            onClick={toggleRun1Doubled}
          >
            {fullCopy.run1Doubled.clearBtn}
          </button>
        </div>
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
            locale={locale}
            t={t}
            onCourseItems={onCourseItems}
            myWatchlistRacers={myWatchlistRacers}
            hasPinnedTokens={pinnedTokens.length > 0}
            myFisCode={myFisCode}
            selectedRacerKey={selectedRacerKey}
            timeMode={timeMode}
            matchedRosterNamesByKey={matchedRosterNamesByKey}
            doubledEstimates={doubledEstimates}
            onSelectRacer={setSelectedRacerKey}
            onClearPins={clearPinnedTokens}
          />

          <RaceTimingSheet
            locale={locale}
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
            leaderDisplay={effectiveLeaderDisplay}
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
            pinnedOnly={racePinnedOnly}
            run1Doubled={run1Doubled}
            canToggleRun1Doubled={canToggleRun1Doubled}
            matchedRosterNamesByKey={matchedRosterNamesByKey}
            doubledEstimates={doubledEstimates}
            virtualListRef={virtualListRef}
            searchInputRef={searchInputRef}
            onSearchChange={setSearch}
            onStatusFilterChange={(st) => {
              void (async () => {
                await yieldAfterPaint();
                startTransition(() => setStatusFilter(st));
              })();
            }}
            onToggleSort={(k) => {
              void (async () => {
                await yieldAfterPaint();
                startTransition(() => toggleRaceSort(k));
              })();
            }}
            onTimeModeChange={setTimeMode}
            onToggleMobileFilters={() => setMobileFiltersOpen((v) => !v)}
            onTogglePinnedOnly={() => {
              void (async () => {
                await yieldAfterPaint();
                startTransition(() => setRacePinnedOnly(!racePinnedOnly));
              })();
            }}
            onToggleRun1Doubled={() => {
              void (async () => {
                await yieldAfterPaint();
                startTransition(() => toggleRun1Doubled());
              })();
            }}
            onPinClub={handlePinClub}
            onSeasonChange={handleSeasonSelect}
            onCategoryChange={handleCategorySelect}
            onResetRules={handleResetRules}
            onSelectRow={handleSelectRow}
            onCloseSelected={handleCloseSelected}
            onTogglePin={togglePinnedToken}
            onOpenTargetCalc={onOpenTargetCalc}
            onLookupAthlete={onLookupAthlete}
          />
        </>
      )}
    </section>
  );
});
