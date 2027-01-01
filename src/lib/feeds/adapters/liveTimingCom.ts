import {
  calculatePenalty,
  formatMs,
  getCategoryParams,
  getDisciplineParams,
  HUB_BLOCK_NO_CODE,
  hubRaceBlockReason,
  inferCategoryFromRaceText,
  isCjpRace,
  isExcludedRace,
  isFisPointsRace,
  isHubRace,
  normalizeCategory,
  normalizeDiscipline,
  parseTimeToMs,
  toCents,
  type DisciplineCode,
} from '@/lib/fis/math';
import {
  autoLinkLiveRaceCandidate,
  findLinkedDailyRace,
  getArchivedOfficialFrozenRace,
  lookupFisPointsBatch,
  maybeAdvanceRaceFreeze,
} from '@/lib/feeds/enrichment';
import { checkFeedKillSwitch, FEED_PROVIDER_META } from '@/lib/feeds/killSwitches';
import {
  NormalizedLiveRaceSchema,
  type DailyRaceItem,
  type NormalizedLiveRace,
  type NormalizedRacer,
} from '@/lib/feeds/schemas';
import {
  defaultLivePoller,
  fetchAllowlistedFeedBytes,
  FeedNotFoundError,
  FeedUpstreamError,
  RaceNotCoveredError,
  type LiveSingleFlightPoller,
  type SingleFlightResult,
} from '@/lib/feeds/singleFlightLive';
import {
  buildAttributionUrl,
  type SafeFetchOptions,
  type TimingFeedProvider,
} from '@/lib/server/feedUrlValidator';
import type { RaceFreezeState } from '@/lib/server/raceFreeze';
import type { linkFeedCandidate } from '@/lib/server/raceLinker';

const SENTINEL_ON_COURSE = 2_147_483_500;
const SENTINEL_DNF1 = 2_147_483_602;
const SENTINEL_DNS = 2_147_483_607;
const SENTINEL_DNF2 = 2_147_483_617;
const SENTINEL_DSQ = 2_147_483_627;

export function decodeLtBytes(bytes: Buffer): string {
  if (!bytes || bytes.length === 0) return '';
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    return decoder.decode(bytes);
  } catch {
    return bytes.toString('latin1');
  }
}

export function cleanLtText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/&#(\d+);/g, (_, numStr) => {
      const code = Number.parseInt(numStr, 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hexStr) => {
      const code = Number.parseInt(hexStr, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/(?:&apos;|&#0?39;)/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseGenderCode(rawGender?: string): 'M' | 'W' | 'Mixed' {
  const upper = (rawGender || '').trim().toUpperCase();
  if (upper.startsWith('W') || upper.startsWith('L') || upper.startsWith('F')) {
    return 'W';
  }
  if (upper.startsWith('M') || upper === 'H') {
    return 'M';
  }
  return 'M';
}

function parseFpPoints(rawFp?: string): number | null {
  if (!rawFp) return null;
  const trimmed = rawFp.trim();
  if (!trimmed) return null;
  if (trimmed.includes('.')) {
    const num = Number.parseFloat(trimmed);
    if (!Number.isFinite(num) || num <= 0 || num >= 999) return null;
    return Number(num.toFixed(2));
  }
  const intVal = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(intVal) || intVal <= 0 || intVal >= 99900) return null;
  return Number((intVal / 100).toFixed(2));
}

interface ParsedRunField {
  display: string | null;
  ms: number | null;
  rawCode: number | null;
}

function parseRunField(raw?: string): ParsedRunField {
  if (!raw) return { display: null, ms: null, rawCode: null };
  const eqIdx = raw.lastIndexOf('=');
  if (eqIdx < 0) {
    const clean = cleanLtText(raw);
    const parsedMs = parseTimeToMs(clean);
    return {
      display: clean || null,
      ms: parsedMs,
      rawCode: parsedMs,
    };
  }
  const displayRaw = cleanLtText(raw.slice(0, eqIdx));
  const numStr = raw.slice(eqIdx + 1).trim();
  const num = Number.parseInt(numStr, 10);
  if (!Number.isFinite(num) || num === 0) {
    return {
      display: displayRaw || null,
      ms: null,
      rawCode: Number.isFinite(num) ? num : null,
    };
  }
  if (num > 0 && num < SENTINEL_ON_COURSE) {
    return {
      display: displayRaw || formatMs(num),
      ms: num,
      rawCode: num,
    };
  }
  return {
    display: displayRaw || null,
    ms: null,
    rawCode: num,
  };
}

function resolveSentinelStatus(rawCode: number | null, display: string | null, runNum: 1 | 2 | 3): string {
  const up = (display || '').toUpperCase();
  if (rawCode === SENTINEL_DSQ || up.startsWith('DQ') || up.startsWith('DSQ')) {
    return display || `DSQ${runNum}`;
  }
  if (rawCode === SENTINEL_DNS || up.startsWith('DNS')) {
    return `DNS${runNum}`;
  }
  if (rawCode === SENTINEL_DNF1 || rawCode === SENTINEL_DNF2 || up.startsWith('DNF')) {
    return `DNF${runNum}`;
  }
  if (up.startsWith('NPS')) return 'NPS';
  if (up.startsWith('DNQ')) return 'DNQ';
  return runNum === 1 ? 'DNF1' : runNum === 2 ? 'DNF2' : 'DNF3';
}

export function parseDailyRaces(
  bytes: Buffer,
  opts?: {
    raceDate?: string;
    provider?: 'livetiming_com' | 'alpinecanadalive';
  }
): { server_stamp: string; races: DailyRaceItem[] } {
  const text = decodeLtBytes(bytes);
  const provider: TimingFeedProvider = opts?.provider ?? 'livetiming_com';
  const segments = text.split('~').filter((s) => s.trim().length > 0);
  let serverStamp = '';
  const races: DailyRaceItem[] = [];

  for (const seg of segments) {
    if (seg.startsWith('MS=')) {
      serverStamp = seg.slice(3).trim();
      continue;
    }

    const parts = seg.split('|').filter(Boolean);
    const fields: Record<string, string> = {};
    for (const part of parts) {
      const eq = part.indexOf('=');
      if (eq > 0) {
        fields[part.slice(0, eq)] = part.slice(eq + 1);
      }
    }

    const ltId = (fields.hID || '').trim();
    if (!ltId) continue;

    const hnRaw = fields.hN || 'U=RACE';
    const hnEq = hnRaw.indexOf('=');
    const sourceType = (hnEq >= 0 ? hnRaw.slice(0, hnEq) : 'U').trim() || 'U';
    const raceName = cleanLtText(hnEq >= 0 ? hnRaw.slice(hnEq + 1) : hnRaw) || `Race ${ltId}`;

    const htParts = (fields.hT || '').split('=');
    const rawDiscLabel = cleanLtText(htParts[0] || '');
    const normDisc = normalizeDiscipline(rawDiscLabel);
    const gender = parseGenderCode(htParts[1]);

    const hcParts = (fields.hC || '').split('=');
    const country = cleanLtText(hcParts[0] || '').toUpperCase() || 'CAN';
    const region = cleanLtText(hcParts[1] || '').toUpperCase();
    const resort = cleanLtText(fields.hR || '');
    const startTime = cleanLtText(fields.hST || '');
    const fisCodex = cleanLtText(fields.hFCODE || '');
    const natCodex = cleanLtText(fields.hUCODE || '');

    const rawGenderLabel = htParts[1] ? cleanLtText(htParts[1]) : gender;
    const inferredCat = inferCategoryFromRaceText(raceName);
    const coverageInput = {
      category: inferredCat,
      raceName,
      discipline: rawDiscLabel,
      gender: rawGenderLabel,
      fisCodex,
      nationalCodex: natCodex,
      sourceType,
    };
    const fisPointsFlag =
      sourceType !== 'N' &&
      sourceType !== 'C2' &&
      isFisPointsRace(coverageInput);
    const cjpFlag = !fisPointsFlag && isCjpRace(coverageInput);
    const category =
      sourceType === 'N'
        ? 'NASTAR'
        : sourceType === 'C2'
        ? inferredCat || 'CLUB'
        : cjpFlag
        ? 'CJP'
        : inferredCat || (fisCodex ? 'FIS' : 'CLUB');

    const ltIdNum = /^\d{4,10}$/.test(ltId) ? Number.parseInt(ltId, 10) : null;
    if (ltIdNum === null) continue;

    const zoneStatus = cleanLtText(fields.hZ || '') || 'R';
    const runPhase = zoneStatus === 'C' || zoneStatus === 'R' ? 'OFFICIAL' : 'SCHEDULED';

    races.push({
      lt_id: ltIdNum,
      fis_race_id: null,
      fis_live_codex: null,
      source_type: sourceType,
      live_source: provider === 'alpinecanadalive' ? 'alpinecanadalive' : 'live-timing',
      provider,
      name: raceName,
      discipline: rawDiscLabel || normDisc || 'OTHER',
      discipline_code: normDisc,
      gender: htParts[1] ? cleanLtText(htParts[1]) : gender,
      country: country === 'CANADA' ? 'CAN' : country,
      region,
      resort,
      category,
      fis_category: fisPointsFlag ? category : null,
      codex: fisCodex || natCodex,
      fis_codex: fisCodex || null,
      national_codex: natCodex || null,
      event_id: null,
      hide_times_mode: Number.parseInt(fields.hHT || '0', 10) || 0,
      has_pdf_report: Boolean(fields.hP),
      pdf_reports: [],
      message: cleanLtText(fields.hM || ''),
      zone_status: zoneStatus,
      run_phase: runPhase,
      status: runPhase,
      start_time: startTime,
      online: false,
      race_date: opts?.raceDate ?? null,
      is_fis_points_race: fisPointsFlag,
      attribution_url: buildAttributionUrl(provider, ltId),
    });
  }

  return { server_stamp: serverStamp, races };
}

function splitAjRecords(rawText: string): string[] {
  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length > 1) {
    return lines;
  }
  const single = lines[0] || '';
  if (!single) return [];

  const tokens = single.split('|');
  const records: string[] = [];
  let current: string[] = [];

  for (const tok of tokens) {
    if (
      tok.startsWith('1=') ||
      tok === 'hE' ||
      tok.startsWith('b=') ||
      tok.startsWith('r=') ||
      tok.startsWith('*=C') ||
      tok.startsWith('*=R') ||
      tok.startsWith('*=OC') ||
      tok.startsWith('*=Photos')
    ) {
      if (tok.startsWith('b=') || tok.startsWith('r=') || tok.startsWith('*=C') || tok.startsWith('*=R') || tok.startsWith('*=OC') || tok.startsWith('*=Photos')) {
        if (current.length > 0) {
          records.push(current.join('|'));
          current = [];
        }
      }
      current.push(tok);
      if (tok === 'hE') {
        records.push(current.join('|'));
        current = [];
      }
    } else {
      current.push(tok);
    }
  }
  if (current.length > 0) {
    records.push(current.join('|'));
  }
  return records;
}

function parseTokenRecord(rec: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const part of rec.split('|')) {
    const eq = part.indexOf('=');
    if (eq > 0) {
      out.push([part.slice(0, eq), part.slice(eq + 1)]);
    } else if (part) {
      out.push([part, '']);
    }
  }
  return out;
}

export function extractFisCodesFromAjBytes(bytes: Buffer): string[] {
  const text = decodeLtBytes(bytes);
  const codes = new Set<string>();
  for (const m of text.matchAll(/\|fn=(\d{4,8})\b/g)) {
    codes.add(m[1]);
  }
  return Array.from(codes);
}

export function parseAjRaceBytes(
  bytes: Buffer,
  ltId: string,
  opts?: {
    season?: number;
    category?: string;
    provider?: 'livetiming_com' | 'alpinecanadalive';
    enrichedPoints?: Map<string, number>;
    fisCodexHint?: string | null;
    requireFisOrCjp?: boolean;
  }
): NormalizedLiveRace {
  const text = decodeLtBytes(bytes);
  if (!text.trim() || (!text.includes('hID=') && !text.includes('hN='))) {
    throw new FeedNotFoundError(`Live-Timing race ${ltId} returned empty or missing payload`);
  }

  const provider: TimingFeedProvider = opts?.provider ?? 'livetiming_com';
  const records = splitAjRecords(text);
  const hdr: Record<string, string> = {};
  const competitorRows: Array<Record<string, string>> = [];
  const c2Roster = new Map<string, Record<string, string>>();
  const c2Runs = new Map<string, { r1: string | null; r2: string | null; total: string | null }>();
  const nastarRoster = new Map<string, Record<string, string>>();
  const nastarResults = new Map<string, Array<{ course: string; time: string; hc: string; medal: string; best: boolean }>>();

  for (const rec of records) {
    const pairs = parseTokenRecord(rec);
    const headKey = pairs[0]?.[0];

    if (rec.startsWith('1=') || rec.includes('hN=') || rec.includes('hID=')) {
      for (const [k, v] of pairs) {
        if (!(k in hdr)) hdr[k] = v;
      }
      continue;
    }

    if (headKey === 'b') {
      const obj: Record<string, string> = {};
      for (const [k, v] of pairs) {
        obj[k] = v;
      }
      if (obj.b && /^\d+$/.test(obj.b.trim())) {
        competitorRows.push(obj);
      }
      continue;
    }

    if (rec.startsWith('*=C|')) {
      const obj: Record<string, string> = {};
      for (const [k, v] of pairs) {
        obj[k] = v;
      }
      if (obj.I && obj.b) {
        c2Roster.set(obj.I, obj);
      }
      continue;
    }

    if (rec.startsWith('*=R|')) {
      const obj: Record<string, string> = {};
      let run0: string | null = null;
      let run1: string | null = null;
      const yEntries: string[] = [];
      for (const [k, v] of pairs) {
        if (k === 'r') {
          if (v.startsWith('0=')) run0 = v.slice(2);
          else if (v.startsWith('1=')) run1 = v.slice(2);
        } else if (k === 'y') {
          yEntries.push(v);
        } else {
          obj[k] = v;
        }
      }
      if (obj.I) {
        c2Runs.set(obj.I, {
          r1: run0,
          r2: run1,
          total: obj.f || null,
        });
      } else if (obj.x && yEntries.length > 0) {
        const parsedY = yEntries.map((entry) => {
          const yp = entry.split('=');
          return {
            course: yp[0] || 'O',
            time: yp[1] || '',
            hc: yp[2] || '',
            medal: yp[3] || '-',
            best: yp[4] === 'Y',
          };
        });
        nastarResults.set(obj.x, parsedY);
      }
      continue;
    }

    if (headKey === 'r') {
      const obj: Record<string, string> = {};
      for (const [k, v] of pairs) {
        obj[k] = v;
      }
      if (obj.r && obj.b) {
        nastarRoster.set(obj.r, obj);
      }
    }
  }

  const headerFirst = (hdr['1'] || '').split('=');
  const serverStamp = headerFirst[1] || '0';
  const serverStampNum = Number.parseFloat(serverStamp);
  const online = (hdr['1'] || '').includes('=Y=');
  const refreshSeconds = online ? 5 : 30;

  const hnRaw = hdr.hN || 'U=RACE';
  const hnEq = hnRaw.indexOf('=');
  const sourceType = (hnEq >= 0 ? hnRaw.slice(0, hnEq) : 'U').trim() || 'U';
  const raceName = cleanLtText(hnEq >= 0 ? hnRaw.slice(hnEq + 1) : hnRaw) || `Race ${ltId}`;

  const htParts = (hdr.hT || 'Slalom=Men').split('=');
  const rawDiscText = cleanLtText(htParts[0] || '');
  const discCode: DisciplineCode = normalizeDiscipline(rawDiscText) ?? 'SL';
  const discMeta = getDisciplineParams(discCode);
  const gender = parseGenderCode(htParts[1]);

  const hcParts = (hdr.hC || 'CAN=').split('=');
  const countryRaw = cleanLtText(hcParts[0] || 'CAN').toUpperCase();
  const country = countryRaw === 'CANADA' ? 'CAN' : countryRaw;
  const region = cleanLtText(hcParts[1] || '').toUpperCase();
  const resort = cleanLtText(hdr.hR || '');
  const startTime = cleanLtText(hdr.hST || '');
  const fisCodex = cleanLtText(hdr.hFCODE || '') || (opts?.fisCodexHint || '').trim();
  const natCodex = cleanLtText(hdr.hUCODE || '');

  const season = opts?.season ?? 2027;
  const inferredCat = inferCategoryFromRaceText(raceName);
  const isClubFeed =
    sourceType === 'N' ||
    sourceType === 'C2' ||
    nastarRoster.size > 0 ||
    c2Roster.size > 0;
  const coverageInput = {
    category: inferredCat,
    raceName,
    discipline: rawDiscText,
    gender: htParts[1] ? cleanLtText(htParts[1]) : gender,
    fisCodex,
    nationalCodex: natCodex,
    sourceType,
  };

  if (isClubFeed || isExcludedRace(coverageInput)) {
    throw new RaceNotCoveredError(
      `Live-timing race ${ltId} is neither a FIS race nor a CJP`
    );
  }

  const cjpRace = isCjpRace(coverageInput);
  if (opts?.requireFisOrCjp && !isHubRace(coverageInput)) {
    throw new RaceNotCoveredError(
      `Live-timing race ${ltId} is neither a FIS race nor a CJP`,
      { codeMissing: hubRaceBlockReason(coverageInput) === HUB_BLOCK_NO_CODE }
    );
  }

  const fisPointsEligible =
    Boolean(fisCodex) || !cjpRace
      ? isFisPointsRace({
          ...coverageInput,
          sourceType: fisCodex ? sourceType : undefined,
        })
      : false;
  const isProvincialCjp = cjpRace && !fisPointsEligible;

  const resolvedCategory = isProvincialCjp
    ? 'CJP'
    : normalizeCategory(opts?.category) || inferredCat || 'FIS';
  const catMeta = getCategoryParams(resolvedCategory, season);

  const hNR = Number.parseInt(hdr.hNR || '0', 10);
  const isExplicitSingleRun =
    discCode === 'DH' ||
    discCode === 'SG' ||
    /1\s*run|one\s*run/i.test(rawDiscText);
  let numRuns = isExplicitSingleRun ? 1 : hNR === 3 ? 3 : 2;
  const hHT = (hdr.hHT || '0').trim();
  const hideTimesMode = hHT === '2' || hHT === 'Y' ? 2 : hHT === '1' ? 1 : 0;

  let racers: NormalizedRacer[] = [];

  if (sourceType === 'N' && nastarRoster.size > 0) {
    numRuns = 2;
    const rows: NormalizedRacer[] = [];
    for (const [id, r] of nastarRoster.entries()) {
      const bib = Number.parseInt(r.b || '0', 10);
      if (!bib) continue;
      const runs = nastarResults.get(id) || [];
      const best = runs.find((x) => x.best) || runs[0];
      const bestMs = best ? parseTimeToMs(best.time) : null;
      const r1Ms = runs[0] ? parseTimeToMs(runs[0].time) : null;
      const r2Ms = runs[1] ? parseTimeToMs(runs[1].time) : null;
      rows.push({
        bib,
        name: cleanLtText(r.n || ''),
        nation: 'USA',
        category_class: cleanLtText(r.c || 'NASTAR'),
        fis_code: null,
        fis_points: null,
        points_enriched: false,
        r1_display: runs[0]?.time || null,
        r1_ms: r1Ms,
        r2_display: runs[1]?.time || null,
        r2_ms: r2Ms,
        r3_display: null,
        r3_ms: null,
        total_display: best?.time || null,
        total_ms: bestMs,
        rank: null,
        status: bestMs ? 'QLF' : 'DNS',
        is_on_course: false,
        elapsed_live_ms: null,
        intermediates_cs: {},
        speeds: {},
        race_points: null,
        expected_fis_points: null,
      });
    }
    racers = assignDerivedRanks(rows);
  } else if (sourceType === 'C2' && c2Roster.size > 0) {
    numRuns = 2;
    const rows: NormalizedRacer[] = [];
    for (const [id, r] of c2Roster.entries()) {
      const bib = Number.parseInt(r.b || '0', 10);
      const name = cleanLtText(r.n || '');
      if (!bib || !name) continue;
      const runInfo = c2Runs.get(id);
      const r1Ms = parseTimeToMs(runInfo?.r1);
      const r2Ms = parseTimeToMs(runInfo?.r2);
      const totalMs = parseTimeToMs(runInfo?.total) ?? (r1Ms && r2Ms ? r1Ms + r2Ms : r1Ms);
      rows.push({
        bib,
        name,
        nation: country,
        category_class: cleanLtText(r.c || r.t || ''),
        fis_code: null,
        fis_points: null,
        points_enriched: false,
        r1_display: runInfo?.r1 || null,
        r1_ms: r1Ms,
        r2_display: runInfo?.r2 || null,
        r2_ms: r2Ms,
        r3_display: null,
        r3_ms: null,
        total_display: runInfo?.total || formatMs(totalMs),
        total_ms: totalMs,
        rank: null,
        status: totalMs ? 'QLF' : 'DNS',
        is_on_course: false,
        elapsed_live_ms: null,
        intermediates_cs: {},
        speeds: {},
        race_points: null,
        expected_fis_points: null,
      });
    }
    racers = assignDerivedRanks(rows);
  } else {
    // Detect weather-shortened 2-run event: r1 times exist, no racer has r2 time, no DNF2/DSQ2, all finished r1 have r2=DNS or empty
    const parsedPre = competitorRows.map((row) => ({
      row,
      r1: parseRunField(row.r1),
      r2: parseRunField(row.r2),
      r3: parseRunField(row.r3),
    }));
    const anyR2Time = parsedPre.some((x) => x.r2.ms !== null);
    const anyR2SentinelActivity = parsedPre.some(
      (x) =>
        x.r2.rawCode === SENTINEL_DNF2 ||
        x.r2.rawCode === SENTINEL_ON_COURSE ||
        x.r2.rawCode === SENTINEL_DSQ
    );
    const anyR1Time = parsedPre.some((x) => x.r1.ms !== null);
    const weatherShortened =
      numRuns === 2 && !anyR2Time && !anyR2SentinelActivity && anyR1Time && !online;
    if (weatherShortened) {
      numRuns = 1;
    }

    const mapped: NormalizedRacer[] = parsedPre.map(({ row, r1, r2, r3 }) => {
      const bib = Number.parseInt(row.b || '0', 10);
      const name = cleanLtText(row.m || row.n || '');
      const nation =
        cleanLtText(row.nat || '').toUpperCase() ||
        (/^[A-Z]{3}$/i.test((row.t || '').trim())
          ? row.t.trim().toUpperCase()
          : country);
      const fisCode = row.fn && /^\d{4,8}$/.test(row.fn.trim()) ? row.fn.trim() : null;

      let fisPoints = parseFpPoints(row.fp);
      let pointsEnriched = false;
      if (fisPoints === null && fisCode && opts?.enrichedPoints?.has(fisCode)) {
        fisPoints = opts.enrichedPoints.get(fisCode) ?? null;
        pointsEnriched = fisPoints !== null;
      }

      const rawOnCourse =
        r1.rawCode === SENTINEL_ON_COURSE ||
        r2.rawCode === SENTINEL_ON_COURSE ||
        r3.rawCode === SENTINEL_ON_COURSE;
      const rowMsNum = row.ms ? Number.parseFloat(row.ms) : NaN;
      const staleOnCourse =
        !online ||
        (Number.isFinite(serverStampNum) &&
          Number.isFinite(rowMsNum) &&
          serverStampNum - rowMsNum > 600);
      const isOnCourse = rawOnCourse && !staleOnCourse;

      let status = 'QLF';
      let totalMs: number | null = null;
      let totalDisplay: string | null = cleanLtText(row.tt || '') || null;

      if (isOnCourse) {
        status = 'ON_COURSE';
        totalMs = null;
        totalDisplay = 'On Course';
      } else if (rawOnCourse && staleOnCourse) {
        status = r1.ms !== null ? 'DNF2' : 'DNF1';
        totalDisplay = status;
      } else if (r1.rawCode === SENTINEL_DNS) {
        status = 'DNS1';
        totalDisplay = 'DNS';
      } else if (r1.rawCode === SENTINEL_DNF1 || (r1.ms === null && r1.rawCode && r1.rawCode >= SENTINEL_ON_COURSE)) {
        status = resolveSentinelStatus(r1.rawCode, r1.display, 1);
        totalDisplay = status;
      } else if (numRuns === 1 && r1.ms !== null) {
        status = 'QLF';
        totalMs = r1.ms;
        totalDisplay = totalDisplay || r1.display || formatMs(r1.ms);
      } else if (numRuns >= 2 && r2.rawCode === SENTINEL_DNS) {
        status = 'DNS2';
        totalDisplay = 'DNS2';
      } else if (numRuns >= 2 && r2.rawCode === SENTINEL_DNF2) {
        status = 'DNF2';
        totalDisplay = 'DNF2';
      } else if (numRuns >= 2 && r2.rawCode && r2.rawCode >= SENTINEL_ON_COURSE) {
        status = resolveSentinelStatus(r2.rawCode, r2.display, 2);
        totalDisplay = status;
      } else if (numRuns === 3 && r3.rawCode && r3.rawCode >= SENTINEL_ON_COURSE) {
        status = resolveSentinelStatus(r3.rawCode, r3.display, 3);
        totalDisplay = status;
      } else {
        const tmNum = row.tm ? Number.parseInt(row.tm, 10) : NaN;
        if (Number.isFinite(tmNum) && tmNum > 0 && tmNum < SENTINEL_ON_COURSE) {
          status = 'QLF';
          totalMs = tmNum;
          totalDisplay = totalDisplay || formatMs(tmNum);
        } else if (totalDisplay) {
          const parsedTotal = parseTimeToMs(totalDisplay);
          if (parsedTotal !== null) {
            status = 'QLF';
            totalMs = parsedTotal;
          } else {
            status = r1.ms !== null ? 'DNF2' : 'DNS1';
          }
        } else if (numRuns === 2 && r1.ms !== null && r2.ms !== null) {
          status = 'QLF';
          totalMs = r1.ms + r2.ms;
          totalDisplay = formatMs(totalMs);
        } else if (numRuns === 3 && r1.ms !== null && r2.ms !== null && r3.ms !== null) {
          status = 'QLF';
          totalMs = r1.ms + r2.ms + r3.ms;
          totalDisplay = formatMs(totalMs);
        } else {
          status = r1.ms !== null ? 'R1' : 'DNS1';
        }
      }

      const intermediates_cs: Record<string, number> = {};
      const speeds: Record<string, number> = {};
      for (const [k, v] of Object.entries(row)) {
        if (/^i\d+$/.test(k)) {
          const idx = v.lastIndexOf('=');
          const csVal = Number.parseInt(idx >= 0 ? v.slice(idx + 1) : v, 10);
          if (Number.isFinite(csVal) && csVal > 0 && csVal < SENTINEL_ON_COURSE) {
            intermediates_cs[k] = csVal;
          }
        } else if (/^sp\d+$/.test(k)) {
          const spNum = Number.parseFloat(v.replace(/[^\d.]/g, ''));
          if (Number.isFinite(spNum) && spNum > 0) {
            speeds[k] = spNum;
          }
        }
      }

      const explicitRank = row.p ? Number.parseInt(row.p, 10) : NaN;

      return {
        bib,
        name,
        nation,
        category_class: cleanLtText(row.s || row.c || 'SR'),
        fis_code: fisCode,
        fis_points: fisPoints,
        points_enriched: pointsEnriched,
        r1_display: r1.display,
        r1_ms: r1.ms,
        r2_display: numRuns >= 2 ? r2.display : null,
        r2_ms: numRuns >= 2 ? r2.ms : null,
        r3_display: numRuns === 3 ? r3.display : null,
        r3_ms: numRuns === 3 ? r3.ms : null,
        total_display: totalDisplay,
        total_ms: totalMs,
        rank: Number.isFinite(explicitRank) && explicitRank > 0 ? explicitRank : null,
        status,
        is_on_course: isOnCourse,
        elapsed_live_ms: isOnCourse ? 15_000 : null,
        intermediates_cs,
        speeds,
        race_points: null,
        expected_fis_points: null,
      };
    });

    racers = assignDerivedRanks(mapped);
  }

  // Run exact BigInt FIS penalty calculation
  const penResult = calculatePenalty({
    discipline: discCode,
    gender,
    category: catMeta.code,
    season,
    is_live_in_progress: online,
    competitors: racers.map((r) => ({
      bib: r.bib,
      name: r.name,
      nation: r.nation,
      status: r.status,
      time_ms: r.total_ms,
      list_points: r.fis_points,
    })),
  });

  const resultByBib = new Map(
    penResult.competitor_results.map((cr) => [String(cr.bib), cr])
  );
  for (const r of racers) {
    const cr = resultByBib.get(String(r.bib));
    if (cr && r.status === 'QLF' && r.total_ms !== null) {
      r.race_points = isProvincialCjp ? null : cr.race_points;
      r.expected_fis_points = isProvincialCjp ? null : cr.expected_fis_points;
    }
  }

  let restrictionNotice: string | null = null;
  let suppressedLeader = penResult.leader_time_ms;

  if (hideTimesMode === 1) {
    restrictionNotice = 'Resort restriction active (hHT=1): Run 2 and combined totals hidden.';
    suppressedLeader = null;
    racers = racers.map((r) => ({
      ...r,
      r2_display: null,
      r2_ms: null,
      r3_display: null,
      r3_ms: null,
      total_display: null,
      total_ms: null,
      rank: null,
      race_points: null,
      expected_fis_points: null,
    }));
  } else if (hideTimesMode === 2) {
    restrictionNotice = 'Resort restriction active (hHT=2): All times and ranks hidden.';
    suppressedLeader = null;
    racers = racers.map((r) => ({
      ...r,
      r1_display: null,
      r1_ms: null,
      r2_display: null,
      r2_ms: null,
      r3_display: null,
      r3_ms: null,
      total_display: null,
      total_ms: null,
      rank: null,
      race_points: null,
      expected_fis_points: null,
    }));
  }

  const threats = racers
    .filter((r) => r.is_on_course)
    .map((r) => ({
      bib: r.bib,
      name: r.name,
      fis_points: r.fis_points,
      status: r.status,
    }));

  const penaltyBlock = isProvincialCjp
    ? {
        status: 'NON_FIS',
        provisional_calc: null,
        raw_calc: null,
        adder: 0.0,
        z_value: 0.0,
        applied_penalty: null,
        category_min: 0.0,
        category_max: 0.0,
        clamped: false,
        double_max_triggered: false,
        sum_a: null,
        sum_b: null,
        sum_c: null,
        a_pool: [],
        b_pool: [],
        finishers_count: penResult.penalty.finishers_count,
        starters_count: racers.length,
        fis_finishers_top10_count: 0,
        fis_starters_count: 0,
        confidence_note:
          'Provincial race (CJP): scored with provincial points, no FIS points.',
        threats: [],
      }
    : hideTimesMode > 0
      ? {
          status: 'HIDDEN',
          provisional_calc: null,
          raw_calc: null,
          adder: penResult.penalty.adder,
          z_value: 0.0,
          applied_penalty: null,
          category_min: catMeta.min_penalty,
          category_max: catMeta.max_penalty,
          clamped: false,
          double_max_triggered: false,
          sum_a: null,
          sum_b: null,
          sum_c: null,
          a_pool: penResult.penalty.a_pool,
          b_pool: penResult.penalty.b_pool,
          finishers_count: penResult.penalty.finishers_count,
          starters_count: penResult.penalty.starters_count,
          fis_finishers_top10_count: penResult.penalty.fis_finishers_top10_count,
          fis_starters_count: penResult.penalty.fis_starters_count,
          confidence_note: restrictionNotice || 'Times restricted',
          threats,
        }
      : {
          ...penResult.penalty,
          threats,
        };

  const payload: NormalizedLiveRace = {
    lt_id: /^\d+$/.test(ltId) ? Number.parseInt(ltId, 10) : ltId,
    provider,
    source_type: sourceType,
    server_stamp: serverStamp,
    requested_m: 0,
    online,
    is_delta: false,
    refresh_seconds: refreshSeconds,
    num_runs: numRuns,
    hide_times_mode: hideTimesMode,
    restriction_notice: restrictionNotice,
    is_fis_points_race: fisPointsEligible,
    attribution: {
      provider,
      label: FEED_PROVIDER_META[provider].label,
      official_name: FEED_PROVIDER_META[provider].attributionName,
      url: buildAttributionUrl(provider, ltId),
      host: FEED_PROVIDER_META[provider].attributionHost,
    },
    race: {
      name: raceName,
      discipline: discCode,
      discipline_code: discCode,
      gender,
      country,
      region,
      resort,
      start_time: startTime,
      fis_codex: fisCodex,
      category: isProvincialCjp ? 'CJP' : catMeta.code,
      season,
      f_value: discMeta.f_value,
      max_points: discMeta.max_points,
      adder: catMeta.adder,
      z_value: 0.0,
      source_type: sourceType,
    },
    penalty: penaltyBlock,
    leader_time_ms: suppressedLeader,
    leader_time_display: formatMs(suppressedLeader),
    racers,
  };

  return NormalizedLiveRaceSchema.parse(payload);
}

function assignDerivedRanks(racers: NormalizedRacer[]): NormalizedRacer[] {
  const qlf = racers
    .filter((r) => r.status === 'QLF' && r.total_ms !== null && r.total_ms > 0)
    .sort((a, b) => a.total_ms! - b.total_ms!);

  let currentRank = 0;
  let prevTime: number | null = null;
  let seen = 0;
  for (const r of qlf) {
    seen += 1;
    if (prevTime === null || r.total_ms !== prevTime) {
      currentRank = seen;
      prevTime = r.total_ms;
    }
    if (r.rank === null) {
      r.rank = currentRank;
    }
  }
  return racers;
}

export async function fetchLiveTimingDailyBoard(opts?: {
  date?: string;
  provider?: 'livetiming_com' | 'alpinecanadalive';
  bypassCache?: boolean;
  fetchFn?: typeof fetch;
  dnsLookupFn?: SafeFetchOptions['dnsLookupFn'];
  poller?: LiveSingleFlightPoller;
  killSwitchEnv?: Record<string, string | undefined>;
}): Promise<SingleFlightResult<{ server_stamp: string; races: DailyRaceItem[]; attribution_url: string }>> {
  const provider = opts?.provider ?? 'livetiming_com';
  const ks = await checkFeedKillSwitch(provider, { env: opts?.killSwitchEnv });
  if (!ks.enabled) {
    throw new FeedUpstreamError(ks.reason || `${provider} feed is paused`, 503);
  }

  const host = provider === 'alpinecanadalive' ? 'www.live-timing.ca' : 'www.live-timing.com';
  const dateParam = (opts?.date || '').trim();
  let upstreamUrl = `https://${host}/includes/aj_races.php`;
  if (/^(\d{4})-(\d{2})-(\d{2})$/.test(dateParam)) {
    const [, y, m, d] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateParam)!;
    upstreamUrl = `https://${host}/includes/aj_races.php?y=${y}&m=${Number(m)}&d=${Number(d)}`;
  }

  const poller = opts?.poller ?? defaultLivePoller;

  return poller.execute({
    raceId: `${provider}:daily:${dateParam || 'today'}`,
    cacheKey: `live:board:${provider}:${dateParam || 'today'}`,
    lockKey: `lock:board:${provider}:${dateParam || 'today'}`,
    bypassCache: opts?.bypassCache,
    fetcher: async () => {
      const { bytes } = await fetchAllowlistedFeedBytes(
        upstreamUrl,
        `${provider} daily board`,
        {
          requireRaceId: false,
          timeoutMs: 5_000,
          dnsLookupFn: opts?.dnsLookupFn,
          fetchFn: opts?.fetchFn,
        }
      );
      const parsed = parseDailyRaces(bytes, {
        raceDate: dateParam || undefined,
        provider,
      });
      return {
        ...parsed,
        attribution_url: buildAttributionUrl(provider),
      };
    },
  });
}

function parseStartTimeToIsoDate(raw: string): string | null {
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(raw);
  if (!m) return null;
  const month = Number.parseInt(m[1], 10);
  const day = Number.parseInt(m[2], 10);
  const year = Number.parseInt(m[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export async function fetchLiveTimingRace(
  ltId: string,
  opts?: {
    season?: number;
    category?: string;
    sourceType?: string;
    provider?: 'livetiming_com' | 'alpinecanadalive';
    bypassCache?: boolean;
    fetchFn?: typeof fetch;
    dnsLookupFn?: SafeFetchOptions['dnsLookupFn'];
    linkerFn?: typeof linkFeedCandidate;
    poller?: LiveSingleFlightPoller;
    killSwitchEnv?: Record<string, string | undefined>;
    enrichFromDb?: boolean;
  }
): Promise<SingleFlightResult<NormalizedLiveRace>> {
  const cleanId = ltId.trim();
  if (!/^\d{4,10}$/.test(cleanId)) {
    throw new FeedNotFoundError(`Invalid Live-Timing race id: ${ltId}`);
  }

  const explicitSrc = (opts?.sourceType || '').trim().toUpperCase();
  if (explicitSrc === 'C2' || explicitSrc === 'N') {
    throw new RaceNotCoveredError(
      `Live-timing race ${cleanId} is neither a FIS race nor a CJP`
    );
  }

  const provider = opts?.provider ?? 'livetiming_com';
  const ks = await checkFeedKillSwitch(provider, { env: opts?.killSwitchEnv });
  if (!ks.enabled) {
    throw new FeedUpstreamError(ks.reason || `${provider} feed is paused`, 503);
  }

  const poller = opts?.poller ?? defaultLivePoller;
  const host = provider === 'alpinecanadalive' ? 'www.live-timing.ca' : 'www.live-timing.com';
  const upstreamUrl = `https://${host}/includes/aj_race.php?r=${encodeURIComponent(cleanId)}`;
  const canonicalExternalUrl = `https://${host}/race2.php?r=${encodeURIComponent(cleanId)}`;
  let linkedRace = opts?.enrichFromDb === false
    ? null
    : await findLinkedDailyRace({ provider, externalRaceId: cleanId });
  const initialLinkedRaceId = linkedRace?.race_id ?? null;
  const seasonKey = opts?.season ?? 2027;
  const categoryKey = (opts?.category || 'AUTO').trim().toUpperCase();

  return poller.execute<NormalizedLiveRace>({
    raceId: `${provider}:${cleanId}:s${seasonKey}:c${categoryKey}`,
    cacheKey: `live:race:${provider}:${cleanId}:s${seasonKey}:c${categoryKey}`,
    lockKey: `lock:live:${provider}:${cleanId}:s${seasonKey}:c${categoryKey}`,
    bypassCache: opts?.bypassCache,
    checkFrozenSnapshot: initialLinkedRaceId
      ? async () => getArchivedOfficialFrozenRace<NormalizedLiveRace>(initialLinkedRaceId)
      : undefined,
    fetcher: async () => {
      const { bytes } = await fetchAllowlistedFeedBytes(
        upstreamUrl,
        `${provider} race ${cleanId}`,
        {
          timeoutMs: 5_000,
          dnsLookupFn: opts?.dnsLookupFn,
          fetchFn: opts?.fetchFn,
        }
      );

      // Check day list for FIS codex if missing in aj_race.php header (live-timing.com puts hFCODE on aj_races.php)
      const textHead = decodeLtBytes(bytes.subarray(0, 1500));
      const hasHeaderFcode = /(?:^|\|)hFCODE=\d{3,6}(?:\||$)/.test(textHead);
      let fisCodexHint: string | null = linkedRace?.codex ?? null;
      if (!hasHeaderFcode && !fisCodexHint) {
        const stMatch = /(?:^|\|)hST=([^|]+)/.exec(textHead);
        const raceDateIso = stMatch ? parseStartTimeToIsoDate(stMatch[1]) : null;
        if (raceDateIso) {
          try {
            const boardRes = await fetchLiveTimingDailyBoard({
              date: raceDateIso,
              provider,
              fetchFn: opts?.fetchFn,
              dnsLookupFn: opts?.dnsLookupFn,
              poller: opts?.poller,
              killSwitchEnv: opts?.killSwitchEnv,
            });
            const ltNum = Number.parseInt(cleanId, 10);
            const match = boardRes.data.races.find((r) => r.lt_id === ltNum);
            if (match?.fis_codex) {
              fisCodexHint = match.fis_codex;
            }
          } catch {
            // Day list unavailable; proceed with header-based check
          }
        }
      }

      // Discover discipline + FIS codes for Postgres FIS points enrichment before scoring
      let enrichedPoints: Map<string, number> | undefined;
      if (opts?.enrichFromDb !== false) {
        const codes = extractFisCodesFromAjBytes(bytes);
        if (codes.length > 0) {
          const htMatch = /hT=([^=|]+)/.exec(textHead);
          const disc = normalizeDiscipline(htMatch?.[1]) ?? 'SL';
          enrichedPoints = await lookupFisPointsBatch(codes, disc);
        }
      }

      const normalized = parseAjRaceBytes(bytes, cleanId, {
        season: opts?.season,
        category: opts?.category,
        provider,
        enrichedPoints,
        fisCodexHint,
        requireFisOrCjp: true,
      });

      if (!linkedRace && normalized.is_fis_points_race && opts?.enrichFromDb !== false) {
        linkedRace = await autoLinkLiveRaceCandidate({
          provider,
          externalRaceId: cleanId,
          externalUrl: canonicalExternalUrl,
          payload: normalized,
          linkerFn: opts?.linkerFn,
        });
      }

      if (linkedRace) {
        normalized.race.fis_race_id = linkedRace.fis_race_id;
        await maybeAdvanceRaceFreeze({
          raceId: linkedRace.race_id,
          online: normalized.online,
          finishersCount: normalized.penalty.finishers_count,
          penaltyStatus: normalized.penalty.status,
          currentState: linkedRace.freeze_state as RaceFreezeState,
          raceDate: linkedRace.race_date,
          completedAtMs: linkedRace.frozen_at ? Date.parse(linkedRace.frozen_at) : null,
          racers: normalized.racers,
          payload: normalized as unknown as Record<string, unknown>,
        });
      }

      return normalized;
    },
  });
}

// Keep unused toCents import warning avoided if needed by checking precision cleanly
export { toCents };
