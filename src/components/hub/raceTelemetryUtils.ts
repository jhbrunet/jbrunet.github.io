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
  RaceSummary,
} from './types';

// Exact 29 official FIS Alpine scoring categories from AL2027cat.csv
export const FIS_POINTS_CATEGORIES = new Set([
  'OWG', 'WSC', 'WC', 'COM', 'WQUA',
  'ANC', 'EC', 'ECOM', 'EQUA', 'FEC', 'NAC', 'SAC', 'UVS', 'WJC',
  'NC',
  'AWG', 'CISM', 'CORP', 'EYOF', 'FIS', 'FQUA', 'JUN', 'NJC', 'NJR', 'UNI', 'YOG', 'CIT', 'CITWC',
  'ENL',
]);

// Categories that never award FIS Alpine points
export const NON_FIS_POINTS_CATEGORIES = new Set([
  'CHI', 'CHL', 'TRA', 'EXI', 'DAR', 'PAR', 'PARA', 'WPAS', 'NGP',
  'MAS', 'FMC', 'MASTER', 'MASTERS', 'FISI',
  'NAT', 'USSA', 'USSS', 'ACA', 'CLUB', 'NASTAR', 'YSL',
]);

const NON_FIS_YOUTH_RE =
  /\b(?:u-?(?:16|15|14|13|12|11|10|9|8|7|6)|under[- ]?(?:16|15|14|13|12|11|10|8)|children(?:'?s)?|kinder(?:\s*kombi)?|kombi|ysl|ragazzi|ragazze|allievi|allieve|cuccioli|super\s*baby|pulcini|benjamins?|minimes?|poussins?|microbs?|sch[üu]ler|parents?\s*[-/&]?\s*enfants?|whistler\s+cup)\b|\(\s*baby\s*\)|\bcat\.?\s*baby\b|\bbaby\s+(?:sprint|cup|sl|gs|m|f|u\d+)\b/i;
const NON_FIS_MASTERS_RE = /\b(?:masters?|fmc)\b/i;
const NON_FIS_PARA_RE = /\b(?:para(?:lympic|[- ]?alpine)?|wpas|ipc|adaptive|disabled\s+athletes?)\b/i;
const NON_FIS_MISC_RE =
  /\b(?:official\s+training|(?:dh|downhill|sg|super[- ]?g)\s+training|training\s+run|exhibition|non[- ]?scored|high\s*school|middle\s*school|varsity|junior\s*varsity|jv|nastar|fun\s*race|town\s*series|banked\s+slalom|snowboard|amicale)\b/i;
const USSS_MASTERS_CODE_RE = /^M\d{3,}$/i;
const USSS_PARA_CODE_RE = /^P\d{3,}$/i;

/**
 * Return true iff the race is a FIS points-scoring Alpine race (WC, OWG, WSC, EC, NAC, NC, FIS, NJR, CIT, ENL, etc.).
 * Strictly excludes U16 and under (CHI, Whistler Cup, U16/U14/U12/U10/U8, Ragazzi/Allievi/Cuccioli),
 * Masters (MAS, FMC, Masters), Training (TRA), Exhibition (EXI), Para (DAR/WPAS), Club2020 (C2), NASTAR (N), and FISI.
 */
export function isFisPointsRace(race: RaceSummary): boolean {
  if (typeof race.is_fis_points_race === 'boolean') {
    return race.is_fis_points_race;
  }

  const sourceType = (race.source_type || '').trim().toUpperCase();
  if (sourceType === 'C2' || sourceType === 'N') {
    return false;
  }

  const rawCat = (race.fis_category || '').trim().toUpperCase();
  if (rawCat && NON_FIS_POINTS_CATEGORIES.has(rawCat)) {
    return false;
  }

  const name = race.name || '';
  const discipline = race.discipline || '';
  const gender = race.gender || '';
  const natCodex = (race.national_codex || '').trim().toUpperCase();
  const text = `${name} ${discipline}`;

  if (NON_FIS_YOUTH_RE.test(text) || NON_FIS_YOUTH_RE.test(gender)) return false;
  if (NON_FIS_MASTERS_RE.test(text) || NON_FIS_MASTERS_RE.test(gender)) return false;
  if (natCodex && USSS_MASTERS_CODE_RE.test(natCodex)) return false;
  if (NON_FIS_PARA_RE.test(text) || NON_FIS_PARA_RE.test(gender)) return false;
  if (natCodex && USSS_PARA_CODE_RE.test(natCodex)) return false;
  if (NON_FIS_MISC_RE.test(text) || discipline.toLowerCase().includes('training')) return false;

  const hasFisId = Boolean(race.fis_codex || race.fis_race_id || race.fis_live_codex);

  if (sourceType === 'FIS_LIVE' || sourceType === 'FIS_CALENDAR') {
    if (rawCat) return FIS_POINTS_CATEGORIES.has(rawCat);
    return hasFisId || race.event_id !== null;
  }

  if (sourceType === 'ACA_LIVE' || sourceType === 'VOLA_USSA') {
    if (rawCat) return FIS_POINTS_CATEGORIES.has(rawCat);
    return hasFisId;
  }

  if (!hasFisId) return false;
  if (rawCat) return FIS_POINTS_CATEGORIES.has(rawCat);
  return true;
}

export type RankDeltaSource = 'bib' | 'r1';

export type RunPhaseTone =
  | 'is-live'
  | 'is-intermission'
  | 'is-positive'
  | 'is-danger'
  | 'is-warning'
  | 'is-neutral';

const MONTH_INDEX_MAP: Record<string, string> = {
  JAN: '01',
  FEB: '02',
  MAR: '03',
  APR: '04',
  MAY: '05',
  JUN: '06',
  JUL: '07',
  AUG: '08',
  SEP: '09',
  OCT: '10',
  NOV: '11',
  DEC: '12',
};

/**
 * Normalize upstream live-timing backticks (`) to standard apostrophes (') across
 * all rendered event titles, resort names, athlete names, and clubs.
 */
export function normalizeRaceText(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw.replace(/`/g, "'").trim();
}

/**
 * Normalize any upstream date string (YYYY-MM-DD, DD-MM-YYYY, M/D/YYYY, DD Mon YYYY)
 * into strict YYYY-MM-DD so every date across /hub renders consistently.
 */
export function formatDateIso(raw: string | null | undefined): string {
  const s = (raw || '').trim();
  if (!s) return '';

  const isoMatch = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  // DD-MM-YYYY or DD.MM.YYYY (FIS athlete biography & European portals)
  const dmyMatch = s.match(/^(\d{1,2})[-.](\d{1,2})[-.](\d{4})/);
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, '0');
    const mm = dmyMatch[2].padStart(2, '0');
    const yyyy = dmyMatch[3];
    return `${yyyy}-${mm}-${dd}`;
  }

  // US M/D/YYYY (legacy live-timing.com)
  const usMatch = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (usMatch) {
    const mm = usMatch[1].padStart(2, '0');
    const dd = usMatch[2].padStart(2, '0');
    const yyyy = usMatch[3];
    return `${yyyy}-${mm}-${dd}`;
  }

  // DD Mon YYYY (FIS calendar / results header)
  const monMatch = s.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})/);
  if (monMatch) {
    const dd = monMatch[1].padStart(2, '0');
    const mm = MONTH_INDEX_MAP[monMatch[2].toUpperCase()];
    if (mm) return `${monMatch[3]}-${mm}-${dd}`;
  }

  return s;
}

/**
 * Format race date + optional 24h clock time consistently as `YYYY-MM-DD` or `YYYY-MM-DD HH:mm`.
 */
export function formatDateTimeIso(
  raceDate?: string | null,
  startTime?: string | null
): string {
  const rawStart = (startTime || '').trim();
  const isoDate = formatDateIso(raceDate) || formatDateIso(rawStart);

  // Extract 24h HH:mm or convert 12h h:mm AM/PM
  let clock = '';
  const ampmMatch = rawStart.match(/(\d{1,2}):(\d{2})\s*(AM|PM)\b/i);
  if (ampmMatch) {
    let hh = Number(ampmMatch[1]);
    const mm = ampmMatch[2];
    const ap = ampmMatch[3].toUpperCase();
    if (ap === 'PM' && hh < 12) hh += 12;
    if (ap === 'AM' && hh === 12) hh = 0;
    clock = `${String(hh).padStart(2, '0')}:${mm}`;
  } else {
    const hhmmMatch = rawStart.match(/(?:^|\s|T)(\d{2}):(\d{2})(?::\d{2})?(?:\s|$)/);
    if (hhmmMatch) {
      clock = `${hhmmMatch[1]}:${hhmmMatch[2]}`;
    }
  }

  if (isoDate && clock) return `${isoDate} ${clock}`;
  if (isoDate) return isoDate;
  return clock;
}

export function formatRunPhase(
  phase: string | null | undefined,
  phasesCopy: (typeof HUB_COPY)[Locale]['race']['phases']
): { label: string; tone: RunPhaseTone } | null {
  const key = (phase || '').trim().toUpperCase();
  if (!key) return null;
  if (key === 'RUN_1') return { label: phasesCopy.RUN_1, tone: 'is-live' };
  if (key === 'BETWEEN_RUNS') {
    return { label: phasesCopy.BETWEEN_RUNS, tone: 'is-intermission' };
  }
  if (key === 'RUN_2') return { label: phasesCopy.RUN_2, tone: 'is-live' };
  if (key === 'RUN_3') return { label: phasesCopy.RUN_3, tone: 'is-live' };
  if (key === 'START_LIST') {
    return { label: phasesCopy.START_LIST, tone: 'is-positive' };
  }
  if (key === 'OFFICIAL') {
    return { label: phasesCopy.OFFICIAL, tone: 'is-neutral' };
  }
  if (key === 'SCHEDULED') {
    return { label: phasesCopy.SCHEDULED, tone: 'is-warning' };
  }
  if (key === 'CANCELLED') {
    return { label: phasesCopy.CANCELLED, tone: 'is-danger' };
  }
  return null;
}

const NON_ACTIVE_RUN_DISPLAY = new Set([
  '',
  'DNS',
  'DNS1',
  'DNS2',
  'DNS3',
  'DNQ',
  'DNQ2',
  'NPS',
  '-',
]);

/**
 * Reconcile backend `run_phase` with actual live racer telemetry so an ongoing
 * Run 2 or Run 3 can never remain stuck displaying "RUN 1" or "BETWEEN RUNS"
 * after incremental polls or cache hydration.
 */
export function resolveEffectiveRunPhase(
  liveData: LiveRaceResponse | null
): string | null {
  if (!liveData) return null;
  const rawPhase = (liveData.run_phase || '').trim().toUpperCase();
  if (rawPhase === 'OFFICIAL' || rawPhase === 'CANCELLED') {
    return rawPhase;
  }

  const numRuns = liveData.num_runs || 2;
  let hasR3Active = false;
  let hasR2Active = false;

  for (const r of liveData.racers) {
    const st = (r.status || '').trim().toUpperCase();
    const r2Disp = (r.r2_display || '').trim().toUpperCase();
    const r3Disp = (r.r3_display || '').trim().toUpperCase();
    const interKeys = r.intermediates_cs ? Object.keys(r.intermediates_cs) : [];
    const speedKeys = r.speeds ? Object.keys(r.speeds) : [];
    const hasR2Split =
      interKeys.some((k) => k.startsWith('i2')) ||
      speedKeys.some((k) => k.startsWith('sp2'));
    const hasR3Split =
      interKeys.some((k) => k.startsWith('i3')) ||
      speedKeys.some((k) => k.startsWith('sp3'));

    if (
      (r.is_on_course && r.r2_ms !== null && r.r2_ms > 0) ||
      (r.r3_ms !== null && r.r3_ms > 0) ||
      st === 'DNF3' ||
      st === 'DSQ3' ||
      (!NON_ACTIVE_RUN_DISPLAY.has(r3Disp) &&
        (r3Disp !== 'ON COURSE' || r.is_on_course)) ||
      hasR3Split
    ) {
      hasR3Active = true;
    }

    if (
      (r.is_on_course && r.r1_ms !== null && r.r1_ms > 0) ||
      (r.r2_ms !== null && r.r2_ms > 0) ||
      st === 'DNF2' ||
      st === 'DSQ2' ||
      (!NON_ACTIVE_RUN_DISPLAY.has(r2Disp) &&
        (r2Disp !== 'ON COURSE' || r.is_on_course)) ||
      hasR2Split
    ) {
      hasR2Active = true;
    }
  }

  if (hasR3Active && numRuns >= 3) {
    return 'RUN_3';
  }
  if (hasR2Active && (numRuns >= 2 || rawPhase === 'RUN_1' || rawPhase === 'BETWEEN_RUNS' || rawPhase === 'START_LIST' || !rawPhase)) {
    if (numRuns >= 3 && rawPhase === 'BETWEEN_RUNS') {
      return 'BETWEEN_RUNS';
    }
    return 'RUN_2';
  }

  return rawPhase || null;
}

export interface NormalizedRacer {
  rowKey: string;
  pinToken: string;
  rank: number | null;
  displayRank: number | null;
  r1Rank: number | null;
  r1DiffMs: number | null;
  r1DiffDisplay: string;
  r2Rank: number | null;
  r2DiffMs: number | null;
  r2DiffDisplay: string;
  r3Rank: number | null;
  r3DiffMs: number | null;
  r3DiffDisplay: string;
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
  r3Ms: number | null;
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

const EXCLUDED_R2_RANK_STATUSES = new Set([
  'DNF1',
  'DNS1',
  'DSQ1',
  'DNF2',
  'DNS2',
  'DSQ2',
  'DNQ2',
  'DNF',
  'DNS',
  'DSQ',
  'DNQ',
  'NPS',
  'HIDDEN',
  'NOT_STARTED',
  'NO_TIME',
]);

const EXCLUDED_R3_RANK_STATUSES = new Set([
  ...EXCLUDED_R2_RANK_STATUSES,
  'DNF3',
  'DNS3',
  'DSQ3',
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

function buildRunStandingMaps(
  racers: NormalizedRacer[],
  getMs: (r: NormalizedRacer) => number | null,
  excludedStatuses: Set<string>
): {
  rankByKey: Map<string, number>;
  diffByKey: Map<string, number>;
} {
  const eligible = racers
    .filter((r) => {
      const ms = getMs(r);
      return ms !== null && ms > 0 && !excludedStatuses.has(r.status);
    })
    .sort(
      (a, b) =>
        (getMs(a) ?? Infinity) - (getMs(b) ?? Infinity) ||
        (a.bib ?? 999999) - (b.bib ?? 999999)
    );

  const rankByKey = new Map<string, number>();
  const diffByKey = new Map<string, number>();
  if (eligible.length === 0) return { rankByKey, diffByKey };

  const leaderMs = getMs(eligible[0]) ?? 0;
  let prevMs: number | null = null;
  let curRank = 0;
  for (let i = 0; i < eligible.length; i++) {
    const item = eligible[i];
    const ms = getMs(item) ?? 0;
    if (ms !== prevMs) {
      curRank = i + 1;
      prevMs = ms;
    }
    rankByKey.set(item.rowKey, curRank);
    diffByKey.set(item.rowKey, ms - leaderMs);
  }
  return { rankByKey, diffByKey };
}

function formatRunDiff(diffMs: number | null): string {
  if (diffMs === null || !Number.isFinite(diffMs)) return '';
  if (diffMs === 0) return '0.00';
  return formatMsClient(diffMs, true);
}

/**
 * Attach Run 1/2/3 competition ranks, per-run diffs behind each run's leader,
 * displayRank, and rankDelta (positions gained/lost vs bib on first run or vs
 * Run 1 position after Run 2/3) across the full race field.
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
      r1DiffMs: null,
      r1DiffDisplay: '',
      r2Rank: null,
      r2DiffMs: null,
      r2DiffDisplay: '',
      r3Rank: null,
      r3DiffMs: null,
      r3DiffDisplay: '',
      rankDelta: null,
      rankDeltaSource: null,
      rankDeltaBaseline: null,
    }));
  }

  const r1Standing = buildRunStandingMaps(
    racers,
    (r) => r.r1Ms,
    EXCLUDED_R1_RANK_STATUSES
  );
  const r2Standing = buildRunStandingMaps(
    racers,
    (r) => r.r2Ms,
    EXCLUDED_R2_RANK_STATUSES
  );
  const r3Standing = buildRunStandingMaps(
    racers,
    (r) => r.r3Ms,
    EXCLUDED_R3_RANK_STATUSES
  );

  const hasAnyFinalRank = racers.some((r) => r.rank !== null);
  const hasAnyR2Ms = racers.some((r) => r.r2Ms !== null && r.r2Ms > 0);
  const isMultiRunRace =
    options.numRunsHint !== null ? options.numRunsHint >= 2 : hasAnyR2Ms;
  const isRun1StandingsPhase =
    !hasAnyFinalRank && !hasAnyR2Ms && r1Standing.rankByKey.size > 0;
  const bibOffset = computeBibOffset(racers);

  return racers.map((r) => {
    const r1Rank = r1Standing.rankByKey.get(r.rowKey) ?? null;
    const r1DiffMs = r1Standing.diffByKey.get(r.rowKey) ?? null;
    const r2Rank = r2Standing.rankByKey.get(r.rowKey) ?? null;
    const r2DiffMs = r2Standing.diffByKey.get(r.rowKey) ?? null;
    const r3Rank = r3Standing.rankByKey.get(r.rowKey) ?? null;
    const r3DiffMs = r3Standing.diffByKey.get(r.rowKey) ?? null;

    const runMetrics = {
      r1Rank,
      r1DiffMs,
      r1DiffDisplay: formatRunDiff(r1DiffMs),
      r2Rank,
      r2DiffMs,
      r2DiffDisplay: formatRunDiff(r2DiffMs),
      r3Rank,
      r3DiffMs,
      r3DiffDisplay: formatRunDiff(r3DiffMs),
    };

    if (r.rank !== null) {
      if (isMultiRunRace) {
        if (r1Rank !== null) {
          return {
            ...r,
            ...runMetrics,
            displayRank: r.rank,
            rankDelta: r1Rank - r.rank,
            rankDeltaSource: 'r1' as const,
            rankDeltaBaseline: r1Rank,
          };
        }
        return {
          ...r,
          ...runMetrics,
          displayRank: r.rank,
          rankDelta: null,
          rankDeltaSource: null,
          rankDeltaBaseline: null,
        };
      }

      if (r.bib !== null && r.bib > 0) {
        const effectiveBib = r.bib - bibOffset;
        return {
          ...r,
          ...runMetrics,
          displayRank: r.rank,
          rankDelta: effectiveBib - r.rank,
          rankDeltaSource: 'bib' as const,
          rankDeltaBaseline: r.bib,
        };
      }

      return {
        ...r,
        ...runMetrics,
        displayRank: r.rank,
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
          ...runMetrics,
          displayRank: r1Rank,
          rankDelta: effectiveBib - r1Rank,
          rankDeltaSource: 'bib' as const,
          rankDeltaBaseline: r.bib,
        };
      }
      return {
        ...r,
        ...runMetrics,
        displayRank: r1Rank,
        rankDelta: null,
        rankDeltaSource: null,
        rankDeltaBaseline: null,
      };
    }

    return {
      ...r,
      ...runMetrics,
      displayRank: null,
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

const GAP_GRADIENT_START_MS = 10;
const GAP_GRADIENT_STEP_MS = 50;
const GAP_GRADIENT_MAX_LEVEL = 100;

/**
 * Map a positive time gap behind the leader (in ms) onto a 0..100 gradient step
 * (50ms per step). Anchors (see hub.css / tokens.css):
 *   <= 0ms (leader) -> null (neutral / leader color handled separately)
 *   0.01s -> 0 | 0.30s -> 6 | 0.50s -> 10 | 1.00s -> 20
 *   1.50s -> 30 | 2.00s -> 40 | 5.00s+ -> 100 (clamped)
 */
export function getTimeGapLevel(diffMs: number | null): number | null {
  if (diffMs === null || !Number.isFinite(diffMs) || diffMs <= 0) {
    return null;
  }
  return Math.min(
    GAP_GRADIENT_MAX_LEVEL,
    Math.max(0, Math.round((diffMs - GAP_GRADIENT_START_MS) / GAP_GRADIENT_STEP_MS))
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

let lastNormCache: {
  live: LiveRaceResponse | null;
  fis: FisRaceResponse | null;
  out: NormalizedRacer[];
} | null = null;

export function normalizeRacers(
  liveData: LiveRaceResponse | null,
  fisData: FisRaceResponse | null
): NormalizedRacer[] {
  if (
    lastNormCache &&
    lastNormCache.live === liveData &&
    lastNormCache.fis === fisData
  ) {
    return lastNormCache.out;
  }
  const out = computeNormalizedRacers(liveData, fisData);
  lastNormCache = { live: liveData, fis: fisData, out };
  return out;
}

function computeNormalizedRacers(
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
          r1DiffMs: null,
          r1DiffDisplay: '',
          r2Rank: null,
          r2DiffMs: null,
          r2DiffDisplay: '',
          r3Rank: null,
          r3DiffMs: null,
          r3DiffDisplay: '',
          rankDelta: null,
          rankDeltaSource: null,
          rankDeltaBaseline: null,
          bib: r.bib,
          name: normalizeRaceText(r.name),
          nation: r.nation,
          club: normalizeRaceText(r.club),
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
          r3Ms: r.r3_ms,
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
        const r1Ms =
          typeof r.r1_ms === 'number' && r.r1_ms > 0
            ? r.r1_ms
            : parseTimeToMsClient(r.r1_display);
        const r2Ms =
          typeof r.r2_ms === 'number' && r.r2_ms > 0
            ? r.r2_ms
            : parseTimeToMsClient(r.r2_display);
        const r3Ms =
          typeof r.r3_ms === 'number' && r.r3_ms > 0
            ? r.r3_ms
            : parseTimeToMsClient(r.r3_display);
        const diffMs =
          typeof r.diff_ms === 'number' && Number.isFinite(r.diff_ms)
            ? r.diff_ms
            : r.total_ms !== null && fisData.leader_time_ms !== null
            ? r.total_ms - fisData.leader_time_ms
            : r.diff_display && r.diff_display.trim() === '0.00'
            ? 0
            : parseTimeToMsClient(r.diff_display);
        const racePts =
          statusUp === 'QLF' &&
          r.total_ms !== null &&
          fisData.leader_time_ms !== null &&
          fisData.leader_time_ms > 0 &&
          fisData.f_value > 0
            ? Number(
                (
                  fisData.f_value *
                  (r.total_ms / fisData.leader_time_ms - 1)
                ).toFixed(2)
              )
            : null;
        const sig = `${r.rank}|${r.total_ms}|${r1Ms}|${r2Ms}|${statusUp}|${expPts}`;
        return {
          rowKey,
          pinToken,
          rank: r.rank,
          displayRank: r.rank,
          r1Rank: null,
          r1DiffMs: null,
          r1DiffDisplay: '',
          r2Rank: null,
          r2DiffMs: null,
          r2DiffDisplay: '',
          r3Rank: null,
          r3DiffMs: null,
          r3DiffDisplay: '',
          rankDelta: null,
          rankDeltaSource: null,
          rankDeltaBaseline: null,
          bib: r.bib,
          name: normalizeRaceText(r.name),
          nation: r.nation,
          club: '',
          fisCode: r.fis_code,
          startPts,
          expPts,
          ptsDelta,
          pts2027: r.points_2027,
          racePts,
          r1Display: r.r1_display,
          r1Ms,
          r2Display: r.r2_display,
          r2Ms,
          r3Display: r.r3_display,
          r3Ms,
          totalDisplay: r.total_display,
          totalMs: r.total_ms,
          diffDisplay:
            diffMs !== null
              ? diffMs === 0
                ? '0.00'
                : formatMsClient(diffMs, true)
              : r.diff_display || '',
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
    cleanFull.run_phase = resolveEffectiveRunPhase(cleanFull);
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
    const mergedNotMod: LiveRaceResponse = {
      ...prev,
      server_stamp: incoming.server_stamp,
      requested_m: incoming.requested_m,
      online: incoming.online,
      is_delta: incoming.is_delta,
      refresh_seconds: incoming.refresh_seconds,
      num_runs: incoming.num_runs || prev.num_runs,
      run_phase: incoming.run_phase ?? prev.run_phase,
      sync: incoming.sync,
      racers: prev.racers,
      updated_racers: null,
      derived_patches: null,
      removed_keys: null,
    };
    mergedNotMod.run_phase = resolveEffectiveRunPhase(mergedNotMod);
    return {
      merged: mergedNotMod,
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

    const mergedPatch: LiveRaceResponse = {
      ...incoming,
      racers: mergedRacers,
      updated_racers: null,
      derived_patches: null,
      removed_keys: null,
    };
    mergedPatch.run_phase = resolveEffectiveRunPhase(mergedPatch);

    return {
      merged: mergedPatch,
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

