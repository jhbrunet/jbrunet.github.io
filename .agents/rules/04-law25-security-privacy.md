---
trigger: model_decision
description: Apply when editing privacy policies, terms of use, database migrations, next.config.ts security headers, rate limiting, or client storage/worker code.
---

* Québec Law 25 mandates: Privacy Officer (Julian Brunet · `coach@jbrunet.com`, s. 3.1), under-14 parental consent bar (s. 4.1), cross-border subprocessor disclosure covering Vercel, Upstash Redis, Postgres provider, and Email provider (s. 17), 30-day access/rectification SLA (s. 32), **data portability in JSON/CSV (s. 27)**, and **de-indexation rights (s. 28.1)**.
* Zero ad/tracking cookies. Disclose exact `localStorage`, `sessionStorage`, and IndexedDB (`jbrunet_timing_hub_db_v1`) keys.
* Emit `X-Robots-Tag: noindex, nofollow, noarchive` on all `/api/:path*` responses in `next.config.ts` and enforce `@upstash/ratelimit` sliding-window quotas on `/api/internal/*` and `/api/hub/*`.
* Never expose server-only secrets with `NEXT_PUBLIC_`. Validate all user-pasted feed URLs against the strict 4-host SSRF allowlist.
