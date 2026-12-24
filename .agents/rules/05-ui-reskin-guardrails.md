---
trigger: glob
globs: "src/styles/**, src/components/**, src/app/**"
description: Enforces read-only UI-reskin freeze boundaries, EN/FR & WCAG parity, repo lint/motion constraints, and mandatory verification gates on ui-refresh.
---

* **STRICTLY FROZEN (READ-ONLY):** Never modify, rename, or delete files under:
  * `src/lib/**` (FIS math, feed adapters, single-flight Redis, timing/startlist workers, security guards)
  * `src/data/**` (career data, legal data, stores)
  * `src/app/api/**` (all serverless endpoints and crons)
  * `sql/**`, `public/workers/**`, `tests/**` (except `tests/e2e/tier1.mjs` and `tests/e2e/tier2.mjs`, which are unfrozen strictly for visual/layout assertion alignment)
  * `next.config.ts`, `vercel.json`, `src/app/sitemap.ts`, `src/app/robots.ts`, `src/app/manifest.ts`
* **ROUTE & CONTENT PARITY:** Never rename, remove, or break any existing `(en)` or `(fr)` route path (including `/confidentialite` and `/conditions`). Preserve all EN/FR copy, French decimal commas, single `<h1>` per page, Law 25 / FIS non-affiliation footer links, `aria-live` regions, `jb_shortcuts_v1`, `tabular-nums`, at least `48px` mobile touch targets, and High-Glare Snow AAA (`>= 7:1`) + Soft Obsidian Dark theme tokens inside the existing `SiteHeaderClient` toggle.
* **ALLOWED RESKIN SURFACE:** Visual and layout changes belong strictly in `src/styles/**` (`tokens.css`, `base.css`, `layout.css`, `components.css`, `hub.css`) and presentation markup/classes inside `src/components/**` (keeping all props, state hooks, event handlers, and interactive controls intact).
* **REPO LINT & MOTION CONSTRAINTS:**
  * Respect existing `package.json` `lint` rules: zero inline `style={...}` in `.ts`/`.tsx`, zero hardcoded colors outside `src/styles/tokens.css`, `border-radius` strictly via `0`/`0px` or `var(--radius)`/`var(--radius-*)` tokens, `backdrop-filter` strictly via `none` or `var(--blur)`/`var(--blur-*)` tokens defined in `src/styles/tokens.css`, zero unapproved fonts, zero unjustified `!important`.
  * Animations must be strictly GPU-composited (`transform`, `opacity`, `clip-path`), respect `prefers-reduced-motion`, stay CSP-safe (zero `'unsafe-eval'`), and reuse already-installed `gsap` / `lenis` where needed without adding heavy new libraries or hijacking scroll on virtualized `/hub` tables (`@tanstack/react-virtual`).
* **MANDATORY GATE:** Every UI reskin chat must finish by passing `npm run verify:ui-freeze`, `npm run lint`, `npm test -- --run`, `npm run build`, and `npm run verify:gate`.
