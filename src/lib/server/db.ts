import { attachDatabasePool } from '@vercel/functions';
import {
  Pool,
  type PoolClient,
  type PoolConfig,
  type QueryResult,
  type QueryResultRow,
} from 'pg';

interface DbConnectionDetails {
  connectionString: string;
  requiresExplicitTls: boolean;
}

const MAX_POOLS = 4;

const globalForDb = globalThis as typeof globalThis & {
  __jbrunetPgPools?: Map<string, Pool>;
};

function getPoolStore(): Map<string, Pool> {
  if (!globalForDb.__jbrunetPgPools) {
    globalForDb.__jbrunetPgPools = new Map<string, Pool>();
  }
  return globalForDb.__jbrunetPgPools;
}

function parseDatabaseUrl(): DbConnectionDetails | null {
  const raw = process.env.DATABASE_URL?.trim();
  if (!raw) {
    return null;
  }

  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
      return null;
    }

    const sslMode = parsed.searchParams.get('sslmode');
    if (sslMode === 'require' && !parsed.searchParams.has('uselibpqcompat')) {
      parsed.searchParams.set('sslmode', 'verify-full');
    }

    const isLocal =
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '::1';

    return {
      connectionString: parsed.toString(),
      requiresExplicitTls: !sslMode && !isLocal,
    };
  } catch {
    return null;
  }
}

export function isDatabaseConfigured(): boolean {
  return parseDatabaseUrl() !== null;
}

export function getDbPool(): Pool | null {
  const details = parseDatabaseUrl();
  if (!details) {
    return null;
  }

  const store = getPoolStore();
  const existing = store.get(details.connectionString);
  if (existing) {
    return existing;
  }

  if (store.size >= MAX_POOLS) {
    const oldestKey = store.keys().next().value;
    if (oldestKey !== undefined) {
      const oldest = store.get(oldestKey);
      store.delete(oldestKey);
      void oldest?.end().catch(() => undefined);
    }
  }

  const config: PoolConfig = {
    connectionString: details.connectionString,
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000,
  };

  if (details.requiresExplicitTls) {
    config.ssl = { rejectUnauthorized: true };
  }

  const pool = new Pool(config);
  pool.on('error', () => {
    // Prevent unhandled error events on idle pool client disconnects
  });

  try {
    attachDatabasePool(pool);
  } catch {
    // No-op outside Vercel Fluid Compute runtime
  }

  store.set(details.connectionString, pool);
  return pool;
}

export async function dbQuery<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: readonly unknown[] = []
): Promise<QueryResult<T> | null> {
  const pool = getDbPool();
  if (!pool) {
    return null;
  }
  return pool.query<T>(text, [...params]);
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T | null> {
  const pool = getDbPool();
  if (!pool) {
    return null;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export async function closeDbPools(): Promise<void> {
  const store = getPoolStore();
  const pools = Array.from(store.values());
  store.clear();
  await Promise.all(pools.map((pool) => pool.end().catch(() => undefined)));
}
