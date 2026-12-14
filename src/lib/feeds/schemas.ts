import { z } from 'zod';

export const TimingFeedProviderSchema = z.enum([
  'alpinecanadalive',
  'livetiming_com',
  'fis_live',
  'vola_ussa',
]);

export const FeedAttributionSchema = z.object({
  provider: TimingFeedProviderSchema,
  label: z.string(),
  official_name: z.string(),
  url: z.string().url(),
  host: z.string(),
});

export const FeedPausedResponseSchema = z.object({
  ok: z.literal(false),
  paused: z.literal(true),
  provider: TimingFeedProviderSchema,
  label: z.string(),
  reason: z.string(),
  attribution: FeedAttributionSchema,
});

export const NormalizedRacerSchema = z.object({
  bib: z.number(),
  name: z.string(),
  nation: z.string(),
  category_class: z.string(),
  fis_code: z.string().nullable(),
  fis_points: z.number().nullable(),
  points_enriched: z.boolean().default(false),
  r1_display: z.string().nullable(),
  r1_ms: z.number().nullable(),
  r2_display: z.string().nullable(),
  r2_ms: z.number().nullable(),
  r3_display: z.string().nullable().default(null),
  r3_ms: z.number().nullable().default(null),
  total_display: z.string().nullable(),
  total_ms: z.number().nullable(),
  rank: z.number().nullable(),
  status: z.string(),
  is_on_course: z.boolean().default(false),
  elapsed_live_ms: z.number().nullable().default(null),
  intermediates_cs: z.record(z.string(), z.number()).default({}),
  speeds: z.record(z.string(), z.number()).default({}),
  race_points: z.number().nullable(),
  expected_fis_points: z.number().nullable(),
});

export const PenaltyPoolEntrySchema = z.object({
  bib: z.union([z.number(), z.string()]).nullable(),
  name: z.string(),
  fis_points: z.number().nullable(),
  race_points: z.number().nullable().optional(),
  status: z.string().optional(),
});

export const PenaltyBlockSchema = z.object({
  status: z.string(),
  provisional_calc: z.number().nullable(),
  raw_calc: z.number().nullable(),
  adder: z.number(),
  z_value: z.number().default(0),
  applied_penalty: z.number().nullable(),
  category_min: z.number(),
  category_max: z.number(),
  clamped: z.boolean(),
  double_max_triggered: z.boolean(),
  sum_a: z.number().nullable(),
  sum_b: z.number().nullable(),
  sum_c: z.number().nullable(),
  a_pool: z.array(PenaltyPoolEntrySchema),
  b_pool: z.array(PenaltyPoolEntrySchema),
  finishers_count: z.number(),
  starters_count: z.number(),
  fis_finishers_top10_count: z.number().optional(),
  fis_starters_count: z.number().optional(),
  confidence_note: z.string(),
  threats: z.array(PenaltyPoolEntrySchema).default([]),
});

export const NormalizedRaceMetaSchema = z.object({
  name: z.string(),
  discipline: z.string(),
  discipline_code: z.string(),
  gender: z.string(),
  country: z.string().optional(),
  region: z.string().optional(),
  resort: z.string(),
  start_time: z.string(),
  fis_codex: z.string(),
  fis_race_id: z.union([z.string(), z.number()]).nullable().optional(),
  category: z.string(),
  season: z.number(),
  f_value: z.number(),
  max_points: z.number(),
  adder: z.number(),
  z_value: z.number().default(0),
  source_type: z.string(),
});

export const CacheTelemetrySchema = z.object({
  status: z.string(),
  age_ms: z.number(),
  stale: z.boolean(),
  frozen: z.boolean(),
});

export const NormalizedLiveRaceSchema = z.object({
  lt_id: z.union([z.number(), z.string()]),
  provider: TimingFeedProviderSchema,
  source_type: z.string(),
  server_stamp: z.string(),
  requested_m: z.number().default(0),
  online: z.boolean(),
  is_delta: z.boolean().default(false),
  refresh_seconds: z.number(),
  num_runs: z.number(),
  hide_times_mode: z.number(),
  restriction_notice: z.string().nullable(),
  is_fis_points_race: z.boolean().default(true),
  attribution: FeedAttributionSchema,
  cache: CacheTelemetrySchema.optional(),
  race: NormalizedRaceMetaSchema,
  penalty: PenaltyBlockSchema,
  leader_time_ms: z.number().nullable(),
  leader_time_display: z.string().nullable(),
  racers: z.array(NormalizedRacerSchema),
});

export type NormalizedLiveRace = z.infer<typeof NormalizedLiveRaceSchema>;
export type NormalizedRacer = z.infer<typeof NormalizedRacerSchema>;
export type FeedAttribution = z.infer<typeof FeedAttributionSchema>;
export type FeedPausedResponse = z.infer<typeof FeedPausedResponseSchema>;

export const AcaRawCompetitorSchema = z.object({
  bib: z.union([z.number(), z.string()]),
  name: z.string(),
  nation: z.string().optional().default('CAN'),
  fis_code: z.union([z.string(), z.number()]).nullable().optional(),
  fis_points: z.union([z.number(), z.string()]).nullable().optional(),
  r1: z.union([z.number(), z.string()]).nullable().optional(),
  r2: z.union([z.number(), z.string()]).nullable().optional(),
  r3: z.union([z.number(), z.string()]).nullable().optional(),
  total: z.union([z.number(), z.string()]).nullable().optional(),
  rank: z.union([z.number(), z.string()]).nullable().optional(),
  status: z.string().optional(),
  category_class: z.string().optional(),
});

export const AcaRawRaceSchema = z.object({
  race_id: z.union([z.string(), z.number()]),
  name: z.string().optional().default('Alpine Canada Live Race'),
  discipline: z.string().optional().default('SL'),
  gender: z.string().optional().default('M'),
  resort: z.string().optional().default('Canada'),
  region: z.string().optional().default(''),
  start_time: z.string().optional().default(''),
  category: z.string().optional().default('FIS'),
  codex: z.union([z.string(), z.number()]).optional().default(''),
  num_runs: z.number().int().min(1).max(3).optional(),
  online: z.boolean().optional().default(true),
  season: z.number().optional(),
  competitors: z.array(AcaRawCompetitorSchema).default([]),
});

export const VolaRawCompetitorSchema = z.object({
  bib: z.union([z.number(), z.string()]),
  name: z.string(),
  nat: z.string().optional().default('USA'),
  fis_code: z.union([z.string(), z.number()]).nullable().optional(),
  fis_points: z.union([z.number(), z.string()]).nullable().optional(),
  run1: z.union([z.number(), z.string()]).nullable().optional(),
  run2: z.union([z.number(), z.string()]).nullable().optional(),
  total: z.union([z.number(), z.string()]).nullable().optional(),
  rank: z.union([z.number(), z.string()]).nullable().optional(),
  status: z.string().optional(),
});

export const VolaRawRaceSchema = z.object({
  id: z.union([z.string(), z.number()]),
  title: z.string().optional().default('U.S. Ski & Snowboard Live Race'),
  discipline: z.string().optional().default('SL'),
  gender: z.string().optional().default('M'),
  place: z.string().optional().default('USA'),
  start_time: z.string().optional().default(''),
  category: z.string().optional().default('FIS'),
  codex: z.union([z.string(), z.number()]).optional().default(''),
  num_runs: z.number().int().min(1).max(3).optional(),
  live: z.boolean().optional().default(true),
  season: z.number().optional(),
  results: z.array(VolaRawCompetitorSchema).default([]),
});

export const DailyRaceItemSchema = z.object({
  lt_id: z.number().nullable(),
  fis_race_id: z.number().nullable(),
  fis_live_codex: z.string().nullable(),
  source_type: z.string(),
  live_source: z.string().nullable(),
  provider: TimingFeedProviderSchema.optional(),
  name: z.string(),
  discipline: z.string(),
  discipline_code: z.string().nullable().default(null),
  gender: z.string(),
  country: z.string(),
  region: z.string(),
  resort: z.string(),
  category: z.string(),
  fis_category: z.string().nullable().default(null),
  codex: z.string(),
  fis_codex: z.string().nullable().default(null),
  national_codex: z.string().nullable().default(null),
  event_id: z.number().nullable().default(null),
  hide_times_mode: z.number().default(0),
  has_pdf_report: z.boolean().default(false),
  pdf_reports: z.array(z.object({ label: z.string(), url: z.string() })).default([]),
  message: z.string().default(''),
  zone_status: z.string().default('S'),
  run_phase: z.string().nullable().default(null),
  status: z.string(),
  start_time: z.string(),
  online: z.boolean(),
  race_date: z.string().nullable().optional(),
  is_fis_points_race: z.boolean().default(true),
  daily_race_id: z.string().optional(),
  freeze_state: z.enum(['scheduled', 'live', 'provisional_complete', 'official_frozen']).optional(),
  fis_results_url: z.string().optional(),
  feed_links: z
    .array(
      z.object({
        provider: TimingFeedProviderSchema,
        external_race_id: z.string(),
        external_url: z.string(),
        match_tier: z.union([z.literal(1), z.literal(2), z.literal(3)]),
        confidence_score: z.number(),
      })
    )
    .optional(),
  awaiting_timing_link: z.boolean().optional(),
  community_startlist: z
    .object({
      starter_count: z.number().int().min(1).max(300),
      verified_fis_pct: z.number().min(80).max(100),
      source_kind: z.enum(['pdf', 'csv']),
      codex: z.string(),
    })
    .optional(),
  attribution_url: z.string().url().optional(),
});

export type DailyRaceItem = z.infer<typeof DailyRaceItemSchema>;
