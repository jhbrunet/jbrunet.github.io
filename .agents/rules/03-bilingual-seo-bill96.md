---
trigger: glob
globs: "src/app/**/page.tsx, src/app/**/layout.tsx, src/lib/routes.ts, src/lib/i18n/**"
description: Enforces 100% EN/FR-CA Bill 96 parity, unified single-row nav, clean DOM spacing, reciprocal hreflang, and late-2026 JSON-LD rules.
---

* Every canonical route MUST be registered in `src/lib/routes.ts` and emit self-referencing canonical + full reciprocal hreflang (`en-CA`, `en`, `fr-CA`, `fr`, `x-default`).
* Use dual root layouts `src/app/(en)/layout.tsx` (`<html lang="en-CA">`) and `src/app/(fr)/layout.tsx` (`<html lang="fr-CA">`). NEVER implement IP or `Accept-Language` auto-redirects.
* NEVER leave adjacent inline `<span>`/`<a>` tags without explicit flex gaps or whitespace separators (prevents DOM text concatenation).
* Every page MUST render exactly one visible `<h1>` and strictly sequential heading levels (`h1 -> h2 -> h3`).
* Render JSON-LD server-side in `page.tsx` using `schema-dts` types with XSS-safe `<` escaping (`\u003c`). Do NOT add fabricated `aggregateRating` on `SoftwareApplication`/`WebApplication`. Keep `FAQPage` strictly matched 1:1 with visible page Q&A.
* Format all French numbers with decimal commas (`34,95`, `+8,00`) and non-breaking spaces before `%` and `:`.
