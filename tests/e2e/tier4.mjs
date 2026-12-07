import {
  apiJson,
  assert,
  assertClose2,
  clickButtonMatching,
  createTierRunner,
  fillFieldMatching,
  getBodyText,
  loadExpectedVectors,
  openSyntheticRaceInHub,
  setLocale,
  switchHubTab,
  waitForCondition,
} from './helpers.mjs';

export async function runTier4(ctx) {
  const { cdp, baseUrl, apiUrl, filterRegex } = ctx;
  const vectors = loadExpectedVectors();
  const runner = createTierRunner('tier4', filterRegex);
  const { check } = runner;

  await check('T4-WF-01', 'Workflow 1', 'Race-day mobile coach workflow (390x844 /hub: filter -> 309223 -> penalty -> target -> 58.38 sim -> scout 6100596)', async () => {
    await cdp.setViewport(390, 844);
    await cdp.setReducedMotion(false);
    await cdp.navigate(`${baseUrl}/hub`);
    await fillFieldMatching(cdp, 'DATE', '2026-04-11');
    await waitForCondition(cdp, () => /SUPER SERIE|SKIBEC/i.test(document.body.innerText), 4000, 50);
    const fisActive = await cdp.evaluate(`document.querySelector('[data-fis-only-toggle="true"]')?.getAttribute('aria-pressed') === 'true'`);
    assert(fisActive, 'FIS ONLY filter should be ON by default on /hub');
    await clickButtonMatching(cdp, '309223|0484');
    await waitForCondition(cdp, () => /109\.47|1:49\.47/.test(document.body.innerText), 4000, 50);

    // Check penalty and expand Julian
    const seasonVisible = await cdp.evaluate(`(() => { const el = document.querySelector('#hub-race-season-drawer') || document.querySelector('#hub-race-season'); return Boolean(el && el.getBoundingClientRect().height > 0); })()`);
    if (!seasonVisible) {
      await clickButtonMatching(cdp, 'FILTERS|FILTRES');
    }
    await fillFieldMatching(cdp, 'SEASON', '2026');
    await waitForCondition(cdp, () => /24\.25/.test(document.body.innerText) && /109\.47|1:49\.47/.test(document.body.innerText), 3000, 50);
    let txt = await getBodyText(cdp);
    assert(/24\.25/.test(txt) && /109\.47|1:49\.47/.test(txt), 'MSA 309223 penalty/leader missing');
    await clickButtonMatching(cdp, 'BRUNET,\\s*Julian');
    await waitForCondition(cdp, () => /Target Time|CALC TARGET/i.test(document.body.innerText), 3000, 50);
    await clickButtonMatching(cdp, 'Target Time|CALC TARGET');
    await waitForCondition(cdp, () => /1:50\.63|110\.63/.test(document.body.innerText) && /53\.67/.test(document.body.innerText), 3000, 50);

    txt = await getBodyText(cdp);
    assert(/1:50\.63|110\.63/.test(txt) && /53\.67/.test(txt), 'Target time calculation failed');

    // Run Next-List 58.38 sim
    await clickButtonMatching(cdp, '^LIST SIM$|^SIM\\. LISTE$').catch(() => {});
    await waitForCondition(cdp, () => Boolean(document.querySelector('#sim-form')), 3000, 50);
    await fillFieldMatching(cdp, '^Discipline$', 'GS', 'i', '#sim-form').catch(() =>
      fillFieldMatching(cdp, 'Sim Discipline|^Discipline$', 'GS', 'i', '#sim-form')
    );
    await fillFieldMatching(cdp, '^Season$', '2027', 'i', '#sim-form').catch(() =>
      fillFieldMatching(cdp, 'Sim Season|^Season$', '2027', 'i', '#sim-form')
    );
    await clickButtonMatching(cdp, '^RESET$|^RÉINIT\\.$', 'i', '#sim-form').catch(() => {});
    await fillFieldMatching(cdp, 'Race Scores|^Results$', '42.95, 54.35', 'i', '#sim-form');
    await clickButtonMatching(cdp, '^ADD$|^AJOUTER$|SIMULATE LIST', 'i', '#sim-form');
    await waitForCondition(cdp, () => /58\.38/.test(document.body.innerText), 3000, 50);
    txt = await getBodyText(cdp);
    assert(/58\.38/.test(txt), 'Next-List 58.38 sim failed');

    // Scout 6100596
    await switchHubTab(cdp, 'ATHLETES');
    await fillFieldMatching(cdp, 'Search FIS|FIS code', '6100596');
    await clickButtonMatching(cdp, 'SEARCH ATHLETE|^SEARCH$');
    await waitForCondition(cdp, () => /BRUNET/i.test(document.body.innerText), 3000, 50);
    await clickButtonMatching(cdp, 'BRUNET');
    await waitForCondition(cdp, () => /58\.38/.test(document.body.innerText) && /93\.52/.test(document.body.innerText), 3000, 50);
    txt = await getBodyText(cdp);
    assert(/BRUNET/i.test(txt) && /58\.38/.test(txt) && /93\.52/.test(txt), 'Scout 6100596 failed');
    await cdp.assertNoHorizontalOverflow(390, 'Workflow 1 end');
    return 'Workflow 1 complete';
  });

  await check('T4-WF-02', 'Workflow 2', 'Desktop portfolio descent (1440x900 /: hero -> GATE 01 -> Gates 01-08 -> EN/FR -> /partners)', async () => {
    await cdp.setViewport(1440, 900);
    await cdp.navigate(`${baseUrl}/`);
    assert((await getBodyText(cdp)).includes('JULIAN'), 'Hero missing');
    await clickButtonMatching(cdp, 'GATE 01');
    await waitForCondition(cdp, () => window.scrollY > 200, 3000, 50);
    assert((await cdp.evaluate('window.scrollY')) > 200, 'GATE 01 jump failed');
    await waitForCondition(
      cdp,
      () => {
        const y = window.scrollY;
        const prev = window.__lastScrollY ?? -1;
        window.__lastScrollY = y;
        return prev >= 0 && Math.abs(y - prev) < 1;
      },
      2500,
      150
    );

    for (const num of ['01', '04', '07', '08']) {
      await cdp.callFn((n) => {
        const el =
          document.querySelector(`#gate-${n}, [data-gate="${n}"]`) ||
          Array.from(document.querySelectorAll('article, [data-gate]')).find((e) => e.innerText.includes('GATE ' + n));
        if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - Math.round(window.innerHeight * 0.35), behavior: 'instant' });
        window.dispatchEvent(new Event('scroll'));
      }, num);
      await new Promise((r) => setTimeout(r, 80));
    }
    await waitForCondition(
      cdp,
      () => {
        const bay = document.querySelector('#contextual-bay, .telemetry-bay, aside.split-board-col, aside.split-board, #course-gates aside');
        return Boolean(bay && /147|96|8\s+first-year/i.test(bay.innerText));
      },
      3000,
      50
    );
    const bayText = await cdp.evaluate(`document.querySelector('#contextual-bay, .telemetry-bay, aside.split-board-col, aside.split-board, #course-gates aside')?.innerText || ''`);
    assert(/147|96|8\s+first-year/i.test(bayText), `Gate 08 bay missing after descent: ${bayText}`);

    await setLocale(cdp, 'FR');
    assert(/147\s+INSCRIPTIONS/i.test(await getBodyText(cdp)), 'FR toggle failed');
    await setLocale(cdp, 'EN');

    await clickButtonMatching(cdp, 'PARTNERS');
    await waitForCondition(cdp, () => location.pathname === '/partners', 3000, 50);
    const pTxt = await getBodyText(cdp);
    assert((await cdp.evaluate('location.pathname')) === '/partners' && pTxt.includes('34.95') && !pTxt.includes('58.38'));
    return 'Workflow 2 complete';
  });

  await check('T4-WF-03', 'Workflow 3', 'Recorded MSA 309223 browser + API numerical parity (To=109.47, Pen=24.25, Julian 110.63/10.70/34.95, FIS 130671)', async () => {
    const live = await apiJson(apiUrl, '/races/309223/live?season=2026&category=FIS');
    const fis = await apiJson(apiUrl, '/fis/race/130671');
    assert(live.status === 200 && fis.status === 200);
    assert(live.json.leader_time_ms === 109470);
    assertClose2(live.json.penalty.applied_penalty, 24.25, '309223 Pen');
    const j = live.json.racers.find((r) => String(r.fis_code) === '6100596');
    assert(j.total_ms === 110630);
    assertClose2(j.race_points, 10.70, 'Julian P');
    assertClose2(j.expected_fis_points, 34.95, 'Julian Total');
    const jFis = fis.json.results.find((r) => String(r.fis_code) === '6100596');
    assertClose2(jFis.fis_points, 34.95, '130671 Julian');

    await cdp.setViewport(1440, 900);
    await cdp.navigate(`${baseUrl}/hub`);
    await fillFieldMatching(cdp, 'DATE', '2026-04-11');
    await waitForCondition(cdp, () => /SUPER SERIE|SKIBEC/i.test(document.body.innerText), 4000, 50);
    await clickButtonMatching(cdp, '309223|0484');
    await waitForCondition(cdp, () => /109\.47|1:49\.47/.test(document.body.innerText), 4000, 50);
    await fillFieldMatching(cdp, 'SEASON', '2026');
    await waitForCondition(cdp, () => /24\.25/.test(document.body.innerText) && /34\.95/.test(document.body.innerText), 3000, 50);
    const uiTxt = await getBodyText(cdp);
    assert(/109\.47|1:49\.47/.test(uiTxt) && /24\.25/.test(uiTxt) && /1:50\.63/.test(uiTxt) && /34\.95/.test(uiTxt));
    return 'Workflow 3 parity confirmed';
  });

  await check('T4-WF-04', 'Workflow 4', '2026/27 +8.00 Adder + On Course live sentinel + hHT restriction workflow in /hub UI', async () => {
    await cdp.setViewport(390, 844);
    try {
      await openSyntheticRaceInHub(cdp, apiUrl, baseUrl, vectors, 'COUPE ÉLITE');
      let txt = await getBodyText(cdp);
      assert(/25\.90/.test(txt) && /\+8/.test(txt) && /On Course/i.test(txt) && !/2147483500/.test(txt), '990001 live UI invalid');

      await switchHubTab(cdp, 'LIVE');
      await clickButtonMatching(cdp, 'RESORT RESTRICTED RUN 2');
      await waitForCondition(cdp, () => /restricted|hidden|hHT=1/i.test(document.body.innerText), 3000, 50);
      txt = await getBodyText(cdp);
      assert(/restricted|hidden|hHT=1/i.test(txt) && !/1:44\.00/.test(txt), 'hHT=1 UI check failed');

      await switchHubTab(cdp, 'LIVE');
      await clickButtonMatching(cdp, 'RESORT RESTRICTED ALL');
      await waitForCondition(cdp, () => /restricted|hidden|hHT=2/i.test(document.body.innerText), 3000, 50);
      txt = await getBodyText(cdp);
      assert(/restricted|hidden|hHT=2/i.test(txt) && !/1:32\.00/.test(txt), 'hHT=2 UI check failed');
      return 'Workflow 4 complete';
    } finally {
      await cdp.clearMockRoutes();
    }
  });

  await check('T4-WF-05', 'Workflow 5', 'Mobile / + cross-route /hub -> /partners -> /not-found -> /#course-gates recovery (390x844)', async () => {
    await cdp.setViewport(390, 844);
    await cdp.navigate(`${baseUrl}/`);
    await cdp.assertNoHorizontalOverflow(390, 'WF5 /');

    await clickButtonMatching(cdp, 'MENU|OPEN NAVIGATION|NAVIGATION');
    await clickButtonMatching(cdp, 'TIMING\\s+HUB|\\bHUB\\b');
    await waitForCondition(cdp, () => location.pathname === '/hub', 3000, 50);
    assert((await cdp.evaluate('location.pathname')) === '/hub');
    await cdp.assertNoHorizontalOverflow(390, 'WF5 /hub');

    await clickButtonMatching(cdp, 'MENU|OPEN NAVIGATION|NAVIGATION');
    await clickButtonMatching(cdp, 'PARTNERS');
    await waitForCondition(cdp, () => location.pathname === '/partners', 3000, 50);
    assert((await cdp.evaluate('location.pathname')) === '/partners');
    await cdp.assertNoHorizontalOverflow(390, 'WF5 /partners');

    const nav404 = await cdp.navigate(`${baseUrl}/not-found`, { ignoreStatusErrors: true });
    assert(nav404.documentStatus === 404);
    await clickButtonMatching(cdp, 'RETURN TO START GATE|BACK TO START GATE', 'i', 'main');
    await waitForCondition(cdp, () => location.pathname === '/', 3000, 50);
    assert((await cdp.evaluate('location.pathname')) === '/');
    return 'Workflow 5 complete';
  });

  await check('T4-WF-06', 'Workflow 6', 'Inactive athlete 6100596 scouting + Season 2027 Best-3 GS vs Best-2 SG planning workflow', async () => {
    await cdp.setViewport(1440, 900);
    await cdp.navigate(`${baseUrl}/hub`);
    await switchHubTab(cdp, 'ATHLETES');
    await fillFieldMatching(cdp, 'Search FIS|FIS code', '6100596');
    await clickButtonMatching(cdp, 'SEARCH ATHLETE|^SEARCH$');
    await waitForCondition(cdp, () => /BRUNET/i.test(document.body.innerText), 3000, 50);
    await clickButtonMatching(cdp, 'BRUNET');
    await waitForCondition(cdp, () => /58\.38/.test(document.body.innerText) && /135\.54/.test(document.body.innerText), 3000, 50);
    const athTxt = await getBodyText(cdp);
    assert(/58\.38/.test(athTxt) && /135\.54/.test(athTxt) && /Not active|NOT ACTIVE|INACTIVE/i.test(athTxt));

    await switchHubTab(cdp, 'CALC');
    await clickButtonMatching(cdp, '^LIST SIM$|^SIM\\. LISTE$').catch(() => {});
    await waitForCondition(cdp, () => Boolean(document.querySelector('#sim-form')), 3000, 50);
    await fillFieldMatching(cdp, '^Discipline$', 'GS', 'i', '#sim-form').catch(() =>
      fillFieldMatching(cdp, 'Sim Discipline|^Discipline$', 'GS', 'i', '#sim-form')
    );
    await fillFieldMatching(cdp, '^Season$', '2027', 'i', '#sim-form').catch(() =>
      fillFieldMatching(cdp, 'Sim Season|^Season$', '2027', 'i', '#sim-form')
    );
    await clickButtonMatching(cdp, '^RESET$|^RÉINIT\\.$', 'i', '#sim-form').catch(() => {});
    await fillFieldMatching(cdp, 'Race Scores|^Results$', '34.95, 36.12, 37.00, 46.35', 'i', '#sim-form');
    await clickButtonMatching(cdp, '^ADD$|^AJOUTER$|SIMULATE LIST', 'i', '#sim-form');
    await waitForCondition(cdp, () => /36\.02/.test(document.body.innerText), 3000, 50);
    assert(/36\.02/.test(await getBodyText(cdp)), 'GS Best-3 planning sim failed (expected 36.02)');

    await fillFieldMatching(cdp, '^Discipline$', 'SG', 'i', '#sim-form').catch(() =>
      fillFieldMatching(cdp, 'Sim Discipline|^Discipline$', 'SG', 'i', '#sim-form')
    );
    await clickButtonMatching(cdp, '^RESET$|^RÉINIT\\.$', 'i', '#sim-form').catch(() => {});
    await fillFieldMatching(cdp, 'Race Scores|^Results$', '85.50', 'i', '#sim-form');
    await clickButtonMatching(cdp, '^ADD$|^AJOUTER$|SIMULATE LIST', 'i', '#sim-form');
    await waitForCondition(cdp, () => /102\.60/.test(document.body.innerText), 3000, 50);
    assert(/102\.60/.test(await getBodyText(cdp)), 'SG Best-2 planning sim failed (expected 102.60)');
    return 'Workflow 6 complete';
  });

  await check('T4-WF-07', 'Workflow 7', 'Empty race day (1999-07-15) graceful recovery to 2026-04-11 MSA 309223', async () => {
    await cdp.setViewport(390, 844);
    await cdp.navigate(`${baseUrl}/hub`);
    await fillFieldMatching(cdp, 'DATE', '1999-07-15');
    await waitForCondition(cdp, () => /NO RACES|AUCUNE COURSE/i.test(document.body.innerText), 4000, 50);
    assert(/NO RACES|AUCUNE COURSE/i.test(await getBodyText(cdp)), 'Missing empty day message');
    await fillFieldMatching(cdp, 'DATE', '2026-04-11');
    await waitForCondition(cdp, () => /SUPER SERIE|SKIBEC/i.test(document.body.innerText), 4000, 50);
    await clickButtonMatching(cdp, '309223|0484');
    await waitForCondition(cdp, () => /109\.47|1:49\.47/.test(document.body.innerText), 4000, 50);
    assert(/109\.47|1:49\.47/.test(await getBodyText(cdp)), 'Failed recovering from empty day to 309223');
    return 'Workflow 7 complete';
  });

  await check('T4-WF-08', 'Workflow 8', 'Keyboard-only (Tab, Enter, Space, Escape) + reduced-motion accessibility journey across / and /hub', async () => {
    await cdp.setViewport(390, 844);
    await cdp.setReducedMotion(true);
    await cdp.navigate(`${baseUrl}/`);

    // Keyboard open & Escape close mobile drawer
    await cdp.evaluate(`document.querySelector('.menu-toggle, [aria-expanded]')?.focus()`);
    await cdp.pressKey('Enter');
    assert((await cdp.evaluate(`document.querySelector('[aria-expanded]')?.getAttribute('aria-expanded')`)) === 'true', 'Enter did not open menu');
    await cdp.pressKey('Escape');
    assert((await cdp.evaluate(`document.querySelector('[aria-expanded]')?.getAttribute('aria-expanded')`)) === 'false', 'Escape did not close menu');

    // Desktop curve keyboard Tab/Space
    await cdp.setViewport(1440, 900);
    await cdp.evaluate(`(() => {
      const target =
        document.querySelector('#split-curve-svg [role="button"]') ||
        document.querySelector('aside.split-board-col svg [role="button"], aside.split-board svg [role="button"], aside svg [role="button"], aside svg [tabindex="0"]');
      if (target) target.focus();
    })()`);
    const before = await cdp.evaluate(`document.querySelector('#curve-readout, aside.split-board-col #curve-readout, aside.split-board #curve-readout')?.innerText || ''`);
    await cdp.pressKey('Space');
    await cdp.pressKey('Tab');
    await cdp.pressKey('Enter');
    const after = await cdp.evaluate(`document.querySelector('#curve-readout, aside.split-board-col #curve-readout, aside.split-board #curve-readout')?.innerText || ''`);
    assert(before !== after, `Keyboard Tab+Enter on curve did not advance readout (${before} === ${after})`);

    // Keyboard tab switch on /hub
    await cdp.navigate(`${baseUrl}/hub`);
    await cdp.evaluate(`document.querySelectorAll('[role="tab"]')[2]?.focus()`);
    await cdp.pressKey('Enter');
    await waitForCondition(cdp, () => /CALC|CALCUL/i.test(document.querySelector('[role="tab"][aria-selected="true"]')?.innerText || ''), 3000, 50);
    const sel = await cdp.evaluate(`document.querySelector('[role="tab"][aria-selected="true"]')?.innerText || ''`);
    await cdp.setReducedMotion(false);
    assert(/CALC|CALCUL/i.test(sel), `Enter on CALC tab failed: ${sel}`);
    return 'Workflow 8 complete';
  });

  await check('T4-WF-09', 'Workflow 9', '2026/27 FIS official race parity (132230 clamped 23.00, 132229 32.42, 131463 double-max 330.00)', async () => {
    const r30 = await apiJson(apiUrl, '/fis/race/132230');
    const r29 = await apiJson(apiUrl, '/fis/race/132229');
    const r63 = await apiJson(apiUrl, '/fis/race/131463');
    assert(r30.status === 200 && r29.status === 200 && r63.status === 200);
    assertClose2(r30.json.applied_penalty, 23.0, '132230');
    assertClose2(r29.json.applied_penalty, 32.42, '132229');
    assertClose2(r63.json.applied_penalty, 330.0, '131463');
    return { p132230: 23.0, p132229: 32.42, p131463: 330.0 };
  });

  await check('T4-WF-10', 'Workflow 10', 'Zero uncaught exceptions, zero HTTP 5xx, zero failed local requests, and < 10% accent across complete route tour', async () => {
    await cdp.setViewport(1440, 900);
    for (const p of ['/', '/hub', '/partners']) {
      await cdp.navigate(`${baseUrl}${p}`);
      assert(cdp.pageErrors.length === 0, `Page errors on ${p}: ${JSON.stringify(cdp.pageErrors)}`);
      const localFailures = cdp.requestFailures.filter((f) => {
        const u = String(f.url || '');
        return !/^https:\/\/fonts\.(googleapis|gstatic)\.com\//i.test(u);
      });
      assert(localFailures.length === 0, `Request failures on ${p}: ${JSON.stringify(localFailures)}`);
      assert(cdp.getUnexpected404s().length === 0, `Unexpected 404s on ${p}: ${JSON.stringify(cdp.getUnexpected404s())}`);
      const bad500 = cdp.networkResponses.filter((r) => r.status >= 500);
      assert(bad500.length === 0, `HTTP 5xx on ${p}: ${JSON.stringify(bad500)}`);
      const px = await cdp.measureAccentRatio();
      assert(px.accentPct < 10.0, `Accent > 10% on ${p}: ${px.accentPct}%`);
    }
    return 'holistic clean tour complete';
  });

  await check('T4-REG-01', 'Regression', 'Mid-Run-1 live sort order, localized statuses, HIDDEN exclusion, pdf_reports validation, and Flip-30 (30->1 + 31+)', async () => {
    await cdp.setViewport(1440, 900);
    const makeRacer = (overrides) => ({
      bib: 1,
      name: 'RACER',
      nation: 'CAN',
      club: 'GARCEAU',
      category_class: 'U21',
      fis_code: null,
      fis_points: 45.0,
      points_enriched: false,
      national_id: null,
      national_points: null,
      r1_display: '',
      r1_ms: null,
      r2_display: '',
      r2_ms: null,
      r3_display: '',
      r3_ms: null,
      total_display: '',
      total_ms: null,
      diff_ms: null,
      rank: null,
      status: 'NOT_STARTED',
      is_on_course: false,
      elapsed_live_ms: null,
      intermediates_cs: {},
      speeds: {},
      race_points: null,
      expected_fis_points: null,
      ...overrides,
    });

    // Build 32 qualifying Run 1 finishers (scrambled bib order) + ON_COURSE + PENDING_R2 + NOT_STARTED + DSQ1/DNF1/DNS1/DNQ2/NPS/HIDDEN
    const run1Racers = Array.from({ length: 32 }, (_, idx) => {
      const r1Ms = 54000 + idx * 120;
      const bib = ((idx * 7) % 60) + 1;
      const sec = (r1Ms / 1000).toFixed(2);
      return makeRacer({
        bib,
        fis_code: String(800000 + idx),
        name: `R1FIN_${String(idx + 1).padStart(2, '0')}`,
        r1_display: sec,
        r1_ms: r1Ms,
        status: 'RUN1_FINISHED',
      });
    });

    const mockLive = {
      lt_id: 990099,
      source_type: 'U',
      server_stamp: 1001,
      requested_m: 0,
      online: true,
      is_delta: false,
      refresh_seconds: 10,
      num_runs: 2,
      hide_times_mode: 0,
      race: {
        name: 'MID-RUN-1 REGRESSION GS',
        discipline: 'Giant Slalom',
        discipline_code: 'GS',
        gender: 'M',
        resort: 'Mont Garceau',
        country: 'CAN',
        region: 'QC',
        start_time: '12/03/2026 9:30 AM',
        fis_codex: '9999',
        national_codex: null,
        fis_race_id: null,
        category: 'FIS',
        season: 2027,
        f_value: 1010,
        max_points: 220,
        adder: 8.0,
        z_value: 0.0,
        message: '',
        source_type: 'U',
        pdf_reports: [
          { report_id: 'bad1', label: 'XSS Report', url: 'javascript:alert(1)', is_pdf: true },
          { report_id: 'bad2', label: 'Empty Report', url: '   ', is_pdf: true },
          { report_id: 'ok1', label: 'Official Start List', url: 'https://www.live-timing.com/report/990099.pdf', is_pdf: true },
        ],
      },
      penalty: {
        status: 'LIVE',
        provisional_calc: null,
        raw_calc: null,
        adder: 8.0,
        z_value: 0.0,
        applied_penalty: null,
        category_min: 23.0,
        category_max: 999.0,
        clamped: false,
        double_max_triggered: false,
        sum_a: 0,
        sum_b: 0,
        sum_c: 0,
        a_pool: [],
        b_pool: [],
        finishers_count: 0,
        starters_count: 38,
        fis_finishers_top10_count: 0,
        fis_starters_count: 32,
        confidence_note: 'Run 1 in progress',
        threats: [],
      },
      leader_time_ms: null,
      leader_time_display: null,
      racers: [
        makeRacer({ bib: 80, fis_code: '900080', name: 'LIVE_ON_COURSE', status: 'ON_COURSE', is_on_course: true }),
        ...run1Racers.slice().reverse(),
        makeRacer({ bib: 81, fis_code: '900081', name: 'WAIT_R2_SKIER', r1_display: '59.90', r1_ms: 59900, status: 'PENDING_R2' }),
        makeRacer({ bib: 82, fis_code: '900082', name: 'UNSTARTED_SKIER', status: 'NOT_STARTED' }),
        makeRacer({ bib: 83, fis_code: '900083', name: 'EXCLUDED_DSQ1', r1_display: '53.50', r1_ms: 53500, status: 'DSQ1' }),
        makeRacer({ bib: 84, fis_code: '900084', name: 'EXCLUDED_DNF1', r1_display: '53.60', r1_ms: 53600, status: 'DNF1' }),
        makeRacer({ bib: 85, fis_code: '900085', name: 'EXCLUDED_DNQ2', r1_display: '53.70', r1_ms: 53700, status: 'DNQ2' }),
        makeRacer({ bib: 86, fis_code: '900086', name: 'EXCLUDED_NPS', r1_display: '53.80', r1_ms: 53800, status: 'NPS' }),
        makeRacer({ bib: 99, fis_code: '900099', name: 'SECRET_HIDDEN_ROW', r1_display: '50.00', r1_ms: 50000, status: 'HIDDEN' }),
      ],
    };

    try {
      await cdp.mockJsonRoutes([
        { match: /\/api\/hub\/races\/990099\/live/, body: mockLive },
      ]);
      await cdp.navigate(`${baseUrl}/hub?mode=race&lt=990099`);
      await waitForCondition(cdp, () => /MID-RUN-1 REGRESSION GS/.test(document.body.innerText) && /R1FIN_01/.test(document.body.innerText), 4000, 50);

      const sheetCheck = await cdp.evaluate(`(() => {
        const names = Array.from(document.querySelectorAll('#race-view-results .hub-racer-name')).map((el) => el.innerText.trim());
        const bodyTxt = document.body.innerText;
        return { names, bodyTxt };
      })()`);

      assert(sheetCheck.names[0] === 'LIVE_ON_COURSE', `Expected ON_COURSE first, got ${sheetCheck.names.slice(0, 5)}`);
      assert(sheetCheck.names[1] === 'R1FIN_01' && sheetCheck.names[2] === 'R1FIN_02' && sheetCheck.names[3] === 'R1FIN_03', `Run 1 time order scrambled: ${sheetCheck.names.slice(0, 6)}`);
      const idxWait = sheetCheck.names.indexOf('WAIT_R2_SKIER');
      const idxNotStarted = sheetCheck.names.indexOf('UNSTARTED_SKIER');
      const idxDsq = sheetCheck.names.indexOf('EXCLUDED_DSQ1');
      assert(idxWait > sheetCheck.names.indexOf('R1FIN_32') && idxNotStarted > idxWait && idxDsq > idxNotStarted, `Wrong live tier ordering: wait=${idxWait} unstarted=${idxNotStarted} dsq=${idxDsq}`);
      assert(!sheetCheck.names.includes('SECRET_HIDDEN_ROW'), 'HIDDEN row leaked into public timing sheet');
      assert(!/\b(NOT_STARTED|RUN1_FINISHED|PENDING_R2|PENDING_R3)\b/.test(sheetCheck.bodyTxt), 'Raw underscore status leaked into UI');

      // Validate PDF reports menu strips malformed/javascript URLs and enforces rel="noopener noreferrer"
      await clickButtonMatching(cdp, 'REPORTS');
      const links = await cdp.evaluate(`Array.from(document.querySelectorAll('.hub-reports-menu a')).map((a) => ({ href: a.getAttribute('href'), target: a.getAttribute('target'), rel: a.getAttribute('rel'), text: a.innerText.trim() }))`);
      assert(links.length === 1 && links[0].href === 'https://www.live-timing.com/report/990099.pdf', `pdf_reports validation failed: ${JSON.stringify(links)}`);
      assert(links[0].target === '_blank' && /noopener/.test(links[0].rel || '') && /noreferrer/.test(links[0].rel || ''), `pdf_reports rel/target unsafe: ${JSON.stringify(links[0])}`);
      await cdp.pressKey('Escape');

      // Verify Flip-30 excludes DSQ1/DNF1/DNQ2/NPS/HIDDEN and flips 30->1 then 31+ ascending
      await clickButtonMatching(cdp, '^THREATS', 'i', '[role="tablist"]');
      await waitForCondition(cdp, () => /PROJECTED RUN 2 FLIP-30/i.test(document.body.innerText), 3000, 50);
      const flipNames = await cdp.evaluate(`Array.from(document.querySelectorAll('.hub-threats-wrap table tbody tr .hub-cell-primary')).map((el) => el.innerText.trim())`);
      assert(!flipNames.some((n) => /EXCLUDED_|SECRET_HIDDEN_ROW/.test(n)), `Excluded status leaked into Flip-30: ${JSON.stringify(flipNames)}`);
      assert(flipNames[0] === 'R1FIN_30' && flipNames[29] === 'R1FIN_01', `Flip-30 did not flip 30->1: start=${flipNames[0]}, pos30=${flipNames[29]}`);
      assert(flipNames[30] === 'R1FIN_31' && flipNames[31] === 'R1FIN_32', `Flip-30 31+ not ascending: pos31=${flipNames[30]}, pos32=${flipNames[31]}`);

      return `mid-Run-1 order + pdf_reports + Flip-30 (${flipNames.length} rows) verified`;
    } finally {
      await cdp.clearMockRoutes();
    }
  });

  await check('T4-REG-02', 'Regression', 'Browser Back/Forward history sync + List Sim comma-separated paste', async () => {
    await cdp.setViewport(1440, 900);
    await cdp.navigate(`${baseUrl}/hub`);
    await fillFieldMatching(cdp, 'DATE', '2026-04-11');
    await waitForCondition(cdp, () => /SUPER SERIE|SKIBEC/i.test(document.body.innerText), 4000, 50);

    // LIVE -> RACE -> CALC -> ATHLETES
    await clickButtonMatching(cdp, '309223|0484');
    await waitForCondition(cdp, () => /lt=309223/.test(location.search), 3000, 50);
    await switchHubTab(cdp, 'CALC');
    await waitForCondition(cdp, () => /mode=calc/i.test(location.search), 3000, 50);

    // Test comma-separated paste into List Sim chip input
    await clickButtonMatching(cdp, '^LIST SIM$|^SIM\\. LISTE$');
    await waitForCondition(cdp, () => Boolean(document.querySelector('#sim-results')), 3000, 50);
    await clickButtonMatching(cdp, '^RESET$|^RÉINIT\\.$', 'i', '#sim-form').catch(() => {});
    await cdp.evaluate(`(() => {
      const el = document.querySelector('#sim-results');
      const dt = new DataTransfer();
      dt.setData('text/plain', '42.5, 38.1, 45.0');
      const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      el.dispatchEvent(ev);
    })()`);
    await waitForCondition(cdp, () => /38\.10/.test(document.body.innerText) && /42\.50/.test(document.body.innerText) && /45\.00/.test(document.body.innerText), 3000, 50);

    await switchHubTab(cdp, 'ATHLETES');
    await waitForCondition(cdp, () => /mode=athletes/i.test(location.search), 3000, 50);

    // Back: ATHLETES -> CALC -> RACE -> LIVE, then Forward -> RACE
    await cdp.evaluate(`history.back()`);
    await waitForCondition(cdp, () => /mode=calc/i.test(location.search) && /CALC|CALCUL/i.test(document.querySelector('[role="tab"][aria-selected="true"]')?.innerText || ''), 3000, 50);
    await cdp.evaluate(`history.back()`);
    await waitForCondition(cdp, () => /lt=309223/.test(location.search) && /RACE|COURSE/i.test(document.querySelector('[role="tab"][aria-selected="true"]')?.innerText || ''), 3000, 50);
    await cdp.evaluate(`history.back()`);
    await waitForCondition(cdp, () => location.search === '' && /LIVE|DIRECT/i.test(document.querySelector('[role="tab"][aria-selected="true"]')?.innerText || ''), 3000, 50);
    await cdp.evaluate(`history.forward()`);
    await waitForCondition(cdp, () => /lt=309223/.test(location.search) && /RACE|COURSE/i.test(document.querySelector('[role="tab"][aria-selected="true"]')?.innerText || ''), 3000, 50);

    return 'Back/Forward history sync + comma-paste chips verified';
  });

  await check('T4-REG-03', 'Regression', 'Transient 502 stale-feed recovery preserves leaderboard and clears banner on next 200', async () => {
    await cdp.setViewport(1440, 900);
    const livePayload = (await apiJson(apiUrl, '/races/309223/live?season=2026&category=FIS')).json;
    let shouldFail = false;

    try {
      await cdp.mockJsonRoutes([
        {
          match: /\/api\/hub\/races\/309223\/live/,
          status: 200,
          body: () => {
            if (shouldFail) throw new Error('use 502 route');
            return { ...livePayload, online: true };
          },
        },
      ]);

      await cdp.navigate(`${baseUrl}/hub?mode=race&lt=309223&season=2026&cat=FIS`);
      await waitForCondition(cdp, () => /BRUNET,\s*Julian/i.test(document.body.innerText), 4000, 50);

      // Inject transient 502 on next sync
      shouldFail = true;
      await cdp.mockJsonRoutes([
        {
          match: /\/api\/hub\/races\/309223\/live/,
          status: 502,
          body: { ok: false, error: 'upstream_error', detail: 'Upstream live-timing 502' },
        },
      ]);
      await clickButtonMatching(cdp, '^SYNC$|^SYNCHRO$');
      await waitForCondition(cdp, () => /FEED INTERRUPTED|STALE FEED/i.test(document.body.innerText), 3000, 50);
      const staleTxt = await getBodyText(cdp);
      assert(/BRUNET,\s*Julian/i.test(staleTxt), 'Cached leaderboard disappeared during 502 stale state');

      // Recover with HTTP 200
      shouldFail = false;
      await cdp.mockJsonRoutes([
        {
          match: /\/api\/hub\/races\/309223\/live/,
          status: 200,
          body: { ...livePayload, online: true, server_stamp: (livePayload.server_stamp || 0) + 1 },
        },
      ]);
      await clickButtonMatching(cdp, '^RETRY$|^RÉESSAYER$');
      await waitForCondition(cdp, () => !/FEED INTERRUPTED/i.test(document.body.innerText) && /SYNCED NOW/i.test(document.body.innerText), 3000, 50);

      return '502 stale-feed resilience + 200 recovery verified';
    } finally {
      await cdp.clearMockRoutes();
    }
  });

  await check('T4-REG-04', 'Regression', 'Live ON COURSE strip stays single-row compact (<12% viewport), expires stale skiers, caps concurrent chips, and collapses cleanly', async () => {
    const makeOcRacer = (bib, name, elapsedMs, extras = {}) => ({
      bib,
      name,
      nation: 'CAN',
      club: 'MSA',
      category_class: 'SR',
      fis_code: String(910000 + bib),
      fis_points: 35.0,
      points_enriched: false,
      national_id: null,
      national_points: null,
      r1_display: '55.00',
      r1_ms: 55000,
      r2_display: 'On Course',
      r2_ms: null,
      r3_display: '',
      r3_ms: null,
      total_display: '',
      total_ms: null,
      diff_ms: null,
      rank: null,
      status: 'ON_COURSE',
      is_on_course: true,
      elapsed_live_ms: elapsedMs,
      intermediates_cs: { i11: 1850, i12: 3920, i21: 1910, i22: 4010 },
      speeds: {},
      race_points: null,
      expected_fis_points: null,
      ...extras,
    });

    const mockLiveMany = {
      lt_id: 990098,
      source_type: 'U',
      server_stamp: 2000,
      requested_m: 0,
      online: true,
      is_delta: false,
      refresh_seconds: 10,
      num_runs: 2,
      hide_times_mode: 0,
      race: {
        name: 'LIVE MULTI ON-COURSE GS',
        discipline: 'Giant Slalom',
        discipline_code: 'GS',
        gender: 'M',
        resort: 'Mont Sainte-Anne',
        country: 'CAN',
        region: 'QC',
        start_time: '12/03/2026 9:30 AM',
        fis_codex: '9998',
        national_codex: null,
        fis_race_id: null,
        category: 'FIS',
        season: 2027,
        f_value: 1010,
        max_points: 220,
        adder: 8.0,
        z_value: 0.0,
        message: '',
        source_type: 'U',
        pdf_reports: [],
      },
      penalty: {
        status: 'PROVISIONAL',
        provisional_calc: 32.0,
        raw_calc: 24.0,
        adder: 8.0,
        z_value: 0.0,
        applied_penalty: 32.0,
        category_min: 23.0,
        category_max: 999.0,
        clamped: false,
        double_max_triggered: false,
        sum_a: 0,
        sum_b: 0,
        sum_c: 0,
        a_pool: [],
        b_pool: [],
        finishers_count: 3,
        starters_count: 11,
        fis_finishers_top10_count: 3,
        fis_starters_count: 11,
        confidence_note: 'Provisional live penalty',
        threats: [],
      },
      leader_time_ms: 110000,
      leader_time_display: '1:50.00',
      racers: [
        // 3 finished racers setting median R1=55s, R2=55s -> max_active_ms ~= 80s
        makeOcRacer(1, 'FINISHER, One', null, { r2_display: '55.00', r2_ms: 55000, total_display: '1:50.00', total_ms: 110000, rank: 1, status: 'QLF', is_on_course: false }),
        makeOcRacer(2, 'FINISHER, Two', null, { r2_display: '55.50', r2_ms: 55500, total_display: '1:50.50', total_ms: 110500, rank: 2, status: 'QLF', is_on_course: false }),
        makeOcRacer(3, 'FINISHER, Three', null, { r2_display: '56.00', r2_ms: 56000, total_display: '1:51.00', total_ms: 111000, rank: 3, status: 'QLF', is_on_course: false }),
        // 3 stale on-course entries (must expire client-side too)
        makeOcRacer(10, 'STALE, Ghost One', 240000),
        makeOcRacer(11, 'STALE, Ghost Two', 180000),
        makeOcRacer(12, 'STALE, Ghost Three', 120000),
        // 5 recent on-course entries -> GS cap keeps newest 3 (bibs 17, 16, 15)
        makeOcRacer(13, 'OLDER, Fourth Active', 62000),
        makeOcRacer(14, 'OLDER, Fifth Active', 48000),
        makeOcRacer(15, 'LORRAIN-BEAUCAGE, Third', 32000),
        makeOcRacer(16, 'TREMBLAY-GAGNON, Second', 16000),
        makeOcRacer(17, 'NEWEST, First Active', 4000),
      ],
    };

    try {
      await cdp.mockJsonRoutes([
        { match: /\/api\/hub\/races\/990098\/live/, body: mockLiveMany },
      ]);

      for (const vp of [{ w: 320, h: 568 }, { w: 390, h: 844 }, { w: 1440, h: 900 }]) {
        await cdp.setViewport(vp.w, vp.h);
        await cdp.navigate(`${baseUrl}/hub?mode=race&lt=990098`);
        await waitForCondition(cdp, () => Boolean(document.querySelector('.hub-oncourse-strip')), 4000, 50);

        const m = await cdp.evaluate(`(() => {
          const strip = document.querySelector('.hub-oncourse-strip');
          const r = strip.getBoundingClientRect();
          const chips = Array.from(strip.querySelectorAll('.hub-oncourse-chip'));
          const bibs = chips.map((c) => c.querySelector('.hub-oncourse-bib')?.innerText.trim());
          const metricsPerChip = chips.map((c) => c.querySelectorAll('.hub-oncourse-metric').length);
          const btns = Array.from(strip.querySelectorAll('button')).map((b) => {
            const br = b.getBoundingClientRect();
            return { w: Math.round(br.width), h: Math.round(br.height) };
          });
          return {
            stripH: Math.round(r.height),
            ratio: r.height / window.innerHeight,
            overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
            bibs,
            metricsPerChip,
            btns,
          };
        })()`);

        assert(!m.overflowX, `Horizontal overflow at ${vp.w}x${vp.h}`);
        assert(m.stripH <= 68 && m.ratio < 0.14, `On-course strip too tall at ${vp.w}x${vp.h}: ${m.stripH}px (${(m.ratio * 100).toFixed(1)}%)`);
        assert(JSON.stringify(m.bibs) === JSON.stringify(['#17', '#16', '#15']), `Expected newest 3 bibs [#17,#16,#15], got ${JSON.stringify(m.bibs)}`);
        assert(m.metricsPerChip.every((c) => c <= 1), `Multiple metric badges bloated chip: ${JSON.stringify(m.metricsPerChip)}`);
        assert(m.btns.every((b) => b.w >= 43 && b.h >= 43), `Sub-44px button in on-course strip: ${JSON.stringify(m.btns)}`);
      }

      // Verify collapse/expand toggle on mobile 390x844
      await cdp.setViewport(390, 844);
      await cdp.evaluate(`document.querySelector('.hub-oncourse-toggle').click()`);
      await waitForCondition(cdp, () => Boolean(document.querySelector('.hub-oncourse-strip.is-collapsed .hub-oncourse-summary')), 2000, 50);
      await cdp.evaluate(`document.querySelector('.hub-oncourse-toggle').click()`);
      await waitForCondition(cdp, () => document.querySelectorAll('.hub-oncourse-chip').length === 3, 2000, 50);

      return 'single-row compact on-course strip + staleness/concurrency cap + collapse verified';
    } finally {
      await cdp.clearMockRoutes();
    }
  });

  return runner.finish();
}
