---
trigger: glob
globs: "src/styles/**, src/components/**, src/app/**"
description: Bridges vendored Vercel UI, View Transitions, and React Performance skills with jbrunet.com Next.js 16, lint, WCAG AAA, Lenis, and token invariants.
---

* **UPSTREAM PIN & OFFLINE-SAFE USAGE:**
  * Vendored skills in `.agents/skills/` (`web-design-guidelines`, `react-view-transitions`, `react-best-practices`) are pinned to `vercel-labs/agent-skills@18e8440f8e9eebe072fe1617bf19af957e942a97` (with `.agents/skills/web-design-guidelines/references/command.md` pinned to `vercel-labs/web-interface-guidelines@434b7f91364665f2f733b310ec54809bf8f37937`).
  * Always read the local bundled guidelines at `.agents/skills/web-design-guidelines/references/command.md` (and local `references/` / `rules/` in the vendored skills). Never fetch guidelines from the network at runtime.
* **CONFLICT PRECEDENCE (REPO RULES WIN OVER GENERIC VERCEL DEFAULTS):**
  1. **Next.js 16 Images:** Never use deprecated `<Image priority>` even if `web-design-guidelines` mentions it. Always use `preload` + `fetchPriority="high"` (with explicit `sizes` and dimensions) for the hero LCP image per route.
  2. **Zero Inline Styles for View Transitions:** Never write `style={{ viewTransitionName: '...' }}` (or any inline `style={...}`) in `.ts`/`.tsx` (blocked by `package.json` `lint`). Always assign `view-transition-name` via dedicated CSS classes in `src/styles/*.css`.
  3. **On-Snow Mobile Ergonomics:** Enforce `>= 48px` mobile touch targets and High-Glare Snow AAA (`>= 7:1` contrast) on `/hub` and `/fr/chrono` (stricter than the generic `44px` baseline).
  4. **Lenis + Virtualization Guard:** Use already-installed `lenis` (`^1.1.20`) only on editorial/marketing routes (`/` + `/fr`, `/coaching` + `/fr/coaching`, `/partners` + `/fr/partenaires`), always respecting `prefers-reduced-motion`. Never attach Lenis smooth-scroll hijacking to `@tanstack/react-virtual` containers on `/hub` or `/fr/chrono`.
  5. **Tokenized Styling:** Apply Vercel UI polish (`text-wrap: balance`, `tabular-nums`, `:focus-visible`, `env(safe-area-inset-*)`, `touch-action: manipulation`, `16px` mobile inputs) strictly through `src/styles/tokens.css` and existing `src/styles/*.css` stylesheets without introducing hardcoded colors (`#hex`, `rgb()`, `hsl()`), `backdrop-filter`, or non-token `border-radius` (other than `var(--radius)` or `0`) outside `src/styles/tokens.css`.
* **RESKIN AUDIT WORKFLOW:**
  * After any visual reskin chat, invoke the vendored `web-design-guidelines` skill against modified `src/components/**` and `src/styles/**` files (using local `.agents/skills/web-design-guidelines/references/command.md`) and fix any high-impact findings before committing.
