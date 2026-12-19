import {
  DEFAULT_CATEGORIES,
  DEFAULT_DISCIPLINES,
  DEFAULT_HEADER,
  type DisciplineCode,
} from '@/lib/fis/math';
import { formatDecimal } from '@/lib/formatLocale';
import type { Locale } from './runStore';

export const GUIDE_PUBLISHED_DATE = '2026-12-19';
export const GUIDE_PUBLISHED_DISPLAY: Record<Locale, string> = {
  en: 'December 19, 2026',
  fr: '19 décembre 2026',
};

const DISCIPLINE_ORDER: readonly DisciplineCode[] = ['SL', 'GS', 'SG', 'DH', 'AC'];

const DISCIPLINE_LABELS: Record<DisciplineCode, Record<Locale, string>> = {
  SL: { en: 'Slalom', fr: 'Slalom' },
  GS: { en: 'Giant Slalom', fr: 'Slalom géant' },
  SG: { en: 'Super-G', fr: 'Super-G' },
  DH: { en: 'Downhill', fr: 'Descente' },
  AC: { en: 'Alpine Combined', fr: 'Combiné alpin' },
};

export interface GuideDisciplineRow {
  code: DisciplineCode;
  name: Record<Locale, string>;
  group: Record<Locale, string>;
  fValue: number;
  maxPoints: number;
  doubleMax: number;
  defaultRuns: number;
  countingSlots: number;
  slotLabel: Record<Locale, string>;
  surchargeSummary: Record<Locale, string>;
}

export const GUIDE_DISCIPLINE_ROWS: readonly GuideDisciplineRow[] =
  DISCIPLINE_ORDER.map((code) => {
    const meta = DEFAULT_DISCIPLINES[code];
    const isTech = code === 'SL' || code === 'GS';
    return {
      code,
      name: DISCIPLINE_LABELS[code],
      group: isTech
        ? { en: 'Tech', fr: 'Technique' }
        : { en: 'Speed', fr: 'Vitesse' },
      fValue: meta.f_value,
      maxPoints: meta.max_points,
      doubleMax: meta.double_max,
      defaultRuns: meta.default_runs,
      countingSlots: isTech ? 3 : 2,
      slotLabel: isTech
        ? { en: 'Best 3', fr: '3 meilleurs' }
        : { en: 'Best 2', fr: '2 meilleurs' },
      surchargeSummary: isTech
        ? {
            en: '2 results: +20% (×1.20) · 1 result: +44% (×1.44)',
            fr: '2 résultats\u00a0: +20\u00a0% (×1,20) · 1 résultat\u00a0: +44\u00a0% (×1,44)',
          }
        : {
            en: '1 result: +20% (×1.20)',
            fr: '1 résultat\u00a0: +20\u00a0% (×1,20)',
          },
    };
  });

export interface GuideCategoryTierRow {
  tier: string;
  codes: readonly string[];
  label: Record<Locale, string>;
  minPenalty: number;
  adder2027: number;
  maxPenalty: number;
}

const TIER_DEFINITIONS: readonly {
  tier: string;
  codes: readonly string[];
  sampleCode: string;
  label: Record<Locale, string>;
}[] = [
  {
    tier: 'L0',
    codes: ['OWG', 'WSC', 'WC'],
    sampleCode: 'WC',
    label: {
      en: 'Olympic Games, World Championships, World Cup',
      fr: 'Jeux olympiques, Mondiaux, Coupe du monde',
    },
  },
  {
    tier: 'L1',
    codes: ['NAC', 'EC', 'WJC', 'YOG', 'SAC', 'ANC', 'FEC', 'COC'],
    sampleCode: 'NAC',
    label: {
      en: 'Continental Cups (Nor-Am, Europa Cup), World Juniors, YOG',
      fr: 'Coupes continentales (Nor-Am, Coupe d’Europe), Mondiaux juniors, JOJ',
    },
  },
  {
    tier: 'L1-EQUA',
    codes: ['EQUA'],
    sampleCode: 'EQUA',
    label: {
      en: 'Europa Cup Qualification',
      fr: 'Qualification Coupe d’Europe (EQUA)',
    },
  },
  {
    tier: 'L2',
    codes: ['NC', 'NJC'],
    sampleCode: 'NC',
    label: {
      en: 'National & National Junior Championships',
      fr: 'Championnats nationaux et nationaux juniors',
    },
  },
  {
    tier: 'L3',
    codes: ['FIS', 'NJR', 'JUN', 'UNI'],
    sampleCode: 'FIS',
    label: {
      en: 'Standard FIS, National Junior, Junior & University',
      fr: 'FIS standard, NJR, Junior et Universitaire',
    },
  },
  {
    tier: 'L3-CHL',
    codes: ['CHL', 'CIT', 'CITWC'],
    sampleCode: 'CHL',
    label: {
      en: 'Challenge League (legacy Citizen)',
      fr: 'Ligue Challenge (anciennement Citadin)',
    },
  },
  {
    tier: 'L4',
    codes: ['ENL'],
    sampleCode: 'ENL',
    label: {
      en: 'Entry League FIS',
      fr: 'Entry League FIS (ENL)',
    },
  },
];

export const GUIDE_CATEGORY_TIERS: readonly GuideCategoryTierRow[] =
  TIER_DEFINITIONS.map((def) => {
    const cat = DEFAULT_CATEGORIES[def.sampleCode];
    return {
      tier: def.tier,
      codes: def.codes,
      label: def.label,
      minPenalty: cat.min_penalty,
      adder2027: cat.adder_2027,
      maxPenalty: cat.max_penalty,
    };
  });

export interface GuideVenueRow {
  venue: string;
  region: Record<Locale, string>;
  disciplines: string;
  typicalTiers: Record<Locale, string>;
  timingFeed: string;
}

export const GUIDE_EASTERN_VENUES: readonly GuideVenueRow[] = [
  {
    venue: 'Mont Garceau',
    region: { en: 'Saint-Donat (Lanaudière), QC', fr: 'Saint-Donat (Lanaudière), QC' },
    disciplines: 'SL · GS',
    typicalTiers: { en: 'ENL · CHL · NJR · FIS', fr: 'ENL · CHL · NJR · FIS' },
    timingFeed: 'alpinecanadalive.org',
  },
  {
    venue: 'Mont Sainte-Anne',
    region: { en: 'Beaupré (Québec City), QC', fr: 'Beaupré (Québec), QC' },
    disciplines: 'SL · GS · SG',
    typicalTiers: { en: 'FIS · NJR · NC', fr: 'FIS · NJR · CN' },
    timingFeed: 'alpinecanadalive.org',
  },
  {
    venue: 'Mont-Tremblant',
    region: { en: 'Laurentians, QC', fr: 'Laurentides, QC' },
    disciplines: 'SL · GS · SG',
    typicalTiers: { en: 'NAC · FIS · NJR · UNI', fr: 'NAC · FIS · NJR · UNI' },
    timingFeed: 'alpinecanadalive.org',
  },
  {
    venue: 'Stoneham',
    region: { en: 'Stoneham-et-Tewkesbury, QC', fr: 'Stoneham-et-Tewkesbury, QC' },
    disciplines: 'SL · GS',
    typicalTiers: { en: 'FIS · NJR · ENL', fr: 'FIS · NJR · ENL' },
    timingFeed: 'alpinecanadalive.org',
  },
  {
    venue: 'Mont-Orford / Bromont / Owl’s Head',
    region: { en: 'Eastern Townships (Estrie), QC', fr: 'Estrie, QC' },
    disciplines: 'SL · GS · SG',
    typicalTiers: { en: 'ENL · CHL · NJR · FIS', fr: 'ENL · CHL · NJR · FIS' },
    timingFeed: 'alpinecanadalive.org',
  },
  {
    venue: 'Le Relais / Mont-Édouard / Val Saint-Côme / Mont-Adstock',
    region: { en: 'Regional Québec Circuits, QC', fr: 'Circuits régionaux du Québec, QC' },
    disciplines: 'SL · GS',
    typicalTiers: { en: 'ENL · CHL · NJR · FIS', fr: 'ENL · CHL · NJR · FIS' },
    timingFeed: 'alpinecanadalive.org',
  },
  {
    venue: 'Georgian Peaks / Osler Bluff / Craigleith / Calabogie Peaks',
    region: { en: 'Ontario (Collingwood & Ottawa Valley), ON', fr: 'Ontario (Collingwood et Outaouais), ON' },
    disciplines: 'SL · GS · SG',
    typicalTiers: { en: 'NAC · FIS · NJR · NC', fr: 'NAC · FIS · NJR · CN' },
    timingFeed: 'alpinecanadalive.org',
  },
  {
    venue: 'Crabbe Mountain / Ski Wentworth / Marble Mountain',
    region: { en: 'Atlantic Canada (NB · NS · NL)', fr: 'Canada atlantique (N.-B. · N.-É. · T.-N.-L.)' },
    disciplines: 'SL · GS · SG',
    typicalTiers: { en: 'FIS · NJR · CHL', fr: 'FIS · NJR · CHL' },
    timingFeed: 'alpinecanadalive.org',
  },
  {
    venue: 'Sugarloaf / Whiteface / Sunday River',
    region: { en: 'US Northeast Nor-Am Crossovers (ME · NY)', fr: 'Nord-Est américain — Nor-Am (ME · NY)' },
    disciplines: 'SL · GS · SG · DH',
    typicalTiers: { en: 'NAC · FIS · UNI', fr: 'NAC · FIS · UNI' },
    timingFeed: 'live-timing.com · live.fis-ski.com',
  },
];

export const GUIDE_SUPPORTED_FEEDS = [
  {
    name: 'Alpine Canada Live (MEC Timing)',
    host: 'alpinecanadalive.org / live-timing.ca',
    url: 'https://alpinecanadalive.org/',
    role: {
      en: 'Canadian FIS, NJR, CHL, ENL, and NC timing sheets.',
      fr: 'Feuilles de temps canadiennes FIS, NJR, CHL, ENL et CN.',
    },
  },
  {
    name: 'Live-Timing.com',
    host: 'live-timing.com',
    url: 'https://www.live-timing.com/',
    role: {
      en: 'North American FIS, Nor-Am, and university live race feeds.',
      fr: 'Flux nord-américains FIS, Nor-Am et universitaires en direct.',
    },
  },
  {
    name: 'FIS Live Timing',
    host: 'live.fis-ski.com',
    url: 'https://live.fis-ski.com/',
    role: {
      en: 'Selected FIS, Continental Cup, and World Cup live timing.',
      fr: 'Chronométrage en direct FIS, Coupe continentale et Coupe du monde.',
    },
  },
  {
    name: 'VOLA USSA Live Timing',
    host: 'vola.ussalivetiming.com',
    url: 'https://vola.ussalivetiming.com/',
    role: {
      en: 'U.S. Ski & Snowboard FIS feeds (paused by default until cleared; outbound link provided).',
      fr: 'Flux U.S. Ski & Snowboard FIS (en pause par défaut sans autorisation écrite\u00a0; lien direct fourni).',
    },
  },
] as const;

export const GUIDE_DEFAULTS = {
  rulesEdition: DEFAULT_HEADER.rules_edition,
  zValue: DEFAULT_HEADER.z_value,
  defaultAdder: DEFAULT_HEADER.default_adder,
  maxListPoints: DEFAULT_HEADER.max_list_points,
} as const;

export function formatRuleNumber(value: number, locale: Locale, digits = 2): string {
  return formatDecimal(value, locale, digits);
}

export const PILLAR_GUIDE_COPY = {
  en: {
    pageTag: 'PILLAR GUIDE · 2026/27 FIS ALPINE RULES',
    h1: '2026/27 FIS Points Rules & U18 Transition Guide',
    lead: 'Complete coach-authored reference for the 2026/27 alpine ski racing season: Best-3 tech list surcharges (+20% / +44%), Best-2 speed lists, the +8.00 adder applied before category floors (L0–L4), Z = 0.00, first-year U18 Québec/Canada parent guidance, and Eastern Canadian FIS venues.',
    metaLine: `AUTHOR: JULIAN BRUNET (FIS 6100596 · ID 256564) · UPDATED: ${GUIDE_PUBLISHED_DISPLAY.en} · SCOPE: FIS U18+ ONLY`,
    altLocaleLabel: 'FR · GUIDE POINTS FIS 2026/27',
    altLocaleHref: '/fr/guides/points-fis-2026-27',
    calcCtaLabel: 'OPEN FIS CALCULATOR →',
    calcHref: '/fis-points-calculator',
    hubCtaLabel: 'LIVE TIMING ROOM →',
    hubHref: '/hub',
    openDataLabel: 'OPEN DATA JSON (/api/fis-rules.json) ↗',
    tocLabel: 'Guide sections',
    toc: [
      { id: 'overview', label: '01 · 2026/27 Overview & Cadence' },
      { id: 'race-points', label: '02 · Race Points & F-Values' },
      { id: 'best-3-tech', label: '03 · Best-3 Tech vs. Best-2 Speed' },
      { id: 'penalty-adder', label: '04 · +8.00 Adder & Category Floors' },
      { id: 'u18-parent-guide', label: '05 · First-Year U18 Parent Guide' },
      { id: 'eastern-venues', label: '06 · Eastern Canadian Venues & Feeds' },
    ],
    sections: {
      overview: {
        kicker: '01 · RULES EDITION, AUTHOR & CADENCE',
        title: 'What Changed for 2026/27 Alpine FIS Points',
        intro:
          'Starting in the 2026/27 season, alpine FIS points shift on three practical fronts that directly affect U18+ athletes, parents, and coaches across Québec and Canada: technical list averages move from Best-2 to Best-3, Level 2–4 races carry a +8.00 penalty adder applied before category floors, and official FIS points lists publish weekly (Tuesdays, valid Thursdays).',
        cards: [
          {
            label: 'ELIGIBILITY SCOPE',
            value: 'FIS U18+ Only',
            detail: 'Age 16+ (birth year 2010 and older for 2026/27). U14/U16 non-FIS circuits do not earn FIS points.',
          },
          {
            label: 'OFFICIAL ROUNDING',
            value: 'ROUND_HALF_UP',
            detail: 'Centisecond times and hundredth-point scores round away from zero on .5 ties.',
          },
          {
            label: 'WEEKLY LIST CADENCE',
            value: 'Tue / Thu · Wed 06:00 UTC',
            detail: 'FIS publishes lists Tuesdays (valid Thursdays). jbrunet.com syncs official downloadable lists Wednesdays at 06:00 UTC.',
          },
          {
            label: 'CORRECTION VALUE (Z)',
            value: 'Z = 0.00',
            detail: 'Explicitly 0.00 across SL, GS, SG, DH, and AC for the 2026/27 edition.',
          },
        ],
        authorNote:
          'Compiled by Julian Brunet (Julian Hyun Brunet, Head Coach U18 FIS Men at Club de Ski Mont Garceau, former #459 World GS specialist with a 34.95 PB). Official race rules, penalties, and points lists are published exclusively by FIS at fis-ski.com; always confirm official figures on the source sheet.',
        officialFisLabel: 'Verify official rules and lists on fis-ski.com ↗',
      },
      racePoints: {
        kicker: '02 · RACE POINTS EQUATION & CONSTANTS',
        title: 'Official F-Values, Max Caps & Worked GS Example',
        intro:
          'Every finisher’s Race Points measure percentage time gap behind the winning time (T0), scaled by the discipline F-value. Lower scores represent faster skiing, with 0.00 belonging to the race winner before adding the race penalty.',
        formulaPrimary: 'P = ((Tx / T0) − 1) × F',
        formulaSecondary: 'Total FIS Race Score = Race Points (P) + Race Penalty',
        formulaInverse: 'T_target = T0 × (1 + (TargetScore − Penalty) / F)',
        workedTitle: 'Worked Giant Slalom Example (34.95 FIS Points)',
        workedBody:
          'In a Giant Slalom (F = 1010) where the winner skis T0 = 1:40.00 (100.00 s) and you finish 1.00 s behind in Tx = 1:41.00 (101.00 s), your race points are ((101.00 / 100.00) − 1) × 1010 = 10.10. Adding a 24.85 race penalty produces a 34.95 FIS GS score.',
        empiricalTitle: 'Empirical Benchmark: Big Sky Men’s SL (raceid=134766)',
        empiricalBody:
          'Our 2026/27 calculation engine (src/lib/fis/math.ts) uses exact BigInt rational arithmetic with ROUND_HALF_UP centisecond rounding and is verified against the worked 34.95 GS example as well as the December 3, 2026 Big Sky FIS Men’s Slalom (raceid=134766) penalty sheet.',
        tableCols: ['DISC', 'DISCIPLINE', 'GROUP', 'F-VALUE', 'MAX PTS', '2×MAX CAP', '2026/27 LIST', 'SURCHARGE RULE'],
      },
      best3: {
        kicker: '03 · LIST CALCULATION & SURCHARGES',
        title: '2026/27 Best-3 Tech (SL/GS) vs. Best-2 Speed (SG/DH/AC)',
        intro:
          'Technical events (Slalom and Giant Slalom) now average your 3 lowest valid scores on the active FIS points list. Speed events (Super-G, Downhill, and Alpine Combined) stay on a Best-2 average. Missing counting results trigger automatic percentage surcharges that inflate your list points until you complete enough finishes.',
        tableCols: ['DISCIPLINE GROUP', 'VALID RESULTS', 'AVERAGING BASE', 'MULTIPLIER', 'FLAG', 'WORKED EXAMPLE'],
        rows: [
          {
            group: 'Tech (SL, GS)',
            valid: '3+ valid finishes',
            base: 'Best 3 average',
            multiplier: '×1.00 (0%)',
            flag: '—',
            example: '[40.00, 50.00, 60.00] → 50.00',
          },
          {
            group: 'Tech (SL, GS)',
            valid: '2 valid finishes',
            base: 'Best 2 average',
            multiplier: '×1.20 (+20%)',
            flag: '^',
            example: '[40.00, 50.00] → 45.00 × 1.20 = 54.00',
          },
          {
            group: 'Tech (SL, GS)',
            valid: '1 valid finish',
            base: 'Single score',
            multiplier: '×1.44 (+44%)',
            flag: '^^',
            example: '[40.00] → 40.00 × 1.44 = 57.60',
          },
          {
            group: 'Speed (SG, DH, AC)',
            valid: '2+ valid finishes',
            base: 'Best 2 average',
            multiplier: '×1.00 (0%)',
            flag: '—',
            example: '[65.00, 75.00] → 70.00',
          },
          {
            group: 'Speed (SG, DH, AC)',
            valid: '1 valid finish',
            base: 'Single score',
            multiplier: '×1.20 (+20%)',
            flag: '+',
            example: '[65.00] → 65.00 × 1.20 = 78.00',
          },
        ],
        calloutTitle: 'Coaching Takeaway for Tech Athletes',
        calloutBody:
          'Under Best-3, dropping from 3 finishes to 1 carries a +44% surcharge instead of +20%. A single 40.00 GS score becomes 57.60 on the list, hurting start-order seeding across every subsequent race. Completing 3 clean SL and 3 clean GS finishes early in the season immediately removes the surcharge penalty and protects bib position.',
      },
      penalty: {
        kicker: '04 · 2026/27 PENALTY FORMULA & ORDER OF OPERATIONS',
        title: '+8.00 Adder Applied BEFORE Category Floors (L0–L4)',
        intro:
          'The official 2026/27 penalty formula sums the 5 lowest FIS points in the top 10 finishers (A) and the 5 lowest FIS points among all starters (B), subtracts the race points of the 5 finishers used in A (C), divides by 10, adds Z (0.00), and adds the category adder (+8.00 for Levels 2–4) BEFORE clamping to the category minimum floor.',
        formulaPenalty: 'Penalty = clamp((A + B − C) / 10 + Z + Adder, category_min, category_max)',
        bullets: [
          'A = Sum of the 5 lowest FIS list points among the top 10 finishers (each capped at discipline Max). If equal FIS points tie for the 5th slot, Art. 4.4.6 selects the finisher with the higher Race Points.',
          'B = Sum of the 5 lowest FIS list points among all competitors who actually started (excluding DNS, DNS1, NPS, ABS; each capped at discipline Max).',
          'C = Sum of the Race Points earned by the exact 5 finishers selected in A.',
          'Z = 0.00 across all alpine disciplines on 2026/27 FIS points lists.',
          '2×Max Safety Rule: When fewer than 3 starters or fewer than 3 top-10 finishers hold valid FIS points (< 999.00), the race penalty defaults to double the discipline Max (SL 330.00, GS 440.00, SG 540.00, DH 660.00, AC 540.00).',
        ],
        orderTitle: 'Why Order of Operations Matters (+8.00 BEFORE Floor)',
        orderCards: [
          {
            label: 'EXAMPLE A · ABOVE FLOOR (L3 FIS)',
            expr: '18.50 + 0.00 + 8.00 = 26.50',
            result: 'Final Penalty: 26.50',
            detail: 'Raw calculation (18.50) is below 23.00, but adding +8.00 first gives 26.50—already above the 23.00 floor. Clamping first would wrongly give 31.00.',
          },
          {
            label: 'EXAMPLE B · CLAMPED TO FLOOR (L3 FIS)',
            expr: '12.00 + 0.00 + 8.00 = 20.00 → 23.00',
            result: 'Final Penalty: 23.00',
            detail: 'Even after adding +8.00, 20.00 stays under the L3 FIS minimum floor of 23.00, so it clamps upward to 23.00.',
          },
        ],
        catTableTitle: '2026/27 Official Category Floors & Adders (L0–L4)',
        catTableCols: ['LEVEL', 'CODES', 'RACE TIER', 'MIN FLOOR', '2026/27 ADDER', 'MAX CAP'],
      },
      u18: {
        kicker: '05 · FIRST-YEAR U18 QUÉBEC & CANADA TRANSITION GUIDE',
        title: 'Navigating Your First Season on FIS Points (Parents & Athletes)',
        intro:
          'Stepping from U16 provincial racing into FIS U18+ (age 16+, birth year 2010 and older in 2026/27) is the biggest administrative and tactical shift in Canadian alpine racing. This checklist keeps your first season focused on sustainable points progression rather than chasing late-season panic starts.',
        steps: [
          {
            title: '1. Registration & FIS Code Activation',
            body: 'Before entering any sanctioned start list, athletes register through their club, Ski Québec alpin (SQA) or their provincial/territorial association (PTSO), Alpine Canada Alpin (ACA), and activate an international FIS license (typically a 7-digit code; legacy 5–6 digit codes remain valid).',
          },
          {
            title: '2. Starting at 999.00 & Late-Bib Conditions',
            body: 'Rookies enter their first FIS race with no listed points (999.00 / unranked), meaning late bib draws on deteriorated courses. Early-season targets should focus on clean tactical lines and finishing both runs—not beating first-group Nor-Am veterans from bib 70+.',
          },
          {
            title: '3. Clear 3 Tech Finishes Before Pushing Maximum Risk',
            body: 'Because 2026/27 uses Best-3 for SL and GS, your first 3 valid finishes eliminate the +44% (1 result) and +20% (2 results) surcharges. Bank 3 steady SL scores and 3 steady GS scores early to anchor start positions before attacking tighter line risks.',
          },
          {
            title: '4. Reading ENL (60.00) vs. CHL (40.00) vs. NJR/FIS (23.00)',
            body: 'Entry League (ENL) carries a 60.00 minimum penalty floor and Challenge League (CHL/CIT) carries 40.00—useful for gaining race mileage and lower-pressure experience, though top-tier drops eventually require standard NJR/FIS (23.00 floor) or National Championship (20.00 floor) fields with stronger A/B pools.',
          },
          {
            title: '5. Equipment Homologation & Wax Compliance',
            body: 'Confirm FIS-compliant ski lengths and minimum sidecut radii for U18+ SL/GS/SG, RH2013-certified helmets for speed and GS, spine protection as recommended, and strict fluor-free wax preparation at every sanctioned event.',
          },
          {
            title: '6. Weekly List Pacing (Not Day-of Panic)',
            body: 'Lists update every Tuesday (valid Thursday). Use the weekly cadence to review realistic progress after each race block rather than overreacting to a single icy race penalty or a +8.00 adder adjustment on a tough surface.',
          },
        ],
      },
      venues: {
        kicker: '06 · EASTERN CANADIAN VENUES & NORTH AMERICAN FEEDS',
        title: 'Key Québec, Eastern Canada & Northeast FIS Race Hills',
        intro:
          'First-year U18 and second-year FIS calendars in Québec and Eastern Canada revolve around reliable snowmaking, homologated tech/speed tracks, and select Northeast Nor-Am crossovers. jbrunet.com tracks only the 4 North American timing feeds listed below—zero non-NA feeds.',
        tableCols: ['VENUE', 'REGION', 'DISCIPLINES', 'TYPICAL TIERS', 'PRIMARY FEED'],
        feedsTitle: '4 Supported North American Live Timing Feeds',
        attributionNote:
          'Always verify start orders, jury decisions, penalties, and official race results directly on the timing provider link or fis-ski.com. No scraping of fis-ski.com is performed.',
      },
    },
    linksHeading: 'NEXT TOOLS & RELATED PAGES',
    relatedLinks: [
      { href: '/fis-points-calculator', label: 'FIS Points Calculator (2026/27) →' },
      { href: '/hub', label: 'Live Timing Room & Penalty Sandbox →' },
      { href: '/coaching', label: 'U18+ Coaching & FIS Strategy →' },
      { href: '/partners', label: 'Verified FIS Dossier (Print 1-Page) →' },
      { href: '/fr/guides/points-fis-2026-27', label: 'Version française : Guide 2026/27 →' },
    ],
  },
  fr: {
    pageTag: 'GUIDE DE RÉFÉRENCE · RÈGLES FIS SKI ALPIN 2026/27',
    h1: 'Guide des points FIS 2026/27 et transition U18',
    lead: 'Référence complète rédigée pour la saison de ski alpin 2026/27\u00a0: majorations des 3 meilleurs résultats techniques (+20\u00a0% / +44\u00a0%), vitesse sur 2 résultats, additionneur +8,00 appliqué avant les planchers de catégorie (L0–L4), Z = 0,00, guide parents de 1re année U18 au Québec/Canada et sites FIS de l’Est du Canada.',
    metaLine: `AUTEUR\u00a0: JULIAN BRUNET (FIS 6100596 · ID 256564) · MIS À JOUR\u00a0: ${GUIDE_PUBLISHED_DISPLAY.fr} · PORTÉE\u00a0: FIS U18+ UNIQUEMENT`,
    altLocaleLabel: 'EN · 2026/27 FIS POINTS GUIDE',
    altLocaleHref: '/guides/fis-points-2026-27',
    calcCtaLabel: 'OUVRIR LE CALCULATEUR FIS →',
    calcHref: '/calculateur-points-fis',
    hubCtaLabel: 'SALLE DE CHRONO →',
    hubHref: '/fr/chrono',
    openDataLabel: 'DONNÉES OUVERTES JSON (/api/fis-rules.json) ↗',
    tocLabel: 'Sections du guide',
    toc: [
      { id: 'overview', label: '01 · Aperçu 2026/27 et cadence' },
      { id: 'race-points', label: '02 · Points de course et valeurs F' },
      { id: 'best-3-tech', label: '03 · Technique (3) vs vitesse (2)' },
      { id: 'penalty-adder', label: '04 · Additionneur +8,00 et planchers' },
      { id: 'u18-parent-guide', label: '05 · Guide parents 1re année U18' },
      { id: 'eastern-venues', label: '06 · Sites de l’Est et flux directs' },
    ],
    sections: {
      overview: {
        kicker: '01 · ÉDITION DES RÈGLES, AUTEUR ET CADENCE',
        title: 'Ce qui change pour les points FIS alpins en 2026/27',
        intro:
          'Dès la saison 2026/27, le système de points FIS alpin évolue sur trois axes concrets pour les athlètes U18+, parents et entraîneurs du Québec et du Canada\u00a0: les disciplines techniques passent de 2 à 3 meilleurs résultats, les courses de niveaux 2 à 4 appliquent un additionneur de +8,00 avant le plancher de catégorie, et les listes officielles FIS paraissent chaque semaine (mardi, valides le jeudi).',
        cards: [
          {
            label: 'ADMISSIBILITÉ',
            value: 'FIS U18+ seulement',
            detail: '16 ans et plus (année de naissance 2010 et moins en 2026/27). Les circuits U14/U16 non-FIS n’attribuent pas de points FIS.',
          },
          {
            label: 'ARRONDI OFFICIEL',
            value: 'ROUND_HALF_UP',
            detail: 'Chronos au centième et points au centième arrondis loin de zéro en cas d’égalité sur ,5.',
          },
          {
            label: 'CADENCE HEBDOMADAIRE',
            value: 'Mar / Jeu · Mer 06 h 00 UTC',
            detail: 'Publication FIS le mardi (valide le jeudi). Synchronisation jbrunet.com par téléchargement officiel le mercredi à 06 h 00 UTC.',
          },
          {
            label: 'VALEUR DE CORRECTION (Z)',
            value: 'Z = 0,00',
            detail: 'Fixée explicitement à 0,00 en SL, GS, SG, DH et AC pour la saison 2026/27.',
          },
        ],
        authorNote:
          'Rédigé par Julian Brunet (Julian Hyun Brunet, entraîneur-chef U18 FIS masculin au Club de Ski Mont Garceau, ancien #459 mondial en GS avec un record de 34,95). Les règlements, pénalités et listes officiels sont publiés exclusivement par la FIS sur fis-ski.com\u00a0; vérifiez toujours les résultats officiels à la source.',
        officialFisLabel: 'Vérifier les règlements et listes officiels sur fis-ski.com ↗',
      },
      racePoints: {
        kicker: '02 · ÉQUATION DES POINTS DE COURSE ET CONSTANTES',
        title: 'Valeurs F officielles, plafonds Max et exemple GS',
        intro:
          'Les points de course mesurent l’écart relatif en temps derrière le vainqueur (T0), multiplié par le facteur F de la discipline. Plus le score est bas, plus la performance est élevée (0,00 pour le vainqueur avant ajout de la pénalité de course).',
        formulaPrimary: 'P = ((Tx / T0) − 1) × F',
        formulaSecondary: 'Score FIS total = Points de course (P) + Pénalité de course',
        formulaInverse: 'T_cible = T0 × (1 + (ScoreCible − Pénalité) / F)',
        workedTitle: 'Exemple concret en Slalom géant (34,95 points FIS)',
        workedBody:
          'Dans un Slalom géant (F = 1010) où le vainqueur signe T0 = 1:40,00 (100,00 s) et vous terminez à 1,00 s en Tx = 1:41,00 (101,00 s), vos points de course valent ((101,00 / 100,00) − 1) × 1010 = 10,10. Avec une pénalité de 24,85, le score final atteint 34,95 points FIS GS.',
        empiricalTitle: 'Validation empirique\u00a0: Big Sky SL Hommes (raceid=134766)',
        empiricalBody:
          'Notre moteur 2026/27 (src/lib/fis/math.ts) repose sur l’arithmétique rationnelle BigInt avec arrondi officiel ROUND_HALF_UP au centième, validée sur l’exemple GS 34,95 ainsi que sur le slalom FIS masculin de Big Sky du 3 décembre 2026 (raceid=134766).',
        tableCols: ['DISC', 'DISCIPLINE', 'GROUPE', 'VALEUR F', 'PTS MAX', 'PLAFOND 2×MAX', 'LISTE 2026/27', 'RÈGLE DE MAJORATION'],
      },
      best3: {
        kicker: '03 · CALCUL DE LISTE ET MAJORATIONS',
        title: '2026/27\u00a0: 3 meilleurs résultats en technique (SL/GS) vs 2 en vitesse',
        intro:
          'Les épreuves techniques (slalom et slalom géant) calculent désormais la moyenne de vos 3 meilleurs résultats valides sur la liste active. Les épreuves de vitesse (super-G, descente et combiné alpin) demeurent sur 2 résultats. Un nombre insuffisant de résultats déclenche une majoration automatique jusqu’à complétion.',
        tableCols: ['GROUPE', 'RÉSULTATS VALIDES', 'BASE DE MOYENNE', 'MULTIPLICATEUR', 'INDICE', 'EXEMPLE CONCRET'],
        rows: [
          {
            group: 'Technique (SL, GS)',
            valid: '3+ résultats valides',
            base: 'Moyenne des 3 meilleurs',
            multiplier: '×1,00 (0\u00a0%)',
            flag: '—',
            example: '[40,00, 50,00, 60,00] → 50,00',
          },
          {
            group: 'Technique (SL, GS)',
            valid: '2 résultats valides',
            base: 'Moyenne des 2 meilleurs',
            multiplier: '×1,20 (+20\u00a0%)',
            flag: '^',
            example: '[40,00, 50,00] → 45,00 × 1,20 = 54,00',
          },
          {
            group: 'Technique (SL, GS)',
            valid: '1 résultat valide',
            base: 'Score unique',
            multiplier: '×1,44 (+44\u00a0%)',
            flag: '^^',
            example: '[40,00] → 40,00 × 1,44 = 57,60',
          },
          {
            group: 'Vitesse (SG, DH, AC)',
            valid: '2+ résultats valides',
            base: 'Moyenne des 2 meilleurs',
            multiplier: '×1,00 (0\u00a0%)',
            flag: '—',
            example: '[65,00, 75,00] → 70,00',
          },
          {
            group: 'Vitesse (SG, DH, AC)',
            valid: '1 résultat valide',
            base: 'Score unique',
            multiplier: '×1,20 (+20\u00a0%)',
            flag: '+',
            example: '[65,00] → 65,00 × 1,20 = 78,00',
          },
        ],
        calloutTitle: 'Conseil d’entraîneur pour la saison technique',
        calloutBody:
          'Avec la règle des 3 meilleurs résultats, n’avoir qu’un seul résultat entraîne une majoration de +44\u00a0% au lieu de +20\u00a0%. Un unique 40,00 GS devient 57,60 sur la liste et pénalise l’ordre de départ pour toute la suite. Boucler rapidement 3 manches complètes en SL et 3 en GS efface ces majorations dès le début de saison.',
      },
      penalty: {
        kicker: '04 · FORMULE DE PÉNALITÉ 2026/27 ET ORDRE D’OPÉRATIONS',
        title: 'Additionneur +8,00 appliqué AVANT les planchers de catégorie (L0–L4)',
        intro:
          'La formule officielle 2026/27 additionne les 5 meilleurs points de liste FIS du top 10 à l’arrivée (A) et les 5 meilleurs au départ (B), soustrait les points de course des 5 skieurs retenus en A (C), divise par 10, ajoute Z (0,00), puis ajoute l’additionneur de catégorie (+8,00 pour les niveaux 2 à 4) AVANT d’appliquer le plancher minimal.',
        formulaPenalty: 'Pénalité = clamp((A + B − C) / 10 + Z + Additionneur, min_catégorie, max_catégorie)',
        bullets: [
          'A = Somme des 5 plus bas points de liste FIS parmi les 10 premiers classés (chacun plafonné au Max de la discipline). En cas d’égalité pour la 5e place, l’art. 4.4.6 retient le coureur ayant les points de course les plus élevés.',
          'B = Somme des 5 plus bas points de liste FIS parmi tous les skieurs ayant pris le départ (hors DNS, DNS1, NPS, ABS\u00a0; plafonnés au Max).',
          'C = Somme des points de course des 5 mêmes skieurs retenus pour A.',
          'Z = 0,00 dans toutes les disciplines alpines sur les listes FIS 2026/27.',
          'Règle de sécurité 2×Max\u00a0: si moins de 3 partants ou moins de 3 classés du top 10 détiennent des points FIS (< 999,00), la pénalité passe automatiquement au double du plafond (SL 330,00, GS 440,00, SG 540,00, DH 660,00, AC 540,00).',
        ],
        orderTitle: 'Pourquoi l’ordre compte (+8,00 AVANT le plancher)',
        orderCards: [
          {
            label: 'EXEMPLE A · AU-DESSUS DU PLANCHER (L3 FIS)',
            expr: '18,50 + 0,00 + 8,00 = 26,50',
            result: 'Pénalité finale\u00a0: 26,50',
            detail: 'Le calcul brut (18,50) est sous 23,00, mais ajouter +8,00 en premier donne 26,50, déjà au-dessus du plancher de 23,00. Plafonner avant l’addition donnerait à tort 31,00.',
          },
          {
            label: 'EXEMPLE B · RAMENÉ AU PLANCHER (L3 FIS)',
            expr: '12,00 + 0,00 + 8,00 = 20,00 → 23,00',
            result: 'Pénalité finale\u00a0: 23,00',
            detail: 'Même après +8,00, le résultat (20,00) reste sous le plancher L3 FIS de 23,00\u00a0; il est donc ramené à 23,00.',
          },
        ],
        catTableTitle: 'Planchers et additionneurs officiels par catégorie 2026/27 (L0–L4)',
        catTableCols: ['NIVEAU', 'CODES', 'CATÉGORIE', 'PLANCHER MIN', 'ADD. 2026/27', 'PLAFOND MAX'],
      },
      u18: {
        kicker: '05 · GUIDE DE TRANSITION 1RE ANNÉE U18 QUÉBEC ET CANADA',
        title: 'Réussir sa première saison sur les points FIS (parents et athlètes)',
        intro:
          'Passer du circuit provincial U16 au FIS U18+ (16 ans et plus, cohorte 2010 et moins en 2026/27) représente le plus grand changement administratif et tactique du ski alpin canadien. Cette feuille de route aide les familles à gérer les attentes et bâtir une progression durable.',
        steps: [
          {
            title: '1. Inscription et activation du code FIS',
            body: 'Avant toute course sanctionnée, l’athlète s’inscrit auprès de son club, de Ski Québec alpin (SQA) ou de sa fédération provinciale (PTSO), puis d’Alpine Canada Alpin (ACA), afin d’activer une licence FIS internationale (généralement 7 chiffres\u00a0; les anciens codes à 5–6 chiffres demeurent valides).',
          },
          {
            title: '2. Départ à 999,00 et gestion des gros dossards',
            body: 'Les recrues amorcent la saison sans points (999,00), avec des dossards tardifs sur des pistes parfois marquées. L’objectif du début d’hiver vise une exécution propre et deux manches complètes plutôt que le duel immédiat avec les coureurs Nor-Am partant dans le premier groupe.',
          },
          {
            title: '3. Valider 3 résultats techniques avant de prendre tous les risques',
            body: 'Avec la règle 2026/27 sur 3 résultats en SL et GS, vos 3 premières arrivées valides éliminent les majorations de +44\u00a0% (1 résultat) et +20\u00a0% (2 résultats). Assurez 3 scores solides dans chaque discipline technique tôt en saison pour stabiliser votre position de départ.',
          },
          {
            title: '4. Comprendre ENL (60,00), CHL (40,00) et NJR/FIS (23,00)',
            body: 'La catégorie Entry League (ENL) applique un plancher de 60,00 et Challenge League (CHL/CIT) un plancher de 40,00\u00a0: idéales pour accumuler l’expérience en départ. Pour faire baisser son profil à long terme, l’athlète progresse ensuite vers les plateaux NJR/FIS (plancher 23,00) et championnats nationaux (20,00).',
          },
          {
            title: '5. Homologation du matériel et fartage sans fluor',
            body: 'Vérifiez les longueurs et rayons minimaux de skis homologués FIS pour U18+ en SL, GS et SG, les casques certifiés RH2013 pour la vitesse et le géant, la protection dorsale recommandée et la conformité stricte sans fluor lors de chaque épreuve.',
          },
          {
            title: '6. Lire la liste hebdomadaire avec recul',
            body: 'Les listes paraissent chaque mardi (valides le jeudi). Évaluez la progression bloc par bloc plutôt que de surréagir à une seule course glacée ou à l’effet de l’additionneur +8,00 sur une surface difficile.',
          },
        ],
      },
      venues: {
        kicker: '06 · SITES DE L’EST DU CANADA ET FLUX NORD-AMÉRICAINS',
        title: 'Principaux sites FIS du Québec, de l’Est du Canada et du Nord-Est',
        intro:
          'Le calendrier U18/FIS du Québec et de l’Est canadien s’articule autour de montagnes dotées d’un enneigement fiable, de pistes homologuées et de déplacements Nor-Am dans le Nord-Est américain. jbrunet.com prend en charge uniquement les 4 flux nord-américains ci-dessous — aucun flux hors Amérique du Nord.',
        tableCols: ['SITE', 'RÉGION', 'DISCIPLINES', 'NIVEAUX HABITUELS', 'FLUX PRINCIPAL'],
        feedsTitle: '4 flux de chronométrage nord-américains pris en charge',
        attributionNote:
          'Vérifiez toujours les listes de départ, décisions du jury, pénalités et classements officiels directement sur le lien du chronométreur ou sur fis-ski.com. Aucune extraction automatisée (scraping) de fis-ski.com n’est effectuée.',
      },
    },
    linksHeading: 'OUTILS ET PAGES ASSOCIÉES',
    relatedLinks: [
      { href: '/calculateur-points-fis', label: 'Calculateur de points FIS (2026/27) →' },
      { href: '/fr/chrono', label: 'Salle de Chrono et pénalité en direct →' },
      { href: '/fr/coaching', label: 'Coaching U18+ et stratégie FIS →' },
      { href: '/fr/partenaires', label: 'Dossier FIS vérifié (impression 1 page) →' },
      { href: '/guides/fis-points-2026-27', label: 'English version: 2026/27 FIS Guide →' },
    ],
  },
} as const;
