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
  title: Record<Locale, string>;
  summary: Record<Locale, string>;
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
    title: {
      en: 'Private On-Snow Coaching',
      fr: 'Coaching privé sur neige',
    },
    summary: {
      en: '1-on-1 or small-group GS & SL technical blocks around Mont Garceau.',
      fr: 'Séances techniques GS et SL en individuel ou petit groupe au Mont Garceau.',
    },
    signalGoal: 25,
  },
  {
    id: 'video-line-review',
    index: '02',
    category: { en: 'VIDEO', fr: 'VIDÉO' },
    title: {
      en: 'Remote Video Breakdown',
      fr: 'Analyse vidéo à distance',
    },
    summary: {
      en: 'Frame-by-frame voice-over on line geometry, edge timing, and concrete drills.',
      fr: 'Diagnostics image par image : géométrie de ligne, timing et éducatifs.',
    },
    signalGoal: 25,
  },
  {
    id: 'fis-points-strategy',
    index: '03',
    category: { en: 'FIS STRATEGY', fr: 'STRATÉGIE FIS' },
    title: {
      en: '2026/27 FIS Points Guidance',
      fr: 'Stratégie points FIS 2026/27',
    },
    summary: {
      en: '1-on-1 help navigating Best-3 points lists, penalty targeting, and race selection.',
      fr: 'Accompagnement sur les listes Best-3, cibles de pénalité et choix de courses.',
    },
    signalGoal: 20,
  },
  {
    id: 'alpine-lab-projects',
    index: '04',
    category: { en: 'FUTURE LAB', fr: 'FUTUR LABO' },
    title: {
      en: 'Timing Tools & 3D Prototypes',
      fr: 'Outils chrono & prototypes 3D',
    },
    summary: {
      en: 'Nothing built or sold yet—gauging interest in future timing or ski-room ideas.',
      fr: 'Rien de vendu pour l’instant — simple sondage pour de futurs outils d’atelier.',
    },
    signalGoal: 30,
  },
];

export const INTEREST_COPY = {
  en: {
    tag: 'ALPINE LAB / COACHING & STRATEGY',
    title: 'ALPINE SKI COACHING & FIS STRATEGY',
    lead: 'Exploring private on-snow blocks near Mont Garceau, remote GS/SL video review, and 2026/27 FIS points planning. Nothing is for sale yet—tap below to register anonymous interest or email directly.',
    privacyStrip: 'ANONYMOUS COUNTS ONLY · NO EMAILS · NO FORMS',
    totalVotesLabel: 'SIGNALS',
    earlyGaugeLabel: 'EARLY GAUGE · OPEN',
    cardOpenBadge: 'OPEN FOR INTEREST · EARLY GAUGE',
    cardRecordedBadge: 'INTEREST RECORDED ✓',
    interestedUnit: 'INTERESTED',
    goalPrefix: 'GOAL',
    voteBtn: '+ I’M INTERESTED',
    votedBtn: 'INTERESTED ✓ · UNDO',
    syncingLabel: 'SYNCING...',
    contactTitle: 'DIRECT EMAIL',
    contactLead: 'Coaching, clubs, or partnerships—email directly. No forms on this site.',
    emailCta: 'COACH@JBRUNET.COM →',
    copyEmailBtn: 'COPY EMAIL',
    copiedEmailBtn: 'COPIED ✓',
    socialsTitle: 'SOCIALS',
    toolsBridgeLead: 'Need live FIS timing or points calculators?',
    toolsBridgeCta: 'TIMING ROOM →',
  },
  fr: {
    tag: 'LABO ALPIN / COACHING & STRATÉGIE',
    title: 'COACHING SKI ALPIN & STRATÉGIE FIS',
    lead: 'Sondage d’intérêt pour des séances privées au Mont Garceau, des analyses vidéo GS/SL à distance et un accompagnement points FIS 2026/27. Rien n’est en vente pour l’instant — signalez votre intérêt anonymement ou écrivez par courriel.',
    privacyStrip: 'COMPTEURS ANONYMES UNIQUEMENT · NI COURRIEL · NI FORMULAIRE',
    totalVotesLabel: 'SIGNAUX',
    earlyGaugeLabel: 'SONDAGE OUVERT',
    cardOpenBadge: 'SONDAGE D’INTÉRÊT OUVERT',
    cardRecordedBadge: 'INTÉRÊT ENREGISTRÉ ✓',
    interestedUnit: 'INTÉRESSÉS',
    goalPrefix: 'SEUIL',
    voteBtn: '+ ÇA M’INTÉRESSE',
    votedBtn: 'INTÉRESSÉ ✓ · ANNULER',
    syncingLabel: 'SYNCHRO...',
    contactTitle: 'COURRIEL DIRECT',
    contactLead: 'Coaching, clubs ou partenariats — écrivez directement. Aucun formulaire ici.',
    emailCta: 'COACH@JBRUNET.COM →',
    copyEmailBtn: 'COPIER',
    copiedEmailBtn: 'COPIÉ ✓',
    socialsTitle: 'RÉSEAUX',
    toolsBridgeLead: 'Besoin du chrono FIS en direct ou des calculateurs ?',
    toolsBridgeCta: 'SALLE DE CHRONO →',
  },
} as const;
