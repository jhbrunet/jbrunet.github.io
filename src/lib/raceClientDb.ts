import type {
  FisRaceResponse,
  LiveRaceResponse,
  RaceSelection,
} from '@/components/hub/types';
import type { TeamRosterPin } from '@/lib/timing/timingEngine';

export const HUB_IDB_NAME = 'jbrunet_timing_hub_db_v2';
/** Could hold club and youth races saved before the Timing Room became FIS and CJP only. */
const RETIRED_DB_NAME = 'jbrunet_timing_hub_db_v1';
export const HUB_IDB_VERSION = 1;
export const STORE_USER_PREFS = 'user_prefs';
export const STORE_RECENT_RACES = 'recent_races';
const MAX_RECENT_RACES = 16;

export interface CachedLiveRaceRecord {
  cacheKey: string;
  payload: LiveRaceResponse;
  isFinalized: boolean;
  revision: number;
  dbEpoch: string;
  rulesSig: string;
  savedAt: number;
}

export interface CachedFisRaceRecord {
  cacheKey: string;
  payload: FisRaceResponse;
  savedAt: number;
}

export interface RecentRaceSummary {
  cacheKey: string;
  kind: 'live' | 'fis';
  selection: RaceSelection;
  title: string;
  metaLine: string;
  discipline: string;
  isFinalized: boolean;
  savedAt: number;
  viewedAt: number;
}

interface RecentRaceRecord extends RecentRaceSummary {
  revision: number;
  dbEpoch: string;
  rulesSig: string;
  livePayload?: LiveRaceResponse;
  fisPayload?: FisRaceResponse;
}

interface MyFisPrefRecord {
  key: 'my_fis';
  fisCode: string;
  updatedAt: number;
}

interface PinnedRostersPrefRecord {
  key: 'pinned_rosters';
  rosters: TeamRosterPin[];
  pinnedTokens: string[];
  updatedAt: number;
}

export interface RecentRaceWriteMeta {
  selection?: RaceSelection;
  title?: string;
  metaLine?: string;
  discipline?: string;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise !== null) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      window.indexedDB.deleteDatabase(RETIRED_DB_NAME);
      const req = window.indexedDB.open(HUB_IDB_NAME, HUB_IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        // Retire legacy unbounded live_races / fis_races stores in v3
        if (db.objectStoreNames.contains('live_races')) {
          db.deleteObjectStore('live_races');
        }
        if (db.objectStoreNames.contains('fis_races')) {
          db.deleteObjectStore('fis_races');
        }
        if (!db.objectStoreNames.contains(STORE_USER_PREFS)) {
          db.createObjectStore(STORE_USER_PREFS, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_RECENT_RACES)) {
          const recentStore = db.createObjectStore(STORE_RECENT_RACES, {
            keyPath: 'cacheKey',
          });
          recentStore.createIndex('viewedAt', 'viewedAt', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });
  return dbPromise;
}

async function pruneRecentRaces(db: IDBDatabase): Promise<void> {
  try {
    const tx = db.transaction(STORE_RECENT_RACES, 'readwrite');
    const store = tx.objectStore(STORE_RECENT_RACES);
    const idx = store.index('viewedAt');
    const keys: Array<{ key: IDBValidKey; viewedAt: number }> = [];

    await new Promise<void>((resolve) => {
      const cursorReq = idx.openCursor(null, 'prev');
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) {
          resolve();
          return;
        }
        const val = cursor.value as { cacheKey?: string; viewedAt?: number };
        if (val?.cacheKey) {
          keys.push({
            key: val.cacheKey,
            viewedAt: Number(val.viewedAt || 0),
          });
        }
        cursor.continue();
      };
      cursorReq.onerror = () => resolve();
    });

    if (keys.length > MAX_RECENT_RACES) {
      for (const item of keys.slice(MAX_RECENT_RACES)) {
        store.delete(item.key);
      }
    }
  } catch {
    // Ignore storage quota or transaction errors silently
  }
}

export async function readMyFisPref(): Promise<string | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise<string | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_USER_PREFS, 'readonly');
      const req = tx.objectStore(STORE_USER_PREFS).get('my_fis');
      req.onsuccess = () => {
        const rec = req.result as MyFisPrefRecord | undefined;
        resolve(typeof rec?.fisCode === 'string' ? rec.fisCode : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writeMyFisPref(fisCode: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  const record: MyFisPrefRecord = {
    key: 'my_fis',
    fisCode,
    updatedAt: Date.now(),
  };
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_USER_PREFS, 'readwrite');
      tx.objectStore(STORE_USER_PREFS).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignore private-mode / quota errors silently
  }
}

export async function readPinnedRostersPref(): Promise<{
  rosters: TeamRosterPin[];
  pinnedTokens: string[];
} | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_USER_PREFS, 'readonly');
      const req = tx.objectStore(STORE_USER_PREFS).get('pinned_rosters');
      req.onsuccess = () => {
        const rec = req.result as PinnedRostersPrefRecord | undefined;
        if (!rec) {
          resolve(null);
          return;
        }
        resolve({
          rosters: Array.isArray(rec.rosters) ? rec.rosters : [],
          pinnedTokens: Array.isArray(rec.pinnedTokens) ? rec.pinnedTokens : [],
        });
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writePinnedRostersPref(
  rosters: TeamRosterPin[],
  pinnedTokens: string[]
): Promise<void> {
  const db = await openDb();
  if (!db) return;
  const record: PinnedRostersPrefRecord = {
    key: 'pinned_rosters',
    rosters,
    pinnedTokens,
    updatedAt: Date.now(),
  };
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_USER_PREFS, 'readwrite');
      tx.objectStore(STORE_USER_PREFS).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignore private-mode / quota errors silently
  }
}

function buildFallbackLiveSelection(payload: LiveRaceResponse): RaceSelection {
  if (payload.source_type === 'FIS_LIVE' && payload.race.fis_live_codex) {
    return {
      kind: 'fis-live',
      codex: payload.race.fis_live_codex,
      fisRaceId: payload.race.fis_race_id ?? null,
      date: payload.race.race_date ?? null,
      label: payload.race.name,
    };
  }
  return {
    kind: 'live',
    ltId: payload.lt_id,
    sourceType: payload.source_type || 'U',
    fisRaceId: payload.race.fis_race_id ?? null,
    fisLiveCodex: payload.race.fis_live_codex ?? null,
    label: payload.race.name,
  };
}

export async function readCachedLiveRace(
  cacheKey: string
): Promise<CachedLiveRaceRecord | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise<CachedLiveRaceRecord | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_RECENT_RACES, 'readonly');
      const req = tx.objectStore(STORE_RECENT_RACES).get(cacheKey);
      req.onsuccess = () => {
        const rec = req.result as RecentRaceRecord | undefined;
        if (!rec || !rec.livePayload || !Array.isArray(rec.livePayload.racers)) {
          resolve(null);
          return;
        }
        resolve({
          cacheKey: rec.cacheKey,
          payload: rec.livePayload,
          isFinalized: rec.isFinalized,
          revision: rec.revision,
          dbEpoch: rec.dbEpoch,
          rulesSig: rec.rulesSig,
          savedAt: rec.savedAt,
        });
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writeCachedLiveRace(
  cacheKey: string,
  payload: LiveRaceResponse,
  meta?: RecentRaceWriteMeta
): Promise<void> {
  const db = await openDb();
  if (!db) return;
  const now = Date.now();
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_RECENT_RACES, 'readwrite');
      const store = tx.objectStore(STORE_RECENT_RACES);
      const getReq = store.get(cacheKey);
      getReq.onsuccess = () => {
        const existing = getReq.result as RecentRaceRecord | undefined;
        const selection =
          meta?.selection ??
          existing?.selection ??
          buildFallbackLiveSelection(payload);
        const title =
          meta?.title || existing?.title || payload.race.name || cacheKey;
        const metaLine =
          meta?.metaLine ||
          existing?.metaLine ||
          [
            payload.race.resort,
            payload.race.discipline_code || payload.race.discipline,
            payload.race.category,
          ]
            .filter(Boolean)
            .join(' · ');
        const discipline =
          meta?.discipline ||
          existing?.discipline ||
          payload.race.discipline_code ||
          'GS';

        const record: RecentRaceRecord = {
          cacheKey,
          kind: 'live',
          selection,
          title,
          metaLine,
          discipline,
          livePayload: payload,
          isFinalized: Boolean(payload.sync?.is_finalized),
          revision: Number(payload.sync?.revision ?? 0),
          dbEpoch: String(payload.sync?.db_epoch ?? ''),
          rulesSig: String(payload.sync?.rules_sig ?? ''),
          savedAt: now,
          viewedAt: now,
        };
        store.put(record);
      };
      getReq.onerror = () => resolve();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
    void pruneRecentRaces(db);
  } catch {
    // Ignore private-mode / quota errors silently
  }
}

export async function readCachedFisRaceRecord(
  fisRaceId: number
): Promise<CachedFisRaceRecord | null> {
  const db = await openDb();
  if (!db) return null;
  const cacheKey = `fis-${fisRaceId}`;
  return new Promise<CachedFisRaceRecord | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_RECENT_RACES, 'readonly');
      const req = tx.objectStore(STORE_RECENT_RACES).get(cacheKey);
      req.onsuccess = () => {
        const rec = req.result as RecentRaceRecord | undefined;
        if (!rec || !rec.fisPayload || !Array.isArray(rec.fisPayload.results)) {
          resolve(null);
          return;
        }
        resolve({
          cacheKey: rec.cacheKey,
          payload: rec.fisPayload,
          savedAt: rec.savedAt,
        });
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function readCachedFisRace(
  fisRaceId: number
): Promise<FisRaceResponse | null> {
  const rec = await readCachedFisRaceRecord(fisRaceId);
  return rec?.payload ?? null;
}

export async function writeCachedFisRace(
  fisRaceId: number,
  payload: FisRaceResponse,
  meta?: RecentRaceWriteMeta
): Promise<void> {
  const db = await openDb();
  if (!db) return;
  const cacheKey = `fis-${fisRaceId}`;
  const now = Date.now();
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_RECENT_RACES, 'readwrite');
      const store = tx.objectStore(STORE_RECENT_RACES);
      const getReq = store.get(cacheKey);
      getReq.onsuccess = () => {
        const existing = getReq.result as RecentRaceRecord | undefined;
        const selection: RaceSelection = meta?.selection ??
          existing?.selection ?? {
            kind: 'fis',
            fisRaceId: payload.race_id,
            date: payload.date || null,
            label: `${payload.resort} · ${payload.discipline}`,
          };
        const title =
          meta?.title ||
          existing?.title ||
          `${payload.resort} · ${payload.discipline}`;
        const metaLine =
          meta?.metaLine ||
          existing?.metaLine ||
          [payload.date, payload.nation, payload.discipline_code, payload.category]
            .filter(Boolean)
            .join(' · ');
        const discipline =
          meta?.discipline || existing?.discipline || payload.discipline_code || 'GS';

        const record: RecentRaceRecord = {
          cacheKey,
          kind: 'fis',
          selection,
          title,
          metaLine,
          discipline,
          fisPayload: payload,
          isFinalized: true,
          revision: 1,
          dbEpoch: 'fis-archive',
          rulesSig: 'fis',
          savedAt: now,
          viewedAt: now,
        };
        store.put(record);
      };
      getReq.onerror = () => resolve();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
    void pruneRecentRaces(db);
  } catch {
    // Ignore storage errors silently
  }
}

export async function listRecentRaces(limit = 8): Promise<RecentRaceSummary[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise<RecentRaceSummary[]>((resolve) => {
    try {
      const tx = db.transaction(STORE_RECENT_RACES, 'readonly');
      const idx = tx.objectStore(STORE_RECENT_RACES).index('viewedAt');
      const out: RecentRaceSummary[] = [];
      const cursorReq = idx.openCursor(null, 'prev');
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor || out.length >= limit) {
          resolve(out);
          return;
        }
        const rec = cursor.value as RecentRaceRecord;
        if (rec?.cacheKey && rec?.selection) {
          out.push({
            cacheKey: rec.cacheKey,
            kind: rec.kind,
            selection: rec.selection,
            title: rec.title,
            metaLine: rec.metaLine,
            discipline: rec.discipline,
            isFinalized: Boolean(rec.isFinalized),
            savedAt: Number(rec.savedAt || 0),
            viewedAt: Number(rec.viewedAt || 0),
          });
        }
        cursor.continue();
      };
      cursorReq.onerror = () => resolve(out);
    } catch {
      resolve([]);
    }
  });
}

export async function removeRecentRace(cacheKey: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_RECENT_RACES, 'readwrite');
      tx.objectStore(STORE_RECENT_RACES).delete(cacheKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignore storage errors silently
  }
}
