-- Migration: sql/001_private_fis_core.sql
-- Scope: FIS Alpine U18+ ONLY. Strictly strips DOB/birth_year and clubs.

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

-- Immutable wrapper required by PostgreSQL for generated columns & GIN expression indexes
CREATE OR REPLACE FUNCTION public.immutable_unaccent(text)
RETURNS text
LANGUAGE sql
IMMUTABLE PARALLEL SAFE STRICT
AS $$
  SELECT public.unaccent('public.unaccent', $1);
$$;

-- 1. Official FIS Points List Editions (Synced weekly Wed 06:00 UTC after Tue publication)
CREATE TABLE IF NOT EXISTS fis_lists (
  list_id       INTEGER PRIMARY KEY,            -- Official FIS listid (e.g., 476 for 24th 2026/27)
  season_code   SMALLINT NOT NULL,              -- e.g., 2027 for 2026/27 season
  list_number   SMALLINT NOT NULL,              -- e.g., 24
  valid_from    DATE NOT NULL,
  valid_to      DATE NOT NULL,
  z_value       NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  l2_4_adder    NUMERIC(5,2) NOT NULL DEFAULT 8.00,
  is_active     BOOLEAN NOT NULL DEFAULT FALSE,
  synced_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_fis_lists_single_active
  ON fis_lists (is_active) WHERE is_active = TRUE;

-- 2. Private Stripped FIS Athletes Table (U18+ listed FIS codes ONLY; ZERO DOB/birth_year/clubs)
CREATE TABLE IF NOT EXISTS fis_athletes (
  fis_code        VARCHAR(10) PRIMARY KEY,      -- 5-to-8 digit official FIS code (e.g., '6100596')
  full_name       TEXT NOT NULL,                -- 'BRUNET Julian'
  search_norm     TEXT GENERATED ALWAYS AS (
                    LOWER(public.immutable_unaccent(full_name))
                  ) STORED,
  gender          CHAR(1) NOT NULL CHECK (gender IN ('M', 'W')),
  nation          CHAR(3) NOT NULL,             -- 3-letter FIS NSA code (e.g., 'CAN', 'USA')
  sl_pts          NUMERIC(6,2),
  sl_rank         INTEGER,
  gs_pts          NUMERIC(6,2),
  gs_rank         INTEGER,
  sg_pts          NUMERIC(6,2),
  sg_rank         INTEGER,
  dh_pts          NUMERIC(6,2),
  dh_rank         INTEGER,
  ac_pts          NUMERIC(6,2),
  ac_rank         INTEGER,
  active_list_id  INTEGER NOT NULL REFERENCES fis_lists(list_id),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Fast B-tree prefix index + fuzzy trigram GIN index + code prefix index (zero Seq Scan)
CREATE INDEX IF NOT EXISTS idx_fis_athletes_prefix
  ON fis_athletes (search_norm text_pattern_ops);
CREATE INDEX IF NOT EXISTS idx_fis_athletes_trgm
  ON fis_athletes USING GIN (search_norm gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_fis_athletes_nation_gender
  ON fis_athletes (nation, gender);
CREATE INDEX IF NOT EXISTS idx_fis_athletes_code_prefix
  ON fis_athletes (fis_code varchar_pattern_ops);

-- 3. Pre-Cached Nightly FIS Calendar Daily Races
DO $$
BEGIN
  CREATE TYPE race_freeze_state AS ENUM (
    'scheduled',            -- Nightly calendar synced; zero live polling yet
    'live',                 -- Active on-demand Redis single-flight polling
    'provisional_complete', -- All starters finished/terminal; 2h grace window for jury edits
    'official_frozen'       -- Permanently frozen snapshot; ZERO upstream polling ever again
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

CREATE TABLE IF NOT EXISTS daily_races (
  race_id           TEXT PRIMARY KEY,           -- Canonical internal ID: '<season>_<codex>'
  season_code       SMALLINT NOT NULL,
  codex             VARCHAR(10) NOT NULL,       -- Official 4-digit FIS codex (e.g., '0484')
  race_date         DATE NOT NULL,
  place             TEXT NOT NULL,
  place_norm        TEXT GENERATED ALWAYS AS (
                      LOWER(public.immutable_unaccent(place))
                    ) STORED,
  nation            CHAR(3) NOT NULL,
  discipline        VARCHAR(4) NOT NULL CHECK (discipline IN ('SL','GS','SG','DH','AC')),
  gender            CHAR(1) NOT NULL CHECK (gender IN ('M','W')),
  category          VARCHAR(12) NOT NULL,       -- FIS, NJR, NAC, NC, UNI, CHL, ENL, WC, EC
  category_level    VARCHAR(10) NOT NULL,       -- L0, L1, L1-EQUA, L2, L3, L3-CHL, L4
  is_cancelled      BOOLEAN NOT NULL DEFAULT FALSE,
  freeze_state      race_freeze_state NOT NULL DEFAULT 'scheduled',
  frozen_payload    JSONB,                      -- Immutable final results + computed penalty JSON
  frozen_at         TIMESTAMPTZ,
  fis_results_url   TEXT NOT NULL,              -- Mandatory visible fis-ski.com attribution link
  synced_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (season_code, codex)
);

CREATE INDEX IF NOT EXISTS idx_daily_races_date_region
  ON daily_races (race_date, nation, discipline, gender);
CREATE INDEX IF NOT EXISTS idx_daily_races_composite_linker
  ON daily_races (race_date, nation, discipline, gender, place_norm);

-- 4. 3-Tier Race Linker Table (Maps canonical FIS daily_races to 4 NA Live Timing Feeds)
DO $$
BEGIN
  CREATE TYPE timing_feed_provider AS ENUM (
    'alpinecanadalive',
    'livetiming_com',
    'fis_live',
    'vola_ussa'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

CREATE TABLE IF NOT EXISTS race_feed_links (
  id                BIGSERIAL PRIMARY KEY,
  race_id           TEXT NOT NULL REFERENCES daily_races(race_id) ON DELETE CASCADE,
  provider          timing_feed_provider NOT NULL,
  external_race_id  TEXT NOT NULL,              -- e.g., '309223', 'MEC26.230', FIS raceid
  external_url      TEXT NOT NULL,              -- Direct outbound attribution URL
  match_tier        SMALLINT NOT NULL CHECK (match_tier IN (1, 2, 3)),
  confidence_score  NUMERIC(4,3) NOT NULL DEFAULT 1.000,
  linked_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (race_id, provider)
);

-- 5. Internal Validated Start-Lists (Bare bib -> fis_code array ONLY; ZERO raw PDFs/names/DOB)
CREATE TABLE IF NOT EXISTS race_startlists (
  race_id           TEXT PRIMARY KEY REFERENCES daily_races(race_id) ON DELETE CASCADE,
  codex             VARCHAR(10) NOT NULL,
  entries           JSONB NOT NULL,             -- Strict schema: [{"b":1,"f":"6100596"}, ...]
  starter_count     SMALLINT NOT NULL CHECK (starter_count BETWEEN 1 AND 300),
  verified_fis_pct  NUMERIC(5,2) NOT NULL CHECK (verified_fis_pct >= 80.00),
  source_kind       VARCHAR(8) NOT NULL CHECK (source_kind IN ('pdf', 'csv')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at        TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days')
);
