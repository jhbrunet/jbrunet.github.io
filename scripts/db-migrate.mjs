#!/usr/bin/env node
// scripts/db-migrate.mjs — Idempotent PostgreSQL migration runner
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';

const OPTIONAL = process.argv.includes('--optional');
const SQL_DIR = path.resolve(process.cwd(), 'sql');

function getDatabaseConfig() {
  const rawUrl = process.env.DATABASE_URL?.trim();
  if (!rawUrl) {
    return null;
  }

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('DATABASE_URL is not a valid URL.');
  }

  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error('DATABASE_URL must use postgres:// or postgresql:// protocol.');
  }

  const sslMode = parsed.searchParams.get('sslmode');
  const isLocal =
    parsed.hostname === 'localhost' ||
    parsed.hostname === '127.0.0.1' ||
    parsed.hostname === '::1';

  const config = {
    connectionString: rawUrl,
    connectionTimeoutMillis: 8000,
  };

  if (!sslMode && !isLocal) {
    config.ssl = { rejectUnauthorized: true };
  }

  return { config, host: parsed.hostname };
}

async function main() {
  const dbCfg = getDatabaseConfig();
  if (!dbCfg) {
    if (OPTIONAL) {
      console.warn('SKIP  db-migrate: DATABASE_URL is not set (--optional).');
      process.exit(0);
    }
    console.error('ERROR db-migrate: DATABASE_URL environment variable is required.');
    process.exit(1);
  }

  if (!existsSync(SQL_DIR)) {
    console.log('No sql/ directory found; nothing to migrate.');
    process.exit(0);
  }

  const files = readdirSync(SQL_DIR)
    .filter((name) => name.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b, 'en'));

  if (files.length === 0) {
    console.log('No .sql migration files found in sql/.');
    process.exit(0);
  }

  const client = new Client(dbCfg.config);
  await client.connect();

  try {
    console.log(`Connected to PostgreSQL host ${dbCfg.host}. Applying ${files.length} migration(s)...`);
    for (const file of files) {
      const fullPath = path.join(SQL_DIR, file);
      const sql = readFileSync(fullPath, 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('COMMIT');
        console.log(`PASS  Applied ${file}`);
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw new Error(`Migration ${file} failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    console.log('ALL MIGRATIONS APPLIED SUCCESSFULLY.');
  } finally {
    await client.end().catch(() => undefined);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
