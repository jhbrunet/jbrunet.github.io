import type {
  Article,
  BreadcrumbList,
  ContactPage,
  FAQPage,
  Graph,
  ListItem,
  Person,
  ProfilePage,
  Question,
  Service,
  WebApplication,
  WebPage,
  WebSite,
} from 'schema-dts';
import { SITE_URL, toAbsoluteUrl, toFragmentId } from '@/lib/routes';
import type { Locale } from './runStore';
import { COACHING_COPY, COURSE_ORDER } from './coachingData';

export { SITE_URL };

export const PERSON_IDENTITY = {
  name: 'Julian Brunet',
  fullName: 'Julian Hyun Brunet',
  givenName: 'Julian',
  additionalName: 'Hyun',
  familyName: 'Brunet',
  alternateNames: [
    'Julian Hyun Brunet',
    'Julian Hyun',
    'jbrunet',
    'J. Brunet',
    'kingjulianhq',
  ],
  fisCode: '6100596',
  fisCompetitorId: '256564',
  email: 'coach@jbrunet.com',
  jobTitle: 'Head Coach, U18 FIS Men',
  club: 'Club de Ski Mont Garceau',
  alumniTeam: 'Équipe du Québec — Ski Alpin',
  portraitUrl: `${SITE_URL}/media/hero/hero-portrait.webp`,
  sameAs: [
    'https://www.fis-ski.com/DB/general/athlete-biography.html?sectorcode=al&competitorid=256564',
    'https://www.linkedin.com/in/julian-hyun-brunet',
    'https://github.com/jhbrunet',
    'https://www.instagram.com/julian.hyun.brunet/',
    'https://www.instagram.com/kingjulianhq/',
    'https://www.tiktok.com/@kingjulianhq',
  ],
} as const;

export const FIS_DISCIPLINE_TABLE = [
  {
    code: 'SL',
    name: { en: 'Slalom', fr: 'Slalom' },
    fValue: 730,
    maxPoints: '165.00',
    doubleMax: '330.00',
    listSlots2027: { en: 'Best 3', fr: '3 meilleurs' },
  },
  {
    code: 'GS',
    name: { en: 'Giant Slalom', fr: 'Slalom Géant' },
    fValue: 1010,
    maxPoints: '220.00',
    doubleMax: '440.00',
    listSlots2027: { en: 'Best 3', fr: '3 meilleurs' },
  },
  {
    code: 'SG',
    name: { en: 'Super-G', fr: 'Super-G' },
    fValue: 1190,
    maxPoints: '270.00',
    doubleMax: '540.00',
    listSlots2027: { en: 'Best 2', fr: '2 meilleurs' },
  },
  {
    code: 'DH',
    name: { en: 'Downhill', fr: 'Descente' },
    fValue: 1250,
    maxPoints: '330.00',
    doubleMax: '660.00',
    listSlots2027: { en: 'Best 2', fr: '2 meilleurs' },
  },
  {
    code: 'AC',
    name: { en: 'Alpine Combined', fr: 'Combiné Alpin' },
    fValue: 1360,
    maxPoints: '270.00',
    doubleMax: '540.00',
    listSlots2027: { en: 'Best 2', fr: '2 meilleurs' },
  },
] as const;

export const FIS_CATEGORY_FLOORS = [
  {
    level: 'L0',
    codes: 'OWG, WSC, WC',
    label: { en: 'Olympics, World Champs, World Cup', fr: 'JO, Mondiaux, Coupe du monde' },
    minPenalty: '0.00',
    adder2027: '+0.00',
  },
  {
    level: 'L1',
    codes: 'NAC, EC, WJC, YOG, ANC, SAC, FEC',
    label: { en: 'Nor-Am, Europa Cup, World Juniors, YOG', fr: 'Nor-Am, Coupe d’Europe, Mondiaux Juniors, JOJ' },
    minPenalty: '15.00',
    adder2027: '+0.00',
  },
  {
    level: 'L1-EQUA',
    codes: 'EQUA',
    label: { en: 'Europa Cup Qualification', fr: 'Qualification Coupe d’Europe (EQUA)' },
    minPenalty: '23.00',
    adder2027: '+0.00',
  },
  {
    level: 'L2',
    codes: 'NC, NJC',
    label: { en: 'National & National Junior Championships', fr: 'Championnats nationaux et nationaux juniors' },
    minPenalty: '20.00',
    adder2027: '+8.00',
  },
  {
    level: 'L3',
    codes: 'FIS, NJR, JUN, UNI',
    label: { en: 'Standard FIS, Junior & University', fr: 'FIS standard, Junior et Universitaire' },
    minPenalty: '23.00',
    adder2027: '+8.00',
  },
  {
    level: 'L3-CHL',
    codes: 'CHL, CIT, CITWC',
    label: { en: 'Challenge League (legacy Citizen)', fr: 'Ligue Challenge (anciennement Citadin)' },
    minPenalty: '40.00',
    adder2027: '+8.00',
  },
  {
    level: 'L4',
    codes: 'ENL',
    label: { en: 'Entry League FIS', fr: 'FIS Entry League (ENL)' },
    minPenalty: '60.00',
    adder2027: '+8.00',
  },
] as const;

export interface SeoFaqItem {
  q: string;
  a: string;
  link?: { href: string; label: string };
}

export const CALC_GUIDE_COPY = {
  en: {
    pageTag: 'FIS POINTS ENGINE · 2026/27',
    h1: 'FIS POINTS CALCULATOR',
    subtitle:
      'Free 2026/27 alpine ski racing FIS points calculator by Julian Brunet (FIS 6100596): compute exact race points, FIS penalty with the +8.00 adder, Run 2 target times, and Best-3 next-list projections.',
    liveCta: 'OPEN LIVE RACE TIMING →',
    switchLocaleLabel: 'FR · CALCULATEUR POINTS FIS',
    switchLocaleHref: '/calculateur-points-fis',
    quickNavLabel: 'Calculator sections',
    quickLinks: [
      { href: '#fis-formula', label: 'RACE POINTS FORMULA' },
      { href: '#fis-f-values', label: 'F-VALUES TABLE' },
      { href: '#fis-penalty-rules', label: '2026/27 PENALTY & +8 ADDER' },
      { href: '#fis-faq', label: 'FIS POINTS FAQ' },
    ],
    formulaKicker: '01 · OFFICIAL ALPINE SKI POINTS EQUATION',
    formulaTitle: 'How Are FIS Ski Points Calculated?',
    formulaLead:
      'Every finisher in an alpine FIS race earns Race Points from their time gap behind the race winner, then adds the official Race Penalty to get their final FIS score. Lower points are better (0.00 is World Cup leader pace).',
    formulaExpr: 'P = ((Tx / T0) − 1) × F',
    totalExpr: 'Total FIS Score = Race Points (P) + Race Penalty',
    formulaVars: [
      { sym: 'Tx', desc: 'Your total race time in seconds (e.g., 1:41.00 = 101.00 s).' },
      { sym: 'T0', desc: 'Winning time of the race in seconds (e.g., 1:40.00 = 100.00 s).' },
      { sym: 'F', desc: 'Official FIS discipline factor (SL 730, GS 1010, SG 1190, DH 1250, AC 1360).' },
    ],
    workedTitle: 'Worked Giant Slalom Example (34.95 FIS Points)',
    workedBody:
      'Suppose the Giant Slalom (F = 1010) winner finishes in T0 = 1:40.00 (100.00 s), you finish 1.00 s back in Tx = 1:41.00 (101.00 s), and the race penalty is 24.85. Your race points are ((101.00 / 100.00) − 1) × 1010 = 10.10. Adding the 24.85 penalty yields a 34.95 FIS GS result.',
    fTableKicker: '02 · 2026/27 ALPINE DISCIPLINE CONSTANTS',
    fTableTitle: 'Official FIS F-Values, Max Points & Best-3 Counting Slots',
    fTableCols: ['DISC', 'DISCIPLINE', 'F-VALUE', 'MAX PTS', '2×MAX CAP', '2026/27 LIST'],
    penaltyKicker: '03 · RACE PENALTY & 2026/27 RULE UPDATES',
    penaltyTitle: 'How the FIS Penalty Formula Works (A + B − C) / 10',
    penaltyExpr: 'Penalty = (A + B − C) / 10 + Z + Adder',
    penaltyBullets: [
      'A = Sum of the 5 lowest FIS list points among the top 10 finishers (each capped at discipline MAX points).',
      'B = Sum of the 5 lowest FIS list points among all racers who started the race (regardless of finish status).',
      'C = Sum of the Race Points of the exact 5 finishers used in A.',
      'Z = Official FIS Correction Value, set to 0.00 across all alpine disciplines on 2026/27 FIS points lists.',
      '2026/27 +8.00 Adder: FIS Level 2–4 races (NC, NJC, FIS, NJR, JUN, UNI, CHL/CIT, ENL) add +8.00 points to (A + B − C) / 10 + Z BEFORE clamping to the category minimum floor (e.g. 20.00 for NC/NJC, 23.00 for standard FIS, 40.00 for CHL/CIT, 60.00 for ENL).',
      '2026/27 Best-3 Tech Lists & Weekly Cadence: Slalom (SL) and Giant Slalom (GS) list points average your 3 best scores; speed disciplines (SG, DH, AC) average the best 2. Base points from last season stay on the list until all those results are in and their average is better. Only racers without base points get a surcharge for missing results: +20% for one, +44% for two. Official 2026/27 FIS lists update weekly (published Tuesdays, valid Thursdays).',
    ],
    catTableTitle: '2026/27 FIS Category Penalty Floors & Adders',
    catTableCols: ['LEVEL', 'CATEGORIES', 'RACE TIER', 'MIN PENALTY', '2026/27 ADDER'],
    faqKicker: '04 · FREQUENTLY ASKED QUESTIONS',
    faqTitle: 'FIS Points Calculator & Alpine Ski Points FAQ',
    faqs: [
      {
        q: 'How are FIS ski points calculated in alpine racing?',
        a: 'FIS alpine race points use the formula P = ((Tx / T0) − 1) × F, where Tx is the athlete’s time, T0 is the winner’s time, and F is the discipline factor (SL 730, GS 1010, SG 1190, DH 1250, AC 1360). Your final race score equals Race Points plus the Race Penalty.',
      },
      {
        q: 'What are the official FIS F-values for SL, GS, SG, and DH?',
        a: 'For alpine skiing, the FIS F-values are 730 for Slalom (SL), 1010 for Giant Slalom (GS), 1190 for Super-G (SG), 1250 for Downhill (DH), and 1360 for Alpine Combined (AC).',
      },
      {
        q: 'How does the 2026/27 FIS penalty calculation (+8 adder) work?',
        a: 'Take the 5 lowest-point racers in the top 10 at the finish (sum A), the 5 lowest-point starters in the field (sum B), and the race points of the 5 finishers from A (sum C). Compute (A + B − C) / 10 + Z (where Z = 0.00 in 2026/27), add the 2026/27 +8.00 adder on Level 2–4 races (NC, NJC, FIS, NJR, JUN, UNI, CHL/CIT, ENL) BEFORE clamping to the category minimum floor (23.00 for standard FIS, 15.00 for Nor-Am/Europa Cup/YOG, 23.00 for EQUA, 20.00 for NC/NJC, 40.00 for CHL/CIT, 60.00 for ENL).',
      },
      {
        q: 'How do I calculate the exact Run 2 target time needed for a FIS points score?',
        a: 'Invert the race points formula: T_target = T0 × (1 + (TargetScore − Penalty) / F). Enter the leader’s total time, expected race penalty, your Run 1 time, and your target FIS score in the Target Time calculator above to see the exact Run 2 time needed to the hundredth of a second.',
      },
      {
        q: 'What changed on the 2026/27 FIS points list (Best-3 rule)?',
        a: 'Starting in 2026/27, Slalom (SL) and Giant Slalom (GS) FIS list points average an athlete’s best 3 valid results instead of 2. Super-G, Downhill, and Alpine Combined remain Best 2. An athlete who already has base points keeps them until all those results are in and their average is better. An athlete without base points, usually in a first FIS season, gets the average of the results so far plus +20% (×1.20) if one is missing or +44% (×1.44) if two are missing. Official FIS lists now update weekly (published Tuesdays, valid Thursdays).',
      },
      {
        q: 'Can I calculate live FIS points during an active ski race?',
        a: 'Yes. Open the Live Timing Room (/hub) to connect to Alpine Canada Live, Live-Timing.com, FIS Live, and VOLA USSA feeds. It computes real-time provisional FIS penalties, expected FIS points for every finisher, and one-tap Run 2 target times as racers cross the finish line.',
        link: { href: '/hub', label: 'Open Live Timing Room (/hub) →' },
      },
      {
        q: 'What is a good FIS points score in alpine skiing?',
        a: 'Lower FIS points mean faster skiing. World Cup top seeds sit between 0 and 15 points, Nor-Am and Europa Cup contenders typically hold 15 to 35 points, strong U18/U21 FIS racers target 35 to 65 points, and first-year U18 FIS athletes usually start above 80–120 points and drop their profile across the season.',
      },
      {
        q: 'Who built this FIS points calculator?',
        a: 'This free FIS points calculator and live alpine timing hub was built by Julian Brunet (Julian Hyun Brunet, FIS 6100596) — former Équipe du Québec Giant Slalom racer (career-best 34.95 GS, #459 World peak) and Head Coach, U18 FIS Men at Club de Ski Mont Garceau in Quebec, Canada.',
      },
    ] as SeoFaqItem[],
    authorKicker: 'BUILT BY JULIAN BRUNET · JBRUNET.COM',
    authorBio:
      'Engineered by Julian Brunet (Julian Hyun Brunet, CAN · FIS 6100596), Head Coach U18 FIS Men at Club de Ski Mont Garceau and former #459 World GS specialist (34.95 PB). Zero ads, zero paywalls, exact 2026/27 FIS centisecond rounding.',
    authorLinks: [
      { href: '/', label: 'Julian Brunet — Career & Coaching Profile →' },
      { href: '/hub', label: 'Live FIS Timing & Athlete Lookup →' },
      { href: '/guides/fis-points-2026-27', label: '2026/27 FIS Rules & U18 Guide →' },
      { href: '/calculateur-points-fis', label: 'Version française : Calculateur de points FIS →' },
      { href: '/coaching', label: 'Private Coaching & Alpine Lab →' },
      { href: '/partners', label: 'Verified FIS Dossier & Contact →' },
    ],
  },
  fr: {
    pageTag: 'MOTEUR POINTS FIS · 2026/27',
    h1: 'CALCULATEUR DE POINTS FIS',
    subtitle:
      'Calculateur gratuit de points FIS en ski alpin 2026/27 par Julian Brunet (FIS 6100596) : calcul exact des points de course, pénalité FIS (+8,00), temps cible en 2e manche et simulateur de liste (3 meilleurs résultats).',
    liveCta: 'OUVRIR LE CHRONO EN DIRECT →',
    switchLocaleLabel: 'EN · FIS POINTS CALCULATOR',
    switchLocaleHref: '/fis-points-calculator',
    quickNavLabel: 'Sections du calculateur',
    quickLinks: [
      { href: '#fis-formula', label: 'FORMULE POINTS FIS' },
      { href: '#fis-f-values', label: 'TABLEAU VALEURS F' },
      { href: '#fis-penalty-rules', label: 'PÉNALITÉ 2026/27 (+8)' },
      { href: '#fis-faq', label: 'FAQ POINTS FIS' },
    ],
    formulaKicker: '01 · ÉQUATION OFFICIELLE DES POINTS SKI ALPIN',
    formulaTitle: 'Comment calculer ses points FIS en ski alpin ?',
    formulaLead:
      'Chaque skieur classé dans une course FIS obtient des points de course selon son écart de temps avec le vainqueur, auxquels s’ajoute la pénalité officielle de la course. Plus les points FIS sont bas, meilleur est le classement mondial (0,00 correspond au rythme Coupe du monde).',
    formulaExpr: 'P = ((Tx / T0) − 1) × F',
    totalExpr: 'Score FIS total = Points de course (P) + Pénalité de course',
    formulaVars: [
      { sym: 'Tx', desc: 'Votre temps total en secondes (ex. 1:41,00 = 101,00 s).' },
      { sym: 'T0', desc: 'Temps du vainqueur en secondes (ex. 1:40,00 = 100,00 s).' },
      { sym: 'F', desc: 'Facteur F officiel de la discipline (SL 730, GS 1010, SG 1190, DH 1250, AC 1360).' },
    ],
    workedTitle: 'Exemple concret en Slalom Géant (34,95 points FIS)',
    workedBody:
      'Si le vainqueur en Slalom Géant (F = 1010) signe T0 = 1:40,00 (100,00 s), que vous terminez à 1,00 s en Tx = 1:41,00 (101,00 s) et que la pénalité est de 24,85 : vos points de course valent ((101,00 / 100,00) − 1) × 1010 = 10,10. En ajoutant 24,85 de pénalité, vous obtenez un résultat FIS GS de 34,95 points.',
    fTableKicker: '02 · CONSTANTES OFFICIELLES SKI ALPIN 2026/27',
    fTableTitle: 'Valeurs F FIS, points maximums et règle des 3 meilleurs résultats',
    fTableCols: ['DISC', 'DISCIPLINE', 'VALEUR F', 'PTS MAX', 'PLAFOND 2×MAX', 'LISTE 2026/27'],
    penaltyKicker: '03 · PÉNALITÉ DE COURSE & RÈGLES 2026/27',
    penaltyTitle: 'Comment fonctionne le calcul de pénalité FIS (A + B − C) / 10 ?',
    penaltyExpr: 'Pénalité = (A + B − C) / 10 + Z + Additionneur',
    penaltyBullets: [
      'A = Somme des 5 meilleurs points de liste FIS parmi les 10 premiers à l’arrivée (plafonnés au MAX de la discipline).',
      'B = Somme des 5 meilleurs points de liste FIS parmi tous les skieurs ayant pris le départ (peu importe l’arrivée).',
      'C = Somme des points de course des 5 mêmes skieurs classés retenus pour A.',
      'Z = Valeur de correction officielle de la FIS, fixée à 0,00 dans toutes les disciplines alpines sur les listes 2026/27.',
      'Additionneur +8,00 (2026/27) : les courses FIS de niveaux 2 à 4 (NC, NJC, FIS, NJR, JUN, UNI, CHL/CIT, ENL) ajoutent +8,00 points à (A + B − C) / 10 + Z AVANT d’appliquer le plancher minimal de la catégorie (ex. 20,00 NC/NJC, 23,00 FIS standard, 40,00 CHL/CIT, 60,00 ENL).',
      'Liste technique sur 3 résultats & fréquence hebdomadaire (2026/27) : en Slalom (SL) et Géant (GS), la liste FIS fait désormais la moyenne des 3 meilleurs résultats ; en vitesse (SG, DH, AC), des 2 meilleurs. Les points de base de la saison passée restent sur la liste jusqu’à ce que tous ces résultats soient comptés et que leur moyenne soit meilleure. Seuls les coureurs sans points de base ont une majoration pour les résultats manquants : +20 % pour un, +44 % pour deux. Les listes officielles 2026/27 sont publiées chaque semaine (mardi, valides le jeudi).',
    ],
    catTableTitle: 'Planchers de pénalité par catégorie FIS 2026/27',
    catTableCols: ['NIVEAU', 'CATÉGORIES', 'CIRCUIT', 'PÉNALITÉ MIN', 'ADD. 2026/27'],
    faqKicker: '04 · QUESTIONS FRÉQUENTES',
    faqTitle: 'FAQ — Calculateur de points FIS & points ski alpin',
    faqs: [
      {
        q: 'Comment calculer les points FIS en ski alpin ?',
        a: 'Les points de course FIS se calculent avec P = ((Tx / T0) − 1) × F, où Tx est votre temps, T0 le temps du vainqueur et F le facteur de discipline (SL 730, GS 1010, SG 1190, DH 1250, AC 1360). On ajoute ensuite la pénalité de la course pour obtenir le score FIS final.',
      },
      {
        q: 'Quelles sont les valeurs F officielles en slalom, géant, super-G et descente ?',
        a: 'Les facteurs F officiels de la FIS en ski alpin sont : 730 en Slalom (SL), 1010 en Slalom Géant (GS), 1190 en Super-G (SG), 1250 en Descente (DH) et 1360 en Combiné Alpin (AC).',
      },
      {
        q: 'Comment fonctionne la pénalité FIS 2026/27 avec l’additionneur +8 ?',
        a: 'On additionne les 5 meilleurs points FIS du top 10 à l’arrivée (A) et les 5 meilleurs au départ (B), on soustrait les points de course des 5 skieurs de A (C), puis on divise par 10 et on ajoute Z (0,00 en 2026/27). L’additionneur +8,00 s’ajoute aux courses de niveaux 2 à 4 (NC, NJC, FIS, NJR, JUN, UNI, CHL/CIT, ENL) AVANT d’appliquer le plancher minimal de la catégorie (23,00 FIS / EQUA, 15,00 Nor-Am/EC/JOJ, 20,00 NC/NJC, 40,00 CHL/CIT, 60,00 ENL).',
      },
      {
        q: 'Comment calculer le temps cible en 2e manche pour viser un score FIS ?',
        a: 'Il suffit d’inverser la formule : T_cible = T0 × (1 + (PointsCibles − Pénalité) / F). Entrez le temps du meneur, la pénalité estimée, votre temps de 1re manche et votre objectif de points dans l’onglet Temps Cible ci-dessus pour obtenir le chrono exact à skier au centième près.',
      },
      {
        q: 'Qu’est-ce qui change avec la règle des 3 meilleurs résultats sur les listes FIS 2026/27 ?',
        a: 'À partir de la saison 2026/27, le calcul des points de liste FIS en Slalom (SL) et Slalom Géant (GS) repose sur la moyenne des 3 meilleurs résultats valides (au lieu de 2). Le Super-G, la Descente et le Combiné restent sur 2 résultats. Un athlète qui a déjà des points de base les garde jusqu’à ce que tous ces résultats soient comptés et que leur moyenne soit meilleure. Un athlète sans points de base, le plus souvent à sa première saison FIS, reçoit la moyenne de ses résultats majorée de +20 % (×1,20) s’il en manque un, ou de +44 % (×1,44) s’il en manque deux. Les listes FIS paraissent chaque semaine (publiées le mardi, valides le jeudi).',
      },
      {
        q: 'Peut-on estimer les points FIS en direct pendant une course ?',
        a: 'Oui. La Salle de Chrono (/fr/chrono) se connecte aux flux Alpine Canada Live, Live-Timing, FIS Live et VOLA USSA pour estimer en temps réel la pénalité de course, les points FIS attendus de chaque coureur et les temps cibles de 2e manche dès le passage à l’arrivée.',
        link: { href: '/fr/chrono', label: 'Ouvrir la Salle de Chrono (/fr/chrono) →' },
      },
      {
        q: 'Quel est un bon niveau de points FIS en ski alpin ?',
        a: 'Plus le chiffre est bas, meilleur est le niveau. L’élite Coupe du monde se situe sous les 15 points, le niveau Nor-Am et Coupe d’Europe autour de 15 à 35 points, les bons coureurs FIS U18/U21 entre 35 et 65 points, et une première saison U18 FIS débute généralement au-dessus de 80 à 120 points.',
      },
      {
        q: 'Qui a développé ce calculateur de points FIS ?',
        a: 'Cet outil gratuit de calcul de points FIS et de chronométrage en direct a été créé par Julian Brunet (Julian Hyun Brunet, FIS 6100596), ancien spécialiste de géant d’Équipe du Québec (record personnel 34,95 GS, sommet #459 mondial) et entraîneur-chef U18 FIS masculin au Club de Ski Mont Garceau, au Québec.',
      },
    ] as SeoFaqItem[],
    authorKicker: 'CONÇU PAR JULIAN BRUNET · JBRUNET.COM',
    authorBio:
      'Développé par Julian Brunet (Julian Hyun Brunet, CAN · FIS 6100596), entraîneur-chef U18 FIS au Club de Ski Mont Garceau et ancien #459 mondial en GS (record 34,95). 100 % gratuit, sans publicité, arrondi officiel FIS 2026/27 au centième.',
    authorLinks: [
      { href: '/fr', label: 'Julian Brunet — Parcours & Coaching →' },
      { href: '/fr/chrono', label: 'Chronométrage FIS en direct & Recherche d’athlètes →' },
      { href: '/fr/guides/points-fis-2026-27', label: 'Guide des points FIS 2026/27 & Transition U18 →' },
      { href: '/fis-points-calculator', label: 'English version: FIS Points Calculator →' },
      { href: '/fr/coaching', label: 'Coaching ski alpin & Labo Alpin →' },
      { href: '/fr/partenaires', label: 'Dossier FIS vérifié & Contact →' },
    ],
  },
} as const;

export const HUB_SEO_FOOTER_BY_LOCALE = {
  en: {
    kicker: 'LIVE FIS ALPINE TIMING & POINTS ENGINE · JBRUNET.COM',
    title: 'Real-Time FIS Ski Points, Penalty Estimates & Athlete Scouting',
    summary:
      'Built by Julian Brunet (Julian Hyun Brunet, FIS 6100596 — Head Coach, U18 FIS Men at Club de Ski Mont Garceau), the Timing Room connects Alpine Canada Live, Live-Timing.com, FIS Live, and VOLA USSA feeds directly to an exact 2026/27 FIS points engine. Track provisional race penalties (+8.00 adder & category floors), expected FIS points per racer, Run 2 target times, and full athlete career trajectories.',
    navAria: 'FIS tools and profile links',
    links: [
      { href: '/fis-points-calculator', label: 'FIS Points Calculator (2026/27 EN) →' },
      { href: '/guides/fis-points-2026-27', label: '2026/27 FIS Rules & U18 Guide →' },
      { href: '/calculateur-points-fis', label: 'Calculateur de points FIS (2026/27 FR) →' },
      { href: '/fr/chrono', label: 'Version française : Salle de Chrono →' },
      { href: '/', label: 'Julian Brunet — Alpine Career & Coaching →' },
      { href: '/coaching', label: 'Private Coaching & Alpine Lab →' },
      { href: '/partners', label: 'Verified FIS Dossier & Contact →' },
    ],
    faqs: [
      {
        q: 'Which live alpine ski timing feeds does the jbrunet.com Hub support?',
        a: 'The Timing Room aggregates live FIS alpine races from Alpine Canada Live, Live-Timing.com, FIS Live (live.fis-ski.com), VOLA USSA, and official FIS calendar results, calculating provisional 2026/27 FIS penalties and expected race points in real time. It covers every FIS level from ENL to World Cup, plus provincial junior championships (CJP) with times and ranks only. Club, youth, and masters races are not included.',
      },
      {
        q: 'Can I look up any alpine ski racer’s FIS points history?',
        a: 'Yes. Switch to the ATHLETES tab in /hub to search by name or 7-digit FIS code (such as 6100596) and inspect current SL, GS, SG, and DH points, world rank progression, and load scores directly into the 2026/27 Best-3 list simulator.',
      },
    ] as SeoFaqItem[],
  },
  fr: {
    kicker: 'CHRONOMÉTRAGE FIS EN DIRECT & MOTEUR DE POINTS · JBRUNET.COM',
    title: 'Points FIS en temps réel, pénalités provisoires et profils d’athlètes',
    summary:
      'Conçue par Julian Brunet (Julian Hyun Brunet, FIS 6100596 — entraîneur-chef U18 FIS masculin au Club de Ski Mont Garceau), la Salle de Chrono relie Alpine Canada Live, Live-Timing.com, FIS Live et VOLA USSA à un moteur exact de points FIS 2026/27. Suivez les pénalités provisoires (additionneur +8,00 et planchers), les points prévus par coureur, les temps cibles en 2e manche et les progressions de carrière.',
    navAria: 'Outils FIS et liens du profil',
    links: [
      { href: '/calculateur-points-fis', label: 'Calculateur de points FIS (2026/27 FR) →' },
      { href: '/fr/guides/points-fis-2026-27', label: 'Guide des points FIS 2026/27 & Transition U18 →' },
      { href: '/fis-points-calculator', label: 'FIS Points Calculator (2026/27 EN) →' },
      { href: '/hub', label: 'English version: Timing Room →' },
      { href: '/fr', label: 'Julian Brunet — Parcours & Coaching →' },
      { href: '/fr/coaching', label: 'Coaching privé & Labo Alpin →' },
      { href: '/fr/partenaires', label: 'Dossier FIS vérifié & Contact →' },
    ],
    faqs: [
      {
        q: 'Quels flux de chronométrage alpin en direct sont pris en charge ?',
        a: 'La Salle de Chrono agrège les courses alpines FIS depuis Alpine Canada Live, Live-Timing.com, FIS Live (live.fis-ski.com), VOLA USSA et le calendrier officiel FIS pour estimer en direct la pénalité 2026/27 et les points attendus. Elle couvre tous les niveaux FIS, de ENL à la Coupe du monde, et les championnats juniors provinciaux (CJP), temps et rangs seulement. Les courses de club, de jeunes et de maîtres ne sont pas incluses.',
      },
      {
        q: 'Puis-je consulter l’historique de points FIS de n’importe quel skieur alpin ?',
        a: 'Oui. Ouvrez l’onglet ATHLÈTES dans /fr/chrono pour chercher un nom ou un code FIS à 7 chiffres (comme 6100596), visualiser l’évolution du rang mondial et charger les résultats dans le simulateur de liste 2026/27.',
      },
    ] as SeoFaqItem[],
  },
} as const;

export const HUB_SEO_FOOTER = HUB_SEO_FOOTER_BY_LOCALE.en;

export function serializeJsonLd(data: Graph): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function buildRootGraphJsonLd(locale: Locale = 'en'): Graph {
  const isFr = locale === 'fr';

  const websiteNode: WebSite = {
    '@type': 'WebSite',
    '@id': `${SITE_URL}/#website`,
    url: SITE_URL,
    name: 'Julian Brunet',
    alternateName: ['jbrunet', 'jbrunet.com', 'Julian Hyun Brunet', 'JB Timing'],
    inLanguage: ['en-CA', 'fr-CA'],
    publisher: { '@id': `${SITE_URL}/#person` },
  };

  const personNode: Person = {
    '@type': 'Person',
    '@id': `${SITE_URL}/#person`,
    name: PERSON_IDENTITY.name,
    givenName: PERSON_IDENTITY.givenName,
    additionalName: PERSON_IDENTITY.additionalName,
    familyName: PERSON_IDENTITY.familyName,
    alternateName: [...PERSON_IDENTITY.alternateNames],
    url: SITE_URL,
    image: {
      '@type': 'ImageObject',
      url: PERSON_IDENTITY.portraitUrl,
    },
    description: isFr
      ? 'Julian Brunet (Julian Hyun Brunet, FIS 6100596) est entraîneur de ski alpin au Québec (entraîneur-chef U18 FIS Hommes au Club de Ski Mont Garceau), ancien spécialiste de slalom géant d’Équipe du Québec (meilleure course 34,95 GS, sommet #459 mondial FIS) et créateur du calculateur de points FIS et de la Salle de Chrono jbrunet.com.'
      : 'Julian Brunet (Julian Hyun Brunet, FIS 6100596) is a Canadian alpine ski racing coach (Head Coach, U18 FIS Men at Club de Ski Mont Garceau), former Équipe du Québec Giant Slalom specialist (career-best 34.95 GS, #459 World FIS peak), and creator of the jbrunet.com FIS Points Calculator and Live Timing Room.',
    jobTitle: isFr ? 'Entraîneur-chef, U18 FIS Hommes' : PERSON_IDENTITY.jobTitle,
    affiliation: {
      '@type': 'SportsOrganization',
      name: PERSON_IDENTITY.club,
    },
    alumniOf: {
      '@type': 'SportsTeam',
      name: PERSON_IDENTITY.alumniTeam,
    },
    nationality: {
      '@type': 'Country',
      name: 'Canada',
    },
    identifier: PERSON_IDENTITY.fisCode,
    email: `mailto:${PERSON_IDENTITY.email}`,
    knowsAbout: [
      'Alpine Ski Racing',
      'FIS Points Calculation',
      'FIS Alpine Penalty Rules',
      'Giant Slalom',
      'Slalom',
      'Ski Alpin',
      'Points FIS',
      'U18 FIS Coaching',
    ],
    sameAs: [...PERSON_IDENTITY.sameAs],
  };

  return {
    '@context': 'https://schema.org',
    '@graph': [websiteNode, personNode],
  };
}

export function buildBreadcrumbJsonLd(
  items: Array<{ name: string; path: string }>,
  id?: string
): BreadcrumbList {
  return {
    '@type': 'BreadcrumbList',
    ...(id ? { '@id': id } : {}),
    itemListElement: items.map(
      (item, idx): ListItem => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: item.name,
        item: toAbsoluteUrl(item.path),
      })
    ),
  };
}

export function buildHomeJsonLd(locale: Locale = 'en'): Graph {
  const isFr = locale === 'fr';
  const path = isFr ? '/fr' : '/';
  const pageUrl = toAbsoluteUrl(path);

  const profilePage: ProfilePage = {
    '@type': 'ProfilePage',
    '@id': toFragmentId(path, 'profilepage'),
    url: pageUrl,
    name: isFr
      ? 'Julian Brunet (Julian Hyun Brunet) — Entraîneur de ski alpin & Ancien coureur FIS'
      : 'Julian Brunet (Julian Hyun Brunet) — Alpine Ski Coach & Former FIS Racer',
    inLanguage: isFr ? 'fr-CA' : 'en-CA',
    dateModified: '2026-12-18',
    mainEntity: { '@id': `${SITE_URL}/#person` },
    isPartOf: { '@id': `${SITE_URL}/#website` },
  };

  const breadcrumb = buildBreadcrumbJsonLd(
    [{ name: 'Julian Brunet', path }],
    toFragmentId(path, 'breadcrumb')
  );

  return {
    '@context': 'https://schema.org',
    '@graph': [profilePage, breadcrumb],
  };
}

export function buildCalculatorJsonLd(locale: Locale): Graph {
  const isFr = locale === 'fr';
  const copy = CALC_GUIDE_COPY[locale];
  const path = isFr ? '/calculateur-points-fis' : '/fis-points-calculator';
  const pageUrl = toAbsoluteUrl(path);

  const appNode: WebApplication = {
    '@type': 'WebApplication',
    '@id': `${pageUrl}#app`,
    name: isFr
      ? 'Calculateur de points FIS (2026/27) — Ski Alpin'
      : 'FIS Points Calculator (2026/27) — Alpine Ski Racing',
    alternateName: isFr
      ? [
          'Calculateur points FIS',
          'Calcul points ski alpin',
          'Calculateur pénalité FIS',
        ]
      : [
          'FIS Ski Points Calculator',
          'FIS Penalty Calculator',
          'Ski Points Calculator',
        ],
    url: pageUrl,
    applicationCategory: 'SportsApplication',
    operatingSystem: 'Any',
    browserRequirements: 'Requires JavaScript',
    inLanguage: isFr ? 'fr-CA' : 'en-CA',
    isAccessibleForFree: true,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'CAD',
    },
    featureList: isFr
      ? [
          'Calculateur de points de course FIS ski alpin 2026/27 (SL, GS, SG, DH, AC)',
          'Simulateur de pénalité FIS 2026/27 avec additionneur +8,00 avant plancher',
          'Calculateur inverse du temps cible en 2e manche au centième (0,01 s)',
          'Simulateur de prochaine liste FIS 2026/27 (3 meilleurs résultats SL/GS)',
        ]
      : [
          '2026/27 FIS Alpine Race Points Calculator (SL, GS, SG, DH, AC)',
          '2026/27 FIS Penalty Sandbox with +8.00 Adder-Before-Floor & Category Minimums',
          'Inverse Run 2 Target Time Calculator to 0.01s Precision',
          '2026/27 Best-3 SL/GS Next-List Points Simulator',
        ],
    description: copy.subtitle,
    author: { '@id': `${SITE_URL}/#person` },
    isPartOf: { '@id': `${SITE_URL}/#website` },
  };

  const faqNode: FAQPage = {
    '@type': 'FAQPage',
    '@id': `${pageUrl}#faq`,
    url: pageUrl,
    inLanguage: isFr ? 'fr-CA' : 'en-CA',
    mainEntity: copy.faqs.map(
      (f): Question => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: f.a,
        },
      })
    ),
  };

  const breadcrumb = buildBreadcrumbJsonLd(
    [
      { name: 'Julian Brunet', path: isFr ? '/fr' : '/' },
      {
        name: isFr ? 'Calculateur de points FIS' : 'FIS Points Calculator',
        path,
      },
    ],
    `${pageUrl}#breadcrumb`
  );

  return {
    '@context': 'https://schema.org',
    '@graph': [appNode, faqNode, breadcrumb],
  };
}

export function buildHubJsonLd(locale: Locale = 'en'): Graph {
  const isFr = locale === 'fr';
  const path = isFr ? '/fr/chrono' : '/hub';
  const pageUrl = toAbsoluteUrl(path);
  const footer = HUB_SEO_FOOTER_BY_LOCALE[locale];

  const appNode: WebApplication = {
    '@type': 'WebApplication',
    '@id': `${pageUrl}#app`,
    name: isFr
      ? 'Salle de Chrono FIS — Chronométrage & Points en direct'
      : 'FIS Live Timing & Live Points Calculator',
    url: pageUrl,
    applicationCategory: 'SportsApplication',
    operatingSystem: 'Any',
    browserRequirements: 'Requires JavaScript',
    inLanguage: isFr ? 'fr-CA' : 'en-CA',
    isAccessibleForFree: true,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'CAD',
    },
    description: footer.summary,
    author: { '@id': `${SITE_URL}/#person` },
    isPartOf: { '@id': `${SITE_URL}/#website` },
  };

  const faqNode: FAQPage = {
    '@type': 'FAQPage',
    '@id': `${pageUrl}#faq`,
    url: pageUrl,
    inLanguage: isFr ? 'fr-CA' : 'en-CA',
    mainEntity: footer.faqs.map(
      (f): Question => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: f.a,
        },
      })
    ),
  };

  const breadcrumb = buildBreadcrumbJsonLd(
    [
      { name: 'Julian Brunet', path: isFr ? '/fr' : '/' },
      {
        name: isFr ? 'Salle de Chrono FIS' : 'FIS Live Timing & Points Hub',
        path,
      },
    ],
    `${pageUrl}#breadcrumb`
  );

  return {
    '@context': 'https://schema.org',
    '@graph': [appNode, faqNode, breadcrumb],
  };
}

export function buildPartnersJsonLd(locale: Locale = 'en'): Graph {
  const isFr = locale === 'fr';
  const path = isFr ? '/fr/partenaires' : '/partners';
  const pageUrl = toAbsoluteUrl(path);

  const contactNode: ContactPage = {
    '@type': 'ContactPage',
    '@id': `${pageUrl}#contact`,
    url: pageUrl,
    inLanguage: isFr ? 'fr-CA' : 'en-CA',
    name: isFr
      ? 'Julian Brunet (Julian Hyun Brunet) — Partenaires, Dossier FIS vérifié & Contact'
      : 'Julian Brunet (Julian Hyun Brunet) — Partners, Verified FIS Dossier & Contact',
    mainEntity: { '@id': `${SITE_URL}/#person` },
    isPartOf: { '@id': `${SITE_URL}/#website` },
  };

  const breadcrumb = buildBreadcrumbJsonLd(
    [
      { name: 'Julian Brunet', path: isFr ? '/fr' : '/' },
      {
        name: isFr
          ? 'Partenaires & Dossier vérifié'
          : 'Partners & Verified Dossier',
        path,
      },
    ],
    `${pageUrl}#breadcrumb`
  );

  return {
    '@context': 'https://schema.org',
    '@graph': [contactNode, breadcrumb],
  };
}

export function buildCoachingJsonLd(locale: Locale = 'en'): Graph {
  const isFr = locale === 'fr';
  const path = isFr ? '/fr/coaching' : '/coaching';
  const pageUrl = toAbsoluteUrl(path);

  const serviceTypeMap: Record<string, Record<Locale, string>> = {
    'private-on-snow': {
      en: 'Private Alpine Ski Coaching',
      fr: 'Coaching privé de ski alpin',
    },
    'video-line-review': {
      en: 'Remote Alpine Ski Video Analysis',
      fr: 'Analyse vidéo ski alpin à distance',
    },
    'fis-points-strategy': {
      en: 'FIS Alpine Points & Calendar Strategy',
      fr: 'Stratégie de points et calendrier FIS',
    },
  };

  const coachingItems = COACHING_COPY[locale].items;
  const serviceNodes: Service[] = COURSE_ORDER.map((id): Service => {
    const item = coachingItems[id];
    const isOnSnow = id === 'private-on-snow';
    return {
      '@type': 'Service',
      '@id': `${pageUrl}#service-${id}`,
      name: item.title,
      serviceType: serviceTypeMap[id]?.[locale] ?? item.title,
      description: item.copy,
      url: pageUrl,
      provider: { '@id': `${SITE_URL}/#person` },
      audience: {
        '@type': 'PeopleAudience',
        audienceType: isFr
          ? 'Athlètes de ski alpin FIS U18+ (16 ans et plus)'
          : 'FIS U18+ Alpine Ski Racers (Age 16+)',
        requiredMinAge: 16,
      },
      areaServed: isOnSnow
        ? {
            '@type': 'AdministrativeArea',
            name: isFr
              ? 'Mont Garceau, Lanaudière et Laurentides, Québec, Canada'
              : 'Mont Garceau, Lanaudière & Laurentians, Québec, Canada',
          }
        : [
            { '@type': 'Country', name: 'Canada' },
            {
              '@type': 'Country',
              name: isFr ? 'États-Unis' : 'United States',
            },
          ],
    };
  });

  const webPageNode: WebPage = {
    '@type': 'WebPage',
    '@id': `${pageUrl}#page`,
    url: pageUrl,
    inLanguage: isFr ? 'fr-CA' : 'en-CA',
    name: isFr
      ? 'Coaching Ski Alpin & Labo Alpin — Stratégie FIS 2026/27 | Julian Brunet'
      : 'Alpine Ski Coaching & Lab — 2026/27 FIS Strategy | Julian Brunet',
    isPartOf: { '@id': `${SITE_URL}/#website` },
    author: { '@id': `${SITE_URL}/#person` },
  };

  const breadcrumb = buildBreadcrumbJsonLd(
    [
      { name: 'Julian Brunet', path: isFr ? '/fr' : '/' },
      { name: isFr ? 'Coaching & Labo Alpin' : 'Coaching & Alpine Lab', path },
    ],
    `${pageUrl}#breadcrumb`
  );

  return {
    '@context': 'https://schema.org',
    '@graph': [webPageNode, ...serviceNodes, breadcrumb],
  };
}

export const buildShopJsonLd = buildCoachingJsonLd;

export function buildGuideJsonLd(locale: Locale = 'en'): Graph {
  const isFr = locale === 'fr';
  const path = isFr
    ? '/fr/guides/points-fis-2026-27'
    : '/guides/fis-points-2026-27';
  const pageUrl = toAbsoluteUrl(path);

  const articleNode: Article = {
    '@type': 'Article',
    '@id': toFragmentId(path, 'article'),
    headline: isFr
      ? 'Guide des points FIS 2026/27 et transition U18 (Québec et Canada)'
      : '2026/27 FIS Points Rules & U18 Transition Guide (Québec & Canada)',
    description: isFr
      ? 'Référence complète 2026/27 : règle des 3 meilleurs résultats techniques (+20 %/+44 %), vitesse sur 2 résultats, additionneur +8,00 avant plancher (L0–L4), Z = 0,00, guide parents U18 et sites FIS de l’Est du Canada.'
      : 'Complete 2026/27 alpine FIS points reference: Best-3 tech list surcharges (+20%/+44%), Speed Best-2, +8.00 adder applied before category floors (L0–L4), Z = 0.00, first-year U18 Québec/Canada parent guide, and Eastern Canadian venues.',
    url: pageUrl,
    inLanguage: isFr ? 'fr-CA' : 'en-CA',
    datePublished: '2026-12-19',
    dateModified: '2026-12-19',
    author: { '@id': `${SITE_URL}/#person` },
    publisher: { '@id': `${SITE_URL}/#person` },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': pageUrl,
    },
    isPartOf: { '@id': `${SITE_URL}/#website` },
    image: `${SITE_URL}/media/og/og-hub.png`,
    keywords: isFr
      ? [
          'points FIS 2026/27',
          '3 meilleurs résultats FIS',
          'additionneur +8,00',
          'transition U18 Québec',
          'planchers pénalité FIS',
        ]
      : [
          '2026/27 FIS points rules',
          'Best-3 tech rule',
          '+8.00 adder before floor',
          'U18 FIS transition Canada',
          'Eastern Canadian FIS venues',
        ],
  };

  const breadcrumb = buildBreadcrumbJsonLd(
    [
      { name: 'Julian Brunet', path: isFr ? '/fr' : '/' },
      {
        name: isFr
          ? 'Guide des points FIS 2026/27'
          : '2026/27 FIS Points Guide',
        path,
      },
    ],
    toFragmentId(path, 'breadcrumb')
  );

  return {
    '@context': 'https://schema.org',
    '@graph': [articleNode, breadcrumb],
  };
}
