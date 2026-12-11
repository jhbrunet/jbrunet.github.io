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
