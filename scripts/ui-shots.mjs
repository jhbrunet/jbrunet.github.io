#!/usr/bin/env node
// scripts/ui-shots.mjs — Reusable multi-route, dual-theme CDP visual capture & layout check runner.
// Keeps generated PNGs strictly outside git (default: /tmp/ui-shots).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { analyzeAccentPixels, withCdp } from '../tests/e2e/cdp_client.mjs';

function parseArgs(argv) {
  const opts = {
    routes: ['/', '/fr'],
    out: '/tmp/ui-shots',
    baseUrl: null,
    themes: ['dark', 'snow'],
    strict: false,
  };
  for (const arg of argv) {
    if (arg.startsWith('--routes=')) {
      opts.routes = arg
        .slice('--routes='.length)
        .split(',')
        .map((r) => r.trim())
        .filter(Boolean);
    } else if (arg.startsWith('--out=')) {
      opts.out = arg.slice('--out='.length).trim() || '/tmp/ui-shots';
    } else if (arg.startsWith('--base-url=')) {
      opts.baseUrl = arg.slice('--base-url='.length).trim().replace(/\/$/, '');
    } else if (arg.startsWith('--themes=')) {
      opts.themes = arg
        .slice('--themes='.length)
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter((t) => t === 'dark' || t === 'snow');
    } else if (arg === '--strict') {
      opts.strict = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: node scripts/ui-shots.mjs [--routes=/,/fr] [--out=/tmp/ui-shots] [--themes=dark,snow] [--base-url=URL] [--strict]'
      );
      process.exit(0);
    }
  }
  return opts;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function routeSlug(route) {
  if (route === '/') return 'home';
  return route.replace(/^\/+/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').toLowerCase() || 'root';
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
  });
}

async function waitForServer(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // keep polling
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for Next.js server at ${url}`);
}

async function startNextServer() {
  if (!fs.existsSync(path.join(process.cwd(), '.next', 'BUILD_ID'))) {
    throw new Error('Missing production build (.next/BUILD_ID). Run `npm run build` first.');
  }
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const nextBin = path.join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');
  const proc = spawn(process.execPath, [nextBin, 'start', '-H', '127.0.0.1', '-p', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
    env: { ...process.env, NODE_ENV: 'production' },
  });
  let stderr = '';
  proc.stderr.on('data', (d) => {
    stderr += d.toString();
  });
  const killGroup = (sig) => {
    try {
      process.kill(-proc.pid, sig);
    } catch {
      try {
        proc.kill(sig);
      } catch {
        // already exited
      }
    }
  };
  try {
    await waitForServer(`${baseUrl}/`, 25000);
  } catch (err) {
    killGroup('SIGKILL');
    throw new Error(`${err.message}\n${stderr}`);
  }
  return {
    baseUrl,
    close: async () => {
      if (proc.exitCode !== null || proc.killed) return;
      killGroup('SIGTERM');
      await Promise.race([new Promise((r) => proc.once('exit', r)), sleep(1500)]);
      if (proc.exitCode === null) killGroup('SIGKILL');
      proc.stdout?.destroy();
      proc.stderr?.destroy();
    },
  };
}

async function capturePng(cdp, outPath, { fullPage = false } = {}) {
  const { data } = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: fullPage,
    fromSurface: true,
  });
  const buf = Buffer.from(data, 'base64');
  fs.writeFileSync(outPath, buf);
  return buf;
}

async function primeTheme(cdp, baseUrl, route, theme) {
  await cdp.navigate(`${baseUrl}${route}`, { settleMs: 200 });
  await cdp.callFn((t) => {
    try {
      if (t === 'snow') {
        localStorage.setItem('jb_hub_theme_v1', 'snow');
        document.documentElement.dataset.theme = 'snow';
      } else {
        localStorage.removeItem('jb_hub_theme_v1');
        delete document.documentElement.dataset.theme;
      }
    } catch {
      // ignore storage errors
    }
  }, theme);
  await cdp.navigate(`${baseUrl}${route}`, { settleMs: 420 });
}

async function warmLazyMedia(cdp) {
  const docHeight = await cdp.evaluate('document.documentElement.scrollHeight');
  const step = 700;
  for (let y = 0; y <= docHeight; y += step) {
    await cdp.scrollToY(y);
    await sleep(90);
  }
  await cdp.evaluate(`
    Promise.all(Array.from(document.images).map(img => {
      if (img.complete) return true;
      return new Promise(res => {
        const t = setTimeout(() => res(false), 3000);
        img.addEventListener('load', () => { clearTimeout(t); res(true); }, { once: true });
        img.addEventListener('error', () => { clearTimeout(t); res(false); }, { once: true });
      });
    }))
  `);
  await cdp.scrollToY(0);
  await sleep(260);
}

async function measureLayoutDiagnostics(cdp, viewportW) {
  return cdp.evaluate(`(() => {
    const header = document.querySelector('header.site-header');
    const hr = header ? header.getBoundingClientRect() : null;
    const brand = header ? header.querySelector('.site-header-brand') : null;
    const controls = header ? header.querySelector('.site-header-controls') : null;
    const br = brand ? brand.getBoundingClientRect() : null;
    const cr = controls ? controls.getBoundingClientRect() : null;
    const headerOverlap = br && cr ? br.right > cr.left + 1 : false;
    const headerOverflow = hr ? (header.scrollWidth > header.clientWidth + 1 || (cr && cr.right > hr.right + 1.5)) : false;
    const headerControls = controls
      ? Array.from(controls.querySelectorAll('a, button')).filter(el => getComputedStyle(el).display !== 'none').map(el => {
          const r = el.getBoundingClientRect();
          return { text: (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 18), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right) };
        })
      : [];

    const sb = document.querySelector('.split-board');
    const splitBoard = sb && getComputedStyle(sb).display !== 'none'
      ? { scrollH: sb.scrollHeight, clientH: sb.clientHeight, overflows: sb.scrollHeight > sb.clientHeight + 1 }
      : null;

    const ctaRow = document.querySelector('.pitch-cta-row');
    const ctaBottom = ctaRow ? Math.round(ctaRow.getBoundingClientRect().bottom) : null;
    const hero = document.querySelector('#start-gate');
    const heroBottom = hero ? Math.round(hero.getBoundingClientRect().bottom) : null;
    const h1 = document.querySelector('h1');
    const h1Font = h1 ? getComputedStyle(h1).fontFamily : '';
    const h1Size = h1 ? Math.round(parseFloat(getComputedStyle(h1).fontSize)) : 0;

    return {
      viewportW: ${viewportW},
      themeAttr: document.documentElement.dataset.theme || 'dark',
      lang: document.documentElement.lang,
      headerOverflow,
      headerOverlap,
      headerControls,
      splitBoard,
      ctaBottom,
      heroBottom,
      h1Size,
      h1Font: h1Font.split(',')[0] || '',
    };
  })()`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  fs.mkdirSync(opts.out, { recursive: true });
  const headlessBin = process.env.CHROME_BIN || '/usr/bin/google-chrome';

  let managedServer = null;
  let baseUrl = opts.baseUrl;
  if (!baseUrl) {
    managedServer = await startNextServer();
    baseUrl = managedServer.baseUrl;
  }

  const report = [];
  let hasFailure = false;

  try {
    await withCdp({ headlessBin }, async (cdp) => {
      for (const route of opts.routes) {
        const slug = routeSlug(route);
        const isHome = route === '/' || route === '/fr';
        const isHub = route === '/hub' || route === '/fr/chrono';

        for (const theme of opts.themes) {
          // 1. Desktop 1440x900
          await cdp.setViewport(1440, 900);
          await primeTheme(cdp, baseUrl, route, theme);
          const pcHeroBuf = await capturePng(
            cdp,
            path.join(opts.out, `${slug}-${theme}-pc-1440x900.png`)
          );
          const pcAccent = analyzeAccentPixels(pcHeroBuf);
          const pcOverflow = await cdp.checkHorizontalOverflow(1440);
          const pcDiag = await measureLayoutDiagnostics(cdp, 1440);
          const pcErrors = [...cdp.pageErrors];
          const pc404 = cdp.getUnexpected404s({ allowFaviconIco: true });

          let splitBoardMidOverflow = false;
          if (isHome) {
            await cdp.callFn(() => {
              const g3 = document.querySelector('#gate-03');
              if (g3) {
                window.scrollTo({
                  top: Math.max(0, g3.getBoundingClientRect().top + window.scrollY - 90),
                  behavior: 'instant',
                });
                window.dispatchEvent(new Event('scroll'));
              }
            });
            await sleep(450);
            await capturePng(cdp, path.join(opts.out, `${slug}-${theme}-pc-mid-gate03.png`));

            await cdp.callFn(() => {
              const g5 = document.querySelector('#gate-05');
              if (g5) {
                window.scrollTo({
                  top: Math.max(0, g5.getBoundingClientRect().top + window.scrollY - 90),
                  behavior: 'instant',
                });
                window.dispatchEvent(new Event('scroll'));
              }
            });
            await sleep(550);
            await capturePng(cdp, path.join(opts.out, `${slug}-${theme}-pc-mid-gate05.png`));

            await cdp.callFn(() => {
              const g7 = document.querySelector('#gate-07');
              if (g7) {
                window.scrollTo({
                  top: Math.max(0, g7.getBoundingClientRect().top + window.scrollY - 90),
                  behavior: 'instant',
                });
                window.dispatchEvent(new Event('scroll'));
              }
            });
            await sleep(1150);
            await capturePng(cdp, path.join(opts.out, `${slug}-${theme}-pc-mid-gate07.png`));
            const midDiag = await measureLayoutDiagnostics(cdp, 1440);
            if (midDiag.splitBoard?.overflows) splitBoardMidOverflow = true;

            await cdp.callFn(() => {
              window.scrollTo({
                top: Math.max(0, document.documentElement.scrollHeight - 900),
                behavior: 'instant',
              });
              window.dispatchEvent(new Event('scroll'));
            });
            await sleep(550);
            await capturePng(cdp, path.join(opts.out, `${slug}-${theme}-pc-gate08-footer.png`));

            await warmLazyMedia(cdp);
            // Force offscreen content-visibility:auto sections to paint cleanly during full-page capture
            await cdp.evaluate(`(() => {
              const s = document.createElement('style');
              s.id = '__ui_shots_cv__';
              s.textContent = '.gate-block, .course-gate-connector, .site-legal-footer { content-visibility: visible !important; }';
              document.head.appendChild(s);
            })()`);
            await sleep(200);
          }

          await capturePng(
            cdp,
            path.join(opts.out, `${slug}-${theme}-pc-full.png`),
            { fullPage: true }
          );
          if (isHome) {
            await cdp.evaluate(`document.getElementById('__ui_shots_cv__')?.remove();`);
          }

          // 2. Mobile 390x844 + 390x720 fold check
          await cdp.setViewport(390, 844);
          await cdp.navigate(`${baseUrl}${route}`, { settleMs: 420 });
          const mobHeroBuf = await capturePng(
            cdp,
            path.join(opts.out, `${slug}-${theme}-mobile-390x844.png`)
          );
          const mobAccent = analyzeAccentPixels(mobHeroBuf);
          const mobOverflow = await cdp.checkHorizontalOverflow(390);
          const mobDiag = await measureLayoutDiagnostics(cdp, 390);
          const mobErrors = [...cdp.pageErrors];

          await cdp.setViewport(390, 720);
          await sleep(140);
          const fold720Diag = await measureLayoutDiagnostics(cdp, 390);

          await cdp.setViewport(390, 844);
          await sleep(120);
          if (isHome) {
            await warmLazyMedia(cdp);
            await cdp.evaluate(`(() => {
              const s = document.createElement('style');
              s.id = '__ui_shots_cv__';
              s.textContent = '.gate-block, .course-gate-connector, .site-legal-footer { content-visibility: visible !important; }';
              document.head.appendChild(s);
            })()`);
            await sleep(200);
          }
          await capturePng(
            cdp,
            path.join(opts.out, `${slug}-${theme}-mobile-full.png`),
            { fullPage: true }
          );
          if (isHome) {
            await cdp.evaluate(`document.getElementById('__ui_shots_cv__')?.remove();`);
          }

          if (isHub) {
            await cdp.evaluate('window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });');
            await sleep(250);
            await capturePng(cdp, path.join(opts.out, `${slug}-${theme}-mobile-footer.png`));
          }

          // 3. Mobile 320x568 overflow + header fit check
          await cdp.setViewport(320, 568);
          await cdp.navigate(`${baseUrl}${route}`, { settleMs: 320 });
          const m320Overflow = await cdp.checkHorizontalOverflow(320);
          const m320Diag = await measureLayoutDiagnostics(cdp, 320);

          const entry = {
            route,
            theme,
            pc: {
              overflowOk: pcOverflow.ok,
              scrollW: pcOverflow.scrollWidth,
              accentPct: pcAccent.accentPct,
              splitBoard: pcDiag.splitBoard,
              splitBoardMidOverflow,
              h1Size: pcDiag.h1Size,
              h1Font: pcDiag.h1Font,
              headerOverflow: pcDiag.headerOverflow,
              errors: pcErrors.length,
              unexpected404: pc404.length,
            },
            mobile390: {
              overflowOk: mobOverflow.ok,
              scrollW: mobOverflow.scrollWidth,
              accentPct: mobAccent.accentPct,
              headerOverflow: mobDiag.headerOverflow,
              headerOverlap: mobDiag.headerOverlap,
              ctaBottom390x844: mobDiag.ctaBottom,
              ctaBottom390x720: fold720Diag.ctaBottom,
              heroBottom390x720: fold720Diag.heroBottom,
              headerControls: mobDiag.headerControls,
              errors: mobErrors.length,
            },
            mobile320: {
              overflowOk: m320Overflow.ok,
              scrollW: m320Overflow.scrollWidth,
              headerOverflow: m320Diag.headerOverflow,
              headerOverlap: m320Diag.headerOverlap,
            },
          };
          report.push(entry);

          const issueFlags = [];
          if (!pcOverflow.ok) issueFlags.push(`pc-overflow(${pcOverflow.scrollWidth})`);
          if (!mobOverflow.ok) issueFlags.push(`mob390-overflow(${mobOverflow.scrollWidth})`);
          if (!m320Overflow.ok) issueFlags.push(`mob320-overflow(${m320Overflow.scrollWidth})`);
          if (mobDiag.headerOverflow || mobDiag.headerOverlap) issueFlags.push('mob390-header');
          if (m320Diag.headerOverflow || m320Diag.headerOverlap) issueFlags.push('mob320-header');
          if (pcDiag.splitBoard?.overflows || splitBoardMidOverflow) issueFlags.push('split-board-scroll');
          if (pcAccent.accentPct >= 10 || mobAccent.accentPct >= 10) issueFlags.push(`accent>=10%`);
          if (isHome && fold720Diag.ctaBottom && fold720Diag.ctaBottom > 720) {
            issueFlags.push(`cta-below-720(${fold720Diag.ctaBottom}px)`);
          }
          if (pcErrors.length || mobErrors.length) issueFlags.push(`errors(${pcErrors.length + mobErrors.length})`);
          if (pc404.length) issueFlags.push(`404(${pc404.length})`);

          if (issueFlags.length > 0) hasFailure = true;

          console.log(
            `${issueFlags.length ? 'WARN' : 'OK  '}  ${route} [${theme}]  ` +
              `pcAccent=${pcAccent.accentPct}% mobAccent=${mobAccent.accentPct}% ` +
              `h1=${pcDiag.h1Size}px(${pcDiag.h1Font}) ` +
              `cta720=${fold720Diag.ctaBottom ?? '-'}px ` +
              `splitBoard=${pcDiag.splitBoard ? `${pcDiag.splitBoard.scrollH}/${pcDiag.splitBoard.clientH}` : '-'} ` +
              (issueFlags.length ? `ISSUES=[${issueFlags.join(', ')}]` : 'ALL_CLEAN')
          );
          if (pcErrors.length || mobErrors.length) {
            console.log('      ERRORS:', [...pcErrors, ...mobErrors].slice(0, 5));
          }
          if (pc404.length) {
            console.log('      404s:', pc404.slice(0, 5));
          }
          if (!m320Overflow.ok || m320Diag.headerOverflow || m320Diag.headerOverlap) {
            console.log('      320px diag:', JSON.stringify({ ov: m320Overflow, hdr: m320Diag.headerControls }));
          }
        }
      }
    });
  } finally {
    if (managedServer) await managedServer.close();
  }

  fs.writeFileSync(path.join(opts.out, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`\nSaved screenshots + report.json to ${opts.out}`);
  process.exit(opts.strict && hasFailure ? 1 : 0);
}

main().catch((err) => {
  console.error('ui-shots failed:', err);
  process.exit(1);
});
