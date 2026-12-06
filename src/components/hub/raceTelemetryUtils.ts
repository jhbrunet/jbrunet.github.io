import type { Locale } from '@/data/runStore';
import { formatMsClient, parseTimeToMsClient } from '@/lib/fisMathClient';
import type { HUB_COPY } from './hubCopy';
import type {
  ManualCompetitorRow,
  RaceSortKey,
  SortDir,
} from './hubStore';
import type {
  FisRaceResponse,
  LiveRaceResponse,
  LiveRacerRow,
  PdfReportRef,
} from './types';

export type RankDeltaSource = 'bib' | 'r1';

export interface NormalizedRacer {
  rowKey: string;
  pinToken: string;
  rank: number | null;
  displayRank: number | null;
  r1Rank: number | null;
  rankDelta: number | null;
  rankDeltaSource: RankDeltaSource | null;
  rankDeltaBaseline: number | null;
  bib: number | null;
  name: string;
  nation: string;
  club: string;
  fisCode: string | null;
  startPts: number | null;
  expPts: number | null;
  ptsDelta: number | null;
  pts2027: number | null;
  racePts: number | null;
  r1Display: string;
  r1Ms: number | null;
  r2Display: string;
  r2Ms: number | null;
  r3Display: string;
  totalDisplay: string;
  totalMs: number | null;
  diffDisplay: string;
  diffMs: number | null;
  status: string;
  isOnCourse: boolean;
  elapsedLiveMs: number | null;
  isDnfDnsDsq: boolean;
  intermediates: Array<[string, number]>;
  speeds: Array<[string, string]>;
  signature: string;
}

export interface ActiveOnCourseItem {
  racer: NormalizedRacer;
  liveElapsedMs: number | null;
  latestSplit: [string, number] | null;
}

const EXCLUDED_R1_RANK_STATUSES = new Set([
  'DNF1',
  'DNS1',
  'DSQ1',
  'DNF',
  'DNS',
  'DSQ',
  'DNQ',
  'NPS',
  'HIDDEN',
  'NOT_STARTED',
  'NO_TIME',
]);

/**
 * Detect standard century/thousand bib block offsets (e.g. Women wearing 101..171
 * or NASTAR 1001..1402) so bib-to-rank movement reflects true start position
 * without altering standard 1..N race bibs.
 */
export function computeBibOffset(
  racers: ReadonlyArray<{ bib: number | null }>
): number {
  let minBib = Infinity;
  for (const r of racers) {
    if (r.bib !== null && r.bib > 0 && r.bib < minBib) {
      minBib = r.bib;
    }
  }
  if (!Number.isFinite(minBib) || minBib < 100) return 0;
  if (minBib % 100 === 0) return minBib - 1;
  return Math.floor((minBib - 1) / 100) * 100;
}

export interface RankProgressionOptions {
  isRestrictedHht: boolean;
  numRunsHint: number | null;
}

/**
 * Attach Run 1 ranks, displayRank, and rankDelta (positions gained/lost vs bib on
 * first run or vs Run 1 position after Run 2/3) across the full race field.
 * Always called before filtering/sorting so search/filters never skew ranks.
 */
export function attachRankProgression(
  racers: NormalizedRacer[],
  options: RankProgressionOptions
): NormalizedRacer[] {
  if (racers.length === 0) return racers;

  if (options.isRestrictedHht) {
    return racers.map((r) => ({
      ...r,
      displayRank: null,
      r1Rank: null,
      rankDelta: null,
      rankDeltaSource: null,
      rankDeltaBaseline: null,
    }));
  }

  // Standard competition ranking (1, 2, 2, 4) across all valid Run 1 finishers,
  // including racers who later DNF2/DNS2/DSQ2/DNQ2 after posting a legal Run 1 time.
  const r1Eligible = racers
    .filter(
      (r) =>
        r.r1Ms !== null &&
        r.r1Ms > 0 &&
        !EXCLUDED_R1_RANK_STATUSES.has(r.status)
    )
    .sort(
      (a, b) =>
        (a.r1Ms ?? Infinity) - (b.r1Ms ?? Infinity) ||
        (a.bib ?? 999999) - (b.bib ?? 999999)
    );

  const r1RankByKey = new Map<string, number>();
  let prevR1Ms: number | null = null;
  let curR1Rank = 0;
  for (let i = 0; i < r1Eligible.length; i++) {
    const item = r1Eligible[i];
    if (item.r1Ms !== prevR1Ms) {
      curR1Rank = i + 1;
      prevR1Ms = item.r1Ms;
    }
    r1RankByKey.set(item.rowKey, curR1Rank);
  }

  const hasAnyFinalRank = racers.some((r) => r.rank !== null);
  const hasAnyR2Ms = racers.some((r) => r.r2Ms !== null && r.r2Ms > 0);
  const isMultiRunRace =
    options.numRunsHint !== null ? options.numRunsHint >= 2 : hasAnyR2Ms;
  const isRun1StandingsPhase =
    !hasAnyFinalRank && !hasAnyR2Ms && r1RankByKey.size > 0;
  const bibOffset = computeBibOffset(racers);

  return racers.map((r) => {
    const r1Rank = r1RankByKey.get(r.rowKey) ?? null;

    if (r.rank !== null) {
      if (isMultiRunRace) {
        if (r1Rank !== null) {
          return {
            ...r,
            displayRank: r.rank,
            r1Rank,
            rankDelta: r1Rank - r.rank,
            rankDeltaSource: 'r1' as const,
            rankDeltaBaseline: r1Rank,
          };
        }
        return {
          ...r,
          displayRank: r.rank,
          r1Rank: null,
          rankDelta: null,
          rankDeltaSource: null,
          rankDeltaBaseline: null,
        };
      }

      if (r.bib !== null && r.bib > 0) {
        const effectiveBib = r.bib - bibOffset;
        return {
          ...r,
          displayRank: r.rank,
          r1Rank,
          rankDelta: effectiveBib - r.rank,
          rankDeltaSource: 'bib' as const,
          rankDeltaBaseline: r.bib,
        };
      }

      return {
        ...r,
        displayRank: r.rank,
        r1Rank,
        rankDelta: null,
        rankDeltaSource: null,
        rankDeltaBaseline: null,
      };
    }

    if (
      isRun1StandingsPhase &&
      (r.status === 'RUN1_FINISHED' || r.status === 'PENDING_R2') &&
      r1Rank !== null
    ) {
      if (r.bib !== null && r.bib > 0) {
        const effectiveBib = r.bib - bibOffset;
        return {
          ...r,
          displayRank: r1Rank,
          r1Rank,
          rankDelta: effectiveBib - r1Rank,
          rankDeltaSource: 'bib' as const,
          rankDeltaBaseline: r.bib,
        };
      }
      return {
        ...r,
        displayRank: r1Rank,
        r1Rank,
        rankDelta: null,
        rankDeltaSource: null,
        rankDeltaBaseline: null,
      };
    }

    return {
      ...r,
      displayRank: null,
      r1Rank,
      rankDelta: null,
      rankDeltaSource: null,
      rankDeltaBaseline: null,
    };
  });
}

export interface SafePdfReport {
  report_id: string;
  label: string;
  url: string;
  is_pdf: boolean;
}

export function isHiddenStatus(status: string): boolean {
  return (status || '').trim().toUpperCase() === 'HIDDEN';
}

export function isNonFinishStatus(status: string): boolean {
  const s = (status || '').trim().toUpperCase();
  return (
    s.startsWith('DNF') ||
    s.startsWith('DNS') ||
    s.startsWith('DSQ') ||
    s.startsWith('DNQ') ||
    s === 'NPS'
  );
}

const GAP_GRADIENT_MIN_MS = 100;
const GAP_GRADIENT_MAX_MS = 2000;
const GAP_GRADIENT_MAX_LEVEL = 20;

/**
 * Map a positive time gap behind the leader (in ms) onto a 0..20 gradient step:
 *   <= 0ms (leader)  -> null (neutral)
 *   1..100ms (+0.10) -> 0  (very light yellow)
 *   100..2000ms      -> smooth linear ramp 0..20
 *   >= 2000ms (2s+)  -> 20 (deep vivid red)
 */
export function getTimeGapLevel(diffMs: number | null): number | null {
  if (diffMs === null || !Number.isFinite(diffMs) || diffMs <= 0) {
    return null;
  }
  if (diffMs <= GAP_GRADIENT_MIN_MS) {
    return 0;
  }
  if (diffMs >= GAP_GRADIENT_MAX_MS) {
    return GAP_GRADIENT_MAX_LEVEL;
  }
  const ratio =
    (diffMs - GAP_GRADIENT_MIN_MS) / (GAP_GRADIENT_MAX_MS - GAP_GRADIENT_MIN_MS);
  return Math.min(
    GAP_GRADIENT_MAX_LEVEL,
    Math.max(0, Math.round(ratio * GAP_GRADIENT_MAX_LEVEL))
  );
}

export function formatRacerStatus(
  status: string,
  statusLabels: (typeof HUB_COPY)[Locale]['race']['statusLabels']
): string {
  const key = (status || '').trim().toUpperCase();
  if (!key) return '—';
  const lookup = statusLabels as Record<string, string>;
  if (lookup[key]) return lookup[key];
  return key.replace(/_/g, ' ');
}

export function formatSyncAge(
  lastSyncAt: number | null,
  nowMs: number,
  copy: (typeof HUB_COPY)[Locale]['race']
): string {
  if (!lastSyncAt) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - lastSyncAt) / 1000));
  if (diffSec < 6) return copy.syncJustNow;
  if (diffSec < 60) {
    return `${copy.syncAgoPrefix} ${diffSec}${copy.syncSecSuffix}`;
  }
  const mins = Math.floor(diffSec / 60);
  return `${copy.syncAgoPrefix} ${mins}${copy.syncMinSuffix}`;
}

export function sanitizePdfReports(
  reports: PdfReportRef[] | undefined | null
): SafePdfReport[] {
  if (!Array.isArray(reports) || reports.length === 0) return [];
  const out: SafePdfReport[] = [];
  for (const rep of reports) {
    if (!rep || typeof rep.url !== 'string') continue;
    const rawUrl = rep.url.trim();
    if (!rawUrl) continue;
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        continue;
      }
      const cleanLabel =
        typeof rep.label === 'string' && rep.label.trim()
          ? rep.label.trim()
          : 'Report';
      out.push({
        report_id: String(rep.report_id ?? out.length),
        label: cleanLabel,
        url: parsed.toString(),
        is_pdf: Boolean(rep.is_pdf),
      });
    } catch {
      // Skip malformed URLs cleanly
    }
  }
  return out;
}

export function normalizeRacers(
  liveData: LiveRaceResponse | null,
  fisData: FisRaceResponse | null
): NormalizedRacer[] {
  if (liveData) {
    if (liveData.hide_times_mode === 2) {
      return [];
    }
    const base = liveData.racers
      .filter((r: LiveRacerRow) => !isHiddenStatus(r.status))
      .map((r: LiveRacerRow, idx: number) => {
        const statusUp = (r.status || '').trim().toUpperCase();
        const rowKey = r.athlete_key || `${r.bib}-${r.fis_code ?? idx}`;
        const pinToken = r.fis_code
          ? `fis:${r.fis_code}`
          : `race:${liveData.lt_id}:bib:${r.bib}`;
        const expPts =
          typeof r.expected_fis_points === 'number' &&
          Number.isFinite(r.expected_fis_points)
            ? r.expected_fis_points
            : null;
        const startPts =
          typeof r.fis_points === 'number' && Number.isFinite(r.fis_points)
            ? r.fis_points
            : null;
        const ptsDelta =
          expPts !== null && startPts !== null
            ? Number((expPts - startPts).toFixed(2))
            : null;
        const effectiveDiffMs =
          r.diff_ms !== null && r.diff_ms !== undefined
            ? r.diff_ms
            : r.total_ms !== null && liveData.leader_time_ms !== null
            ? r.total_ms - liveData.leader_time_ms
            : null;
        const diffDisp =
          effectiveDiffMs !== null
            ? effectiveDiffMs === 0
              ? '0.00'
              : formatMsClient(effectiveDiffMs, true)
            : '';
        const interms = Object.entries(r.intermediates_cs || {}).filter(
          ([, v]) => typeof v === 'number' && Number.isFinite(v)
        );
        const spd = Object.entries(r.speeds || {}).filter(
          ([, v]) => Boolean(v && String(v).trim())
        );
        const sig = `${r.rank}|${r.total_ms}|${r.r1_ms}|${r.r2_ms}|${statusUp}|${expPts}|${r.is_on_course}`;
        return {
          rowKey,
          pinToken,
          rank: r.rank,
          displayRank: r.rank,
          r1Rank: null,
          rankDelta: null,
          rankDeltaSource: null,
          rankDeltaBaseline: null,
          bib: r.bib,
          name: r.name,
          nation: r.nation,
          club: r.club,
          fisCode: r.fis_code,
          startPts,
          expPts,
          ptsDelta,
          pts2027: null,
          racePts: r.race_points,
          r1Display: r.r1_display,
          r1Ms: r.r1_ms,
          r2Display: r.r2_display,
          r2Ms: r.r2_ms,
          r3Display: r.r3_display,
          totalDisplay: r.total_display,
          totalMs: r.total_ms,
          diffDisplay: diffDisp,
          diffMs: effectiveDiffMs,
          status: statusUp,
          isOnCourse: Boolean(r.is_on_course),
          elapsedLiveMs:
            typeof r.elapsed_live_ms === 'number' &&
            Number.isFinite(r.elapsed_live_ms)
              ? r.elapsed_live_ms
              : null,
          isDnfDnsDsq: isNonFinishStatus(statusUp),
          intermediates: interms,
          speeds: spd,
          signature: sig,
        };
      });

    return attachRankProgression(base, {
      isRestrictedHht: liveData.hide_times_mode !== 0,
      numRunsHint:
        typeof liveData.num_runs === 'number' && liveData.num_runs > 0
          ? liveData.num_runs
          : null,
    });
  }

  if (fisData) {
    const base = fisData.results
      .filter((r) => !isHiddenStatus(r.status))
      .map((r, idx) => {
        const statusUp = (r.status || '').trim().toUpperCase();
        const rowKey = `${r.bib ?? idx}-${r.fis_code ?? idx}`;
        const pinToken = r.fis_code
          ? `fis:${r.fis_code}`
          : `fisrace:${fisData.race_id}:bib:${r.bib ?? idx}`;
        const expPts = r.fis_points ?? r.points_2027 ?? null;
        const startPts = r.pre_race_points ?? null;
        const ptsDelta =
          expPts !== null && startPts !== null
            ? Number((expPts - startPts).toFixed(2))
            : null;
        const r1Ms = parseTimeToMsClient(r.r1_display);
        const r2Ms = parseTimeToMsClient(r.r2_display);
        const diffMs =
          r.total_ms !== null && fisData.leader_time_ms !== null
            ? r.total_ms - fisData.leader_time_ms
            : r.diff_display && r.diff_display.trim() === '0.00'
            ? 0
            : parseTimeToMsClient(r.diff_display);
        const sig = `${r.rank}|${r.total_ms}|${statusUp}|${expPts}`;
        return {
          rowKey,
          pinToken,
          rank: r.rank,
          displayRank: r.rank,
          r1Rank: null,
          rankDelta: null,
          rankDeltaSource: null,
          rankDeltaBaseline: null,
          bib: r.bib,
          name: r.name,
          nation: r.nation,
          club: '',
          fisCode: r.fis_code,
          startPts,
          expPts,
          ptsDelta,
          pts2027: r.points_2027,
          racePts: null,
          r1Display: r.r1_display,
          r1Ms,
          r2Display: r.r2_display,
          r2Ms,
          r3Display: r.r3_display,
          totalDisplay: r.total_display,
          totalMs: r.total_ms,
          diffDisplay:
            r.diff_display ||
            (diffMs !== null
              ? diffMs === 0
                ? '0.00'
                : formatMsClient(diffMs, true)
              : ''),
          diffMs,
          status: statusUp,
          isOnCourse: false,
          elapsedLiveMs: null,
          isDnfDnsDsq: isNonFinishStatus(statusUp),
          intermediates: [],
          speeds: [],
          signature: sig,
        };
      });

    return attachRankProgression(base, {
      isRestrictedHht: false,
      numRunsHint: null,
    });
  }

  return [];
}

const CLIENT_ON_COURSE_DEFAULT_MAX_MS: Record<string, number> = {
  SL: 105_000,
  GS: 130_000,
  SG: 150_000,
  DH: 190_000,
  AC: 150_000,
};

const CLIENT_ON_COURSE_HARD_CAP_MS: Record<string, number> = {
  SL: 120_000,
  GS: 150_000,
  SG: 165_000,
  DH: 210_000,
  AC: 165_000,
};

const CLIENT_MAX_CONCURRENT_ON_COURSE: Record<string, number> = {
  SL: 3,
  GS: 3,
  SG: 4,
  DH: 4,
  AC: 3,
};

function computeMedianMs(vals: number[]): number | null {
  if (vals.length === 0) return null;
  const sorted = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return Math.floor((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * Pick ONLY the single latest intermediate split for the racer's active run
 * so on-course chips stay single-line and never bloat with prior-run splits.
 */
export function getLatestActiveSplit(
  racer: NormalizedRacer
): [string, number] | null {
  if (racer.intermediates.length === 0) return null;
  const activePrefix =
    racer.r2Ms !== null && racer.r2Ms > 0
      ? 'i3'
      : racer.r1Ms !== null && racer.r1Ms > 0
      ? 'i2'
      : 'i1';
  const runSplits = racer.intermediates
    .filter(([k]) => k.startsWith(activePrefix))
    .sort(([a], [b]) => a.localeCompare(b));
  if (runSplits.length > 0) {
    return runSplits[runSplits.length - 1];
  }
  return null;
}

export function formatCompactElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins > 0) {
    return `${mins}:${String(secs).padStart(2, '0')}`;
  }
  return `${secs}s`;
}

/**
 * Return actively skiing On-Course racers ordered newest-first, expiring stale
 * entries between polls (or while paused) and bounding simultaneous count to
 * physical alpine limits so lingering racers never clutter the live strip.
 */
export function getActiveOnCourseRacers(
  racers: NormalizedRacer[],
  opts: {
    online: boolean;
    discipline: string;
    lastSyncAt: number | null;
    nowMs: number;
  }
): ActiveOnCourseItem[] {
  if (!opts.online) return [];

  const disc = (opts.discipline || 'GS').trim().toUpperCase();
  const defaultMax = CLIENT_ON_COURSE_DEFAULT_MAX_MS[disc] ?? 130_000;
  const hardCap = CLIENT_ON_COURSE_HARD_CAP_MS[disc] ?? 150_000;
  const maxConcurrent = CLIENT_MAX_CONCURRENT_ON_COURSE[disc] ?? 3;

  const r1Valid = racers
    .map((r) => r.r1Ms)
    .filter((v): v is number => v !== null && v > 0);
  const r2Valid = racers
    .map((r) => r.r2Ms)
    .filter((v): v is number => v !== null && v > 0);
  const medR1 = computeMedianMs(r1Valid);
  const medR2 = computeMedianMs(r2Valid) ?? medR1;

  const maxActiveFor = (r: NormalizedRacer): number => {
    const isRun2 = r.r1Ms !== null && r.r1Ms > 0;
    const ref = isRun2 ? medR2 : medR1;
    if (ref !== null && ref > 0) {
      return Math.min(hardCap, Math.max(Math.round(ref * 1.45), ref + 25_000));
    }
    return defaultMax;
  };

  const ageSinceSyncMs =
    opts.lastSyncAt !== null ? Math.max(0, opts.nowMs - opts.lastSyncAt) : 0;

  const active: ActiveOnCourseItem[] = [];
  for (const r of racers) {
    if (!r.isOnCourse) continue;
    const liveElapsedMs =
      r.elapsedLiveMs !== null ? r.elapsedLiveMs + ageSinceSyncMs : null;
    if (liveElapsedMs !== null && liveElapsedMs > maxActiveFor(r)) {
      continue;
    }
    active.push({
      racer: r,
      liveElapsedMs,
      latestSplit: getLatestActiveSplit(r),
    });
  }

  active.sort((a, b) => {
    if (a.liveElapsedMs !== null && b.liveElapsedMs !== null) {
      if (a.liveElapsedMs !== b.liveElapsedMs) {
        return a.liveElapsedMs - b.liveElapsedMs;
      }
    } else if (a.liveElapsedMs !== null) {
      return -1;
    } else if (b.liveElapsedMs !== null) {
      return 1;
    }
    return (a.racer.bib ?? 9999) - (b.racer.bib ?? 9999);
  });

  return active.slice(0, maxConcurrent);
}

/**
 * Backend-faithful live race hierarchy tier for default RK sort:
 * 0: QLF with rank
 * 1: ON_COURSE
 * 2: RUN1_FINISHED (or hHT=1 unranked finisher with valid r1Ms)
 * 3: PENDING_R2 / PENDING_R3
 * 4: NOT_STARTED / NO_TIME
 * 5: DNQ / DNQ2 / DNF* / DNS* / DSQ* / NPS
 */
function getLiveOrderTier(r: NormalizedRacer): number {
  if (r.status === 'QLF' && r.rank !== null) return 0;
  if (r.isOnCourse || r.status === 'ON_COURSE') return 1;
  if (r.status === 'RUN1_FINISHED') return 2;
  if (r.status === 'PENDING_R2' || r.status === 'PENDING_R3') return 3;
  if (r.status === 'NOT_STARTED' || r.status === 'NO_TIME') return 4;
  if (r.isDnfDnsDsq) return 5;
  if (r.r1Ms !== null && r.r1Ms > 0) return 2;
  return 4;
}

export function sortNormalizedRacers(
  racers: NormalizedRacer[],
  sortKey: RaceSortKey,
  sortDir: SortDir
): NormalizedRacer[] {
  const dir = sortDir === 'asc' ? 1 : -1;

  const numCmp = (a: number | null, b: number | null): number => {
    if (a === null && b === null) return 0;
    if (a === null) return 1;
    if (b === null) return -1;
    return (a - b) * dir;
  };

  return [...racers].sort((a, b) => {
    if (sortKey === 'rank') {
      const tierA = getLiveOrderTier(a);
      const tierB = getLiveOrderTier(b);
      if (tierA !== tierB) return tierA - tierB;

      if (tierA === 0) {
        const rCmp = numCmp(a.rank, b.rank);
        if (rCmp !== 0) return rCmp;
        return (a.bib ?? 9999) - (b.bib ?? 9999);
      }

      if (tierA === 1) {
        const elCmp = numCmp(a.elapsedLiveMs, b.elapsedLiveMs);
        if (elCmp !== 0) return elCmp;
        return (a.bib ?? 9999) - (b.bib ?? 9999);
      }

      if (tierA === 2 || tierA === 3) {
        const r1Cmp = numCmp(a.r1Ms, b.r1Ms);
        if (r1Cmp !== 0) return r1Cmp;
        return (a.bib ?? 9999) - (b.bib ?? 9999);
      }

      return (a.bib ?? 9999) - (b.bib ?? 9999);
    }

    if (sortKey === 'bib') return numCmp(a.bib, b.bib);
    if (sortKey === 'r1') return numCmp(a.r1Ms, b.r1Ms) || (a.bib ?? 9999) - (b.bib ?? 9999);
    if (sortKey === 'r2') return numCmp(a.r2Ms, b.r2Ms) || (a.bib ?? 9999) - (b.bib ?? 9999);
    if (sortKey === 'start_pts') return numCmp(a.startPts, b.startPts) || (a.bib ?? 9999) - (b.bib ?? 9999);
    if (sortKey === 'exp_pts') return numCmp(a.expPts, b.expPts) || (a.bib ?? 9999) - (b.bib ?? 9999);
    return 0;
  });
}

/**
 * Convert live/archive racers into valid Manual Penalty Sandbox rows.
 * Never exports HIDDEN rows or maps unstarted, Run-1-only, DNQ, or NPS entries to QLF with blank times.
 */
export function buildSandboxRows(
  racers: NormalizedRacer[]
): ManualCompetitorRow[] {
  const out: ManualCompetitorRow[] = [];

  for (let i = 0; i < racers.length && out.length < 15; i++) {
    const r = racers[i];
    const up = (r.status || '').trim().toUpperCase();
    if (
      !up ||
      up === 'HIDDEN' ||
      up === 'NOT_STARTED' ||
      up === 'NO_TIME' ||
      up === 'ON_COURSE' ||
      up === 'RUN1_FINISHED' ||
      up === 'PENDING_R2' ||
      up === 'PENDING_R3' ||
      up.startsWith('DNQ') ||
      up === 'NPS'
    ) {
      continue;
    }

    if (up === 'QLF') {
      const timeVal = (r.totalDisplay || r.r1Display || '').trim();
      if (!timeVal) continue;
      out.push({
        bib: String(r.bib ?? out.length + 1),
        name: r.name,
        list_points: r.startPts !== null ? r.startPts.toFixed(2) : '',
        time_display: timeVal,
        status: 'QLF',
      });
      continue;
    }

    let sandboxStatus: string | null = null;
    if (up.startsWith('DNS')) sandboxStatus = 'DNS';
    else if (up === 'DNF2' || up === 'DNF3') sandboxStatus = 'DNF2';
    else if (up.startsWith('DNF')) sandboxStatus = 'DNF1';
    else if (up.startsWith('DSQ')) sandboxStatus = 'DSQ';

    if (!sandboxStatus) continue;

    out.push({
      bib: String(r.bib ?? out.length + 1),
      name: r.name,
      list_points: r.startPts !== null ? r.startPts.toFixed(2) : '',
      time_display: '',
      status: sandboxStatus,
    });
  }

  return out;
}

export function getLiveRacerKey(r: LiveRacerRow, fallbackIdx = 0): string {
  if (r.athlete_key && r.athlete_key.trim()) return r.athlete_key;
  if (r.bib > 0) return `bib:${r.bib}`;
  if (r.fis_code) return `fis:${r.fis_code}`;
  return `name:${r.name || fallbackIdx}`;
}

export interface MergedLiveRaceResult {
  merged: LiveRaceResponse;
  needsFullResync: boolean;
}

/**
 * Pure incremental delta merger for compact DB-backed live race responses.
 * - delta_mode === 'not_modified': keeps prev.racers reference intact (zero table work)
 * - delta_mode === 'patch': merges updated_racers, applies derived_patches onto finished
 *   athletes, deletes removed_keys, and verifies total_athletes invariant (self-healing)
 * - delta_mode === 'full' or legacy response: uses incoming full snapshot directly
 */
export function mergeLiveRaceResponse(
  prev: LiveRaceResponse | null,
  incoming: LiveRaceResponse
): MergedLiveRaceResult {
  const mode = incoming.sync?.delta_mode ?? 'full';
  const sameRace =
    prev !== null &&
    prev.lt_id === incoming.lt_id &&
    prev.source_type === incoming.source_type;

  if (!incoming.sync || mode === 'full') {
    const cleanFull: LiveRaceResponse = {
      ...incoming,
      updated_racers: null,
      derived_patches: null,
      removed_keys: null,
    };
    return { merged: cleanFull, needsFullResync: false };
  }

  if (!sameRace || !prev) {
    return { merged: incoming, needsFullResync: true };
  }

  if (
    prev.sync?.db_epoch &&
    incoming.sync.db_epoch &&
    prev.sync.db_epoch !== incoming.sync.db_epoch
  ) {
    return { merged: prev, needsFullResync: true };
  }

  if (mode === 'not_modified') {
    return {
      merged: {
        ...prev,
        server_stamp: incoming.server_stamp,
        requested_m: incoming.requested_m,
        online: incoming.online,
        is_delta: incoming.is_delta,
        refresh_seconds: incoming.refresh_seconds,
        sync: incoming.sync,
        racers: prev.racers,
        updated_racers: null,
        derived_patches: null,
        removed_keys: null,
      },
      needsFullResync: false,
    };
  }

  if (mode === 'patch') {
    const byKey = new Map<string, LiveRacerRow>();
    prev.racers.forEach((row, idx) => {
      byKey.set(getLiveRacerKey(row, idx), row);
    });

    for (const removedKey of incoming.removed_keys ?? []) {
      byKey.delete(removedKey);
    }

    (incoming.updated_racers ?? []).forEach((row, idx) => {
      byKey.set(getLiveRacerKey(row, idx), row);
    });

    for (const patch of incoming.derived_patches ?? []) {
      const targetKey = byKey.has(patch.athlete_key)
        ? patch.athlete_key
        : patch.bib > 0 && byKey.has(`bib:${patch.bib}`)
        ? `bib:${patch.bib}`
        : null;
      if (!targetKey) continue;
      const cur = byKey.get(targetKey);
      if (!cur) continue;
      byKey.set(targetKey, {
        ...cur,
        rank: patch.rank,
        diff_ms: patch.diff_ms,
        race_points: patch.race_points,
        expected_fis_points: patch.expected_fis_points,
      });
    }

    const mergedRacers = Array.from(byKey.values());
    const expectedTotal = incoming.sync.total_athletes;
    const countMismatch =
      typeof expectedTotal === 'number' &&
      expectedTotal >= 0 &&
      mergedRacers.length !== expectedTotal;

    return {
      merged: {
        ...incoming,
        racers: mergedRacers,
        updated_racers: null,
        derived_patches: null,
        removed_keys: null,
      },
      needsFullResync: countMismatch,
    };
  }

  return { merged: incoming, needsFullResync: false };
}

export function formatAdaptivePollLabel(
  liveData: LiveRaceResponse | null,
  polling: boolean,
  copy: (typeof HUB_COPY)[Locale]['race']
): string {
  if (!polling) return copy.pollOff;
  const sync = liveData?.sync;
  if (!sync) return copy.pollOn;
  if (sync.lifecycle === 'POST_RACE_SETTLING') return copy.pollSettling;
  if (sync.lifecycle === 'INTERMISSION' || sync.lifecycle === 'PRE_RACE') {
    return copy.pollStandby;
  }
  const ms = sync.recommended_poll_ms;
  if (typeof ms === 'number' && ms > 0) {
    const secs = Math.max(2, Math.round(ms / 1000));
    return `${copy.pollLivePrefix} ${secs}S`;
  }
  return copy.pollOn;
}

export interface SyncStatusPill {
  label: string;
  tone: 'neutral' | 'archive' | 'warning';
}

export function formatSyncStatusPill(
  liveData: LiveRaceResponse | null,
  copy: (typeof HUB_COPY)[Locale]['race']
): SyncStatusPill | null {
  const sync = liveData?.sync;
  if (!sync) return null;
  if (sync.rate_guarded) {
    return { label: copy.rateGuardedPill, tone: 'warning' };
  }
  if (sync.is_finalized && !liveData.online) {
    return { label: copy.dbArchivePill, tone: 'archive' };
  }
  if (sync.total_athletes > 0 && sync.finished_athletes > 0) {
    return {
      label: `${copy.dbRoutedPrefix} ${sync.finished_athletes}/${sync.total_athletes} ${copy.dbRoutedSuffix}`,
      tone: 'neutral',
    };
  }
  return null;
}

