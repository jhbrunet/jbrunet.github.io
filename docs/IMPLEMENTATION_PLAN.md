# jbrunet.com — Master Engineering Playbook & AI-Optimized Implementation Plan (v2.1 Live → v3)

**Repository:** `jhbrunet/jbrunet.github.io`  
**File Path:** `IMPLEMENTATION_PLAN.md` *(commit at repository root so all `@IMPLEMENTATION_PLAN.md` prompt references resolve cleanly)*  
**Working Branch:** `v3-upgrade` (NEVER commit directly to the default production branch)  
**Agent Runtime:** Google Antigravity Remote Agents (`Orchestrator: Gemini 4 Neon` + `Executor: Gemini 4 Hydrogen`, Google AI Pro Plan)  
**Backend Strategy:** **Migrate all `/api/*` endpoints to Next.js TypeScript Route Handlers (`src/app/api/**`) and retire the legacy Python `api/` directory** by `C06` (porting all backend tests to Vitest/Node).  
**Audit Progression:** `6.0 / 10` (v1) → `7.4 / 10` (v2, Dec 9) → `7.5 / 10` (`7.54` Live Dec 10 across 12 routes) → **`9.5 / 10` (`9.49` Target v3)**  
**App Eligibility Scope:** **FIS U18+ ONLY** (age 16+, birth years `2010` and older for 2026/27). Non-FIS, U14, and U16 start lists are rejected at the browser gate.  
**Non-Negotiable Performance Mandate:** Every chat (`C01`–`C12`), regardless of scope, must benchmark before/after, guarantee **zero speed/bundle/CWV regressions**, and engineer toward an $\ge 80\%$ reduction in latency, initial client JS, upstream fan-out, and main-thread blocking work relative to `.agents/handoffs/baseline.json`.

---

## 0. Verified Cloud Environment & Existing Test Baseline

The Remote Agent cloud environment for `jhbrunet/jbrunet.github.io` is pre-configured and verified across both repository-scoped and project-scoped setups:

* **Installed Dependencies:**
  * **Node.js:** Installed via `npm ci --no-audit --no-fund` from `package-lock.json` (verify Node `22.18+` and Next.js `16.4+` in `C01`).
  * **Python (Legacy, Retiring in `C06`):** Installed via `pip install -r requirements.txt` (`lxml-6.2.1`, `fastapi`, `pydantic`, `uvicorn`). Retained during `C01`–`C05` as a regression baseline until all `/api/*` endpoints and tests are migrated to Next.js TypeScript and `api/`, `tests/backend/`, and `requirements.txt` are retired in `C06`.
  * **Headless Chrome CDP:** Non-interactive early-return guard stripped from `~/.bashrc` and `CHROME_BIN=/usr/bin/google-chrome` exported (since `/usr/bin/chromium` is absent).
  * **Media Tools Omitted:** `imagemagick` and `ffmpeg` (for `prepare_media.py`) are intentionally omitted to keep cloud startup fast because `public/media` assets are already committed.
* **Verified Baseline Checks:**
  * `npm run build` — **PASS** (21 static pages built).
  * `npm run lint` — **PASS** (`LINT_OK`).
  * `python3 -m unittest discover -s tests/backend -v` — **PASS** (`74/74` tests OK; to be ported to TypeScript/Vitest as endpoints migrate).
  * `node tests/e2e/run_e2e.mjs --self-test` — **Headless Chrome CDP Verified** (`api_checks.py` 12/12 PASS, `tier2` 100/100 PASS, 15/15 negative mutants KILLED, 196/204 checks passed; 8/204 failures in `tier1`/`tier3`/`tier4` stem from pre-existing mock HTML drift in `mock_server.mjs`, which `C01` will fix/quarantine so E2E gates remain clean).
* **Environment Persistence (DO NOT OVERWRITE):**
  * **Repo-scoped:** `.agents/environment.json` (committed on `chore/env-setup`, PR #1). Verified idempotently via repeated `bash -e -c` runs. **Keep `.agents/environment.json` intact in `C01` and all subsequent chats.**
  * **Project-scoped:** `/home/antigravity/env-setup.sh` (skips redundant `npm ci` when `node_modules/` is already present).

---

## 1. Verified Audit Synthesis: Live Dec 10 State (7.5) → Target v3 (9.5/10)

A live multi-route audit on **December 10, 2026** verified **12 live endpoints**—11 distinct canonical pages (`/`, `/fis-points-calculator`, `/calculateur-points-fis`, `/hub`, `/fr/chrono`, `/coaching`, `/fr/coaching`, `/partners`, `/fr/partenaires`, `/privacy`, `/terms`) plus the legacy duplicate `/shop`. While Julian Brunet's 2026/27 FIS calculation engine already achieves **9.4/10** empirical accuracy, **Web Performance (6.6)**, **Security (6.6)**, **Architecture (6.9)**, and **Technical SEO (7.1)** are the primary bottlenecks holding the site below 9.0.

### 1.1 Eight-Dimension Scorecard
| Audit Dimension | Weight | v1 | v2 (Dec 9) | Live (Dec 10) | Target v3 | Verified Live Gaps Closed in v3 | Assigned Chats |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- | :---: |
| **Technical SEO, Crawlability & Bilingual i18n** | 20% | 4.5 | 6.8 | 7.1 | **9.4** | `/shop` & `/coaching` both return 200 OK duplicate content; `/fr`, `/fr/confidentialite`, `/fr/conditions` unindexed; `/fr/chrono` lacks `<h1>`; dual root layouts (`(en)`/`(fr)`) for static `<html lang>`; SSR reciprocal `hreflang` & JSON-LD; `/llms.txt` absent. | `C02, C09, C10, C12` |
| **Content Quality, E-E-A-T & Empirical Accuracy** | 15% | 8.3 | 9.4 | 9.4 | **9.8** | 2026/27 FIS math verified exact; `FICR` Italy still cited in copy/FAQs/footers; untranslated EN fragments (`Best-3`, inline EN) in FR copy; add visible `fis-ski.com` attribution links & 4-feed NA scope; publish bilingual pillar guides & `/api/fis-rules.json`. | `C06, C09, C11, C12` |
| **UX, UI Design & Interactive Ergonomics** | 15% | 7.4 | 8.1 | 8.1 | **9.5** | Dual stacked headers consume ~136 px on mobile; DOM text concatenation (`jbrunet.comSTART GATE`, `QCSFX OFFFR`, `FULL NAMEJULIAN HYUN BRUNET`); add client-side start-list PDF/CSV importer, Team Roster Pinning, `/hub` → Calc deep links, instant `daily_races` load. | `C02, C05, C07, C08` |
| **Architecture, Tech Stack & Whole-Site Cohesion** | 10% | 6.2 | 6.8 | 6.9 | **9.4** | Consolidate all `/api/*` into Next.js TypeScript Route Handlers and retire Python `api/`; replace client-side FIS list syncing with private server-side FIS Postgres DB, nightly `daily_races`, 3-tier race linker, single-flight Upstash Redis poller, and Next.js 16 Cache Components discipline. | `C01, C04, C05, C06` |
| **Accessibility (WCAG 2.1 / 2.2 AA+)** | 10% | 5.8 | 7.2 | 7.2 | **9.5** | Shared `jb_shortcuts_v1` toggle on `/` & `/hub`/`/fr/chrono` (WCAG 2.1.4); `scroll-margin-top >= 84px` (2.4.11); glove-ready $\ge 44\text{ px}$ / $48\text{ px}$ targets (2.5.8+); Snow mode 7:1 AAA contrast (1.4.6); `aria-live="polite"` (4.1.3). | `C02, C08, C12` |
| **Web Performance, CWV & 80%-Faster Engineering** | 10% | 6.5 | 6.6 | 6.6 | **9.4** | Remove blocking intro splash; automate Turbopack bundle & Lighthouse budgets; replace deprecated `next/image` `priority` with `preload`/`fetchPriority="high"`; Timing Web Worker + virtualization + `scheduler.yield()` for mobile INP $\le 60\text{ ms}$. | `C01–C12 (All)` |
| **Security Posture, DNS & Third-Party Risk** | 10% | 6.3 | 6.5 | 6.6 | **9.3** | Static-safe strict CSP in `next.config.ts` (`script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com`, no `'unsafe-eval'`, Safari worker support, promoted to Enforcing in `C11`), HSTS, Permissions-Policy, `nosniff`, `X-Robots-Tag: noindex, nofollow, noarchive` on `/api/*`; `@upstash/ratelimit` + Zod `.strict()`; migrate `coach@jbrunet.com` off forwarding domain; drop `FICR`. | `C03, C04, C06, C11, C12` |
| **Legal, Privacy & Language Compliance** | 10% | 2.5 | 7.2 | 7.6 | **9.5** | Add Law 25 s. 27 Data Portability, s. 28.1 De-indexation, Postgres subprocessor, on-device parser disclosure, `docs/compliance/law25-pia.md`, and 5-year Incident Register; launch Bill 96 equal-quality `/fr`, `/fr/confidentialite`, `/fr/conditions`; CASL 6-month inquiry ledger. | `C03, C04, C09, C12` |
| **Weighted Composite Total** | **100%** | **6.0** | **7.4** | **7.5** | **9.5** | **+1.95-point lift from live Dec 10 (7.54 → 9.49); every dimension & route cluster $\ge 9.3/10$.** | **`C01–C12`** |

### 1.2 Per-Route Target Matrix (14 Core Canonical Routes + 2 Pillar Guides = 16 Total)
| EN Route (`src/app/(en)/layout.tsx` → `<html lang="en-CA">`) | FR-CA Route (`src/app/(fr)/layout.tsx` → `<html lang="fr-CA">`) | Phase | Target v3 |
| :--- | :--- | :---: | :---: |
| `/` | `/fr` *(launch & index)* | Core (`C09`–`C10`) | **9.4** |
| `/fis-points-calculator` | `/calculateur-points-fis` | Core (`C09`–`C10`) | **9.6** |
| `/hub` | `/fr/chrono` *(add missing `<h1>`)* | Core (`C02`, `C05`, `C08`) | **9.4** |
| `/coaching` *(301 from `/shop`)* | `/fr/coaching` *(301 from `/fr/shop`)* | Core (`C09`–`C10`) | **9.3** |
| `/partners` | `/fr/partenaires` | Core (`C09`–`C11`) | **9.3** |
| `/privacy` | `/fr/confidentialite` *(launch & index)* | Core (`C09`–`C10`) | **9.5** |
| `/terms` | `/fr/conditions` *(launch & index)* | Core (`C09`–`C10`) | **9.5** |
| `/guides/fis-points-2026-27` | `/fr/guides/points-fis-2026-27` | Guides (`C11`) | **9.5** |

---

## 2. Exact 2026/27 FIS Mathematical & Empirical Specification (Regression Spec)

Every PR and release must pass automated unit tests verifying these exact 2026/27 FIS Alpine Rules (verified against the worked `34.95` GS example and Dec 3, 2026 Big Sky FIS Men's Slalom `raceid=134766`):

1. **Rounding Rule:** Official FIS centisecond / hundredth-point rounding (`ROUND_HALF_UP` to 2 decimal places).
2. **Race Points Formula:**
   $$P = F \times \left(\frac{T_x}{T_0} - 1\right)$$
3. **Penalty Formula:**
   $$\text{Penalty} = \frac{A + B - C}{10} + Z + \text{Category Adder}$$
   * $A$ = Sum of best 5 FIS points among top 10 finishers at finish.
   * $B$ = Sum of best 5 FIS points among top 10 competitors at start.
   * $C$ = Sum of race points of the 5 competitors used in $A$.
   * $Z = 0.00$ (explicitly defined and displayed in both EN and FR).
4. **2026/27 Official Constants:**
   * **F-Values & Max Caps (`Max / 2xMax`):**
     * `SL`: $F = 730$ (`165 / 330`)
     * `GS`: $F = 1010$ (`220 / 440`)
     * `SG`: $F = 1190$ (`270 / 540`)
     * `DH`: $F = 1250$ (`330 / 660`)
     * `AC`: $F = 1360$ (`270 / 540`)
   * **Category Floors & Adders:**
     * Adders: `L0` / `L1` = `+0.00`; `L2` / `L3` / `L4` = `+8.00`.
     * Floors: `L0` = `0.00`, `L1` = `15.00`, `L1-EQUA` = `23.00`, `L2` = `20.00`, `L3` = `23.00`, `L3-CHL` (`CHL, CIT, CITWC`) = `40.00`, `L4` = `60.00`.
   * **List Calculation & Surcharges:**
     * **Tech (`SL`, `GS`) Best-3:** 2 results $\Rightarrow \times 1.20$ (`+20%`); 1 result $\Rightarrow \times 1.44$ (`+44%`).
     * **Speed (`SG`, `DH`, `AC`) Best-2:** 1 result $\Rightarrow \times 1.20$ (`+20%`).
     * **Cadence:** Weekly official FIS list publication (Tuesday/Thursday; synced Wed 06:00 UTC).
5. **Locale Formatting:**
   * `en-CA`: Period decimal separator (`24.25`, `+8.00`, `1:50.63`).
   * `fr-CA`: Comma decimal separator (`24,25`, `+8,00`, `1:50,63`) with non-breaking spaces before `%` and `:`.

---

## 3. Target System Architecture, Compliance & Production Schemas

### 3.1 Next.js 16.4+, Cache Components & TypeScript API Consolidation
* **Runtime & Output Mode:** Next.js **16.4+** LTS (Node `22.18+` required for `npx next analyze export` and `partialPrefetching: true`), Turbopack default, React 19.3+, `cacheComponents: true` and `partialPrefetching: true` in `next.config.ts`. **CRITICAL (`C01` check):** Confirm `next.config.*` does **NOT** set `output: 'export'` (which disables `'use cache'`, `headers()`, `redirects()`, and Route Handlers).
* **Cache Components Prerender Discipline:**
  * **NEVER export `dynamic`, `revalidate`, or `fetchCache`** on any page or Route Handler when `cacheComponents: true` is enabled—Next.js 16 treats `export const dynamic = 'force-dynamic'` as a **hard build error**. Under Cache Components, Route Handlers become dynamic automatically once they read request APIs (`request.headers.get('authorization')`, `request.url`, or `await connection()`). Read `request.headers.get('authorization')` **outside** any `try/catch` in `/api/cron/*` so Next.js's internal `NEXT_PRERENDER_INTERRUPTED` bailout is never swallowed.
  * **Dual Root Layouts for Static `<html lang>`:** Use two root route groups—`src/app/(en)/layout.tsx` (`<html lang="en-CA">`) and `src/app/(fr)/layout.tsx` (`<html lang="fr-CA">`)—with **no top-level `src/app/layout.tsx`**. This guarantees exact bilingual `<html lang>` without reading headers/pathnames at request time, preserving Vercel CDN static shells.
  * **`<Suspense>` Leaf Boundaries:** Wrap any client component calling `usePathname()` (`C02` header) or `useSearchParams()` (`C08` calculator deep links) inside `<Suspense>` at the smallest leaf boundary to prevent prerender build errors.
  * **Static `sitemap.ts`:** Never call unguarded `new Date()` in `app/sitemap.ts` under `cacheComponents: true`; use static ISO date strings (or `'use cache'` + `cacheLife('days')`).
* **Static Headers/Redirects in `next.config.ts` (Avoid Global `proxy.ts` Overhead):** Configure static OWASP security headers, `X-Robots-Tag: noindex, nofollow, noarchive` on `/api/:path*`, and permanent `301` redirects directly in `next.config.ts` (`headers()` and `redirects()`), *not* in a global `proxy.ts` (which invokes a serverless function on every request and hurts TTFB). Only create `proxy.ts` if dynamic request-level logic is required; if created, delete any legacy `middleware.ts`, **never** export `runtime` in `config` (Next.js 16 fails build even for `runtime: 'nodejs'`), and exclude `_next/static`, `_next/image`, and static media via `config.matcher`.
* **Full `/api/*` Consolidation & `vercel.json` Rewrite Migration:** All API endpoints live exclusively in Next.js TypeScript Route Handlers (`src/app/api/**`) using Zod `.strict()`, `pg` + `@vercel/functions`, and `@upstash/ratelimit`. **CRITICAL (`C01`–`C06`):** Because Vercel evaluates `vercel.json` rewrites *before* Next.js Route Handlers, `C01` must inspect `vercel.json` and log any `/api/*` rewrite pointing to `api/index.py`. During `C03`–`C05`, scope `vercel.json` rewrites strictly to remaining legacy Python paths so new TypeScript handlers are not intercepted. In `C06`, port remaining tests to Vitest/Node and **delete the Python rewrite block in `vercel.json`, `api/`, `tests/backend/`, and `requirements.txt`**.
* **Vercel Cron Scheduling (`vercel.json`):** Declare explicit `crons` entries in `vercel.json` (`/api/cron/fis-points` at `0 6 * * 3` in `C04`; `/api/cron/fis-calendar` at `0 4 * * *` in `C05`). Never put cron routes behind `3xx` redirects. Guard cron execution with an **Upstash Redis distributed lock (`SET lock:cron:<job> <uuid> NX PX 300000` + atomic Lua release)** rather than session-level `pg_try_advisory_lock` (which leaks behind Neon/Supabase transaction poolers). Note: Vercel snapshots `CRON_SECRET` at build time—redeploy after setting it.
* **Database Pooling & Build-Time CI Fallbacks:** Co-locate PostgreSQL in `us-east-1` alongside Vercel Functions (`pg` + `attachDatabasePool` from `@vercel/functions`). Keep hot reads behind Upstash Redis + `'use cache'` to avoid Neon scale-to-zero cold starts (300–980 ms). When `DATABASE_URL` or `UPSTASH_REDIS_REST_URL` are absent during cloud builds/CI, data loaders MUST degrade gracefully to typed empty/mock states instead of crashing `next build`.
* **Images:** NEVER use deprecated `priority` on `next/image`. Use `preload` (or `loading="eager"` + `fetchPriority="high"`) on ONE hero LCP image per route with explicit `sizes` and dimensions (`CLS = 0`). Allowlist `images: { qualities: [75, 85, 90] }` in `next.config.ts` (required by Next.js 16 whenever `quality !== 75`).

### 3.2 Hardened PostgreSQL Schema (`sql/001_private_fis_core.sql`)
*Strictly FIS U18+ ONLY. Structurally omits `birthdate`, `birth_year`, and `club` columns. Uses `immutable_unaccent` for accented Québec names (`Côté`, `Bélanger`, `Édouard`) with GIN trigram + prefix indexes (3–15 ms indexed lookups). For reversed name queries (`"julian brunet"` vs `'BRUNET Julian'`), split `q` on whitespace and match every token (`AND search_norm LIKE '%' || $i || '%'`), satisfied by `gin_trgm_ops` in `< 10 ms`.*

```sql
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

-- 2. Private Stripped FIS Athletes Table (U18+ listed FIS codes ONLY; ZERO DOB/clubs)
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

-- Fast B-tree prefix index + fuzzy trigram GIN index (zero Seq Scan; supports multi-token LIKE)
CREATE INDEX IF NOT EXISTS idx_fis_athletes_prefix
  ON fis_athletes (search_norm text_pattern_ops);
CREATE INDEX IF NOT EXISTS idx_fis_athletes_trgm
  ON fis_athletes USING GIN (search_norm gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_fis_athletes_nation_gender
  ON fis_athletes (nation, gender);

-- 3. Pre-Cached Nightly FIS Calendar Daily Races
CREATE TYPE race_freeze_state AS ENUM (
  'scheduled',            -- Nightly calendar synced; zero live polling yet
  'live',                 -- Active on-demand Redis single-flight polling
  'provisional_complete', -- All starters finished/terminal; 2h grace window for jury edits
  'official_frozen'       -- Permanently frozen snapshot; ZERO upstream polling ever again
);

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
CREATE TYPE timing_feed_provider AS ENUM (
  'alpinecanadalive',
  'livetiming_com',
  'fis_live',
  'vola_ussa'
);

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
```

### 3.3 Upstream Timing & FIS Data Compliance Matrix
| Upstream Source | Domain / Operator | Access Pattern | Verified Legal / Terms Status (Late 2026) | Mandatory jbrunet.com Safeguard |
| :--- | :--- | :--- | :--- | :--- |
| **FIS Public Downloads & Calendar** | `fis-ski.com` / `data.fis-ski.com` (FIS) | Weekly FIS Points List (CSV/XLSX) + Official FIS Calendar (public feeds / ICS). | Permitted without prior request; local storage recommended; visible link to `fis-ski.com` required; HTML scraping strictly banned under 01-2026 Terms. | Sync weekly (Wed 06:00 UTC) and nightly (04:00 UTC) from official downloads only; strip DOB and clubs before DB insert; non-crawlable lookup API; visible `fis-ski.com` link. |
| **FIS Live Timing** | `live.fis-ski.com` (FIS) | On-demand live run times during active North American U18+ FIS races. | Listed by FIS as **not available through public access**; requires contacting FIS Digital / Marketing with project details and commercial status. | **Kill switch (`FEED_ENABLED_FISLIVE`)**; zero idle polling; strict single-flight 1-req/25–30s Redis lock only when a browser opens the race; submit formal non-commercial coaching access request to FIS Digital / Marketing. |
| **Alpine Canada Live (MEC Timing)** | `alpinecanadalive.org` / `live-timing.ca` (MEC Timing / dTris / ACALive) | Active Canadian FIS races (4-digit FIS codexes & `MECYY.NNN` IDs). | No public Terms of Use or JSON API spec published on `live-timing.ca`; operated by MEC Timing (`info@mectiming.org`, (647) 479-4403). | **Kill switch (`FEED_ENABLED_ACA`)**; single-flight Redis lock; visible attribution and direct outbound race link; send courtesy approval inquiry to `info@mectiming.org`. |
| **Live-Timing.com** | `live-timing.com` (Split Second Sports Timing, Inc.) | Active North American FIS/Nor-Am/NJR races (`race2.php?r=<id>`). | Copyright © 2026 Split Second Sports Timing, Inc. (All results are 'unofficial'); offers official embeddable iframe widgets (`widgetInfo.php`, 1-min refresh) with no warranty; no public REST API documented. | **Kill switch (`FEED_ENABLED_LIVETIMING`)**; viewer-triggered single-flight polling with 25–30s floor; permanent post-race freeze; visible attribution link; contact Split Second Sports Timing for non-commercial approval. |
| **VOLA USSA Live Timing** | `vola.ussalivetiming.com` (VOLA SARL / Publish-Pro / U.S. Ski & Snowboard) | Active US FIS races published via Vola SkiAlp-Pro / LivePublish. | **Highest legal sensitivity:** VOLA SARL's Terms of Sale (`vola-racing.com`) strictly prohibit unauthorized extraction or re-use of VOLA websites, software, or databases under French and Swiss IP law. | **Default-OFF Kill Switch (`FEED_ENABLED_VOLA=false`)**; ship adapter dormant until written U.S. Ski & Snowboard / VOLA clearance is granted; when paused, display direct outbound race link plus client-side start-list/manual calculator bridge. |
| **FICR Italy** | *(Dropped)* | **Permanently removed** from codebase, UI, FAQs, and legal footers. | Outside North American U18+ operational scope; avoidable legal and maintenance burden. | Zero-occurrence automated codebase scan for `FICR` enforced in `scripts/verify-gate.mjs` (`C06`, `C09`, `C12`). |

### 3.4 3-Tier Race Linker, Post-Race Freezing & Single-Flight Redis Polling
* **Four Deterministic Request Gates:**
  1. **Kill-Switch Gate:** Inspect Redis `killswitch:feed:<provider>` (fallback to `FEED_ENABLED_<PROVIDER>`). If disabled, return `{ status: "feed_paused", attributionUrl }` with 0 outbound calls.
  2. **Post-Race Freeze Short-Circuit:** If `freeze_state = 'official_frozen'`, serve immutable `frozen_payload` from Redis / `'use cache'` (`s-maxage=86400, stale-while-revalidate=604800`) and never poll upstream again. Auto-advance `live` → `provisional_complete` (20m post-terminal bibs) → `official_frozen` (2h post-completion).
  3. **3-Tier Race Linker:** Tier 1 = exact 4-digit FIS codex; Tier 2 = composite `(race_date, nation, discipline, gender)` + venue trigram similarity $\ge 0.72$ (with NA resort alias map: MSA, Garceau, Tremblant, Copper, Sun Peaks, Panorama, Big Sky, Whiteface); Tier 3 = coach-pasted URL validated against the strict 4-host SSRF allowlist (`redirect: 'manual'`, 5s timeout, 2 MB cap, private-IP CIDR rejection).
  4. **Two-Layer Single-Flight Coalescing:** Soft TTL `25s` (+ 0–3s jitter), Hard TTL `300s`. In-process `Map<string, Promise>` deduplication + Upstash Redis lock (`SET lock:live:<race_id> <uuid> NX PX 15000`) with atomic Lua token-checking release. 100 concurrent viewers = at most **1** upstream request per 25–30s; 0 viewers = 0 upstream requests/hour.
* **Nightly Start-List Purge:** The nightly `/api/cron/fis-calendar` job also runs `DELETE FROM race_startlists WHERE expires_at < NOW()` to enforce the 30-day retention cap.

### 3.5 Client-Side FIS U18+ Start-List PDF/CSV Parser (Zero-Upload Privacy & 0 KB Initial JS)
* `pdfjs-dist` weighs ~1.83 MB uncompressed (`pdf.worker.min.mjs` + `pdf.mjs`). Clicking *"Import FIS Start List (PDF/CSV)"* lazily spawns an isolated ESM Web Worker (`new Worker(new URL('./startlist.worker.ts', import.meta.url), { type: 'module' })`) that runs `await import('pdfjs-dist')` with **`isEvalSupported: false`** and **`enableScripting: false`** (strict CSP compatibility) using a self-hosted worker in `public/workers/`.
* Parses `(bib: 1–300)` + `(fis_code: 5–8 digits via /\b\d{5,8}\b/ so legacy 5-digit FIS Alpine codes are preserved)` + optional 4-digit codex locally via Y-coordinate text clustering; immediately discards raw files, names, DOB/YB, and clubs. Rejects U14/U16/non-FIS sheets locally.
* **Anti-Tamper Server Persistence (`POST /api/internal/startlist`):** Opt-in checkbox posts ONLY `{ raceId, codex, sourceKind, entries: [{ b, f }] }` (`< 8 KB` JSON). Server enforces strict rate limiting (`5 req / 10 min` per IP via `@upstash/ratelimit`), requires the parsed 4-digit `codex` to match `daily_races.codex` whenever present, validates via single indexed `WHERE fis_code = ANY($1)` query enforcing $\ge 80\%$ valid FIS U18+ codes, persists via **`INSERT ... ON CONFLICT (race_id) DO NOTHING`** (preventing anonymous overwrites—first valid community upload sticks until live timing overrides it), and displays `COMMUNITY START LIST · UNVERIFIED`.

---

## 4. Legal, Privacy, Security & Technical SEO Requirements

### 4.1 Québec Law 25, Bill 96 & CASL
* **Law 25 Full Force:** Privacy Officer (`Julian Brunet · coach@jbrunet.com`, s. 3.1), under-14 parental consent bar (s. 4.1), cross-border subprocessors including Postgres provider (s. 17), **s. 27 Data Portability** (JSON/CSV within 30 days), **s. 28.1 De-indexation**, 30-day access/rectification SLA (s. 32), exact `localStorage`/`sessionStorage`/`IndexedDB` (`jbrunet_timing_hub_db_v1`) disclosure, and 100% on-device parser disclosure.
* **Governance Artifacts (Committed in `C09` & `C03`):**
  * `docs/compliance/law25-pia.md` (s. 3.3 system overhaul & s. 17 cross-border safeguards)
  * `docs/compliance/incident-register-template.md` (mandatory 5-year Québec retention, exceeding PIPEDA's 24-month floor)
  * `docs/ops/email-dns-casl.md` (migrating `coach@jbrunet.com` off forwarding domain to Google Workspace/Fastmail with aligned `SPF -all`, 2048-bit `DKIM`, `DMARC p=quarantine → p=reject`, `MTA-STS`, `CAA`, plus CASL 6-month inquiry / 2-year client / 3-year consent record ledger and 10-business-day unsubscribe SLA).
* **Bill 96:** Complete 7-pair (14-route) EN/FR-CA parity with French-first adhesion contract (`/fr/conditions`) and zero crawler-blocking IP/`Accept-Language` auto-redirects.

### 4.2 Security Headers & API Protection
* **Static-Safe OWASP Headers (Configured in `next.config.ts` `headers()`):**
  * `Strict-Transport-Security: max-age=86400; includeSubDomains` (promote to `63072000; includeSubDomains; preload` after 7 clean days)
  * **Static-Safe CSP (Zero Per-Request Nonces):** Ship `Content-Security-Policy-Report-Only` in `C03` and **promote to enforcing `Content-Security-Policy` in `C11`** after verifying zero console violations. Use:
    `default-src 'self'; script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; worker-src 'self' blob:; child-src 'self' blob:; connect-src 'self' https://va.vercel-scripts.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none';`
    *(Strictly bans `'unsafe-eval'`, preserves Next.js App Router hydration, supports Safari ESM Web Workers via `child-src`, and allows Vercel Speed Insights.)*
  * `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `X-XSS-Protection: 0`
* **API Hardening:** `X-Robots-Tag: noindex, nofollow, noarchive` on all `/api/:path*` in `next.config.ts`, `Disallow: /api/` in `robots.ts`, Zod `.strict()` + `@upstash/ratelimit` on `/api/internal/*` and `/api/hub/*`.

### 4.3 Technical SEO & Structured Data
* **Permanent `301` Redirects (in `next.config.ts` `redirects()`):** `/shop → /coaching`, `/fr/shop → /fr/coaching`, `/fr/calculateur-points-fis → /calculateur-points-fis`, `/fr/salle-de-chrono → /fr/chrono`.
* **Canonical & Reciprocal `hreflang`:** Central `src/lib/routes.ts` + `buildClusterAlternates()` emitting self-canonical + `en-CA`, `en`, `fr-CA`, `fr`, `x-default`. Fix `/calculateur-points-fis` FAQ link pointing to `/hub` → `/fr/chrono`.
* **Crawl & AI Discovery:** Static-safe `app/sitemap.ts` (14 core routes in `C10`, expanded to 16 indexable URLs in `C11`; static ISO `lastModified` dates), `app/robots.ts`, and `/llms.txt`.
* **Server JSON-LD (`schema-dts`, XSS-safe `\u003c` escaping):**
  * `ProfilePage` + `Person`: Include **both** official FIS fields—**FIS Code (`identifier`)**: `6100596` and **FIS Competitor ID (`sameAs`)**: `https://www.fis-ski.com/DB/general/athlete-biography.html?sectorcode=al&competitorid=256564` *(never put `6100596` in `competitorid=`)*.
  * `WebApplication` (`$0 CAD`, no fabricated `aggregateRating`), 3 `Service` nodes on `/coaching`, `BreadcrumbList`, and 1:1 visible `FAQPage`.

---

## 5. Cross-Cutting 80%-Faster Performance Budget

*Benchmark calibration note:* No CrUX field dataset is currently exposed for jbrunet.com. **Chat `C01` replaces these calibrated reference figures with your repository's exact live measurements** in `.agents/handoffs/baseline.json`, and every subsequent chat (`C02`–`C12`) enforces zero regressions against the prior chat plus monotonic progress toward every v3 ceiling:

| Performance Vector | Reference Baseline | Hard Target v3 Ceiling | Target Reduction | Primary Lever | Automated Verification Gate |
| :--- | :---: | :---: | :---: | :--- | :--- |
| **Cached Route TTFB** | ~500 ms | **$\le 60\text{ ms}$** | `-88.0%` (8.3x) | Next.js 16 `'use cache'` + `cacheComponents` + CDN static shell (no global `proxy.ts`) | Warmed `curl -w "%{time_starttransfer}"` + `x-vercel-cache` |
| **Athlete Lookup API p95** | ~900 ms | **$\le 35\text{ ms}$** | `-96.1%` (25.7x) | Upstash Redis hot cache + Postgres `pg_trgm` GIN index + Fluid Compute pool | 50-query latency script + `EXPLAIN ANALYZE` |
| **`/hub` Morning Race Load** | ~2,400 ms | **$\le 45\text{ ms}$** | `-98.1%` (53.3x) | Nightly `daily_races` + `'use cache'` + zero live fan-out on initial render | Headless Chrome CDP (`CHROME_BIN`) + API timing |
| **Live Poll Viewer API p95** | ~950 ms | **$\le 25\text{ ms}$** | `-97.4%` (38.0x) | Redis soft/hard SWR + NX/PX single-flight lock + post-race freeze | 100-request concurrent burst test (`tests/singleflight-live.test.ts`) |
| **Upstream Poll Fan-Out** | 100 req / 25s | **1 req / 25s** | `-99.0%` (100x) | In-process Promise coalescing + Redis distributed lock | Mock upstream invocation counter assertion (`=== 1`) |
| **Mobile INP (375px, 4x CPU)** | ~335 ms | **$\le 60\text{ ms}$** | `-82.1%` (5.6x) | Timing Web Worker + `@tanstack/react-virtual` + `scheduler.yield()` | `npx lighthouse` + `tests/e2e/run_e2e.mjs` (0 Long Tasks > 50 ms) |
| **Start-List PDF Initial JS** | ~350 KB gz *(est.)* | **0 KB** | `-100.0%` ($\infty$) | Click-spawned ESM Web Worker `import('pdfjs-dist')` | `npx next analyze --output` (or build chunk inspection) |
| **Hero LCP Splash Overhead** | ~1,200 ms | **0 ms** | `-100.0%` ($\infty$) | Remove blocking splash; SSR hero + `next/image` `preload`/`fetchPriority="high"` | `npx lighthouse` via `CHROME_BIN` (Mobile LCP $\le 1.5\text{ s}$ local, CLS = 0.00) |
| **Content/Legal Client JS** | ~180 KB gz | **$\le 32\text{ KB gz}$** | `-82.2%` (5.6x) | Server Components default + `optimizePackageImports` | `npx next analyze export` JSONL bundle gate |
| **Mobile Header Chrome** | 136 px | **$\le 60\text{ px}$** | `-55.9%` (2.3x) | Unified single-row 60px responsive nav | Headless Chrome CDP geometry check (`tests/e2e/run_e2e.mjs`) |

---

## 6. Late-2026 Google Antigravity Remote Agents Workspace & Quota Guardrails

### 6.1 Google AI Pro Quota Optimization (Remote Agents)
1. **Activate Live Quota Telemetry:** Turn on **Context and quota indicator** (App Settings).
2. **Match Thinking Depth to Risk:** Default to **Orchestrator (`Neon Medium` + `Hydrogen`)** for standard chats (`C01–C03, C05, C09–C11`); elevate to **Orchestrator (`Neon High` + `Hydrogen`)** for concurrency/SQL/Worker chats (`C04, C06–C08`); use **Direct `Gemini 4 Neon High`** for `C12` executing its 3 audit tracks sequentially (or via `/swarm` if needed).
3. **Dual Independent Quota Pools:** Keep `useG1Credits` disabled. If the Gemini 5-hour window hits a reset countdown, run an isolated chat on **Claude Sonnet 5.5** (independent pool).
4. **Bounded Chats & Clean Rollbacks:** Always open a fresh chat (`Cmd+N` / `Ctrl+N`), prefix with `/plan`, reference exact files with `@path`, and if edits drift, stop the turn and **discard bad diffs via the right-hand Review pane** (Remote Agents do not support `/rewind`).

### 6.2 Remote Agent Compatibility Guardrails
* **Supported Auto-Loaded Primitives:** Remote Agents reliably auto-load `AGENTS.md` and `.agents/skills/<name>/SKILL.md` (and `.agents/rules/*.md` with comma-separated `globs`).
* **Unsupported in Remote Agents (Omitted Intentionally):** Do **not** rely on local-machine stdio MCP servers (`.agents/mcp_config.json`), `@` messaging to custom subagents (`@perf-auditor`), `/rewind`, `/run-workflow`, or local desktop Chrome v144+ MCP. Instead, keep all hard invariants in `AGENTS.md`, run all browser/Lighthouse checks via **`CHROME_BIN=/usr/bin/google-chrome`**, and treat **`npm run verify:gate`** as the single source of truth for enforcement.

### 6.3 Verbatim Workspace Configuration Files (Install in `C01`)

#### File: `AGENTS.md`
```markdown
# jbrunet.com — Engineering & Compliance Constitution (Late 2026)

## Stack & Framework Invariants
* Next.js 16.4+ patched LTS (App Router, Turbopack default, React 19.3+, TypeScript strict, Tailwind CSS, Vercel Fluid Compute). Do NOT use `output: 'export'`.
* Backend Consolidation: Migrate all `/api/*` endpoints to Next.js TypeScript Route Handlers (`src/app/api/**`) and retire the legacy Python `api/` directory, `tests/backend/`, and `requirements.txt` by `C06`.
* Caching: `cacheComponents: true` and `partialPrefetching: true` enabled in `next.config.ts`. Opt into caching explicitly with `'use cache'`, `cacheLife(...)`, and `cacheTag(...)`.
* Cache Components Rules: NEVER export `dynamic`, `revalidate`, or `fetchCache` (hard build error). Wrap `usePathname()` and `useSearchParams()` in leaf `<Suspense>` boundaries. Use static ISO dates in `sitemap.ts`. Use dual root layouts `src/app/(en)/layout.tsx` and `src/app/(fr)/layout.tsx` (no top-level `app/layout.tsx`) for static `<html lang>`.
* Static Headers & Redirects: Place static OWASP headers, `X-Robots-Tag: noindex` on `/api/:path*`, and `301` redirects in `next.config.ts` (`headers()`/`redirects()`), NOT a global `proxy.ts`. If `proxy.ts` is ever used, delete `middleware.ts` and NEVER export `runtime` in `config`.
* Images: NEVER use deprecated `priority` on `next/image`. Use `preload` (or `loading="eager"` + `fetchPriority="high"`) on ONE hero LCP image per route, always with explicit `sizes`, dimensions, and `images.qualities: [75, 85, 90]` in `next.config.ts`.
* Database & Cache: Private PostgreSQL (`pg` + `attachDatabasePool` from `@vercel/functions`) + Upstash Redis (`@upstash/redis` & `@upstash/ratelimit`). Provide graceful build-time/CI fallbacks when env vars are absent.

## Non-Negotiable Scope, Privacy & Legal Guardrails
1. **FIS U18+ ONLY:** Never ingest, store, or display athletes outside FIS U18+ scope.
2. **ZERO PII IN FIS DB:** Strip `birthdate`, `birth_year`, and `club` at ingestion. `fis_athletes` is private, non-crawlable (`robots.txt` Disallow + `X-Robots-Tag: noindex, nofollow, noarchive`), and rate-limited. Zero public athlete HTML profile pages.
3. **4 NORTH AMERICAN FEEDS ONLY:** `alpinecanadalive.org` (`live-timing.ca`), `live-timing.com`, `live.fis-ski.com`, `vola.ussalivetiming.com`. **FICR Italy is permanently removed**—zero code, copy, FAQ, or footer references permitted.
4. **NO SCRAPING `fis-ski.com`:** Sync FIS Points weekly (Wed 06:00 UTC) and FIS Calendar nightly (04:00 UTC) from official downloadable feeds only. Always display visible `fis-ski.com` attribution links.
5. **ON-DEVICE START-LIST PARSING:** PDF/CSV start lists parse strictly inside a lazy client Web Worker (`isEvalSupported: false`, `enableScripting: false`, 5–8 digit FIS codes). Never upload raw PDFs/names/DOB to servers; persist ONLY validated bare `[{ b, f }]` arrays via `ON CONFLICT DO NOTHING`.
6. **BILINGUAL BILL 96 & LAW 25 PARITY:** Every user-facing feature ships in complete, native EN-CA and FR-CA simultaneously (7 core canonical route pairs + 2 pillar guide pairs). Format French numbers with decimal commas (`34,95`), English with periods (`34.95`). Zero contact forms, zero ad/tracking cookies.

## Cross-Cutting 80%-Faster Mandate
* Every chat MUST benchmark before and after, guarantee ZERO speed/bundle/CWV regressions, and engineer toward >=80% reduction in latency, client JS, and upstream requests.
* Keep Server Components default; push `'use client'` strictly to leaf interactive controls. Never import `pdfjs-dist` or heavy utility barrels on initial render.
* NEVER use per-request CSP nonces on public cached pages; use static-safe strict CSP headers (`script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com`, no `'unsafe-eval'`).

## Session & Verification Discipline
* Execute ONE bounded task per chat (C01–C12). Never modify files outside your prompt's Scope. Never overwrite `.agents/environment.json`.
* Before finishing, run `npm run verify:gate` and write `.agents/handoffs/<CHAT_ID>.json` (< 1.5 KB).
```

#### File: `.agents/rules/01-perf-80-faster.md`
```markdown
---
trigger: glob
globs: "src/**/*.ts, src/**/*.tsx, next.config.ts"
description: Enforces the 80%-Faster Engineering Mandate across Next.js 16 rendering, caching, bundles, and Core Web Vitals.
---

* Default every route and layout component to a React Server Component. Add `'use client'` ONLY to leaf interactive widgets.
* For every public route, target CDN-cached TTFB <= 60ms (`'use cache'` + `cacheLife` + `cacheTag`), Mobile LCP <= 1.5s local, Mobile INP <= 60ms, and CLS = 0.00.
* Never parse large JSON payloads, filter >50 rows, or parse PDFs on the main thread; offload to dedicated ESM Web Workers (`new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })`) and yield heavy UI tasks via `scheduler.yield()` with fallback.
* Never statically import `pdfjs-dist` or unpruned icon barrels (`lucide-react` must remain in `experimental.optimizePackageImports`).
* Never use `priority` on `next/image`; use `preload` or `loading="eager"` with `fetchPriority="high"` strictly on the single above-the-fold LCP image.
* Never disable Vercel CDN static shells via unguarded dynamic `cookies()`/`headers()` reads outside `<Suspense>`, global `proxy.ts`, or per-request CSP nonces.
```

#### File: `.agents/rules/02-fis-math-and-feeds.md`
```markdown
---
trigger: glob
globs: "src/lib/fis/**, src/lib/feeds/**, src/app/api/**, sql/**"
description: Enforces exact 2026/27 FIS Alpine mathematical precision, 4-feed North American scope, single-flight Redis polling, and kill switches.
---

* Official 2026/27 FIS Alpine constants (exact `ROUND_HALF_UP` centisecond rounding):
  * F-values & Max: SL 730 (165 / 2x 330), GS 1010 (220 / 440), SG 1190 (270 / 540), DH 1250 (330 / 660), AC 1360 (270 / 540).
  * Z-value = 0.00; Level Adders: L0/L1 +0.00, L2/L3/L4 +8.00; Floors: L0 0.00, L1 15.00, L1-EQUA 23.00, L2 20.00, L3 23.00, L3-CHL 40.00, L4 60.00.
  * Best-3 Tech (SL/GS): 2 results => x1.20 (+20%), 1 result => x1.44 (+44%). Speed (SG/DH/AC): Best-2, 1 result => x1.20 (+20%).
* Allowed live feeds ONLY: `alpinecanadalive`, `livetiming_com`, `fis_live`, `vola_ussa`. NEVER reference or implement FICR.
* Every live feed poller MUST check its Redis/env kill switch first, short-circuit on `freeze_state = 'official_frozen'`, coalesce in-process Promises, acquire a Redis NX/PX lock (15s TTL) with Lua token-verified release, and serve stale-while-revalidate (25s soft / 300s hard) so 100 concurrent viewers cause at most 1 upstream fetch.
* All cron handlers (`/api/cron/*`) MUST NEVER export `dynamic = 'force-dynamic'` (illegal under `cacheComponents: true`). Read `request.headers.get('authorization')` outside any `try/catch` to verify `Bearer ${process.env.CRON_SECRET}`, and acquire an Upstash Redis lock (`SET lock:cron:<job> <uuid> NX PX 300000`) before mutating state.
```

#### File: `.agents/rules/03-bilingual-seo-bill96.md`
```markdown
---
trigger: glob
globs: "src/app/**/page.tsx, src/app/**/layout.tsx, src/lib/routes.ts, src/lib/i18n/**"
description: Enforces 100% EN/FR-CA Bill 96 parity, unified single-row nav, clean DOM spacing, reciprocal hreflang, and late-2026 JSON-LD rules.
---

* Every canonical route MUST be registered in `src/lib/routes.ts` and emit self-referencing canonical + full reciprocal hreflang (`en-CA`, `en`, `fr-CA`, `fr`, `x-default`).
* Use dual root layouts `src/app/(en)/layout.tsx` (`<html lang="en-CA">`) and `src/app/(fr)/layout.tsx` (`<html lang="fr-CA">`). NEVER implement IP or `Accept-Language` auto-redirects.
* NEVER leave adjacent inline `<span>`/`<a>` tags without explicit flex gaps or whitespace separators (prevents DOM text concatenation).
* Every page MUST render exactly one visible `<h1>` and strictly sequential heading levels (`h1 -> h2 -> h3`).
* Render JSON-LD server-side in `page.tsx` using `schema-dts` types with XSS-safe `<` escaping (`\u003c`). Do NOT add fabricated `aggregateRating` on `SoftwareApplication`/`WebApplication`. Keep `FAQPage` strictly matched 1:1 with visible page Q&A.
* Format all French numbers with decimal commas (`34,95`, `+8,00`) and non-breaking spaces before `%` and `:`.
```

#### File: `.agents/rules/04-law25-security-privacy.md`
```markdown
---
trigger: model_decision
description: Apply when editing privacy policies, terms of use, database migrations, next.config.ts security headers, rate limiting, or client storage/worker code.
---

* Québec Law 25 mandates: Privacy Officer (Julian Brunet · `coach@jbrunet.com`, s. 3.1), under-14 parental consent bar (s. 4.1), cross-border subprocessor disclosure covering Vercel, Upstash Redis, Postgres provider, and Email provider (s. 17), 30-day access/rectification SLA (s. 32), **data portability in JSON/CSV (s. 27)**, and **de-indexation rights (s. 28.1)**.
* Zero ad/tracking cookies. Disclose exact `localStorage`, `sessionStorage`, and IndexedDB (`jbrunet_timing_hub_db_v1`) keys.
* Emit `X-Robots-Tag: noindex, nofollow, noarchive` on all `/api/:path*` responses in `next.config.ts` and enforce `@upstash/ratelimit` sliding-window quotas on `/api/internal/*` and `/api/hub/*`.
* Never expose server-only secrets with `NEXT_PUBLIC_`. Validate all user-pasted feed URLs against the strict 4-host SSRF allowlist.
```

#### File: `.agents/skills/perf-gate/SKILL.md`
```markdown
---
name: perf-gate
description: >-
  Benchmarks Next.js 16.4+ Turbopack client bundles, route TTFB, Lighthouse Core Web Vitals,
  and mobile INP against the 80%-Faster Engineering Mandate using the cloud container's
  CHROME_BIN=/usr/bin/google-chrome. Invoke after any UI, API, caching, or data-layer change via /perf-gate.
---

# 80%-Faster Performance Verification Gate (Remote Agent Cloud Container)

Execute every step in sequence and record exact metrics in `.agents/handoffs/<CHAT_ID>.json`:

1. Run `npm run build` and confirm zero TypeScript errors, zero Cache Components violations, and zero deprecated `next/image` `priority` warnings.
2. Export Turbopack bundle telemetry (requires Next.js 16.4+ & Node 22.18+; fall back to `npm run build` route size table if unavailable):
   `npx next analyze --output && npx next analyze export > .next/diagnostics/bundle.jsonl`
   Verify:
   * Content/legal route client JS <= 32 KB gzipped.
   * `pdfjs-dist` appears in ZERO initial route bundles (lazy Web Worker chunk only).
3. Start the production build (`npm run start`) on `http://localhost:3000`, send one warm-up request per modified route, and measure warmed local TTFB via `curl -s -o /dev/null -w "%{http_code} %{time_starttransfer}\n"`.
4. Run headless Chrome CWV & E2E verification using the container's verified `CHROME_BIN=/usr/bin/google-chrome`:
   * Run `CHROME_PATH=$CHROME_BIN npx lighthouse http://localhost:3000/<route> --chrome-flags="--headless=new --no-sandbox" --form-factor=mobile --output=json --quiet` on each modified route (verify LCP <= 1500ms local, CLS = 0.00, Performance >= 95).
   * Run `node tests/e2e/run_e2e.mjs` against the running server to verify interaction responsiveness (0 Long Tasks > 50ms, INP <= 60ms).
5. Diff every metric against `.agents/handoffs/baseline.json` and the prior chat's handoff. If ANY metric regresses by >3%, remediate before completing the chat.
```

#### File: `.agents/skills/bilingual-a11y-check/SKILL.md`
```markdown
---
name: bilingual-a11y-check
description: >-
  Audits EN/FR-CA Bill 96 parity, DOM text spacing, reciprocal hreflang, WCAG 2.2 AA+
  (2.1.4 shortcuts, 2.4.11 sticky focus, 2.5.8 target size >= 44px, 1.4.6 7:1 snow contrast,
  4.1.3 aria-live), and zero FICR references. Invoke via /bilingual-a11y-check.
---

# Bilingual SEO & WCAG 2.2 AA+ Verification Checklist (Remote Agent Cloud Container)

1. Run `node scripts/verify-gate.mjs --http --routes=<comma-separated-modified-routes>` (or `--strict` in `C11`/`C12`) against the running production server (`http://localhost:3000`).
2. Verify via headless Chrome CDP (`CHROME_BIN=/usr/bin/google-chrome` + `node tests/e2e/run_e2e.mjs`) at 390px and 1280px viewports:
   * **Zero DOM concatenation:** Inspect `document.body.innerText` for merged tokens (`jbrunet.comSTART`, `QCSFX`, `OFFFR`, `FULL NAMEJULIAN`).
   * **Single H1 & Hierarchy:** Every checked route (including `/fr/chrono`) renders exactly one visible `<h1>` with zero skipped heading levels.
   * **Glove-Ready Target Size (WCAG 2.5.8+):** Primary header, filter, and calculator controls measure >= 44x44 CSS px on 390px mobile.
   * **Sticky Focus (WCAG 2.4.11):** Tabbing through links and inputs never obscures the focused control beneath the sticky header (`scroll-margin-top >= 84px`).
   * **Shortcuts (WCAG 2.1.4):** Single-character shortcuts (`/`, `0-8`, `[`, `]`) disable cleanly when the persistent `jb_shortcuts_v1` Toggle is OFF.
   * **Sunlight Contrast (WCAG 1.4.6):** In Snow (light) mode, primary copy and numeric timing readouts pass >= 7:1 contrast.
   * **Live Status (WCAG 4.1.3):** Calculator outputs and live penalty updates announce inside `aria-live="polite"`.
```

#### File: `.agents/skills/handoff-pack/SKILL.md`
```markdown
---
name: handoff-pack
description: >-
  Writes a compact (<1.5 KB) structured JSON handoff artifact to .agents/handoffs/<CHAT_ID>.json
  so the next isolated Antigravity chat starts with zero context bloat. Invoke at the end of every chat via /handoff-pack.
---

# Compact Cross-Chat Handoff Generator

1. Run `git status --short` and `git diff --stat` to list exact modified files.
2. Write `.agents/handoffs/<CHAT_ID>.json` strictly under 1,500 bytes matching this schema:

   {
     "chat_id": "C01",
     "status": "passed",
     "git_commit": "<short-sha>",
     "files_changed": ["path/a.ts"],
     "exports_or_contracts": ["key route/table/function contracts next chat needs"],
     "perf_delta": {
       "ttfb_ms": 48,
       "lcp_ms": 980,
       "inp_ms": 42,
       "cls": 0.0,
       "client_js_kb_gz": 29.4,
       "regression_check": "ZERO_REGRESSIONS"
     },
     "gates_passed": ["typecheck", "lint", "unit", "build", "ficr_zero", "cdp_e2e"],
     "next_chat_prereqs": ["Any env var or migration prerequisite for next chat"]
   }

3. Verify byte length <= 1500 and valid JSON via:
   `node -e "const s=require('fs').readFileSync('.agents/handoffs/<CHAT_ID>.json','utf8'); JSON.parse(s); if(Buffer.byteLength(s)>1500) throw new Error('Too large');"`
```

#### File: `scripts/verify-gate.mjs`
```javascript
#!/usr/bin/env node
// scripts/verify-gate.mjs — Phased Cross-Platform Release, Speed & Compliance Gate for jbrunet.com
import { execSync } from "node:child_process";
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const STRICT = process.argv.includes("--strict");
const RUN_HTTP = process.argv.includes("--http") || STRICT;
const routesArg = process.argv.find((a) => a.startsWith("--routes="));
const BASE_URL = process.env.VERIFY_BASE_URL || "http://localhost:3000";
const failures = [];

function check(name, fn) {
  try {
    fn();
    console.log(`PASS  ${name}`);
  } catch (err) {
    console.error(`FAIL  ${name}: ${err.message}`);
    failures.push({ name, error: err.message });
  }
}

function scanDirectory(dir, regex, hits = []) {
  if (!existsSync(dir)) return hits;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      scanDirectory(full, regex, hits);
    } else if (/\.(ts|tsx|js|jsx|mjs|mdx|json|py)$/.test(entry)) {
      const lines = readFileSync(full, "utf8").split("\n");
      lines.forEach((line, idx) => {
        if (regex.test(line)) hits.push(`${full}:${idx + 1}: ${line.trim()}`);
      });
    }
  }
  return hits;
}

// 1. Static Codebase, Schema & Compliance Invariants
check("TypeScript strict check", () => {
  execSync("npx tsc --noEmit", { stdio: "pipe" });
});

check("ESLint clean", () => {
  execSync("npm run lint", { stdio: "pipe" });
});

check("Zero FICR Italy references in src/ (and legacy api/ if present)", () => {
  const hits = [
    ...scanDirectory("src", /\bficr\b/i),
    ...scanDirectory("api", /\bficr\b/i)
  ];
  if (hits.length > 0 && STRICT) {
    throw new Error(`FICR references found:\n${hits.join("\n")}`);
  }
});

check("Zero deprecated next/image priority prop", () => {
  const hits = scanDirectory("src", /<Image[^>]*\bpriority\b/);
  if (hits.length > 0) {
    throw new Error(`Replace deprecated priority with preload/fetchPriority:\n${hits.join("\n")}`);
  }
});

check("Zero illegal export const dynamic under cacheComponents", () => {
  const hits = scanDirectory("src", /export\s+const\s+(dynamic|revalidate|fetchCache)\s*=/);
  if (hits.length > 0) {
    throw new Error(`Remove segment config exports incompatible with cacheComponents:\n${hits.join("\n")}`);
  }
});

check("No middleware.ts / proxy.ts collision", () => {
  if (existsSync("middleware.ts") && existsSync("proxy.ts")) {
    throw new Error("Both middleware.ts and proxy.ts detected — delete legacy middleware.ts");
  }
});

check("Zero DOB/club columns in private FIS schema", () => {
  if (existsSync("sql/001_private_fis_core.sql")) {
    const sql = readFileSync("sql/001_private_fis_core.sql", "utf8");
    const athleteBlock = sql.match(/CREATE TABLE[^;]*fis_athletes[\s\S]*?;/i)?.[0] || "";
    if (/\b(birth_?year|birth_?date|dob|club)\b/i.test(athleteBlock)) {
      throw new Error("Prohibited PII column (DOB/club) found in fis_athletes DDL");
    }
  }
});

check("Legacy Python Backend Tests (while tests/backend exists prior to C06 retirement)", () => {
  if (existsSync("tests/backend")) {
    execSync("python3 -m unittest discover -s tests/backend -v", { stdio: "pipe" });
  }
});

check("JS/TS Unit & 2026/27 FIS Math Golden Tests", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  if (pkg.scripts?.test) {
    execSync("npm test -- --run", { stdio: "pipe" });
  }
});

// 2. Phased Live HTTP Route, Redirect, Header & Speed Smoke Gates
async function runHttpChecks() {
  const allCanonicalRoutes = [
    "/", "/fr",
    "/hub", "/fr/chrono",
    "/fis-points-calculator", "/calculateur-points-fis",
    "/coaching", "/fr/coaching",
    "/partners", "/fr/partenaires",
    "/privacy", "/fr/confidentialite",
    "/terms", "/fr/conditions",
    "/guides/fis-points-2026-27", "/fr/guides/points-fis-2026-27"
  ];

  const routesToCheck = routesArg
    ? routesArg.replace("--routes=", "").split(",").map((r) => r.trim()).filter(Boolean)
    : allCanonicalRoutes;

  if (STRICT) {
    const shopRes = await fetch(`${BASE_URL}/shop`, { redirect: "manual" });
    if (shopRes.status !== 301 || !shopRes.headers.get("location")?.includes("/coaching")) {
      failures.push({ name: "301 /shop -> /coaching", error: `Got ${shopRes.status} -> ${shopRes.headers.get("location")}` });
    } else {
      console.log("PASS  301 /shop -> /coaching");
    }

    const apiRes = await fetch(`${BASE_URL}/api/internal/athletes?q=brunet`);
    const xRobots = apiRes.headers.get("x-robots-tag") || "";
    if (!xRobots.includes("noindex")) {
      failures.push({ name: "API X-Robots-Tag noindex", error: `Missing noindex on /api/internal/athletes (got: "${xRobots}")` });
    } else {
      console.log("PASS  API X-Robots-Tag noindex");
    }
  }

  for (const route of routesToCheck) {
    // Warm-up request so local TTFB measures cached/warmed response
    await fetch(`${BASE_URL}${route}`);

    const t0 = performance.now();
    const res = await fetch(`${BASE_URL}${route}`);
    const ttfbMs = Math.round(performance.now() - t0);
    const html = await res.text();

    if (res.status !== 200) {
      failures.push({ name: `Route ${route}`, error: `HTTP ${res.status}` });
      continue;
    }
    const h1Count = (html.match(/<h1[\s>]/gi) || []).length;
    if (h1Count !== 1) {
      failures.push({ name: `Single H1 on ${route}`, error: `Found ${h1Count} <h1> elements` });
    }
    if (STRICT) {
      const hasCsp = Boolean(res.headers.get("content-security-policy"));
      if (!res.headers.get("x-content-type-options")?.includes("nosniff") || !hasCsp) {
        failures.push({ name: `OWASP headers on ${route}`, error: "Missing nosniff or enforcing CSP header" });
      }
      if (!html.includes('rel="canonical"') || !html.includes('hreflang="x-default"')) {
        failures.push({ name: `SEO canonical/hreflang on ${route}`, error: "Missing canonical or x-default hreflang in SSR HTML" });
      }
      if (ttfbMs > 120) {
        failures.push({ name: `TTFB budget on ${route}`, error: `${ttfbMs}ms exceeded 120ms local budget` });
      }
    }
  }
  console.log(`Checked ${routesToCheck.length} route(s) (strict=${STRICT}).`);
}

if (RUN_HTTP) {
  await runHttpChecks();
}

if (failures.length > 0) {
  console.error(`\nGATE FAILED (${failures.length} issues)`);
  process.exit(1);
}
console.log("\nALL AUTOMATED VERIFICATION GATES PASSED.");
```

---

## 7. Complete 12-Chat Execution Blueprint (`C01` → `C12`)

*Always open a **brand-new chat**, set the branch selector to **`v3-upgrade`**, start with **`/plan`**, review the plan artifact before proceeding, run `npm run verify:gate`, write `.agents/handoffs/C0X.json` (`< 1,500 bytes`), and commit/push via the Review pane. All 12 prompts read `@IMPLEMENTATION_PLAN.md` from the repository root.*

### Chat `C01` — Antigravity Workspace Bootstrap, Next.js 16.4+ Check, `vercel.json` Audit & Baseline
*Model:* Orchestrator (`Neon Medium` + `Hydrogen`)
```text
/plan
Read @IMPLEMENTATION_PLAN.md (Sections 0, 3.1, 5 & 6). Ensure we are on branch `v3-upgrade`.
1. Inspect package.json, next.config.*, vercel.json, and current directory structure (`src/` vs `app/` vs `api/`).
   - Verify Node.js (`>= 22.18`) and Next.js version (upgrade Next.js to `16.4+` if on an earlier 16.x release so `partialPrefetching: true` and `npx next analyze export` work).
   - Verify `next.config.*` does NOT set `output: 'export'` (remove it if present), and add `images: { qualities: [75, 85, 90] }`.
   - Inspect `vercel.json` and log any existing `/api/*` rewrites pointing to `api/index.py` inside `C01.json` so `C03`–`C05` avoid rewrite collisions.
   - Keep `.agents/environment.json` completely intact.
2. Create verbatim from Section 6.3: `AGENTS.md`, `.agents/rules/01-perf-80-faster.md` through `04-law25-security-privacy.md` (comma-separated `globs`), `.agents/skills/perf-gate/SKILL.md`, `bilingual-a11y-check/SKILL.md`, `handoff-pack/SKILL.md`, and `scripts/verify-gate.mjs` (wired as `"verify:gate"` in `package.json`).
3. Fix or quarantine the 8/204 pre-existing mock HTML drift failures in `tests/e2e/mock_server.mjs` so `node tests/e2e/run_e2e.mjs --self-test` passes cleanly. Do NOT modify user-facing pages yet.
4. Run `npm run build` and `npx next analyze --output`, measure baseline route JS sizes and warmed local TTFB, and save to `.agents/handoffs/baseline.json`.
5. Run `/handoff-pack` to write `.agents/handoffs/C01.json` (<1,500 bytes).
```

### Chat `C02` — Dual Root Layouts, Unified 60px Nav, LCP Splash Removal & WCAG 2.2 Core
*Model:* Orchestrator (`Neon Medium` + `Hydrogen`)
```text
/plan
Read @IMPLEMENTATION_PLAN.md (Sections 1, 3.1, 5) and @.agents/handoffs/C01.json.
1. Establish dual root layouts `src/app/(en)/layout.tsx` (`<html lang="en-CA">`) and `src/app/(fr)/layout.tsx` (`<html lang="fr-CA">`) with no top-level `app/layout.tsx` so `<html lang>` stays statically cached on Vercel CDN.
2. Collapse stacked dual navigation bars into one unified sticky 60px header (JBRUNET.COM + 5 canonical EN/FR links + Snow/Dark toggle + real `<Link>` FR/EN switcher + mobile drawer <768px). Wrap any `usePathname()` leaf component in `<Suspense>`. Remove residual `COACHING VOTE ->` on `/`.
3. Remove the blocking `START GATE / LOADING` splash overlay from initial SSR HTML, honor `prefers-reduced-motion`, and replace any deprecated `next/image` `priority` prop with `preload` / `fetchPriority="high"` + explicit `sizes`.
4. Fix all DOM text concatenations site-wide (`jbrunet.comSTART GATE`, `QCSFX OFFFR`, `FULL NAMEJULIAN HYUN BRUNET`, `DISCIPLINESLGSSGDHAC`, `1020304050607080`, `FIS 610059600:00.00`) using semantic lists/radiogroups, block kickers, `<details><summary>` FAQs, and spaced `aria-hidden` dividers. Ensure `/fr/chrono` renders exactly one visible `<h1>`.
5. Add shared persisted `jb_shortcuts_v1` toggle (`KEYS ON/OFF` & `RACCOURCIS : ON/OFF`) to both `/` and `/hub` (`/fr/chrono`) with input focus guards + `Cmd/Ctrl+K`, plus global `scroll-margin-top: 84px` and debounced `aria-live="polite"`.
6. Run `/perf-gate`, `/bilingual-a11y-check` (`--routes=/,/hub,/fr/chrono,/fis-points-calculator,/calculateur-points-fis`), `npm run verify:gate`, and `/handoff-pack` (`C02.json`).
```

### Chat `C03` — Static-Safe OWASP Headers (`next.config.ts`), Rate Limiting & DNS/CASL Runbook
*Model:* Orchestrator (`Neon Medium` + `Hydrogen`)
```text
/plan
Read @IMPLEMENTATION_PLAN.md (Sections 3.1, 4.1 & 4.2) and @.agents/handoffs/C02.json.
1. Configure static-safe OWASP headers directly in `next.config.ts` `headers()` (avoiding global `proxy.ts` serverless overhead; delete any legacy `middleware.ts`): staged HSTS `max-age=86400; includeSubDomains`, `Content-Security-Policy-Report-Only` (`default-src 'self'; script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; worker-src 'self' blob:; child-src 'self' blob:; connect-src 'self' https://va.vercel-scripts.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none';`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `X-XSS-Protection: 0`.
2. Emit `X-Robots-Tag: noindex, nofollow, noarchive` on `/api/:path*` in `next.config.ts` `headers()` and disallow `/api/` in `robots.ts`.
3. Migrate/harden `/api/hub/interest` as a Next.js TypeScript Route Handler (`src/app/api/hub/interest/route.ts`) with Zod `.strict()` and `@upstash/ratelimit` (429 on abuse). Scope any `vercel.json` `/api/*` Python rewrite so `/api/hub/interest` routes cleanly to Next.js.
4. Create `docs/ops/email-dns-casl.md` detailing the cutover of `coach@jbrunet.com` off domain forwarding onto Google Workspace/Fastmail (aligned `SPF -all`, 2048-bit `DKIM`, `DMARC p=quarantine → p=reject`, `MTA-STS`, `CAA`) and the CASL 6-month inquiry / 2-year client / 3-year consent ledger.
5. Run `npm run verify:gate` and `/handoff-pack` (`C03.json`).
```

### Chat `C04` — Private FIS U18+ Database, Weekly Sync & Lookup API (TypeScript)
*Model:* Orchestrator (`Neon High` + `Hydrogen`)
```text
/plan
Read @IMPLEMENTATION_PLAN.md (Sections 3.1 & 3.2) and @.agents/handoffs/C03.json.
1. Create `sql/001_private_fis_core.sql` verbatim from Section 3.2 (`pg_trgm`, `unaccent`, `public.immutable_unaccent`, `fis_lists`, `fis_athletes` with zero DOB/club columns, `daily_races`, `race_feed_links`, `race_startlists`).
2. Wire `pg` + `attachDatabasePool` from `@vercel/functions` for Vercel Fluid Compute, with graceful build-time/CI fallback when `DATABASE_URL` or Upstash env vars are absent.
3. Build weekly Next.js Route Handler `/api/cron/fis-points` (do NOT export `dynamic = 'force-dynamic'`; read `request.headers.get('authorization')` outside any `try/catch` to verify `CRON_SECRET`; guard with Upstash Redis lock `SET lock:cron:fis-points <uuid> NX PX 300000` + Lua release) to ingest official downloadable FIS Points List CSVs (U18+ only, stripping DOB/clubs). Register `"0 6 * * 3"` in `vercel.json` `crons` and ensure `vercel.json` Python rewrites do not intercept `/api/cron/*` or `/api/internal/*`.
4. Build `/api/internal/athletes?q=...` in TypeScript with Upstash Redis hot cache + multi-token Postgres search (splitting `q` on whitespace with `AND search_norm LIKE '%' || $i || '%'` so both `"julian brunet"` and `"BRUNET Julian"` hit the `gin_trgm_ops` index), `q.length >= 3`, max 8 rows, minimal JSON projection, and `@upstash/ratelimit` (`30 req / 60s`). Target p95 <= 35ms.
5. Run `npm run verify:gate` and `/handoff-pack` (`C04.json`).
```

### Chat `C05` — Pre-Cached `daily_races`, 3-Tier Linker & Post-Race Freeze
*Model:* Orchestrator (`Neon Medium` + `Hydrogen`)
```text
/plan
Read @IMPLEMENTATION_PLAN.md (Sections 3.1, 3.2 & 3.4) and @.agents/handoffs/C04.json.
1. Build nightly Next.js Route Handler `/api/cron/fis-calendar` (do NOT export `dynamic = 'force-dynamic'`; read `request.headers.get('authorization')` outside any `try/catch`; guard with Upstash Redis lock `SET lock:cron:fis-calendar <uuid> NX PX 300000` + Lua release) syncing official FIS Calendar feeds into `daily_races` with mandatory `fis_results_url` attribution AND purging expired start lists (`DELETE FROM race_startlists WHERE expires_at < NOW()`). Register `"0 4 * * *"` in `vercel.json` `crons`.
2. Update `/hub` and `/fr/chrono` to read `daily_races` via `'use cache'` (`cacheLife('minutes')`) with graceful CI fallback when `DATABASE_URL` is absent, achieving `<= 45ms` morning load with `AWAITING TIMING LINK` badges and zero live fan-out on initial render.
3. Implement the 3-tier race linker writing to `race_feed_links` (Tier 1 exact 4-digit codex, Tier 2 composite date+nation+discipline+gender + venue trigram >= 0.72 + NA resort alias map, Tier 3 coach-assisted link) and `provisional_complete` → `official_frozen` archival into `daily_races.frozen_payload`.
4. Run `/perf-gate`, `npm run verify:gate`, and `/handoff-pack` (`C05.json`).
```

### Chat `C06` — Single-Flight Redis Poller, 4 NA Feeds, `FICR` Removal & Python `api/` Retirement
*Model:* Orchestrator (`Neon High` + `Hydrogen`)
```text
/plan
Read @IMPLEMENTATION_PLAN.md (Sections 2, 3.1, 3.3 & 3.4) and @.agents/handoffs/C05.json.
1. Implement Two-Layer Single-Flight Coalescing in TypeScript (in-process `Map<string, Promise>` + Upstash Redis `SET lock:live:<race_id> <uuid> NX PX 15000` + atomic Lua token-checking release + `25s` soft TTL with 0–3s jitter + `300s` hard stale-if-error fallback). Add concurrent burst unit test (`tests/singleflight-live.test.ts`) proving 100 concurrent requests = 1 upstream fetch.
2. Build 4 Zod-validated NA adapters in TypeScript behind Redis/env kill switches (`FEED_ENABLED_ACA`, `FEED_ENABLED_LIVETIMING`, `FEED_ENABLED_FISLIVE`, `FEED_ENABLED_VOLA=false` default-OFF) with transparent `User-Agent` and visible outbound attribution links.
3. Permanently remove ALL `FICR` Italy code, parsers, copy, FAQs, and footer references across the entire repo.
4. Build SSRF-hardened URL validator (strict 4-host allowlist, `redirect: 'manual'`, 5s timeout, 2 MB cap, private-IP CIDR rejection) for Paste URL and Tier 3 Link Race.
5. Port any remaining FIS math and API regression tests from `tests/backend/` into Vitest/Node unit tests (`npm test`), verify 100% pass, and **retire/delete the legacy Python rewrite block in `vercel.json`, `api/`, `tests/backend/`, and `requirements.txt`** so all `/api/*` routes live exclusively in Next.js TypeScript.
6. Run `npm run verify:gate` and `/handoff-pack` (`C06.json`).
```

### Chat `C07` — Client-Side FIS U18+ Start-List PDF/CSV Importer
*Model:* Orchestrator (`Neon High` + `Hydrogen`)
```text
/plan
Read @IMPLEMENTATION_PLAN.md (Section 3.5) and @.agents/handoffs/C04.json + @.agents/handoffs/C05.json.
1. Build a click-spawned ESM Web Worker (`pdfjs-dist` dynamically imported with `isEvalSupported: false` and `enableScripting: false`, self-hosted worker in `public/workers/`, 0 KB initial JS) parsing FIS U18+ PDF/CSV start lists 100% locally in the browser; match 5-to-8 digit FIS codes (`/\b\d{5,8}\b/`) so legacy 5-digit FIS Alpine codes are preserved; discard raw files/names/DOB/clubs immediately; reject U14/U16/non-FIS sheets locally.
2. Add opt-in checkbox ("Share bib order with today's race room") posting ONLY bare `{ raceId, codex, sourceKind, entries: [{ b, f }] }` (<8 KB JSON) to `/api/internal/startlist`.
3. Harden `/api/internal/startlist` in TypeScript: enforce `@upstash/ratelimit` (`5 req / 10 min` per IP), verify parsed 4-digit `codex` matches `daily_races.codex` when present, validate via single indexed `WHERE fis_code = ANY($1)` query enforcing `>= 80%` valid FIS U18+ codes, persist via `INSERT ... ON CONFLICT (race_id) DO NOTHING` (preventing anonymous overwrites), render `COMMUNITY START LIST · UNVERIFIED` badge + Sum B penalty floor, and auto-override when live timing attaches.
4. Run `/perf-gate` (confirm 0 KB `pdfjs-dist` in initial bundles), `npm run verify:gate`, and `/handoff-pack` (`C07.json`).
```

### Chat `C08` — 80% Faster Mobile UX, Hybrid `IndexedDB` & On-Hill Ergonomics
*Model:* Orchestrator (`Neon High` + `Hydrogen`)
```text
/plan
Read @IMPLEMENTATION_PLAN.md (Sections 1.1, 3.1 & 5) and @.agents/handoffs/C02.json + @.agents/handoffs/C06.json.
1. Optimize mobile INP to `<= 60ms` (0 Long Tasks > 50ms): Timing Web Worker for sort/filter, `@tanstack/react-virtual` for >40-row lists, `scheduler.yield()`, and hybrid `IndexedDB` (`jbrunet_timing_hub_db_v1`) caching only `SET MY FIS`, pinned team rosters, and recently viewed races.
2. Implement High-Glare Snow Light Mode (`#FFFFFF`/`#0A0A0A`, >=7:1 AAA contrast) + Soft Obsidian Dark Mode (`#121212`/`#F1F1F1`), `>=48px` bottom thumb-zone targets, non-color delta arrows (`▼`/`▲`), Team Roster Pinning, `RUN 1 ESTIMATE · DOUBLED` toggle, and cache staleness badges.
3. Wire 1-tap `/hub` → Calculator Run 2 deep links (`?disc=&t0=&pen=&r1=&target=`), wrapping the `useSearchParams()` leaf reader inside `<Suspense>` so static prerendering succeeds under `cacheComponents: true`, and add cookieless `web-vitals` RUM.
4. Run `/perf-gate`, `/bilingual-a11y-check` (`--routes=/hub,/fr/chrono,/fis-points-calculator,/calculateur-points-fis`), `npm run verify:gate`, and `/handoff-pack` (`C08.json`).
```

### Chat `C09` — 14-Route Bilingual Parity, Law 25 Governance & `/shop → /coaching`
*Model:* Orchestrator (`Neon Medium` + `Hydrogen`)
```text
/plan
Read @IMPLEMENTATION_PLAN.md (Sections 1.2, 4.1, 4.3) and @.agents/handoffs/C02.json + @.agents/handoffs/C03.json.
1. Launch and pre-render all 14 core canonical SSR/ISR routes under `src/app/(en)/` and `src/app/(fr)/` with exact `<html lang="en-CA">` / `<html lang="fr-CA">` parity (including `/fr`, `/fr/confidentialite`, `/fr/conditions`) and zero untranslated EN fragments in FR copy.
2. Add permanent `301` redirects in `next.config.ts` `redirects()` (`/shop → /coaching`, `/fr/shop → /fr/coaching`, `/fr/calculateur-points-fis → /calculateur-points-fis`, `/fr/salle-de-chrono → /fr/chrono`). Fix `/calculateur-points-fis` FAQ link to point to `/fr/chrono`.
3. Update `/privacy` & `/fr/confidentialite` with Law 25 s. 27 Data Portability, s. 28.1 De-indexation, Postgres subprocessor, and on-device parser disclosures; ensure Bill 96 French-first adhesion contract on `/fr/conditions`; commit `docs/compliance/law25-pia.md` and `docs/compliance/incident-register-template.md` (5-year retention).
4. Upgrade `/coaching` & `/fr/coaching` with structured deliverables, Codex `0484` line-geometry preview, pre-filled `mailto:coach@jbrunet.com`, 1-tap `COPY EMAIL`, 24–48h SLA, and FIS U18+ eligibility note.
5. Run `/bilingual-a11y-check`, `npm run verify:gate`, and `/handoff-pack` (`C09.json`).
```

### Chat `C10` — Technical SEO, Reciprocal `hreflang` & Server JSON-LD
*Model:* Orchestrator (`Neon Medium` + `Hydrogen`)
```text
/plan
Read @IMPLEMENTATION_PLAN.md (Sections 3.1 & 4.3) and @.agents/handoffs/C09.json.
1. Implement central `src/lib/routes.ts` and `buildClusterAlternates()` emitting self-canonical + reciprocal `en-CA`, `en`, `fr-CA`, `fr`, `x-default` across all 14 core canonical routes.
2. Implement static-safe `app/sitemap.ts` (using static ISO `lastModified` dates—never unguarded `new Date()`), `app/robots.ts`, and `/llms.txt`.
3. Emit XSS-safe (`\u003c`) server-rendered JSON-LD (`schema-dts`): `ProfilePage` + `Person` with **both** official FIS fields—FIS Code `identifier: "6100596"` AND FIS Competitor ID `sameAs: "https://www.fis-ski.com/DB/general/athlete-biography.html?sectorcode=al&competitorid=256564"` (never put `6100596` in `competitorid=`)—plus `WebApplication` (`$0 CAD`, no fabricated `aggregateRating`), 3 `Service` nodes on `/coaching`, per-page `BreadcrumbList`, and 1:1 synced `FAQPage`.
4. Run `npm run verify:gate` and `/handoff-pack` (`C10.json`).
```

### Chat `C11` — Bilingual Pillar Guides, Open Data, Print Kit & Enforcing CSP Promotion
*Model:* Orchestrator (`Neon Medium` + `Hydrogen`)
```text
/plan
Read @IMPLEMENTATION_PLAN.md (Sections 1.2, 2 & 4.2) and @.agents/handoffs/C10.json.
1. Publish canonical EN + FR-CA pillar guides (`/guides/fis-points-2026-27` and `/fr/guides/points-fis-2026-27`) covering 2026/27 Best-3 rules, Speed +20%/+44% surcharges, +8.00 adder, First-Year U18 Québec/Canada Parent Transition Guide, and Eastern Canadian venues; register both in `src/lib/routes.ts` and `app/sitemap.ts` (bringing total indexable URLs to 16).
2. Publish read-only, zero-PII `/api/fis-rules.json` (2026/27 F-values, Max/2xMax caps, floors, adders, `Z = 0.00`, weekly cadence).
3. Add clean 1-page `@media print` CSS on `/partners` and `/fr/partenaires` and prune any remaining dead code/bundle bloat (ensure content/legal client JS `<= 32 KB gz`).
4. Verify zero CSP console violations via headless Chrome (`CHROME_BIN=/usr/bin/google-chrome`) and **promote `Content-Security-Policy-Report-Only` to enforcing `Content-Security-Policy`** in `next.config.ts` `headers()`.
5. Run `/perf-gate`, `/bilingual-a11y-check` (`--strict`), `npm run verify:gate`, and `/handoff-pack` (`C11.json`).
```

### Chat `C12` — Final Release QA, Sequential 3-Track Audit & Sign-Off
*Model:* Direct `Gemini 4 Neon High` *(run the 3 audit tracks sequentially in Remote Agents, or via `/swarm` if needed)*
```text
/plan
Read @IMPLEMENTATION_PLAN.md and @.agents/handoffs/baseline.json through C11.json.
1. Run `npm run verify:gate -- --strict`, `node tests/e2e/run_e2e.mjs --self-test` (using `CHROME_BIN=/usr/bin/google-chrome`), and full 2026/27 FIS math unit tests (`ROUND_HALF_UP`, F-values, `L1-EQUA`, `L3-CHL`, `Z=0.00`, `+8.00` adder, Best-3 `+20%`/`+44%`, `2xMax`). Confirm legacy Python `api/`, `tests/backend/`, `requirements.txt`, and Python `vercel.json` rewrites are fully retired.
2. Execute 3 read-only audit tracks sequentially (or via `/swarm` if needed):
   - Track A (SEO/i18n): all 16 routes, dual `<html lang>` layouts, single `<h1>`, 4 `301` redirects, reciprocal `hreflang`, JSON-LD (`identifier: 6100596` + `sameAs` `competitorid=256564`).
   - Track B (Security/Compliance): zero `FICR`, enforcing static-safe `Content-Security-Policy` (including Safari `child-src` & Vercel Speed Insights), OWASP headers, `X-Robots-Tag`, Law 25/Bill 96 artifacts.
   - Track C (Performance/CWV): run `CHROME_PATH=$CHROME_BIN npx lighthouse` + `npx next analyze` and compare final Turbopack bundles, warmed TTFB, LCP, INP, CLS against `baseline.json` confirming >=80% improvements and ZERO regressions.
3. Output the final Release Readiness Scorecard (`Live Dec 10 7.5 → Target v3 9.5`) and save `.agents/handoffs/release-v3-signoff.json` + `.agents/handoffs/C12.json`.
```

---

## 8. Post-Deploy Governance Checklist (Outside Repository)

1. **Upstream Permission & Courtesy Outreach:** Contact FIS Digital / Marketing (formal non-commercial coaching access to `live.fis-ski.com`), MEC Timing (`info@mectiming.org` for `alpinecanadalive.org`/`live-timing.ca`), Split Second Sports Timing (`live-timing.com`), and U.S. Ski & Snowboard / VOLA (keep `FEED_ENABLED_VOLA=false` until written clearance).
2. **Email Authentication DNS Cutover:** Execute `docs/ops/email-dns-casl.md` to move `coach@jbrunet.com` off forwarding onto Google Workspace or Fastmail with aligned `SPF -all`, 2048-bit `DKIM`, and `DMARC` (`p=quarantine` for 14 days → `p=reject`).
3. **Search Console, Cron Secrets & Real-User CWV Telemetry:** Set `CRON_SECRET` in Vercel project settings and trigger a fresh deployment (Vercel snapshots `CRON_SECRET` at build time). Submit `https://www.jbrunet.com/sitemap.xml` in Google Search Console, inspect `/fr`, `/coaching`, `/fr/confidentialite`, and `/fr/conditions` (confirming `/shop` 301s cleanly), and enable **Vercel Speed Insights** to track mobile and desktop p75 LCP, INP, and CLS immediately.
