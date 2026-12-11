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
