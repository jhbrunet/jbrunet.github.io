import { inflateRawSync } from 'node:zlib';

export const DEFAULT_FIS_POINTS_LIST_URL =
  'https://www.fis-ski.com/DB/v2/download/fis-list/ALFP2027F.zip';

export interface ParsedFisListMeta {
  list_id: number;
  season_code: number;
  list_number: number;
  valid_from: string;
  valid_to: string;
  z_value: number;
  l2_4_adder: number;
}

export interface StrippedFisAthlete {
  fis_code: string;
  full_name: string;
  gender: 'M' | 'W';
  nation: string;
  sl_pts: number | null;
  sl_rank: number | null;
  gs_pts: number | null;
  gs_rank: number | null;
  sg_pts: number | null;
  sg_rank: number | null;
  dh_pts: number | null;
  dh_rank: number | null;
  ac_pts: number | null;
  ac_rank: number | null;
}

export interface ParsedFisPointsArchive {
  list: ParsedFisListMeta;
  athletes: StrippedFisAthlete[];
  stats: {
    total_com_rows: number;
    accepted_u18_plus: number;
    skipped_rows: number;
    pts_rows_processed: number;
  };
}

type DisciplineKey = 'SL' | 'GS' | 'SG' | 'DH' | 'AC';

const EOCD_SIGNATURE = 0x06054b50;
const CD_SIGNATURE = 0x02014b50;
const LOCAL_FILE_SIGNATURE = 0x04034b50;
const MAX_ENTRY_BYTES = 32 * 1024 * 1024;
const MAX_TOTAL_BYTES = 64 * 1024 * 1024;
const FIS_CODE_RE = /^\d{5,8}$/;
const NATION_CODE_RE = /^[A-Z]{3}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TARGET_ENTRY_RE = /^(?:.*\/)?al\d{4}(hdr|dis|com|pts)\.csv$/i;

function isValidZipArchive(buf: Buffer): boolean {
  return (
    buf.length >= 22 &&
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    buf[2] === 0x03 &&
    buf[3] === 0x04
  );
}

function findEocdOffset(buf: Buffer): number {
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i -= 1) {
    if (buf.readUInt32LE(i) === EOCD_SIGNATURE) {
      const commentLen = buf.readUInt16LE(i + 20);
      if (i + 22 + commentLen === buf.length) {
        return i;
      }
    }
  }
  throw new Error('Invalid FIS ZIP archive: missing End of Central Directory');
}

function extractTargetZipEntries(buf: Buffer): Map<string, string> {
  const eocdOffset = findEocdOffset(buf);
  const entryCount = buf.readUInt16LE(eocdOffset + 10);
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);

  if (cdOffset + cdSize > eocdOffset) {
    throw new Error('Invalid FIS ZIP archive: corrupt central directory bounds');
  }

  const out = new Map<string, string>();
  let totalDecodedBytes = 0;
  let cursor = cdOffset;

  for (let idx = 0; idx < entryCount; idx += 1) {
    if (cursor + 46 > buf.length || buf.readUInt32LE(cursor) !== CD_SIGNATURE) {
      throw new Error('Invalid FIS ZIP archive: corrupt central directory header');
    }

    const compressionMethod = buf.readUInt16LE(cursor + 10);
    const compressedSize = buf.readUInt32LE(cursor + 20);
    const uncompressedSize = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const localHeaderOffset = buf.readUInt32LE(cursor + 42);

    const nameStart = cursor + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd + extraLen + commentLen > buf.length) {
      throw new Error('Invalid FIS ZIP archive: entry exceeds archive bounds');
    }

    const entryName = buf.toString('utf8', nameStart, nameEnd);
    cursor = nameEnd + extraLen + commentLen;

    const match = TARGET_ENTRY_RE.exec(entryName);
    if (!match) {
      continue;
    }

    if (uncompressedSize > MAX_ENTRY_BYTES || compressedSize > MAX_ENTRY_BYTES) {
      throw new Error(`FIS ZIP entry ${entryName} exceeds size cap`);
    }
    if (
      localHeaderOffset + 30 > buf.length ||
      buf.readUInt32LE(localHeaderOffset) !== LOCAL_FILE_SIGNATURE
    ) {
      throw new Error(`Invalid local header for FIS ZIP entry ${entryName}`);
    }

    const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;

    if (dataEnd > buf.length) {
      throw new Error(`Truncated payload for FIS ZIP entry ${entryName}`);
    }

    const compressedSlice = buf.subarray(dataStart, dataEnd);
    let rawEntry: Buffer;
    if (compressionMethod === 0) {
      rawEntry = compressedSlice;
    } else if (compressionMethod === 8) {
      rawEntry = inflateRawSync(compressedSlice, {
        maxOutputLength: MAX_ENTRY_BYTES,
      });
    } else {
      throw new Error(
        `Unsupported ZIP compression method ${compressionMethod} for ${entryName}`
      );
    }

    totalDecodedBytes += rawEntry.length;
    if (totalDecodedBytes > MAX_TOTAL_BYTES) {
      throw new Error('FIS ZIP decompressed payload exceeds total cap');
    }

    out.set(match[1].toLowerCase(), rawEntry.toString('utf8'));
  }

  return out;
}

interface ParsedTable {
  columns: Map<string, number>;
  rows: string[][];
}

function parseDelimitedQuoteNone(text: string, delimiter: '\t' | ','): ParsedTable {
  const cleaned = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const lines = cleaned.split(/\r?\n/);
  const columns = new Map<string, number>();
  const rows: string[][] = [];

  for (const line of lines) {
    if (!line || line.trim().length === 0) {
      continue;
    }
    const cells = line.split(delimiter);
    if (columns.size === 0) {
      cells.forEach((col, i) => {
        const key = col.trim().toLowerCase();
        if (key && !columns.has(key)) {
          columns.set(key, i);
        }
      });
      continue;
    }
    rows.push(cells);
  }

  return { columns, rows };
}

function cell(
  row: string[],
  columns: Map<string, number>,
  colName: string
): string {
  const idx = columns.get(colName);
  if (idx === undefined || idx >= row.length) {
    return '';
  }
  return row[idx].trim();
}

function parseFisPointsValue(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || trimmed === '---') {
    return null;
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0 || num >= 999.0) {
    return null;
  }
  return Math.round(num * 100) / 100;
}

function parsePositiveRank(raw: string, pts: number | null): number | null {
  if (pts === null) {
    return null;
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const val = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(val) && val > 0 ? val : null;
}

function normalizeIsoDate(raw: string, fallback: string): string {
  const trimmed = raw.trim();
  if (ISO_DATE_RE.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

function createEmptyAthlete(
  fisCode: string,
  fullName: string,
  gender: 'M' | 'W',
  nation: string
): StrippedFisAthlete {
  return {
    fis_code: fisCode,
    full_name: fullName,
    gender,
    nation,
    sl_pts: null,
    sl_rank: null,
    gs_pts: null,
    gs_rank: null,
    sg_pts: null,
    sg_rank: null,
    dh_pts: null,
    dh_rank: null,
    ac_pts: null,
    ac_rank: null,
  };
}

function assignDisciplinePoints(
  athlete: StrippedFisAthlete,
  discipline: DisciplineKey,
  pts: number | null,
  rank: number | null
): void {
  switch (discipline) {
    case 'SL':
      athlete.sl_pts = pts;
      athlete.sl_rank = rank;
      break;
    case 'GS':
      athlete.gs_pts = pts;
      athlete.gs_rank = rank;
      break;
    case 'SG':
      athlete.sg_pts = pts;
      athlete.sg_rank = rank;
      break;
    case 'DH':
      athlete.dh_pts = pts;
      athlete.dh_rank = rank;
      break;
    case 'AC':
      athlete.ac_pts = pts;
      athlete.ac_rank = rank;
      break;
  }
}

function parseZipEntries(entries: Map<string, string>): ParsedFisPointsArchive {
  const hdrText = entries.get('hdr');
  const comText = entries.get('com');
  const ptsText = entries.get('pts');
  const disText = entries.get('dis');

  if (!hdrText || !comText || !ptsText) {
    throw new Error('FIS ZIP archive is missing required hdr/com/pts TSV files');
  }

  const hdrTable = parseDelimitedQuoteNone(hdrText, '\t');
  const hdrRow = hdrTable.rows[0];
  if (!hdrRow) {
    throw new Error('FIS hdr TSV contains no list metadata row');
  }

  const listId = Number.parseInt(cell(hdrRow, hdrTable.columns, 'listid'), 10);
  const seasonCode = Number.parseInt(
    cell(hdrRow, hdrTable.columns, 'seasoncode'),
    10
  );
  const listNumber = Number.parseInt(
    cell(hdrRow, hdrTable.columns, 'listnumber'),
    10
  );

  if (!Number.isInteger(listId) || !Number.isInteger(seasonCode) || !Number.isInteger(listNumber)) {
    throw new Error('Invalid list metadata integers in FIS hdr TSV');
  }

  const validFrom = normalizeIsoDate(
    cell(hdrRow, hdrTable.columns, 'validfrom'),
    `${seasonCode - 1}-07-01`
  );
  const validTo = normalizeIsoDate(
    cell(hdrRow, hdrTable.columns, 'validto'),
    `${seasonCode}-06-30`
  );

  let zValue = 0.0;
  let l24Adder = 8.0;
  if (disText) {
    const disTable = parseDelimitedQuoteNone(disText, '\t');
    const firstDis = disTable.rows[0];
    if (firstDis) {
      const zParsed = Number(cell(firstDis, disTable.columns, 'zvalue'));
      const adderParsed = Number(cell(firstDis, disTable.columns, 'adder2'));
      if (Number.isFinite(zParsed) && zParsed >= 0) {
        zValue = Math.round(zParsed * 100) / 100;
      }
      if (Number.isFinite(adderParsed) && adderParsed >= 0) {
        l24Adder = Math.round(adderParsed * 100) / 100;
      }
    }
  }

  const comTable = parseDelimitedQuoteNone(comText, '\t');
  const maxU18BirthYear = seasonCode - 17; // Season 2027 -> 2010 or earlier
  const athletesByCid = new Map<string, StrippedFisAthlete>();
  const athletesByCode = new Map<string, StrippedFisAthlete>();
  let skippedRows = 0;

  for (const row of comTable.rows) {
    const cid = cell(row, comTable.columns, 'competitorid');
    const sector = cell(row, comTable.columns, 'sectorcode').toUpperCase();
    const fisCode = cell(row, comTable.columns, 'fiscode');
    const lastname = cell(row, comTable.columns, 'lastname');
    const firstname = cell(row, comTable.columns, 'firstname');
    const genderRaw = cell(row, comTable.columns, 'gender').toUpperCase();
    const nation = cell(row, comTable.columns, 'nationcode').toUpperCase();
    // Birthdate inspected transiently ONLY to reject sub-U18 rows and immediately discarded
    const rawBirthdate = cell(row, comTable.columns, 'birthdate');

    if (sector && sector !== 'AL') {
      skippedRows += 1;
      continue;
    }
    if (!FIS_CODE_RE.test(fisCode)) {
      skippedRows += 1;
      continue;
    }
    if (genderRaw !== 'M' && genderRaw !== 'W') {
      skippedRows += 1;
      continue;
    }
    if (!NATION_CODE_RE.test(nation)) {
      skippedRows += 1;
      continue;
    }

    if (/^\d{4}/.test(rawBirthdate)) {
      const birthYear = Number.parseInt(rawBirthdate.slice(0, 4), 10);
      if (Number.isInteger(birthYear) && birthYear > maxU18BirthYear) {
        skippedRows += 1;
        continue;
      }
    }

    const fullName = `${lastname} ${firstname}`.replace(/\s+/g, ' ').trim();
    if (!fullName) {
      skippedRows += 1;
      continue;
    }

    const athlete = createEmptyAthlete(fisCode, fullName, genderRaw, nation);
    if (cid) {
      athletesByCid.set(cid, athlete);
    }
    athletesByCode.set(fisCode, athlete);
  }

  const ptsTable = parseDelimitedQuoteNone(ptsText, '\t');
  let ptsRowsProcessed = 0;

  for (const row of ptsTable.rows) {
    const discRaw = cell(row, ptsTable.columns, 'disciplinecode').toUpperCase();
    if (
      discRaw !== 'SL' &&
      discRaw !== 'GS' &&
      discRaw !== 'SG' &&
      discRaw !== 'DH' &&
      discRaw !== 'AC'
    ) {
      continue;
    }

    const cid = cell(row, ptsTable.columns, 'competitorid');
    const athlete = athletesByCid.get(cid);
    if (!athlete) {
      continue;
    }

    const pts = parseFisPointsValue(cell(row, ptsTable.columns, 'fispoints'));
    const rank = parsePositiveRank(cell(row, ptsTable.columns, 'position'), pts);
    assignDisciplinePoints(athlete, discRaw, pts, rank);
    ptsRowsProcessed += 1;
  }

  const athletes = Array.from(athletesByCode.values());
  return {
    list: {
      list_id: listId,
      season_code: seasonCode,
      list_number: listNumber,
      valid_from: validFrom,
      valid_to: validTo,
      z_value: zValue,
      l2_4_adder: l24Adder,
    },
    athletes,
    stats: {
      total_com_rows: comTable.rows.length,
      accepted_u18_plus: athletes.length,
      skipped_rows: skippedRows,
      pts_rows_processed: ptsRowsProcessed,
    },
  };
}

function parseFlatDelimitedList(text: string): ParsedFisPointsArchive {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const delimiter: '\t' | ',' = firstLine.includes('\t') ? '\t' : ',';
  const table = parseDelimitedQuoteNone(text, delimiter);
  const firstRow = table.rows[0];
  if (!firstRow) {
    throw new Error('FIS flat CSV/TSV contains no athlete rows');
  }

  const seasonCode =
    Number.parseInt(cell(firstRow, table.columns, 'seasoncode'), 10) || 2027;
  const listId =
    Number.parseInt(cell(firstRow, table.columns, 'listid'), 10) || 472;
  const listNumber =
    Number.parseInt(cell(firstRow, table.columns, 'listnumber'), 10) || 20;
  const validFrom = normalizeIsoDate(
    cell(firstRow, table.columns, 'validfrom'),
    `${seasonCode - 1}-07-01`
  );
  const validTo = normalizeIsoDate(
    cell(firstRow, table.columns, 'validto'),
    `${seasonCode}-06-30`
  );
  const maxU18BirthYear = seasonCode - 17;

  const athletesByCode = new Map<string, StrippedFisAthlete>();
  let skippedRows = 0;

  for (const row of table.rows) {
    const sector = cell(row, table.columns, 'sectorcode').toUpperCase();
    const fisCode = cell(row, table.columns, 'fiscode');
    const lastname = cell(row, table.columns, 'lastname');
    const firstname = cell(row, table.columns, 'firstname');
    const genderRaw = cell(row, table.columns, 'gender').toUpperCase();
    const nation = cell(row, table.columns, 'nationcode').toUpperCase();
    const rawBirthdate = cell(row, table.columns, 'birthdate');

    if (
      (sector && sector !== 'AL') ||
      !FIS_CODE_RE.test(fisCode) ||
      (genderRaw !== 'M' && genderRaw !== 'W') ||
      !NATION_CODE_RE.test(nation)
    ) {
      skippedRows += 1;
      continue;
    }

    if (/^\d{4}/.test(rawBirthdate)) {
      const birthYear = Number.parseInt(rawBirthdate.slice(0, 4), 10);
      if (Number.isInteger(birthYear) && birthYear > maxU18BirthYear) {
        skippedRows += 1;
        continue;
      }
    }

    const fullName = (
      cell(row, table.columns, 'full_name') || `${lastname} ${firstname}`
    )
      .replace(/\s+/g, ' ')
      .trim();
    if (!fullName) {
      skippedRows += 1;
      continue;
    }

    const athlete = createEmptyAthlete(fisCode, fullName, genderRaw, nation);
    for (const disc of ['SL', 'GS', 'SG', 'DH', 'AC'] as const) {
      const lower = disc.toLowerCase();
      const pts = parseFisPointsValue(
        cell(row, table.columns, `${lower}points`) ||
          cell(row, table.columns, `${lower}_pts`)
      );
      const rank = parsePositiveRank(
        cell(row, table.columns, `${lower}pos`) ||
          cell(row, table.columns, `${lower}_rank`),
        pts
      );
      assignDisciplinePoints(athlete, disc, pts, rank);
    }

    athletesByCode.set(fisCode, athlete);
  }

  const athletes = Array.from(athletesByCode.values());
  return {
    list: {
      list_id: listId,
      season_code: seasonCode,
      list_number: listNumber,
      valid_from: validFrom,
      valid_to: validTo,
      z_value: 0.0,
      l2_4_adder: 8.0,
    },
    athletes,
    stats: {
      total_com_rows: table.rows.length,
      accepted_u18_plus: athletes.length,
      skipped_rows: skippedRows,
      pts_rows_processed: athletes.length,
    },
  };
}

export function parseFisPointsArchive(rawBytes: Buffer): ParsedFisPointsArchive {
  if (isValidZipArchive(rawBytes)) {
    const entries = extractTargetZipEntries(rawBytes);
    return parseZipEntries(entries);
  }
  return parseFlatDelimitedList(rawBytes.toString('utf8'));
}
