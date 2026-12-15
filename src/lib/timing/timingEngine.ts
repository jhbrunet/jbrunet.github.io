import type {
  LiveDisciplineFilter,
  LiveFilter,
  LiveGenderFilter,
  RaceSortKey,
  RaceStatusFilter,
  SortDir,
} from '@/components/hub/hubStore';
import {
  isFisPointsRace,
  sortNormalizedRacers,
  type NormalizedRacer,
} from '@/components/hub/raceTelemetryUtils';
import type { RaceSummary } from '@/components/hub/types';
import { formatMsClient } from '@/lib/fisMathClient';

export const VIRTUALIZE_ROW_THRESHOLD = 40;
export const WORKER_ROW_THRESHOLD = 40;

export interface TeamRosterPin {
  id: string;
  name: string;
  fisCodes: string[];
  clubMatch?: string;
  nationMatch?: string;
  active: boolean;
  updatedAt: number;
}

export interface Run1DoubledEstimate {
  estTotalMs: number;
  estTotalDisplay: string;
  estDiffMs: number;
  estDiffDisplay: string;
  estRacePts: number | null;
  estExpPts: number | null;
  estPtsDelta: number | null;
}

export interface RaceQueryInput {
  search: string;
  statusFilter: RaceStatusFilter;
  sortKey: RaceSortKey;
  sortDir: SortDir;
  activeOnCourseKeys: string[];
  pinnedOnly: boolean;
  pinnedTokens: string[];
  myFisCode: string;
  rosters: TeamRosterPin[];
  run1Doubled: boolean;
  fValue: number | null;
  penaltyValue: number | null;
}

export interface RaceQueryOutput {
  orderedKeys: string[];
  matchedRosterIds: Record<string, string[]>;
  doubledEstimates: Record<string, Run1DoubledEstimate> | null;
  doubledLeaderMs: number | null;
  doubledLeaderDisplay: string | null;
}

export type UrgencyGroupKey =
  | 'LIVE'
  | 'START_LIST'
  | 'RESULTS'
  | 'SCHEDULED'
  | 'CANCELLED';

export interface BoardQueryInput {
  boardDate: string;
  todayIso: string;
  fisOnly: boolean;
  filter: LiveFilter;
  discFilter: LiveDisciplineFilter;
  genderFilter: LiveGenderFilter;
  search: string;
}

export interface BoardQueryOutput {
  baseCount: number;
  filteredCount: number;
  liveCount: number;
  resultsCount: number;
  cancelledCount: number;
  groups: Array<{ key: UrgencyGroupKey; indices: number[] }>;
}

const EXCLUDED_R1_DOUBLED_STATUSES = new Set([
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

const NA_COUNTRIES = new Set(['CAN', 'CANADA', 'USA', 'UNITED STATES']);

function roundHalfUp(value: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  const scaled = value * factor;
  const sign = scaled < 0 ? -1 : 1;
  return (sign * Math.floor(Math.abs(scaled) + 0.5 + 1e-12)) / factor;
}

export function matchesTeamRoster(
  racer: Pick<NormalizedRacer, 'fisCode' | 'club' | 'nation'>,
  rosters: ReadonlyArray<TeamRosterPin>
): string[] {
  if (!rosters || rosters.length === 0) return [];
  const matched: string[] = [];
  const clubLower = (racer.club || '').trim().toLowerCase();
  const nationUp = (racer.nation || '').trim().toUpperCase();
  const fisCode = (racer.fisCode || '').trim();

  for (const roster of rosters) {
    if (!roster.active) continue;
    let isHit = false;
    if (fisCode && roster.fisCodes.includes(fisCode)) {
      isHit = true;
    }
    if (!isHit && roster.clubMatch) {
      const needle = roster.clubMatch.trim().toLowerCase();
      if (needle && clubLower.includes(needle)) {
        isHit = true;
      }
    }
    if (!isHit && roster.nationMatch) {
      const natNeedle = roster.nationMatch.trim().toUpperCase();
      if (natNeedle && nationUp === natNeedle) {
        isHit = true;
      }
    }
    if (isHit) {
      matched.push(roster.id);
    }
  }
  return matched;
}

export function computeRun1DoubledMap(
  racers: ReadonlyArray<NormalizedRacer>,
  fValue: number | null,
  penaltyValue: number | null
): {
  estimates: Record<string, Run1DoubledEstimate>;
  doubledLeaderMs: number | null;
  doubledLeaderDisplay: string | null;
} {
  let r1LeaderMs: number | null = null;
  for (const r of racers) {
    if (
      r.r1Ms !== null &&
      r.r1Ms > 0 &&
      !EXCLUDED_R1_DOUBLED_STATUSES.has(r.status)
    ) {
      if (r1LeaderMs === null || r.r1Ms < r1LeaderMs) {
        r1LeaderMs = r.r1Ms;
      }
    }
  }

  if (r1LeaderMs === null || r1LeaderMs <= 0) {
    return {
      estimates: {},
      doubledLeaderMs: null,
      doubledLeaderDisplay: null,
    };
  }

  const doubledLeaderMs = r1LeaderMs * 2;
  const doubledLeaderDisplay = formatMsClient(doubledLeaderMs);
  const estimates: Record<string, Run1DoubledEstimate> = {};

  for (const r of racers) {
    if (
      r.r1Ms === null ||
      r.r1Ms <= 0 ||
      EXCLUDED_R1_DOUBLED_STATUSES.has(r.status)
    ) {
      continue;
    }
    const estTotalMs = r.r1Ms * 2;
    const estTotalDisplay = formatMsClient(estTotalMs);
    const estDiffMs = (r.r1Ms - r1LeaderMs) * 2;
    const estDiffDisplay =
      estDiffMs === 0 ? '0.00' : formatMsClient(estDiffMs, true);

    const estRacePts =
      fValue !== null && fValue > 0
        ? roundHalfUp(Math.max(0, (estTotalMs / doubledLeaderMs - 1) * fValue), 2)
        : null;
    const estExpPts =
      estRacePts !== null && penaltyValue !== null
        ? roundHalfUp(estRacePts + penaltyValue, 2)
        : null;
    const estPtsDelta =
      estExpPts !== null && r.startPts !== null
        ? roundHalfUp(estExpPts - r.startPts, 2)
        : null;

    estimates[r.rowKey] = {
      estTotalMs,
      estTotalDisplay,
      estDiffMs,
      estDiffDisplay,
      estRacePts,
      estExpPts,
      estPtsDelta,
    };
  }

  return {
    estimates,
    doubledLeaderMs,
    doubledLeaderDisplay,
  };
}

export function queryRaceSheet(
  racers: ReadonlyArray<NormalizedRacer>,
  query: RaceQueryInput
): RaceQueryOutput {
  const matchedRosterIds: Record<string, string[]> = {};
  const activeRosters = query.rosters.filter((r) => r.active);
  if (activeRosters.length > 0) {
    for (const r of racers) {
      const hits = matchesTeamRoster(r, activeRosters);
      if (hits.length > 0) {
        matchedRosterIds[r.rowKey] = hits;
      }
    }
  }

  const doubled = query.run1Doubled
    ? computeRun1DoubledMap(racers, query.fValue, query.penaltyValue)
    : null;

  const activeOnCourseSet = new Set(query.activeOnCourseKeys);
  const pinnedSet = new Set(query.pinnedTokens);
  const q = query.search.trim().toLowerCase();

  const filtered = racers.filter((r) => {
    if (query.statusFilter === 'QLF') {
      const hasDoubled = Boolean(query.run1Doubled && doubled?.estimates[r.rowKey]);
      if (r.isDnfDnsDsq || (r.rank === null && !hasDoubled)) {
        return false;
      }
    }
    if (
      query.statusFilter === 'ON_COURSE' &&
      !activeOnCourseSet.has(r.rowKey)
    ) {
      return false;
    }
    if (query.statusFilter === 'DNF_DNS' && !r.isDnfDnsDsq) {
      return false;
    }
    if (query.pinnedOnly) {
      const isPinned =
        pinnedSet.has(r.pinToken) ||
        (query.myFisCode !== '' && r.fisCode === query.myFisCode) ||
        Boolean(matchedRosterIds[r.rowKey]?.length);
      if (!isPinned) return false;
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

  let sorted: NormalizedRacer[];
  if (
    query.run1Doubled &&
    doubled &&
    (query.sortKey === 'rank' || query.sortKey === 'exp_pts')
  ) {
    const dir = query.sortDir === 'asc' ? 1 : -1;
    const estMap = doubled.estimates;
    sorted = [...filtered].sort((a, b) => {
      const ea = estMap[a.rowKey];
      const eb = estMap[b.rowKey];
      if (ea && eb) {
        if (query.sortKey === 'exp_pts') {
          const pa = ea.estExpPts ?? Infinity;
          const pb = eb.estExpPts ?? Infinity;
          if (pa !== pb) return (pa - pb) * dir;
        } else {
          if (ea.estTotalMs !== eb.estTotalMs) {
            return (ea.estTotalMs - eb.estTotalMs) * dir;
          }
        }
        return (a.bib ?? 9999) - (b.bib ?? 9999);
      }
      if (ea) return -1;
      if (eb) return 1;
      return (a.bib ?? 9999) - (b.bib ?? 9999);
    });
  } else {
    sorted = sortNormalizedRacers(filtered, query.sortKey, query.sortDir);
  }

  return {
    orderedKeys: sorted.map((r) => r.rowKey),
    matchedRosterIds,
    doubledEstimates: doubled ? doubled.estimates : null,
    doubledLeaderMs: doubled ? doubled.doubledLeaderMs : null,
    doubledLeaderDisplay: doubled ? doubled.doubledLeaderDisplay : null,
  };
}

export function normalizeBoardDisc(race: RaceSummary): string {
  const code = (race.discipline_code || '').trim().toUpperCase();
  if (
    code === 'SL' ||
    code === 'GS' ||
    code === 'SG' ||
    code === 'DH' ||
    code === 'AC'
  ) {
    return code;
  }
  const raw = (race.discipline || '').trim().toUpperCase();
  if (
    raw.includes('GIANT') ||
    raw.includes('GÉANT') ||
    raw.includes('GEANT') ||
    raw.includes('GS')
  ) {
    return 'GS';
  }
  if (raw.includes('SUPER') || raw.includes('SG')) return 'SG';
  if (
    raw.includes('DOWNHILL') ||
    raw.includes('DESCENTE') ||
    raw.includes('DH')
  ) {
    return 'DH';
  }
  if (raw.includes('SLALOM') || raw.includes('SL')) return 'SL';
  return code || raw;
}

export function normalizeBoardGender(race: RaceSummary): 'M' | 'W' | '' {
  const g = (race.gender || '').trim().toUpperCase();
  if (g === 'M' || g.startsWith('MEN') || g.startsWith('HOM')) return 'M';
  if (
    g === 'W' ||
    g === 'F' ||
    g === 'L' ||
    g.startsWith('WOM') ||
    g.startsWith('LAD') ||
    g.startsWith('DAM')
  ) {
    return 'W';
  }
  return '';
}

export function isBoardRaceOpenable(race: RaceSummary): boolean {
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

export function isBoardCancelledRace(race: RaceSummary): boolean {
  const zone = (race.zone_status || '').trim().toUpperCase();
  const phase = (race.run_phase || '').trim().toUpperCase();
  const msg = (race.message || '').trim().toLowerCase();
  return zone === 'X' || phase === 'CANCELLED' || msg.includes('cancel');
}

export function classifyBoardUrgency(
  race: RaceSummary,
  boardDate: string,
  todayIso: string
): UrgencyGroupKey {
  if (isBoardCancelledRace(race)) return 'CANCELLED';
  const zone = (race.zone_status || '').trim().toUpperCase();
  if (zone === 'L') return 'LIVE';
  if (zone === 'C') return 'START_LIST';
  if (zone === 'R') return 'RESULTS';
  if (boardDate < todayIso && !isBoardRaceOpenable(race)) {
    return 'CANCELLED';
  }
  return 'SCHEDULED';
}

export function queryLiveBoard(
  races: ReadonlyArray<RaceSummary>,
  query: BoardQueryInput
): BoardQueryOutput {
  const q = query.search.trim().toLowerCase();
  const buckets: Record<UrgencyGroupKey, number[]> = {
    LIVE: [],
    START_LIST: [],
    RESULTS: [],
    SCHEDULED: [],
    CANCELLED: [],
  };

  let baseCount = 0;
  let filteredCount = 0;
  let liveCount = 0;
  let resultsCount = 0;
  let cancelledCount = 0;

  for (let i = 0; i < races.length; i++) {
    const r = races[i];
    if (query.fisOnly && !isFisPointsRace(r)) continue;
    baseCount += 1;

    const grp = classifyBoardUrgency(r, query.boardDate, query.todayIso);
    if (grp === 'LIVE') liveCount += 1;
    else if (grp === 'RESULTS') resultsCount += 1;
    else if (grp === 'CANCELLED') cancelledCount += 1;

    if (query.filter === 'LIVE' && grp !== 'LIVE') continue;
    if (query.filter === 'RESULTS' && grp !== 'RESULTS') continue;
    if (query.filter === 'CANCELLED' && grp !== 'CANCELLED') continue;
    if (
      query.filter === 'NA' &&
      !NA_COUNTRIES.has((r.country || '').trim().toUpperCase())
    ) {
      continue;
    }
    if (
      query.discFilter !== 'ALL' &&
      normalizeBoardDisc(r) !== query.discFilter
    ) {
      continue;
    }
    if (
      query.genderFilter !== 'ALL' &&
      normalizeBoardGender(r) !== query.genderFilter
    ) {
      continue;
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
        r.discipline,
        r.discipline_code,
        r.fis_category,
        r.lt_id !== null ? String(r.lt_id) : '',
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) continue;
    }

    filteredCount += 1;
    buckets[grp].push(i);
  }

  const order: UrgencyGroupKey[] = [
    'LIVE',
    'START_LIST',
    'RESULTS',
    'SCHEDULED',
    'CANCELLED',
  ];

  return {
    baseCount,
    filteredCount,
    liveCount,
    resultsCount,
    cancelledCount,
    groups: order
      .map((key) => ({ key, indices: buckets[key] }))
      .filter((g) => g.indices.length > 0),
  };
}
