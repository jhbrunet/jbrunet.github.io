# jbrunet.com — Complete AI-Optimized Audit & Implementation Plan (v2 → v3)

**Repository:** `jhbrunet/jbrunet.github.io`  
**Working Branch:** `v3-upgrade` (NEVER commit directly to default production branch)  
**Agent Runtime:** Google Antigravity Remote Agents (`Orchestrator: Gemini 4 Neon` + `Executor: Gemini 4 Hydrogen`, Google AI Pro Plan)  
**Baseline Rating (Audit v2):** `7.4 / 10` (`7.375` exact)  
**Target Rating (Audit v3):** `9.4 / 10` across all 14 routes and all 8 audit dimensions  
**App Eligibility Scope:** **FIS U18+ ONLY** (age 16+, birth years `2010` and older for 2026/27). Non-FIS, U14, and U16 start lists are rejected at the browser gate.  
**Non-Negotiable Performance Mandate:** Every implementation or update, regardless of scope, must target an **80% reduction in latency, payload, or main-thread blocking work** relative to the pre-edit baseline captured in `.agents/handoffs/baseline.json`.

---

## 1. Site-Wide 8-Dimension & Per-Route Targets (v2 → v3)

### 1.1 Eight-Dimension Scorecard
| Audit Dimension | Weight | v2 (/10) | v3 Target | Key Deliverables Required for 9.0+ |
| :--- | :---: | :---: | :---: | :--- |
| **Content Quality, E-E-A-T & Empirical Accuracy** | 15% | 9.4 | **9.7** | Automated 2026/27 FIS math unit tests, bilingual pillar guides, zero-PII `/api/fis-rules.json` |
| **UX, UI Design & Interactive Ergonomics** | 15% | 8.1 | **9.4** | Unified 60px nav, 7:1 Snow Mode + Obsidian Dark Mode, `>=48px` gloved thumb targets, Team Roster Pinning, `/hub` → Calc deep links, client-side PDF start-list importer |
| **Accessibility (WCAG 2.1 / 2.2 AA+)** | 10% | 7.2 | **9.5** | Zero DOM text concatenation, shared `jb_shortcuts_v1` toggle on `/` AND `/hub` (WCAG 2.1.4), `scroll-margin-top: 84px` (2.4.11), `aria-live="polite"` (4.1.3), `>=44px` targets (2.5.8) |
| **Technical SEO, Crawlability & Bilingual i18n** | 20% | 6.8 | **9.5** | 14 symmetric SSR/ISR routes (`en-CA`/`fr-CA`), `301 /shop → /coaching`, self-canonical + reciprocal `hreflang`/`x-default`, `sitemap.ts`, `robots.ts`, server JSON-LD, `/llms.txt` |
| **Architecture, Tech Stack & IA** | 10% | 6.8 | **9.3** | Hybrid private Postgres + Upstash Redis single-flight poller, pre-cached `daily_races`, 3-tier race linker, drop `FICR`, unified nav IA |
| **Legal, Privacy & Regulatory Compliance** | 10% | 6.8 | **9.3** | Pre-rendered EN/FR legal routes (Bill 96 French-first), Law 25 s. 3.2/17/27/28.1/32, stripped-PII DB, zero server PDF storage, 5-year Incident Register, MEC Timing outreach |
| **Web Performance, CWV & Mobile Readiness** | 10% | 6.6 | **9.3** | 80% faster mandate: remove blocking splash, LCP ≤ 1.8s, INP ≤ 60ms, CLS ≤ 0.02, `<45ms` cached `/hub` load, Web Workers + `@tanstack/react-virtual` + `scheduler.yield()` |
| **Security Posture & Third-Party Risk** | 10% | 6.5 | **9.2** | OWASP headers (`HSTS`, `CSP`, `X-Frame-Options`, `nosniff`), `@upstash/ratelimit` + Zod `.strict()`, SSRF allowlist, per-feed kill switches, DNS `SPF`/`DKIM`/`DMARC`/`MTA-STS`/`CAA` |
| **Overall Weighted Score** | **100%** | **7.4** | **9.4** | **+2.0 net lift across all 8 dimensions** |

### 1.2 Per-Route Target Matrix (14 Symmetric SSR/ISR Routes)
| EN Route (`<html lang="en-CA">`) | FR-CA Route (`<html lang="fr-CA">`) | v2 Score | v3 Target |
| :--- | :--- | :---: | :---: |
| `/` | `/fr` | 7.5 / — | **9.4** |
| `/fis-points-calculator` | `/calculateur-points-fis` | 8.1 / 8.2 | **9.6** |
| `/hub` | `/fr/chrono` | 7.3 / CSR | **9.4** |
| `/coaching` *(301 from `/shop`)* | `/fr/coaching` *(301 from `/fr/shop`)* | 6.7 / — | **9.2** |
| `/partners` | `/fr/partenaires` | CSR | **9.2** |
| `/privacy` | `/fr/confidentialite` | CSR | **9.4** |
| `/terms` | `/fr/conditions` | CSR | **9.4** |

*(Additional SEO pillar routes added in `C11`: `/guides/fis-points-2026-27` and `/fr/guides/points-fis-2026-27`.)*

---

## 2. Exact 2026/27 FIS Mathematical & Empirical Specification (Regression Spec)

Every PR and release must pass automated unit tests verifying these exact 2026/27 FIS Alpine Rules:

1. **Rounding Rule:** Official FIS centisecond / hundredth-point rounding (`ROUND_HALF_UP` to 2 decimal places).
2. **Race Points Formula:**
   $$P = F \times \left(\frac{T_x}{T_0} - 1\right)$$
   - `T_x` = Competitor time (seconds), `T_0` = Winner time (seconds), `F` = Official 2026/27 discipline F-value.
3. **Penalty Formula:**
   $$\text{Penalty} = \frac{A + B - C}{10} + Z + \text{Category Adder}$$
   - `A` = Sum of best 5 FIS points among top 10 finishers at finish.
   - `B` = Sum of best 5 FIS points among top 10 competitors at start.
   - `C` = Sum of race points of the 5 competitors used in `A`.
   - `Z = 0.00` (explicitly defined and displayed in both EN and FR).
4. **2026/27 Category Floors & Adders:**
   - `L1-EQUA`: Floor `23.00` / Adder `+0.00`
   - `L3-CHL` (`CHL, CIT, CITWC`): Floor `40.00` / Adder `+8.00`
   - Exact Target Time slider floor reconciliation (e.g., `10.70 + 24.25 = 34.95`, never rounded to `24.3`).
5. **List Calculation & Cadence:**
   - Weekly **Tuesday / Thursday** official FIS list publication cadence.
   - **Best-3** calculation rules (average of best 3 results) with **Speed +20%** single-result surcharge and **+44%** surcharge rules accurately modeled and documented.
   - `2xMax` ceiling rules preserved.
6. **Locale Formatting:**
   - `en-CA`: Period decimal separator (`24.25`, `+8.00`, `1:50.63`).
   - `fr-CA`: Comma decimal separator (`24,25`, `+8,00`, `1:50,63`) across 100% of prose, tables, sliders, and live readouts.

---

## 3. Target Data, Caching & Live-Timing Architecture

### 3.1 Hybrid Private Database (`Postgres` / `Supabase` + `Upstash Redis`)
* **Why Hybrid:** Keeping the full 10,000+ FIS U18+ roster strictly server-side prevents trivial bulk scraping via DevTools while keeping the initial client bundle tiny. Browser `IndexedDB` (`jbrunet_timing_hub_db_v1`) caches *only* `SET MY FIS`, pinned team rosters, and recently viewed races for instant offline chairlift UX.
* **Weekly FIS Points Sync (Tue/Thu Cron — 100% Legal):**
  - Pulls official downloadable FIS Points List CSV/ZIP feeds (explicitly permitted by FIS Data Access for Developers with visible attribution + link to `fis-ski.com`).
  - Retains all FIS-eligible athletes (including U18s ages 16–17 so `(A + B - C) / 10` math works).
  - **PII Minimization:** Strip exact birth dates (`DOB`), clubs, and addresses on ingest. Store *only* `fis_code`, `name`, `nation`, `gender`, and discipline points.
* **Private Lookup API (`/api/internal/athletes`):**
  - Response headers: `X-Robots-Tag: noindex, nofollow`, `Cache-Control: private, max-age=60`.
  - Blocked in `robots.txt` (`Disallow: /api/`).
  - Input validation: `q.length >= 3`, max `8` results returned, minimal JSON projection.
  - Rate limit: `@upstash/ratelimit` (`30 req / 60s` per IP).
  - **Hard Rule:** NEVER generate public, SEO-indexed `/athlete/[id]` profile pages.

### 3.2 Core SQL Schema (`sql/001_private_fis_core.sql`)
```sql
CREATE TABLE IF NOT EXISTS fis_athletes (
  fis_code       VARCHAR(10) PRIMARY KEY,
  full_name      TEXT NOT NULL,
  name_norm      TEXT NOT NULL, -- unaccented lowercase for fast trigram/prefix search
  nation         VARCHAR(3) NOT NULL,
  gender         CHAR(1) NOT NULL CHECK (gender IN ('M', 'W')),
  pts_sl         NUMERIC(6,2),
  pts_gs         NUMERIC(6,2),
  pts_sg         NUMERIC(6,2),
  pts_dh         NUMERIC(6,2),
  pts_ac         NUMERIC(6,2),
  list_number    INTEGER NOT NULL,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fis_athletes_name_norm ON fis_athletes (name_norm text_pattern_ops);

CREATE TABLE IF NOT EXISTS daily_races (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  race_date         DATE NOT NULL,
  fis_codex         VARCHAR(10),
  venue_display     TEXT NOT NULL,
  venue_normalized  TEXT NOT NULL,
  nation            VARCHAR(3) NOT NULL,
  discipline        VARCHAR(4) NOT NULL CHECK (discipline IN ('SL', 'GS', 'SG', 'DH', 'AC')),
  gender            CHAR(1) NOT NULL CHECK (gender IN ('M', 'W')),
  category          VARCHAR(12) NOT NULL,
  status            VARCHAR(16) NOT NULL DEFAULT 'scheduled'
                    CHECK (status IN ('scheduled', 'live_r1', 'intermission', 'live_r2', 'official_frozen')),
  timing_source     VARCHAR(16) CHECK (timing_source IN ('aca_live', 'live_timing', 'fis_live', 'vola_ussa')),
  external_race_id  TEXT,
  external_url      TEXT,
  is_frozen         BOOLEAN NOT NULL DEFAULT FALSE,
  last_synced_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (race_date, fis_codex)
);
CREATE INDEX IF NOT EXISTS idx_daily_races_date ON daily_races (race_date);

CREATE TABLE IF NOT EXISTS race_snapshots (
  race_id        UUID PRIMARY KEY REFERENCES daily_races(id) ON DELETE CASCADE,
  payload_json   JSONB NOT NULL,
  is_official    BOOLEAN NOT NULL DEFAULT FALSE,
  captured_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS community_startlists (
  race_id        UUID PRIMARY KEY REFERENCES daily_races(id) ON DELETE CASCADE,
  entries_json   JSONB NOT NULL, -- strictly [{ "b": 1, "f": "6100596" }, ...]
  match_ratio    NUMERIC(4,3) NOT NULL CHECK (match_ratio >= 0.800),
  uploaded_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### 3.3 Pre-Cached `daily_races` & Single-Flight Live Polling Engine
1. **Nightly Calendar Sync (`04:00 EST` Vercel Cron — 100% Legal):**
   - Pulls official FIS Calendar feeds into `daily_races`.
   - `/hub` and `/fr/chrono` load today's schedule in `<45ms` at 6:30 AM with `AWAITING TIMING LINK` badges.
2. **Post-Race Archival (`is_frozen = true`):**
   - Once a race reaches `official_frozen` (or 4 hours after Run 2 finishes), store the final snapshot in `race_snapshots` and stop all upstream polling permanently.
3. **Single-Flight Request Coalescing (Upstash Redis):**
   - Zero idle polling when nobody is viewing an unapproved feed.
   - On viewer request for `race_id`:
     - Check Redis `race:cache:{race_id}` (TTL `20–30s`). Hit → return immediately.
     - On miss/stale: acquire atomic lock `SET race:lock:{race_id} {token} NX PX 10000`.
     - **Lock winner:** fetches upstream once, writes normalized JSON to `race:cache:{race_id}` (`25s` fresh) + `race:stale:{race_id}` (`600s` fallback), releases lock via safe Lua compare-and-delete script.
     - **Concurrent waiters (2 to 1,000+ viewers):** immediately receive `race:stale:{race_id}` (`stale-while-revalidate`) or wait 200ms and read fresh cache. Upstream sees **at most 1 request every 20–30s per active race**.
4. **North American Feeds Only (Drop `FICR` Completely):**
   - **Remove all `FICR` (Italy) code, references, and UI badges** to avoid GDPR Art. 3(2) EU targeting, EU *sui generis* database rights, cross-Atlantic latency, and parser maintenance.
   - **4 Supported North American Adapters (each behind an instant env kill switch + circuit breaker):**
     - `ENABLE_ACA_LIVE` (`alpinecanadalive.org` / `live-timing.ca` — MEC Timing; primary Canadian outreach target)
     - `ENABLE_LT` (`live-timing.com` — Split Second; strict on-demand + visible attribution link back to source race page)
     - `ENABLE_FIS_LIVE` (`live.fis-ski.com` — strict on-demand + non-commercial attribution)
     - `ENABLE_VOLA` (`vola.ussalivetiming.com` — default-OFF; user-pasted URL on-demand only)
   - Identify requests transparently with custom `User-Agent: jbrunet.com-timing-hub/3.0 (+https://www.jbrunet.com; coach@jbrunet.com)`. Never rotate proxies or circumvent blocks.
5. **3-Tier Race Linker:**
   - **Tier 1:** Exact `fis_codex` match.
   - **Tier 2:** Normalized fallback on `(race_date + discipline + gender + fuzzy venue_normalized/nation)` to catch club timing volunteers who omit codex numbers.
   - **Tier 3:** Coach-assisted **"Link Live Timing URL"** action on any unlinked race card.
6. **SSRF-Hardened URL Validator (for Paste URL & Link Race):**
   - Strict HTTPS hostname allowlist: `live.fis-ski.com`, `live-timing.com`, `www.live-timing.com`, `alpinecanadalive.org`, `www.alpinecanadalive.org`, `live-timing.ca`, `www.live-timing.ca`, `vola.ussalivetiming.com`.
   - Enforce `redirect: 'manual'`, `5000ms` abort timeout, `2 MB` max response body, and explicit rejection of private IPv4/IPv6 CIDRs (`127.0.0.0/8`, `10.0.0.0/8`, `169.254.169.254`, `::1`, `fc00::/7`).

### 3.4 Zero-Scraping Moat: Client-Side FIS U18+ Start-List Importer
* **100% Browser-Side Parsing:** Lazy-loaded Web Worker (`pdfjs-dist` — `0 KB` in initial bundle) extracts header metadata (`fis_codex`, `race_date`, `discipline`, `gender`) and bare numeric pairs `[{ b: bib, f: fisCode }]` locally in memory.
* **Strict Privacy Rule:** **NEVER upload or store raw PDFs, CSVs, or photos on the server.** Discard the file in browser memory immediately after extraction.
* **FIS U18+ Browser Gate:** Reject non-FIS / U14 / U16 start lists immediately in the browser (`"FIS U18+ start lists only"`).
* **Server Validation Gate (`/api/internal/startlist`):**
  - Opt-in checkbox beside dropzone: *"Share bib order with today's race room"*.
  - Reject unless `fis_codex`, `discipline`, and `gender` match a `daily_races` row AND **≥ 80% of submitted `fisCode`s** exist in `fis_athletes` with matching gender.
  - Display with visible badge: `COMMUNITY START LIST · UNVERIFIED` + upload timestamp. Newer valid uploads supersede older ones; official live timing links auto-override community lists.

---

## 4. Legal, Privacy & Regulatory Compliance

1. **Québec Law 25:**
   - Pre-render `/privacy` and `/fr/confidentialite` as full SSR HTML.
   - Publish Privacy Officer (`RPRP`): `Julian Brunet · coach@jbrunet.com`.
   - Include explicit clauses for: `s. 3.2` (governance & retention schedule), `s. 17` (cross-border hosting disclosure: Vercel, Upstash, Postgres/Supabase + signed DPAs + 2-page PIA archived internally), `s. 27` (data portability), `s. 28.1` (de-indexation), `s. 32` (30-day access/rectification rights), and local-storage / `IndexedDB` transparency.
   - Maintain an internal 5-year Confidentiality Incident Register.
2. **Bill 96 (Québec Charter of the French Language):**
   - Full 1:1 EN and FR-CA parity across all 14 routes (including `/fr`, `/fr/chrono`, `/fr/coaching`, `/fr/partenaires`).
   - French-first presentation for adhesion contracts (`/fr/conditions` & `/terms`).
3. **CASL (Canada's Anti-Spam Legislation):**
   - Log voluntary coaching inquiry dates on `/coaching` (6-month implied consent window).
4. **FIS & Provider Attribution:**
   - Visible site-wide footer: `UNOFFICIAL TOOL · NOT AFFILIATED WITH FIS` / `OUTIL NON OFFICIEL · NON AFFILIÉ À LA FIS` + visible data-source link to `fis-ski.com`.
   - Send polite permission email to **MEC Timing** (`info@mectiming.org`) for `alpinecanadalive.org`.

---

## 5. Security Posture, OWASP Headers & Email DNS

### 5.1 OWASP Security Headers (`next.config.*`)
Apply to all routes (`/(.*)`):
- `Strict-Transport-Security`: `max-age=86400; includeSubDomains` *(promote to `max-age=63072000; includeSubDomains; preload` after 7 clean days)*
- `Content-Security-Policy-Report-Only`: strict static-safe policy (`default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'`) *(promote to `Content-Security-Policy` after 7 clean days)*
- `X-Frame-Options`: `DENY`
- `X-Content-Type-Options`: `nosniff`
- `Referrer-Policy`: `strict-origin-when-cross-origin`
- `Permissions-Policy`: `camera=(), microphone=(), geolocation=()`
- `X-XSS-Protection`: `0`

### 5.2 API & DNS Hardening
- Validate all `POST` / query endpoints (`/api/hub/interest`, `/api/internal/athletes`, `/api/internal/startlist`) with **Zod `.strict()`** + **`@upstash/ratelimit`**.
- Verify DNS on `jbrunet.com` for `coach@jbrunet.com`: `MX`, `SPF (-all)`, `2048-bit DKIM`, `DMARC (p=quarantine → p=reject with rua=)`, `MTA-STS`, and `CAA`.

---

## 6. Technical SEO, Bilingual IA & Structured Data

1. **Permanent `301` Redirects (`next.config.*`):**
   - `/shop` → `/coaching`
   - `/fr/shop` → `/fr/coaching`
   - `/fr/calculateur-points-fis` → `/calculateur-points-fis`
   - `/fr/salle-de-chrono` → `/fr/chrono`
2. **Canonical & Reciprocal `hreflang`:**
   - Shared `buildClusterAlternates(routeKey)` helper emitting self-referential `canonical` + reciprocal `en-CA`, `en`, `fr-CA`, `fr`, and `x-default` across all 14 routes + 2 pillar guides.
   - Fix `/calculateur-points-fis` FAQ link pointing to `/hub` so it points to `/fr/chrono`.
3. **Crawl Controls:**
   - Dynamic `app/sitemap.ts` (all 16 indexable URLs with `alternates.languages`).
   - Dynamic `app/robots.ts` (`Allow: /`, `Disallow: /api/`, `Sitemap: https://www.jbrunet.com/sitemap.xml`).
   - Concise `/llms.txt` summarizing site scope, 2026/27 FIS tools, and canonical EN/FR URLs.
4. **Server-Rendered JSON-LD (`schema-dts`):**
   - `/` & `/fr`: `ProfilePage` + `Person` (`Julian Brunet`, FIS `256564` `sameAs`, U18 Head Coach).
   - Calculators: `WebApplication` (`price: "0"`, `priceCurrency: "CAD"`, `inLanguage`).
   - `/coaching` & `/fr/coaching`: 3 `Service` nodes (Video & Line Analysis, FIS Points Strategy, On-Snow Coaching).
   - All routes: `BreadcrumbList` + synced `FAQPage` where visible FAQs exist.

---

## 7. Accessibility (WCAG 2.2 AA+) & On-Hill Mobile UX

1. **Unified Single-Tier Header (`60px` height):**
   - Collapse stacked dual navigation bars into one sticky bar: `JBRUNET.COM`, 5 canonical links (`Career`, `Timing Room`, `FIS Calculator`, `Coaching`, `Partners` and FR twins), Snow/Dark theme toggle, real `<Link>` `FR`/`EN` route switcher, and mobile drawer below `768px`.
   - Move ambient controls (`SFX`, `KEYS`) into page-specific toolbars. Remove residual `COACHING VOTE ->` label on `/`.
2. **Zero DOM Text Concatenation:**
   - Fix `DISCIPLINESLGSSGDHAC`, `ALLALL DISCSLGSSGDH`, `1020304050607080`, `FIS 610059600:00.00`, `jbrunet.comSTART GATE`, `34.9512TH`.
   - Wrap nav/filter chips in semantic `<ul><li>` or `role="radiogroup"`, use block `<p>` kickers, `<details><summary>` FAQs, and spaced dividers (` · ` with `aria-hidden="true"`).
3. **WCAG 2.1.4, 2.4.11 & 4.1.3:**
   - Shared persisted `jb_shortcuts_v1` toggle (`KEYS ON/OFF` & `RACCOURCIS : ON/OFF`) on `/` AND `/hub` (`/fr/chrono`) with input focus guards + `Cmd/Ctrl + K`.
   - Global `scroll-margin-top: 84px` so sticky header never obscures focused elements.
   - Debounced `aria-live="polite"` status regions for live timing and calculator updates.
4. **Gloved & High-Glare Ergonomics:**
   - **High-Glare Snow Light Mode:** `#FFFFFF` background / `#0A0A0A` ink (≥ `7:1` AAA contrast).
   - **Soft Obsidian Dark Mode:** `#121212` background / `#F1F1F1` ink.
   - `>= 48x48px` bottom thumb-zone touch targets on `/hub` and calculators.
   - Non-color delta indicators (`▼ -4.12` / `▲ +2.30`), **Team Roster Pinning**, `RUN 1 ESTIMATE · DOUBLED` toggle, cache staleness badges (`Cached · 18s ago`), and 1-tap `/hub` → Calculator Run 2 deep links (`?disc=GS&t0=109.47&pen=24.25&r1=56.96&target=34.95`).
5. **`/coaching` Conversion & `/partners` Print Kit:**
   - Replace *"Nothing is for sale yet"* with structured deliverables, Codex `0484` line-geometry preview, pre-filled `mailto:coach@jbrunet.com`, 1-tap `COPY EMAIL`, 24–48h SLA, and FIS U18+ eligibility note. Move Upstash voting board to secondary "Alpine Lab" section.
   - Add clean 1-page `@media print` CSS on `/partners` and `/fr/partenaires`.

---

## 8. Performance Engineering (80% Faster Mandate)

| Metric | Target Budget | Key Engineering Tactics |
| :--- | :---: | :--- |
| **LCP (Mobile 4G)** | **≤ 1.8 s** | Remove blocking `START GATE / LOADING` splash from initial SSR HTML; `next/image` `priority` on hero; `next/font` |
| **INP (Mobile)** | **≤ 60 ms** | Offload timing sort/filter & PDF parsing to Web Workers; virtualize >40-row lists (`@tanstack/react-virtual`); `scheduler.yield()` |
| **CLS** | **≤ 0.02** | Explicit aspect ratios, fixed `60px` header, zero late-injecting banners, respect `prefers-reduced-motion` |
| **Cached `/hub` TTFB** | **≤ 45 ms** | Pre-cached `daily_races` in Postgres + Upstash Redis edge cache |
| **Initial JS Delta** | **≤ 0 KB regression** | Lazy-load `pdfjs-dist` (`0 KB` initial), prune unused deps, measure every chat against `.agents/handoffs/baseline.json` |

---

## 9. Antigravity Remote Agents Workspace Files (Created in `C01`)

* **`AGENTS.md` (Root):** Project identity, FIS U18+ scope, 80% faster budget, zero-PII & no-`FICR` rules, mandatory `npm run verify:gate` before closing any chat.
* **`.agents/rules/01-perf-80-faster.md`** (`globs: "**/*.tsx, **/*.ts, next.config.*"`): Enforces LCP ≤ 1.8s, INP ≤ 60ms, no blocking splash, lazy Web Workers, virtualization.
* **`.agents/rules/02-fis-math-and-feeds.md`** (`globs: "**/*fis*, **/*calc*, **/*hub*, **/*timing*, **/*race*"`): Enforces 2026/27 FIS math (`ROUND_HALF_UP`, `L1-EQUA`, `L3-CHL`, `Z=0.00`, Speed +20%), single-flight Redis, SSRF allowlist, zero `FICR`.
* **`.agents/rules/03-bilingual-seo-bill96.md`** (`globs: "app/**, src/**"`): Enforces 14-route EN/FR-CA parity, period vs. comma decimals, zero DOM concatenation, reciprocal `hreflang`.
* **`.agents/rules/04-law25-security-privacy.md`** (`globs: "app/api/**, src/app/api/**, next.config.*, sql/**"`): Enforces stripped PII, no raw PDF storage, `X-Robots-Tag`, Zod `.strict()`, `@upstash/ratelimit`, OWASP headers.
* **`.agents/skills/perf-gate/SKILL.md`** (`name: perf-gate`): Runs production build, compares route JS & local TTFB against `.agents/handoffs/baseline.json`, fails on regression.
* **`.agents/skills/bilingual-a11y-check/SKILL.md`** (`name: bilingual-a11y-check`): Verifies zero DOM concatenation, WCAG 2.1.4 shortcut toggle, 7:1 Snow Mode contrast, `<html lang>`, EN/FR decimals.
* **`.agents/skills/handoff-pack/SKILL.md`** (`name: handoff-pack`): Writes `.agents/handoffs/C0X.json` (`< 1,500 bytes`) with changed files, perf deltas, and next-chat prerequisites.
* **`.agents/agents/perf-auditor.md`**: Read-only subagent for auditing bundle bloat, main-thread blocking, and uncached fetches.
* **`scripts/verify-gate.mjs`** (`"verify:gate": "node scripts/verify-gate.mjs"`): Deterministic CLI gate checking TypeScript build, 2026/27 FIS math unit tests, zero `FICR` references, `robots.txt` `/api/` disallow, and bundle budget vs. `baseline.json`.

---

## 10. Complete 12-Chat Execution Blueprint (`C01` → `C12`)

*Always open a **brand-new chat**, set the branch selector to **`v3-upgrade`**, start with **`/plan`**, review the plan artifact before clicking **Proceed**, run `npm run verify:gate`, write `.agents/handoffs/C0X.json`, and commit/push via the Review pane.*

### Chat `C01` — Remote Workspace Bootstrap & Baseline
*Model:* Orchestrator (`Neon Medium` + `Hydrogen`)
```text
/plan
Read @docs/IMPLEMENTATION_PLAN.md (Sections 8 and 9). Ensure we are on branch `v3-upgrade`.
1. Inspect package.json, next.config.*, and our current route structure.
2. Create AGENTS.md, .agents/rules/01-perf-80-faster.md, 02-fis-math-and-feeds.md, 03-bilingual-seo-bill96.md, 04-law25-security-privacy.md, .agents/skills/perf-gate/SKILL.md, bilingual-a11y-check/SKILL.md, handoff-pack/SKILL.md, .agents/agents/perf-auditor.md, and scripts/verify-gate.mjs (wired as "verify:gate" in package.json). Keep .agents/environment.json intact.
3. Do NOT modify user-facing pages yet.
4. Run `npm run build`, measure baseline route JS sizes and local TTFB, and save to `.agents/handoffs/baseline.json`.
5. Save compact handoff (<1,500 bytes) to `.agents/handoffs/C01.json`.
```

### Chat `C02` — Unified 60px Nav, LCP Splash Removal & WCAG Core
*Model:* Orchestrator (`Neon Medium` + `Hydrogen`)
```text
/plan
Read @docs/IMPLEMENTATION_PLAN.md (Section 7) and @.agents/handoffs/C01.json.
1. Collapse stacked dual navigation bars into one unified sticky 60px header (JBRUNET.COM + 5 canonical EN/FR links + Snow/Dark toggle + real <Link> FR/EN switcher + mobile drawer <768px). Remove residual `COACHING VOTE ->` on `/`.
2. Remove the blocking `START GATE / LOADING` splash overlay from initial SSR HTML and honor `prefers-reduced-motion`.
3. Fix all DOM whitespace concatenations site-wide (`DISCIPLINESLGSSGDHAC`, `ALLALL DISCSLGSSGDH`, `1020304050607080`, `FIS 610059600:00.00`) using semantic lists/radiogroups, block kickers, `<details><summary>` FAQs, and spaced `aria-hidden` dividers.
4. Add shared persisted `jb_shortcuts_v1` toggle (`KEYS ON/OFF` & `RACCOURCIS : ON/OFF`) to both `/` and `/hub` (`/fr/chrono`) with input focus guards + `Cmd/Ctrl+K`, plus global `scroll-margin-top: 84px` and debounced `aria-live="polite"`.
5. Run `/perf-gate`, `/bilingual-a11y-check`, `npm run verify:gate`, and write `.agents/handoffs/C02.json`.
```

### Chat `C03` — OWASP Security Headers, Rate Limiting & Crawl Controls
*Model:* Orchestrator (`Neon Medium` + `Hydrogen`)
```text
/plan
Read @docs/IMPLEMENTATION_PLAN.md (Section 5) and @.agents/handoffs/C02.json.
1. Add OWASP headers in next.config.* (staged HSTS `max-age=86400; includeSubDomains`, `Content-Security-Policy-Report-Only`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `X-XSS-Protection: 0`).
2. Add `X-Robots-Tag: noindex, nofollow` to all `/api/*` routes and disallow `/api/` in `robots.txt`.
3. Harden `/api/hub/interest` with Zod `.strict()` and `@upstash/ratelimit` (returning 429 on abuse).
4. Add `docs/DNS_EMAIL_CASL_CHECKLIST.md` covering SPF/DKIM/DMARC/MTA-STS/CAA verification for `coach@jbrunet.com` and CASL 6-month inquiry logging.
5. Run `npm run verify:gate` and write `.agents/handoffs/C03.json`.
```

### Chat `C04` — Private FIS U18+ Database & Lookup API
*Model:* Orchestrator (`Neon High` + `Hydrogen`)
```text
/plan
Read @docs/IMPLEMENTATION_PLAN.md (Section 3.1 & 3.2) and @.agents/handoffs/C03.json.
1. Create `sql/001_private_fis_core.sql` (`fis_athletes`, `daily_races`, `race_snapshots`, `community_startlists`) with zero DOB/club columns.
2. Build Tuesday/Thursday Vercel Cron (`/api/cron/fis-points`, protected by `CRON_SECRET`) to ingest official downloadable FIS Points List CSVs (retaining U18+ athletes, stripping DOB/clubs).
3. Build `/api/internal/athletes?q=...` with `X-Robots-Tag: noindex, nofollow`, `q.length >= 3`, max 8 rows, minimal JSON projection, and `@upstash/ratelimit` (`30 req / 60s`).
4. Run `npm run verify:gate` and write `.agents/handoffs/C04.json`.
```

### Chat `C05` — Pre-Cached `daily_races`, 3-Tier Linker & Post-Race Freeze
*Model:* Orchestrator (`Neon Medium` + `Hydrogen`)
```text
/plan
Read @docs/IMPLEMENTATION_PLAN.md (Section 3.3) and @.agents/handoffs/C04.json.
1. Build nightly `04:00 EST` Vercel Cron (`/api/cron/fis-calendar`, protected by `CRON_SECRET`) syncing official FIS Calendar feeds into `daily_races`.
2. Update `/hub` and `/fr/chrono` to read `daily_races` for `<45ms` morning load with `AWAITING TIMING LINK` badges.
3. Implement the 3-tier race linker (Tier 1 exact `fis_codex`, Tier 2 normalized date+discipline+gender+venue/nation, Tier 3 coach-assisted link) and `official_frozen` (`is_frozen = true`) archival into `race_snapshots`.
4. Run `/perf-gate`, `npm run verify:gate`, and write `.agents/handoffs/C05.json`.
```

### Chat `C06` — Single-Flight Redis Poller, 4 NA Feeds & Drop `FICR`
*Model:* Orchestrator (`Neon High` + `Hydrogen`)
```text
/plan
Read @docs/IMPLEMENTATION_PLAN.md (Section 3.3) and @.agents/handoffs/C05.json.
1. Implement Upstash Redis single-flight coalescing (`SET NX PX 10000` lock + Lua compare-and-delete release + `25s` fresh TTL + `600s` stale fallback).
2. Build normalized adapters behind env kill switches (`ENABLE_ACA_LIVE`, `ENABLE_LT`, `ENABLE_FIS_LIVE`, `ENABLE_VOLA` default-OFF) with transparent `User-Agent` and visible source race attribution backlinks.
3. Remove ALL `FICR` code, parsers, types, and UI badges across the repo.
4. Build SSRF-hardened URL validator (strict 4-provider hostname allowlist, `redirect: 'manual'`, 5s timeout, 2 MB cap, private-IP CIDR rejection) for Paste URL and Link Live Timing URL.
5. Run `npm run verify:gate` and write `.agents/handoffs/C06.json`.
```

### Chat `C07` — Client-Side FIS U18+ Start-List PDF/CSV Importer
*Model:* Orchestrator (`Neon High` + `Hydrogen`)
```text
/plan
Read @docs/IMPLEMENTATION_PLAN.md (Section 3.4) and @.agents/handoffs/C04.json + @.agents/handoffs/C05.json.
1. Build a lazy-loaded Web Worker (`pdfjs-dist`, 0 KB initial JS) parsing FIS U18+ PDF/CSV start lists 100% locally in the browser; discard raw files immediately; reject U14/U16/non-FIS lists at the browser gate.
2. Add opt-in checkbox ("Share bib order with today's race room") posting ONLY bare `[{ b, f }]` + header metadata to `/api/internal/startlist`.
3. Validate on server: `fis_codex` + `discipline` + `gender` match `daily_races` AND `>= 80%` of `fisCode`s match `fis_athletes` with matching gender. Render `COMMUNITY START LIST · UNVERIFIED` badge and auto-override when live timing attaches.
4. Run `/perf-gate`, `npm run verify:gate`, and write `.agents/handoffs/C07.json`.
```

### Chat `C08` — 80% Faster Mobile UX, Hybrid `IndexedDB` & On-Hill Ergonomics
*Model:* Orchestrator (`Neon High` + `Hydrogen`)
```text
/plan
Read @docs/IMPLEMENTATION_PLAN.md (Section 7 & 8) and @.agents/handoffs/C02.json + @.agents/handoffs/C06.json.
1. Optimize mobile INP to `<= 60ms`: Timing Web Worker for sort/filter, `@tanstack/react-virtual` for >40-row lists, `scheduler.yield()`, and hybrid `IndexedDB` (`jbrunet_timing_hub_db_v1`) caching only `SET MY FIS`, pinned team rosters, and recently viewed races.
2. Implement High-Glare Snow Light Mode (`#FFFFFF`/`#0A0A0A`, >=7:1 AAA contrast) + Soft Obsidian Dark Mode (`#121212`/`#F1F1F1`), `>=48px` bottom thumb-zone targets, non-color delta arrows (`▼`/`▲`), Team Roster Pinning, `RUN 1 ESTIMATE · DOUBLED` toggle, and cache staleness badges.
3. Wire 1-tap `/hub` → Calculator Run 2 deep links (`?disc=&t0=&pen=&r1=&target=`) and cookieless `web-vitals` RUM.
4. Run `/perf-gate`, `/bilingual-a11y-check`, `npm run verify:gate`, and write `.agents/handoffs/C08.json`.
```

### Chat `C09` — 14-Route Bilingual Parity, Law 25 & `/shop → /coaching`
*Model:* Orchestrator (`Neon Med` + `Hydrogen`)
```text
/plan
Read @docs/IMPLEMENTATION_PLAN.md (Sections 1.2, 4, 6.1, 7.5) and @.agents/handoffs/C02.json + @.agents/handoffs/C03.json.
1. Pre-render all 14 symmetric SSR/ISR routes with exact `<html lang="en-CA">` / `<html lang="fr-CA">` parity: `/`, `/fr`, `/fis-points-calculator`, `/calculateur-points-fis`, `/hub`, `/fr/chrono`, `/coaching`, `/fr/coaching`, `/partners`, `/fr/partenaires`, `/privacy`, `/fr/confidentialite`, `/terms`, `/fr/conditions`.
2. Add permanent `301` redirects in `next.config.*` (`/shop → /coaching`, `/fr/shop → /fr/coaching`, `/fr/calculateur-points-fis → /calculateur-points-fis`, `/fr/salle-de-chrono → /fr/chrono`). Fix `/calculateur-points-fis` FAQ link to point to `/fr/chrono`.
3. Complete Law 25 s. 3.2/17/27/28.1/32 copy (French-first adhesion contract per Bill 96) and upgrade `/coaching` + `/fr/coaching` with structured deliverables, Codex 0484 preview, pre-filled `mailto:coach@jbrunet.com`, 1-tap `COPY EMAIL`, 24–48h SLA, and FIS U18+ eligibility note.
4. Run `/bilingual-a11y-check`, `npm run verify:gate`, and write `.agents/handoffs/C09.json`.
```

### Chat `C10` — Technical SEO, `hreflang` & Server JSON-LD Engine
*Model:* Orchestrator (`Neon Med` + `Hydrogen`)
```text
/plan
Read @docs/IMPLEMENTATION_PLAN.md (Section 6) and @.agents/handoffs/C09.json.
1. Implement shared `buildClusterAlternates()` emitting self-canonical + reciprocal `en-CA`, `en`, `fr-CA`, `fr`, `x-default` across all 14 routes.
2. Implement dynamic `app/sitemap.ts`, `app/robots.ts`, and `/llms.txt`.
3. Emit server-rendered JSON-LD (`ProfilePage` + `Person` FIS 256564, `WebApplication` $0 CAD, 3 `Service` nodes on `/coaching`, per-page `BreadcrumbList`, synced `FAQPage`).
4. Run `npm run verify:gate` and write `.agents/handoffs/C10.json`.
```

### Chat `C11` — Bilingual Pillar Guides, Open Data & Print Kit
*Model:* Orchestrator (`Neon Med` + `Hydrogen`)
```text
/plan
Read @docs/IMPLEMENTATION_PLAN.md (Sections 2 & 7.5) and @.agents/handoffs/C10.json.
1. Publish canonical EN + FR-CA pillar guides (`/guides/fis-points-2026-27` and `/fr/guides/points-fis-2026-27`) covering 2026/27 Best-3 rules, Speed +20%/+44% surcharges, +8.00 adder, First-Year U18 Québec/Canada Parent Transition Guide, and Eastern Canadian venues; register in `sitemap.ts` and `buildClusterAlternates()`.
2. Publish read-only, zero-PII `/api/fis-rules.json` (2026/27 F-values, caps, adders, `Z = 0.00`, weekly cadence).
3. Add clean 1-page `@media print` CSS on `/partners` and `/fr/partenaires` and prune any remaining dead code/bundle bloat.
4. Run `/perf-gate`, `/bilingual-a11y-check`, `npm run verify:gate`, and write `.agents/handoffs/C11.json`.
```

### Chat `C12` — Final Release QA, Math Regression & Sign-Off
*Model:* Direct `Gemini 4 Neon High`
```text
/plan
Read @docs/IMPLEMENTATION_PLAN.md and @.agents/handoffs/baseline.json through C11.json.
1. Run `npm run verify:gate -- --strict` and full 2026/27 FIS math unit tests (`ROUND_HALF_UP`, `L1-EQUA`, `L3-CHL`, `Z=0.00`, `+8.00` adder, Best-3 `+20%`/`+44%`, `2xMax`).
2. Verify zero `FICR` references, zero DOM concatenations, WCAG 2.1.4 shortcut toggle on `/` and `/hub`, 7:1 Snow Mode contrast, all 14 routes returning 200 OK SSR HTML, all 4 `301` redirects, and OWASP headers.
3. Compare final production build bundle sizes and local TTFB against `.agents/handoffs/baseline.json` to confirm the 80% faster target and zero regressions.
4. Output a final Release Readiness Scorecard (`v2 → v3`) and save `.agents/handoffs/C12.json`.
```
