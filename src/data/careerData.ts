import type { Locale } from './runStore';

export const BIB_IDENTITY = {
  nation: 'CAN',
  fisCode: '6100596',
  disciplineRole: {
    en: 'GS / HEAD COACH U18',
    fr: 'GS / ENTRAÎNEUR-CHEF U18',
  },
  compactBibLine: {
    en: 'CAN · FIS 6100596 · GS / HEAD COACH U18',
    fr: 'CAN · FIS 6100596 · GS / ENTRAÎNEUR-CHEF U18',
  },
  mobileSlimBib: 'CAN · FIS 6100596',
};

export interface NavGateItem {
  gate: string;
  gateTag?: Record<Locale, string>;
  label: Record<Locale, string>;
  href: string;
  active?: boolean;
}

export const COURSE_NAV_ITEMS: NavGateItem[] = [
  {
    gate: '00',
    label: { en: 'START GATE', fr: 'DÉPART' },
    href: '/#start-gate',
    active: true,
  },
  {
    gate: '01–08',
    label: { en: 'THE COURSE', fr: 'LE TRACÉ' },
    href: '/#course-gates',
  },
  {
    gate: 'TIMING',
    gateTag: { en: 'LIVE', fr: 'DIRECT' },
    label: { en: 'TIMING ROOM', fr: 'SALLE CHRONO' },
    href: '/hub',
  },
  {
    gate: 'CALC',
    gateTag: { en: '2026/27', fr: '2026/27' },
    label: { en: 'FIS CALC', fr: 'CALCUL FIS' },
    href: '/fis-points-calculator',
  },
  {
    gate: 'LAB',
    gateTag: { en: 'LAB', fr: 'LABO' },
    label: { en: 'COACHING', fr: 'COACHING' },
    href: '/coaching',
  },
  {
    gate: 'FINISH',
    gateTag: { en: 'DOSSIER', fr: 'DOSSIER' },
    label: { en: 'PARTNERS', fr: 'PARTENAIRES' },
    href: '/partners',
  },
];

export const HERO_COPY = {
  en: {
    specLeft: 'MONT GARCEAU, QC',
    specRight: '2026–27',
    locationTag: 'MONT GARCEAU, QC',
    runTimeLabel: 'RUN TIME',
    sectorLabel: 'SECTOR',
    routeHub: 'TIMING ROOM',
    routeCalc: 'FIS CALCULATOR',
    routeShop: 'COACHING & LAB',
    routePartners: 'PARTNERS & DOSSIER',
    routePrivacy: 'PRIVACY (LAW 25)',
    routeTerms: 'TERMS OF USE',
    routeNotFound: 'DNF / DSQ',
    gateStatusLabel: 'START WAND / GATE 00',
    menuLabel: 'MENU',
    closeLabel: 'CLOSE',
    curveLabel: 'CURVE',
    curveCloseLabel: 'HIDE',
    dockRun: 'RUN',
    dockTools: 'TIMING',
    dockShop: 'COACHING',
    dockMenu: 'MENU',
    h1First: 'JULIAN',
    h1Last: 'BRUNET',
    bestGsLabel: 'BEST GS 34.95',
    worldPeakLabel: '#459 WORLD GS',
    coachRoleShort: 'U18 HEAD COACH',
    placeholderLabel: 'PORTRAIT · 4:5',
    statement:
      'Former #459 world GS. Head Coach, U18 FIS Men at Mont Garceau. Off snow: alpine timing tools & 3D printing.',
    fallLineCta: 'GATE 01 ↓',
    toolsCta: 'TIMING ROOM →',
    scrubberTitle: 'QUICK GATE SCRUBBER',
    snowModeLabel: 'SNOW',
    darkModeLabel: 'DARK',
    snowModeAria: 'Switch to high-contrast Snow Mode',
    darkModeAria: 'Switch to Dark Mode',
    topbarAria: 'Timing bar and navigation',
    homeAria: 'Start Gate Home',
    langToggleAria: 'Toggle language between English and French',
    mobileDockAria: 'Mobile primary navigation',
    drawerAria: 'Course gates navigation',
    primaryGatesAria: 'Primary course gates',
    railAria: 'Course timing and gate navigation',
    railNavAria: 'Course gate navigation',
  },
  fr: {
    specLeft: 'MONT GARCEAU, QC',
    specRight: '2026–27',
    locationTag: 'MONT GARCEAU, QC',
    runTimeLabel: 'CHRONO',
    sectorLabel: 'SECTEUR',
    routeHub: 'SALLE DE CHRONO',
    routeCalc: 'CALCULATEUR FIS',
    routeShop: 'COACHING & LABO',
    routePartners: 'PARTENAIRES & DOSSIER',
    routePrivacy: 'CONFIDENTIALITÉ',
    routeTerms: 'CONDITIONS',
    routeNotFound: 'DNF / DSQ',
    gateStatusLabel: 'PORTILLON / PORTE 00',
    menuLabel: 'MENU',
    closeLabel: 'FERMER',
    curveLabel: 'COURBE',
    curveCloseLabel: 'MASQUER',
    dockRun: 'TRACÉ',
    dockTools: 'CHRONO',
    dockShop: 'COACHING',
    dockMenu: 'MENU',
    h1First: 'JULIAN',
    h1Last: 'BRUNET',
    bestGsLabel: 'RECORD GS 34,95',
    worldPeakLabel: '#459 MONDIAL GS',
    coachRoleShort: 'ENTRAÎNEUR-CHEF U18',
    placeholderLabel: 'PORTRAIT · 4:5',
    statement:
      'Ex-#459 mondial GS. Entraîneur-chef U18 FIS au Mont Garceau. Hors neige : outils de chrono alpin et impression 3D.',
    fallLineCta: 'PORTE 01 ↓',
    toolsCta: 'SALLE DE CHRONO →',
    scrubberTitle: 'ACCÈS RAPIDE AUX PORTES',
    snowModeLabel: 'NEIGE',
    darkModeLabel: 'SOMBRE',
    snowModeAria: 'Activer le mode Neige contraste élevé',
    darkModeAria: 'Revenir au mode Sombre',
    topbarAria: 'Barre de chronométrage et navigation',
    homeAria: 'Accueil — Portillon de départ',
    langToggleAria: 'Changer la langue entre français et anglais',
    mobileDockAria: 'Navigation mobile principale',
    drawerAria: 'Menu des portes du tracé',
    primaryGatesAria: 'Portes principales du tracé',
    railAria: 'Chronométrage et navigation du tracé',
    railNavAria: 'Navigation des portes du tracé',
  },
} as const;

export interface CourseGateStatus {
  gate: string;
  label: Record<Locale, string>;
  mobileShort: Record<Locale, string>;
  splitDelta: Record<Locale, string>;
  splitTargetSeconds: number;
}

export const COURSE_GATE_STATUSES: CourseGateStatus[] = [
  { gate: '00', label: { en: 'START WAND / GATE 00', fr: 'PORTILLON / PORTE 00' }, mobileShort: { en: 'G00 · START', fr: 'P00 · DÉPART' }, splitDelta: { en: 'READY', fr: 'PRÊT' }, splitTargetSeconds: 0 },
  { gate: '01', label: { en: 'GATE 01 / 2014–20 DLS', fr: 'PORTE 01 / 2014–20 DLS' }, mobileShort: { en: 'G01 · 2014–20', fr: 'P01 · 2014–20' }, splitDelta: { en: '+25 DLS', fr: '+25 DLS' }, splitTargetSeconds: 6.4 },
  { gate: '02', label: { en: 'GATE 02 / 2020–21 U18', fr: 'PORTE 02 / 2020–21 U18' }, mobileShort: { en: 'G02 · 2020–21', fr: 'P02 · 2020–21' }, splitDelta: { en: '0 STARTS', fr: '0 DÉPART' }, splitTargetSeconds: 15.2 },
  { gate: '03', label: { en: 'GATE 03 / 2021–22 CHAMP', fr: 'PORTE 03 / 2021–22 CHAMP' }, mobileShort: { en: 'G03 · 2021–22', fr: 'P03 · 2021–22' }, splitDelta: { en: '#1 U18', fr: '#1 U18' }, splitTargetSeconds: 24.8 },
  { gate: '04', label: { en: 'GATE 04 / 2022–24 BREAKOUT', fr: 'PORTE 04 / 2022–24 PERCÉE' }, mobileShort: { en: 'G04 · 2022–24', fr: 'P04 · 2022–24' }, splitDelta: { en: '42.66 SL', fr: '42.66 SL' }, splitTargetSeconds: 36.1 },
  { gate: '05', label: { en: 'GATE 05 / 2024–25 #459', fr: 'PORTE 05 / 2024–25 #459' }, mobileShort: { en: 'G05 · 2024–25', fr: 'P05 · 2024–25' }, splitDelta: { en: '#459 GS', fr: '#459 GS' }, splitTargetSeconds: 47.5 },
  { gate: '06', label: { en: 'GATE 06 / 9-MO GAP', fr: 'PORTE 06 / ARRÊT 9 MOIS' }, mobileShort: { en: 'G06 · 9 MO', fr: 'P06 · 9 MOIS' }, splitDelta: { en: '284 DAYS', fr: '284 JOURS' }, splitTargetSeconds: 56.2 },
  { gate: '07', label: { en: 'GATE 07 / 34.95 PB', fr: 'PORTE 07 / 34.95 RECORD' }, mobileShort: { en: 'G07 · APR 26', fr: 'P07 · AVR 26' }, splitDelta: { en: '−1.17 PB', fr: '−1.17 REC' }, splitTargetSeconds: 63.8 },
  { gate: '08', label: { en: 'GATE 08 / U18 HEAD COACH', fr: 'PORTE 08 / COACH U18' }, mobileShort: { en: 'G08 · 2026–27', fr: 'P08 · 2026–27' }, splitDelta: { en: 'FINISH', fr: 'ARRIVÉE' }, splitTargetSeconds: 71.2 },
];

export const COURSE_TOTAL_RUN_SECONDS = 71.2;

export interface FisCurvePoint {
  id: string;
  gate: string;
  xLabel: Record<Locale, string>;
  periodLabel: Record<Locale, string>;
  gsPoints: number;
  gsRank: string;
  slPoints: number | null;
  slRank: string | null;
  isRacePbExtension?: boolean;
  note: Record<Locale, string>;
}

export const FIS_CURVE_POINTS: FisCurvePoint[] = [
  {
    id: '21-22-l11',
    gate: '03',
    xLabel: { en: '21 L11', fr: '21 L11' },
    periodLabel: { en: '2021/22 List 11 (First pts)', fr: '2021/22 Liste 11 (1ers pts)' },
    gsPoints: 127.09,
    gsRank: '#3,082',
    slPoints: 104.07,
    slRank: '#2,352',
    note: { en: 'Opening FIS points list', fr: 'Première liste avec points FIS' },
  },
  {
    id: '21-22-l21',
    gate: '03',
    xLabel: { en: '21 L21', fr: '21 L21' },
    periodLabel: { en: '2021/22 List 21 (End)', fr: '2021/22 Liste 21 (Fin)' },
    gsPoints: 58.88,
    gsRank: '#1,291',
    slPoints: 70.61,
    slRank: '#1,690',
    note: { en: 'U18 Super Series #1 overall', fr: 'Champion Super Série U18' },
  },
  {
    id: '22-23-l22',
    gate: '04',
    xLabel: { en: '22 L22', fr: '22 L22' },
    periodLabel: { en: '2022/23 List 22 (End)', fr: '2022/23 Liste 22 (Fin)' },
    gsPoints: 47.45,
    gsRank: '#880',
    slPoints: 61.38,
    slRank: '#1,417',
    note: { en: 'S1 Racing + EU tour start', fr: 'S1 Racing + tournée EUR' },
  },
  {
    id: '23-24-l22',
    gate: '04',
    xLabel: { en: '23 L22', fr: '23 L22' },
    periodLabel: { en: '2023/24 List 22 (End)', fr: '2023/24 Liste 22 (Fin)' },
    gsPoints: 36.84,
    gsRank: '#566',
    slPoints: 43.04,
    slRank: '#834',
    note: { en: '53.5 season avg + 3 Feb podiums', fr: 'Moy. 53.5 + 3 podiums fév.' },
  },
  {
    id: '24-25-l06',
    gate: '05',
    xLabel: { en: '24 L06', fr: '24 L06' },
    periodLabel: { en: '2024/25 List 6 (Peak)', fr: '2024/25 Liste 6 (Sommet)' },
    gsPoints: 36.84,
    gsRank: '#459',
    slPoints: 43.04,
    slRank: '#647',
    note: { en: 'Top 500 world GS (Lists 5–13)', fr: 'Top 500 mondial GS (Listes 5–13)' },
  },
  {
    id: '25-26-pb',
    gate: '07',
    xLabel: { en: 'APR 26', fr: 'AVR 26' },
    periodLabel: { en: 'Apr 11, 2026 MSA Race PB', fr: '11 avr. 2026 Record MSA' },
    gsPoints: 34.95,
    gsRank: '12th',
    slPoints: null,
    slRank: null,
    isRacePbExtension: true,
    note: { en: 'Single-race PB (-1.17 vs 36.12)', fr: 'Record course (-1.17 vs 36.12)' },
  },
];

export function getMatchedFisCurvePoint(
  activeGate: string,
  progress: number
): FisCurvePoint {
  if (activeGate === '07' || activeGate === '08') {
    return FIS_CURVE_POINTS[5];
  }
  if (activeGate === '05' || activeGate === '06') {
    return FIS_CURVE_POINTS[4];
  }
  if (activeGate === '04') {
    return progress >= 0.44 ? FIS_CURVE_POINTS[3] : FIS_CURVE_POINTS[2];
  }
  if (activeGate === '03') {
    return progress >= 0.24 ? FIS_CURVE_POINTS[1] : FIS_CURVE_POINTS[0];
  }
  return FIS_CURVE_POINTS[0];
}

export interface DisciplineSplitRow {
  code: 'GS' | 'SL' | 'SG';
  name: Record<Locale, string>;
  entries: number;
  finishes: number;
  top10: string;
  avgPts: string;
  bestPts: string;
  bestNote: Record<Locale, string>;
}

export const DISCIPLINE_SPLITS: DisciplineSplitRow[] = [
  {
    code: 'GS',
    name: { en: 'Giant Slalom', fr: 'Slalom géant' },
    entries: 72,
    finishes: 50,
    top10: '21',
    avgPts: '58.5',
    bestPts: '34.95',
    bestNote: { en: '12th MSA · Apr 11, 2026', fr: '12e MSA · 11 avr 2026' },
  },
  {
    code: 'SL',
    name: { en: 'Slalom', fr: 'Slalom' },
    entries: 72,
    finishes: 43,
    top10: '11',
    avgPts: '68.2',
    bestPts: '42.66',
    bestNote: { en: '7th Passo Furcia · Nov–Dec 2023', fr: '7e Passo Furcia · Nov–Déc 2023' },
  },
  {
    code: 'SG',
    name: { en: 'Super-G', fr: 'Super-G' },
    entries: 3,
    finishes: 3,
    top10: '1',
    avgPts: '—',
    bestPts: '85.50',
    bestNote: { en: '36th Nor-Am Panorama / 10th Whiteface', fr: '36e Nor-Am Panorama / 10e Whiteface' },
  },
];

export interface DlsSeasonRow {
  ladderId: string;
  season: string;
  bracket: Record<Locale, string>;
  finalDate: Record<Locale, string>;
  overallRank: string;
  cohortRank: string;
  points: string;
  meta: Record<Locale, string>;
}

export const DLS_SEASONS: DlsSeasonRow[] = [
  {
    ladderId: '14-15',
    season: '2014–15',
    bracket: { en: 'U12 Yr 1', fr: 'U12 An 1' },
    finalDate: { en: 'Mar 8, 2015', fr: '8 mar 2015' },
    overallRank: '#29',
    cohortRank: '#4',
    points: '728',
    meta: { en: 'TREMB baseline', fr: 'TREMB recrue' },
  },
  {
    ladderId: '15-16',
    season: '2015–16',
    bracket: { en: 'U12 Yr 2', fr: 'U12 An 2' },
    finalDate: { en: 'Mar 6, 2016', fr: '6 mar 2016' },
    overallRank: '#4',
    cohortRank: '#3',
    points: '2,030',
    meta: { en: '+25 overall', fr: '+25 général' },
  },
  {
    ladderId: '16-17',
    season: '2016–17',
    bracket: { en: 'U14 Yr 1', fr: 'U14 An 1' },
    finalDate: { en: 'Mar 13, 2017', fr: '13 mar 2017' },
    overallRank: '#13',
    cohortRank: '#3',
    points: '858',
    meta: { en: 'U14 baseline', fr: 'U14 recrue' },
  },
  {
    ladderId: '17-18',
    season: '2017–18',
    bracket: { en: 'U14 Yr 2', fr: 'U14 An 2' },
    finalDate: { en: 'Mar 19, 2018', fr: '19 mar 2018' },
    overallRank: '#3',
    cohortRank: '#3',
    points: '2,120',
    meta: { en: 'Overall podium', fr: 'Podium général' },
  },
  {
    ladderId: '18-19',
    season: '2018–19',
    bracket: { en: 'U16 Yr 1', fr: 'U16 An 1' },
    finalDate: { en: 'Mar 3, 2019', fr: '3 mar 2019' },
    overallRank: '#8',
    cohortRank: '#3',
    points: '1,130',
    meta: { en: 'U16 baseline', fr: 'U16 recrue' },
  },
  {
    ladderId: '19-20',
    season: '2019–20',
    bracket: { en: 'U16 Yr 2', fr: 'U16 An 2' },
    finalDate: { en: 'Mar 12, 2020', fr: '12 mar 2020' },
    overallRank: '#2',
    cohortRank: '#2',
    points: '1,700',
    meta: { en: 'Vice-Champion', fr: 'Vice-champion' },
  },
];

export interface ComebackRaceRow {
  date: Record<Locale, string>;
  venue: string;
  event: Record<Locale, string>;
  result: Record<Locale, string>;
  points: Record<Locale, string>;
  isBest?: boolean;
}

export const COMEBACK_LOG_2026: ComebackRaceRow[] = [
  {
    date: { en: 'Jan 22, 2026', fr: '22 jan 2026' },
    venue: 'Mont Garceau',
    event: { en: 'FIS GS', fr: 'GS FIS' },
    result: { en: 'DNF2', fr: 'DNF2' },
    points: { en: '—', fr: '—' },
  },
  {
    date: { en: 'Jan 23, 2026', fr: '23 jan 2026' },
    venue: 'Mont Garceau',
    event: { en: 'FIS GS', fr: 'GS FIS' },
    result: { en: '14th', fr: '14e' },
    points: { en: '46.35', fr: '46.35' },
  },
  {
    date: { en: 'Apr 09, 2026', fr: '09 avr 2026' },
    venue: 'Le Relais',
    event: { en: 'FIS SL', fr: 'SL FIS' },
    result: { en: '38th', fr: '38e' },
    points: { en: '74.02', fr: '74.02' },
  },
  {
    date: { en: 'Apr 10, 2026', fr: '10 avr 2026' },
    venue: 'Le Relais',
    event: { en: 'FIS SL', fr: 'SL FIS' },
    result: { en: '33rd', fr: '33e' },
    points: { en: '66.58', fr: '66.58' },
  },
  {
    date: { en: 'Apr 11, 2026', fr: '11 avr 2026' },
    venue: 'Mont Sainte-Anne',
    event: { en: 'FIS GS', fr: 'GS FIS' },
    result: { en: '12th', fr: '12e' },
    points: { en: '34.95 PB', fr: '34.95 RECORD' },
    isBest: true,
  },
  {
    date: { en: 'Apr 12, 2026', fr: '12 avr 2026' },
    venue: 'Mont Sainte-Anne',
    event: { en: 'FIS GS', fr: 'GS FIS' },
    result: { en: 'DNF2', fr: 'DNF2' },
    points: { en: '—', fr: '—' },
  },
];

export const COURSE_COPY = {
  en: {
    gatePrefix: 'GATE',
    boardTitle: 'SPLIT TELEMETRY',
    curveLegendGs: 'GS',
    curveLegendSl: 'SL',
    activeSplitLabel: 'ACTIVE SPLIT',
    mobileExpandChart: 'DATA +',
    mobileCollapseChart: 'DATA −',
    disciplineHeading: 'FIS CAREER SPLITS (147 ENTRIES)',
    disciplineCols: ['DISC', 'ENT / FIN', 'TOP 10', 'AVG', 'BEST PTS'],
    gates: {
      g01: {
        num: '01',
        years: '2014–2020',
        title: 'Laurentian Circuit Ladder',
        copy: 'Six seasons at Mont-Tremblant. Second-year peaks every bracket: #4 U12, #3 U14, #2 U16.',
        cols: ['SEASON / AGE', 'OVERALL', '2004', 'PTS', 'NOTES'],
      },
      g02: {
        num: '02',
        years: '2020–2021',
        title: 'Zero Starts',
        bigNum: '0',
        bigUnit: 'OFFICIAL FIS STARTS',
        copy: 'First FIS U18 winter with my father coaching. Pandemic cancellations cleared the calendar.',
      },
      g03: {
        num: '03',
        years: '2021–2022',
        title: 'Quebec U18 Super Series Champion',
        copy: 'Opened at 127.09 GS, won #1 U18 overall, and took Georgian Peaks (Jan 2022).',
        highlights: [
          '33 entries · 22 fin',
          '127.09 → 58.88 GS',
          '56.60 race best',
        ],
        logToggle: '2021–22 SEASON LOG',
        rows: [
          { k: 'SEASON LOG', v: '33 entries · 22 fin · 2 top-5 · 7 top-10 · Georgian Peaks win (61.16)' },
          { k: 'LIST DROP', v: '127.09 (#3,082) → 58.88 (#1,291) GS · 56.60 race best' },
          { k: 'SPRING', v: 'Tremblant GS 5th (Apr 9) · Nationals Panorama SL 24th / GS 29th' },
        ],
        placeholderLabel: 'SUPER SERIES · 3:2',
      },
      g04: {
        num: '04',
        years: '2022–2024',
        title: 'Physics Mentors, Europe & Breakout',
        copy: 'Joined S1 Racing for trajectory physics and biomechanics. Raced Europe and made Équipe du Québec.',
        highlights: [
          '42.66 SL PB · Passo Furcia (Nov–Dec 2023)',
          '53.5 AVG · 12 TOP-10',
          '36.12 GS · 3 FEB PODIUMS',
        ],
        logToggle: '2022–24 PODIUMS & EUROPE LOG',
        leftHead: '2023–24 PODIUMS & BESTS',
        leftRows: [
          { d: 'Feb 6, 2024', r: '2nd GS · Berkshire East (52.21 pts)' },
          { d: 'Feb 7, 2024', r: '2nd GS · Berkshire East (52.07 pts)' },
          { d: 'Feb 9, 2024', r: '3rd SL · Catamount (50.80 pts)' },
          { d: 'Mar 15, 2024', r: '7th GS · Mont Garceau (36.12 prior PB)' },
          { d: 'Mar 16 / Apr', r: '5th SL Mont La Reserve · 5th GS Stoneham (37.56)' },
        ],
        rightHead: 'EUROPE & U21 PROGRESSION',
        rightRows: [
          { k: 'ITALY 2023', v: '7th Passo Furcia SL (42.66 SL PB, Nov–Dec 2023) · 9th Kronplatz Jr' },
          { k: '2022–23', v: 'Pass Thurn & Livigno · 42 entries · 26 fin · 4th Georgian Peaks' },
          { k: '2023–24', v: '33 entries · 24 fin · 7 top-5 · 12 top-10 · 53.5 avg' },
        ],
      },
      g05: {
        num: '05',
        years: '2024–2025',
        title: 'Top 500 World, Nor-Am Pitch & Crash',
        copy: 'Held 2024–25 GS Top 500 across Lists 5–13 (#459) and raced Nor-Am until an Adstock training crash.',
        blocks: [
          { k: 'PEAK & PODIUMS', v: '37.00 Whiteface · 40.67 Garceau · 41.13 Édouard' },
          { k: 'NOR-AM PITCH', v: 'Panorama SG 85.50 / 99.73 · Sugarloaf DNQ1 / DNS' },
          { k: 'POST-CRASH', v: '37.80 Stoneham · 35th Nationals · 33 entries' },
        ],
        placeholderLabel: 'ÉQUIPE DU QUÉBEC · 16:9',
      },
      g06: {
        num: '06',
        years: 'APR 2025 – JAN 2026',
        title: 'Nine Months Off Course',
        bigValue: '9 MO',
        copy: 'Stepped away to coach at Mont Garceau. Nine months with zero gate training.',
      },
      g07: {
        num: '07',
        years: 'JAN – APR 2026',
        title: 'DNF2 to 34.95 in Eleven Weeks',
        pbSubLine: '12TH MSA · APR 11 · -1.17 VS PRIOR PB',
        ctaInspectRace: 'INSPECT CODEX 0484 TELEMETRY →',
        copy: 'Six starts, zero gate training. 12th at Mont Sainte-Anne: 34.95 PB (−1.17).',
        logToggle: '6-RACE COMEBACK LOG (JAN–APR 2026)',
        cols: ['DATE', 'VENUE', 'EVENT', 'RES', 'PTS'],
        totalsCells: [
          '147 ENTRIES · 96 FIN (65%)',
          '1 WIN · 6 PODIUMS',
          '16 TOP 5 · 33 TOP 10',
          '40 DNF · 7 DNS · 3 DNQ · 1 DSQ',
        ],
      },
      g08: {
        num: '08',
        years: '2026–2027',
        title: 'Head Coach, U18 FIS Men',
        copy: 'Leading eight first-year U18 FIS men at Mont Garceau: line geometry, video, and timing.',
        placeholderLabel: 'MONT GARCEAU · 1:1',
        ctaHub: 'TIMING ROOM →',
        ctaCalc: 'FIS POINTS CALCULATOR →',
        ctaShop: 'COACHING VOTE →',
        ctaPartners: 'PARTNERS →',
      },
    },
    swipeLedgerHint: 'SWIPE LEDGER →',
  },
  fr: {
    gatePrefix: 'PORTE',
    boardTitle: 'PASSAGES FIS',
    curveLegendGs: 'GS',
    curveLegendSl: 'SL',
    activeSplitLabel: 'PASSAGE ACTIF',
    mobileExpandChart: 'DONNÉES +',
    mobileCollapseChart: 'DONNÉES −',
    disciplineHeading: 'BILAN PAR DISCIPLINE (147 INSCRIPTIONS)',
    disciplineCols: ['DISC', 'INS / FIN', 'TOP 10', 'MOY', 'MEILLEUR'],
    gates: {
      g01: {
        num: '01',
        years: '2014–2020',
        title: 'Progression Laurentides',
        copy: 'Six saisons au Mont-Tremblant. Sommet en deuxième année partout : #4 U12, #3 U14, #2 U16.',
        cols: ['SAISON / ÂGE', 'GÉNÉRAL', '2004', 'PTS', 'NOTES'],
      },
      g02: {
        num: '02',
        years: '2020–2021',
        title: 'Zéro départ',
        bigNum: '0',
        bigUnit: 'DÉPART FIS OFFICIEL',
        copy: 'Première année FIS U18 avec mon père comme coach. La pandémie a vidé le calendrier.',
      },
      g03: {
        num: '03',
        years: '2021–2022',
        title: 'Champion Super Série Québec U18',
        copy: 'Ouverture à 127.09 GS, champion #1 U18 et première victoire FIS à Georgian Peaks.',
        highlights: [
          '33 inscriptions · 22 fin',
          '127.09 → 58.88 GS',
          '56.60 en course',
        ],
        logToggle: 'JOURNAL SAISON 2021–22',
        rows: [
          { k: 'BILAN SAISON', v: '33 inscriptions · 22 fin · 2 top-5 · 7 top-10 · Victoire Georgian Peaks (61.16)' },
          { k: 'CHUTE DE PTS', v: '127.09 (#3 082) → 58.88 (#1 291) GS · 56.60 en course' },
          { k: 'PRINTEMPS', v: 'Tremblant GS 5e (9 avr) · Nationaux Panorama SL 24e / GS 29e' },
        ],
        placeholderLabel: 'SUPER SÉRIE · 3:2',
      },
      g04: {
        num: '04',
        years: '2022–2024',
        title: 'Physique des trajectoires, Europe et percée',
        copy: 'Rejoint S1 Racing en physique des trajectoires et biomécanique. Tournée européenne et Équipe du Québec.',
        highlights: [
          '42.66 SL · Passo Furcia (nov–déc 2023)',
          '53.5 MOY · 12 TOP-10',
          '36.12 GS · 3 PODIUMS FÉV',
        ],
        logToggle: 'JOURNAL PODIUMS & EUROPE 2022–24',
        leftHead: 'PODIUMS & RECORDS 2023–24',
        leftRows: [
          { d: '6 fév 2024', r: '2e GS · Berkshire East (52.21 pts)' },
          { d: '7 fév 2024', r: '2e GS · Berkshire East (52.07 pts)' },
          { d: '9 fév 2024', r: '3e SL · Catamount (50.80 pts)' },
          { d: '15 mar 2024', r: '7e GS · Mont Garceau (36.12 ancien record)' },
          { d: '16 mar / avr', r: '5e SL Réserve · 5e GS Stoneham (37.56)' },
        ],
        rightHead: 'EUROPE & PROGRESSION U21',
        rightRows: [
          { k: 'ITALIE 2023', v: '7e SL Passo Furcia (42.66 record SL, nov–déc 2023) · 9e Jr Kronplatz' },
          { k: '2022–23', v: 'Pass Thurn & Livigno · 42 inscriptions · 26 fin · 4e Georgian Peaks' },
          { k: '2023–24', v: '33 inscriptions · 24 fin · 7 top-5 · 12 top-10 · Moy. 53.5' },
        ],
      },
      g05: {
        num: '05',
        years: '2024–2025',
        title: 'Top 500 mondial, mur Nor-Am et chute',
        copy: 'Top 500 mondial GS 2024–25 sur les listes 5–13 (#459) et circuit Nor-Am jusqu’à la chute à Adstock.',
        blocks: [
          { k: 'SOMMET & PODIUMS', v: '37.00 Whiteface · 40.67 Garceau · 41.13 Édouard' },
          { k: 'MUR NOR-AM', v: 'Panorama SG 85.50 / 99.73 · Sugarloaf DNQ1 / DNS' },
          { k: 'APRÈS-CHUTE', v: '37.80 Stoneham · 35e Nationaux · 33 inscriptions' },
        ],
        placeholderLabel: 'ÉQUIPE DU QUÉBEC · 16:9',
      },
      g06: {
        num: '06',
        years: 'AVR 2025 – JAN 2026',
        title: 'Neuf mois hors du tracé',
        bigValue: '9 MOIS',
        copy: 'Transition vers le coaching au Mont Garceau. Neuf mois sans entraînement en portes.',
      },
      g07: {
        num: '07',
        years: 'JAN – AVR 2026',
        title: 'Du DNF2 au 34.95 en 11 semaines',
        pbSubLine: '12E MSA · 11 AVR · -1.17 VS RECORD',
        ctaInspectRace: 'VOIR TÉLÉMÉTRIE CODEX 0484 →',
        copy: 'Six départs sans portes. 12e au Mont Sainte-Anne : record 34.95 (−1.17).',
        logToggle: 'JOURNAL DES 6 COURSES (JAN–AVR 2026)',
        cols: ['DATE', 'STATION', 'ÉPREUVE', 'RÉS', 'PTS'],
        totalsCells: [
          '147 INSCRIPTIONS · 96 FIN (65 %)',
          '1 VICT. · 6 PODIUMS',
          '16 TOP 5 · 33 TOP 10',
          '40 DNF · 7 DNS · 3 DNQ · 1 DSQ',
        ],
      },
      g08: {
        num: '08',
        years: '2026–2027',
        title: 'Coach-chef, U18 FIS Masculin',
        copy: 'Coach-chef de huit U18 FIS au Mont Garceau : ligne, vidéo et chronométrage.',
        placeholderLabel: 'MONT GARCEAU · 1:1',
        ctaHub: 'SALLE DE CHRONO →',
        ctaCalc: 'CALCULATEUR POINTS FIS →',
        ctaShop: 'VOTE COACHING →',
        ctaPartners: 'PARTENAIRES →',
      },
    },
    swipeLedgerHint: 'GLISSER LE TABLEAU →',
  },
} as const;

/* ---------- Contextual Split Telemetry Bay Datasets (Gates 00–08) ---------- */

export interface RankLadderPoint {
  id: string;
  seasonShort: string;
  bracket: Record<Locale, string>;
  circuit: Record<Locale, string>;
  overallRank: number | null;
  cohortRank: string | null;
  pointsText: Record<Locale, string>;
  isYr2Crest: boolean;
  isCovidGap?: boolean;
}

export const DLS_TO_U18_LADDER: RankLadderPoint[] = [
  {
    id: '14-15',
    seasonShort: '14–15',
    bracket: { en: 'U12 Yr 1', fr: 'U12 An 1' },
    circuit: { en: 'DLS', fr: 'DLS' },
    overallRank: 29,
    cohortRank: '#4',
    pointsText: { en: '728 pts', fr: '728 pts' },
    isYr2Crest: false,
  },
  {
    id: '15-16',
    seasonShort: '15–16',
    bracket: { en: 'U12 Yr 2', fr: 'U12 An 2' },
    circuit: { en: 'DLS', fr: 'DLS' },
    overallRank: 4,
    cohortRank: '#3',
    pointsText: { en: '2,030 pts', fr: '2 030 pts' },
    isYr2Crest: true,
  },
  {
    id: '16-17',
    seasonShort: '16–17',
    bracket: { en: 'U14 Yr 1', fr: 'U14 An 1' },
    circuit: { en: 'DLS', fr: 'DLS' },
    overallRank: 13,
    cohortRank: '#3',
    pointsText: { en: '858 pts', fr: '858 pts' },
    isYr2Crest: false,
  },
  {
    id: '17-18',
    seasonShort: '17–18',
    bracket: { en: 'U14 Yr 2', fr: 'U14 An 2' },
    circuit: { en: 'DLS', fr: 'DLS' },
    overallRank: 3,
    cohortRank: '#3',
    pointsText: { en: '2,120 pts', fr: '2 120 pts' },
    isYr2Crest: true,
  },
  {
    id: '18-19',
    seasonShort: '18–19',
    bracket: { en: 'U16 Yr 1', fr: 'U16 An 1' },
    circuit: { en: 'DLS', fr: 'DLS' },
    overallRank: 8,
    cohortRank: '#3',
    pointsText: { en: '1,130 pts', fr: '1 130 pts' },
    isYr2Crest: false,
  },
  {
    id: '19-20',
    seasonShort: '19–20',
    bracket: { en: 'U16 Yr 2', fr: 'U16 An 2' },
    circuit: { en: 'DLS', fr: 'DLS' },
    overallRank: 2,
    cohortRank: '#2',
    pointsText: { en: '1,700 pts', fr: '1 700 pts' },
    isYr2Crest: true,
  },
  {
    id: '20-21',
    seasonShort: '20–21',
    bracket: { en: 'U18 Yr 1', fr: 'U18 An 1' },
    circuit: { en: 'FIS COVID', fr: 'FIS COVID' },
    overallRank: null,
    cohortRank: null,
    pointsText: { en: '0 FIS starts', fr: '0 départ FIS' },
    isYr2Crest: false,
    isCovidGap: true,
  },
  {
    id: '21-22',
    seasonShort: '21–22',
    bracket: { en: 'U18 Yr 2', fr: 'U18 An 2' },
    circuit: { en: 'SQ U18', fr: 'SQ U18' },
    overallRank: 1,
    cohortRank: '#1',
    pointsText: { en: 'SQ Super Series #1', fr: 'Super Série SQ #1' },
    isYr2Crest: true,
  },
];

export interface ConsistencySeasonPoint {
  id: string;
  season: string;
  avgPts: number;
  bestPts: number;
  entries: number;
  finishes: number;
  top10: number;
  top5: number;
  note: Record<Locale, string>;
}

export const CONSISTENCY_SEASONS_21_24: ConsistencySeasonPoint[] = [
  {
    id: '21-22',
    season: '21–22',
    avgPts: 83.5,
    bestPts: 56.6,
    entries: 33,
    finishes: 22,
    top10: 7,
    top5: 2,
    note: { en: '1 win · 56.60 race best', fr: '1 victoire · 56.60 en course' },
  },
  {
    id: '22-23',
    season: '22–23',
    avgPts: 64.6,
    bestPts: 46.22,
    entries: 42,
    finishes: 26,
    top10: 3,
    top5: 1,
    note: { en: '4th Georgian Peaks · EU tour', fr: '4e Georgian Peaks · Tournée EUR' },
  },
  {
    id: '23-24',
    season: '23–24',
    avgPts: 53.5,
    bestPts: 36.12,
    entries: 33,
    finishes: 24,
    top10: 12,
    top5: 7,
    note: { en: '3 Feb podiums · 42.66 SL PB', fr: '3 podiums fév. · 42.66 record SL' },
  },
];

export interface ComebackGsTracePoint {
  id: string;
  dateLabel: Record<Locale, string>;
  venue: string;
  gsPoints: number | null;
  statusLabel: Record<Locale, string>;
  isDnf?: boolean;
  isPb?: boolean;
}

export const COMEBACK_PRIOR_GS_PB = 36.12;

export const COMEBACK_GS_TRACE_2026: ComebackGsTracePoint[] = [
  {
    id: 'jan-22',
    dateLabel: { en: 'JAN 22', fr: '22 JAN' },
    venue: 'Mont Garceau',
    gsPoints: null,
    statusLabel: { en: 'DNF2 · Return GS', fr: 'DNF2 · Retour GS' },
    isDnf: true,
  },
  {
    id: 'jan-23',
    dateLabel: { en: 'JAN 23', fr: '23 JAN' },
    venue: 'Mont Garceau',
    gsPoints: 46.35,
    statusLabel: { en: '14th · 46.35 GS', fr: '14e · 46.35 GS' },
  },
  {
    id: 'apr-11',
    dateLabel: { en: 'APR 11', fr: '11 AVR' },
    venue: 'Mont Sainte-Anne',
    gsPoints: 34.95,
    statusLabel: { en: '12th · 34.95 PB (-1.17)', fr: '12e · 34.95 RECORD (-1.17)' },
    isPb: true,
  },
  {
    id: 'apr-12',
    dateLabel: { en: 'APR 12', fr: '12 AVR' },
    venue: 'Mont Sainte-Anne',
    gsPoints: null,
    statusLabel: { en: 'DNF2 · Closing GS', fr: 'DNF2 · Dernier GS' },
    isDnf: true,
  },
];

export const TELEMETRY_BAY_COPY = {
  en: {
    g00: {
      title: 'CAREER SPLITS (147 ENTRIES)',
      cols: ['DISC', 'ENT / FIN', 'TOP 10', 'AVG', 'BEST PTS'],
      footer: '96 FIN (65%) · 1 WIN · 6 PODIUMS',
    },
    g01: {
      title: 'RANK LADDER (2014–22)',
      legendCrest: 'YR-2: #4 → #3 → #2 → #1 U18',
      legendSeason: 'ALL SEASONS',
      circuitLeft: 'DLS',
      circuitRight: 'SQ U18',
      covidNote: '20–21: 0 STARTS (COVID)',
      selectHint: 'SELECT SEASON',
      overallWord: 'OVERALL',
      cohortWord: '2004',
    },
    g02: {
      title: '2020–21 LOG',
      zeroBadge: '0',
      zeroUnit: 'STARTS · COVID-19',
      rows: [
        { k: 'CLUB', v: 'Mont-Tremblant (TREMB)' },
        { k: 'STATUS', v: 'FIS U18 Yr 1 · Season Cancelled' },
      ],
    },
    g03: {
      title: '2021–22 CONVERSION',
      funnelText: '33 ENT → 22 FIN (67%) → 7 T10 → 2 T5 → 1 WIN',
      funnelSegments: [
        { label: '22 FIN (67%)', pct: 66.7, tone: 'ink' },
        { label: '7 T10', pct: 21.2, tone: 'gold' },
        { label: '2 T5', pct: 6.1, tone: 'accent' },
        { label: '1 WIN', pct: 3.0, tone: 'accent' },
      ],
      rows: [
        { k: 'GS DROP', v: '127.09 → 58.88 (#1 U18)' },
        { k: 'PACE', v: '56.60 race best · 83.5 avg' },
      ],
    },
    g04: {
      title: '3-SEASON PACE (2021–24)',
      legendAvg: 'AVG (83.5 → 53.5)',
      legendBest: 'BEST (56.60 → 36.12)',
      finWord: 'FIN',
      avgWord: 'AVG',
      bestWord: 'BEST',
      footer: '23–24: 12 TOP-10 · 7 TOP-5 · 42.66 SL PB',
    },
    g05: {
      title: '2024–25 TELEMETRY',
      rows: [
        { k: 'GS PEAK', v: '#459 · Lists 5–13 (36.84)' },
        { k: 'NOR-AM SG', v: '85.50 PB · 99.73 (Panorama)' },
        { k: 'PRE / POST', v: '37.00 Whiteface → 37.80 Stoneham' },
      ],
    },
    g06: {
      title: 'OFF-COURSE GAP',
      bigMetric: '284 DAYS',
      bigUnit: '0 GATE SESSIONS',
      rows: [
        { k: 'WINDOW', v: 'Apr 2025 → Jan 2026 · Garceau U16' },
      ],
    },
    g07: {
      title: '11-WEEK COMEBACK (2026)',
      thresholdLabel: '36.12 PRIOR PB',
      pbBadge: '34.95 PB (-1.17)',
      slInterlude: 'SL: APR 9–10 LE RELAIS · 74.02 → 66.58',
    },
    g08: {
      title: 'CAREER FINISH · 2026–27',
      cols: ['DISC', 'ENT / FIN', 'TOP 10', 'AVG', 'BEST PTS'],
      totals: '147 ENT · 96 FIN (65%) · 6 PODIUMS',
      roster: 'ROSTER: 8 FIRST-YEAR U18 FIS · GARCEAU',
    },
  },
  fr: {
    g00: {
      title: 'BILAN (147 INSCRIPTIONS)',
      cols: ['DISC', 'INS / FIN', 'TOP 10', 'MOY', 'MEILLEUR'],
      footer: '96 FIN (65 %) · 1 VICT. · 6 PODIUMS',
    },
    g01: {
      title: 'RANGS (2014–22)',
      legendCrest: 'AN 2 : #4 → #3 → #2 → #1 U18',
      legendSeason: 'TOUTES SAISONS',
      circuitLeft: 'DLS',
      circuitRight: 'SQ U18',
      covidNote: '20–21 : 0 DÉPART (COVID)',
      selectHint: 'CHOISIR UNE SAISON',
      overallWord: 'GÉNÉRAL',
      cohortWord: '2004',
    },
    g02: {
      title: 'JOURNAL 2020–21',
      zeroBadge: '0',
      zeroUnit: 'DÉPART · COVID-19',
      rows: [
        { k: 'CLUB', v: 'Mont-Tremblant (TREMB)' },
        { k: 'STATUT', v: 'FIS U18 An 1 · Saison annulée' },
      ],
    },
    g03: {
      title: 'CONVERSION 2021–22',
      funnelText: '33 INS → 22 FIN (67 %) → 7 T10 → 2 T5 → 1 VICT.',
      funnelSegments: [
        { label: '22 FIN (67 %)', pct: 66.7, tone: 'ink' },
        { label: '7 T10', pct: 21.2, tone: 'gold' },
        { label: '2 T5', pct: 6.1, tone: 'accent' },
        { label: '1 VICT.', pct: 3.0, tone: 'accent' },
      ],
      rows: [
        { k: 'CHUTE GS', v: '127.09 → 58.88 (#1 U18)' },
        { k: 'RYTHME', v: '56.60 en course · 83.5 moy.' },
      ],
    },
    g04: {
      title: 'CONSTANCE 3 SAISONS (2021–24)',
      legendAvg: 'MOY (83.5 → 53.5)',
      legendBest: 'REC (56.60 → 36.12)',
      finWord: 'ARR',
      avgWord: 'MOY',
      bestWord: 'REC',
      footer: '23–24 : 12 TOP-10 · 7 TOP-5 · 42.66 SL',
    },
    g05: {
      title: 'TÉLÉMÉTRIE 2024–25',
      rows: [
        { k: 'SOMMET GS', v: '#459 · Listes 5–13 (36.84)' },
        { k: 'NOR-AM SG', v: '85.50 PB · 99.73 (Panorama)' },
        { k: 'AVANT / APRÈS', v: '37.00 Whiteface → 37.80 Stoneham' },
      ],
    },
    g06: {
      title: 'ARRÊT HORS PORTES',
      bigMetric: '284 JOURS',
      bigUnit: '0 SESSION EN PORTES',
      rows: [
        { k: 'PÉRIODE', v: 'Avr 2025 → Jan 2026 · Garceau U16' },
      ],
    },
    g07: {
      title: 'RETOUR 11 SEMAINES (2026)',
      thresholdLabel: '36.12 ANCIEN REC.',
      pbBadge: '34.95 RECORD (-1.17)',
      slInterlude: 'SL : 9–10 AVR LE RELAIS · 74.02 → 66.58',
    },
    g08: {
      title: 'BILAN FINAL · 2026–27',
      cols: ['DISC', 'INS / FIN', 'TOP 10', 'MOY', 'MEILLEUR'],
      totals: '147 INS · 96 FIN (65 %) · 6 PODIUMS',
      roster: 'GROUPE : 8 U18 FIS 1RE ANNÉE · GARCEAU',
    },
  },
} as const;

export const RUN_EXPERIENCE_COPY = {
  en: {
    sfxOn: 'SFX ON',
    sfxOff: 'SFX OFF',
    sfxHeroOn: 'AUDIO ON',
    sfxHeroOff: 'AUDIO OFF',
    edgeLoad: 'EDGE',
    gatesUnit: 'GATES',
    keysHint: 'KEYS 0–8 · [ ] · ON',
    keysOffHint: 'KEYS 0–8 · [ ] · OFF',
    keysToggleAria: 'Toggle single-key gate navigation shortcuts (0–8, [ and ])',
    finishBeam: 'FINISH BEAM',
    paceDownhill: 'DOWNHILL PACE',
    paceRace: 'GS RACE PACE',
    paceInspect: 'COURSE INSPECTION',
    rerunBtn: '↺ RE-RUN',
  },
  fr: {
    sfxOn: 'SON ACTIF',
    sfxOff: 'SON COUPÉ',
    sfxHeroOn: 'AUDIO ACTIF',
    sfxHeroOff: 'AUDIO COUPÉ',
    edgeLoad: 'CARRE',
    gatesUnit: 'PORTES',
    keysHint: 'TOUCHES 0–8 · [ ] · ACTIF',
    keysOffHint: 'TOUCHES 0–8 · [ ] · DÉSACT.',
    keysToggleAria: 'Activer ou désactiver les raccourcis clavier des portes (0–8, [ et ])',
    finishBeam: 'CELLULE ARRIVÉE',
    paceDownhill: 'DESCENTE RAPIDE',
    paceRace: 'RYTHME GS',
    paceInspect: 'RECONNAISSANCE',
    rerunBtn: '↺ RELANCER',
  },
} as const;


