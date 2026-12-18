# Québec Law 25 Privacy Impact Assessment (PIA / ÉFVP) — `jbrunet.com` v3 Architecture

**Owner / Privacy Officer (Law 25, s. 3.1):** Julian Brunet (`coach@jbrunet.com`)  
**Principal Place of Operation:** Mont Garceau / Saint-Donat, Québec, Canada  
**Assessment Date:** December 17, 2026 (v3 System Overhaul & Cross-Border Review)  
**Statutory Basis:** Québec *Act respecting the protection of personal information in the private sector* (CQLR c. P-39.1, **Law 25** ss. 3.1, 3.3, 4.1, 12, 17, 23, 27, 28.1, 32) and Canada's *PIPEDA*  
**Public Policies:** `/privacy` (EN-CA) · `/fr/confidentialite` (FR-CA) · `/terms` · `/fr/conditions`

---

## 1. Trigger & Scope of This PIA (Law 25, s. 3.3 & s. 17)

Under **Law 25 s. 3.3**, a Privacy Impact Assessment (PIA / *Évaluation des facteurs relatifs à la vie privée*) is mandatory for any acquisition, development, or overhaul of an information system or electronic service delivery system involving personal information, and under **s. 17** before communicating personal information outside Québec.

The `jbrunet.com` v3 upgrade introduces:
1. A private server-side **Neon / PostgreSQL** database (`sql/001_private_fis_core.sql`) replacing browser-side scraping of FIS directories.
2. **Upstash Redis** for sliding-window rate limiting, single-flight live-timing coalescing, distributed cron locking, cookieless Web Vitals counters (`/api/internal/vitals`), and anonymous coaching interest counts (`/api/hub/interest`).
3. A **100% client-side ESM Web Worker** (`pdfjs-dist` with `isEvalSupported: false`, `enableScripting: false`) for FIS U18+ PDF/CSV start-list parsing, paired with an explicit opt-in endpoint (`/api/internal/startlist`).
4. Retiring domain email forwarding for `coach@jbrunet.com` onto an authenticated mailbox provider (**Google Workspace** or **Fastmail**) per `docs/ops/email-dns-casl.md`.

**Operational Scope Guardrail:** All competition tools, private athlete lookups, start-list imports, and coaching programs operate exclusively for **FIS U18+ alpine racing (athletes aged 16+, birth years 2010 and older for 2026/27)**.

---

## 2. Data Flow & Minimization Inventory

| Surface / Store | Data Elements Held | Excluded / Stripped Elements | Retention & Disposal |
| :--- | :--- | :--- | :--- |
| **PostgreSQL `fis_athletes` & `fis_lists`** | 5–8 digit `fis_code`, `full_name`, `gender`, `nation`, SL/GS/SG/DH/AC points & ranks, `active_list_id` | **`birthdate`, `birth_year`, `club` structurally omitted from DDL (`sql/001_private_fis_core.sql`)**; U14/U16 excluded | Refreshed weekly from official FIS downloads (`Wed 06:00 UTC`); non-crawlable (`robots.txt` + `X-Robots-Tag: noindex, nofollow, noarchive`); zero public athlete HTML pages |
| **PostgreSQL `daily_races` & `race_feed_links`** | Public FIS calendar event metadata (`season_code`, `codex`, `race_date`, `place`, `discipline`, `category`), `fis_results_url`, `frozen_payload` | Zero visitor PII; zero private athlete contact details | Nightly sync (`04:00 UTC`); post-race freeze stops all upstream polling permanently |
| **PostgreSQL `race_startlists`** | Opt-in bare `{ b, f }` array (`bib` 1–300 + 5–8 digit `fis_code`), `codex`, `starter_count`, `verified_fis_pct` | **Zero raw PDF/CSV files, names, DOB/birth years, or clubs ever uploaded or stored** | Auto-purged nightly via `DELETE FROM race_startlists WHERE expires_at < NOW()` (**30-day hard ceiling**) |
| **Browser Start-List Web Worker** | Local-only `File` / text extraction (`src/lib/startlist/startlist.worker.ts`) | Discards raw files, athlete names, DOB, and clubs immediately in memory; rejects U14/U16/non-FIS sheets locally | Ephemeral in-browser memory only; cleared on parse completion or tab close |
| **Upstash Redis** | Sliding-window rate-limit counters (`@upstash/ratelimit`), single-flight live cache & locks, cookieless `/api/internal/vitals` aggregates, integer `/api/hub/interest` counts | Zero user accounts, zero tracking cookies, zero IP/user profiling profiles | Rate-limit windows expire automatically (60s–10m); live cache soft 25s / hard 300s; interest counts integer-only |
| **Browser `localStorage` (7 keys)** | `jb_locale_v1`, `jb_hub_theme_v1`, `jb_shortcuts_v1`, `jb_hub_my_fis_v1`, `jb_hub_pinned_v1`, `jb_hub_rosters_v1`, `jb_interest_votes_v1` | Zero authentication tokens; zero ad-tech IDs (`jb_intro_played_v1` permanently removed) | User-controlled on device; cleared via browser site settings |
| **Browser `sessionStorage`** | **None (0 keys)** | All legacy session flags retired | N/A |
| **Browser `IndexedDB` (`jbrunet_timing_hub_db_v1`, v3)** | `user_prefs` (`my_fis`, `pinned_rosters`) & `recent_races` (max 16 LRU public race snapshots) | Legacy unbounded `live_races`/`fis_races` stores deleted in v3 upgrade | Capped at 16 entries (LRU); user-clearable locally |
| **Direct Email (`coach@jbrunet.com`)** | Sender address, coaching/partnership message content voluntarily sent; offline encrypted CASL ledger | Zero HTML contact forms; zero marketing mailing lists | CASL ceilings: **6 mo** inquiry (`s. 10(10)(e)`), **2 yr** client (`s. 10(10)(a)`), **3 yr** proof ledger (`s. 13`) |

---

## 3. Cross-Border Transfer 4-Factor Assessment (Law 25, s. 17)

Under **Law 25 s. 17**, before communicating personal information outside Québec, the Privacy Officer evaluates: **(a) sensitivity**, **(b) purpose**, **(c) safeguards**, and **(d) the legal framework** of the destination jurisdiction.

| Subprocessor | Region | Sensitivity & Purpose | Contractual & Technical Safeguards | Destination Legal Framework | Residual Risk |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Vercel Inc.** | `us-east-1` & global edge | **Low:** Transient HTTP routing headers & static-shell CDN delivery (`cacheComponents`); cookieless Speed Insights | TLS 1.3 in transit, static-safe CSP (`next.config.ts`), HSTS, `X-Frame-Options: DENY`, `X-Robots-Tag: noindex, nofollow, noarchive` on `/api/*`, Vercel DPA | US federal/state privacy & SOC 2 Type II controls; minimal transient edge retention | **Low** |
| **Neon / PostgreSQL** | `us-east-1` | **Low:** Publicly published FIS U18+ competition metrics stripped of DOB/clubs + bare `{ b, f }` start lists (30d); zero visitor PII | TLS encrypted connections (`@vercel/functions` pool), zero `NEXT_PUBLIC_` exposure, parameterized queries, `ON CONFLICT DO NOTHING`, automated 30-day purge | US cloud hosting (AWS `us-east-1`), SOC 2 Type II, Neon DPA | **Low** |
| **Upstash Redis** | `us-east-1` | **Low:** Transient rate-limit keys, public race cache, cron locks, integer counters | TLS REST transport, bearer token server-only env vars, strict Zod `.strict()` schema rejecting PII fields on `/api/internal/vitals` & `/api/hub/interest`, short TTLs | US cloud hosting (`us-east-1`), SOC 2 / encryption at rest, Upstash DPA | **Low** |
| **Email Provider (`coach@jbrunet.com` — Google Workspace / Fastmail)** | US / Global (or Australia for Fastmail) | **Moderate:** Voluntary email inquiries/coaching correspondence (potential athlete/parent email & name) | Cutover from unauthenticated forwarding onto aligned `SPF -all`, 2048-bit `DKIM`, `DMARC p=quarantine → p=reject`, `MTA-STS`, FIDO2 MFA (`docs/ops/email-dns-casl.md`), CASL deletion schedule | US/EU/AU statutory frameworks + provider enterprise DPA & ISO 27001 / SOC 2 | **Low–Moderate** (mitigated by zero HTML forms & prompt inbox deletion) |

---

## 4. Security & Privacy Risk Register

| Risk | Likelihood / Impact | Mandatory Control Implemented in Codebase |
| :--- | :--- | :--- |
| **Bulk scraping or crawling of `fis_athletes` lookup** | Medium / Low | `robots.txt` `Disallow: /api/`, `X-Robots-Tag: noindex, nofollow, noarchive` on `/api/:path*`, `@upstash/ratelimit` (`30 req / 60s`), `q.length >= 3`, max 8 rows, zero public athlete HTML pages |
| **Upload of U14/U16 minor PII or raw PDFs via Start-List Importer** | Medium / High | 100% local Web Worker parsing (`isEvalSupported: false`, `enableScripting: false`); U14/U16/non-FIS rejected before leaving device; network payload strictly capped at `< 8 KB` bare `[{ b, f }]`; server validates `codex` match, `>= 80%` U18+ `fis_athletes` verification, `5 req / 10 min` rate limit, `ON CONFLICT DO NOTHING` |
| **SSRF via user-pasted timing URL (`Paste URL` / Tier 3 Linker)** | Medium / High | Strict 4-host allowlist (`alpinecanadalive.org` / `live-timing.ca`, `live-timing.com`, `live.fis-ski.com`, `vola.ussalivetiming.com`), `redirect: 'manual'`, private-IP CIDR rejection, 5s timeout, 2 MB cap |
| **Unauthorized minor under 14 coaching inquiry (Law 25 s. 4.1)** | Low / High | Public calculators require zero PII; `/coaching`, `/fr/coaching`, `/privacy`, `/fr/confidentialite`, and `docs/ops/email-dns-casl.md` enforce FIS U18+ (16+) scope and require verifiable parent/guardian initiation/consent for any minor |
| **Email spoofing or unencrypted transit to `coach@jbrunet.com`** | Medium / Medium | `docs/ops/email-dns-casl.md` migration off forwarding onto Google Workspace/Fastmail with `SPF -all`, 2048-bit `DKIM`, `DMARC p=reject`, and `MTA-STS` |

---

## 5. Data Subject Rights & Review Cadence

1. **Access & Rectification (Law 25, s. 32):** Direct written request to `coach@jbrunet.com`; Privacy Officer verifies requester identity via reply-to / contextual proof and fulfills within **30 calendar days**.
2. **Data Portability (Law 25, s. 27):** Written requests for computerized personal information directly provided or stored in structured form are exported in **UTF-8 JSON or CSV** and delivered via secure channel within **30 calendar days**.
3. **De-indexation / Cessation of Dissemination (Law 25, s. 28.1):** Assessed immediately upon notice at `coach@jbrunet.com`; verified requests trigger removal/suppression within **30 calendar days** (or sooner if ongoing harm exists).
4. **Incident Management:** Any suspected confidentiality incident is logged immediately in the offline 5-year register per `docs/compliance/incident-register-template.md`.
5. **Review Cadence:** Re-assess this PIA annually (by **December 2027**) or prior to onboarding any new subprocessor, database column, or commercial checkout flow.

---

**Signed / Approved by Privacy Officer:** Julian Brunet · `coach@jbrunet.com` · Date: `2026-12-17`
