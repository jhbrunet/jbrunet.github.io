import type {
  ParsedStartListError,
  ParsedStartListResult,
  ParsedStartListSuccess,
  StartListEntry,
  StartListPostPayload,
  StartListSourceKind,
} from './types';

export const MAX_CLIENT_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_STARTLIST_ENTRIES = 300;
export const MIN_STARTLIST_ENTRIES = 3;
export const FIS_CODE_TOKEN_RE = /\b\d{5,8}\b/g;

export interface PdfTextItemLike {
  str: string;
  transform: number[];
  height?: number;
  width?: number;
}

const YOUTH_U14_U16_RE =
  /\b(?:u-?(?:16|15|14|13|12|11|10|9|8|7|6)|under[- ]?(?:16|15|14|13|12|11|10|8)|children(?:'?s)?|chi|k1|k2|youth(?!\s+olympic)|kinder(?:\s*kombi)?|kombi|ysl|ragazzi|ragazze|allievi|allieve|cuccioli|super\s*baby|pulcini|benjamins?|minimes?|poussins?|microbs?|sch[üu]ler|whistler\s+cup)\b|\(\s*baby\s*\)|\bcat\.?\s*baby\b|\bbaby\s+(?:sprint|cup|sl|gs|m|f|u\d+)\b/i;

const NON_FIS_CATEGORY_RE =
  /\b(?:masters?|fmc|nastar|club\s+race|non[- ]?fis|non[- ]?scored|para(?:lympic|[- ]?alpine)?|wpas|high\s*school|middle\s*school|varsity|town\s*series|fun\s*race|amicale|exhibition|rec(?:reational)?\s+race)\b/i;

const EXPLICIT_NON_FIS_HEADER_CAT_RE =
  /\b(?:category|cat\.?|class|classe|level|division)\s*[:\-]?\s*(?:club|open|rec|recreational|chi|children|k1|k2|youth|u1[0246]|u8|masters?|nastar|para|wpas)\b/i;

const NON_STARTER_LINE_RE =
  /\b(?:technical\s+delegate|td\s+fis|referee|chief\s+of\s+race|course\s+setter|forerunner|ouvreur|jury|weather|snow\s+condition|air\s+temp|vertical\s+drop|homologation|start\s+time|gates|turning\s+gates|page\s+\d+\s*(?:of|\/)\s*\d+|timing\s+by|data\s+processing|fis\s+codex|race\s+codex)\b/i;

const FORERUNNER_PREFIX_RE = /^(?:F\d{1,2}|V\d{1,2}|FORERUNNER|OUVREUR)\b/i;

const ROW_YOUTH_TAG_RE = /\b(?:u-?(?:16|15|14|13|12|11|10|8)|chi|k1|k2|youth|children)\b/i;
const ROW_NON_FIS_TAG_RE = /\b(?:mas|masters?|nastar|para|wpas)\b/i;

const CODEX_EXPLICIT_RE =
  /\b(?:FIS\s*)?(?:RACE\s*)?CODEX\s*(?:NO\.?|NR\.?|#)?\s*[:\-]?\s*(?:[A-Z]{2,4})?\s*(\d{4})\b/i;
const CODEX_COUNTRY_DOT_RE =
  /\b(?:CAN|USA|AUT|SUI|FRA|NOR|SWE|GER|ITA|FIN|SLO|CZE|JPN|AUS|NZL)(\d{4})\.\d{3}\b/i;

const YEAR_TOKEN_RE = /\b(19[5-9]\d|20[0-2]\d)\b/g;
const ISO_OR_SLASH_DATE_RE = /\b(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4})\b/g;

function rejectError(
  code: ParsedStartListError['code'],
  detail: string
): ParsedStartListError {
  return { ok: false, code, detail };
}

function normalizeCellText(raw: string): string {
  return raw.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

export function clusterPdfTextItems(items: PdfTextItemLike[]): string[][] {
  interface PositionedItem {
    str: string;
    x: number;
    y: number;
    h: number;
    w: number;
  }

  const clean: PositionedItem[] = [];
  for (const item of items) {
    if (!item || typeof item.str !== 'string') continue;
    const text = normalizeCellText(item.str);
    if (!text) continue;
    if (!Array.isArray(item.transform) || item.transform.length < 6) continue;
    const x = Number(item.transform[4]);
    const y = Number(item.transform[5]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const rawH = Math.abs(Number(item.height || item.transform[3] || 10));
    const h = Number.isFinite(rawH) && rawH > 0 ? rawH : 10;
    const rawW = Number(item.width || 0);
    const w = Number.isFinite(rawW) && rawW > 0 ? rawW : 0;
    clean.push({ str: text, x, y, h, w });
  }

  if (clean.length === 0) {
    return [];
  }

  const heights = clean.map((i) => i.h).sort((a, b) => a - b);
  const medianHeight = heights[Math.floor(heights.length / 2)] || 10;
  const tolerance = Math.max(2.5, Math.min(6, medianHeight * 0.45));

  // Sort top-to-bottom (y descending), then left-to-right (x ascending)
  clean.sort((a, b) => b.y - a.y || a.x - b.x);

  const clusters: Array<{ avgY: number; items: PositionedItem[] }> = [];
  for (const item of clean) {
    let matchedCluster: { avgY: number; items: PositionedItem[] } | null = null;
    for (let i = clusters.length - 1; i >= 0; i -= 1) {
      const c = clusters[i];
      if (Math.abs(item.y - c.avgY) <= tolerance) {
        matchedCluster = c;
        break;
      }
      if (c.avgY - item.y > tolerance * 2) {
        break;
      }
    }

    if (matchedCluster) {
      const count = matchedCluster.items.length;
      matchedCluster.items.push(item);
      matchedCluster.avgY =
        (matchedCluster.avgY * count + item.y) / (count + 1);
    } else {
      clusters.push({ avgY: item.y, items: [item] });
    }
  }

  clusters.sort((a, b) => b.avgY - a.avgY);

  return clusters.map((cluster) => {
    cluster.items.sort((a, b) => a.x - b.x);
    const merged: string[] = [];
    let prevEnd = -Infinity;

    for (const it of cluster.items) {
      const gap = it.x - prevEnd;
      if (merged.length > 0 && prevEnd > -Infinity && gap >= -2 && gap <= 1.5) {
        merged[merged.length - 1] = `${merged[merged.length - 1]}${it.str}`;
      } else {
        merged.push(it.str);
      }
      prevEnd = it.w > 0 ? it.x + it.w : -Infinity;
    }

    return merged.filter(Boolean);
  });
}

export function extractFourDigitCodex(lines: readonly string[]): string | null {
  for (const line of lines) {
    const m1 = CODEX_EXPLICIT_RE.exec(line);
    if (m1 && /^\d{4}$/.test(m1[1])) {
      return m1[1];
    }
    const m2 = CODEX_COUNTRY_DOT_RE.exec(line);
    if (m2 && /^\d{4}$/.test(m2[1])) {
      return m2[1];
    }
  }
  return null;
}

function extractSafeFisCodesFromCell(cell: string): string[] {
  const results: string[] = [];
  const matches = cell.matchAll(FIS_CODE_TOKEN_RE);
  for (const match of matches) {
    const token = match[0];
    const start = match.index ?? 0;
    const end = start + token.length;
    const prev = start > 0 ? cell[start - 1] : '';
    const next = end < cell.length ? cell[end] : '';

    // Exclude decimals (12345.67), comma-decimals (12345,67), dates/times (12:34:56 / 2026-12-14)
    if (
      prev === '.' ||
      next === '.' ||
      prev === ':' ||
      next === ':' ||
      prev === '-' ||
      next === '-' ||
      prev === '/' ||
      next === '/'
    ) {
      continue;
    }
    if (prev === ',' && /\d/.test(cell[start - 2] || '')) {
      continue;
    }
    if (next === ',' && /\d/.test(cell[end + 1] || '')) {
      continue;
    }

    results.push(token);
  }
  return results;
}

function extractBibFromCells(
  cells: string[],
  fisCode: string
): { bib: number; bibCellIdx: number } | null {
  for (let idx = 0; idx < Math.min(cells.length, 4); idx += 1) {
    const cell = cells[idx];
    if (!cell) continue;
    if (!cell.includes(fisCode)) {
      const trimmed = cell.replace(/^#/, '').trim();
      if (/^\d{1,3}$/.test(trimmed)) {
        const n = Number.parseInt(trimmed, 10);
        if (n >= 1 && n <= MAX_STARTLIST_ENTRIES) {
          return { bib: n, bibCellIdx: idx };
        }
      }
    }
    // Also handle "1 6100596 ..." when columns share one text span
    const fisPos = cell.indexOf(fisCode);
    const prefix = fisPos > 0 ? cell.slice(0, fisPos) : cell;
    const leadingMatch = /^#?(\d{1,3})\s+/.exec(prefix);
    if (leadingMatch) {
      const n = Number.parseInt(leadingMatch[1], 10);
      if (n >= 1 && n <= MAX_STARTLIST_ENTRIES) {
        return { bib: n, bibCellIdx: idx };
      }
    }
  }
  return null;
}

function extractLocalPointsFromCells(
  cells: string[],
  bib: number,
  fisCode: string
): number | null {
  const bibStr = String(bib);
  for (let i = cells.length - 1; i >= 0; i -= 1) {
    const cell = cells[i];
    if (!cell) continue;
    const tokens = cell.split(/\s+/);
    for (let j = tokens.length - 1; j >= 0; j -= 1) {
      const rawTok = tokens[j].trim();
      if (!rawTok || rawTok === fisCode || rawTok === bibStr) continue;
      const tok = rawTok.replace(',', '.');
      if (/^\d{1,3}\.\d{2}$/.test(tok)) {
        const val = Number(tok);
        if (Number.isFinite(val) && val >= 0 && val <= 990) {
          return val;
        }
      }
    }
  }
  return null;
}

function collectBirthYearsFromLine(line: string): number[] {
  const scrubbed = line.replace(ISO_OR_SLASH_DATE_RE, ' ');
  const years: number[] = [];
  for (const m of scrubbed.matchAll(YEAR_TOKEN_RE)) {
    const yr = Number.parseInt(m[1], 10);
    if (yr >= 1950 && yr <= 2022) {
      years.push(yr);
    }
  }
  return years;
}

function evaluateYouthAndCategoryGate(params: {
  headerLines: string[];
  starterRowLines: string[];
  starterBirthYears: number[];
  starterCandidatesCount: number;
}): ParsedStartListError | null {
  for (const line of params.headerLines) {
    if (YOUTH_U14_U16_RE.test(line)) {
      return rejectError(
        'rejected_u14_u16_youth',
        'Rejected locally: U16/U14 or youth start list is outside FIS U18+ scope.'
      );
    }
    if (
      NON_FIS_CATEGORY_RE.test(line) ||
      EXPLICIT_NON_FIS_HEADER_CAT_RE.test(line)
    ) {
      return rejectError(
        'rejected_non_fis_category',
        'Rejected locally: non-FIS race category (Masters, Club, NASTAR, or Para) is not permitted.'
      );
    }
  }

  let youthTagRows = 0;
  let nonFisTagRows = 0;
  for (const rowLine of params.starterRowLines) {
    if (ROW_YOUTH_TAG_RE.test(rowLine)) youthTagRows += 1;
    if (ROW_NON_FIS_TAG_RE.test(rowLine)) nonFisTagRows += 1;
  }

  if (
    params.starterCandidatesCount >= 3 &&
    youthTagRows / params.starterCandidatesCount >= 0.3
  ) {
    return rejectError(
      'rejected_u14_u16_youth',
      'Rejected locally: athlete rows carry U16/U14 youth age classifications.'
    );
  }

  if (
    params.starterCandidatesCount >= 3 &&
    nonFisTagRows / params.starterCandidatesCount >= 0.3
  ) {
    return rejectError(
      'rejected_non_fis_category',
      'Rejected locally: athlete rows carry non-FIS classifications.'
    );
  }

  // FIS 2026/27 U18+ cutoff: born 2010 or earlier; 2011..2022 is U16 and younger
  let youthBirthCount = 0;
  let eligibleBirthCount = 0;
  for (const yr of params.starterBirthYears) {
    if (yr >= 2011 && yr <= 2022) youthBirthCount += 1;
    else if (yr >= 1950 && yr <= 2010) eligibleBirthCount += 1;
  }

  const totalBirthYears = youthBirthCount + eligibleBirthCount;
  if (
    youthBirthCount >= 3 &&
    totalBirthYears > 0 &&
    youthBirthCount / totalBirthYears >= 0.5
  ) {
    return rejectError(
      'rejected_u14_u16_youth',
      'Rejected locally: athlete birth years indicate U16/U14 youth field (non-U18+).'
    );
  }

  return null;
}

export function parseRowsToStartList(
  rows: readonly string[][],
  sourceKind: StartListSourceKind
): ParsedStartListResult {
  const normalizedRows = rows
    .map((cells) => cells.map(normalizeCellText).filter(Boolean))
    .filter((cells) => cells.length > 0);

  if (normalizedRows.length === 0) {
    return rejectError(
      'no_fis_codes_found',
      'No readable start-list rows were found in this file.'
    );
  }

  const headerLines: string[] = [];
  const starterRowLines: string[] = [];
  const starterBirthYears: number[] = [];
  const seenBibs = new Set<number>();
  const seenCodes = new Set<string>();
  const entries: StartListEntry[] = [];
  const localPointsByBib: Record<number, number> = {};
  let legacyFiveDigitCount = 0;
  let seenFirstStarter = false;
  let starterCandidatesCount = 0;

  const allLines = normalizedRows.map((cells) => cells.join(' '));
  const codex = extractFourDigitCodex(allLines.slice(0, 60));

  for (let rowIdx = 0; rowIdx < normalizedRows.length; rowIdx += 1) {
    const cells = normalizedRows[rowIdx];
    const line = allLines[rowIdx];

    if (
      FORERUNNER_PREFIX_RE.test(cells[0]) ||
      NON_STARTER_LINE_RE.test(line)
    ) {
      if (!seenFirstStarter && headerLines.length < 40) {
        headerLines.push(line);
      }
      continue;
    }

    let matchedFisCode: string | null = null;
    for (const cell of cells) {
      const codes = extractSafeFisCodesFromCell(cell);
      if (codes.length > 0) {
        matchedFisCode = codes[0];
        break;
      }
    }

    if (!matchedFisCode) {
      if (!seenFirstStarter && headerLines.length < 40) {
        headerLines.push(line);
      } else if (
        YOUTH_U14_U16_RE.test(line) ||
        EXPLICIT_NON_FIS_HEADER_CAT_RE.test(line)
      ) {
        headerLines.push(line);
      }
      continue;
    }

    const bibMatch = extractBibFromCells(cells, matchedFisCode);
    if (!bibMatch) {
      // Header or metadata line containing a 5-to-8 digit homologation/TD number
      if (!seenFirstStarter && headerLines.length < 40) {
        headerLines.push(line);
      }
      continue;
    }

    seenFirstStarter = true;
    starterCandidatesCount += 1;
    starterRowLines.push(line);
    // Temporarily evaluate birth years for U14/U16 age gate; never returned or retained
    for (const yr of collectBirthYearsFromLine(line)) {
      if (String(yr) !== matchedFisCode) {
        starterBirthYears.push(yr);
      }
    }

    if (seenBibs.has(bibMatch.bib) || seenCodes.has(matchedFisCode)) {
      continue;
    }

    if (entries.length >= MAX_STARTLIST_ENTRIES) {
      continue;
    }

    seenBibs.add(bibMatch.bib);
    seenCodes.add(matchedFisCode);
    if (matchedFisCode.length === 5) {
      legacyFiveDigitCount += 1;
    }

    entries.push({ b: bibMatch.bib, f: matchedFisCode });

    const localPts = extractLocalPointsFromCells(
      cells,
      bibMatch.bib,
      matchedFisCode
    );
    if (localPts !== null) {
      localPointsByBib[bibMatch.bib] = localPts;
    }
  }

  // Explicitly clear temporary PII arrays right after gate evaluation
  const gateError = evaluateYouthAndCategoryGate({
    headerLines,
    starterRowLines,
    starterBirthYears,
    starterCandidatesCount,
  });
  starterBirthYears.length = 0;
  starterRowLines.length = 0;
  headerLines.length = 0;

  if (gateError) {
    return gateError;
  }

  if (entries.length < MIN_STARTLIST_ENTRIES) {
    return rejectError(
      'no_fis_codes_found',
      'Fewer than 3 valid (Bib, 5–8 digit FIS Code) rows were found.'
    );
  }

  entries.sort((a, b) => a.b - b.b);

  return {
    ok: true,
    sourceKind,
    codex,
    entries,
    localPointsByBib,
    stats: {
      rowsScanned: normalizedRows.length,
      parsedCount: entries.length,
      legacyFiveDigitCount,
      discardedPii: true,
    },
  };
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === delimiter && !inQuotes) {
      fields.push(normalizeCellText(current));
      current = '';
      continue;
    }
    current += ch;
  }

  fields.push(normalizeCellText(current));
  return fields;
}

function detectDelimiter(lines: string[]): string {
  for (const line of lines.slice(0, 8)) {
    const semi = (line.match(/;/g) || []).length;
    const tab = (line.match(/\t/g) || []).length;
    const comma = (line.match(/,/g) || []).length;
    if (tab >= 1 && tab >= comma && tab >= semi) return '\t';
    if (semi >= 1 && semi > comma) return ';';
    if (comma >= 1) return ',';
  }
  return ',';
}

export function parseCsvStartList(rawText: string): ParsedStartListResult {
  const stripped = rawText.replace(/^\uFEFF/, '');
  const lines = stripped
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return rejectError('empty_file', 'CSV file is empty.');
  }

  const delimiter = detectDelimiter(lines);
  const matrix = lines.map((line) => splitDelimitedLine(line, delimiter));

  // Detect optional structured CSV header columns (Bib, FIS Code, YB, Category, Points)
  let headerIdx = -1;
  let bibCol = -1;
  let fisCol = -1;
  let ybCol = -1;
  let catCol = -1;
  let ptsCol = -1;

  for (let i = 0; i < Math.min(matrix.length, 10); i += 1) {
    const cols = matrix[i].map((c) => c.toLowerCase());
    const foundBib = cols.findIndex((c) =>
      /^(?:bib|st\.?\s*no|st\.?\s*nr|start\s*(?:no|nr|order|#)?|dossard)$/.test(
        c
      )
    );
    const foundFis = cols.findIndex((c) =>
      /^(?:fis\s*(?:code|id|no|nr|#)?|code\s*fis|fiscode)$/.test(c)
    );

    if (foundBib >= 0 && foundFis >= 0) {
      headerIdx = i;
      bibCol = foundBib;
      fisCol = foundFis;
      ybCol = cols.findIndex((c) =>
        /^(?:yb|yob|birth\s*year|birthyear|annee|année|dob)$/.test(c)
      );
      catCol = cols.findIndex((c) =>
        /^(?:cat|category|class|classe|division)$/.test(c)
      );
      ptsCol = cols.findIndex((c) =>
        /^(?:fis\s*pts|fis\s*points|list\s*pts|pts|points)$/.test(c)
      );
      break;
    }
  }

  if (headerIdx === -1) {
    return parseRowsToStartList(matrix, 'csv');
  }

  const headerLines = lines.slice(0, headerIdx + 1);
  const codex = extractFourDigitCodex(headerLines);
  const starterRowLines: string[] = [];
  const starterBirthYears: number[] = [];
  const seenBibs = new Set<number>();
  const seenCodes = new Set<string>();
  const entries: StartListEntry[] = [];
  const localPointsByBib: Record<number, number> = {};
  let legacyFiveDigitCount = 0;
  let starterCandidatesCount = 0;

  for (let r = headerIdx + 1; r < matrix.length; r += 1) {
    const row = matrix[r];
    const bibRaw = (row[bibCol] || '').replace(/^#/, '').trim();
    const fisRaw = (row[fisCol] || '').trim();
    if (!/^\d{1,3}$/.test(bibRaw)) continue;
    const bib = Number.parseInt(bibRaw, 10);
    if (bib < 1 || bib > MAX_STARTLIST_ENTRIES) continue;

    starterCandidatesCount += 1;
    const rowTagContext = catCol >= 0 ? row[catCol] || '' : row.join(' ');
    starterRowLines.push(rowTagContext);

    if (ybCol >= 0 && row[ybCol]) {
      for (const yr of collectBirthYearsFromLine(row[ybCol])) {
        starterBirthYears.push(yr);
      }
    }

    const codes = extractSafeFisCodesFromCell(fisRaw);
    if (codes.length === 0) continue;
    const fisCode = codes[0];

    if (seenBibs.has(bib) || seenCodes.has(fisCode)) continue;
    if (entries.length >= MAX_STARTLIST_ENTRIES) continue;

    seenBibs.add(bib);
    seenCodes.add(fisCode);
    if (fisCode.length === 5) legacyFiveDigitCount += 1;
    entries.push({ b: bib, f: fisCode });

    if (ptsCol >= 0 && row[ptsCol]) {
      const numStr = row[ptsCol].trim().replace(',', '.');
      if (/^\d{1,3}(?:\.\d{1,2})?$/.test(numStr)) {
        const val = Number(numStr);
        if (Number.isFinite(val) && val >= 0 && val <= 990) {
          localPointsByBib[bib] = val;
        }
      }
    }
  }

  const gateError = evaluateYouthAndCategoryGate({
    headerLines,
    starterRowLines,
    starterBirthYears,
    starterCandidatesCount,
  });
  starterBirthYears.length = 0;
  starterRowLines.length = 0;
  headerLines.length = 0;

  if (gateError) {
    return gateError;
  }

  if (entries.length < MIN_STARTLIST_ENTRIES) {
    return rejectError(
      'no_fis_codes_found',
      'Fewer than 3 valid (Bib, 5–8 digit FIS Code) rows were found in this CSV.'
    );
  }

  entries.sort((a, b) => a.b - b.b);

  return {
    ok: true,
    sourceKind: 'csv',
    codex,
    entries,
    localPointsByBib,
    stats: {
      rowsScanned: matrix.length - headerIdx - 1,
      parsedCount: entries.length,
      legacyFiveDigitCount,
      discardedPii: true,
    },
  };
}

/**
 * Explicitly strips all non-essential fields and constructs ONLY the bare <8 KB JSON payload.
 */
export function buildStartListPostPayload(
  raceId: string,
  parsed: ParsedStartListSuccess
): StartListPostPayload {
  return {
    raceId: raceId.trim(),
    codex: parsed.codex && /^\d{4}$/.test(parsed.codex) ? parsed.codex : null,
    sourceKind: parsed.sourceKind,
    entries: parsed.entries.map((entry) => ({
      b: entry.b,
      f: entry.f,
    })),
  };
}
