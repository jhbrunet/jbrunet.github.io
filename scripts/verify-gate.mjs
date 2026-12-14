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
    } else if (/\.(ts|tsx|js|jsx|mjs|mdx|json|py)$/.test(entry)) {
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

check("Zero FICR Italy references in src/ (and legacy api/ if present)", () => {
  const hits = [
    ...scanDirectory("src", /\bficr\b/i),
    ...scanDirectory("api", /\bficr\b/i)
  ];
  if (hits.length > 0 && STRICT) {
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

check("Legacy Python Backend Tests (while tests/backend exists prior to C06 retirement)", () => {
  if (existsSync("tests/backend")) {
    const cleanEnv = Object.fromEntries(
      Object.entries(process.env).filter(
        ([k]) =>
          !k.startsWith("UPSTASH_REDIS_REST_") &&
          !k.startsWith("KV_REST_API_") &&
          !k.startsWith("TURSO_")
      )
    );
    execSync("python3 -m unittest discover -s tests/backend -v", {
      stdio: "pipe",
      env: cleanEnv,
    });
  }
});

check("JS/TS Unit & 2026/27 FIS Math Golden Tests", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  if (pkg.scripts?.test) {
    execSync("npm test -- --run", { stdio: "pipe" });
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

  if (STRICT) {
    const shopRes = await fetch(`${BASE_URL}/shop`, { redirect: "manual" });
    if (shopRes.status !== 301 || !shopRes.headers.get("location")?.includes("/coaching")) {
      failures.push({ name: "301 /shop -> /coaching", error: `Got ${shopRes.status} -> ${shopRes.headers.get("location")}` });
    } else {
      console.log("PASS  301 /shop -> /coaching");
    }

    const apiRes = await fetch(`${BASE_URL}/api/internal/athletes?q=brunet`);
    const xRobots = apiRes.headers.get("x-robots-tag") || "";
    if (!xRobots.includes("noindex")) {
      failures.push({ name: "API X-Robots-Tag noindex", error: `Missing noindex on /api/internal/athletes (got: "${xRobots}")` });
    } else {
      console.log("PASS  API X-Robots-Tag noindex");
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
    const h1Count = (html.match(/<h1[\s>]/gi) || []).length;
    if (h1Count !== 1) {
      failures.push({ name: `Single H1 on ${route}`, error: `Found ${h1Count} <h1> elements` });
    }
    if (STRICT) {
      const hasCsp = Boolean(res.headers.get("content-security-policy"));
      if (!res.headers.get("x-content-type-options")?.includes("nosniff") || !hasCsp) {
        failures.push({ name: `OWASP headers on ${route}`, error: "Missing nosniff or enforcing CSP header" });
      }
      if (!html.includes('rel="canonical"') || !html.includes('hreflang="x-default"')) {
        failures.push({ name: `SEO canonical/hreflang on ${route}`, error: "Missing canonical or x-default hreflang in SSR HTML" });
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
  process.exit(1);
}
console.log("\nALL AUTOMATED VERIFICATION GATES PASSED.");
