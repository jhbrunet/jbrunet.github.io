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

## Git & Dev Server Rules (Multi-Machine)
- Before editing in a current-checkout thread, run `git fetch origin` and check `git status` against `origin/main`.
- Commit and push your working branch to `origin` before finishing a task, and include the branch name in your final message.
- Stop any dev server (`npm run dev`, `next dev`) started inside a shell before finishing, and confirm the server you started is no longer running.
- Keep `.env` and `.env.local` untracked; let `scripts/worktree-setup.sh` copy them into new worktrees.
- Never run `rm -rf` over SSH or on another machine; use `set -euo pipefail`, `"${VAR:?}"`, single-quoted heredocs/script files, and dated trash folders (`~/.trash/<YYYYMMDD>/`) over `rm -rf`.
- Never edit the live `providerInstances` entry in `~/.t3/userdata/settings.json` for the provider you are currently running on.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
