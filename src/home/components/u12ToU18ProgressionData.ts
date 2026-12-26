import type { Locale } from '@/home/data/runStore';

export type AgeBracketCode = 'U12' | 'U14' | 'U16' | 'U18';

export type ZoomDetailTier = 0 | 1 | 2;

export interface BracketOfficialRules {
  code: AgeBracketCode;
  ageRange: Record<Locale, string>;
  governingBody: Record<Locale, string>;
  disciplines: Record<Locale, string>;
  skiSpecs: {
    sl: Record<Locale, string>;
    gs: Record<Locale, string>;
    sg: Record<Locale, string>;
  };
  courseDistances: {
    slGate: Record<Locale, string>;
    gsGate: Record<Locale, string>;
    verticalDrop: Record<Locale, string>;
  };
  equipmentMandates: Record<Locale, string>;
  skiingReality: Record<Locale, string>;
}

export interface ProgressionSeasonNode {
  id: string;
  index: number;
  season: string;
  seasonShort: string;
  bracket: AgeBracketCode;
  yearInBracket: 1 | 2;
  isYr2Crest: boolean;
  isCovidGap?: boolean;
  /** Summit altitude for the 3D range. Strictly ordered by overall rank (#1 highest, 0 starts = valley floor). */
  elevation: number;
  /** 2004 birth-year cohort elevation normalized [0.12 .. 1.0] for rear 3D spine */
  cohortElevation: number | null;
  overallRank: number | null;
  cohortRank: number | null;
  rankLabel: Record<Locale, string>;
  cohortLabel: Record<Locale, string>;
  yearRole: Record<Locale, string>;
  deltaLabel: Record<Locale, string>;
  circuit: Record<Locale, string>;
  club: Record<Locale, string>;
  pointsPrimary: Record<Locale, string>;
  pointsDetail: Record<Locale, string>;
  againstWho: Record<Locale, string>;
  topBenchmark: Record<Locale, string>;
  regulationHighlight: Record<Locale, string>;
  headline: Record<Locale, string>;
}

export const BRACKET_OFFICIAL_RULES: Record<AgeBracketCode, BracketOfficialRules> = {
  U12: {
    code: 'U12',
    ageRange: { en: 'Ages 10–11 · Entry Level', fr: '10–11 ans · Niveau initiation' },
    governingBody: {
      en: 'ACA Entry Level · Ski Québec Alpin (DLS Laurentians)',
      fr: 'ACA Initiation · Ski Québec Alpin (DLS Laurentides)',
    },
    disciplines: {
      en: 'Kinder Kombi · Giant Slalom · Stubby / Flex-Pole Slalom · Dual',
      fr: 'Kinder Kombi · Slalom géant · Slalom piquets courts/flex · Parallèle',
    },
    skiSpecs: {
      sl: {
        en: 'No FIS min · typically 120–135 cm junior SL',
        fr: 'Aucun min. FIS · typiquement 120–135 cm SL junior',
      },
      gs: {
        en: 'No FIS min · typically 130–150 cm junior GS (R 12–15 m)',
        fr: 'Aucun min. FIS · typiquement 130–150 cm GS junior (R 12–15 m)',
      },
      sg: {
        en: 'Not contested · speed fundamentals via Kombi terrain',
        fr: 'Non disputé · bases de vitesse en parcours Kombi',
      },
    },
    courseDistances: {
      slGate: {
        en: '6–10 m spacing · stubby or 25 mm flex poles · 4–6 m gate width',
        fr: 'Espacement 6–10 m · piquets courts ou flex 25 mm · largeur 4–6 m',
      },
      gsGate: {
        en: '16–22 m spacing · 4–8 m gate width · open rhythmic turns',
        fr: 'Espacement 16–22 m · largeur 4–8 m · virages rythmés',
      },
      verticalDrop: {
        en: 'SL 60–120 m · GS 120–200 m (ACA Entry-Level ceiling)',
        fr: 'SL 60–120 m · GS 120–200 m (plafond ACA Initiation)',
      },
    },
    equipmentMandates: {
      en: 'Hard-ear alpine helmet compulsory; chin guard optional in SL; non-points REC codex format.',
      fr: 'Casque rigide obligatoire; mentonnière optionnelle en SL; format REC sans points nationaux.',
    },
    skiingReality: {
      en: 'Non-points Laurentian multi-club circuit focused on edge balance, carving rhythm, and racing two age cohorts together—Year 1 absorbs the pace, Year 2 attacks the division podium.',
      fr: 'Circuit régional laurentien sans points nationaux axé sur l’équilibre sur carre, le rythme et deux cohortes ensemble : l’an 1 apprivoise la cadence, l’an 2 attaque le podium.',
    },
  },
  U14: {
    code: 'U14',
    ageRange: { en: 'Ages 12–13 · National Points Entry', fr: '12–13 ans · Entrée points nationaux' },
    governingBody: {
      en: 'ACA National Competition Rules (NAT) · Ski Québec Alpin (DLS)',
      fr: 'Règlements nationaux ACA (NAT) · Ski Québec Alpin (DLS)',
    },
    disciplines: {
      en: 'Full-Gate Slalom · Giant Slalom · Super-G (GS/SG homologated)',
      fr: 'Slalom grands piquets · Slalom géant · Super-G (homologué GS/SG)',
    },
    skiSpecs: {
      sl: {
        en: '≥ 130 cm min (ACA NCR) · typically 135–150 cm SL',
        fr: '≥ 130 cm min. (RNA ACA) · typiquement 135–150 cm SL',
      },
      gs: {
        en: '≤ 188 cm max · R ≥ 17 m min · waist ≤ 65 mm',
        fr: '≤ 188 cm max. · R ≥ 17 m min. · patin ≤ 65 mm',
      },
      sg: {
        en: '≥ 183 cm min · R ≥ 30 m min · waist ≤ 65 mm',
        fr: '≥ 183 cm min. · R ≥ 30 m min. · patin ≤ 65 mm',
      },
    },
    courseDistances: {
      slGate: {
        en: '7–11 m spacing · full 27–30 mm SL poles · hairpins & flushes',
        fr: 'Espacement 7–11 m · piquets SL 27–30 mm · bananes et figures',
      },
      gsGate: {
        en: '18–25 m spacing · 13–18% vertical drop in direction changes',
        fr: 'Espacement 18–25 m · 13–18\u00a0% du dénivelé en changements de direction',
      },
      verticalDrop: {
        en: 'SL 100–140 m · GS 180–280 m · SG 250–400 m',
        fr: 'SL 100–140 m · GS 180–280 m · SG 250–400 m',
      },
    },
    equipmentMandates: {
      en: 'FIS RH2013 helmet compulsory; max 50 mm ski/plate/binding stand height; max 43 mm boot sole; shin/pole guards for full SL poles.',
      fr: 'Casque FIS RH2013 obligatoire; hauteur ski/plaque/fixation ≤ 50 mm; semelle ≤ 43 mm; protège-tibias et mains en SL.',
    },
    skiingReality: {
      en: 'First National Points (NAT) tier. Athletes cross-block full slalom gates for the first time, step onto 17 m+ GS skis, and race Laurentian cups to qualify for Quebec Provincials.',
      fr: 'Première catégorie à points nationaux (NAT). Premiers blocages sur grands piquets de slalom, skis GS R ≥ 17 m et qualifications laurentiennes vers les Championnats provinciaux.',
    },
  },
  U16: {
    code: 'U16',
    ageRange: { en: 'Ages 14–15 · Pre-FIS Performance', fr: '14–15 ans · Performance pré-FIS' },
    governingBody: {
      en: 'ACA National Rules · Ski Québec Alpin Élite & ACA East Regionals',
      fr: 'Règlements nationaux ACA · Ski Québec Alpin Élite et Régionaux Est',
    },
    disciplines: {
      en: '2-Run Slalom · 2-Run Giant Slalom · Super-G · Fitness & Skills Combine',
      fr: 'Slalom 2 manches · Géant 2 manches · Super-G · Combine physique',
    },
    skiSpecs: {
      sl: {
        en: '≥ 130 cm min (Men typically 150–160 cm SL)',
        fr: '≥ 130 cm min. (Hommes typiquement 150–160 cm SL)',
      },
      gs: {
        en: '≤ 188 cm max · R ≥ 17 m min (Yr 2 Men typically R 23–25 m)',
        fr: '≤ 188 cm max. · R ≥ 17 m min. (An 2 Hommes souvent R 23–25 m)',
      },
      sg: {
        en: '≥ 185 cm min Men · R ≥ 30 m min · waist ≤ 65 mm',
        fr: '≥ 185 cm min. Hommes · R ≥ 30 m min. · patin ≤ 65 mm',
      },
    },
    courseDistances: {
      slGate: {
        en: '8–12 m open · 4–6 m combinations · delayed gates & tempo shifts',
        fr: '8–12 m ouverts · combinaisons 4–6 m · portes décalées et tempo',
      },
      gsGate: {
        en: '20–27 m spacing · 4–8 m gate width · 13–18% direction changes',
        fr: 'Espacement 20–27 m · largeur 4–8 m · 13–18\u00a0% changements de direction',
      },
      verticalDrop: {
        en: 'SL 120–160 m · GS 250–350 m · SG 300–450 m',
        fr: 'SL 120–160 m · GS 250–350 m · SG 300–450 m',
      },
    },
    equipmentMandates: {
      en: 'FIS RH2013 helmet compulsory; ≤ 50 mm stand height; ≤ 43 mm boot sole; cut-resistant base layers & back protector strongly recommended.',
      fr: 'Casque FIS RH2013 obligatoire; hauteur ≤ 50 mm; semelle ≤ 43 mm; sous-vêtements anti-coupures et dorsale fortement recommandés.',
    },
    skiingReality: {
      en: 'The final proving ground before FIS. Faster vertical drops, injected hardpack, full Super-G speed, and provincial selection pressure separate weekend racers from future FIS U18 contenders.',
      fr: 'Dernier tremplin avant le circuit FIS. Dénivelés plus longs, neige durcie, vitesse en Super-G et sélections provinciales préparent directement l’entrée en FIS U18.',
    },
  },
  U18: {
    code: 'U18',
    ageRange: { en: 'Ages 16–17 · FIS International', fr: '16–17 ans · Circuit international FIS' },
    governingBody: {
      en: 'FIS ICR & Equipment Specs · Ski Québec Alpin Super Series',
      fr: 'RIS & Spécifications FIS · Super Série Ski Québec Alpin',
    },
    disciplines: {
      en: 'FIS Open-Age SL · GS · SG · DH (U18, U21, NCAA & Senior fields)',
      fr: 'FIS ouvert SL · GS · SG · DH (U18, U21, universitaire et senior)',
    },
    skiSpecs: {
      sl: {
        en: 'Men ≥ 165 cm min · no radius rule · waist unrestricted',
        fr: 'Hommes ≥ 165 cm min. · rayon libre · patin libre',
      },
      gs: {
        en: 'Men ≥ 193 cm min · R ≥ 30 m min · waist ≤ 65 mm',
        fr: 'Hommes ≥ 193 cm min. · R ≥ 30 m min. · patin ≤ 65 mm',
      },
      sg: {
        en: 'Men ≥ 210 cm min · R ≥ 45 m min · waist ≤ 65 mm',
        fr: 'Hommes ≥ 210 cm min. · R ≥ 45 m min. · patin ≤ 65 mm',
      },
    },
    courseDistances: {
      slGate: {
        en: '0.75–13 m (4–6 m combos · 6–13 m open) · 30–35% vertical in turns',
        fr: '0,75–13 m (combos 4–6 m · ouverts 6–13 m) · 30–35\u00a0% dénivelé en virages',
      },
      gsGate: {
        en: '≥ 10 m pole-to-pole (typically 24–29 m) · 11–15% direction changes',
        fr: '≥ 10 m entre piquets (souvent 24–29 m) · 11–15\u00a0% changements de direction',
      },
      verticalDrop: {
        en: 'Men FIS ICR: SL 140–220 m · GS 250–450 m · SG 350–650 m',
        fr: 'RIS FIS Hommes : SL 140–220 m · GS 250–450 m · SG 350–650 m',
      },
    },
    equipmentMandates: {
      en: 'FIS RH2013 helmet, CS 2015 porous suit (≥ 30 L/m²/s), ≤ 50 mm stand height, ≤ 43 mm boot height, FIS points penalty scoring.',
      fr: 'Casque FIS RH2013, combinaison poreuse CS 2015 (≥ 30 L/m²/s), hauteur ≤ 50 mm, semelle ≤ 43 mm, calcul de pénalité FIS.',
    },
    skiingReality: {
      en: 'True open-age world-ranked racing on injected ice. First-year U18s start in the back bibs on full 193 cm / R30 m GS skis against 20-year-old university & provincial racers—every hundredth drops your world ranking.',
      fr: 'Courses internationales ouvertes classées mondialement sur glace injectée. Les U18 s’élancent sur skis GS 193 cm / R30 m face aux coureurs U21, universitaires et seniors : chaque centième fait chuter les points FIS.',
    },
  },
};

export const U12_TO_U18_SEASONS: ProgressionSeasonNode[] = [
  {
    id: '14-15',
    index: 0,
    season: '2014–15',
    seasonShort: '14–15',
    bracket: 'U12',
    yearInBracket: 1,
    isYr2Crest: false,
    elevation: 0.15,
    cohortElevation: 0.54,
    overallRank: 29,
    cohortRank: 4,
    rankLabel: { en: '#29 DLS Overall', fr: '#29 Général DLS' },
    cohortLabel: { en: '#4 in 2004 birth year', fr: '#4 cohorte 2004' },
    yearRole: { en: 'U12 · First Year', fr: 'U12 · 1re année' },
    deltaLabel: { en: 'Rookie baseline', fr: 'Base recrue' },
    circuit: { en: 'DLS Laurentian Circuit', fr: 'Circuit DLS Laurentides' },
    club: { en: 'Club de Ski Mont-Tremblant (TREMB)', fr: 'Club de Ski Mont-Tremblant (TREMB)' },
    pointsPrimary: { en: '728 DLS pts', fr: '728 pts DLS' },
    pointsDetail: {
      en: 'Finalized Mar 8, 2015 · Top-4 among all 2004 rookies',
      fr: 'Finalisé le 8 mar 2015 · Top 4 des recrues 2004',
    },
    againstWho: {
      en: 'Combined 2003 (Yr 2) & 2004 (Yr 1) Laurentian division racers across Mont-Tremblant, Saint-Sauveur, Olympia & Morin-Heights.',
      fr: 'Coureurs 2003 (an 2) et 2004 (an 1) de la division Laurentides : Mont-Tremblant, Saint-Sauveur, Olympia et Morin-Heights.',
    },
    topBenchmark: {
      en: 'Overall podium dominated by older 2003 Yr-2 leaders; #4 benchmark inside the 2004 rookie class.',
      fr: 'Podium général mené par les chefs de file 2003 (an 2); repère #4 parmi la cohorte recrue 2004.',
    },
    regulationHighlight: {
      en: 'ACA Entry Level (non-points REC): stubby/flex SL, GS & Kombi scored by cumulative Laurentian cup points.',
      fr: 'ACA Initiation (REC sans points nationaux) : SL piquets flex, GS et Kombi classés au cumulatif DLS.',
    },
    headline: {
      en: 'First full DLS season — top-4 rookie baseline behind older 2003s.',
      fr: 'Première saison DLS complète — base top 4 recrue derrière les 2003.',
    },
  },
  {
    id: '15-16',
    index: 1,
    season: '2015–16',
    seasonShort: '15–16',
    bracket: 'U12',
    yearInBracket: 2,
    isYr2Crest: true,
    elevation: 0.62,
    cohortElevation: 0.68,
    overallRank: 4,
    cohortRank: 3,
    rankLabel: { en: '#4 DLS Overall', fr: '#4 Général DLS' },
    cohortLabel: { en: '#3 in 2004 birth year', fr: '#3 cohorte 2004' },
    yearRole: { en: 'U12 · Second Year', fr: 'U12 · 2e année' },
    deltaLabel: { en: '+25 overall spots', fr: '+25 rangs au général' },
    circuit: { en: 'DLS Laurentian Circuit', fr: 'Circuit DLS Laurentides' },
    club: { en: 'Club de Ski Mont-Tremblant (TREMB)', fr: 'Club de Ski Mont-Tremblant (TREMB)' },
    pointsPrimary: { en: '2,030 DLS pts', fr: '2 030 pts DLS' },
    pointsDetail: {
      en: 'Finalized Mar 6, 2016 · +1,302 pts jump YoY',
      fr: 'Finalisé le 6 mar 2016 · bond de +1 302 pts en un an',
    },
    againstWho: {
      en: 'Combined 2004 (Yr 2) & 2005 (Yr 1) Laurentian U12 division field.',
      fr: 'Peloton U12 Laurentides regroupant les cohortes 2004 (an 2) et 2005 (an 1).',
    },
    topBenchmark: {
      en: 'Closed #4 overall and #3 in birth-year 2004, directly behind the top three Laurentian U12 front-runners.',
      fr: 'Conclu #4 au général et #3 des 2004, juste derrière le trio de tête laurentien U12.',
    },
    regulationHighlight: {
      en: 'Final season under ACA Entry Level rules before full-pole slalom & national points begin in U14.',
      fr: 'Dernière saison sous les règles ACA Initiation avant les grands piquets et les points nationaux U14.',
    },
    headline: {
      en: '+25 place surge to #4 overall — first second-year crest.',
      fr: 'Bond de +25 places jusqu’au #4 général — premier sommet d’an 2.',
    },
  },
  {
    id: '16-17',
    index: 2,
    season: '2016–17',
    seasonShort: '16–17',
    bracket: 'U14',
    yearInBracket: 1,
    isYr2Crest: false,
    elevation: 0.42,
    cohortElevation: 0.68,
    overallRank: 13,
    cohortRank: 3,
    rankLabel: { en: '#13 DLS Overall', fr: '#13 Général DLS' },
    cohortLabel: { en: '#3 in 2004 birth year', fr: '#3 cohorte 2004' },
    yearRole: { en: 'U14 · First Year', fr: 'U14 · 1re année' },
    deltaLabel: { en: 'U14 step-up baseline', fr: 'Base montée U14' },
    circuit: { en: 'DLS Laurentian Circuit · ACA NAT', fr: 'Circuit DLS Laurentides · ACA NAT' },
    club: { en: 'Club de Ski Mont-Tremblant (TREMB)', fr: 'Club de Ski Mont-Tremblant (TREMB)' },
    pointsPrimary: { en: '858 DLS pts', fr: '858 pts DLS' },
    pointsDetail: {
      en: 'Finalized Mar 13, 2017 · Held #3 in 2004 class on new gear',
      fr: 'Finalisé le 13 mar 2017 · Maintien #3 des 2004 sur équipement U14',
    },
    againstWho: {
      en: 'Older 2003 (Yr 2) & 2004 (Yr 1) Laurentian U14 racers stepping onto full SL gates and Super-G.',
      fr: 'Coureurs U14 2003 (an 2) et 2004 (an 1) des Laurentides sur grands piquets SL et Super-G.',
    },
    topBenchmark: {
      en: '2003 second-years held top overall spots; stayed locked at #3 across all 2004 first-years.',
      fr: 'Les 2003 (an 2) menaient le général; maintien ferme au #3 chez les recrues 2004.',
    },
    regulationHighlight: {
      en: 'ACA National Points begin: full 27–30 mm SL poles, GS R ≥ 17 m, FIS RH2013 helmet, ≤ 50 mm stack height.',
      fr: 'Début des points nationaux ACA : grands piquets SL, GS R ≥ 17 m, casque FIS RH2013, hauteur ≤ 50 mm.',
    },
    headline: {
      en: 'Absorbed full-gate SL and 17 m+ GS jump while holding #3 in 2004.',
      fr: 'Transition vers les grands piquets SL et GS R ≥ 17 m tout en gardant le #3 des 2004.',
    },
  },
  {
    id: '17-18',
    index: 3,
    season: '2017–18',
    seasonShort: '17–18',
    bracket: 'U14',
    yearInBracket: 2,
    isYr2Crest: true,
    elevation: 0.74,
    cohortElevation: 0.68,
    overallRank: 3,
    cohortRank: 3,
    rankLabel: { en: '#3 DLS Overall', fr: '#3 Général DLS' },
    cohortLabel: { en: '#3 in 2004 birth year', fr: '#3 cohorte 2004' },
    yearRole: { en: 'U14 · Second Year', fr: 'U14 · 2e année' },
    deltaLabel: { en: '+10 overall · Podium', fr: '+10 rangs · Podium' },
    circuit: { en: 'DLS Laurentians · SQA Provincials', fr: 'DLS Laurentides · Provinciaux SQA' },
    club: { en: 'Club de Ski Mont-Tremblant (TREMB)', fr: 'Club de Ski Mont-Tremblant (TREMB)' },
    pointsPrimary: { en: '2,120 DLS pts', fr: '2 120 pts DLS' },
    pointsDetail: {
      en: 'Finalized Mar 19, 2018 · Career-high DLS cup total',
      fr: 'Finalisé le 19 mar 2018 · Sommet de points DLS en carrière',
    },
    againstWho: {
      en: '2004 (Yr 2) & 2005 (Yr 1) Laurentian division + provincial U14 championship qualifiers.',
      fr: 'Division Laurentides 2004 (an 2) et 2005 (an 1) + qualifiés provinciaux U14.',
    },
    topBenchmark: {
      en: 'Overall DLS podium (#3) with 2,120 pts, trailing only the top two 2004 Laurentian leaders.',
      fr: 'Podium général DLS (#3) avec 2 120 pts, derrière les deux seuls meneurs 2004 des Laurentides.',
    },
    regulationHighlight: {
      en: 'Full SL/GS/SG three-discipline racing under ACA National rules (vertical drops up to 280 m GS / 400 m SG).',
      fr: 'Trois disciplines SL/GS/SG sous règles nationales ACA (dénivelés jusqu’à 280 m GS / 400 m SG).',
    },
    headline: {
      en: '2,120 pts career DLS high — stepped onto the #3 overall podium.',
      fr: 'Sommet DLS à 2 120 pts — premier podium au classement général (#3).',
    },
  },
  {
    id: '18-19',
    index: 4,
    season: '2018–19',
    seasonShort: '18–19',
    bracket: 'U16',
    yearInBracket: 1,
    isYr2Crest: false,
    elevation: 0.56,
    cohortElevation: 0.68,
    overallRank: 8,
    cohortRank: 3,
    rankLabel: { en: '#8 DLS Overall', fr: '#8 Général DLS' },
    cohortLabel: { en: '#3 in 2004 birth year', fr: '#3 cohorte 2004' },
    yearRole: { en: 'U16 · First Year', fr: 'U16 · 1re année' },
    deltaLabel: { en: 'Top-8 rookie floor', fr: 'Plancher Top 8 recrue' },
    circuit: { en: 'DLS Laurentians · SQA U16', fr: 'DLS Laurentides · SQA U16' },
    club: { en: 'Club de Ski Mont-Tremblant (TREMB)', fr: 'Club de Ski Mont-Tremblant (TREMB)' },
    pointsPrimary: { en: '1,130 DLS pts', fr: '1 130 pts DLS' },
    pointsDetail: {
      en: 'Finalized Mar 3, 2019 · Best first-year overall finish yet',
      fr: 'Finalisé le 3 mar 2019 · Meilleur rang général en 1re année',
    },
    againstWho: {
      en: '2003 (Yr 2) & 2004 (Yr 1) U16 Laurentian & provincial performance racers.',
      fr: 'Coureurs U16 performance 2003 (an 2) et 2004 (an 1) des Laurentides et du Québec.',
    },
    topBenchmark: {
      en: 'First-year baseline jumped from #29 (U12) → #13 (U14) → #8 (U16) while holding #3 in 2004.',
      fr: 'Base de 1re année passée de #29 (U12) → #13 (U14) → #8 (U16), toujours #3 chez les 2004.',
    },
    regulationHighlight: {
      en: 'Pre-FIS tempo: 2-run combined timing, GS 250–350 m vertical, SG ≥ 185 cm Men (R ≥ 30 m).',
      fr: 'Tempo pré-FIS : chrono combiné 2 manches, GS 250–350 m dénivelé, SG ≥ 185 cm Hommes (R ≥ 30 m).',
    },
    headline: {
      en: 'Raised first-year floor to #8 overall against older U16 fields.',
      fr: 'Plancher de 1re année hissé au #8 général face aux U16 plus âgés.',
    },
  },
  {
    id: '19-20',
    index: 5,
    season: '2019–20',
    seasonShort: '19–20',
    bracket: 'U16',
    yearInBracket: 2,
    isYr2Crest: true,
    elevation: 0.86,
    cohortElevation: 0.83,
    overallRank: 2,
    cohortRank: 2,
    rankLabel: { en: '#2 DLS Overall', fr: '#2 Général DLS' },
    cohortLabel: { en: '#2 in 2004 birth year', fr: '#2 cohorte 2004' },
    yearRole: { en: 'U16 · Second Year', fr: 'U16 · 2e année' },
    deltaLabel: { en: '+6 · Vice-Champion', fr: '+6 · Vice-champion' },
    circuit: { en: 'DLS Laurentians · SQA Élite U16', fr: 'DLS Laurentides · SQA Élite U16' },
    club: { en: 'Club de Ski Mont-Tremblant (TREMB)', fr: 'Club de Ski Mont-Tremblant (TREMB)' },
    pointsPrimary: { en: '1,700 DLS pts', fr: '1 700 pts DLS' },
    pointsDetail: {
      en: 'Finalized Mar 12, 2020 (season halted by COVID-19)',
      fr: 'Finalisé le 12 mar 2020 (saison interrompue par la COVID-19)',
    },
    againstWho: {
      en: '2004 (Yr 2) & 2005 (Yr 1) Laurentian & Quebec Elite U16 roster preparing for FIS entry.',
      fr: 'Peloton U16 Laurentides et Élite Québec 2004 (an 2) et 2005 (an 1) en route vers la FIS.',
    },
    topBenchmark: {
      en: 'DLS Vice-Champion (#2 overall & #2 in 2004), one slot behind the #1 Laurentian leader.',
      fr: 'Vice-champion DLS (#2 général et #2 des 2004), à un seul échelon du meneur laurentien.',
    },
    regulationHighlight: {
      en: 'Final pre-FIS winter before age-16 FIS homologation, 193 cm R30 m GS skis, and world points lists.',
      fr: 'Dernier hiver pré-FIS avant l’admissibilité FIS à 16 ans, les skis GS 193 cm R30 m et le classement mondial.',
    },
    headline: {
      en: 'Laurentian Vice-Champion (#2) — one step from the summit.',
      fr: 'Vice-champion des Laurentides (#2) — à une marche du sommet.',
    },
  },
  {
    id: '20-21',
    index: 6,
    season: '2020–21',
    seasonShort: '20–21',
    bracket: 'U18',
    yearInBracket: 1,
    isYr2Crest: false,
    isCovidGap: true,
    elevation: 0.03,
    cohortElevation: null,
    overallRank: null,
    cohortRank: null,
    rankLabel: { en: '0 Starts', fr: '0 Départ' },
    cohortLabel: { en: 'Pandemic cancellation', fr: 'Saison annulée (COVID)' },
    yearRole: { en: 'U18 FIS · First Year', fr: 'U18 FIS · 1re année' },
    deltaLabel: { en: '0 official FIS starts', fr: '0 départ FIS officiel' },
    circuit: { en: 'FIS Alpine (Cancelled)', fr: 'FIS Alpin (Annulé)' },
    club: { en: 'Mont-Tremblant · Father coaching', fr: 'Mont-Tremblant · Coaching paternel' },
    pointsPrimary: { en: 'Unranked (0 starts)', fr: 'Non classé (0 départ)' },
    pointsDetail: {
      en: 'Zero official FIS starts due to Quebec pandemic restrictions',
      fr: 'Aucun départ FIS officiel en raison des restrictions sanitaires',
    },
    againstWho: {
      en: 'Scheduled to enter open FIS U18/U21/Senior fields across Quebec; calendar wiped out before Race 1.',
      fr: 'Prévu sur le circuit FIS ouvert U18/U21/Senior au Québec; calendrier annulé avant le premier départ.',
    },
    topBenchmark: {
      en: 'No provincial standings awarded — invested the entire winter in free-skiing & 193 cm R30 m adaptation.',
      fr: 'Aucun classement provincial décerné — hiver entier investi en ski libre et adaptation aux 193 cm R30 m.',
    },
    regulationHighlight: {
      en: 'FIS U18 entry (age 16): mandatory 193 cm / R ≥ 30 m Men GS, 165 cm SL, CS 2015 suit & FIS license.',
      fr: 'Entrée FIS U18 (16 ans) : GS Hommes 193 cm / R ≥ 30 m, SL 165 cm, combinaison CS 2015 et licence FIS.',
    },
    headline: {
      en: 'Zero FIS starts — a full winter of silent technical work on FIS skis.',
      fr: 'Zéro départ FIS — un hiver complet de travail technique sur skis FIS.',
    },
  },
  {
    id: '21-22',
    index: 7,
    season: '2021–22',
    seasonShort: '21–22',
    bracket: 'U18',
    yearInBracket: 2,
    isYr2Crest: true,
    elevation: 1.25,
    cohortElevation: 1.0,
    overallRank: 1,
    cohortRank: 1,
    rankLabel: { en: '#1 Super Series FIS', fr: '#1 Super Série FIS' },
    cohortLabel: { en: '#1 U18 Super Series', fr: '#1 Super Série U18' },
    yearRole: { en: 'U18 FIS · Second Year', fr: 'U18 FIS · 2e année' },
    deltaLabel: { en: 'Champion · −68.21 GS pts', fr: 'Champion · −68,21 pts GS' },
    circuit: { en: 'Ski Québec U18 Super Series · FIS', fr: 'Super Série U18 Ski Québec · FIS' },
    club: { en: 'Club de Ski Mont-Tremblant (TREMB)', fr: 'Club de Ski Mont-Tremblant (TREMB)' },
    pointsPrimary: { en: '127.09 → 58.88 GS', fr: '127,09 → 58,88 GS' },
    pointsDetail: {
      en: '56.60 GS race best · 104.07 → 70.61 SL · 33 entries / 22 fin · Georgian Peaks win (61.16)',
      fr: '56,60 GS en course · 104,07 → 70,61 SL · 33 ins. / 22 fin · Victoire Georgian Peaks (61,16)',
    },
    againstWho: {
      en: 'Open-age FIS fields across Quebec, Ontario & Canadian Nationals (Panorama): U18, U21, university & provincial teams.',
      fr: 'Pelotons FIS ouverts au Québec, en Ontario et aux Nationaux (Panorama) : U18, U21, universitaires et équipes provinciales.',
    },
    topBenchmark: {
      en: 'Claimed #1 Quebec U18 Super Series Overall Champion — vaulted from #3,082 to #1,291 world GS in one season.',
      fr: 'Sacré champion #1 Super Série Québec U18 — bond du #3 082e au #1 291e rang mondial GS en une saison.',
    },
    regulationHighlight: {
      en: 'Full FIS ICR racing: open-age penalty scoring, 250–450 m GS vertical, 193 cm R30 m GS & 165 cm SL.',
      fr: 'Règlement complet RIS FIS : pénalités ouvertes, GS 250–450 m dénivelé, skis GS 193 cm R30 m et SL 165 cm.',
    },
    headline: {
      en: 'Quebec U18 Super Series Champion — completed the #4 → #3 → #2 → #1 staircase.',
      fr: 'Champion Super Série Québec U18 — l’escalier #4 → #3 → #2 → #1 complété.',
    },
  },
];

export const PROGRESSION_SECTION_COPY = {
  en: {
    kicker: 'ALPINE MOUNTAIN PROGRESSION · 2014–2022',
    titleTop: 'U12 TO U18',
    titleSerif: 'ASCENT',
    subtitleMinimal: 'The higher the peak, the better the ranking · Drag to glide · Pick a peak',
    subtitleMobile: 'Higher peak, better ranking. Tap one.',
    loadingLabel: 'OPENING THE LIFTS…',
    crestSequence: 'DLS OVERALL: 4TH U12 → 3RD U14 → 2ND U16',
    crestSequenceFis: 'SUPER SERIES FIS: 1ST U18',
    footDls: 'DLS OVERALL RANKING',
    footFis: 'SUPER SERIES FIS',
    lite: {
      backAria: 'Back to the full range',
      groupsAria: 'Age groups, first-year to second-year ranking',
      groups: {
        U12: { title: 'Up 25 places in one year', detail: 'DLS overall · 2,030 pts' },
        U14: { title: 'First overall podium', detail: 'DLS overall · 2,120 pts' },
        U16: { title: 'Laurentian vice-champion', detail: 'DLS overall · 1,700 pts' },
        U18: { title: 'Quebec Super Series champion', detail: 'FIS · GS points 127.09 → 58.88' },
      },
    },
    tiers: [
      { id: 0 as ZoomDetailTier, code: '01', label: 'OVERVIEW' },
      { id: 1 as ZoomDetailTier, code: '02', label: 'TELEMETRY' },
      { id: 2 as ZoomDetailTier, code: '03', label: 'OFFICIAL RULES' },
    ],
    tierHints: {
      0: 'Drag to sweep the ridge · Release to settle back · Zoom in for telemetry',
      1: 'Telemetry layer · Zoom deeper for official ski & gate distance rules',
      2: 'Official ACA / SQA / FIS regulations & category specifications',
    },
    controls: {
      zoomIn: 'Zoom in',
      zoomOut: 'Zoom out',
      moveUp: 'Move range up',
      moveDown: 'Move range down',
      resetView: 'Reset 3D view',
      orbitAuto: 'AUTO',
      orbitAutoAria: 'Toggle automatic camera sweep',
      touchLockOff: 'FREE ORBIT',
      touchLockOn: 'SCROLL PAGE',
      touchLockAria: 'Toggle touch camera lock on mobile',
      prevSeason: 'Previous season',
      nextSeason: 'Next season',
    },
    labels: {
      overall: 'OVERALL',
      cohort: '2004 COHORT',
      points: 'POINTS / SCORE',
      circuit: 'CIRCUIT',
      againstWho: 'FIELD & RIVALS',
      benchmark: 'TOP STANDARD',
      rulesSummary: 'FORMAT & RULES',
      officialRulesHead: 'OFFICIAL CATEGORY REGULATIONS',
      skiLengths: 'SKI SPECS (SL / GS / SG)',
      gateDistances: 'GATE DISTANCES & VERTICAL',
      safetySpec: 'EQUIPMENT & SAFETY',
      skiingLike: 'WHAT SKIING IS LIKE AT THIS LEVEL',
      scrollContinue: 'SCROLL TO CONTINUE ↓',
      boundaryLeft: 'DLS LAURENTIANS',
      boundaryRight: 'FIS / SQ U18',
      cohortLegend: '2004 COHORT',
      crestLegend: 'YR-2 PEAKS',
      allLegend: 'ALL SEASONS',
    },
    canvasAria:
      'Interactive 3D mountain range with four connected ski resorts, one per age group. U12 to U16 show the DLS overall ranking; U18 shows the Super Series FIS ranking. In each resort, chairlifts and ski runs link the first-year base to the higher second-year summit: U12 #29 to #4, U14 #13 to #3, U16 #8 to #2, and U18 from the valley floor (2020–21, zero starts) to the highest summit, #1 Quebec U18 Super Series Champion (2021–22).',
    srSummaryCaption:
      'Complete U12 to U18 alpine ski racing progression from 2014–15 to 2021–22',
  },
  fr: {
    kicker: 'CHAÎNE ALPINE DE PROGRESSION · 2014–2022',
    titleTop: 'ASCENSION',
    titleSerif: 'U12 À U18',
    subtitleMinimal: 'Plus le sommet est haut, meilleur est le classement · Glisser · Choisir un sommet',
    subtitleMobile: 'Plus haut, mieux classé. Touchez-en un.',
    loadingLabel: 'OUVERTURE DES REMONTÉES…',
    crestSequence: 'GÉNÉRAL DLS\u00a0: 4e U12 → 3e U14 → 2e U16',
    crestSequenceFis: 'SUPER SÉRIE FIS\u00a0: 1er U18',
    footDls: 'CLASSEMENT GÉNÉRAL DLS',
    footFis: 'SUPER SÉRIE FIS',
    lite: {
      backAria: 'Revenir à tout le massif',
      groupsAria: 'Catégories d’âge, classement de 1re à 2e année',
      groups: {
        U12: { title: '25 places gagnées en un an', detail: 'Général DLS · 2\u00a0030 pts' },
        U14: { title: 'Premier podium au général', detail: 'Général DLS · 2\u00a0120 pts' },
        U16: { title: 'Vice-champion des Laurentides', detail: 'Général DLS · 1\u00a0700 pts' },
        U18: { title: 'Champion Super Série du Québec', detail: 'FIS · points GS 127,09 → 58,88' },
      },
    },
    tiers: [
      { id: 0 as ZoomDetailTier, code: '01', label: 'SURVOL' },
      { id: 1 as ZoomDetailTier, code: '02', label: 'TÉLÉMÉTRIE' },
      { id: 2 as ZoomDetailTier, code: '03', label: 'RÈGLEMENTS' },
    ],
    tierHints: {
      0: 'Glissez pour suivre les crêtes · Relâchez pour revenir · Zoomez pour les détails',
      1: 'Couche télémétrie · Zoomez encore pour les règles officielles de skis et distances',
      2: 'Règlements officiels ACA / SQA / FIS et réalités de la catégorie',
    },
    controls: {
      zoomIn: 'Zoomer',
      zoomOut: 'Dézoomer',
      moveUp: 'Monter le massif',
      moveDown: 'Descendre le massif',
      resetView: 'Réinitialiser la vue 3D',
      orbitAuto: 'AUTO',
      orbitAutoAria: 'Activer ou arrêter le balayage automatique de la caméra',
      touchLockOff: 'VUE LIBRE',
      touchLockOn: 'DÉFILER PAGE',
      touchLockAria: 'Activer le contrôle tactile de la caméra sur mobile',
      prevSeason: 'Saison précédente',
      nextSeason: 'Saison suivante',
    },
    labels: {
      overall: 'GÉNÉRAL',
      cohort: 'COHORTE 2004',
      points: 'POINTS / SCORE',
      circuit: 'CIRCUIT',
      againstWho: 'PELOTON & ADVERSAIRES',
      benchmark: 'STANDARD DE TÊTE',
      rulesSummary: 'FORMAT & RÈGLES',
      officialRulesHead: 'RÈGLEMENTS OFFICIELS DE CATÉGORIE',
      skiLengths: 'SKIS (SL / GS / SG)',
      gateDistances: 'DISTANCES DE PORTES & DÉNIVELÉ',
      safetySpec: 'ÉQUIPEMENT & SÉCURITÉ',
      skiingLike: 'LA RÉALITÉ DU SKI DANS CETTE CATÉGORIE',
      scrollContinue: 'DÉFILER POUR CONTINUER ↓',
      boundaryLeft: 'DLS LAURENTIDES',
      boundaryRight: 'FIS / SQ U18',
      cohortLegend: 'COHORTE 2004',
      crestLegend: 'SOMMETS AN 2',
      allLegend: 'TOUTES SAISONS',
    },
    canvasAria:
      'Massif 3D interactif de quatre stations de ski reliées, une par catégorie d’âge. De U12 à U16, les sommets montrent le classement général DLS; en U18, celui de la Super Série FIS. Dans chaque station, télésièges et pistes relient la base de 1re année au sommet plus élevé de 2e année : U12 #29 à #4, U14 #13 à #3, U16 #8 à #2, et U18 du fond de la vallée (2020–21, 0 départ) jusqu’au plus haut sommet, champion #1 Super Série Québec U18 (2021–22).',
    srSummaryCaption:
      'Progression alpine complète de U12 à U18 entre 2014–15 et 2021–22',
  },
} as const;
