#!/usr/bin/env node
// scripts/verify-ui-freeze.mjs — Mechanical read-only freeze check for ui-refresh
import { execFileSync } from "node:child_process";

const FROZEN_PATHS = [
  "src/lib/",
  "src/data/",
  "src/app/api/",
  "sql/",
  "public/workers/",
  "tests/",
  "next.config.ts",
  "vercel.json",
  "src/app/sitemap.ts",
  "src/app/robots.ts",
  "src/app/manifest.ts",
];

const APP_ROUTE_OR_LAYOUT_RE = /^src\/app\/(?:.+\/)?(?:page|layout)\.tsx$/;

function git(args, cwd) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function normalizePath(filePath) {
  return filePath.replace(/\\/g, "/");
}

const UNFROZEN_EXCEPTIONS = new Set([
  "tests/e2e/tier1.mjs",
  "tests/e2e/tier2.mjs",
]);

function matchesFrozenPath(filePath) {
  if (UNFROZEN_EXCEPTIONS.has(filePath)) return false;
  return FROZEN_PATHS.some((entry) =>
    entry.endsWith("/") ? filePath.startsWith(entry) : filePath === entry
  );
}

function resolveBaseRef(repoRoot) {
  for (const ref of ["origin/v3-upgrade", "v3-upgrade"]) {
    try {
      git(["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], repoRoot);
      return ref;
    } catch {
      // Try fallback ref.
    }
  }
  console.error(
    "FAIL  verify:ui-freeze: neither origin/v3-upgrade nor v3-upgrade exists as a commit ref."
  );
  process.exit(1);
}

function parseNameStatusZ(raw) {
  const tokens = raw.split("\0");
  const entries = [];
  let i = 0;
  while (i < tokens.length) {
    const status = tokens[i++];
    if (!status) continue;
    const code = status[0];
    if (code === "R" || code === "C") {
      const oldPath = normalizePath(tokens[i++] || "");
      const newPath = normalizePath(tokens[i++] || "");
      if (oldPath || newPath) {
        entries.push({ status, code, oldPath, newPath });
      }
    } else {
      const filePath = normalizePath(tokens[i++] || "");
      if (filePath) {
        entries.push({ status, code, oldPath: filePath, newPath: filePath });
      }
    }
  }
  return entries;
}

const repoRoot = git(["rev-parse", "--show-toplevel"], process.cwd()).trim();
const baseRef = resolveBaseRef(repoRoot);

const violations = new Map();
function recordViolation(filePath, reason, scope, status) {
  const key = `${filePath}\0${reason}`;
  let entry = violations.get(key);
  if (!entry) {
    entry = { path: filePath, reason, details: new Set() };
    violations.set(key, entry);
  }
  entry.details.add(`${scope}:${status}`);
}

const diffScopes = [
  { scope: "HEAD", args: ["diff", "--name-status", "-M", "-z", baseRef, "HEAD"] },
  { scope: "index", args: ["diff", "--name-status", "-M", "-z", "--cached", baseRef] },
  { scope: "worktree", args: ["diff", "--name-status", "-M", "-z", baseRef] },
];

for (const { scope, args } of diffScopes) {
  const raw = git(args, repoRoot);
  for (const { status, code, oldPath, newPath } of parseNameStatusZ(raw)) {
    if (oldPath && matchesFrozenPath(oldPath)) {
      recordViolation(oldPath, "frozen path modified/touched", scope, status);
    }
    if (newPath && newPath !== oldPath && matchesFrozenPath(newPath)) {
      recordViolation(
        newPath,
        code === "R" ? "renamed into frozen path" : "copied into frozen path",
        scope,
        status
      );
    }
    if ((code === "D" || code === "R") && APP_ROUTE_OR_LAYOUT_RE.test(oldPath)) {
      const reason =
        code === "D"
          ? "deleted existing route/layout"
          : `renamed existing route/layout -> ${newPath}`;
      recordViolation(oldPath, reason, scope, status);
    }
  }
}

const untrackedRaw = git(["ls-files", "--others", "--exclude-standard", "-z"], repoRoot);
for (const rawPath of untrackedRaw.split("\0")) {
  if (!rawPath) continue;
  const filePath = normalizePath(rawPath);
  if (matchesFrozenPath(filePath)) {
    recordViolation(filePath, "untracked file in frozen path", "untracked", "??");
  }
}

if (violations.size > 0) {
  const sorted = Array.from(violations.values()).sort(
    (a, b) => a.path.localeCompare(b.path) || a.reason.localeCompare(b.reason)
  );
  console.error(
    `FAIL  verify:ui-freeze (${sorted.length} violation(s) against ${baseRef}):`
  );
  for (const v of sorted) {
    console.error(`  - ${v.path} [${Array.from(v.details).join(", ")}] — ${v.reason}`);
  }
  process.exit(1);
}

console.log(
  `PASS  verify:ui-freeze (base=${baseRef}, 0 frozen violations across HEAD, index, worktree, untracked)`
);
