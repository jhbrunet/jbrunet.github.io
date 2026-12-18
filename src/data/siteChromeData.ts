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
    gate: 'COURSE',
    label: { en: 'COURSE', fr: 'PARCOURS' },
    href: '/',
    active: true,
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
  { gate: '04', label: { en: 'GATE 04 / 2022–24 BREAKOUT', fr: 'PORTE 04 / 2022–24 PERCÉE' }, mobileShort: { en: 'G04 · 2022–24', fr: 'P04 · 2022–24' }, splitDelta: { en: '42.66 SL', fr: '42,66 SL' }, splitTargetSeconds: 36.1 },
  { gate: '05', label: { en: 'GATE 05 / 2024–25 #459', fr: 'PORTE 05 / 2024–25 #459' }, mobileShort: { en: 'G05 · 2024–25', fr: 'P05 · 2024–25' }, splitDelta: { en: '#459 GS', fr: '#459 GS' }, splitTargetSeconds: 47.5 },
  { gate: '06', label: { en: 'GATE 06 / 9-MO GAP', fr: 'PORTE 06 / ARRÊT 9 MOIS' }, mobileShort: { en: 'G06 · 9 MO', fr: 'P06 · 9 MOIS' }, splitDelta: { en: '284 DAYS', fr: '284 JOURS' }, splitTargetSeconds: 56.2 },
  { gate: '07', label: { en: 'GATE 07 / 34.95 PB', fr: 'PORTE 07 / 34,95 RECORD' }, mobileShort: { en: 'G07 · APR 26', fr: 'P07 · AVR 26' }, splitDelta: { en: '−1.17 PB', fr: '−1,17 REC' }, splitTargetSeconds: 63.8 },
  { gate: '08', label: { en: 'GATE 08 / U18 HEAD COACH', fr: 'PORTE 08 / ENTRAÎNEUR-CHEF U18' }, mobileShort: { en: 'G08 · 2026–27', fr: 'P08 · 2026–27' }, splitDelta: { en: 'FINISH', fr: 'ARRIVÉE' }, splitTargetSeconds: 71.2 },
];

export const RUN_EXPERIENCE_COPY = {
  en: {
    sfxOn: 'SFX ON',
    sfxOff: 'SFX OFF',
    sfxHeroOn: 'AUDIO ON',
    sfxHeroOff: 'AUDIO OFF',
    edgeLoad: 'EDGE',
    gatesUnit: 'GATES',
    keysHint: 'KEYS ON',
    keysOffHint: 'KEYS OFF',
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
    keysHint: 'RACCOURCIS\u00a0: ON',
    keysOffHint: 'RACCOURCIS\u00a0: OFF',
    keysToggleAria: 'Activer ou désactiver les raccourcis clavier des portes (0–8, [ et ])',
    finishBeam: 'CELLULE ARRIVÉE',
    paceDownhill: 'DESCENTE RAPIDE',
    paceRace: 'RYTHME GS',
    paceInspect: 'RECONNAISSANCE',
    rerunBtn: '↺ RELANCER',
  },
} as const;
