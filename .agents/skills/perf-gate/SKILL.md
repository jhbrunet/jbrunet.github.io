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
