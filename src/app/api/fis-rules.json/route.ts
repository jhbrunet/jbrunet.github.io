import { NextResponse } from 'next/server';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_DISCIPLINES,
  DEFAULT_HEADER,
  type DisciplineCode,
} from '@/lib/fis/math';

const DISCIPLINE_ORDER: readonly DisciplineCode[] = ['SL', 'GS', 'SG', 'DH', 'AC'];

const TIER_GROUPS = [
  { tier: 'L0', sampleCode: 'WC', codes: ['OWG', 'WSC', 'WC'] },
  { tier: 'L1', sampleCode: 'NAC', codes: ['NAC', 'EC', 'WJC', 'YOG', 'SAC', 'ANC', 'FEC', 'COC'] },
  { tier: 'L1-EQUA', sampleCode: 'EQUA', codes: ['EQUA'] },
  { tier: 'L2', sampleCode: 'NC', codes: ['NC', 'NJC'] },
  { tier: 'L3', sampleCode: 'FIS', codes: ['FIS', 'NJR', 'JUN', 'UNI'] },
  { tier: 'L3-CHL', sampleCode: 'CHL', codes: ['CHL', 'CIT', 'CITWC'] },
  { tier: 'L4', sampleCode: 'ENL', codes: ['ENL'] },
] as const;

const FIS_RULES_PAYLOAD = {
  schema_version: '1.0.0',
  season: DEFAULT_HEADER.season,
  rules_edition: DEFAULT_HEADER.rules_edition,
  scope: 'FIS Alpine U18+ ONLY',
  zero_pii: true,
  adder_effective_season: DEFAULT_HEADER.adder_effective_season,
  tech_best_of_3_season: DEFAULT_HEADER.tech_best_of_3_season,
  max_list_points: DEFAULT_HEADER.max_list_points,
  z_value: DEFAULT_HEADER.z_value,
  default_adder: DEFAULT_HEADER.default_adder,
  rounding: {
    method: 'ROUND_HALF_UP',
    decimal_places: 2,
    tie_rule: 'away_from_zero_on_half',
    time_unit: 'centiseconds',
  },
  formulas: {
    race_points: 'P = ((Tx / T0) - 1) * F',
    total_score: 'Score = P + Penalty',
    penalty: 'Penalty = clamp((A + B - C) / 10 + Z + Adder, category_min, category_max)',
    inverse_target_time: 'T_target = T0 * (1 + (TargetScore - Penalty) / F)',
    adder_order: 'applied_before_category_floor',
    double_max_rule: 'Triggered when fewer than 3 starters or fewer than 3 top-10 finishers hold valid FIS points (< 999.00).',
  },
  disciplines: Object.fromEntries(
    DISCIPLINE_ORDER.map((code) => {
      const meta = DEFAULT_DISCIPLINES[code];
      const isTech = code === 'SL' || code === 'GS';
      return [
        code,
        {
          code: meta.code,
          name: meta.name,
          group: isTech ? 'tech' : 'speed',
          f_value: meta.f_value,
          max_points: meta.max_points,
          double_max: meta.double_max,
          default_runs: meta.default_runs,
          counting_slots: isTech ? 3 : 2,
          surcharges: isTech
            ? {
                two_results: { multiplier: 1.2, pct: 20, flag: '^' },
                one_result: { multiplier: 1.44, pct: 44, flag: '^^' },
              }
            : {
                one_result: { multiplier: 1.2, pct: 20, flag: '+' },
              },
        },
      ];
    })
  ),
  list_calculation: {
    tech: {
      disciplines: ['SL', 'GS'],
      counting_slots: 3,
      surcharge_2_results: { multiplier: 1.2, pct: 20, flag: '^' },
      surcharge_1_result: { multiplier: 1.44, pct: 44, flag: '^^' },
    },
    speed: {
      disciplines: ['SG', 'DH', 'AC'],
      counting_slots: 2,
      surcharge_1_result: { multiplier: 1.2, pct: 20, flag: '+' },
    },
  },
  category_tiers: TIER_GROUPS.map((group) => {
    const sample = DEFAULT_CATEGORIES[group.sampleCode];
    return {
      tier: group.tier,
      level: sample.level,
      codes: [...group.codes],
      min_penalty: sample.min_penalty,
      max_penalty: sample.max_penalty,
      adder_2027: sample.adder_2027,
      adder: sample.adder,
    };
  }),
  categories: DEFAULT_CATEGORIES,
  sync_cadence: {
    fis_points_list: 'Weekly (published Tuesdays, valid Thursdays)',
    points_sync_cron_utc: '0 6 * * 3',
    calendar_sync_cron_utc: '0 4 * * *',
  },
  attribution: {
    official_source: 'https://www.fis-ski.com/',
    source_policy: 'Official downloadable feeds only; zero scraping of fis-ski.com.',
    guide_en: 'https://www.jbrunet.com/guides/fis-points-2026-27',
    guide_fr: 'https://www.jbrunet.com/fr/guides/points-fis-2026-27',
    disclaimer: 'Independent non-commercial reference; not affiliated with FIS. Always verify official penalties and lists on fis-ski.com.',
  },
} as const;

const RESPONSE_HEADERS = {
  'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
} as const;

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(FIS_RULES_PAYLOAD, {
    status: 200,
    headers: RESPONSE_HEADERS,
  });
}
