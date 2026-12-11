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
