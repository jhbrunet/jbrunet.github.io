import type { Locale } from '@/data/runStore';

export interface HeroProofStat {
  value: string;
  label: string;
  sub: string;
  accent?: boolean;
}

export interface DualityLinkRow {
  index: string;
  title: string;
  desc: string;
  href: string;
  tag?: string;
}

export interface ContactRoute {
  label: string;
  email: string;
  detail: string;
}

export interface HandoffIndexRow {
  index: string;
  title: string;
  desc: string;
  href: string;
  tag: string;
  primary?: boolean;
}

export interface FooterRouteLink {
  label: string;
  href: string;
}

export const HOME_HERO_EDITORIAL = {
  en: {
    tagline: ['Racer. Coach.', 'Still in the gates.'],
    beats: [
      'Nine months out of the gates, coaching.',
      'Then the best result of my career.',
    ],
    beatStat: { value: '34.95', unit: 'FIS points', detail: 'Mont Sainte-Anne, April 2026' },
    eyebrow: 'U18 FIS HEAD COACH · ACTIVE FIS RACER · ALPINE ENGINEER',
    statement:
      'Active FIS racer (#459 world GS peak, 34.95 PB) and Head Coach of U18 FIS Men at Mont Garceau. Between runs, I build live race-day timing tools and 3D-printed ski-room hardware.',
    secondaryCalcCta: 'FIS CALCULATOR →',
    secondaryCalcHref: '/fis-points-calculator',
    portraitCaption: 'JULIAN HYUN BRUNET · CAN · FIS 6100596',
    proofRail: [
      {
        value: '34.95',
        label: 'CAREER-BEST GS',
        sub: 'MONT SAINTE-ANNE · APR 2026',
        accent: true,
      },
      {
        value: '#459',
        label: 'PEAK WORLD GS',
        sub: 'FIS LISTS 5–13 · 2024–25',
      },
      {
        value: '75 DAYS',
        label: 'U18 FIS PROGRAM',
        sub: 'MONT GARCEAU · 7–8 ATHLETES',
      },
      {
        value: '147',
        label: 'FIS ENTRIES',
        sub: '96 FIN · 6 PODIUMS · 33 TOP-10',
      },
    ] as HeroProofStat[],
  },
  fr: {
    tagline: ['Coureur. Entraîneur.', 'Toujours dans les portes.'],
    beats: [
      'Neuf mois hors des portes, à entraîner.',
      'Puis le meilleur résultat de ma carrière.',
    ],
    beatStat: { value: '34,95', unit: 'points FIS', detail: 'Mont Sainte-Anne, avril 2026' },
    eyebrow: 'ENTRAÎNEUR-CHEF U18 FIS · COUREUR FIS ACTIF · INGÉNIEUR ALPIN',
    statement:
      'Coureur FIS actif (sommet #459 mondial GS, record 34,95) et entraîneur-chef U18 FIS Masculin au Mont Garceau. Hors neige : outils de chrono alpin et matériel imprimé en 3D.',
    secondaryCalcCta: 'CALCULATEUR FIS →',
    secondaryCalcHref: '/calculateur-points-fis',
    portraitCaption: 'JULIAN HYUN BRUNET · CAN · FIS 6100596',
    proofRail: [
      {
        value: '34,95',
        label: 'RECORD GS',
        sub: 'MONT SAINTE-ANNE · AVR 2026',
        accent: true,
      },
      {
        value: '#459',
        label: 'SOMMET MONDIAL GS',
        sub: 'LISTES FIS 5–13 · 2024–25',
      },
      {
        value: '75 JOURS',
        label: 'PROGRAMME U18 FIS',
        sub: 'MONT GARCEAU · 7–8 ATHLÈTES',
      },
      {
        value: '147',
        label: 'INSCRIPTIONS FIS',
        sub: '96 FIN · 6 PODIUMS · 33 TOP-10',
      },
    ] as HeroProofStat[],
  },
} as const;

export const DUALITY_BAND_COPY = {
  en: {
    kicker: 'PROOF OF WORK · MONTREAL & LAURENTIANS, QC',
    watermark: 'ON / OFF',
    quote:
      'Racing while coaching is deliberate proof of work. Every line, early turn initiation, and speed transition I teach is stress-tested live in FIS gates.',
    principles: [
      {
        index: '01',
        title: 'Action-Based Minimalism',
        body: 'Prepare only to the minimum required to enter the gate or ship the tool. High-quality reps on snow and live utilities in production outlast theory.',
      },
      {
        index: '02',
        title: 'International Alpine Exposure',
        body: 'Five FIS seasons with Équipe du Québec and S1 Racing across Saas-Fee, Les Deux Alpes, Chile, Italy, and the USA — plus 2 weekend-program U16 athletes guided to Provincials in season one.',
      },
    ],
    onSnow: {
      titleTop: 'ON',
      titleBottom: 'SNOW',
      eyebrow: 'CLUB DE SKI MONT GARCEAU · 2026–27',
      summary:
        'Leading a 7–8 athlete U18 FIS performance squad across 75 winter days: daily technical and tactical sessions, course setting, frame-by-frame video review, camp travel, and school-absence coordination.',
      bullets: [
        'Line geometry & early turn initiation from motorsport racing-line analysis',
        'Frame-by-frame video feedback & individual race-day pacing',
        'Active bilingual voice: mic’d-up coaching on @julian.hyun.brunet & @kingjulianhq',
      ],
      links: [
        {
          index: '01',
          title: 'Coaching & Methodology',
          desc: 'U18 FIS program structure, technical progression & video review',
          href: '/coaching',
          tag: 'MONT GARCEAU',
        },
        {
          index: '02',
          title: 'Partners & Media Kit',
          desc: 'Bilingual EN/FR-CA on-snow storytelling, gear prep & race authority',
          href: '/partners',
          tag: 'DOSSIER',
        },
      ] as DualityLinkRow[],
    },
    offSnow: {
      titleTop: 'OFF',
      titleBottom: 'SNOW',
      eyebrow: 'ALPINE SOFTWARE & HARDWARE LAB',
      badge: 'R&D / PROTOTYPE',
      summary:
        'Building zero-bloat bilingual software built for cold hills alongside automated coaching ops (Obsidian, GitHub, DaVinci Resolve) and 3D-printed ski-room prototypes.',
      bullets: [
        'Live timing room unifying 4 North American feeds with instant squad tracking',
        '2026/27 FIS points engine enforcing Best-3 rules and the +8.00 adder',
        'R&D / Prototype: wheeled SL/GS ski carrier, gate camera mounts & DIY telemetry research',
      ],
      links: [
        {
          index: '03',
          title: 'Race-Day Timing Room',
          desc: '4 live North American timing feeds & on-device start-list parsing',
          href: '/hub',
          tag: 'LIVE',
        },
        {
          index: '04',
          title: '2026/27 FIS Points Calculator',
          desc: 'Exact decimal penalty, Best-3 list simulator & target-time solver',
          href: '/fis-points-calculator',
          tag: '2026/27',
        },
        {
          index: '05',
          title: '2026/27 FIS Rules Pillar Guide',
          desc: 'Plain-language bilingual breakdown of Z=0, +8.00 & clamping order',
          href: '/guides/fis-points-2026-27',
          tag: 'GUIDE',
        },
      ] as DualityLinkRow[],
    },
  },
  fr: {
    kicker: 'PREUVE DE TRAVAIL · MONTRÉAL ET LAURENTIDES, QC',
    watermark: 'ON / OFF',
    quote:
      'Courir tout en entraînant est une preuve de travail délibérée. Chaque trajectoire, déclenchement et transition de vitesse que j’enseigne est testé en direct entre les portes FIS.',
    principles: [
      {
        index: '01',
        title: 'Minimalisme par l’action',
        body: 'Préparer uniquement le nécessaire pour entrer au portillon ou livrer l’outil. Les répétitions de qualité sur neige et les outils en direct battent la théorie.',
      },
      {
        index: '02',
        title: 'Expérience alpine internationale',
        body: 'Cinq saisons FIS avec Équipe du Québec et S1 Racing à Saas-Fee, Les Deux Alpes, au Chili, en Italie et aux États-Unis — et 2 athlètes U16 de fin de semaine menés aux Championnats provinciaux dès ma première saison.',
      },
    ],
    onSnow: {
      titleTop: 'SUR',
      titleBottom: 'NEIGE',
      eyebrow: 'CLUB DE SKI MONT GARCEAU · 2026–27',
      summary:
        'Direction d’un groupe performance U18 FIS de 7–8 athlètes sur 75 jours d’hiver : entraînements techniques et tactiques quotidiens, traçage, analyse vidéo image par image, déplacements et coordination scolaire.',
      bullets: [
        'Géométrie de ligne et déclenchement hâtif inspirés du sport automobile',
        'Rétroaction vidéo image par image et planification individuelle des courses',
        'Voix bilingue active : coaching micro ouvert sur @julian.hyun.brunet et @kingjulianhq',
      ],
      links: [
        {
          index: '01',
          title: 'Coaching et méthodologie',
          desc: 'Structure du programme U18 FIS, progression technique et vidéo',
          href: '/fr/coaching',
          tag: 'MONT GARCEAU',
        },
        {
          index: '02',
          title: 'Partenaires et kit média',
          desc: 'Récit alpin bilingue EN/FR-CA, préparation de skis et crédibilité',
          href: '/fr/partenaires',
          tag: 'DOSSIER',
        },
      ] as DualityLinkRow[],
    },
    offSnow: {
      titleTop: 'HORS',
      titleBottom: 'NEIGE',
      eyebrow: 'LOGICIELS ALPINS ET LABO MATÉRIEL',
      badge: 'R&D / PROTOTYPE',
      summary:
        'Conception d’outils bilingues sans superflu pour le froid, d’automatisations d’entraînement (Obsidian, GitHub, DaVinci Resolve) et de prototypes 3D pour la salle de fartage.',
      bullets: [
        'Salle de chrono réunissant 4 flux nord-américains avec suivi d’équipe instantané',
        'Moteur de points FIS 2026/27 appliquant les règles Top-3 et l’ajout +8,00',
        'R&D / Prototype : chariot à skis SL/GS, supports caméra de porte et télémétrie DIY',
      ],
      links: [
        {
          index: '03',
          title: 'Salle de chrono en direct',
          desc: '4 flux nord-américains et lecture locale des listes de départ',
          href: '/fr/chrono',
          tag: 'DIRECT',
        },
        {
          index: '04',
          title: 'Calculateur de points FIS 2026/27',
          desc: 'Pénalité décimale exacte, simulation Top-3 et temps cible',
          href: '/calculateur-points-fis',
          tag: '2026/27',
        },
        {
          index: '05',
          title: 'Guide des règles FIS 2026/27',
          desc: 'Explication claire de Z=0, +8,00 et de l’ordre de plafonnement',
          href: '/fr/guides/points-fis-2026-27',
          tag: 'GUIDE',
        },
      ] as DualityLinkRow[],
    },
  },
} as const;

export const GATE_08_EDITORIAL = {
  en: {
    labBadge: 'ALPINE LAB · R&D / PROTOTYPE',
    labNote:
      'Off-snow program stack: automated coaching & video ops (Obsidian, GitHub, DaVinci Resolve) plus 3D-printed ski-room prototypes and open-source telemetry research.',
    coachExtra:
      '75-day winter performance program · Frame-by-frame video review · Multi-camp logistics & school-absence coordination.',
    handoffHeading: 'EXPLORE THE ECOSYSTEM',
    handoffRows: [
      {
        index: '01',
        title: 'TIMING ROOM →',
        desc: 'Live race-day board across 4 North American feeds with instant squad filtering.',
        href: '/hub',
        tag: 'LIVE',
        primary: true,
      },
      {
        index: '02',
        title: 'FIS POINTS CALCULATOR →',
        desc: '2026/27 exact decimal penalty, Best-3 list simulator, and target-time solver.',
        href: '/fis-points-calculator',
        tag: '2026/27',
      },
      {
        index: '03',
        title: 'COACHING →',
        desc: 'U18 FIS Men program architecture, biomechanics review, and technical camps.',
        href: '/coaching',
        tag: 'LAB',
      },
      {
        index: '04',
        title: 'PARTNERS →',
        desc: 'Media kit, verified competitive credentials, and bilingual EN/FR-CA reach.',
        href: '/partners',
        tag: 'DOSSIER',
      },
    ] as HandoffIndexRow[],
    contactHeading: 'DIRECT CONTACT',
    contactNote: 'Zero contact forms · Zero tracking cookies · Direct replies only',
    contactRoutes: [
      {
        label: 'ATHLETES & PROGRAMS',
        email: 'coach@jbrunet.com',
        detail: 'U18 FIS coaching, video review & club inquiries',
      },
      {
        label: 'BRANDS & MEDIA',
        email: 'business@jbrunet.com',
        detail: 'Partnerships, gear stories & bilingual productions',
      },
      {
        label: 'GENERAL & SPORT-TECH',
        email: 'julian@jbrunet.com',
        detail: 'Timing tools, software engineering & Alpine Lab R&D',
      },
    ] as ContactRoute[],
  },
  fr: {
    labBadge: 'LABO ALPIN · R&D / PROTOTYPE',
    labNote:
      'Hors neige : automatisations vidéo et entraînement (Obsidian, GitHub, DaVinci Resolve), prototypes imprimés en 3D pour la salle de fartage et recherche en télémétrie.',
    coachExtra:
      'Programme performance hivernal de 75 jours · Analyse vidéo image par image · Logistique multi-camps et coordination scolaire.',
    handoffHeading: 'EXPLORER L’ÉCOSYSTÈME',
    handoffRows: [
      {
        index: '01',
        title: 'SALLE DE CHRONO →',
        desc: 'Tableau de course en direct sur 4 flux nord-américains avec filtrage d’équipe.',
        href: '/fr/chrono',
        tag: 'DIRECT',
        primary: true,
      },
      {
        index: '02',
        title: 'CALCULATEUR POINTS FIS →',
        desc: 'Pénalité décimale exacte 2026/27, simulation Top-3 et calcul du temps cible.',
        href: '/calculateur-points-fis',
        tag: '2026/27',
      },
      {
        index: '03',
        title: 'COACHING →',
        desc: 'Architecture du programme U18 FIS, analyse biomécanique et camps techniques.',
        href: '/fr/coaching',
        tag: 'LABO',
      },
      {
        index: '04',
        title: 'PARTENAIRES →',
        desc: 'Kit média, résultats compétitifs vérifiés et portée bilingue EN/FR-CA.',
        href: '/fr/partenaires',
        tag: 'DOSSIER',
      },
    ] as HandoffIndexRow[],
    contactHeading: 'CONTACT DIRECT',
    contactNote: 'Zéro formulaire · Zéro témoin de suivi · Réponses directes uniquement',
    contactRoutes: [
      {
        label: 'ATHLÈTES & PROGRAMMES',
        email: 'coach@jbrunet.com',
        detail: 'Coaching U18 FIS, analyse vidéo et demandes de clubs',
      },
      {
        label: 'MARQUES & MÉDIAS',
        email: 'business@jbrunet.com',
        detail: 'Partenariats, contenu matériel et productions bilingues',
      },
      {
        label: 'GÉNÉRAL & SPORT-TECH',
        email: 'julian@jbrunet.com',
        detail: 'Outils de chrono, ingénierie logicielle et R&D Labo Alpin',
      },
    ] as ContactRoute[],
  },
} as const;

export const FOOTER_EDITORIAL_NAV = {
  en: {
    brandLine: 'JULIAN HYUN BRUNET',
    subLine: 'MONT GARCEAU & MONTREAL, QC · CAN · FIS 6100596',
    routesHeading: 'PLATFORM',
    links: [
      { label: 'Course Monograph', href: '/' },
      { label: 'Timing Room (Live)', href: '/hub' },
      { label: 'FIS Points Calculator', href: '/fis-points-calculator' },
      { label: '2026/27 FIS Guide', href: '/guides/fis-points-2026-27' },
      { label: 'Coaching & Lab', href: '/coaching' },
      { label: 'Partners & Media Kit', href: '/partners' },
    ] as FooterRouteLink[],
  },
  fr: {
    brandLine: 'JULIAN HYUN BRUNET',
    subLine: 'MONT GARCEAU & MONTRÉAL, QC · CAN · FIS 6100596',
    routesHeading: 'PLATEFORME',
    links: [
      { label: 'Parcours (Accueil)', href: '/fr' },
      { label: 'Salle de chrono', href: '/fr/chrono' },
      { label: 'Calculateur points FIS', href: '/calculateur-points-fis' },
      { label: 'Guide FIS 2026/27', href: '/fr/guides/points-fis-2026-27' },
      { label: 'Coaching et Labo', href: '/fr/coaching' },
      { label: 'Partenaires et kit média', href: '/fr/partenaires' },
    ] as FooterRouteLink[],
  },
} as const;

export function getHomeLocale(routeLocale: Locale | undefined): Locale {
  return routeLocale === 'fr' ? 'fr' : 'en';
}
