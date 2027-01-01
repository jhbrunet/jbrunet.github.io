import { create } from 'zustand';
import { resolveEffectiveRunPhase } from './raceTelemetryUtils';
import type {
  AthleteDetailResponse,
  AthleteSearchItem,
  FisRaceResponse,
  HealthResponse,
  HubMode,
  LiveRaceResponse,
  PenaltyCalcResponse,
  RacesListResponse,
  RaceSelection,
} from './types';

export type RaceSubTab = 'SHEET' | 'PENALTY' | 'THREATS';
export type CalcSubTab = 'TARGET' | 'SIM' | 'PENALTY';
export type LiveFilter = 'ALL' | 'LIVE' | 'RESULTS' | 'NA' | 'CANCELLED';
export type LiveDisciplineFilter = 'ALL' | 'SL' | 'GS' | 'SG' | 'DH';
export type LiveGenderFilter = 'ALL' | 'M' | 'W';
export type RaceStatusFilter = 'ALL' | 'QLF' | 'ON_COURSE' | 'DNF_DNS';
export type RaceSortKey = 'rank' | 'bib' | 'r1' | 'r2' | 'start_pts' | 'exp_pts';
export type SortDir = 'asc' | 'desc';
export type TimeDisplayMode = 'TOTAL' | 'DIFF';

export interface ManualCompetitorRow {
  bib: string;
  name: string;
  list_points: string;
  time_display: string;
  status: string;
}

export interface TargetPrefill {
  discipline: string;
  leaderDisplay: string;
  penalty: number;
  run1Display?: string;
  targetPts?: number;
}

export const DEFAULT_PENALTY_ROWS: ManualCompetitorRow[] = [
  { bib: '1', name: 'RACER A', list_points: '22.50', time_display: '1:42.10', status: 'QLF' },
  { bib: '2', name: 'RACER B', list_points: '24.80', time_display: '1:42.85', status: 'QLF' },
  { bib: '3', name: 'RACER C', list_points: '28.10', time_display: '1:43.40', status: 'QLF' },
  { bib: '4', name: 'RACER D', list_points: '31.40', time_display: '1:44.12', status: 'QLF' },
  { bib: '5', name: 'RACER E', list_points: '35.90', time_display: '1:44.95', status: 'QLF' },
];

/** FIS season by its end year; it runs from 1 July to 30 June. */
export const CURRENT_SEASON = 2027;
export const CURRENT_SEASON_START_ISO = `${CURRENT_SEASON - 1}-07-01`;

const LS_PINNED_KEY = 'jb_hub_pinned_v1';
const LS_MY_FIS_KEY = 'jb_hub_my_fis_v1';

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftIsoDate(iso: string, deltaDays: number): string {
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return getTodayIso();
  }
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  dt.setDate(dt.getDate() + deltaDays);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function readStorageJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorageJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

interface HubStoreState {
  // Primary Shell
  mode: HubMode;
  health: HealthResponse | null;
  healthErr: boolean;
  storageHydrated: boolean;

  // User Personalization (persisted in localStorage)
  myFisCode: string;
  pinnedTokens: string[];

  // LIVE Board State (preserved across mode switches)
  liveDate: string;
  liveFilter: LiveFilter;
  liveDiscipline: LiveDisciplineFilter;
  liveGender: LiveGenderFilter;
  liveSearch: string;
  liveRacesData: RacesListResponse | null;
  liveRacesLoadedDate: string | null;
  liveRacesLoadedAt: number | null;

  // RACE Cockpit State (preserved across mode switches)
  selectedRace: RaceSelection | null;
  raceSeasonOverride: number | null;
  raceCategoryOverride: string | null;
  raceSubTab: RaceSubTab;
  cachedRaceKey: string | null;
  cachedLiveData: LiveRaceResponse | null;
  cachedFisData: FisRaceResponse | null;
  lastSyncAt: number | null;
  pollingEnabled: boolean;
  raceSearch: string;
  raceStatusFilter: RaceStatusFilter;
  raceSortKey: RaceSortKey;
  raceSortDir: SortDir;
  raceTimeMode: TimeDisplayMode;
  selectedRacerKey: string | null;

  // CALC Suite State (preserved across mode switches)
  calcSubTab: CalcSubTab;
  targetDisc: string;
  leaderTime: string;
  targetPenalty: string;
  targetPts: string;
  run1Time: string;

  simDisc: string;
  simSeason: number;
  simScores: number[];
  simCurrentPts: string;
  simHasBase: boolean;
  simReverseTarget: string;
  simAthleteLabel: string | null;

  penDisc: string;
  penGender: string;
  penCat: string;
  penSeason: number;
  penRows: ManualCompetitorRow[];
  penOut: PenaltyCalcResponse | null;
  penSourceLabel: string | null;

  // ATHLETES Scouting State (preserved across mode switches)
  athleteQuery: string;
  athleteSearchNonce: number;
  athleteResults: AthleteSearchItem[];
  athleteHasSearched: boolean;
  athleteDetail: AthleteDetailResponse | null;
  h2hBaseline: AthleteDetailResponse | null;
  h2hSearchOpen: boolean;

  // Actions — Shell & Persistence
  setMode: (mode: HubMode) => void;
  setHealth: (health: HealthResponse | null, err: boolean) => void;
  hydrateLocalPrefs: () => void;
  syncFromUrlParams: (params: URLSearchParams) => void;
  setMyFisCode: (code: string) => void;
  togglePinnedToken: (token: string) => void;
  clearPinnedTokens: () => void;

  // Actions — LIVE
  setLiveDate: (date: string) => void;
  setLiveFilter: (filter: LiveFilter) => void;
  setLiveDiscipline: (disc: LiveDisciplineFilter) => void;
  setLiveGender: (gender: LiveGenderFilter) => void;
  setLiveSearch: (search: string) => void;
  setLiveRacesData: (date: string, data: RacesListResponse | null) => void;

  // Actions — RACE
  selectRace: (sel: RaceSelection, opts?: { season?: number | null; category?: string | null }) => void;
  openDemoMsa: () => void;
  setRaceSeasonOverride: (season: number | null) => void;
  setRaceCategoryOverride: (cat: string | null) => void;
  setRaceSubTab: (tab: RaceSubTab) => void;
  setRaceDataLoaded: (key: string, live: LiveRaceResponse | null, fis: FisRaceResponse | null) => void;
  setPollingEnabled: (enabled: boolean) => void;
  setRaceSearch: (search: string) => void;
  setRaceStatusFilter: (status: RaceStatusFilter) => void;
  toggleRaceSort: (key: RaceSortKey) => void;
  setRaceTimeMode: (mode: TimeDisplayMode) => void;
  setSelectedRacerKey: (key: string | null) => void;

  // Actions — CALC & Cross-Mode Handoffs
  setCalcSubTab: (tab: CalcSubTab) => void;
  setTargetField: (
    field: 'targetDisc' | 'leaderTime' | 'targetPenalty' | 'targetPts' | 'run1Time',
    value: string
  ) => void;
  openTargetCalc: (params: TargetPrefill) => void;
  setSimDisc: (disc: string) => void;
  setSimSeason: (season: number) => void;
  setSimScores: (scores: number[]) => void;
  setSimCurrentPts: (pts: string) => void;
  setSimHasBase: (hasBase: boolean) => void;
  setSimReverseTarget: (target: string) => void;
  openListSimFromAthlete: (params: {
    discipline: string;
    currentPts: number | null;
    hasBasePoints: boolean;
    results: number[];
    athleteName: string;
  }) => void;
  setPenField: (field: 'penDisc' | 'penGender' | 'penCat', value: string) => void;
  setPenSeason: (season: number) => void;
  setPenRows: (rows: ManualCompetitorRow[]) => void;
  setPenOut: (out: PenaltyCalcResponse | null) => void;
  sendFieldToPenaltySandbox: (params: {
    discipline: string;
    gender: string;
    category: string;
    season: number;
    rows: ManualCompetitorRow[];
    sourceLabel: string;
  }) => void;

  // Actions — ATHLETES
  setAthleteQuery: (q: string) => void;
  lookupAthlete: (query: string) => void;
  setAthleteSearchResults: (results: AthleteSearchItem[], hasSearched: boolean) => void;
  setAthleteDetail: (detail: AthleteDetailResponse | null) => void;
  setH2hBaseline: (baseline: AthleteDetailResponse | null) => void;
  setH2hSearchOpen: (open: boolean) => void;
}

const NO_RACE_DATA = {
  cachedRaceKey: null,
  cachedLiveData: null,
  cachedFisData: null,
};

export const useHubStore = create<HubStoreState>((set, get) => ({
  mode: 'LIVE',
  health: null,
  healthErr: false,
  storageHydrated: false,

  myFisCode: '',
  pinnedTokens: [],

  liveDate: getTodayIso(),
  liveFilter: 'ALL',
  liveDiscipline: 'ALL',
  liveGender: 'ALL',
  liveSearch: '',
  liveRacesData: null,
  liveRacesLoadedDate: null,
  liveRacesLoadedAt: null,

  selectedRace: null,
  raceSeasonOverride: null,
  raceCategoryOverride: null,
  raceSubTab: 'SHEET',
  cachedRaceKey: null,
  cachedLiveData: null,
  cachedFisData: null,
  lastSyncAt: null,
  pollingEnabled: true,
  raceSearch: '',
  raceStatusFilter: 'ALL',
  raceSortKey: 'rank',
  raceSortDir: 'asc',
  raceTimeMode: 'TOTAL',
  selectedRacerKey: null,

  calcSubTab: 'TARGET',
  targetDisc: 'GS',
  leaderTime: '1:49.47',
  targetPenalty: '24.25',
  targetPts: '34.95',
  run1Time: '56.96',

  simDisc: 'GS',
  simSeason: CURRENT_SEASON,
  simScores: [42.95, 54.35],
  simCurrentPts: '58.38',
  simHasBase: true,
  simReverseTarget: '45.00',
  simAthleteLabel: null,

  penDisc: 'GS',
  penGender: 'M',
  penCat: 'FIS',
  penSeason: CURRENT_SEASON,
  penRows: DEFAULT_PENALTY_ROWS,
  penOut: null,
  penSourceLabel: null,

  athleteQuery: '',
  athleteSearchNonce: 0,
  athleteResults: [],
  athleteHasSearched: false,
  athleteDetail: null,
  h2hBaseline: null,
  h2hSearchOpen: false,

  setMode: (mode) => set({ mode }),
  setHealth: (health, healthErr) => set({ health, healthErr }),

  hydrateLocalPrefs: () => {
    if (get().storageHydrated || typeof window === 'undefined') return;
    const savedFis = readStorageJson<string>(LS_MY_FIS_KEY, '');
    const savedPins = readStorageJson<string[]>(LS_PINNED_KEY, []);
    set({
      myFisCode: typeof savedFis === 'string' ? savedFis : '',
      pinnedTokens: Array.isArray(savedPins)
        ? savedPins.filter((x) => typeof x === 'string')
        : [],
      storageHydrated: true,
    });
  },

  syncFromUrlParams: (params) => {
    const rawMode = (params.get('mode') || '').trim().toUpperCase();
    const parsedMode: HubMode | null =
      rawMode === 'LIVE' ||
      rawMode === 'RACE' ||
      rawMode === 'CALC' ||
      rawMode === 'ATHLETES'
        ? rawMode
        : null;
    const ltParam = params.get('lt') || params.get('race');
    const fisParam = params.get('fis');
    const fisLiveParam = params.get('fislive');
    const ficrParam = params.get('ficr');
    const dateParam = params.get('date');
    const seasonParam = params.get('season');
    const catParam = params.get('cat');
    const qParam = params.get('q');

    const cur = get();

    if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam.trim())) {
      set({ liveDate: dateParam.trim() });
    }

    if (ltParam && /^\d+$/.test(ltParam)) {
      const ltId = Number(ltParam);
      const isSame =
        cur.selectedRace?.kind === 'live' && cur.selectedRace.ltId === ltId;
      const nextSeason =
        seasonParam && /^\d{4}$/.test(seasonParam) ? Number(seasonParam) : null;
      const nextCat = catParam ? catParam.toUpperCase() : null;
      set({
        selectedRace: isSame
          ? cur.selectedRace
          : {
              kind: 'live',
              ltId,
              sourceType: 'U',
              fisRaceId:
                fisParam && /^\d+$/.test(fisParam)
                  ? Number(fisParam)
                  : ltId === 309223
                  ? 130671
                  : null,
              label:
                ltId === 309223
                  ? 'Mont Sainte-Anne · GS (2026-04-11)'
                  : `Live Race #${ltId}`,
            },
        raceSeasonOverride: nextSeason,
        raceCategoryOverride: nextCat,
        ...(isSame ? {} : NO_RACE_DATA),
        selectedRacerKey: isSame ? cur.selectedRacerKey : null,
        raceSearch: isSame ? cur.raceSearch : '',
        raceStatusFilter: isSame ? cur.raceStatusFilter : 'ALL',
        raceSubTab: isSame ? cur.raceSubTab : 'SHEET',
        mode: parsedMode ?? 'RACE',
      });
      return;
    }

    if (fisLiveParam && /^(?:al)?\d{1,6}$/i.test(fisLiveParam.trim())) {
      const codex = fisLiveParam.trim().replace(/^al/i, '').padStart(4, '0');
      const isSame =
        cur.selectedRace?.kind === 'fis-live' &&
        cur.selectedRace.codex === codex;
      const nextSeason =
        seasonParam && /^\d{4}$/.test(seasonParam) ? Number(seasonParam) : null;
      const nextCat = catParam ? catParam.toUpperCase() : null;
      set({
        selectedRace: isSame
          ? cur.selectedRace
          : {
              kind: 'fis-live',
              codex,
              fisRaceId:
                fisParam && /^\d+$/.test(fisParam) ? Number(fisParam) : null,
              date:
                dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam.trim())
                  ? dateParam.trim()
                  : null,
              label: `FIS Live #${codex}`,
            },
        raceSeasonOverride: nextSeason,
        raceCategoryOverride: nextCat,
        ...(isSame ? {} : NO_RACE_DATA),
        selectedRacerKey: isSame ? cur.selectedRacerKey : null,
        raceSearch: isSame ? cur.raceSearch : '',
        raceStatusFilter: isSame ? cur.raceStatusFilter : 'ALL',
        raceSubTab: isSame ? cur.raceSubTab : 'SHEET',
        mode: parsedMode ?? 'RACE',
      });
      return;
    }

    if (ficrParam && /^\d{4}\/\d+\/\d+\/[A-Za-z0-9_-]+$/.test(ficrParam.trim())) {
      const ficrId = ficrParam.trim();
      const isSame =
        cur.selectedRace?.kind === 'ficr' && cur.selectedRace.ficrId === ficrId;
      set({
        selectedRace: isSame
          ? cur.selectedRace
          : {
              kind: 'ficr',
              ficrId,
              fisRaceId:
                fisParam && /^\d+$/.test(fisParam) ? Number(fisParam) : null,
              label: `FICr ${ficrId}`,
            },
        raceSeasonOverride: null,
        raceCategoryOverride: null,
        ...(isSame ? {} : NO_RACE_DATA),
        selectedRacerKey: isSame ? cur.selectedRacerKey : null,
        raceSearch: isSame ? cur.raceSearch : '',
        raceStatusFilter: isSame ? cur.raceStatusFilter : 'ALL',
        raceSubTab: isSame ? cur.raceSubTab : 'SHEET',
        mode: parsedMode ?? 'RACE',
      });
      return;
    }

    if (fisParam && /^\d+$/.test(fisParam)) {
      const fisId = Number(fisParam);
      const isSame =
        cur.selectedRace?.kind === 'fis' && cur.selectedRace.fisRaceId === fisId;
      set({
        selectedRace: isSame
          ? cur.selectedRace
          : {
              kind: 'fis',
              fisRaceId: fisId,
              label: `FIS Race #${fisId}`,
            },
        raceSeasonOverride: null,
        raceCategoryOverride: null,
        ...(isSame ? {} : NO_RACE_DATA),
        selectedRacerKey: isSame ? cur.selectedRacerKey : null,
        raceSearch: isSame ? cur.raceSearch : '',
        raceStatusFilter: isSame ? cur.raceStatusFilter : 'ALL',
        raceSubTab: isSame ? cur.raceSubTab : 'SHEET',
        mode: parsedMode ?? 'RACE',
      });
      return;
    }

    if (qParam && qParam.trim()) {
      const trimmed = qParam.trim();
      const shouldRetrigger =
        trimmed !== cur.athleteQuery || !cur.athleteHasSearched;
      set({
        athleteQuery: trimmed,
        athleteSearchNonce: shouldRetrigger
          ? cur.athleteSearchNonce + 1
          : cur.athleteSearchNonce,
        mode: parsedMode ?? 'ATHLETES',
      });
      return;
    }

    set({
      mode: parsedMode ?? 'LIVE',
    });
  },

  setMyFisCode: (code) => {
    const clean = code.replace(/[^\d]/g, '').slice(0, 10);
    writeStorageJson(LS_MY_FIS_KEY, clean);
    set({ myFisCode: clean });
  },

  togglePinnedToken: (token) => {
    const current = get().pinnedTokens;
    const exists = current.includes(token);
    const next = exists
      ? current.filter((t) => t !== token)
      : [...current, token];
    writeStorageJson(LS_PINNED_KEY, next);
    set({ pinnedTokens: next });
  },

  clearPinnedTokens: () => {
    writeStorageJson(LS_PINNED_KEY, []);
    set({ pinnedTokens: [] });
  },

  setLiveDate: (liveDate) => set({ liveDate }),
  setLiveFilter: (liveFilter) => set({ liveFilter }),
  setLiveDiscipline: (liveDiscipline) => set({ liveDiscipline }),
  setLiveGender: (liveGender) => set({ liveGender }),
  setLiveSearch: (liveSearch) => set({ liveSearch }),
  setLiveRacesData: (liveRacesLoadedDate, liveRacesData) =>
    set({
      liveRacesLoadedDate,
      liveRacesData,
      liveRacesLoadedAt: liveRacesData ? Date.now() : null,
    }),

  selectRace: (sel, opts) => {
    const prev = get().selectedRace;
    const isSame =
      prev !== null &&
      prev.kind === sel.kind &&
      (sel.kind === 'live'
        ? prev.kind === 'live' && prev.ltId === sel.ltId
        : sel.kind === 'fis'
        ? prev.kind === 'fis' && prev.fisRaceId === sel.fisRaceId
        : sel.kind === 'fis-live'
        ? prev.kind === 'fis-live' && prev.codex === sel.codex
        : prev.kind === 'ficr' && prev.ficrId === sel.ficrId);

    set({
      selectedRace: sel,
      raceSeasonOverride: opts?.season !== undefined ? opts.season : null,
      raceCategoryOverride: opts?.category !== undefined ? opts.category : null,
      ...(isSame ? {} : NO_RACE_DATA),
      selectedRacerKey: isSame ? get().selectedRacerKey : null,
      raceSearch: isSame ? get().raceSearch : '',
      raceStatusFilter: isSame ? get().raceStatusFilter : 'ALL',
      raceSubTab: isSame ? get().raceSubTab : 'SHEET',
      mode: 'RACE',
    });
  },

  openDemoMsa: () => {
    get().selectRace({
      kind: 'live',
      ltId: 309223,
      sourceType: 'U',
      fisRaceId: 130671,
      label: 'Mont Sainte-Anne · GS (2026-04-11)',
    });
  },

  setRaceSeasonOverride: (raceSeasonOverride) => set({ raceSeasonOverride }),
  setRaceCategoryOverride: (raceCategoryOverride) => set({ raceCategoryOverride }),
  setRaceSubTab: (raceSubTab) => set({ raceSubTab }),
  setRaceDataLoaded: (cachedRaceKey, cachedLiveData, cachedFisData) =>
    set((state) => {
      let nextBoard = state.liveRacesData;
      if (cachedLiveData && state.liveRacesData) {
        const effPhase = resolveEffectiveRunPhase(cachedLiveData);
        if (effPhase) {
          const nextZone =
            effPhase === 'OFFICIAL'
              ? 'R'
              : effPhase === 'CANCELLED'
              ? 'X'
              : effPhase === 'START_LIST'
              ? 'C'
              : effPhase === 'SCHEDULED'
              ? 'S'
              : 'L';
          const isLt =
            cachedLiveData.source_type !== 'FIS_LIVE' &&
            cachedLiveData.source_type !== 'FICR' &&
            cachedLiveData.lt_id > 0;
          const flCodex = cachedLiveData.race.fis_live_codex || null;
          const ficrId = cachedLiveData.race.ficr_id || null;

          let changed = false;
          const patchedRaces = state.liveRacesData.races.map((r) => {
            const matched =
              (isLt && r.lt_id !== null && r.lt_id === cachedLiveData.lt_id) ||
              (Boolean(flCodex) && r.fis_live_codex === flCodex) ||
              (Boolean(ficrId) && r.ficr_id === ficrId);
            if (!matched) return r;
            if (r.run_phase === effPhase && r.zone_status === nextZone) {
              return r;
            }
            changed = true;
            return {
              ...r,
              run_phase: effPhase,
              zone_status: nextZone,
            };
          });
          if (changed) {
            nextBoard = {
              ...state.liveRacesData,
              races: patchedRaces,
            };
          }
        }
      }
      return {
        cachedRaceKey,
        cachedLiveData,
        cachedFisData,
        liveRacesData: nextBoard,
        lastSyncAt: Date.now(),
      };
    }),
  setPollingEnabled: (pollingEnabled) => set({ pollingEnabled }),
  setRaceSearch: (raceSearch) => set({ raceSearch }),
  setRaceStatusFilter: (raceStatusFilter) => set({ raceStatusFilter }),
  toggleRaceSort: (key) => {
    const curKey = get().raceSortKey;
    const curDir = get().raceSortDir;
    if (curKey === key) {
      set({ raceSortDir: curDir === 'asc' ? 'desc' : 'asc' });
    } else {
      set({ raceSortKey: key, raceSortDir: 'asc' });
    }
  },
  setRaceTimeMode: (raceTimeMode) => set({ raceTimeMode }),
  setSelectedRacerKey: (selectedRacerKey) => set({ selectedRacerKey }),

  setCalcSubTab: (calcSubTab) => set({ calcSubTab }),
  setTargetField: (field, value) => set({ [field]: value } as Partial<HubStoreState>),
  openTargetCalc: (params) => {
    const state = get();
    set({
      targetDisc: params.discipline,
      leaderTime: params.leaderDisplay,
      targetPenalty: params.penalty.toFixed(2),
      targetPts:
        params.targetPts !== undefined
          ? params.targetPts.toFixed(2)
          : state.targetPts,
      run1Time:
        params.run1Display !== undefined ? params.run1Display : state.run1Time,
      calcSubTab: 'TARGET',
      mode: 'CALC',
    });
  },

  // List points belong to one discipline, so they do not carry over to another
  setSimDisc: (simDisc) =>
    set((s) =>
      s.simDisc === simDisc ? {} : { simDisc, simCurrentPts: '', simAthleteLabel: null }
    ),
  setSimSeason: (simSeason) => set({ simSeason }),
  setSimScores: (simScores) => set({ simScores }),
  setSimCurrentPts: (simCurrentPts) => set({ simCurrentPts }),
  setSimHasBase: (simHasBase) => set({ simHasBase }),
  setSimReverseTarget: (simReverseTarget) => set({ simReverseTarget }),
  openListSimFromAthlete: ({
    discipline,
    currentPts,
    hasBasePoints,
    results,
    athleteName,
  }) => {
    set({
      simDisc: discipline,
      simSeason: CURRENT_SEASON,
      simScores: results,
      simCurrentPts: currentPts !== null ? currentPts.toFixed(2) : '',
      simHasBase: hasBasePoints,
      simReverseTarget:
        currentPts !== null
          ? Math.max(5, Number((currentPts - 5).toFixed(2))).toFixed(2)
          : '35.00',
      simAthleteLabel: athleteName,
      calcSubTab: 'SIM',
      mode: 'CALC',
    });
  },

  setPenField: (field, value) => set({ [field]: value } as Partial<HubStoreState>),
  setPenSeason: (penSeason) => set({ penSeason }),
  setPenRows: (penRows) => set({ penRows }),
  setPenOut: (penOut) => set({ penOut }),
  sendFieldToPenaltySandbox: ({
    discipline,
    gender,
    category,
    season,
    rows,
    sourceLabel,
  }) => {
    set({
      penDisc: discipline,
      penGender: gender === 'W' ? 'W' : 'M',
      penCat: category,
      penSeason: season,
      penRows: rows.length > 0 ? rows : DEFAULT_PENALTY_ROWS,
      penOut: null,
      penSourceLabel: sourceLabel,
      calcSubTab: 'PENALTY',
      mode: 'CALC',
    });
  },

  setAthleteQuery: (athleteQuery) => set({ athleteQuery }),
  lookupAthlete: (query) => {
    const trimmed = query.trim();
    set((s) => ({
      athleteQuery: trimmed,
      athleteSearchNonce: s.athleteSearchNonce + 1,
      mode: 'ATHLETES',
    }));
  },
  setAthleteSearchResults: (athleteResults, athleteHasSearched) =>
    set({ athleteResults, athleteHasSearched }),
  setAthleteDetail: (athleteDetail) => set({ athleteDetail }),
  setH2hBaseline: (h2hBaseline) => set({ h2hBaseline }),
  setH2hSearchOpen: (h2hSearchOpen) => set({ h2hSearchOpen }),
}));
