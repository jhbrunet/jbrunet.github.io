export type FisAlpineDiscipline = 'SL' | 'GS' | 'SG' | 'DH' | 'AC';
export type FisGender = 'M' | 'W';

export interface ParsedDailyRace {
  race_id: string;
  season_code: number;
  codex: string;
  race_date: string;
  place: string;
  nation: string;
  discipline: FisAlpineDiscipline;
  gender: FisGender;
  category: string;
  category_level: string;
  is_cancelled: boolean;
  fis_results_url: string;
}

export interface ParsedFisCalendarResult {
  races: ParsedDailyRace[];
  stats: {
    total_events: number;
    accepted_u18_plus: number;
    skipped_non_scoring: number;
    skipped_invalid: number;
  };
}

export interface ParseCalendarOptions {
  defaultSeason?: number;
  defaultNation?: string;
}

const CATEGORY_LEVEL_MAP: Record<string, string> = {
  // Level 0 — Olympic / World Championships / World Cup
  OWG: 'L0',
  WSC: 'L0',
  WC: 'L0',
  COM: 'L0',
  WQUA: 'L0',
  // Level 1 — Continental Cups / World Juniors / Youth Olympic / Universiade
  ANC: 'L1',
  EC: 'L1',
  ECOM: 'L1',
  FEC: 'L1',
  NAC: 'L1',
  SAC: 'L1',
  UVS: 'L1',
  WJC: 'L1',
  YOG: 'L1',
  EQUA: 'L1-EQUA',
  // Level 2 — National Championships & National Junior Championships
  NC: 'L2',
  NJC: 'L2',
  // Level 3 — Standard FIS / Junior / Citizen / University / Challenge
  AWG: 'L3',
  CISM: 'L3',
  CORP: 'L3',
  EYOF: 'L3',
  FIS: 'L3',
  FQUA: 'L3',
  JUN: 'L3',
  NJR: 'L3',
  UNI: 'L3',
  CHL: 'L3-CHL',
  CIT: 'L3-CHL',
  CITWC: 'L3-CHL',
  // Level 4 — Entry League FIS
  ENL: 'L4',
};

const CATEGORY_PHRASE_MAP: Array<[RegExp, string]> = [
  [/\bFIS\s+MASTERS\b|\bMASTERS\s+CUP\b|\bMASTERS\b/i, 'MAS'],
  [/\bPARA[- ]?ALPINE\b|\bPARALYMPIC\b|\bWPAS\b/i, 'PARA'],
  [/\bCHILDREN\b/i, 'CHI'],
  [/\bTRAINING\b/i, 'TRA'],
  [/\bEXHIBITION\b/i, 'EXI'],
  [/\bEUROPEAN\s+YOUTH\s+OLYMPIC\b|\bEYOF\b/i, 'EYOF'],
  [/\bYOUTH\s+OLYMPIC\b|\bYOG\b/i, 'YOG'],
  [/\bOLYMPIC\s+(?:WINTER\s+)?GAMES\b|\bOWG\b/i, 'OWG'],
  [/\bWORLD\s+JUNIOR\b|\bJUNIOR\s+WORLD\b|\bWJC\b/i, 'WJC'],
  [/\bWORLD\s+CUP\s+QUALIFICATION\b|\bWQUA\b/i, 'WQUA'],
  [/\bWORLD\s+CUP\s+SPEED\b|\bCOM\b/i, 'COM'],
  [/\bWORLD\s+CUP\b|\bWC\b/i, 'WC'],
  [/\bWORLD\s+(?:SKI\s+)?CHAMPIONSHIPS?\b|\bWSC\b/i, 'WSC'],
  [/\bEUROPEAN\s+CUP\s+QUALIFICATION\b|\bEUROPA\s+CUP\s+QUALIFICATION\b|\bEQUA\b/i, 'EQUA'],
  [/\bEUROPEAN\s+CUP\s+SPEED\b|\bEUROPA\s+CUP\s+SPEED\b|\bECOM\b/i, 'ECOM'],
  [/\bEUROPEAN\s+CUP\b|\bEUROPA\s+CUP\b|\bEC\b/i, 'EC'],
  [/\bNOR[- ]?AM\s+CUP\b|\bNORTH\s+AMERICAN\s+CUP\b|\bNAC\b/i, 'NAC'],
  [/\bSOUTH\s+AMERICAN\s+CUP\b|\bSAC\b/i, 'SAC'],
  [/\bFAR\s+EAST\s+CUP\b|\bFEC\b/i, 'FEC'],
  [/\bAUSTRALIA[N/]?\s+NEW\s+ZEALAND\s+CUP\b|\bANC\b/i, 'ANC'],
  [/\bUNIVERSIADE\b|\bWORLD\s+UNIVERSITY\b|\bUVS\b/i, 'UVS'],
  [/\bENTRY\s+LEAGUE\b|\bENL\b/i, 'ENL'],
  [/\bNATIONAL\s+JUNIOR\s+CHAMPIONSHIPS?\b|\bNJC\b/i, 'NJC'],
  [/\bNATIONAL\s+JUNIOR\b|\bNJR\b/i, 'NJR'],
  [/\bNATIONAL\s+CHAMPIONSHIPS?\b|\bNC\b/i, 'NC'],
  [/\bCITIZEN\s+WORLD\s+CUP\b|\bARNOLD\s+LUNN\b|\bCITWC\b/i, 'CITWC'],
  [/\bCITIZEN\b|\bCIT\b/i, 'CIT'],
  [/\bCHALLENGE\s+LEAGUE\b|\bCHL\b/i, 'CHL'],
  [/\bUNIVERSITY\b|\bUNI\b/i, 'UNI'],
  [/\bJUNIOR\b|\bJUN\b/i, 'JUN'],
  [/\bFIS\s+QUALIFICATION\b|\bFQUA\b/i, 'FQUA'],
  [/\bFIS\b/i, 'FIS'],
];

const EXCLUDED_U16_NON_FIS_RE =
  /\b(?:u-?(?:16|15|14|13|12|11|10|9|8|7|6)|under[- ]?(?:16|15|14|13|12|11|10)|children(?:'?s)?|chi|k1|k2|youth(?!\s+olympic)|whistler\s+cup|kinder|ysl|masters?|para(?:lympic|[- ]?alpine)?|wpas|training\s+run|downhill\s+training|super[- ]?g\s+training|official\s+training|exhibition|nastar|team\s+parallel|team\s+combined|parallel\s+(?:slalom|giant\s+slalom)|city\s+event)\b/i;

const NATION_RE = /^[A-Z]{3}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DEFAULT_FIS_CALENDAR_URL =
  'https://www.fis-ski.com/DB/alpine-skiing/calendar-results.html';

export function fisSeasonForDate(date: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date);
  const year = Number(parts.find((p) => p.type === 'year')?.value ?? date.getUTCFullYear());
  const month = Number(parts.find((p) => p.type === 'month')?.value ?? date.getUTCMonth() + 1);
  return month >= 7 ? year + 1 : year;
}

export function getDefaultFisCalendarUrls(seasonCode: number): string[] {
  const safeSeason = Number.isInteger(seasonCode) ? seasonCode : fisSeasonForDate();
  return [
    `https://www.fis-ski.com/DB/services/public/icalendar-feed-fis-events.html?seasoncode=${safeSeason}&sectorcode=AL&nationcode=CAN`,
    `https://www.fis-ski.com/DB/services/public/icalendar-feed-fis-events.html?seasoncode=${safeSeason}&sectorcode=AL&nationcode=USA`,
  ];
}

export function mapCategoryToLevel(
  rawCategory: string
): { category: string; category_level: string } | null {
  const upper = rawCategory.trim().toUpperCase();
  if (!upper) {
    return null;
  }

  if (CATEGORY_LEVEL_MAP[upper]) {
    return {
      category: upper,
      category_level: CATEGORY_LEVEL_MAP[upper],
    };
  }

  for (const [pattern, code] of CATEGORY_PHRASE_MAP) {
    if (pattern.test(upper)) {
      const level = CATEGORY_LEVEL_MAP[code];
      return level ? { category: code, category_level: level } : null;
    }
  }

  return null;
}

function normalizeDiscipline(raw: string): FisAlpineDiscipline | null {
  const s = raw.trim().toUpperCase();
  if (!s) {
    return null;
  }
  if (
    /\b(?:PARALLEL|TEAM\s+COMBINED|TEAM\s+PARALLEL|CITY\s+EVENT|INDOOR|TRAINING|CARVING)\b/i.test(
      s
    )
  ) {
    return null;
  }
  if (s === 'SL' || s === 'GS' || s === 'SG' || s === 'DH' || s === 'AC') {
    return s;
  }
  if (/\b(?:ALPINE|SUPER)\s+COMBINED\b|\bKOMBINATION\b|\bAC\b/.test(s)) {
    return 'AC';
  }
  if (/\bGIANT\s+SLALOM\b|\bG[ÉE]ANT\b|\bGS\b/.test(s)) {
    return 'GS';
  }
  if (/\bSUPER[- ]?G\b|\bSG\b/.test(s)) {
    return 'SG';
  }
  if (/\bDOWNHILL\b|\bDESCENTE\b|\bDH\b/.test(s)) {
    return 'DH';
  }
  if (/\bSLALOM\b|\bSL\b/.test(s)) {
    return 'SL';
  }
  return null;
}

function normalizeGender(raw: string): FisGender | null {
  const s = raw.trim().toUpperCase();
  if (s === 'M' || s === 'MEN' || s === "MEN'S" || s === 'HOMMES') {
    return 'M';
  }
  if (
    s === 'W' ||
    s === 'L' ||
    s === 'F' ||
    s === 'WOMEN' ||
    s === "WOMEN'S" ||
    s === 'LADIES' ||
    s === 'DAMES' ||
    s === 'FEMMES'
  ) {
    return 'W';
  }
  return null;
}

function cleanIcsText(raw: string): string {
  // Handle official FIS ICS quirk where `\Event:` misses `n` (e.g. `Gender: Women\Event: Giant Slalom`)
  return raw
    .replace(/\\n/gi, '\n')
    .replace(/\\(?=Event:|Gender:|Category:|Result\/Startlist:|Codex:|Run\s+\d|Organisation:)/gi, '\n')
    .replace(/\\([,;\\])/g, '$1')
    .trim();
}

function formatDateInTimeZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function parseIcsDate(rawVal: string, isAllDay: boolean, nation: string): string | null {
  const val = rawVal.trim();
  const dateOnlyMatch = /^(\d{4})(\d{2})(\d{2})$/.exec(val);
  if (dateOnlyMatch) {
    return `${dateOnlyMatch[1]}-${dateOnlyMatch[2]}-${dateOnlyMatch[3]}`;
  }

  const tsMatch = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/i.exec(val);
  if (!tsMatch) {
    return null;
  }

  const [, yStr, mStr, dStr, hhStr, mmStr, ssStr, zFlag] = tsMatch;
  if (isAllDay || (!zFlag && hhStr === '00' && mmStr === '00' && ssStr === '00')) {
    return `${yStr}-${mStr}-${dStr}`;
  }

  if (zFlag.toUpperCase() === 'Z') {
    if (hhStr === '00' && mmStr === '00' && ssStr === '00') {
      return `${yStr}-${mStr}-${dStr}`;
    }
    const utcDate = new Date(
      Date.UTC(
        Number(yStr),
        Number(mStr) - 1,
        Number(dStr),
        Number(hhStr),
        Number(mmStr),
        Number(ssStr)
      )
    );
    const tz = nation === 'CAN' || nation === 'USA' ? 'America/Toronto' : 'UTC';
    return formatDateInTimeZone(utcDate, tz);
  }

  return `${yStr}-${mStr}-${dStr}`;
}

function sanitizeFisResultsUrl(rawUrl: string | undefined, seasonCode: number, fisRaceId: string | null): string {
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl.trim());
      if (
        parsed.protocol === 'https:' &&
        (parsed.hostname === 'www.fis-ski.com' ||
          parsed.hostname === 'fis-ski.com' ||
          parsed.hostname === 'data.fis-ski.com')
      ) {
        return parsed.toString();
      }
    } catch {
      // Fall back to canonical results URL below
    }
  }
  if (fisRaceId && /^\d{4,9}$/.test(fisRaceId)) {
    return `https://www.fis-ski.com/DB/general/results.html?sectorcode=AL&seasoncode=${seasonCode}&raceid=${fisRaceId}`;
  }
  return `${DEFAULT_FIS_CALENDAR_URL}?sectorcode=AL&seasoncode=${seasonCode}`;
}

function deduplicateRaces(races: ParsedDailyRace[]): ParsedDailyRace[] {
  const byRaceId = new Map<string, ParsedDailyRace>();
  const seenSeasonCodex = new Set<string>();

  for (const race of races) {
    const scKey = `${race.season_code}:${race.codex}`;
    if (byRaceId.has(race.race_id) || seenSeasonCodex.has(scKey)) {
      continue;
    }
    byRaceId.set(race.race_id, race);
    seenSeasonCodex.add(scKey);
  }

  return Array.from(byRaceId.values());
}

export function parseFisCalendarIcs(
  icsText: string,
  options?: ParseCalendarOptions
): ParsedFisCalendarResult {
  const unfolded = icsText.replace(/\r?\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);

  const rawEvents: Array<Record<string, { value: string; params: string }>> = [];
  let current: Record<string, { value: string; params: string }> | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }
    if (trimmed === 'BEGIN:VEVENT') {
      current = {};
      continue;
    }
    if (trimmed === 'END:VEVENT') {
      if (current) {
        rawEvents.push(current);
      }
      current = null;
      continue;
    }
    if (!current) {
      continue;
    }

    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) {
      continue;
    }
    const left = line.slice(0, colonIdx);
    const value = line.slice(colonIdx + 1);
    const semiIdx = left.indexOf(';');
    const propName = (semiIdx >= 0 ? left.slice(0, semiIdx) : left).trim().toUpperCase();
    const params = semiIdx >= 0 ? left.slice(semiIdx + 1).trim().toUpperCase() : '';
    current[propName] = { value, params };
  }

  const races: ParsedDailyRace[] = [];
  let skippedNonScoring = 0;
  let skippedInvalid = 0;

  for (const ev of rawEvents) {
    const uid = (ev.UID?.value ?? '').trim();
    const summary = cleanIcsText(ev.SUMMARY?.value ?? '');
    const location = cleanIcsText(ev.LOCATION?.value ?? '');
    const categories = (ev.CATEGORIES?.value ?? '').trim();
    const description = cleanIcsText(ev.DESCRIPTION?.value ?? '');
    const status = (ev.STATUS?.value ?? '').trim().toUpperCase();
    const dtStart = ev.DTSTART;

    if (!dtStart) {
      skippedInvalid += 1;
      continue;
    }

    const descLines = description
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const orgIdx = descLines.findIndex((l) => /^Organisation:/i.test(l));
    const metaLines = orgIdx >= 0 ? descLines.slice(0, orgIdx) : descLines;

    let categoryLine = '';
    let genderLine = '';
    let eventLine = '';
    let codexLine = '';
    let resultsUrlRaw = '';
    let hasCancelledNote = status === 'CANCELLED';

    for (const ml of metaLines) {
      if (/^Cancelled\b/i.test(ml)) {
        hasCancelledNote = true;
      } else if (/^Category:\s*/i.test(ml)) {
        categoryLine = ml.replace(/^Category:\s*/i, '').trim();
      } else if (/^Gender:\s*/i.test(ml)) {
        genderLine = ml.replace(/^Gender:\s*/i, '').trim();
      } else if (/^Event:\s*/i.test(ml)) {
        eventLine = ml.replace(/^Event:\s*/i, '').trim();
      } else if (/^Codex:\s*/i.test(ml)) {
        codexLine = ml.replace(/^Codex:\s*/i, '').trim();
      } else if (/^Result\/Startlist:\s*/i.test(ml)) {
        resultsUrlRaw = ml.replace(/^Result\/Startlist:\s*/i, '').trim();
      }
    }

    if (!resultsUrlRaw) {
      const urlMatch = /https:\/\/www\.fis-ski\.com\/[^\s\\]+/i.exec(description);
      if (urlMatch) {
        resultsUrlRaw = urlMatch[0];
      }
    }

    // Check category allowlist (CATEGORIES:FIS-calendar-AL-CHL supersedes generic Category: FIS)
    const catTokenMatch = /FIS-calendar-AL-([A-Z0-9_-]+)/i.exec(categories);
    const catCodeCandidate = catTokenMatch ? catTokenMatch[1] : categoryLine;
    const catMapping =
      mapCategoryToLevel(catCodeCandidate) ??
      (categoryLine ? mapCategoryToLevel(categoryLine) : null);

    if (!catMapping) {
      skippedNonScoring += 1;
      continue;
    }

    // Strictly reject U16/Children/Training/Masters/Para/Team even if tagged under generic FIS
    const guardText = `${summary} ${categoryLine} ${eventLine} ${metaLines
      .filter((l) => !/^Result\/Startlist:/i.test(l))
      .join(' ')}`;
    if (EXCLUDED_U16_NON_FIS_RE.test(guardText)) {
      skippedNonScoring += 1;
      continue;
    }

    const discipline = normalizeDiscipline(eventLine || summary);
    const gender = normalizeGender(genderLine);
    if (!discipline || !gender) {
      skippedNonScoring += 1;
      continue;
    }

    const nationMatch = /\(([A-Z]{3})\)/.exec(summary);
    const nation = (nationMatch?.[1] || options?.defaultNation || '').trim().toUpperCase();
    if (!NATION_RE.test(nation)) {
      skippedInvalid += 1;
      continue;
    }

    const isAllDay = dtStart.params.includes('VALUE=DATE');
    const raceDate = parseIcsDate(dtStart.value, isAllDay, nation);
    if (!raceDate || !ISO_DATE_RE.test(raceDate)) {
      skippedInvalid += 1;
      continue;
    }

    const place =
      location ||
      summary
        .replace(/\s*\([A-Z]{3}\)\s*-\s*.*$/, '')
        .replace(/\s+/g, ' ')
        .trim();
    if (!place) {
      skippedInvalid += 1;
      continue;
    }

    const uidRaceMatch = /^AL(\d{4,9})$/i.exec(uid);
    const urlRaceMatch = /[?&]raceid=(\d{4,9})\b/i.exec(resultsUrlRaw);
    const fisRaceId = uidRaceMatch?.[1] ?? urlRaceMatch?.[1] ?? null;

    const urlSeasonMatch = /[?&]seasoncode=(\d{4})\b/i.exec(resultsUrlRaw);
    const seasonCode = urlSeasonMatch
      ? Number.parseInt(urlSeasonMatch[1], 10)
      : (options?.defaultSeason ??
        fisSeasonForDate(new Date(`${raceDate}T12:00:00Z`)));

    const explicitCodexMatch = /\b(\d{1,4})\b/.exec(codexLine);
    let codex: string;
    if (explicitCodexMatch && !/^(?:19|20)\d{2}$/.test(explicitCodexMatch[1])) {
      codex = explicitCodexMatch[1].padStart(4, '0');
    } else if (fisRaceId) {
      codex = `R${fisRaceId}`.slice(0, 10);
    } else {
      skippedInvalid += 1;
      continue;
    }

    const fisResultsUrl = sanitizeFisResultsUrl(resultsUrlRaw, seasonCode, fisRaceId);
    const raceId = `${seasonCode}_${codex}`;

    races.push({
      race_id: raceId,
      season_code: seasonCode,
      codex,
      race_date: raceDate,
      place,
      nation,
      discipline,
      gender,
      category: catMapping.category.slice(0, 12),
      category_level: catMapping.category_level.slice(0, 10),
      is_cancelled: hasCancelledNote,
      fis_results_url: fisResultsUrl,
    });
  }

  const deduped = deduplicateRaces(races);
  return {
    races: deduped,
    stats: {
      total_events: rawEvents.length,
      accepted_u18_plus: deduped.length,
      skipped_non_scoring: skippedNonScoring,
      skipped_invalid: skippedInvalid,
    },
  };
}

export function parseFisCalendarDelimited(
  rawText: string,
  options?: ParseCalendarOptions
): ParsedFisCalendarResult {
  const cleaned = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return {
      races: [],
      stats: {
        total_events: 0,
        accepted_u18_plus: 0,
        skipped_non_scoring: 0,
        skipped_invalid: 0,
      },
    };
  }

  const delimiter = lines[0].includes('\t') ? '\t' : ',';
  const headers = lines[0].split(delimiter).map((h) => h.trim().toLowerCase());
  const colIndex = new Map<string, number>();
  headers.forEach((h, i) => {
    if (h && !colIndex.has(h)) {
      colIndex.set(h, i);
    }
  });

  const cell = (row: string[], ...names: string[]): string => {
    for (const name of names) {
      const idx = colIndex.get(name);
      if (idx !== undefined && idx < row.length) {
        const val = row[idx].trim();
        if (val) return val;
      }
    }
    return '';
  };

  const races: ParsedDailyRace[] = [];
  let skippedNonScoring = 0;
  let skippedInvalid = 0;

  for (const line of lines.slice(1)) {
    const row = line.split(delimiter);
    const sector = cell(row, 'sectorcode').toUpperCase();
    if (sector && sector !== 'AL') {
      skippedNonScoring += 1;
      continue;
    }

    const catRaw = cell(row, 'catcode', 'category');
    const catMapping = mapCategoryToLevel(catRaw);
    if (!catMapping) {
      skippedNonScoring += 1;
      continue;
    }

    const discipline = normalizeDiscipline(cell(row, 'disciplinecode', 'discipline'));
    const gender = normalizeGender(cell(row, 'gender'));
    const raceDate = cell(row, 'racedate', 'race_date', 'date');
    const place = cell(row, 'place', 'resort').replace(/\s+/g, ' ').trim();
    const nation = (cell(row, 'nationcode', 'nation') || options?.defaultNation || '')
      .toUpperCase();

    if (!discipline || !gender || !ISO_DATE_RE.test(raceDate) || !place || !NATION_RE.test(nation)) {
      skippedInvalid += 1;
      continue;
    }

    const descText = `${cell(row, 'description', 'name')} ${place}`;
    if (EXCLUDED_U16_NON_FIS_RE.test(descText)) {
      skippedNonScoring += 1;
      continue;
    }

    const seasonParsed = Number.parseInt(cell(row, 'seasoncode', 'season'), 10);
    const seasonCode = Number.isInteger(seasonParsed)
      ? seasonParsed
      : (options?.defaultSeason ?? fisSeasonForDate(new Date(`${raceDate}T12:00:00Z`)));

    const rawCodex = cell(row, 'racecodex', 'codex');
    const rawRaceId = cell(row, 'raceid');
    let codex = '';
    if (/^\d{1,4}$/.test(rawCodex)) {
      codex = rawCodex.padStart(4, '0');
    } else if (/^\d{4,9}$/.test(rawRaceId)) {
      codex = `R${rawRaceId}`.slice(0, 10);
    } else {
      skippedInvalid += 1;
      continue;
    }

    const calStatus = cell(row, 'calstatuscode', 'status').toUpperCase();
    const webComment = cell(row, 'webcomment', 'fisinterncomment');
    const isCancelled =
      calStatus === 'C' || /\bcancel(?:led|ed)?\b/i.test(webComment);

    const resultsUrlRaw = cell(row, 'fis_results_url', 'results_url');
    const fisResultsUrl = sanitizeFisResultsUrl(
      resultsUrlRaw || undefined,
      seasonCode,
      /^\d{4,9}$/.test(rawRaceId) ? rawRaceId : null
    );

    races.push({
      race_id: `${seasonCode}_${codex}`,
      season_code: seasonCode,
      codex,
      race_date: raceDate,
      place,
      nation,
      discipline,
      gender,
      category: catMapping.category.slice(0, 12),
      category_level: catMapping.category_level.slice(0, 10),
      is_cancelled: isCancelled,
      fis_results_url: fisResultsUrl,
    });
  }

  const deduped = deduplicateRaces(races);
  return {
    races: deduped,
    stats: {
      total_events: lines.length - 1,
      accepted_u18_plus: deduped.length,
      skipped_non_scoring: skippedNonScoring,
      skipped_invalid: skippedInvalid,
    },
  };
}

export function parseFisCalendarFeed(
  rawText: string,
  options?: ParseCalendarOptions
): ParsedFisCalendarResult {
  if (rawText.includes('BEGIN:VCALENDAR')) {
    return parseFisCalendarIcs(rawText, options);
  }
  return parseFisCalendarDelimited(rawText, options);
}
