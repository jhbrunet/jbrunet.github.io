/**
 * Exact FIS Alpine Points & Penalty Math Engine (2025/26 & 2026/27 Rules).
 *
 * Uses BigInt rational arithmetic with strict ROUND_HALF_UP (away from zero on .5)
 * to eliminate IEEE-754 floating-point boundary drift.
 * Avoids BigInt literals and `**` operator for tsconfig target ES2017 compatibility.
 */

const B0 = BigInt(0);
const B1 = BigInt(1);
const B2 = BigInt(2);
const B10 = BigInt(10);
const B100 = BigInt(100);
const B120 = BigInt(120);
const B144 = BigInt(144);
const B1000 = BigInt(1000);
const B99900 = BigInt(99900);

function pow10BigInt(exp: number): bigint {
  let acc = B1;
  for (let i = 0; i < exp; i++) {
    acc = acc * B10;
  }
  return acc;
}

export type DisciplineCode = 'SL' | 'GS' | 'SG' | 'DH' | 'AC';

export interface DisciplineParams {
  code: DisciplineCode;
  name: string;
  f_value: number;
  max_points: number;
  double_max: number;
  default_runs: number;
}

export interface CategoryParams {
  code: string;
  name: string;
  level: number;
  min_penalty: number;
  max_penalty: number;
  adder: number;
  adder_2027: number;
  min: number;
  max: number;
  fis_points_race: boolean;
}

export interface Rational {
  num: bigint;
  den: bigint;
}

export const DEFAULT_HEADER = {
  season: 2027,
  rules_edition: '2026/27',
  adder_effective_season: 2027,
  tech_best_of_3_season: 2027,
  max_list_points: 999,
  default_adder: 8.0,
  z_value: 0.0,
} as const;

export const DEFAULT_DISCIPLINES: Record<DisciplineCode, DisciplineParams> = {
  SL: { code: 'SL', name: 'Slalom', f_value: 730, max_points: 165.0, double_max: 330.0, default_runs: 2 },
  GS: { code: 'GS', name: 'Giant Slalom', f_value: 1010, max_points: 220.0, double_max: 440.0, default_runs: 2 },
  SG: { code: 'SG', name: 'Super-G', f_value: 1190, max_points: 270.0, double_max: 540.0, default_runs: 1 },
  DH: { code: 'DH', name: 'Downhill', f_value: 1250, max_points: 330.0, double_max: 660.0, default_runs: 1 },
  AC: { code: 'AC', name: 'Alpine Combined', f_value: 1360, max_points: 270.0, double_max: 540.0, default_runs: 2 },
};

const BASE_CATEGORIES: Record<string, Omit<CategoryParams, 'adder'>> = {
  OWG: { code: 'OWG', name: 'Olympic Winter Games', level: 0, min_penalty: 0.0, max_penalty: 0.0, adder_2027: 0.0, min: 0.0, max: 0.0, fis_points_race: true },
  WSC: { code: 'WSC', name: 'World Ski Championships', level: 0, min_penalty: 0.0, max_penalty: 0.0, adder_2027: 0.0, min: 0.0, max: 0.0, fis_points_race: true },
  WC: { code: 'WC', name: 'World Cup', level: 0, min_penalty: 0.0, max_penalty: 0.0, adder_2027: 0.0, min: 0.0, max: 0.0, fis_points_race: true },
  WJC: { code: 'WJC', name: 'World Junior Championships', level: 1, min_penalty: 15.0, max_penalty: 999.0, adder_2027: 0.0, min: 15.0, max: 999.0, fis_points_race: true },
  YOG: { code: 'YOG', name: 'Youth Olympic Games', level: 1, min_penalty: 15.0, max_penalty: 999.0, adder_2027: 0.0, min: 15.0, max: 999.0, fis_points_race: true },
  NAC: { code: 'NAC', name: 'Nor-Am Cup', level: 1, min_penalty: 15.0, max_penalty: 999.0, adder_2027: 0.0, min: 15.0, max: 999.0, fis_points_race: true },
  EC: { code: 'EC', name: 'Europa Cup', level: 1, min_penalty: 15.0, max_penalty: 999.0, adder_2027: 0.0, min: 15.0, max: 999.0, fis_points_race: true },
  SAC: { code: 'SAC', name: 'South American Cup', level: 1, min_penalty: 15.0, max_penalty: 999.0, adder_2027: 0.0, min: 15.0, max: 999.0, fis_points_race: true },
  ANC: { code: 'ANC', name: 'Australia New Zealand Cup', level: 1, min_penalty: 15.0, max_penalty: 999.0, adder_2027: 0.0, min: 15.0, max: 999.0, fis_points_race: true },
  FEC: { code: 'FEC', name: 'Far East Cup', level: 1, min_penalty: 15.0, max_penalty: 999.0, adder_2027: 0.0, min: 15.0, max: 999.0, fis_points_race: true },
  COC: { code: 'COC', name: 'Continental Cup', level: 1, min_penalty: 15.0, max_penalty: 999.0, adder_2027: 0.0, min: 15.0, max: 999.0, fis_points_race: true },
  EQUA: { code: 'EQUA', name: 'Europa Cup Qualification', level: 1, min_penalty: 23.0, max_penalty: 999.0, adder_2027: 0.0, min: 23.0, max: 999.0, fis_points_race: true },
  NC: { code: 'NC', name: 'National Championships', level: 2, min_penalty: 20.0, max_penalty: 999.0, adder_2027: 8.0, min: 20.0, max: 999.0, fis_points_race: true },
  NJC: { code: 'NJC', name: 'National Junior Championships', level: 2, min_penalty: 20.0, max_penalty: 999.0, adder_2027: 8.0, min: 20.0, max: 999.0, fis_points_race: true },
  FIS: { code: 'FIS', name: 'FIS Race', level: 3, min_penalty: 23.0, max_penalty: 999.0, adder_2027: 8.0, min: 23.0, max: 999.0, fis_points_race: true },
  NJR: { code: 'NJR', name: 'National Junior Race', level: 3, min_penalty: 23.0, max_penalty: 999.0, adder_2027: 8.0, min: 23.0, max: 999.0, fis_points_race: true },
  JUN: { code: 'JUN', name: 'FIS Junior Race', level: 3, min_penalty: 23.0, max_penalty: 999.0, adder_2027: 8.0, min: 23.0, max: 999.0, fis_points_race: true },
  UNI: { code: 'UNI', name: 'FIS University Race', level: 3, min_penalty: 23.0, max_penalty: 999.0, adder_2027: 8.0, min: 23.0, max: 999.0, fis_points_race: true },
  CHL: { code: 'CHL', name: 'Challenge League FIS Race', level: 3, min_penalty: 40.0, max_penalty: 999.0, adder_2027: 8.0, min: 40.0, max: 999.0, fis_points_race: true },
  CIT: { code: 'CIT', name: 'FIS Citizen Race', level: 3, min_penalty: 40.0, max_penalty: 999.0, adder_2027: 8.0, min: 40.0, max: 999.0, fis_points_race: true },
  CITWC: { code: 'CITWC', name: 'FIS Citizen World Cup', level: 3, min_penalty: 40.0, max_penalty: 999.0, adder_2027: 8.0, min: 40.0, max: 999.0, fis_points_race: true },
  ENL: { code: 'ENL', name: 'Entry League FIS Race', level: 4, min_penalty: 60.0, max_penalty: 999.0, adder_2027: 8.0, min: 60.0, max: 999.0, fis_points_race: true },
};

export const DEFAULT_CATEGORIES: Record<string, CategoryParams> = Object.fromEntries(
  Object.entries(BASE_CATEGORIES).map(([code, params]) => [
    code,
    {
      ...params,
      adder: params.adder_2027,
    },
  ])
);

export const FIS_POINTS_CATEGORIES = new Set<string>([
  'OWG',
  'WSC',
  'WC',
  'COM',
  'WQUA',
  'WJC',
  'YOG',
  'NAC',
  'EC',
  'ECOM',
  'EQUA',
  'SAC',
  'ANC',
  'FEC',
  'COC',
  'UVS',
  'NC',
  'NJC',
  'AWG',
  'CISM',
  'CORP',
  'EYOF',
  'FIS',
  'FQUA',
  'NJR',
  'JUN',
  'UNI',
  'CHL',
  'CIT',
  'CITWC',
  'ENL',
]);

export const NON_FIS_POINTS_CATEGORIES = new Set<string>([
  'CHI',
  'CHILDREN',
  'U16',
  'U14',
  'U12',
  'U10',
  'U8',
  'K1',
  'K2',
  'MAS',
  'FMC',
  'MASTER',
  'MASTERS',
  'FISI',
  'NAT',
  'USSA',
  'USSS',
  'ACA',
  'OPEN',
  'NASTAR',
  'CLUB',
  'REC',
  'KIDS',
  'YOUTH',
  'YSL',
  'TRA',
  'EXI',
  'DAR',
  'PAR',
  'PARA',
  'WPAS',
  'NGP',
  'SPC',
]);

const SENTINEL_MIN_VALUE = 2_147_483_500;

function gcdBigInt(a: bigint, b: bigint): bigint {
  let x = a < B0 ? -a : a;
  let y = b < B0 ? -b : b;
  while (y !== B0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === B0 ? B1 : x;
}

export function normalizeRational(r: Rational): Rational {
  if (r.den === B0) {
    throw new Error('Division by zero in rational arithmetic');
  }
  const sign = r.den < B0 ? -B1 : B1;
  const num = r.num * sign;
  const den = r.den * sign;
  const g = gcdBigInt(num, den);
  return { num: num / g, den: den / g };
}

export function toRational(value: number | string | bigint | Rational): Rational {
  if (typeof value === 'object' && value !== null && 'num' in value && 'den' in value) {
    return normalizeRational(value);
  }
  if (typeof value === 'bigint') {
    return { num: value, den: B1 };
  }
  let str: string;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(`Non-finite numeric value: ${value}`);
    }
    str = value.toString();
  } else {
    str = String(value).trim().replace(',', '.');
  }

  if (!str) {
    throw new Error('Empty decimal value');
  }

  const match = str.match(/^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/);
  if (!match) {
    throw new Error(`Invalid decimal value: ${value}`);
  }

  const neg = match[1] === '-';
  const intPart = match[2];
  const fracPart = match[3] || '';
  const exp = match[4] ? Number.parseInt(match[4], 10) : 0;

  let digits = BigInt(intPart + fracPart);
  if (neg) digits = -digits;

  const shift = exp - fracPart.length;
  if (shift >= 0) {
    return { num: digits * pow10BigInt(shift), den: B1 };
  }
  return normalizeRational({ num: digits, den: pow10BigInt(-shift) });
}

/**
 * Divide `numer / denom` using exact integer ROUND_HALF_UP (away from zero on ties).
 */
export function divHalfUp(numer: bigint, denom: bigint): bigint {
  if (denom <= B0) {
    throw new Error('Denominator must be positive');
  }
  if (numer >= B0) {
    return (numer * B2 + denom) / (B2 * denom);
  }
  return -(((-numer) * B2 + denom) / (B2 * denom));
}

export function roundHalfUp(
  value: number | string | bigint | Rational,
  decimals = 2
): number {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 12) {
    throw new Error(`Unsupported decimal precision: ${decimals}`);
  }
  const r = toRational(value);
  const scale = pow10BigInt(decimals);
  const roundedInt = divHalfUp(r.num * scale, r.den);
  const sign = roundedInt < B0 ? '-' : '';
  const abs = roundedInt < B0 ? -roundedInt : roundedInt;
  if (decimals === 0) {
    return Number(`${sign}${abs.toString()}`);
  }
  const padded = abs.toString().padStart(decimals + 1, '0');
  const head = padded.slice(0, -decimals);
  const tail = padded.slice(-decimals);
  return Number(`${sign}${head}.${tail}`);
}

export function roundHalfUpString(
  value: number | string | bigint | Rational,
  decimals = 2
): string {
  const num = roundHalfUp(value, decimals);
  return num.toFixed(decimals);
}

export function toCents(value: number | string | bigint | Rational): bigint {
  const r = toRational(value);
  return divHalfUp(r.num * B100, r.den);
}

export function centsToNum(cents: bigint): number {
  const sign = cents < B0 ? '-' : '';
  const abs = cents < B0 ? -cents : cents;
  const padded = abs.toString().padStart(3, '0');
  return Number(`${sign}${padded.slice(0, -2)}.${padded.slice(-2)}`);
}

function foldAsciiUpper(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

export function normalizeDiscipline(raw?: string | null): DisciplineCode | null {
  if (!raw) return null;
  const upper = foldAsciiUpper(raw);
  if (!upper) return null;

  if (
    upper === 'GS' ||
    upper === 'GSL' ||
    upper === 'PGS' ||
    upper.includes('GIANT SLALOM') ||
    upper.includes('SLALOM GEANT') ||
    upper.includes('GEANT')
  ) {
    return 'GS';
  }
  if (
    upper === 'SG' ||
    upper === 'SUPERG' ||
    upper.includes('SUPER-G') ||
    upper.includes('SUPER G')
  ) {
    return 'SG';
  }
  if (
    upper === 'DH' ||
    upper === 'DHT' ||
    upper.includes('DOWNHILL') ||
    upper.includes('DESCENTE')
  ) {
    return 'DH';
  }
  if (
    upper === 'AC' ||
    upper === 'SC' ||
    upper === 'KB' ||
    upper === 'K' ||
    upper.includes('COMBINED') ||
    upper.includes('COMBINE')
  ) {
    return 'AC';
  }
  if (
    upper === 'SL' ||
    upper === 'PSL' ||
    upper.includes('SLALOM')
  ) {
    return 'SL';
  }
  return null;
}

export function normalizeCategory(raw?: string | null): string | null {
  if (!raw) return null;
  const upper = foldAsciiUpper(raw).replace(/[._]/g, ' ').replace(/\s+/g, ' ');
  if (!upper) return null;

  if (upper === 'CITWC' || upper.includes('CITIZEN WORLD CUP')) return 'CITWC';
  if (upper === 'EQUA' || upper.includes('EUROPA CUP QUAL')) return 'EQUA';
  if (upper === 'OWG' || upper === 'OL' || upper.includes('OLYMPIC WINTER')) return 'OWG';
  if (upper === 'WSC' || upper.includes('WORLD SKI CHAMP')) return 'WSC';
  if (upper === 'WC' || upper.includes('WORLD CUP')) return 'WC';
  if (upper === 'WJC' || upper.includes('WORLD JUNIOR')) return 'WJC';
  if (upper === 'YOG' || upper.includes('YOUTH OLYMPIC')) return 'YOG';
  if (upper === 'NAC' || upper.includes('NOR-AM') || upper.includes('NORAM') || upper.includes('NOR AM')) return 'NAC';
  if (upper === 'EC' || upper.includes('EUROPA')) return 'EC';
  if (upper === 'SAC' || upper.includes('SOUTH AMERICAN')) return 'SAC';
  if (upper === 'ANC' || upper.includes('AUSTRALIA NEW ZEALAND')) return 'ANC';
  if (upper === 'FEC' || upper.includes('FAR EAST')) return 'FEC';
  if (upper === 'COC' || upper.includes('CONTINENTAL')) return 'COC';
  if (upper === 'NJC' || upper.includes('NATIONAL JUNIOR CHAMP')) return 'NJC';
  if (upper === 'NC' || upper.includes('NATIONAL CHAMP') || upper === 'NAT CH') return 'NC';
  if (upper === 'NJR' || upper.includes('NATIONAL JUNIOR')) return 'NJR';
  if (upper === 'JUN' || upper === 'JUNIOR') return 'JUN';
  if (upper === 'UNI' || upper.includes('UNIVERSIT') || upper === 'NCAA' || upper === 'USCSA') return 'UNI';
  if (upper === 'CHL' || upper.includes('CHALLENGE LEAGUE')) return 'CHL';
  if (upper === 'CIT' || upper.includes('CITIZEN')) return 'CIT';
  if (upper === 'ENL' || upper.includes('ENTRY LEAGUE') || upper === 'ENTRY') return 'ENL';
  if (upper === 'CORP') return 'CORP';
  if (upper === 'FIS') return 'FIS';
  if (upper === 'NASTAR') return 'NASTAR';
  if (upper === 'MASTERS' || upper === 'MAS' || upper.includes('MASTER')) return 'MAS';
  if (upper === 'CLUB') return 'CLUB';
  if (upper === 'PARA' || upper === 'SPC') return upper;
  if (upper === 'TRA' || upper === 'TRAINING') return 'TRA';
  if (upper === 'CHI' || upper === 'CHIL' || upper === 'CHILD' || upper === 'CHILDREN' || upper.includes('CHILDREN')) {
    return 'CHI';
  }
  if (upper === 'YOUTH' || upper.includes('YOUTH')) return 'YOUTH';
  if (/^(?:U1[0246]|U8|K1|K2)$/.test(upper)) return upper;

  return upper.split(' ')[0] || null;
}

export function inferCategoryFromRaceText(text?: string | null): string | null {
  if (!text) return null;
  const upper = foldAsciiUpper(text);
  if (!upper) return null;

  if (/\bCITWC\b|CITIZEN WORLD CUP/.test(upper)) return 'CITWC';
  if (/\bEQUA\b|EUROPA CUP QUAL(?:IFICATION)?/.test(upper)) return 'EQUA';
  if (/\bOWG\b|OLYMPIC WINTER/.test(upper)) return 'OWG';
  if (/\bWSC\b|WORLD SKI CHAMPIONSHIP/.test(upper)) return 'WSC';
  if (/\bWC\b|WORLD CUP/.test(upper)) return 'WC';
  if (/\bWJC\b|WORLD JUNIOR/.test(upper)) return 'WJC';
  if (/\bYOG\b|YOUTH OLYMPIC/.test(upper)) return 'YOG';
  if (/\bNAC\b|NOR[- ]?AM/.test(upper)) return 'NAC';
  if (/\bEC\b|EUROPA CUP/.test(upper)) return 'EC';
  if (/\bSAC\b|SOUTH AMERICAN CUP/.test(upper)) return 'SAC';
  if (/\bANC\b|AUSTRALIA NEW ZEALAND/.test(upper)) return 'ANC';
  if (/\bFEC\b|FAR EAST CUP/.test(upper)) return 'FEC';
  if (/\bCOC\b|CONTINENTAL CUP/.test(upper)) return 'COC';
  if (/\bNASTAR\b/.test(upper)) return 'NASTAR';
  if (/\bU16\b/.test(upper)) return 'U16';
  if (/\bU14\b/.test(upper)) return 'U14';
  if (/\bK1\b/.test(upper)) return 'K1';
  if (/\bK2\b/.test(upper)) return 'K2';
  if (/\bYOUTH\b/.test(upper)) return 'YOUTH';
  if (/\bU12\b|\bU10\b|\bU8\b|\bCHILDREN\b|\bCHILD\b|\bCHIL\b|\bCHI\b/.test(upper)) return 'CHI';
  if (/\bMASTERS?\b|\bMAS\b/.test(upper)) return 'MAS';
  if (/\bCLUB RACE\b|\bMUNICIPAL\b|\bRECREATIONAL\b/.test(upper)) return 'CLUB';
  if (/\bPARA\b/.test(upper)) return 'PARA';
  if (/\bTRAINING\b|\bDH TRAINING\b/.test(upper)) return 'TRA';
  if (/\bNJC\b|NATIONAL JUNIOR CHAMPIONSHIP/.test(upper)) return 'NJC';
  if (/\bNC\b|NATIONAL CHAMPIONSHIP/.test(upper)) return 'NC';
  if (/\bNJR\b|NATIONAL JUNIOR RACE/.test(upper)) return 'NJR';
  if (/\bUNI\b|UNIVERSIT|\bNCAA\b|\bUSCSA\b/.test(upper)) return 'UNI';
  if (/\bCHL\b|CHALLENGE LEAGUE/.test(upper)) return 'CHL';
  if (/\bCIT\b|CITIZEN/.test(upper)) return 'CIT';
  if (/\bENL\b|ENTRY LEAGUE/.test(upper)) return 'ENL';
  if (/\bFIS\b/.test(upper)) return 'FIS';
  return null;
}

const NON_FIS_YOUTH_RE =
  /\b(?:u-?(?:16|15|14|13|12|11|10|9|8|7|6)|under[- ]?(?:16|15|14|13|12|11|10|8)|children(?:'?s)?|kinder(?:\s*kombi)?|kombi|ysl|ragazzi|ragazze|allievi|allieve|cuccioli|super\s*baby|pulcini|benjamins?|minimes?|poussins?|microbs?|sch[üu]ler|parents?\s*[-/&]?\s*enfants?|whistler\s+cup)\b|\(\s*baby\s*\)|\bcat\.?\s*baby\b|\bbaby\s+(?:sprint|cup|sl|gs|m|f|u\d+)\b/i;
const NON_FIS_MASTERS_RE = /\b(?:masters?|fmc)\b/i;
const NON_FIS_PARA_RE = /\b(?:para(?:lympic|[- ]?alpine)?|wpas|ipc|adaptive|disabled\s+athletes?)\b/i;
const NON_FIS_MISC_RE =
  /\b(?:official\s+training|(?:dh|downhill|sg|super[- ]?g)\s+training|training\s+run|exhibition|non[- ]?scored|high\s*school|middle\s*school|varsity|junior\s*varsity|jv|nastar|fun\s*race|town\s*series|banked\s+slalom|amicale|snowboard\w*|sbx|pgs|psl|ski[- ]?cross|slopestyle|big\s*air|half\s*pipe|moguls?)\b/i;
const USSS_MASTERS_CODE_RE = /^M\d{3,}$/i;
const USSS_PARA_CODE_RE = /^P\d{3,}$/i;

// CJP: "Championnat junior provincial", Quebec's U19+ provincial circuit.
// Scored with provincial points, shown with times & ranks only (no FIS points) unless it also carries a FIS code.
const CJP_RE = /\bcjp\b|\b(?:championnats?|circuit|coupe)\s+juniors?\s+provincia(?:l|le|ux)\b/i;

export const HUB_BLOCK_NOT_FIS = 'not_fis' as const;
export const HUB_BLOCK_NO_CODE = 'no_fis_code' as const;
export type HubBlockReason = typeof HUB_BLOCK_NOT_FIS | typeof HUB_BLOCK_NO_CODE;

export interface RaceCoverageInput {
  category?: string | null;
  fisCategory?: string | null;
  raceName?: string | null;
  name?: string | null;
  discipline?: string | null;
  gender?: string | null;
  fisCodex?: string | number | null;
  fisLiveCodex?: string | number | null;
  nationalCodex?: string | null;
  sourceType?: string | null;
  fisRaceId?: string | number | null;
  eventId?: string | number | null;
}

function hasValidFisId(input: RaceCoverageInput): boolean {
  const codexStr =
    input.fisCodex !== undefined && input.fisCodex !== null ? String(input.fisCodex).trim() : '';
  if (/^\d{3,6}$/.test(codexStr) && Number.parseInt(codexStr, 10) > 0) {
    return true;
  }
  const liveCodexStr =
    input.fisLiveCodex !== undefined && input.fisLiveCodex !== null
      ? String(input.fisLiveCodex).trim()
      : '';
  if (liveCodexStr.length > 0) {
    return true;
  }
  if (
    input.fisRaceId !== undefined &&
    input.fisRaceId !== null &&
    String(input.fisRaceId).trim() !== ''
  ) {
    return true;
  }
  return false;
}

/** True when the race is youth, masters, para, training, club, snowboard or fun racing, whatever its codes say. */
export function isExcludedRace(input: RaceCoverageInput): boolean {
  const src = foldAsciiUpper(input.sourceType ?? '');
  if (src === 'C2' || src === 'N') {
    return true;
  }

  const rawCat = String(input.category ?? input.fisCategory ?? '').trim().toUpperCase();
  const normCat = normalizeCategory(rawCat);
  if (
    (rawCat && NON_FIS_POINTS_CATEGORIES.has(rawCat)) ||
    (normCat && NON_FIS_POINTS_CATEGORIES.has(normCat))
  ) {
    return true;
  }

  const raceName = String(input.raceName ?? input.name ?? '');
  const discipline = String(input.discipline ?? '');
  const gender = String(input.gender ?? '');
  const natCodex = String(input.nationalCodex ?? '').trim().toUpperCase();
  const text = `${raceName} ${discipline}`;

  const inferred = inferCategoryFromRaceText(raceName);
  if (inferred && NON_FIS_POINTS_CATEGORIES.has(inferred)) {
    return true;
  }

  if (NON_FIS_YOUTH_RE.test(text) || NON_FIS_YOUTH_RE.test(gender)) return true;
  if (NON_FIS_MASTERS_RE.test(text) || NON_FIS_MASTERS_RE.test(gender)) return true;
  if (NON_FIS_PARA_RE.test(text) || NON_FIS_PARA_RE.test(gender)) return true;
  if (natCodex && (USSS_MASTERS_CODE_RE.test(natCodex) || USSS_PARA_CODE_RE.test(natCodex))) {
    return true;
  }
  if (NON_FIS_MISC_RE.test(text) || discipline.toLowerCase().includes('training')) {
    return true;
  }
  return false;
}

export function isFisPointsRace(input: RaceCoverageInput): boolean {
  if (isExcludedRace(input)) {
    return false;
  }

  const src = foldAsciiUpper(input.sourceType ?? '');
  const hasFis = hasValidFisId(input);

  // Live-timing.com standard races (U / C) require an explicit FIS identifier
  if (src === 'U' || src === 'C') {
    if (!hasFis) return false;
    const rawCat = String(input.category ?? input.fisCategory ?? '').trim().toUpperCase();
    const normCat = normalizeCategory(rawCat);
    if (rawCat) {
      return FIS_POINTS_CATEGORIES.has(rawCat) || Boolean(normCat && FIS_POINTS_CATEGORIES.has(normCat));
    }
    return true;
  }

  if (src === 'F' || src === 'FIS' || src === 'FIS_LIVE' || src === 'FIS_CALENDAR') {
    const rawCat = String(input.category ?? input.fisCategory ?? '').trim().toUpperCase();
    const normCat = normalizeCategory(rawCat);
    if (rawCat) {
      return FIS_POINTS_CATEGORIES.has(rawCat) || Boolean(normCat && FIS_POINTS_CATEGORIES.has(normCat));
    }
    return hasFis || Boolean(input.eventId) || src === 'FIS_LIVE' || src === 'FIS' || src === 'F';
  }

  const rawCat = String(input.category ?? input.fisCategory ?? '').trim().toUpperCase();
  const normCat = normalizeCategory(rawCat);
  if (normCat && FIS_POINTS_CATEGORIES.has(normCat)) {
    return true;
  }

  const inferred = inferCategoryFromRaceText(input.raceName ?? input.name);
  if (inferred && FIS_POINTS_CATEGORIES.has(inferred)) {
    return true;
  }

  return hasFis;
}

/** True for a Championnat junior provincial (CJP) race on live-timing.com / ACA Live. */
export function isCjpRace(input: RaceCoverageInput): boolean {
  const src = foldAsciiUpper(input.sourceType ?? 'U') || 'U';
  if (src !== 'U' && src !== 'C' && src !== 'ACA_LIVE') {
    return false;
  }
  const raceName = String(input.raceName ?? input.name ?? '');
  return CJP_RE.test(raceName) && !isExcludedRace(input);
}

/** The site covers FIS races and CJP only. Anything else is neither listed, opened nor stored. */
export function isHubRace(input: RaceCoverageInput): boolean {
  return isFisPointsRace(input) || isCjpRace(input);
}

/** Null when the race may be shown, else why not. */
export function hubRaceBlockReason(input: RaceCoverageInput): HubBlockReason | null {
  if (isHubRace(input)) return null;
  if (isExcludedRace(input) || hasValidFisId(input)) return HUB_BLOCK_NOT_FIS;
  return HUB_BLOCK_NO_CODE;
}

export function getDisciplineParams(discipline: string): DisciplineParams {
  const code = normalizeDiscipline(discipline);
  if (!code) {
    throw new Error(`Unknown discipline: ${discipline}`);
  }
  return DEFAULT_DISCIPLINES[code];
}

export function getCategoryParams(
  category?: string | null,
  season: number = DEFAULT_HEADER.season
): CategoryParams {
  const norm = normalizeCategory(category) || 'FIS';
  const base = BASE_CATEGORIES[norm] || BASE_CATEGORIES.FIS;
  const adder = season >= DEFAULT_HEADER.adder_effective_season ? base.adder_2027 : 0.0;
  return {
    ...base,
    adder,
  };
}

export function parseTimeToMs(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input <= 0 || input >= SENTINEL_MIN_VALUE) {
      return null;
    }
    return Math.round(input * 1000);
  }

  const raw = String(input).trim().replace(',', '.');
  if (!raw) return null;

  const upper = raw.toUpperCase();
  if (/^(DNS|DNF|DSQ|DQ|DNQ|NPS|DNP|ABS|ON COURSE)/.test(upper)) {
    return null;
  }

  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    const val = Number(raw);
    if (!Number.isFinite(val) || val <= 0 || val >= SENTINEL_MIN_VALUE) {
      return null;
    }
    const [secStr, fracStr = ''] = raw.split('.');
    const msFrac = Number.parseInt(fracStr.padEnd(3, '0').slice(0, 3), 10);
    return Number.parseInt(secStr, 10) * 1000 + msFrac;
  }

  const parts = raw.split(':');
  if (parts.length === 2) {
    const [mStr, sFull] = parts;
    if (!/^\d+$/.test(mStr) || !/^\d+(?:\.\d+)?$/.test(sFull)) return null;
    const [sStr, fracStr = ''] = sFull.split('.');
    const mins = Number.parseInt(mStr, 10);
    const secs = Number.parseInt(sStr, 10);
    if (secs >= 60) return null;
    const msFrac = Number.parseInt(fracStr.padEnd(3, '0').slice(0, 3), 10);
    const total = (mins * 60 + secs) * 1000 + msFrac;
    return total > 0 ? total : null;
  }

  if (parts.length === 3) {
    const [hStr, mStr, sFull] = parts;
    if (!/^\d+$/.test(hStr) || !/^\d+$/.test(mStr) || !/^\d+(?:\.\d+)?$/.test(sFull)) return null;
    const [sStr, fracStr = ''] = sFull.split('.');
    const hours = Number.parseInt(hStr, 10);
    const mins = Number.parseInt(mStr, 10);
    const secs = Number.parseInt(sStr, 10);
    if (mins >= 60 || secs >= 60) return null;
    const msFrac = Number.parseInt(fracStr.padEnd(3, '0').slice(0, 3), 10);
    const total = ((hours * 60 + mins) * 60 + secs) * 1000 + msFrac;
    return total > 0 ? total : null;
  }

  return null;
}

export function formatMs(ms: number | null | undefined): string | null {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) {
    return null;
  }
  const sign = ms < 0 ? '-' : '';
  const totalCs = Math.round(Math.abs(ms) / 10);
  const cs = totalCs % 100;
  const totalS = Math.floor(totalCs / 100);
  const s = totalS % 60;
  const m = Math.floor(totalS / 60);
  if (m > 0) {
    return `${sign}${m}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
  }
  return `${sign}${s}.${String(cs).padStart(2, '0')}`;
}

export function computeRacePoints(
  racerTimeMs: number,
  leaderTimeMs: number,
  fValue: number
): number {
  if (!Number.isFinite(racerTimeMs) || racerTimeMs <= 0) {
    throw new Error('racerTimeMs must be positive');
  }
  if (!Number.isFinite(leaderTimeMs) || leaderTimeMs <= 0) {
    throw new Error('leaderTimeMs must be positive');
  }
  if (!Number.isFinite(fValue) || fValue <= 0) {
    throw new Error('fValue must be positive');
  }
  const diff = BigInt(Math.round(racerTimeMs) - Math.round(leaderTimeMs));
  const f = toRational(fValue);
  const leader = BigInt(Math.round(leaderTimeMs));
  const cents = divHalfUp(diff * f.num * B100, leader * f.den);
  return centsToNum(cents);
}

export interface PenaltyCompetitorInput {
  bib?: number | string | null;
  name?: string | null;
  nation?: string | null;
  status?: string | null;
  time_ms?: number | null;
  total_ms?: number | null;
  time_s?: number | null;
  time_display?: string | null;
  list_points?: number | null;
  fis_points?: number | null;
  race_points?: number | null;
}

export interface PenaltyCalculationInput {
  discipline: string;
  gender?: string;
  category?: string;
  season?: number;
  competitors?: PenaltyCompetitorInput[];
  finishers?: PenaltyCompetitorInput[];
  starters?: PenaltyCompetitorInput[];
  leader_time_ms?: number | null;
  leader_time_s?: number | null;
  sum_a?: number;
  sum_b?: number;
  sum_c?: number;
  is_live_in_progress?: boolean;
}

export interface PenaltyPoolEntry {
  bib: number | string | null;
  name: string;
  fis_points: number | null;
  race_points?: number | null;
  status?: string;
}

export interface PenaltyCompetitorResult {
  bib: number | string | null;
  name: string;
  status: string;
  time_ms: number | null;
  time_display: string | null;
  list_points: number | null;
  race_points: number | null;
  expected_fis_points: number | null;
}

export interface PenaltyCalculationResult {
  discipline: DisciplineCode;
  gender: string;
  category: string;
  season: number;
  f_value: number;
  max_points: number;
  leader_time_ms: number | null;
  leader_time_display: string | null;
  penalty: {
    status: 'OFFICIAL' | 'PROVISIONAL' | 'INSUFFICIENT_FINISHERS';
    provisional_calc: number | null;
    raw_calc: number | null;
    adder: number;
    z_value: number;
    applied_penalty: number | null;
    category_min: number;
    category_max: number;
    clamped: boolean;
    double_max_triggered: boolean;
    sum_a: number;
    sum_b: number;
    sum_c: number;
    a_pool: PenaltyPoolEntry[];
    b_pool: PenaltyPoolEntry[];
    finishers_count: number;
    starters_count: number;
    fis_finishers_top10_count: number;
    fis_starters_count: number;
    confidence_note: string;
    threats: PenaltyPoolEntry[];
  };
  competitor_results: PenaltyCompetitorResult[];
  sum_a: number;
  sum_b: number;
  sum_c: number;
  raw: number | null;
  adder: number;
  applied: number | null;
  clamped: boolean;
  double_max_triggered: boolean;
  category_min: number;
  category_max: number;
}

function isStarterStatus(status: string): boolean {
  const st = status.toUpperCase();
  return st !== 'DNS' && st !== 'DNS1' && st !== 'NPS' && st !== 'ABS';
}

function isFinisherStatus(status: string): boolean {
  const st = status.toUpperCase();
  return st === 'QLF' || st === 'FIN' || st === 'OK';
}

function resolveTimeMs(row: PenaltyCompetitorInput): number | null {
  if (typeof row.total_ms === 'number' && Number.isFinite(row.total_ms) && row.total_ms > 0) {
    return Math.round(row.total_ms);
  }
  if (typeof row.time_ms === 'number' && Number.isFinite(row.time_ms) && row.time_ms > 0) {
    return Math.round(row.time_ms);
  }
  if (typeof row.time_s === 'number' && Number.isFinite(row.time_s) && row.time_s > 0) {
    return Math.round(row.time_s * 1000);
  }
  if (typeof row.time_display === 'string') {
    return parseTimeToMs(row.time_display);
  }
  return null;
}

function resolveListPoints(row: PenaltyCompetitorInput): number | null {
  const raw = row.list_points ?? row.fis_points ?? null;
  if (raw === null || raw === undefined) return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0 || num >= 999) {
    return null;
  }
  return num;
}

interface NormalizedRowItem {
  idx: number;
  bib: number | string | null;
  name: string;
  status: string;
  timeMs: number | null;
  listPts: number | null;
  racePtsOverride: number | null;
}

export function calculatePenalty(input: PenaltyCalculationInput): PenaltyCalculationResult {
  const discMeta = getDisciplineParams(input.discipline);
  const season = Number.isFinite(Number(input.season))
    ? Number(input.season)
    : DEFAULT_HEADER.season;
  const catMeta = getCategoryParams(input.category, season);
  const gender = (input.gender || 'M').toUpperCase();
  const adderCents = toCents(catMeta.adder);
  const maxCents = toCents(discMeta.max_points);
  const doubleMaxCents = toCents(discMeta.double_max);

  let sumACents = B0;
  let sumBCents = B0;
  let sumCCents = B0;
  let doubleMaxTriggered = false;
  let leaderMs: number | null = null;
  let finishersCount = 5;
  let startersCount = 5;
  let fisFinishersTop10 = 5;
  let fisStartersCount = 5;
  let aPool: PenaltyPoolEntry[] = [];
  let bPool: PenaltyPoolEntry[] = [];
  let competitorResults: PenaltyCompetitorResult[] = [];

  const hasCompetitors = Array.isArray(input.competitors);
  const hasFinishers = Array.isArray(input.finishers);

  if (hasCompetitors || hasFinishers) {
    const normalizedCompRows: NormalizedRowItem[] = hasCompetitors
      ? input.competitors!.map((c, idx) => {
          const status = String(c.status || 'QLF').toUpperCase();
          return {
            idx,
            bib: c.bib ?? idx + 1,
            name: c.name || `Bib ${c.bib ?? idx + 1}`,
            status,
            timeMs: resolveTimeMs(c),
            listPts: resolveListPoints(c),
            racePtsOverride: c.race_points ?? null,
          };
        })
      : [];

    const rawFinishers: NormalizedRowItem[] = hasCompetitors
      ? normalizedCompRows
          .filter((r) => isFinisherStatus(r.status) && r.timeMs !== null && r.timeMs > 0)
          .sort((a, b) => a.timeMs! - b.timeMs!)
      : input.finishers!.map((f, idx) => ({
          idx,
          bib: f.bib ?? idx + 1,
          name: f.name || `Bib ${f.bib ?? idx + 1}`,
          status: String(f.status || 'QLF').toUpperCase(),
          timeMs: resolveTimeMs(f),
          listPts: resolveListPoints(f),
          racePtsOverride: f.race_points ?? null,
        }));

    const rawStarters: NormalizedRowItem[] = hasCompetitors
      ? normalizedCompRows.filter((r) => isStarterStatus(r.status))
      : Array.isArray(input.starters) && input.starters.length > 0
      ? input.starters
          .map((s, idx) => ({
            idx,
            bib: s.bib ?? idx + 1,
            name: s.name || `Bib ${s.bib ?? idx + 1}`,
            status: String(s.status || 'QLF').toUpperCase(),
            timeMs: resolveTimeMs(s),
            listPts: resolveListPoints(s),
            racePtsOverride: s.race_points ?? null,
          }))
          .filter((s) => isStarterStatus(s.status))
      : rawFinishers;

    finishersCount = rawFinishers.length;
    startersCount = rawStarters.length;

    if (rawFinishers.length < 3) {
      return {
        discipline: discMeta.code,
        gender,
        category: catMeta.code,
        season,
        f_value: discMeta.f_value,
        max_points: discMeta.max_points,
        leader_time_ms: rawFinishers[0]?.timeMs ?? null,
        leader_time_display: formatMs(rawFinishers[0]?.timeMs ?? null),
        penalty: {
          status: 'INSUFFICIENT_FINISHERS',
          provisional_calc: null,
          raw_calc: null,
          adder: centsToNum(adderCents),
          z_value: 0.0,
          applied_penalty: null,
          category_min: catMeta.min_penalty,
          category_max: catMeta.max_penalty,
          clamped: false,
          double_max_triggered: false,
          sum_a: 0.0,
          sum_b: 0.0,
          sum_c: 0.0,
          a_pool: [],
          b_pool: [],
          finishers_count: finishersCount,
          starters_count: startersCount,
          fis_finishers_top10_count: 0,
          fis_starters_count: 0,
          confidence_note: 'Minimum 3 classified finishers required for FIS penalty',
          threats: [],
        },
        competitor_results: [],
        sum_a: 0.0,
        sum_b: 0.0,
        sum_c: 0.0,
        raw: null,
        adder: centsToNum(adderCents),
        applied: null,
        clamped: false,
        double_max_triggered: false,
        category_min: catMeta.min_penalty,
        category_max: catMeta.max_penalty,
      };
    }

    const derivedMinMs = rawFinishers
      .map((f) => f.timeMs)
      .filter((ms): ms is number => ms !== null && ms > 0);
    leaderMs =
      input.leader_time_ms && input.leader_time_ms > 0
        ? Math.round(input.leader_time_ms)
        : input.leader_time_s && input.leader_time_s > 0
        ? Math.round(input.leader_time_s * 1000)
        : derivedMinMs.length > 0
        ? Math.min(...derivedMinMs)
        : null;

    if (!leaderMs || leaderMs <= 0) {
      throw new Error('Invalid or missing leader_time_ms for finishers');
    }

    const parsedFinishers = rawFinishers.map((f) => {
      const lpCents = f.listPts !== null ? toCents(f.listPts) : null;
      const rpCents =
        f.racePtsOverride !== null && f.racePtsOverride !== undefined
          ? toCents(f.racePtsOverride)
          : f.timeMs !== null
          ? divHalfUp(
              BigInt(f.timeMs - leaderMs!) * BigInt(discMeta.f_value) * B100,
              BigInt(leaderMs!)
            )
          : B0;
      const hasFisPts = lpCents !== null && lpCents < B99900;
      const effCents = lpCents !== null && lpCents < maxCents ? lpCents : maxCents;
      return {
        ...f,
        hasFisPts,
        effCents,
        rpCents,
      };
    });

    const top10Slice = parsedFinishers.slice(0, 10);
    fisFinishersTop10 = top10Slice.filter((f) => f.hasFisPts).length;
    if (fisFinishersTop10 < 3) {
      doubleMaxTriggered = true;
    }

    const paddedTop10 = [...top10Slice];
    while (paddedTop10.length < 5) {
      paddedTop10.push({
        idx: 999 + paddedTop10.length,
        bib: null,
        name: 'Virtual Max Points',
        status: 'QLF',
        timeMs: null,
        listPts: discMeta.max_points,
        racePtsOverride: 0,
        hasFisPts: false,
        effCents: maxCents,
        rpCents: B0,
      });
    }

    // Art. 4.4.6 tie-break: equal FIS points -> higher race_points selected
    paddedTop10.sort((a, b) => {
      if (a.effCents !== b.effCents) return a.effCents < b.effCents ? -1 : 1;
      if (b.rpCents !== a.rpCents) return b.rpCents > a.rpCents ? 1 : -1;
      return a.idx - b.idx;
    });

    const selectedA = paddedTop10.slice(0, 5);
    sumACents = selectedA.reduce((acc, row) => acc + row.effCents, B0);
    sumCCents = selectedA.reduce((acc, row) => acc + row.rpCents, B0);
    aPool = selectedA.map((row) => ({
      bib: row.bib,
      name: row.name,
      fis_points: centsToNum(row.effCents),
      race_points: centsToNum(row.rpCents),
    }));

    const parsedStarters = rawStarters.map((s) => {
      const lpCents = s.listPts !== null ? toCents(s.listPts) : null;
      const hasFisPts = lpCents !== null && lpCents < B99900;
      const effCents = lpCents !== null && lpCents < maxCents ? lpCents : maxCents;
      return {
        ...s,
        hasFisPts,
        effCents,
      };
    });

    fisStartersCount = parsedStarters.filter((s) => s.hasFisPts).length;
    if (fisStartersCount < 3) {
      doubleMaxTriggered = true;
    }

    const paddedStarters = [...parsedStarters];
    while (paddedStarters.length < 5) {
      paddedStarters.push({
        idx: 999 + paddedStarters.length,
        bib: null,
        name: 'Virtual Max Points',
        status: 'QLF',
        timeMs: null,
        listPts: discMeta.max_points,
        racePtsOverride: null,
        hasFisPts: false,
        effCents: maxCents,
      });
    }

    paddedStarters.sort((a, b) => {
      if (a.effCents !== b.effCents) return a.effCents < b.effCents ? -1 : 1;
      return a.idx - b.idx;
    });

    const selectedB = paddedStarters.slice(0, 5);
    sumBCents = selectedB.reduce((acc, row) => acc + row.effCents, B0);
    bPool = selectedB.map((row) => ({
      bib: row.bib,
      name: row.name,
      fis_points: centsToNum(row.effCents),
      status: row.status,
    }));

    const numerPre = sumACents + sumBCents - sumCCents;
    const rawPreCents = divHalfUp(numerPre, B10);
    const minPreCents = toCents(catMeta.min_penalty);
    const maxPreCents = toCents(catMeta.max_penalty);

    let appliedPreCents: bigint;
    if (doubleMaxTriggered) {
      appliedPreCents = doubleMaxCents;
    } else if (catMeta.max_penalty === 0) {
      appliedPreCents = B0;
    } else {
      appliedPreCents = rawPreCents + adderCents;
      if (appliedPreCents < minPreCents) appliedPreCents = minPreCents;
      else if (appliedPreCents > maxPreCents) appliedPreCents = maxPreCents;
    }

    competitorResults = parsedFinishers.map((f) => ({
      bib: f.bib,
      name: f.name,
      status: f.status,
      time_ms: f.timeMs,
      time_display: formatMs(f.timeMs),
      list_points: f.listPts,
      race_points: centsToNum(f.rpCents),
      expected_fis_points: centsToNum(f.rpCents + appliedPreCents),
    }));
  } else if (
    input.sum_a !== undefined &&
    input.sum_b !== undefined &&
    input.sum_c !== undefined
  ) {
    sumACents = toCents(input.sum_a);
    sumBCents = toCents(input.sum_b);
    sumCCents = toCents(input.sum_c);
  } else {
    throw new Error('Provide competitors, finishers, or sum_a/sum_b/sum_c');
  }

  const numer = sumACents + sumBCents - sumCCents;
  const rawCents = divHalfUp(numer, B10);

  const minCents = toCents(catMeta.min_penalty);
  const maxCatCents = toCents(catMeta.max_penalty);
  let appliedCents: bigint;
  let clamped = false;

  if (doubleMaxTriggered) {
    appliedCents = doubleMaxCents;
  } else if (catMeta.max_penalty === 0) {
    appliedCents = B0;
  } else {
    appliedCents = rawCents + adderCents;
    if (appliedCents < minCents) {
      appliedCents = minCents;
      clamped = true;
    } else if (appliedCents > maxCatCents) {
      appliedCents = maxCatCents;
      clamped = true;
    }
  }

  const penaltyObj = {
    status: input.is_live_in_progress ? ('PROVISIONAL' as const) : ('OFFICIAL' as const),
    provisional_calc: centsToNum(appliedCents),
    raw_calc: centsToNum(rawCents),
    adder: centsToNum(adderCents),
    z_value: 0.0,
    applied_penalty: centsToNum(appliedCents),
    category_min: catMeta.min_penalty,
    category_max: catMeta.max_penalty,
    clamped,
    double_max_triggered: doubleMaxTriggered,
    sum_a: centsToNum(sumACents),
    sum_b: centsToNum(sumBCents),
    sum_c: centsToNum(sumCCents),
    a_pool: aPool,
    b_pool: bPool,
    finishers_count: finishersCount,
    starters_count: startersCount,
    fis_finishers_top10_count: fisFinishersTop10,
    fis_starters_count: fisStartersCount,
    confidence_note: doubleMaxTriggered
      ? '2xMax floor triggered (<3 FIS holders)'
      : input.is_live_in_progress
      ? `${finishersCount} finishers / ${startersCount} starters (provisional)`
      : 'Official penalty calculated',
    threats: [],
  };

  return {
    discipline: discMeta.code,
    gender,
    category: catMeta.code,
    season,
    f_value: discMeta.f_value,
    max_points: discMeta.max_points,
    leader_time_ms: leaderMs,
    leader_time_display: formatMs(leaderMs),
    penalty: penaltyObj,
    competitor_results: competitorResults,
    sum_a: penaltyObj.sum_a,
    sum_b: penaltyObj.sum_b,
    sum_c: penaltyObj.sum_c,
    raw: penaltyObj.raw_calc,
    adder: penaltyObj.adder,
    applied: penaltyObj.applied_penalty,
    clamped,
    double_max_triggered: doubleMaxTriggered,
    category_min: catMeta.min_penalty,
    category_max: catMeta.max_penalty,
  };
}

export interface TargetTimeInput {
  discipline: string;
  leader_time_ms?: number | null;
  leader_time_s?: number | null;
  penalty: number;
  target_fis_points: number;
  run1_ms?: number | null;
  run1_s?: number | null;
}

export interface TargetTimeResult {
  discipline: DisciplineCode;
  f_value: number;
  leader_time_ms: number;
  leader_time_display: string | null;
  penalty: number;
  target_fis_points: number;
  target_race_points: number;
  p_target: number;
  achievable: boolean;
  target_time_ms: number | null;
  t_target_ms: number | null;
  target_time_seconds: number | null;
  t_target_s: number | null;
  target_time_display: string | null;
  t_target_formatted: string | null;
  diff_behind_leader_ms: number | null;
  diff_behind_leader_display: string | null;
  diff_behind_leader_s: number | null;
  run1_ms: number | null;
  run2_needed_ms: number | null;
  run2_needed_seconds: number | null;
  run2_needed_display: string | null;
  run2_needed_formatted: string | null;
}

export function calculateTargetTime(input: TargetTimeInput): TargetTimeResult {
  const discMeta = getDisciplineParams(input.discipline);
  const leaderMs =
    input.leader_time_ms !== undefined && input.leader_time_ms !== null
      ? Math.round(Number(input.leader_time_ms))
      : input.leader_time_s !== undefined && input.leader_time_s !== null
      ? Math.round(Number(input.leader_time_s) * 1000)
      : NaN;

  if (!Number.isFinite(leaderMs) || leaderMs <= 0) {
    throw new Error('leader_time_ms must be > 0');
  }

  const penaltyCents = toCents(input.penalty ?? 0);
  const targetCents = toCents(input.target_fis_points);
  if (penaltyCents < B0 || targetCents < B0) {
    throw new Error('target_fis_points and penalty must be >= 0');
  }

  const run1Ms =
    input.run1_ms !== undefined && input.run1_ms !== null
      ? Math.round(Number(input.run1_ms))
      : input.run1_s !== undefined && input.run1_s !== null
      ? Math.round(Number(input.run1_s) * 1000)
      : null;

  const pTargetCents = targetCents - penaltyCents;
  if (pTargetCents < B0) {
    return {
      discipline: discMeta.code,
      f_value: discMeta.f_value,
      leader_time_ms: leaderMs,
      leader_time_display: formatMs(leaderMs),
      penalty: centsToNum(penaltyCents),
      target_fis_points: centsToNum(targetCents),
      target_race_points: centsToNum(pTargetCents),
      p_target: centsToNum(pTargetCents),
      achievable: false,
      target_time_ms: null,
      t_target_ms: null,
      target_time_seconds: null,
      t_target_s: null,
      target_time_display: null,
      t_target_formatted: null,
      diff_behind_leader_ms: null,
      diff_behind_leader_display: null,
      diff_behind_leader_s: null,
      run1_ms: run1Ms,
      run2_needed_ms: null,
      run2_needed_seconds: null,
      run2_needed_display: null,
      run2_needed_formatted: null,
    };
  }

  const F = BigInt(discMeta.f_value);
  const tTargetCs = divHalfUp(BigInt(leaderMs) * (B100 * F + pTargetCents), B1000 * F);
  const tTargetMs = Number(tTargetCs) * 10;
  const diffMs = tTargetMs - leaderMs;

  let run2NeededMs: number | null = null;
  let run2NeededSeconds: number | null = null;
  let run2NeededFormatted: string | null = null;

  if (run1Ms !== null && Number.isFinite(run1Ms) && run1Ms > 0) {
    run2NeededMs = tTargetMs - run1Ms;
    run2NeededSeconds = roundHalfUp(run2NeededMs / 1000, 2);
    run2NeededFormatted = formatMs(run2NeededMs);
  }

  return {
    discipline: discMeta.code,
    f_value: discMeta.f_value,
    leader_time_ms: leaderMs,
    leader_time_display: formatMs(leaderMs),
    penalty: centsToNum(penaltyCents),
    target_fis_points: centsToNum(targetCents),
    target_race_points: centsToNum(pTargetCents),
    p_target: centsToNum(pTargetCents),
    achievable: true,
    target_time_ms: tTargetMs,
    t_target_ms: tTargetMs,
    target_time_seconds: centsToNum(tTargetCs),
    t_target_s: centsToNum(tTargetCs),
    target_time_display: formatMs(tTargetMs),
    t_target_formatted: formatMs(tTargetMs),
    diff_behind_leader_ms: diffMs,
    diff_behind_leader_display: `+${(diffMs / 1000).toFixed(2)}s`,
    diff_behind_leader_s: roundHalfUp(diffMs / 1000, 2),
    run1_ms: run1Ms,
    run2_needed_ms: run2NeededMs,
    run2_needed_seconds: run2NeededSeconds,
    run2_needed_display: run2NeededFormatted,
    run2_needed_formatted: run2NeededFormatted,
  };
}

export interface ListSimInput {
  discipline: string;
  season?: number;
  results: number[];
  current_list_points?: number | null;
  base_list_points?: number | null;
  has_base_points?: boolean;
}

export interface ListSimResult {
  discipline: DisciplineCode;
  season: number;
  counting_slots: number;
  slots_required: number;
  results_used: number[];
  counting_results: number[];
  raw_average: number;
  multiplier: number;
  penalty_multiplier: number;
  penalty_flag: '' | '+' | '^' | '*';
  penalty_note: string;
  base_points_held: boolean;
  simulated_points: number;
  current_list_points: number | null;
  delta_vs_current: number | null;
}

export function simulateNextList(input: ListSimInput): ListSimResult {
  const discMeta = getDisciplineParams(input.discipline);
  const season = Number.isFinite(Number(input.season))
    ? Number(input.season)
    : DEFAULT_HEADER.season;
  const rawResults = Array.isArray(input.results) ? input.results : [];
  if (rawResults.length === 0) {
    throw new Error('At least 1 result required');
  }

  const isTech = discMeta.code === 'SL' || discMeta.code === 'GS';
  const slotsRequired =
    season >= DEFAULT_HEADER.tech_best_of_3_season && isTech ? 3 : 2;

  const sortedCents = rawResults
    .map((r) => {
      const c = toCents(r);
      if (c < B0) throw new Error('Result points must be non-negative');
      return c;
    })
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const counting = sortedCents.slice(0, slotsRequired);
  const n = counting.length;
  const missing = slotsRequired - n;
  const sumCents = counting.reduce((acc, c) => acc + c, B0);
  const rawAvgCents = divHalfUp(sumCents, BigInt(n));

  const parsePts = (label: string, raw: number | null | undefined): bigint | null => {
    if (raw === undefined || raw === null) return null;
    const c = toCents(raw);
    if (c < B0) throw new Error(`${label} cannot be negative`);
    return c;
  };

  const curCents = parsePts('current_list_points', input.current_list_points);
  const hasBase = input.has_base_points !== false;
  let baseCents = parsePts('base_list_points', input.base_list_points);
  if (baseCents === null && hasBase) {
    baseCents = curCents;
  }

  const held = baseCents !== null && (missing > 0 || rawAvgCents >= baseCents);

  let multPct = B100;
  let penaltyFlag: '' | '+' | '^' | '*' = '';
  let simCents: bigint;
  let penaltyNote: string;

  if (held && baseCents !== null) {
    simCents = baseCents;
    penaltyFlag = '*';
    penaltyNote =
      missing > 0
        ? `Base points stay until ${slotsRequired} results are in (${n}/${slotsRequired} for ${discMeta.code} ${season}).`
        : `Base points stay: they are better than the ${slotsRequired}-result average.`;
  } else if (missing === 0) {
    simCents = rawAvgCents;
    penaltyFlag = '';
    penaltyNote = `Full ${slotsRequired}-result average (${discMeta.code}, season ${season}).`;
  } else if (missing === 1) {
    multPct = B120;
    simCents = divHalfUp(sumCents * multPct, BigInt(n) * B100);
    penaltyFlag = slotsRequired === 3 ? '^' : '+';
    penaltyNote = `No base points: +20% for one missing result (${n}/${slotsRequired} for ${discMeta.code} ${season}).`;
  } else {
    multPct = B144;
    simCents = divHalfUp(sumCents * multPct, BigInt(n) * B100);
    penaltyFlag = '+';
    penaltyNote = `No base points: +44% (x1.44) for two missing results (${n}/${slotsRequired} for ${discMeta.code} ${season}).`;
  }

  const simulated = centsToNum(simCents);
  const multVal = Number((Number(multPct) / 100).toFixed(2));

  return {
    discipline: discMeta.code,
    season,
    counting_slots: slotsRequired,
    slots_required: slotsRequired,
    results_used: counting.map(centsToNum),
    counting_results: counting.map(centsToNum),
    raw_average: centsToNum(rawAvgCents),
    multiplier: multVal,
    penalty_multiplier: multVal,
    penalty_flag: penaltyFlag,
    penalty_note: penaltyNote,
    base_points_held: held,
    simulated_points: simulated,
    current_list_points: curCents !== null ? centsToNum(curCents) : null,
    delta_vs_current: curCents !== null ? centsToNum(simCents - curCents) : null,
  };
}

export interface StartListFloorStarterInput {
  bib: number;
  fis_code?: string | null;
  name?: string | null;
  nation?: string | null;
  list_points?: number | null;
  fis_points?: number | null;
}

export interface StartListFloorPoolEntry {
  bib: number | null;
  name: string;
  nation?: string;
  fis_code?: string | null;
  list_points_raw: number | null;
  list_points_capped: number;
  fis_points: number;
  is_padding?: boolean;
}

export interface StartListPenaltyFloorResult {
  discipline: DisciplineCode;
  category: string;
  season: number;
  f_value: number;
  max_points: number;
  double_max: number;
  sum_b: number;
  raw_floor: number;
  adder: number;
  z_value: number;
  penalty_floor: number;
  category_min: number;
  category_max: number;
  clamped: boolean;
  double_max_triggered: boolean;
  starters_count: number;
  fis_starters_count: number;
  b_pool: StartListFloorPoolEntry[];
}

export function calculateStartListPenaltyFloor(input: {
  discipline: string;
  category?: string | null;
  season?: number;
  starters: StartListFloorStarterInput[];
}): StartListPenaltyFloorResult {
  const discMeta = getDisciplineParams(input.discipline);
  const season = Number.isFinite(Number(input.season))
    ? Number(input.season)
    : DEFAULT_HEADER.season;
  const catMeta = getCategoryParams(input.category, season);
  const adderCents = toCents(catMeta.adder);
  const maxCents = toCents(discMeta.max_points);
  const doubleMaxCents = toCents(discMeta.double_max);
  const minCents = toCents(catMeta.min_penalty);
  const maxCatCents = toCents(catMeta.max_penalty);

  const starters = Array.isArray(input.starters) ? input.starters : [];
  const parsedStarters = starters.map((s, idx) => {
    const rawPts = s.list_points ?? s.fis_points ?? null;
    const numericPts =
      rawPts !== null && rawPts !== undefined && Number.isFinite(Number(rawPts))
        ? Number(rawPts)
        : null;
    const lpCents =
      numericPts !== null && numericPts >= 0 && numericPts < 999
        ? toCents(numericPts)
        : null;
    const hasFisPts = lpCents !== null && lpCents >= B0 && lpCents < B99900;
    const effCents = lpCents !== null && lpCents < maxCents ? lpCents : maxCents;
    return {
      idx,
      bib: s.bib ?? idx + 1,
      fis_code: s.fis_code ?? null,
      name: s.name || `Bib ${s.bib ?? idx + 1}`,
      nation: s.nation ?? undefined,
      rawCents: lpCents,
      effCents,
      hasFisPts,
      is_padding: false,
    };
  });

  const fisStartersCount = parsedStarters.filter((s) => s.hasFisPts).length;
  const doubleMaxTriggered = fisStartersCount < 3;

  const paddedStarters = [...parsedStarters];
  while (paddedStarters.length < 5) {
    paddedStarters.push({
      idx: 999 + paddedStarters.length,
      bib: 0,
      fis_code: null,
      name: 'Virtual Max Points',
      nation: undefined,
      rawCents: maxCents,
      effCents: maxCents,
      hasFisPts: false,
      is_padding: true,
    });
  }

  paddedStarters.sort((a, b) => {
    if (a.effCents !== b.effCents) return a.effCents < b.effCents ? -1 : 1;
    return a.idx - b.idx;
  });

  const selectedB = paddedStarters.slice(0, 5);
  const sumBCents = selectedB.reduce((acc, row) => acc + row.effCents, B0);
  const bPool: StartListFloorPoolEntry[] = selectedB.map((row) => {
    const cappedNum = centsToNum(row.effCents);
    return {
      bib: row.is_padding ? null : row.bib,
      name: row.name,
      nation: row.nation,
      fis_code: row.fis_code,
      list_points_raw: row.rawCents !== null ? centsToNum(row.rawCents) : null,
      list_points_capped: cappedNum,
      fis_points: cappedNum,
      is_padding: row.is_padding || undefined,
    };
  });

  // Theoretical minimum penalty floor: A = B and C = 0 => (2 * Sum B) / 10 + Z + Adder
  const rawFloorCents = divHalfUp(sumBCents * B2, B10);

  let penaltyFloorCents: bigint;
  let clamped = false;

  if (doubleMaxTriggered) {
    penaltyFloorCents = doubleMaxCents;
  } else if (catMeta.max_penalty === 0) {
    penaltyFloorCents = B0;
  } else {
    penaltyFloorCents = rawFloorCents + adderCents;
    if (penaltyFloorCents < minCents) {
      penaltyFloorCents = minCents;
      clamped = true;
    } else if (penaltyFloorCents > maxCatCents) {
      penaltyFloorCents = maxCatCents;
      clamped = true;
    }
  }

  return {
    discipline: discMeta.code,
    category: catMeta.code,
    season,
    f_value: discMeta.f_value,
    max_points: discMeta.max_points,
    double_max: discMeta.double_max,
    sum_b: centsToNum(sumBCents),
    raw_floor: centsToNum(rawFloorCents),
    adder: centsToNum(adderCents),
    z_value: 0.0,
    penalty_floor: centsToNum(penaltyFloorCents),
    category_min: catMeta.min_penalty,
    category_max: catMeta.max_penalty,
    clamped,
    double_max_triggered: doubleMaxTriggered,
    starters_count: starters.length,
    fis_starters_count: fisStartersCount,
    b_pool: bPool,
  };
}

