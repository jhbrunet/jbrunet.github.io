import type { Locale } from '@/data/runStore';

/** In titles, *stars* mark the words set in italic. */

/** One headline figure: the value people read, and the plain words that explain it. */
export interface StoryMark {
  value: string;
  label: string;
}

export interface StoryCell extends StoryMark {
  detail: string;
}

export interface SeasonStory {
  years: string;
  title: string;
  copy: string;
  mark?: StoryMark;
  cells?: StoryCell[];
}

export type SeasonGate = '01' | '02' | '03' | '04' | '05' | '06' | '07' | '08';

interface CourseStory {
  gate: string;
  slope: {
    title: string;
    lead: string;
    /** Same order as FIS_CURVE_POINTS. */
    ticks: string[];
    world: string;
    finish: string;
    giantSlalom: string;
    slalom: string;
    chartLabel: string;
    splitsCaption: string;
    splitsTotals: string;
    splitsNote: string;
    splitsCols: string[];
    averageNote: string;
  };
  seasonNotes: string;
  courseLabel: string;
  seasons: Record<SeasonGate, SeasonStory>;
  raceLink: string;
  raceHref: string;
  coachLink: string;
  coachHref: string;
  contact: {
    title: string;
    routes: { label: string; email: string }[];
    socialsLabel: string;
  };
  keys: { on: string; off: string };
}

export const COURSE_SOCIALS = [
  { label: 'Instagram @julian.hyun.brunet', href: 'https://www.instagram.com/julian.hyun.brunet/' },
  { label: 'Instagram @kingjulianhq', href: 'https://www.instagram.com/kingjulianhq/' },
  { label: 'TikTok', href: 'https://www.tiktok.com/@kingjulianhq' },
  { label: 'LinkedIn', href: 'https://www.linkedin.com/in/julian-hyun-brunet' },
  { label: 'GitHub', href: 'https://github.com/jhbrunet' },
] as const;

export const COURSE_STORY: Record<Locale, CourseStory> = {
  en: {
    gate: 'Gate',
    slope: {
      title: 'Five seasons, one number *going down.*',
      lead: 'FIS points measure the gap to the best in the world. Lower is faster.',
      ticks: ['Start', '2021–22', '2022–23', '2023–24', '2024–25', 'Apr 2026'],
      world: 'in the world',
      finish: 'Best race, 12th, Mont Sainte-Anne',
      giantSlalom: 'Giant slalom',
      slalom: 'Slalom',
      chartLabel:
        'FIS giant slalom points falling from 127.09 on the first list in 2021 to 34.95 in April 2026, with slalom list points falling from 104.07 to 43.04.',
      splitsCaption: '147 entries',
      splitsTotals: '96 finishes (65%), 1 win, 6\u00a0podiums, 16\u00a0top 5, 33\u00a0top 10',
      splitsNote: 'The other 51: 40\u00a0DNF, 7\u00a0DNS, 3\u00a0DNQ, 1\u00a0DSQ.',
      splitsCols: ['Discipline', 'Ent / Fin', 'Top 10', 'Avg', 'Best'],
      averageNote: 'Average race: 83.5 points in 2021–22, 64.6 the next winter, 53.5 the one after.',
    },
    seasonNotes: 'Season notes',
    courseLabel: 'Racing seasons',
    seasons: {
      '01': {
        years: '2014–2020',
        title: 'Six winters at Tremblant',
        copy: 'Always strongest in the second year of each age group.',
        mark: { value: '2nd', label: 'Overall, March 2020' },
      },
      '02': {
        years: '2020–2021',
        title: 'Zero starts',
        copy: 'My first FIS winter, with my father coaching. The pandemic cleared the calendar.',
        mark: { value: '0', label: 'FIS starts' },
      },
      '03': {
        years: '2021–2022',
        title: 'First FIS win',
        copy: 'One win from 33 entries, in my first real season. I also took the Quebec U18 Super Series title.',
        mark: { value: '1st', label: 'Georgian Peaks, Jan 2022' },
      },
      '04': {
        years: '2022–2024',
        title: 'Europe, then three podiums',
        copy: 'I joined S1 Racing to study the physics of a turn, raced in Europe and made Équipe du Québec.',
        cells: [
          { value: '7th', label: 'Slalom, Passo Furcia', detail: '42.66, Nov–Dec 2023' },
          { value: '2nd', label: 'GS, Berkshire East', detail: 'Feb 6, 2024' },
          { value: '2nd', label: 'GS, Berkshire East', detail: 'Feb 7, 2024' },
          { value: '3rd', label: 'Slalom, Catamount', detail: 'Feb 9, 2024' },
        ],
      },
      '05': {
        years: '2024–2025',
        title: 'Top 500 in the world',
        copy: 'I raced the Nor-Am circuit until a training crash at Adstock.',
        mark: { value: '459th', label: 'World rank, giant slalom' },
        cells: [
          { value: '37.00', label: 'GS, Whiteface', detail: 'Before the crash' },
          { value: '37.80', label: 'GS, Stoneham', detail: 'After the crash' },
        ],
      },
      '06': {
        years: 'Apr 2025 – Jan\u00a02026',
        title: 'Nine months out',
        copy: 'I stopped racing to coach at Mont Garceau.',
        mark: { value: '284', label: 'Days without a gate' },
      },
      '07': {
        years: 'Jan – Apr 2026',
        title: 'Back, with *no gate training*',
        copy: 'Six starts in eleven weeks. The fifth beat my best by 1.17 points.',
      },
      '08': {
        years: '2026–2027',
        title: 'Now I coach',
        copy: 'Head coach of eight U18 FIS men at Mont Garceau, and still in the gates.',
      },
    },
    raceLink: 'Open the 34.95 race →',
    raceHref: '/hub?mode=race&lt=309223&season=2026',
    coachLink: 'How I coach →',
    coachHref: '/coaching',
    contact: {
      title: 'Write *to me.*',
      routes: [
        { label: 'Coaching', email: 'coach@jbrunet.com' },
        { label: 'Partners and media', email: 'business@jbrunet.com' },
        { label: 'Tools and the rest', email: 'julian@jbrunet.com' },
      ],
      socialsLabel: 'Social profiles',
    },
    keys: { on: 'Keys 0–8 jump to a gate: on', off: 'Keys 0–8 jump to a gate: off' },
  },
  fr: {
    gate: 'Porte',
    slope: {
      title: 'Cinq saisons, un chiffre *qui descend.*',
      lead: 'Les points FIS mesurent l’écart avec les meilleurs au monde. Plus ils sont bas, plus on est rapide.',
      ticks: ['Début', '2021–22', '2022–23', '2023–24', '2024–25', 'Avr. 2026'],
      world: 'mondial',
      finish: 'Meilleure course, 12e, Mont Sainte-Anne',
      giantSlalom: 'Slalom géant',
      slalom: 'Slalom',
      chartLabel:
        'Points FIS en slalom géant, de 127,09 sur la première liste en 2021 à 34,95 en avril 2026, et points de liste en slalom, de 104,07 à 43,04.',
      splitsCaption: '147 inscriptions',
      splitsTotals: '96 arrivées (65\u00a0%), 1 victoire, 6\u00a0podiums, 16\u00a0top 5, 33\u00a0top 10',
      splitsNote: 'Les 51 autres\u00a0: 40\u00a0DNF, 7\u00a0DNS, 3\u00a0DNQ, 1\u00a0DSQ.',
      splitsCols: ['Discipline', 'Inscr. / Arr.', 'Top 10', 'Moy.', 'Record'],
      averageNote: 'Course moyenne\u00a0: 83,5 points en 2021–22, 64,6 l’hiver suivant, puis 53,5.',
    },
    seasonNotes: 'Notes de saison',
    courseLabel: 'Saisons de course',
    seasons: {
      '01': {
        years: '2014–2020',
        title: 'Six hivers à Tremblant',
        copy: 'Toujours plus fort en deuxième année de catégorie.',
        mark: { value: '2e', label: 'Au général, mars 2020' },
      },
      '02': {
        years: '2020–2021',
        title: 'Zéro départ',
        copy: 'Mon premier hiver FIS, avec mon père comme entraîneur. La pandémie a vidé le calendrier.',
        mark: { value: '0', label: 'Départ FIS' },
      },
      '03': {
        years: '2021–2022',
        title: 'Première victoire FIS',
        copy: 'Une victoire en 33 inscriptions, dès ma première vraie saison. J’ai aussi remporté la Super Série U18 du Québec.',
        mark: { value: '1er', label: 'Georgian Peaks, janv. 2022' },
      },
      '04': {
        years: '2022–2024',
        title: 'L’Europe, puis trois podiums',
        copy: 'J’ai rejoint S1 Racing pour étudier la physique du virage, couru en Europe et intégré l’Équipe du Québec.',
        cells: [
          { value: '7e', label: 'Slalom, Passo Furcia', detail: '42,66, nov.–déc. 2023' },
          { value: '2e', label: 'GS, Berkshire East', detail: '6 févr. 2024' },
          { value: '2e', label: 'GS, Berkshire East', detail: '7 févr. 2024' },
          { value: '3e', label: 'Slalom, Catamount', detail: '9 févr. 2024' },
        ],
      },
      '05': {
        years: '2024–2025',
        title: 'Top 500 mondial',
        copy: 'J’ai couru sur le circuit Nor-Am jusqu’à une chute à l’entraînement, à Adstock.',
        mark: { value: '459e', label: 'Rang mondial, slalom géant' },
        cells: [
          { value: '37,00', label: 'GS, Whiteface', detail: 'Avant la chute' },
          { value: '37,80', label: 'GS, Stoneham', detail: 'Après la chute' },
        ],
      },
      '06': {
        years: 'Avr. 2025 – janv.\u00a02026',
        title: 'Neuf mois d’arrêt',
        copy: 'J’ai arrêté de courir pour entraîner au Mont Garceau.',
        mark: { value: '284', label: 'Jours hors des portes' },
      },
      '07': {
        years: 'Janv.–avr. 2026',
        title: 'Le retour, *sans entraînement en portes*',
        copy: 'Six départs en onze semaines. Le cinquième a battu mon record par 1,17 point.',
      },
      '08': {
        years: '2026–2027',
        title: 'Maintenant, j’entraîne',
        copy: 'Entraîneur-chef de huit coureurs U18 FIS au Mont Garceau, et toujours dans les portes.',
      },
    },
    raceLink: 'Voir la course à 34,95 →',
    raceHref: '/fr/chrono?mode=race&lt=309223&season=2026',
    coachLink: 'Comment j’entraîne →',
    coachHref: '/fr/coaching',
    contact: {
      title: '*Écrivez-moi.*',
      routes: [
        { label: 'Coaching', email: 'coach@jbrunet.com' },
        { label: 'Partenaires et médias', email: 'business@jbrunet.com' },
        { label: 'Outils et le reste', email: 'julian@jbrunet.com' },
      ],
      socialsLabel: 'Réseaux sociaux',
    },
    keys: {
      on: 'Touches 0–8 pour aller à une porte\u00a0: activées',
      off: 'Touches 0–8 pour aller à une porte\u00a0: désactivées',
    },
  },
};
