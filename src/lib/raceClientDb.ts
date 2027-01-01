import type { FisRaceResponse, LiveRaceResponse } from '@/components/hub/types';

const DB_NAME = 'jbrunet_timing_hub_db_v2';
/** Could hold club and youth races saved before the Timing Room became FIS and CJP only. */
const RETIRED_DB_NAME = 'jbrunet_timing_hub_db_v1';
const DB_VERSION = 1;
const STORE_LIVE = 'live_races';
const STORE_FIS = 'fis_races';
const MAX_LIVE_ENTRIES = 60;
const MAX_FIS_ENTRIES = 40;

export interface CachedLiveRaceRecord {
  cacheKey: string;
  payload: LiveRaceResponse;
  isFinalized: boolean;
  revision: number;
  dbEpoch: string;
  rulesSig: string;
  savedAt: number;
}

interface CachedFisRaceRecord {
  cacheKey: string;
  payload: FisRaceResponse;
  savedAt: number;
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
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (db.objectStoreNames.contains(STORE_LIVE)) {
          db.deleteObjectStore(STORE_LIVE);
        }
        const liveStore = db.createObjectStore(STORE_LIVE, { keyPath: 'cacheKey' });
        liveStore.createIndex('savedAt', 'savedAt', { unique: false });
        if (db.objectStoreNames.contains(STORE_FIS)) {
          db.deleteObjectStore(STORE_FIS);
        }
        const fisStore = db.createObjectStore(STORE_FIS, { keyPath: 'cacheKey' });
        fisStore.createIndex('savedAt', 'savedAt', { unique: false });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

async function pruneStore(db: IDBDatabase, storeName: string, maxEntries: number): Promise<void> {
  try {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const idx = store.index('savedAt');
    const keys: Array<{ key: IDBValidKey; savedAt: number }> = [];

    await new Promise<void>((resolve) => {
      const cursorReq = idx.openCursor(null, 'prev');
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) {
          resolve();
          return;
        }
        const val = cursor.value as { cacheKey?: string; savedAt?: number };
        if (val?.cacheKey) {
          keys.push({ key: val.cacheKey, savedAt: Number(val.savedAt || 0) });
        }
        cursor.continue();
      };
      cursorReq.onerror = () => resolve();
    });

    if (keys.length > maxEntries) {
      for (const item of keys.slice(maxEntries)) {
        store.delete(item.key);
      }
    }
  } catch {
    // Ignore storage quota or transaction errors silently
  }
}

export async function readCachedLiveRace(
  cacheKey: string
): Promise<CachedLiveRaceRecord | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise<CachedLiveRaceRecord | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_LIVE, 'readonly');
      const req = tx.objectStore(STORE_LIVE).get(cacheKey);
      req.onsuccess = () => {
        const rec = req.result as CachedLiveRaceRecord | undefined;
        if (!rec || !rec.payload || !Array.isArray(rec.payload.racers)) {
          resolve(null);
          return;
        }
        resolve(rec);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writeCachedLiveRace(
  cacheKey: string,
  payload: LiveRaceResponse
): Promise<void> {
  const db = await openDb();
  if (!db) return;
  const record: CachedLiveRaceRecord = {
    cacheKey,
    payload,
    isFinalized: Boolean(payload.sync?.is_finalized),
    revision: Number(payload.sync?.revision ?? 0),
    dbEpoch: String(payload.sync?.db_epoch ?? ''),
    rulesSig: String(payload.sync?.rules_sig ?? ''),
    savedAt: Date.now(),
  };
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_LIVE, 'readwrite');
      tx.objectStore(STORE_LIVE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
    void pruneStore(db, STORE_LIVE, MAX_LIVE_ENTRIES);
  } catch {
    // Ignore private-mode / quota errors silently
  }
}

export async function readCachedFisRace(
  fisRaceId: number
): Promise<FisRaceResponse | null> {
  const db = await openDb();
  if (!db) return null;
  const cacheKey = `fis-${fisRaceId}`;
  return new Promise<FisRaceResponse | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_FIS, 'readonly');
      const req = tx.objectStore(STORE_FIS).get(cacheKey);
      req.onsuccess = () => {
        const rec = req.result as CachedFisRaceRecord | undefined;
        if (!rec || !rec.payload || !Array.isArray(rec.payload.results)) {
          resolve(null);
          return;
        }
        resolve(rec.payload);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writeCachedFisRace(
  fisRaceId: number,
  payload: FisRaceResponse
): Promise<void> {
  const db = await openDb();
  if (!db) return;
  const record: CachedFisRaceRecord = {
    cacheKey: `fis-${fisRaceId}`,
    payload,
    savedAt: Date.now(),
  };
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_FIS, 'readwrite');
      tx.objectStore(STORE_FIS).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
    void pruneStore(db, STORE_FIS, MAX_FIS_ENTRIES);
  } catch {
    // Ignore storage errors silently
  }
}
