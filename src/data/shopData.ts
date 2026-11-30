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
  question: Record<Locale, string>;
  description: Record<Locale, string>;
  signalGoal: number;
  statusTag: Record<Locale, string>;
}

export const CONTACT_EMAIL = 'coach@jbrunet.com';

export const SOCIAL_CHANNELS = [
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
    category: { en: 'PRIVATE COACHING', fr: 'COACHING PRIVÉ' },
    title: {
      en: 'Private On-Snow Coaching',
      fr: 'Coaching privé sur neige',
    },
    question: {
      en: 'Interested in private 1-on-1 or small-group GS / SL sessions?',
      fr: 'Intéressé par des séances privées GS / SL en individuel ou petit groupe ?',
    },
    description: {
      en: 'Gauging interest in occasional private technical blocks (turn initiation, fall-line pressure, gate tactics) around Mont Garceau and the Laurentians outside U18 team schedules.',
      fr: 'Évaluation de l’intérêt pour des séances techniques privées (déclenchement, appui en ligne de pente, tactique en portes) au Mont Garceau et dans les Laurentides hors horaire U18.',
    },
    signalGoal: 25,
    statusTag: { en: 'INTEREST CHECK', fr: 'SONDAGE' },
  },
  {
    id: 'video-line-review',
    index: '02',
    category: { en: 'VIDEO FEEDBACK', fr: 'ANALYSE VIDÉO' },
    title: {
      en: 'Remote Video Line-Geometry Review',
      fr: 'Revue vidéo & géométrie de ligne à distance',
    },
    question: {
      en: 'Would you use frame-by-frame voice-over run breakdowns?',
      fr: 'Utiliseriez-vous des analyses vidéo commentées image par image ?',
    },
    description: {
      en: 'Testing demand for remote GS/SL video diagnostics focused on timing, line height, edge angles, and concrete drills you can take straight to your next training block.',
      fr: 'Test d’intérêt pour des diagnostics vidéo GS/SL à distance axés sur le rythme, la hauteur de ligne, les angles de carre et des éducatifs concrets.',
    },
    signalGoal: 25,
    statusTag: { en: 'INTEREST CHECK', fr: 'SONDAGE' },
  },
  {
    id: 'fis-points-strategy',
    index: '03',
    category: { en: 'FIS STRATEGY', fr: 'STRATÉGIE FIS' },
    title: {
      en: '2026/27 FIS Points & Calendar Guidance',
      fr: 'Orientation points FIS & calendrier 2026/27',
    },
    question: {
      en: 'Interested in 1-on-1 help navigating Best-3 lists & race selection?',
      fr: 'Intéressé par un accompagnement sur les listes Best-3 et le choix des courses ?',
    },
    description: {
      en: 'Gauging demand from U18/U21 athletes and families looking for structured guidance on the 2026/27 Best-3 scoring shift, penalty targeting, and race-day prep.',
      fr: 'Évaluation de la demande auprès des coureurs U18/U21 et parents pour planifier la transition Best-3 2026/27, cibler les pénalités et préparer les jours de course.',
    },
    signalGoal: 20,
    statusTag: { en: 'INTEREST CHECK', fr: 'SONDAGE' },
  },
  {
    id: 'alpine-lab-projects',
    index: '04',
    category: { en: 'FUTURE LAB', fr: 'FUTUR LABO' },
    title: {
      en: 'Future Alpine Timing & 3D-Printed Prototypes',
      fr: 'Futurs outils de chrono & prototypes imprimés 3D',
    },
    question: {
      en: 'Interested if I release open timing tools or 3D-printed ski-room ideas later?',
      fr: 'Intéressé si je publie des outils de chrono ou prototypes 3D d’atelier plus tard ?',
    },
    description: {
      en: 'Nothing is manufactured or for sale right now—this only measures whether racers and coaches would care about future ski-tech or tuning prototypes down the road.',
      fr: 'Rien n’est fabriqué ni vendu pour le moment — ce compteur mesure simplement si des coureurs ou coachs s’intéressent à de futurs prototypes d’atelier.',
    },
    signalGoal: 30,
    statusTag: { en: 'EXPLORING', fr: 'EXPLORATION' },
  },
];

export const INTEREST_COPY = {
  en: {
    tag: 'ALPINE LAB / INTEREST GAUGE',
    title: 'INTERESTED?',
    lead: 'Nothing is for sale here yet. Like an early interest board, tap any concept below if it is something you would actually want—so I can see real demand before building anything.',
    privacyStrip: 'ZERO PERSONAL DATA COLLECTED · NO EMAILS · NO NAMES · ANONYMOUS CLICK COUNTS ONLY',
    totalVotesLabel: 'TOTAL ANONYMOUS SIGNALS',
    interestedUnit: 'INTERESTED',
    goalPrefix: 'SIGNAL GOAL',
    voteBtn: '+ I’M INTERESTED',
    votedBtn: 'INTERESTED ✓ · TAP TO UNDO',
    syncingLabel: 'SYNCING...',
    contactTitle: 'DIRECT CONTACT (EMAIL ONLY)',
    contactLead: 'Questions about coaching, clubs, or partnerships? Reach out directly by email—no forms on this site.',
    emailCta: 'EMAIL COACH@JBRUNET.COM →',
    copyEmailBtn: 'COPY EMAIL',
    copiedEmailBtn: 'COPIED ✓',
    socialsTitle: 'SOCIALS',
    toolsBridgeLead: 'Looking for live FIS race timing, penalty math, or athlete lookup right now?',
    toolsBridgeCta: 'OPEN TIMING ROOM →',
  },
  fr: {
    tag: 'LABO ALPIN / SONDAGE D’INTÉRÊT',
    title: 'INTÉRESSÉ ?',
    lead: 'Rien n’est en vente ici pour l’instant. Comme un tableau d’intérêt avant lancement, appuyez sur les idées ci-dessous qui vous intéressent vraiment afin de mesurer la demande réelle.',
    privacyStrip: 'AUCUNE DONNÉE PERSONNELLE COLLECTÉE · NI COURRIEL · NI NOM · COMPTEURS ANONYMES UNIQUEMENT',
    totalVotesLabel: 'SIGNAUX ANONYMES TOTAUX',
    interestedUnit: 'INTÉRESSÉS',
    goalPrefix: 'SEUIL SIGNAL',
    voteBtn: '+ ÇA M’INTÉRESSE',
    votedBtn: 'INTÉRESSÉ ✓ · ANNULER',
    syncingLabel: 'SYNCHRO...',
    contactTitle: 'CONTACT DIRECT (COURRIEL UNIQUEMENT)',
    contactLead: 'Questions de coaching, clubs ou partenariats ? Écrivez directement par courriel — aucun formulaire sur ce site.',
    emailCta: 'ÉCRIRE À COACH@JBRUNET.COM →',
    copyEmailBtn: 'COPIER LE COURRIEL',
    copiedEmailBtn: 'COPIÉ ✓',
    socialsTitle: 'RÉSEAUX SOCIAUX',
    toolsBridgeLead: 'Vous cherchez le chrono FIS en direct, les calculateurs ou la recherche d’athlètes ?',
    toolsBridgeCta: 'OUVRIR LA SALLE DE CHRONO →',
  },
} as const;
