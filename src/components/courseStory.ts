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
  copy?: string;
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
    best: string;
    chartLabel: string;
  };
  totals: {
    title: string;
    average: string;
    cols: string[];
    /** Every result the seasons leave out, once, behind one line. */
    logTitle: string;
    log: { season: string; notes: string }[];
  };
  courseLabel: string;
  seasons: Record<SeasonGate, SeasonStory>;
  sheet: { cols: string[]; giantSlalom: string; slalom: string; noPoints: string };
  raceLink: string;
  raceHref: string;
  coachLink: string;
  coachHref: string;
  contact: {
    title: string;
    routes: { label: string; email: string }[];
    socialsLabel: string;
    newTab: string;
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
      best: 'My best race',
      chartLabel:
        'FIS giant slalom points falling from 127.09 on my first list in 2021–22 to 34.95 in my best race, April 2026.',
    },
    totals: {
      title: '147 entries',
      average: 'My average race fell from 83.5 points to 53.5 in three seasons. My best is 34.95.',
      cols: ['Discipline', 'Ent / Fin', 'Average', 'Best'],
      logTitle: 'Season by season',
      log: [
        {
          season: '2021–22',
          notes:
            '33 entries, 22 finishes, 7 top 10, 2 top 5, 83.5 points on average. Win at Georgian Peaks, 61.16. 56.60 race best. 5th in GS at Tremblant. Nationals at Panorama: 24th in slalom, 29th in GS.',
        },
        {
          season: '2022–23',
          notes: '42 entries, 26 finishes, 64.6 on average. Pass Thurn and Livigno. 4th at Georgian Peaks.',
        },
        {
          season: '2023–24',
          notes:
            '33 entries, 24 finishes, 12 top 10, 7 top 5, 53.5 on average. 7th in slalom at Passo Furcia, 42.66, Nov–Dec 2023. 9th at Kronplatz, juniors. Podiums worth 52.21, 52.07 and 50.80. 7th in GS at Mont Garceau, 36.12, my best until 2026. 5th in slalom at La Réserve and in GS at Stoneham, 37.56.',
        },
        {
          season: '2024–25',
          notes:
            '33 entries. Whiteface 37.00, Mont Garceau 40.67, Mont Édouard 41.13. Nor-Am super-G at Panorama, 85.50 and 99.73. Sugarloaf: DNQ1, DNS. After the crash: Stoneham 37.80, 35th at Nationals.',
        },
        {
          season: 'Career',
          notes:
            '96 finishes (65%), 1 win, 6 podiums, 16 top 5, 33 top 10: 21 in GS, 11 in slalom, 1 in super-G. The other 51: 40 DNF, 7 DNS, 3 DNQ, 1 DSQ.',
        },
      ],
    },
    courseLabel: 'Racing seasons',
    seasons: {
      '01': {
        years: '2014–2020',
        title: 'Six winters at Tremblant',
        mark: { value: '2nd', label: 'U16 overall, March 2020' },
      },
      '02': {
        years: '2020–2021',
        title: 'A lost winter',
        copy: 'The pandemic emptied the calendar. My father was coaching me.',
        mark: { value: '0', label: 'FIS starts' },
      },
      '03': {
        years: '2021–2022',
        title: 'First FIS win',
        copy: 'My first real season: 33 entries, 22 finishes.',
        mark: { value: '1st', label: 'Georgian Peaks, Jan 2022' },
      },
      '04': {
        years: '2022–2024',
        title: 'Three podiums in four days',
        copy: 'I joined S1 Racing to study the physics of a turn, and made Équipe du Québec.',
        cells: [
          { value: '2nd', label: 'Berkshire East', detail: 'Giant slalom, Feb 6, 2024' },
          { value: '2nd', label: 'Berkshire East', detail: 'Giant slalom, Feb 7' },
          { value: '3rd', label: 'Catamount', detail: 'Slalom, Feb 9' },
        ],
      },
      '05': {
        years: '2024–2025',
        title: 'Nor-Am, cut short',
        copy: 'I reached the world top 500, then crashed in training at Adstock.',
        mark: { value: '459th', label: 'World rank, giant slalom' },
      },
      '06': {
        years: 'Apr 2025 – Jan\u00a02026',
        title: 'I stopped racing',
        copy: 'To coach U16s at Mont Garceau.',
        mark: { value: '284', label: 'Days without a gate' },
      },
      '07': {
        years: 'Jan – Apr 2026',
        title: 'Back, with *no gate training*',
        copy: 'The fifth start beat my best by 1.17 points.',
      },
      '08': {
        years: '2026–2027',
        title: 'Coach, and *still racing*',
        copy: 'Head coach of eight U18 FIS men at Mont Garceau.',
      },
    },
    sheet: {
      cols: ['Date', 'Venue', 'Event', 'Result', 'FIS points'],
      giantSlalom: 'Giant slalom',
      slalom: 'Slalom',
      noPoints: 'no points',
    },
    raceLink: 'Open the April 11 race',
    raceHref: '/hub?mode=race&lt=309223&season=2026',
    coachLink: 'How I coach',
    coachHref: '/coaching',
    contact: {
      title: 'Write *to me.*',
      routes: [
        { label: 'Coaching', email: 'coach@jbrunet.com' },
        { label: 'Partners and media', email: 'business@jbrunet.com' },
        { label: 'Everything else', email: 'julian@jbrunet.com' },
      ],
      socialsLabel: 'Social profiles',
      newTab: '(new tab)',
    },
    keys: { on: 'Gate keys 0–8: on', off: 'Gate keys 0–8: off' },
  },
  fr: {
    gate: 'Porte',
    slope: {
      title: 'Cinq saisons, un chiffre *qui descend.*',
      lead: 'Les points FIS mesurent l’écart avec les meilleurs au monde. Plus ils sont bas, plus on est rapide.',
      ticks: ['Début', '2021–22', '2022–23', '2023–24', '2024–25', 'Avr. 2026'],
      world: 'au monde',
      best: 'Ma meilleure course',
      chartLabel:
        'Points FIS en slalom géant, de 127,09 sur ma première liste en 2021–22 à 34,95 à ma meilleure course, en avril 2026.',
    },
    totals: {
      title: '147 inscriptions',
      average: 'Ma moyenne par course est passée de 83,5 à 53,5 points en trois saisons. Mon record\u00a0: 34,95.',
      cols: ['Discipline', 'Inscr. / Arr.', 'Moyenne', 'Record'],
      logTitle: 'Saison par saison',
      log: [
        {
          season: '2021–22',
          notes:
            '33 inscriptions, 22 arrivées, 7 top 10, 2 top 5, moyenne de 83,5 points. Victoire à Georgian Peaks, 61,16. Meilleure course\u00a0: 56,60. 5e en géant à Tremblant. Nationaux à Panorama\u00a0: 24e en slalom, 29e en géant.',
        },
        {
          season: '2022–23',
          notes: '42 inscriptions, 26 arrivées, moyenne de 64,6. Pass Thurn et Livigno. 4e à Georgian Peaks.',
        },
        {
          season: '2023–24',
          notes:
            '33 inscriptions, 24 arrivées, 12 top 10, 7 top 5, moyenne de 53,5. 7e en slalom à Passo Furcia, 42,66, nov.–déc. 2023. 9e à Kronplatz, juniors. Podiums à 52,21, 52,07 et 50,80. 7e en géant au Mont Garceau, 36,12, mon record jusqu’en 2026. 5e en slalom à La Réserve et en géant à Stoneham, 37,56.',
        },
        {
          season: '2024–25',
          notes:
            '33 inscriptions. Whiteface 37,00, Mont Garceau 40,67, Mont Édouard 41,13. Super-G Nor-Am à Panorama, 85,50 et 99,73. Sugarloaf\u00a0: DNQ1, DNS. Après la chute\u00a0: Stoneham 37,80, 35e aux Nationaux.',
        },
        {
          season: 'Carrière',
          notes:
            '96 arrivées (65\u00a0%), 1 victoire, 6 podiums, 16 top 5, 33 top 10\u00a0: 21 en géant, 11 en slalom, 1 en super-G. Les 51 autres\u00a0: 40 DNF, 7 DNS, 3 DNQ, 1 DSQ.',
        },
      ],
    },
    courseLabel: 'Saisons de course',
    seasons: {
      '01': {
        years: '2014–2020',
        title: 'Six hivers à Tremblant',
        mark: { value: '2e', label: 'Au général U16, mars 2020' },
      },
      '02': {
        years: '2020–2021',
        title: 'Un hiver perdu',
        copy: 'La pandémie a vidé le calendrier. Mon père m’entraînait.',
        mark: { value: '0', label: 'Départ FIS' },
      },
      '03': {
        years: '2021–2022',
        title: 'Première victoire FIS',
        copy: 'Ma première vraie saison\u00a0: 33 inscriptions, 22 arrivées.',
        mark: { value: '1er', label: 'Georgian Peaks, janv. 2022' },
      },
      '04': {
        years: '2022–2024',
        title: 'Trois podiums en quatre jours',
        copy: 'J’ai rejoint S1 Racing pour étudier la physique du virage, et intégré l’Équipe du Québec.',
        cells: [
          { value: '2e', label: 'Berkshire East', detail: 'Slalom géant, 6 févr. 2024' },
          { value: '2e', label: 'Berkshire East', detail: 'Slalom géant, 7 févr.' },
          { value: '3e', label: 'Catamount', detail: 'Slalom, 9 févr.' },
        ],
      },
      '05': {
        years: '2024–2025',
        title: 'Nor-Am, écourté',
        copy: 'J’ai atteint le top 500 mondial, puis j’ai chuté à l’entraînement, à Adstock.',
        mark: { value: '459e', label: 'Rang mondial, slalom géant' },
      },
      '06': {
        years: 'Avr. 2025 – janv.\u00a02026',
        title: 'J’ai arrêté de courir',
        copy: 'Pour entraîner des U16 au Mont Garceau.',
        mark: { value: '284', label: 'Jours sans passer une porte' },
      },
      '07': {
        years: 'Janv.–avr. 2026',
        title: 'Le retour, *sans entraînement en portes*',
        copy: 'Au cinquième départ, j’ai amélioré mon record de 1,17 point.',
      },
      '08': {
        years: '2026–2027',
        title: 'Entraîneur, et *toujours coureur*',
        copy: 'Entraîneur-chef de huit coureurs U18 FIS au Mont Garceau.',
      },
    },
    sheet: {
      cols: ['Date', 'Station', 'Épreuve', 'Résultat', 'Points FIS'],
      giantSlalom: 'Slalom géant',
      slalom: 'Slalom',
      noPoints: 'aucun point',
    },
    raceLink: 'Voir la course du 11 avril',
    raceHref: '/fr/chrono?mode=race&lt=309223&season=2026',
    coachLink: 'Ma façon d’entraîner',
    coachHref: '/fr/coaching',
    contact: {
      title: '*Écrivez-moi.*',
      routes: [
        { label: 'Coaching', email: 'coach@jbrunet.com' },
        { label: 'Partenaires et médias', email: 'business@jbrunet.com' },
        { label: 'Pour le reste', email: 'julian@jbrunet.com' },
      ],
      socialsLabel: 'Réseaux sociaux',
      newTab: '(nouvel onglet)',
    },
    keys: {
      on: 'Touches 0–8 (portes)\u00a0: activées',
      off: 'Touches 0–8 (portes)\u00a0: désactivées',
    },
  },
};
