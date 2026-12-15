import type { Locale } from '@/data/runStore';
import {
  normalizeDisciplineClient,
  parseTimeToMsClient,
} from '@/lib/fisMathClient';

export interface CalcRun2DeepLinkParams {
  disc: string;
  t0: string;
  pen: string;
  r1?: string;
  target?: string;
  est?: 'r1x2';
}

export interface ParsedCalcDeepLink {
  disc?: string;
  t0?: string;
  pen?: string;
  r1?: string;
  target?: string;
  isRun1Doubled: boolean;
}

const VALID_DISCS = new Set(['SL', 'GS', 'SG', 'DH', 'AC']);

function cleanNumericToken(raw: string | null | undefined, maxVal = 999): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().replace(',', '.');
  if (!trimmed) return undefined;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0 || num > maxVal) return undefined;
  return num.toFixed(2);
}

function cleanTimeToken(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().replace(',', '.');
  if (!trimmed || trimmed.length > 16) return undefined;
  const ms = parseTimeToMsClient(trimmed);
  if (ms === null || ms <= 0) return undefined;
  return trimmed;
}

export function buildCalcDeepLinkHref(
  locale: Locale,
  params: CalcRun2DeepLinkParams
): string {
  const basePath =
    locale === 'fr' ? '/calculateur-points-fis' : '/fis-points-calculator';
  const qs = new URLSearchParams();

  const discNorm = normalizeDisciplineClient(params.disc);
  qs.set('disc', VALID_DISCS.has(discNorm) ? discNorm : 'GS');

  const t0 = cleanTimeToken(params.t0);
  if (t0) qs.set('t0', t0);

  const pen = cleanNumericToken(params.pen);
  if (pen !== undefined) qs.set('pen', pen);

  const r1 = cleanTimeToken(params.r1);
  if (r1) qs.set('r1', r1);

  const target = cleanNumericToken(params.target);
  if (target !== undefined) qs.set('target', target);

  if (params.est === 'r1x2') {
    qs.set('est', 'r1x2');
  }

  return `${basePath}?${qs.toString()}`;
}

export function parseCalcDeepLinkParams(
  searchParams: Pick<URLSearchParams, 'get'>
): ParsedCalcDeepLink | null {
  const rawDisc = searchParams.get('disc');
  const rawT0 = searchParams.get('t0');
  const rawPen = searchParams.get('pen');
  const rawR1 = searchParams.get('r1');
  const rawTarget = searchParams.get('target');
  const rawEst = searchParams.get('est');

  const discUp = rawDisc ? rawDisc.trim().toUpperCase() : '';
  const disc = VALID_DISCS.has(discUp) ? discUp : undefined;
  const t0 = cleanTimeToken(rawT0);
  const pen = cleanNumericToken(rawPen);
  const r1 = cleanTimeToken(rawR1);
  const target = cleanNumericToken(rawTarget);
  const isRun1Doubled = rawEst === 'r1x2';

  if (!disc && !t0 && !pen && !r1 && !target) {
    return null;
  }

  return {
    disc,
    t0,
    pen,
    r1,
    target,
    isRun1Doubled,
  };
}
