import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import {
  GET as getStartListRoute,
  POST as postStartListRoute,
} from '@/app/api/internal/startlist/route';
import { calculateStartListPenaltyFloor } from '@/lib/fis/math';
import { dbQuery, isDatabaseConfigured } from '@/lib/server/db';
import {
  buildStartListPostPayload,
  clusterPdfTextItems,
  parseCsvStartList,
  parseRowsToStartList,
  type PdfTextItemLike,
} from '@/lib/startlist/parser';
import { createTextPdf } from './helpers/minimalPdf';

async function extractPdfRowsWithPdfJs(pdfBytes: Uint8Array): Promise<string[][]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const workerPath = resolve('public/workers/pdf.worker.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(workerPath).href;

  const loadingTask = pdfjs.getDocument({
    data: pdfBytes,
    disableFontFace: true,
    useSystemFonts: false,
    isOffscreenCanvasSupported: false,
    disableWorkerRendering: true,
    verbosity: 0,
    ...({ isEvalSupported: false, enableScripting: false } as Record<
      string,
      boolean
    >),
  });

  let doc: Awaited<typeof loadingTask.promise> | null = null;
  try {
    doc = await loadingTask.promise;
    const allRows: string[][] = [];
    for (let p = 1; p <= doc.numPages; p += 1) {
      const page = await doc.getPage(p);
      try {
        const textContent = await page.getTextContent();
        const items: PdfTextItemLike[] = [];
        for (const item of textContent.items) {
          if (typeof item === 'object' && item !== null && 'str' in item && 'transform' in item) {
            items.push({
              str: item.str,
              transform: item.transform as number[],
              height: item.height,
              width: item.width,
            });
          }
        }
        allRows.push(...clusterPdfTextItems(items));
      } finally {
        page.cleanup();
      }
    }
    return allRows;
  } finally {
    await doc?.cleanup(false).catch(() => undefined);
    await loadingTask.destroy().catch(() => undefined);
  }
}

describe('Client-side FIS U18+ Start-List Parser & Self-Hosted Worker', () => {
  it('ships self-hosted pdf.worker.min.mjs matching installed pdfjs-dist version', () => {
    const workerPath = resolve('public/workers/pdf.worker.min.mjs');
    expect(existsSync(workerPath)).toBe(true);
    const workerText = readFileSync(workerPath, 'utf8');
    const pkg = JSON.parse(
      readFileSync(resolve('node_modules/pdfjs-dist/package.json'), 'utf8')
    ) as { version: string };
    expect(workerText.length).toBeGreaterThan(200_000);
    expect(workerText).toContain(pkg.version);
    expect(/\bficr\b/i.test(workerText)).toBe(false);
  });

  it('parses real FIS U18+ PDF with Y-clustering, preserves 5-to-8 digit codes, and strips all PII', async () => {
    const pdfBytes = createTextPdf([
      [{ x: 40, y: 750, text: 'MONT GARCEAU FIS GIANT SLALOM MEN' }],
      [{ x: 40, y: 734, text: 'OFFICIAL START LIST · CODEX 0484' }],
      [
        { x: 40, y: 710, text: 'Bib' },
        { x: 80, y: 710, text: 'FIS Code' },
        { x: 150, y: 710, text: 'Name' },
        { x: 310, y: 710, text: 'YB' },
        { x: 350, y: 710, text: 'Nat' },
        { x: 390, y: 710, text: 'Club' },
        { x: 500, y: 710, text: 'FIS Pts' },
      ],
      [
        { x: 40, y: 690, text: '1' },
        { x: 80, y: 690, text: '6100596' },
        { x: 150, y: 690, text: 'BRUNET Julian' },
        { x: 310, y: 690, text: '2005' },
        { x: 350, y: 690, text: 'CAN' },
        { x: 390, y: 690, text: 'Mont Garceau' },
        { x: 500, y: 690, text: '24.25' },
      ],
      [
        { x: 40, y: 672, text: '2' },
        { x: 80, y: 672, text: '56881' },
        { x: 150, y: 672, text: 'SCHARTLMUELLER Sophie' },
        { x: 310, y: 672, text: '2004' },
        { x: 350, y: 672, text: 'AUT' },
        { x: 390, y: 672, text: 'SK Ramsau' },
        { x: 500, y: 672, text: '92.35' },
      ],
      [
        { x: 40, y: 654, text: '3' },
        { x: 80, y: 654, text: '6101352' },
        { x: 150, y: 654, text: 'COTE Edouard' },
        { x: 310, y: 654, text: '2007' },
        { x: 350, y: 654, text: 'CAN' },
        { x: 390, y: 654, text: 'Tremblant Ski Club' },
        { x: 500, y: 654, text: '38.10' },
      ],
      [
        { x: 40, y: 636, text: 'F1' },
        { x: 80, y: 636, text: '6109999' },
        { x: 150, y: 636, text: 'FORERUNNER Test' },
      ],
    ]);

    const rows = await extractPdfRowsWithPdfJs(pdfBytes);
    const parsed = parseRowsToStartList(rows, 'pdf');

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.codex).toBe('0484');
    expect(parsed.entries).toEqual([
      { b: 1, f: '6100596' },
      { b: 2, f: '56881' },
      { b: 3, f: '6101352' },
    ]);
    expect(parsed.stats.legacyFiveDigitCount).toBe(1);
    expect(parsed.stats.discardedPii).toBe(true);
    expect(parsed.localPointsByBib).toEqual({
      1: 24.25,
      2: 92.35,
      3: 38.1,
    });

    // Verify ZERO names, DOB/birth years, or club names remain anywhere in parsed output
    const serialized = JSON.stringify(parsed);
    for (const forbidden of [
      'BRUNET',
      'SCHARTLMUELLER',
      'COTE',
      '2005',
      '2004',
      '2007',
      'Mont Garceau',
      'Tremblant',
      'Ramsau',
      'FORERUNNER',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }

    const barePayload = buildStartListPostPayload('2027_0484', parsed);
    expect(Object.keys(barePayload).sort()).toEqual([
      'codex',
      'entries',
      'raceId',
      'sourceKind',
    ]);
    expect(barePayload.entries).toEqual([
      { b: 1, f: '6100596' },
      { b: 2, f: '56881' },
      { b: 3, f: '6101352' },
    ]);
  });

  it('supports single-span PDF lines and rejects U14/U16 and non-FIS PDFs locally', async () => {
    const singleSpanPdf = createTextPdf([
      [{ x: 40, y: 740, text: 'ST-SAUVEUR FIS SL · CODEX 1122' }],
      [{ x: 40, y: 710, text: '1 6100596 BRUNET Julian 2005 CAN 21.50' }],
      [{ x: 40, y: 690, text: '2 45560 WILLIAMS Charlotte 2003 AUS 44.10' }],
      [{ x: 40, y: 670, text: '3 10023456 EIGHT DIGIT 2006 USA 55.00' }],
    ]);
    const singleRows = await extractPdfRowsWithPdfJs(singleSpanPdf);
    const singleParsed = parseRowsToStartList(singleRows, 'pdf');
    expect(singleParsed.ok).toBe(true);
    if (singleParsed.ok) {
      expect(singleParsed.entries).toEqual([
        { b: 1, f: '6100596' },
        { b: 2, f: '45560' },
        { b: 3, f: '10023456' },
      ]);
      expect(singleParsed.localPointsByBib[1]).toBe(21.5);
    }

    const u14Pdf = createTextPdf([
      [{ x: 40, y: 740, text: 'QUEBEC U14 PROVINCIAL FINALS SLALOM' }],
      [{ x: 40, y: 710, text: '1 6100596 ATHLETE A 2013 CAN 999.00' }],
      [{ x: 40, y: 690, text: '2 56881 ATHLETE B 2014 CAN 999.00' }],
      [{ x: 40, y: 670, text: '3 6101352 ATHLETE C 2013 CAN 999.00' }],
    ]);
    const u14Parsed = parseRowsToStartList(
      await extractPdfRowsWithPdfJs(u14Pdf),
      'pdf'
    );
    expect(u14Parsed.ok).toBe(false);
    if (!u14Parsed.ok) {
      expect(u14Parsed.code).toBe('rejected_u14_u16_youth');
    }

    const mastersPdf = createTextPdf([
      [{ x: 40, y: 740, text: 'EASTERN MASTERS CLUB RACE SERIES' }],
      [{ x: 40, y: 710, text: '1 6100596 SKIER ONE 1982 CAN 45.00' }],
      [{ x: 40, y: 690, text: '2 56881 SKIER TWO 1979 CAN 52.00' }],
      [{ x: 40, y: 670, text: '3 6101352 SKIER THREE 1985 CAN 60.00' }],
    ]);
    const mastersParsed = parseRowsToStartList(
      await extractPdfRowsWithPdfJs(mastersPdf),
      'pdf'
    );
    expect(mastersParsed.ok).toBe(false);
    if (!mastersParsed.ok) {
      expect(mastersParsed.code).toBe('rejected_non_fis_category');
    }
  });

  it('parses CSV/TSV start lists, rejects U16 birth-year sheets, and enforces <8 KB JSON for 300 entries', () => {
    const csv = [
      'CODEX: 0484',
      'Bib;FIS Code;Name;YB;Club;FIS Pts',
      '1;56881;SCHARTLMUELLER Sophie;2004;Club A;92,35',
      '2;6100596;BRUNET Julian;2005;Club B;24,25',
      '3;6101352;BRETT Harrison;2006;Club C;41,10',
      '4;X6842103;NON FIS MEMBER;2006;Club D;999,00',
    ].join('\n');

    const parsed = parseCsvStartList(csv);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.codex).toBe('0484');
      expect(parsed.entries).toEqual([
        { b: 1, f: '56881' },
        { b: 2, f: '6100596' },
        { b: 3, f: '6101352' },
      ]);
      expect(JSON.stringify(parsed)).not.toContain('SCHARTLMUELLER');
    }

    const u16BirthYearCsv = [
      'Bib,FIS Code,Name,YB,Cat',
      '1,E6510001,JUNIOR A,2012,U16',
      '2,E6510002,JUNIOR B,2012,U16',
      '3,E6510003,JUNIOR C,2013,U14',
    ].join('\n');
    const u16Res = parseCsvStartList(u16BirthYearCsv);
    expect(u16Res.ok).toBe(false);
    if (!u16Res.ok) {
      expect(u16Res.code).toBe('rejected_u14_u16_youth');
    }

    // 300 bare entries must fit comfortably under 8,192 bytes
    const entries300 = Array.from({ length: 300 }, (_, i) => ({
      b: i + 1,
      f: String(6100000 + i),
    }));
    const payload300 = JSON.stringify({
      raceId: '2027_0484',
      codex: '0484',
      sourceKind: 'csv',
      entries: entries300,
    });
    expect(Buffer.byteLength(payload300, 'utf8')).toBeLessThan(8192);
  });

  it('computes exact 2026/27 Sum B Penalty Floor math (ROUND_HALF_UP, +8.00 adder, floors & 2xMax)', () => {
    // L3 FIS GS (2027): Sum B = 125.00 -> raw = 25.00 -> +8.00 = 33.00
    const fisGs = calculateStartListPenaltyFloor({
      discipline: 'GS',
      category: 'FIS',
      season: 2027,
      starters: [
        { bib: 1, list_points: 20.0 },
        { bib: 2, list_points: 22.0 },
        { bib: 3, list_points: 25.0 },
        { bib: 4, list_points: 28.0 },
        { bib: 5, list_points: 30.0 },
        { bib: 6, list_points: 45.0 },
      ],
    });
    expect(fisGs.sum_b).toBe(125.0);
    expect(fisGs.raw_floor).toBe(25.0);
    expect(fisGs.adder).toBe(8.0);
    expect(fisGs.penalty_floor).toBe(33.0);
    expect(fisGs.clamped).toBe(false);

    // L3 FIS GS clamped to 23.00 floor
    const clampedGs = calculateStartListPenaltyFloor({
      discipline: 'GS',
      category: 'FIS',
      season: 2027,
      starters: [
        { bib: 1, list_points: 10.0 },
        { bib: 2, list_points: 12.0 },
        { bib: 3, list_points: 14.0 },
        { bib: 4, list_points: 16.0 },
        { bib: 5, list_points: 18.0 },
      ],
    });
    expect(clampedGs.sum_b).toBe(70.0);
    expect(clampedGs.raw_floor).toBe(14.0);
    expect(clampedGs.penalty_floor).toBe(23.0);
    expect(clampedGs.clamped).toBe(true);

    // L1 NAC SL: +0.00 adder, 15.00 floor
    const nacSl = calculateStartListPenaltyFloor({
      discipline: 'SL',
      category: 'NAC',
      season: 2027,
      starters: [
        { bib: 1, list_points: 5.0 },
        { bib: 2, list_points: 6.0 },
        { bib: 3, list_points: 7.0 },
        { bib: 4, list_points: 8.0 },
        { bib: 5, list_points: 9.0 },
      ],
    });
    expect(nacSl.adder).toBe(0.0);
    expect(nacSl.penalty_floor).toBe(15.0);
    expect(nacSl.clamped).toBe(true);

    // < 3 FIS holders triggers 2xMax (440.00 in GS)
    const twoHolders = calculateStartListPenaltyFloor({
      discipline: 'GS',
      category: 'FIS',
      season: 2027,
      starters: [
        { bib: 1, list_points: 35.0 },
        { bib: 2, list_points: 40.0 },
        { bib: 3, list_points: null },
        { bib: 4, list_points: null },
      ],
    });
    expect(twoHolders.double_max_triggered).toBe(true);
    expect(twoHolders.penalty_floor).toBe(440.0);
  });
});

describe('Hardened /api/internal/startlist Route Handler', () => {
  it('enforces Zod .strict() PII rejection (400), >8 KB payload guard (413), and 5 req / 10 min rate limit (429)', async () => {
    // Reject extra PII field
    const piiRes = await postStartListRoute(
      new NextRequest('http://localhost/api/internal/startlist', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': '198.51.100.71',
        },
        body: JSON.stringify({
          raceId: '2027_0484',
          codex: '0484',
          sourceKind: 'pdf',
          entries: [{ b: 1, f: '6100596' }],
          athleteName: 'BRUNET Julian',
        }),
      })
    );
    expect(piiRes.status).toBe(400);
    expect(piiRes.headers.get('x-robots-tag')).toContain('noindex');

    // Reject duplicate bibs
    const dupRes = await postStartListRoute(
      new NextRequest('http://localhost/api/internal/startlist', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': '198.51.100.72',
        },
        body: JSON.stringify({
          raceId: '2027_0484',
          codex: '0484',
          sourceKind: 'csv',
          entries: [
            { b: 1, f: '6100596' },
            { b: 1, f: '56881' },
          ],
        }),
      })
    );
    expect([400, 503]).toContain(dupRes.status);

    // Reject >8192 byte payload
    const oversizedBody = JSON.stringify({
      raceId: '2027_0484',
      codex: '0484',
      sourceKind: 'csv',
      entries: Array.from({ length: 300 }, (_, i) => ({
        b: i + 1,
        f: '61005960',
      })),
      pad: 'x'.repeat(2500),
    });
    expect(Buffer.byteLength(oversizedBody, 'utf8')).toBeGreaterThan(8192);

    const bigRes = await postStartListRoute(
      new NextRequest('http://localhost/api/internal/startlist', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': '198.51.100.73',
        },
        body: oversizedBody,
      })
    );
    expect(bigRes.status).toBe(413);

    // Rate limit burst: 5 allowed, 6th returns 429
    const rlIp = '198.51.100.77';
    for (let i = 0; i < 5; i += 1) {
      const r = await postStartListRoute(
        new NextRequest('http://localhost/api/internal/startlist', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-forwarded-for': rlIp,
          },
          body: '{bad',
        })
      );
      expect(r.status).toBe(400);
    }

    const limitedRes = await postStartListRoute(
      new NextRequest('http://localhost/api/internal/startlist', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': rlIp,
        },
        body: '{bad',
      })
    );
    expect(limitedRes.status).toBe(429);
    expect(limitedRes.headers.get('retry-after')).toBeTruthy();
    expect(limitedRes.headers.get('x-robots-tag')).toContain('noindex');
  });

  it('validates codex match, >=80% FIS U18+ ratio, ON CONFLICT DO NOTHING, Sum B floor, and live-timing auto-override in Postgres', async () => {
    if (!isDatabaseConfigured()) {
      return;
    }

    const testRaceId = `2027_TEST_C07_${Date.now()}`;
    const testCodex = '8942';

    try {
      const sampleRes = await dbQuery<{ fis_code: string }>(
        `
        SELECT fis_code
        FROM (
          (SELECT fis_code FROM fis_athletes WHERE LENGTH(fis_code) = 5 AND gs_pts IS NOT NULL LIMIT 1)
          UNION ALL
          (SELECT fis_code FROM fis_athletes WHERE fis_code = '6100596' LIMIT 1)
          UNION ALL
          (SELECT fis_code FROM fis_athletes WHERE gs_pts IS NOT NULL AND fis_code <> '6100596' LIMIT 5)
        ) t
        LIMIT 5
        `
      );
      const validCodes = Array.from(
        new Set((sampleRes?.rows ?? []).map((r) => r.fis_code.trim()))
      );
      expect(validCodes.length).toBeGreaterThanOrEqual(4);
      const entries5 = validCodes.map((code, idx) => ({
        b: idx + 1,
        f: code,
      }));

      await dbQuery(
        `
        INSERT INTO daily_races (
          race_id, season_code, codex, race_date, place, nation,
          discipline, gender, category, category_level, is_cancelled,
          freeze_state, fis_results_url
        )
        VALUES (
          $1, 2027, $2, CURRENT_DATE, 'Mont Garceau', 'CAN',
          'GS', 'M', 'FIS', 'L3', FALSE,
          'scheduled', 'https://www.fis-ski.com/DB/general/results.html?sectorcode=AL&raceid=999999'
        )
        `,
        [testRaceId, testCodex]
      );

      // 1. Codex mismatch -> 422
      const mismatchRes = await postStartListRoute(
        new NextRequest('http://localhost/api/internal/startlist', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-forwarded-for': '198.51.100.81',
          },
          body: JSON.stringify({
            raceId: testRaceId,
            codex: '1111',
            sourceKind: 'pdf',
            entries: entries5,
          }),
        })
      );
      expect(mismatchRes.status).toBe(422);
      const mismatchJson = await mismatchRes.json();
      expect(mismatchJson.error).toBe('codex_mismatch');

      // 2. <80% FIS U18+ match (3 valid + 2 fake = 60%) -> 422
      const lowMatchRes = await postStartListRoute(
        new NextRequest('http://localhost/api/internal/startlist', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-forwarded-for': '198.51.100.82',
          },
          body: JSON.stringify({
            raceId: testRaceId,
            codex: testCodex,
            sourceKind: 'csv',
            entries: [
              { b: 1, f: validCodes[0] },
              { b: 2, f: validCodes[1] },
              { b: 3, f: validCodes[2] },
              { b: 4, f: '99999901' },
              { b: 5, f: '99999902' },
            ],
          }),
        })
      );
      expect(lowMatchRes.status).toBe(422);
      const lowMatchJson = await lowMatchRes.json();
      expect(lowMatchJson.error).toBe('insufficient_fis_u18_match');
      expect(lowMatchJson.verified_fis_pct).toBeLessThan(80);

      // 3. Valid upload -> 201 + bare persistence + COMMUNITY START LIST badge + Sum B floor
      const okRes = await postStartListRoute(
        new NextRequest('http://localhost/api/internal/startlist', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-forwarded-for': '198.51.100.83',
          },
          body: JSON.stringify({
            raceId: testRaceId,
            codex: testCodex,
            sourceKind: 'pdf',
            entries: entries5,
          }),
        })
      );
      expect(okRes.status).toBe(201);
      const okJson = await okRes.json();
      expect(okJson.ok).toBe(true);
      expect(okJson.persisted).toBe(true);
      expect(okJson.startlist.badge).toBe('COMMUNITY START LIST · UNVERIFIED');
      expect(okJson.startlist.verified_fis_pct).toBe(100);
      expect(okJson.startlist.penalty_floor.sum_b).toBeGreaterThan(0);
      expect(okJson.startlist.penalty_floor.penalty_floor).toBeGreaterThanOrEqual(23);

      // Verify DB row stores ONLY bare [{ b, f }]
      const dbRow = await dbQuery<{ entries: unknown[] }>(
        'SELECT entries FROM race_startlists WHERE race_id = $1',
        [testRaceId]
      );
      expect(dbRow?.rows[0]?.entries).toEqual(entries5);

      // 4. Second upload -> 409 ON CONFLICT (race_id) DO NOTHING preserves first upload untouched
      const reversedEntries = entries5.map((e, i) => ({
        b: entries5.length - i,
        f: e.f,
      }));
      const conflictRes = await postStartListRoute(
        new NextRequest('http://localhost/api/internal/startlist', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-forwarded-for': '198.51.100.84',
          },
          body: JSON.stringify({
            raceId: testRaceId,
            codex: testCodex,
            sourceKind: 'csv',
            entries: reversedEntries,
          }),
        })
      );
      expect(conflictRes.status).toBe(409);
      const conflictJson = await conflictRes.json();
      expect(conflictJson.error).toBe('startlist_already_exists');
      expect(conflictJson.preserved_existing).toBe(true);
      expect(
        conflictJson.startlist.starters.map((s: { b: number; f: string }) => ({
          b: s.b,
          f: s.f,
        }))
      ).toEqual(entries5);

      // 5. GET returns startlist before live timing links
      const getBeforeRes = await getStartListRoute(
        new NextRequest(
          `http://localhost/api/internal/startlist?raceId=${encodeURIComponent(
            testRaceId
          )}`,
          { headers: { 'x-forwarded-for': '198.51.100.85' } }
        )
      );
      expect(getBeforeRes.status).toBe(200);
      const getBeforeJson = await getBeforeRes.json();
      expect(getBeforeJson.overridden_by_live).toBe(false);
      expect(getBeforeJson.startlist.badge).toBe(
        'COMMUNITY START LIST · UNVERIFIED'
      );

      // 6. Attach live timing link -> automatic override!
      await dbQuery(
        `
        INSERT INTO race_feed_links (
          race_id, provider, external_race_id, external_url, match_tier, confidence_score
        )
        VALUES (
          $1, 'livetiming_com', '309223',
          'https://www.live-timing.com/race2.php?r=309223', 1, 1.000
        )
        `,
        [testRaceId]
      );

      const getAfterRes = await getStartListRoute(
        new NextRequest(
          `http://localhost/api/internal/startlist?raceId=${encodeURIComponent(
            testRaceId
          )}`,
          { headers: { 'x-forwarded-for': '198.51.100.86' } }
        )
      );
      expect(getAfterRes.status).toBe(200);
      const getAfterJson = await getAfterRes.json();
      expect(getAfterJson.overridden_by_live).toBe(true);
      expect(getAfterJson.startlist).toBeNull();
      expect(getAfterJson.feed_links[0].external_race_id).toBe('309223');

      const postAfterLive = await postStartListRoute(
        new NextRequest('http://localhost/api/internal/startlist', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-forwarded-for': '198.51.100.87',
          },
          body: JSON.stringify({
            raceId: testRaceId,
            codex: testCodex,
            sourceKind: 'pdf',
            entries: entries5,
          }),
        })
      );
      expect(postAfterLive.status).toBe(409);
      const postAfterLiveJson = await postAfterLive.json();
      expect(postAfterLiveJson.error).toBe('live_timing_active');
    } finally {
      await dbQuery("DELETE FROM daily_races WHERE race_id LIKE '2027_TEST_C07_%'");
    }
  });
});

describe('2026/27 FIS CHL vs youth start-list category rules and penalty floors', () => {
  it('accepts Challenge League (CHL) start lists while rejecting U14/U16/CHI/YOUTH/K1/K2/NASTAR/MASTERS', () => {
    const chlCsv = [
      'CHALLENGE LEAGUE SLALOM · CAT: CHL',
      'CODEX: 0484',
      'Bib;FIS Code;Name;YB;Club;FIS Pts',
      '1;6100596;SKIER ALPHA;2005;Club A;32.10',
      '2;56881;SKIER BETA;2004;Club B;44.50',
      '3;6101352;SKIER GAMMA;2006;Club C;51.20',
    ].join('\n');
    const chlRes = parseCsvStartList(chlCsv);
    expect(chlRes.ok).toBe(true);
    if (chlRes.ok) {
      expect(chlRes.entries).toEqual([
        { b: 1, f: '6100596' },
        { b: 2, f: '56881' },
        { b: 3, f: '6101352' },
      ]);
      expect(JSON.stringify(chlRes)).not.toContain('SKIER ALPHA');
      expect(JSON.stringify(chlRes)).not.toContain('2005');
    }

    for (const badTag of ['CHI', 'U16', 'U14', 'YOUTH', 'CHILDREN', 'K1', 'K2', 'NASTAR', 'MASTERS']) {
      const badCsv = [
        `${badTag} ALPINE CUP`,
        'Bib,FIS Code,Name,YB,FIS Pts',
        '1,6100596,SKIER ONE,2006,45.00',
        '2,56881,SKIER TWO,2006,55.00',
        '3,6101352,SKIER THREE,2006,65.00',
      ].join('\n');
      const res = parseCsvStartList(badCsv);
      expect(res.ok, `${badTag} should be rejected`).toBe(false);
    }

    // PDF rows with Challenge League must succeed
    const chlPdfRows = [
      ['TREMBLANT CHALLENGE LEAGUE GS CAT CHL CODEX 0484'],
      ['1 6100596 ONE 2005 CAN 42.10'],
      ['2 56881 TWO 2004 CAN 51.00'],
      ['3 6101352 THREE 2006 CAN 59.30'],
    ];
    const pdfRes = parseRowsToStartList(chlPdfRows, 'pdf');
    expect(pdfRes.ok).toBe(true);
  });

  it('computes start-list penalty floors with 2026/27 +8 adder applied before clamping for CHL, EQUA, NJC, YOG', () => {
    const lowStarters = [10, 10, 10, 10, 10].map((pts, idx) => ({ bib: idx + 1, fis_points: pts }));
    const highStarters = [40, 40, 40, 40, 40].map((pts, idx) => ({ bib: idx + 1, fis_points: pts }));

    const chlLow = calculateStartListPenaltyFloor({ discipline: 'GS', category: 'CHL', season: 2027, starters: lowStarters });
    expect(chlLow.category).toBe('CHL');
    expect(chlLow.adder).toBe(8);
    expect(chlLow.raw_floor).toBe(10);
    expect(chlLow.penalty_floor).toBe(40);
    expect(chlLow.clamped).toBe(true);

    const chlHigh = calculateStartListPenaltyFloor({ discipline: 'GS', category: 'CHL', season: 2027, starters: highStarters });
    expect(chlHigh.raw_floor).toBe(40);
    expect(chlHigh.penalty_floor).toBe(48);
    expect(chlHigh.clamped).toBe(false);

    const equaLow = calculateStartListPenaltyFloor({ discipline: 'GS', category: 'EQUA', season: 2027, starters: lowStarters });
    expect(equaLow.adder).toBe(0);
    expect(equaLow.penalty_floor).toBe(23);
    expect(equaLow.clamped).toBe(true);

    const njcLow = calculateStartListPenaltyFloor({ discipline: 'GS', category: 'NJC', season: 2027, starters: lowStarters });
    expect(njcLow.adder).toBe(8);
    expect(njcLow.penalty_floor).toBe(20);
    expect(njcLow.clamped).toBe(true);

    const yogLow = calculateStartListPenaltyFloor({ discipline: 'GS', category: 'YOG', season: 2027, starters: lowStarters });
    expect(yogLow.adder).toBe(0);
    expect(yogLow.penalty_floor).toBe(15);
    expect(yogLow.clamped).toBe(true);
  });
});

