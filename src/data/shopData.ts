import type { Locale } from './runStore';

export type InterestTopicId =
  | 'private-on-snow'
  | 'video-line-review'
  | 'fis-points-strategy'
  | 'alpine-lab-projects';

export interface InterestTopic {
  id: InterestTopicId;
  index: string;
  category: Record<Locale, string>;
  format: Record<Locale, string>;
  title: Record<Locale, string>;
  summary: Record<Locale, string>;
  deliverables: Record<Locale, readonly [string, string, string]>;
  mailtoSubject?: Record<Locale, string>;
  mailtoBody?: Record<Locale, string>;
  signalGoal: number;
}

export const CONTACT_EMAIL = 'coach@jbrunet.com';

export const SOCIAL_CHANNELS = [
  {
    id: 'li-julian',
    platform: 'LINKEDIN',
    handle: 'Julian Hyun Brunet',
    href: 'https://www.linkedin.com/in/julian-hyun-brunet',
  },
  {
    id: 'ig-julian',
    platform: 'INSTAGRAM',
    handle: '@julian.hyun.brunet',
    href: 'https://www.instagram.com/julian.hyun.brunet/',
  },
  {
    id: 'ig-kingjulianhq',
    platform: 'INSTAGRAM',
    handle: '@kingjulianhq',
    href: 'https://www.instagram.com/kingjulianhq/',
  },
  {
    id: 'tt-kingjulianhq',
    platform: 'TIKTOK',
    handle: '@kingjulianhq',
    href: 'https://www.tiktok.com/@kingjulianhq',
  },
] as const;

export const INTEREST_TOPICS: InterestTopic[] = [
  {
    id: 'private-on-snow',
    index: '01',
    category: { en: 'COACHING', fr: 'COACHING' },
    format: { en: 'ON-SNOW · MONT GARCEAU', fr: 'SUR NEIGE · MONT GARCEAU' },
    title: {
      en: 'Private On-Snow Coaching',
      fr: 'Coaching privé sur neige',
    },
    summary: {
      en: '1-on-1 or small-group GS & SL technical blocks around Mont Garceau and Laurentian/Lanaudière venues.',
      fr: 'Blocs techniques GS et SL en individuel ou petit groupe autour du Mont Garceau (Lanaudière / Laurentides).',
    },
    deliverables: {
      en: [
        'Pre-session video baseline & course-inspection cue card',
        'Multi-angle 120fps gate filming with split timing checkpoints',
        'Written post-session technical debrief & next-block drills',
      ],
      fr: [
        'Bilan vidéo préalable et repères ciblés pour la reconnaissance',
        'Captation vidéo 120 ips multi-angles avec temps de passage',
        'Compte rendu technique écrit et éducatifs pour le bloc suivant',
      ],
    },
    mailtoSubject: {
      en: '[FIS U18+ Coaching] Private On-Snow Block Inquiry',
      fr: '[Coaching FIS U18+] Demande de bloc privé sur neige',
    },
    mailtoBody: {
      en: [
        'Hello Julian,',
        '',
        'I am inquiring about a private on-snow block (FIS U18+, age 16+):',
        '- Athlete Name:',
        '- Birth Year (2010 or older for 2026/27 U18+) / FIS Code:',
        '- Primary Discipline (GS / SL):',
        '- Parent / Guardian Name & Email (required if under 18):',
        '- Preferred Dates / Mont Garceau Window:',
      ].join('\n'),
      fr: [
        'Bonjour Julian,',
        '',
        'Je souhaite me renseigner pour un bloc privé sur neige (FIS U18+, 16 ans +) :',
        '- Nom de l’athlète :',
        '- Année de naissance (2010 ou avant pour U18+ 2026/27) / Code FIS :',
        '- Discipline principale (GS / SL) :',
        '- Nom et courriel du parent/tuteur (requis si moins de 18 ans) :',
        '- Période souhaitée au Mont Garceau :',
      ].join('\n'),
    },
    signalGoal: 25,
  },
  {
    id: 'video-line-review',
    index: '02',
    category: { en: 'VIDEO', fr: 'VIDÉO' },
    format: { en: 'REMOTE · 48H TURNAROUND', fr: 'À DISTANCE · DÉLAI 48 H' },
    title: {
      en: 'Remote Video Breakdown',
      fr: 'Analyse vidéo à distance',
    },
    summary: {
      en: 'Frame-by-frame voice-over on line geometry, edge-build timing, and concrete on-hill corrections.',
      fr: 'Diagnostics image par image avec voix hors champ : géométrie de ligne, prise de carre et correctifs concrets.',
    },
    deliverables: {
      en: [
        'Annotated telestration of apex height, rise-line entry & fall-line exit',
        'Frame-accurate voice-over comparing training vs. race runs',
        '3 prioritized drills + equipment/cuff-alignment sanity checks',
      ],
      fr: [
        'Schémas annotés : hauteur de courbe, entrée en ligne et sortie en pente',
        'Commentaire audio image par image comparant entraînement et course',
        '3 éducatifs prioritaires et vérifications de réglage matériel',
      ],
    },
    mailtoSubject: {
      en: '[FIS U18+ Video] Remote GS/SL Line-Geometry Review',
      fr: '[Vidéo FIS U18+] Analyse de géométrie de ligne GS/SL',
    },
    mailtoBody: {
      en: [
        'Hello Julian,',
        '',
        'I would like to schedule a remote GS/SL video review (FIS U18+):',
        '- Athlete Name & Birth Year (2010 or older):',
        '- 7-Digit FIS Code:',
        '- Discipline & Course (e.g., Race / Training Pitch):',
        '- Video Link (unlisted YouTube / Drive / Hudl):',
        '- Parent / Guardian Email (if athlete is under 18):',
      ].join('\n'),
      fr: [
        'Bonjour Julian,',
        '',
        'Je souhaite planifier une analyse vidéo GS/SL à distance (FIS U18+) :',
        '- Nom de l’athlète et année de naissance (2010 ou avant) :',
        '- Code FIS (7 chiffres) :',
        '- Discipline et contexte (course / entraînement) :',
        '- Lien vidéo (YouTube non répertorié / Drive / Hudl) :',
        '- Courriel du parent/tuteur (si athlète mineur) :',
      ].join('\n'),
    },
    signalGoal: 25,
  },
  {
    id: 'fis-points-strategy',
    index: '03',
    category: { en: 'FIS STRATEGY', fr: 'STRATÉGIE FIS' },
    format: { en: '1-ON-1 · 2026/27 RULES', fr: '1-À-1 · RÈGLES 2026/27' },
    title: {
      en: '2026/27 FIS Points Guidance',
      fr: 'Stratégie points FIS 2026/27',
    },
    summary: {
      en: '1-on-1 planning around Best-3 points lists, +8.00 adder penalty floors, and start-order selection.',
      fr: 'Accompagnement sur les listes des 3 meilleurs résultats, les planchers avec ajout +8,00 et le choix des départs.',
    },
    deliverables: {
      en: [
        'Audit of current SL/GS Best-3 & Speed Best-2 surcharge exposure (+20% / +44%)',
        'Target calendar mapping around Level 2–4 +8.00 adder & minimum floors',
        'Run 2 scoring targets & bib-progression roadmap across weekly lists',
      ],
      fr: [
        'Audit de vos 3 meilleurs scores SL/GS et majorations (+20 % / +44 %)',
        'Ciblage de calendrier intégrant l’ajout +8,00 (niveaux 2–4) et les planchers',
        'Objectifs de score en 2e manche et plan de progression des dossards',
      ],
    },
    mailtoSubject: {
      en: '[FIS U18+ Strategy] 2026/27 Points & Calendar Planning',
      fr: '[Stratégie FIS U18+] Planification points et calendrier 2026/27',
    },
    mailtoBody: {
      en: [
        'Hello Julian,',
        '',
        'I am looking for 2026/27 FIS points strategy planning (FIS U18+):',
        '- Athlete Name & 7-Digit FIS Code:',
        '- Current SL / GS FIS Points & Target Next-List Goal:',
        '- Season Region (QC / East CAN / Nor-Am / US):',
        '- Parent / Guardian Email (if athlete is under 18):',
      ].join('\n'),
      fr: [
        'Bonjour Julian,',
        '',
        'Je souhaite un accompagnement stratégique pour la saison FIS 2026/27 (FIS U18+) :',
        '- Nom de l’athlète et code FIS :',
        '- Points FIS actuels (SL / GS) et objectif de liste :',
        '- Circuit principal (QC / Est CAN / Nor-Am / É.-U.) :',
        '- Courriel du parent/tuteur (si athlète mineur) :',
      ].join('\n'),
    },
    signalGoal: 20,
  },
  {
    id: 'alpine-lab-projects',
    index: '04',
    category: { en: 'FUTURE LAB', fr: 'FUTUR LABO' },
    format: { en: 'OPEN TOOLS · FREE', fr: 'OUTILS OUVERTS · GRATUIT' },
    title: {
      en: 'Timing Tools & 3D Prototypes',
      fr: 'Outils chrono & prototypes 3D',
    },
    summary: {
      en: 'Nothing built for sale yet—gauging interest in open ski-room tooling and live FIS telemetry upgrades.',
      fr: 'Rien n’est vendu pour l’instant — simple sondage pour les futurs outils d’atelier et améliorations du chrono FIS.',
    },
    deliverables: {
      en: [
        'Free 2026/27 Timing Room & client-side PDF start-list parser already live',
        'Exploration of 3D-printed boot/pole/gate-timing ski-room hardware',
        'Zero paywalls, zero accounts, anonymous community signal counter only',
      ],
      fr: [
        'Salle de Chrono 2026/27 et lecteur local de listes de départ déjà gratuits',
        'Exploration de prototypes imprimés en 3D pour l’atelier et le chronométrage',
        'Aucun accès payant, aucun compte, uniquement un indicateur d’intérêt anonyme',
      ],
    },
    signalGoal: 30,
  },
];

export const CODEX_0484_PREVIEW_COPY = {
  en: {
    kicker: 'CODEX 0484 · LINE-GEOMETRY PREVIEW',
    title: 'How Video Review Reads the Pitch',
    metaStrip: 'MONT SAINTE-ANNE · FIS GS CODEX 0484 · APR 11, 2026 · 34.95 PB (12TH)',
    lead: 'Instead of generic cues, every review maps where your ski pressure peaks relative to the gate panel—comparing a high early apex (34.95 pace) against late tail drift across a steep pitch.',
    svgAriaLabel:
      'Line-geometry diagram comparing optimal high-apex Giant Slalom trajectory (34.95 pace) versus late-drift arc (+0.42s) through three GS gate panels',
    legendOptimal: 'HIGH EARLY APEX (34.95 PACE)',
    legendDrift: 'LATE DRIFT (+0.42S PER PITCH)',
    svgOptimalTag: '34.95 LINE · EARLY RELEASE',
    svgDriftTag: '+0.42s LATE DRIFT',
    svgFallLineLabel: 'FALL LINE',
    svgGateLabels: ['G1', 'G2 · 0484 PITCH', 'G3'] as const,
    callouts: [
      {
        code: '01',
        title: 'HIGH APEX ABOVE GATE',
        body: 'Initiate edge angle and rotation before the rise line so 75% of direction change finishes above the stub.',
      },
      {
        code: '02',
        title: 'EARLY PRESSURE LOAD',
        body: 'Stack center of mass over the outside ski into the fall line rather than absorbing compression late in the turn.',
      },
      {
        code: '03',
        title: 'CLEAN FALL-LINE EXIT',
        body: 'Flatten the ski immediately past the panel to carry speed onto the next flat—avoiding tail skid below the gate.',
      },
    ] as const,
    telemetryCta: 'INSPECT CODEX 0484 RACE TELEMETRY →',
    telemetryHref: '/hub?mode=race&lt=309223&season=2026',
  },
  fr: {
    kicker: 'CODEX 0484 · APERÇU GÉOMÉTRIE DE LIGNE',
    title: 'Comment l’analyse vidéo lit la pente',
    metaStrip: 'MONT SAINTE-ANNE · GS FIS CODEX 0484 · 11 AVR. 2026 · 34,95 RECORD (12E)',
    lead: 'Plutôt que des conseils généraux, chaque revue situe l’appui maximal par rapport à la porte : comparer un sommet haut précoce (rythme 34,95) à une dérive tardive dans le mur.',
    svgAriaLabel:
      'Schéma de géométrie de ligne comparant la trajectoire optimale à sommet haut en slalom géant (rythme 34,95) et une dérive tardive (+0,42 s) sur trois portes',
    legendOptimal: 'SOMMET HAUT TÔT (RYTHME 34,95)',
    legendDrift: 'DÉRIVE TARDIVE (+0,42 S / MUR)',
    svgOptimalTag: 'LIGNE 34,95 · TRANSITION TÔT',
    svgDriftTag: '+0,42 s DÉRIVE TARDIVE',
    svgFallLineLabel: 'LIGNE DE PENTE',
    svgGateLabels: ['P1', 'P2 · MUR 0484', 'P3'] as const,
    callouts: [
      {
        code: '01',
        title: 'SOMMET HAUT AU-DESSUS DE LA PORTE',
        body: 'Amorcer la prise de carre et le changement de direction avant la ligne de montée pour boucler 75 % du virage en haut de porte.',
      },
      {
        code: '02',
        title: 'MISE EN PRESSION PRÉCOCE',
        body: 'Aligner le centre de masse sur le ski extérieur dès l’entrée dans la pente au lieu d’absorber en retard au pied de porte.',
      },
      {
        code: '03',
        title: 'SORTIE DANS L’AXE DE PENTE',
        body: 'Remettre le ski à plat dès le passage du panneau pour conserver la vitesse vers le plat suivant sans dérapage des talons.',
      },
    ] as const,
    telemetryCta: 'VOIR LA TÉLÉMÉTRIE CODEX 0484 →',
    telemetryHref: '/fr/chrono?mode=race&lt=309223&season=2026',
  },
} as const;

export const INTEREST_COPY = {
  en: {
    tag: 'ALPINE LAB / COACHING & STRATEGY',
    title: 'ALPINE SKI COACHING & FIS STRATEGY',
    lead: 'Structured private coaching around Mont Garceau, remote GS/SL video line-geometry review, and 2026/27 FIS points planning. Nothing is sold via checkout—signal anonymous interest below or send a pre-filled inquiry email directly.',
    privacyStrip: 'ANONYMOUS COUNTS ONLY · NO CHECKOUT · NO FORMS · ZERO TRACKERS',
    slaBadge: 'RESPONSE SLA · 24–48H',
    slaDetail: 'Direct reply from Julian Brunet within 24–48 hours (training-block schedule permitting).',
    eligibilityBadge: 'FIS U18+ ONLY · AGE 16+',
    eligibilityTitle: 'FIS U18+ ELIGIBILITY & LAW 25 POLICY',
    eligibilityBody:
      'All coaching blocks, video reviews, and FIS strategy plans are strictly scoped to FIS U18+ athletes (age 16+, birth years 2010 and older for the 2026/27 season). U14/U16 programs are not offered here. In compliance with Québec Law 25 s. 4.1, inquiries for athletes under 18 must CC a parent or legal guardian, and no information is collected from minors under 14.',
    deliverablesKicker: 'STRUCTURED DELIVERABLES & INTEREST GAUGE',
    deliverablesHeading: 'Coaching Tracks & Deliverables',
    deliverablesLabel: 'INCLUDED DELIVERABLES',
    inquireTrackCta: 'EMAIL ABOUT THIS TRACK →',
    openToolsCta: 'OPEN TIMING ROOM →',
    totalVotesLabel: 'SIGNALS',
    earlyGaugeLabel: 'EARLY GAUGE · OPEN',
    cardOpenBadge: 'OPEN FOR INTEREST · EARLY GAUGE',
    cardRecordedBadge: 'INTEREST RECORDED ✓',
    interestedUnit: 'INTERESTED',
    goalPrefix: 'GOAL',
    voteBtn: '+ I’M INTERESTED',
    votedBtn: 'INTERESTED ✓ · UNDO',
    syncingLabel: 'SYNCING...',
    contactTitle: 'DIRECT EMAIL & INQUIRY',
    contactLead:
      'Send a pre-filled coaching, video, or club inquiry directly to coach@jbrunet.com (24–48h reply SLA). Zero forms or account walls.',
    emailCta: 'EMAIL COACH@JBRUNET.COM →',
    copyEmailBtn: 'COPY EMAIL',
    copiedEmailBtn: 'COPIED ✓',
    copiedEmailAnnounce: 'coach@jbrunet.com copied to clipboard.',
    socialsTitle: 'SOCIALS',
    toolsBridgeLead: 'Need live 2026/27 FIS points calculations or race-day timing?',
    toolsBridgeCta: 'TIMING ROOM →',
    calcBridgeCta: 'FIS POINTS CALCULATOR →',
  },
  fr: {
    tag: 'LABO ALPIN / COACHING & STRATÉGIE',
    title: 'COACHING SKI ALPIN & STRATÉGIE FIS',
    lead: 'Coaching privé structuré autour du Mont Garceau, analyse vidéo GS/SL à distance et stratégie points FIS 2026/27. Rien n’est vendu par panier en ligne — signalez votre intérêt anonymement ou envoyez un courriel prérempli.',
    privacyStrip: 'COMPTEURS ANONYMES UNIQUEMENT · NI PANIER · NI FORMULAIRE · ZÉRO TRACEUR',
    slaBadge: 'DÉLAI RÉPONSE · 24 À 48 H',
    slaDetail: 'Réponse directe de Julian Brunet sous 24 à 48 heures (selon le calendrier sur neige).',
    eligibilityBadge: 'FIS U18+ UNIQUEMENT · 16 ANS +',
    eligibilityTitle: 'ADMISSIBILITÉ FIS U18+ & LOI 25',
    eligibilityBody:
      'Les blocs de coaching, revues vidéo et plans stratégiques s’adressent exclusivement aux athlètes FIS U18+ (16 ans et plus, années de naissance 2010 et antérieures en 2026/27). Aucun programme U14/U16 n’est offert ici. Conformément à la Loi 25 (art. 4.1), toute demande visant un athlète de moins de 18 ans doit inclure un parent ou tuteur légal en copie, et aucun renseignement n’est recueilli auprès de mineurs de moins de 14 ans.',
    deliverablesKicker: 'LIVRABLES STRUCTURÉS & SONDAGE D’INTÉRÊT',
    deliverablesHeading: 'Volets de coaching & livrables',
    deliverablesLabel: 'LIVRABLES INCLUS',
    inquireTrackCta: 'ÉCRIRE POUR CE VOLET →',
    openToolsCta: 'OUVRIR SALLE CHRONO →',
    totalVotesLabel: 'SIGNAUX',
    earlyGaugeLabel: 'SONDAGE OUVERT',
    cardOpenBadge: 'SONDAGE D’INTÉRÊT OUVERT',
    cardRecordedBadge: 'INTÉRÊT ENREGISTRÉ ✓',
    interestedUnit: 'INTÉRESSÉS',
    goalPrefix: 'SEUIL',
    voteBtn: '+ ÇA M’INTÉRESSE',
    votedBtn: 'INTÉRESSÉ ✓ · ANNULER',
    syncingLabel: 'SYNCHRO...',
    contactTitle: 'COURRIEL DIRECT & DEMANDE',
    contactLead:
      'Envoyez un courriel prérempli (coaching, vidéo ou club) directement à coach@jbrunet.com (réponse sous 24 à 48 h). Aucun formulaire sur ce site.',
    emailCta: 'ÉCRIRE À COACH@JBRUNET.COM →',
    copyEmailBtn: 'COPIER COURRIEL',
    copiedEmailBtn: 'COPIÉ ✓',
    copiedEmailAnnounce: 'coach@jbrunet.com copié dans le presse-papiers.',
    socialsTitle: 'RÉSEAUX',
    toolsBridgeLead: 'Besoin du chrono FIS en direct ou des calculateurs 2026/27 ?',
    toolsBridgeCta: 'SALLE DE CHRONO →',
    calcBridgeCta: 'CALCULATEUR POINTS FIS →',
  },
} as const;

export function buildCoachingMailto(
  locale: Locale,
  topicId?: InterestTopicId
): string {
  const topic = topicId
    ? INTEREST_TOPICS.find((item) => item.id === topicId)
    : undefined;
  const subject =
    topic?.mailtoSubject?.[locale] ??
    (locale === 'fr'
      ? '[Coaching FIS U18+] Demande d’information — jbrunet.com'
      : '[FIS U18+ Coaching] Inquiry — jbrunet.com');
  const body =
    topic?.mailtoBody?.[locale] ??
    (locale === 'fr'
      ? [
          'Bonjour Julian,',
          '',
          'Je souhaite échanger au sujet du coaching FIS U18+ (16 ans +) :',
          '- Volet souhaité (Sur neige / Vidéo à distance / Stratégie FIS) :',
          '- Nom de l’athlète et année de naissance (2010 ou avant) :',
          '- Code FIS (7 chiffres) :',
          '- Courriel du parent/tuteur (si moins de 18 ans) :',
        ].join('\n')
      : [
          'Hello Julian,',
          '',
          'I am reaching out regarding FIS U18+ coaching (age 16+):',
          '- Track (Private On-Snow / Remote Video / FIS Strategy):',
          '- Athlete Name & Birth Year (2010 or older):',
          '- 7-Digit FIS Code:',
          '- Parent / Guardian Email (if athlete is under 18):',
        ].join('\n'));

  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
