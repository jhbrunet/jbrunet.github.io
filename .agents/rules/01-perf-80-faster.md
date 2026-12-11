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
