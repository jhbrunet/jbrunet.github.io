#!/usr/bin/env node
// scripts/verify-gate.mjs — Phased Cross-Platform Release, Speed & Compliance Gate for jbrunet.com
import { execSync } from "node:child_process";
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const STRICT = process.argv.includes("--strict");
const RUN_HTTP = process.argv.includes("--http") || STRICT;
const routesArg = process.argv.find((a) => a.startsWith("--routes="));
const BASE_URL = process.env.VERIFY_BASE_URL || "http://localhost:3000";
const failures = [];

function check(name, fn) {
  try {
    fn();
    console.log(`PASS  ${name}`);
  } catch (err) {
    console.error(`FAIL  ${name}: ${err.message}`);
    failures.push({ name, error: err.message });
  }
}

function scanDirectory(dir, regex, hits = []) {
  if (!existsSync(dir)) return hits;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      scanDirectory(full, regex, hits);
    } else if (/\.(ts|tsx|js|jsx|mjs|mdx|json|txt|py)$/.test(entry)) {
      const lines = readFileSync(full, "utf8").split("\n");
      lines.forEach((line, idx) => {
        if (regex.test(line)) hits.push(`${full}:${idx + 1}: ${line.trim()}`);
      });
    }
  }
  return hits;
}

// 1. Static Codebase, Schema & Compliance Invariants
check("TypeScript strict check", () => {
  execSync("npx tsc --noEmit", { stdio: "pipe" });
});

check("ESLint clean", () => {
  execSync("npm run lint", { stdio: "pipe" });
});

check("Zero FICR Italy references in src/, public/, tests/ (and legacy api/ if present)", () => {
  const hits = [
    ...scanDirectory("src", /\bficr\b/i),
    ...scanDirectory("public", /\bficr\b/i),
    ...scanDirectory("tests", /\bficr\b/i),
    ...scanDirectory("api", /\bficr\b/i)
  ];
  if (hits.length > 0) {
    throw new Error(`FICR references found:\n${hits.join("\n")}`);
  }
});

check("Zero deprecated next/image priority prop", () => {
  const hits = scanDirectory("src", /<Image[^>]*\bpriority\b/);
  if (hits.length > 0) {
    throw new Error(`Replace deprecated priority with preload/fetchPriority:\n${hits.join("\n")}`);
  }
});

check("Zero illegal export const dynamic under cacheComponents", () => {
  const hits = scanDirectory("src", /export\s+const\s+(dynamic|revalidate|fetchCache)\s*=/);
  if (hits.length > 0) {
    throw new Error(`Remove segment config exports incompatible with cacheComponents:\n${hits.join("\n")}`);
  }
});

check("No middleware.ts / proxy.ts collision", () => {
  if (existsSync("middleware.ts") && existsSync("proxy.ts")) {
    throw new Error("Both middleware.ts and proxy.ts detected — delete legacy middleware.ts");
  }
});

check("Zero DOB/club columns in private FIS schema", () => {
  if (existsSync("sql/001_private_fis_core.sql")) {
    const sql = readFileSync("sql/001_private_fis_core.sql", "utf8");
    const athleteBlock = sql.match(/CREATE TABLE[^;]*fis_athletes[\s\S]*?;/i)?.[0] || "";
    if (/\b(birth_?year|birth_?date|dob|club)\b/i.test(athleteBlock)) {
      throw new Error("Prohibited PII column (DOB/club) found in fis_athletes DDL");
    }
  }
});

check("Legacy Python Backend Retired (api/, tests/backend/, requirements.txt)", () => {
  const leftover = ["api", "tests/backend", "requirements.txt"].filter((p) => existsSync(p));
  if (leftover.length > 0) {
    throw new Error(`Legacy Python artifacts still present: ${leftover.join(", ")}`);
  }
});

check("JS/TS Unit & 2026/27 FIS Math Golden Tests", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  if (pkg.scripts?.test) {
    execSync("npm test -- --run", { stdio: "pipe" });
  }
});

check("vercel.json enforces 6 canonical 301 redirects", () => {
  const cfg = JSON.parse(readFileSync("vercel.json", "utf8"));
  const redirects = Array.isArray(cfg.redirects) ? cfg.redirects : [];
  const required = [
    ["/shop", "/coaching"],
    ["/fr/shop", "/fr/coaching"],
    ["/confidentialite", "/fr/confidentialite"],
    ["/conditions", "/fr/conditions"],
    ["/fr/calculateur-points-fis", "/calculateur-points-fis"],
    ["/fr/salle-de-chrono", "/fr/chrono"],
  ];
  for (const [src, dst] of required) {
    const match = redirects.find(
      (r) => r.source === src && r.destination === dst && r.statusCode === 301
    );
    if (!match) {
      throw new Error(`Missing statusCode 301 redirect in vercel.json: ${src} -> ${dst}`);
    }
  }
});

// 2. Phased Live HTTP Route, Redirect, Header & Speed Smoke Gates
async function runHttpChecks() {
  const allCanonicalRoutes = [
    "/", "/fr",
    "/hub", "/fr/chrono",
    "/fis-points-calculator", "/calculateur-points-fis",
    "/coaching", "/fr/coaching",
    "/partners", "/fr/partenaires",
    "/privacy", "/fr/confidentialite",
    "/terms", "/fr/conditions",
    "/guides/fis-points-2026-27", "/fr/guides/points-fis-2026-27"
  ];

  const routesToCheck = routesArg
    ? routesArg.replace("--routes=", "").split(",").map((r) => r.trim()).filter(Boolean)
    : allCanonicalRoutes;

  const expectedRedirects = [
    ["/shop", "/coaching"],
    ["/fr/shop", "/fr/coaching"],
    ["/confidentialite", "/fr/confidentialite"],
    ["/conditions", "/fr/conditions"],
    ["/fr/calculateur-points-fis", "/calculateur-points-fis"],
    ["/fr/salle-de-chrono", "/fr/chrono"],
  ];

  for (const [src, dst] of expectedRedirects) {
    const redirRes = await fetch(`${BASE_URL}${src}`, { redirect: "manual" });
    const loc = redirRes.headers.get("location") || "";
    const resolvedPath = loc ? new URL(loc, BASE_URL).pathname : "";
    if (![301, 308].includes(redirRes.status) || resolvedPath !== dst) {
      failures.push({ name: `Redirect ${src} -> ${dst}`, error: `Got ${redirRes.status} -> ${loc}` });
    } else {
      console.log(`PASS  ${redirRes.status} ${src} -> ${dst}`);
    }
  }

  const nfRes = await fetch(`${BASE_URL}/__verify_not_found_404__`);
  const nfHtml = await nfRes.text();
  const hasEnCaLang = /<html[^>]*\blang="en-CA"/i.test(nfHtml);
  const hasBareHtml = /<html(?:\s*>|\s+(?!lang=))/i.test(nfHtml);
  if (nfRes.status !== 404 || !hasEnCaLang || hasBareHtml) {
    failures.push({
      name: '404 renders valid <html lang="en-CA">',
      error: `Status=${nfRes.status}, hasEnCaLang=${hasEnCaLang}, hasBareHtml=${hasBareHtml}`,
    });
  } else {
    console.log('PASS  404 renders HTTP 404 with <html lang="en-CA">');
  }

  if (STRICT) {
    const apiRes = await fetch(`${BASE_URL}/api/internal/athletes?q=brunet`);
    const xRobots = apiRes.headers.get("x-robots-tag") || "";
    if (!xRobots.includes("noindex")) {
      failures.push({ name: "API X-Robots-Tag noindex", error: `Missing noindex on /api/internal/athletes (got: "${xRobots}")` });
    } else {
      console.log("PASS  API X-Robots-Tag noindex");
    }

    const rulesRes = await fetch(`${BASE_URL}/api/fis-rules.json`);
    const rulesRobots = rulesRes.headers.get("x-robots-tag") || "";
    const rulesCache = rulesRes.headers.get("cache-control") || "";
    let rulesOk = false;
    try {
      const rulesJson = await rulesRes.json();
      rulesOk =
        rulesRes.status === 200 &&
        rulesRobots.includes("noindex") &&
        rulesCache.includes("s-maxage=86400") &&
        rulesJson.rules_edition === "2026/27" &&
        rulesJson.z_value === 0;
    } catch {
      rulesOk = false;
    }
    if (!rulesOk) {
      failures.push({
        name: "Open Data /api/fis-rules.json",
        error: `status=${rulesRes.status}, x-robots-tag="${rulesRobots}", cache-control="${rulesCache}"`,
      });
    } else {
      console.log("PASS  /api/fis-rules.json (200, noindex, s-maxage=86400, 2026/27, Z=0)");
    }
  }

  for (const route of routesToCheck) {
    // Warm-up request so local TTFB measures cached/warmed response
    await fetch(`${BASE_URL}${route}`);

    const t0 = performance.now();
    const res = await fetch(`${BASE_URL}${route}`);
    const ttfbMs = Math.round(performance.now() - t0);
    const html = await res.text();

    if (res.status !== 200) {
      failures.push({ name: `Route ${route}`, error: `HTTP ${res.status}` });
      continue;
    }
    const expectedLang =
      route === "/fr" || route.startsWith("/fr/") || route === "/calculateur-points-fis"
        ? "fr-CA"
        : "en-CA";
    if (!new RegExp(`<html[^>]*\\blang="${expectedLang}"`, "i").test(html)) {
      failures.push({ name: `Lang ${expectedLang} on ${route}`, error: `Missing <html lang="${expectedLang}">` });
    }
    const h1Count = (html.match(/<h1[\s>]/gi) || []).length;
    if (h1Count !== 1) {
      failures.push({ name: `Single H1 on ${route}`, error: `Found ${h1Count} <h1> elements` });
    }
    if (STRICT) {
      const hasCsp = Boolean(res.headers.get("content-security-policy"));
      if (!res.headers.get("x-content-type-options")?.includes("nosniff") || !hasCsp) {
        failures.push({ name: `OWASP headers on ${route}`, error: "Missing nosniff or enforcing CSP header" });
      }
      if (!html.includes('rel="canonical"') || !/hreflang="x-default"/i.test(html)) {
        failures.push({ name: `SEO canonical/hreflang on ${route}`, error: "Missing canonical or x-default hreflang in SSR HTML" });
      }
      if (
        route === "/guides/fis-points-2026-27" ||
        route === "/fr/guides/points-fis-2026-27"
      ) {
        const hasArticle = html.includes('"@type":"Article"');
        const hasBreadcrumb = html.includes('"@type":"BreadcrumbList"');
        if (!hasArticle || !hasBreadcrumb) {
          failures.push({
            name: `Guide JSON-LD on ${route}`,
            error: `hasArticle=${hasArticle}, hasBreadcrumb=${hasBreadcrumb}`,
          });
        }
      }
      if (ttfbMs > 120) {
        failures.push({ name: `TTFB budget on ${route}`, error: `${ttfbMs}ms exceeded 120ms local budget` });
      }
    }
  }
  console.log(`Checked ${routesToCheck.length} route(s) (strict=${STRICT}).`);
}

if (RUN_HTTP) {
  await runHttpChecks();
}

if (failures.length > 0) {
  console.error(`\nGATE FAILED (${failures.length} issues)`);
  for (const f of failures) {
    console.error(`  FAIL  ${f.name}: ${f.error}`);
  }
  process.exit(1);
}
console.log("\nALL AUTOMATED VERIFICATION GATES PASSED.");
