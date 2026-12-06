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

export interface NormalizedRacer {
  rowKey: string;
  pinToken: string;
  rank: number | null;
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
  isDnfDnsDsq: boolean;
  intermediates: Array<[string, number]>;
  speeds: Array<[string, string]>;
  signature: string;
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
    return liveData.racers
      .filter((r: LiveRacerRow) => !isHiddenStatus(r.status))
      .map((r: LiveRacerRow, idx: number) => {
        const statusUp = (r.status || '').trim().toUpperCase();
        const rowKey = `${r.bib}-${r.fis_code ?? idx}`;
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
          isDnfDnsDsq: isNonFinishStatus(statusUp),
          intermediates: interms,
          speeds: spd,
          signature: sig,
        };
      });
  }

  if (fisData) {
    return fisData.results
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
          isDnfDnsDsq: isNonFinishStatus(statusUp),
          intermediates: [],
          speeds: [],
          signature: sig,
        };
      });
  }

  return [];
}

/**
 * Backend-faithful live race hierarchy tier for default RK sort:
 * 0: QLF with rank
 * 1: ON_COURSE
 * 2: RUN1_FINISHED (or hHT=1 unranked finisher with valid r1Ms)
 * 3: PENDING_R2 / PENDING_R3
 * 4: NOT_STARTED
 * 5: DNQ / DNQ2 / DNF* / DNS* / DSQ* / NPS
 */
function getLiveOrderTier(r: NormalizedRacer): number {
  if (r.status === 'QLF' && r.rank !== null) return 0;
  if (r.isOnCourse || r.status === 'ON_COURSE') return 1;
  if (r.status === 'RUN1_FINISHED') return 2;
  if (r.status === 'PENDING_R2' || r.status === 'PENDING_R3') return 3;
  if (r.status === 'NOT_STARTED') return 4;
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
