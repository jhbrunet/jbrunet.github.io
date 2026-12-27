import type { Locale } from './runStore';

/** Topic ids belong to the counter API (api/hub/interest.py). It also accepts 'alpine-lab-projects', no longer shown. */
export type CourseId = 'private-on-snow' | 'video-line-review' | 'fis-points-strategy';

export const COACH_EMAIL = 'coach@jbrunet.com';

/** How many people it takes before a course opens. One person, one gate. */
export const COURSE_GOALS: Record<CourseId, number> = {
  'private-on-snow': 25,
  'video-line-review': 25,
  'fis-points-strategy': 20,
};

export const COURSE_ORDER = Object.keys(COURSE_GOALS) as CourseId[];

/** *Stars* turn italic. {n} and {goal} are filled in by the counter. */
interface CoachingCopy {
  hero: { kicker: string; title: string; lead: string; cta: string };
  method: {
    title: string;
    copy: string;
    early: string;
    late: string;
    drawing: string;
    steps: Array<{ title: string; copy: string }>;
  };
  proof: {
    title: string;
    copy: string;
    mark: string;
    markLabel: string;
    clip: { label: string; caption: string; play: string; pause: string };
  };
  courses: { title: string; lead: string; terms: string; photo: string };
  items: Record<CourseId, { title: string; copy: string; mailSubject: string }>;
  gate: {
    total: string;
    left: string;
    none: string;
    some: string;
    full: string;
    set: string;
    undo: string;
    thanks: string;
    mail: string;
    mailBody: string;
    failed: string;
  };
}

export const COACHING_COPY: Record<Locale, CoachingCopy> = {
  en: {
    hero: {
      kicker: 'Private ski coaching, Mont Garceau',
      title: 'Not open *yet.*',
      lead: 'I already coach eight U18 FIS racers. Private coaching comes next, and you decide what opens first.',
      cta: 'Choose what opens first',
    },
    method: {
      title: 'A turn is won *above the gate.*',
      copy: 'My line work comes from motor racing: do the work early, then let the ski run.',
      early: 'Early: pressure above the gate',
      late: 'Late: pressure below it',
      drawing:
        'Two lines around one gate. The early line finishes most of its turn above the gate. The late line goes straight at it and has to turn below.',
      steps: [
        { title: 'On the hill', copy: 'Course setting, technical and tactical sessions.' },
        { title: 'On video', copy: 'Your run, frame by frame.' },
        { title: 'On race day', copy: 'A pacing plan made for you.' },
      ],
    },
    proof: {
      title: 'I still race *what I teach.*',
      copy: 'What I ask of my eight racers, I test in FIS races myself.',
      mark: '75',
      markLabel: 'Days on snow with the squad each winter',
      clip: {
        label: 'Julian Brunet skiing through giant slalom gates in training',
        caption: 'Me in giant slalom training, 2023',
        play: 'Play the run',
        pause: 'Pause',
      },
    },
    courses: {
      title: 'Three courses *to set.*',
      lead: 'Each person sets one gate. When a course has all its gates, I open it.',
      terms: 'Free and anonymous. No account, no payment.',
      photo: 'An empty giant slalom course seen from above, red and blue gates on groomed snow',
    },
    items: {
      'private-on-snow': {
        title: 'On snow',
        copy: 'Giant slalom and slalom, one on one or in a small group, around Mont Garceau.',
        mailSubject: 'Tell me when on-snow coaching opens',
      },
      'video-line-review': {
        title: 'On video',
        copy: 'Send me a run. I talk you through it frame by frame: line, edge timing, and drills to fix it.',
        mailSubject: 'Tell me when video review opens',
      },
      'fis-points-strategy': {
        title: 'On points',
        copy: 'Which races to enter, what penalty to look for, and how your best results count.',
        mailSubject: 'Tell me when FIS points planning opens',
      },
    },
    gate: {
      total: 'gates in this course',
      left: 'gates to go',
      none: 'No gates set yet. Be the first.',
      some: '{n} of {goal} gates set',
      full: 'All {goal} gates are set. This one opens next.',
      set: 'Set a gate',
      undo: 'Take my gate back',
      thanks: 'Your gate is in. It’s anonymous, so I can’t reach you.',
      mail: 'Email me to hear when it opens',
      mailBody:
        'Hi Julian,\n\nPlease tell me when this opens.\n\nRacer’s birth year:\nClub or region:\n\n(Under 18? Please have a parent send this.)',
      failed: 'That didn’t go through. Try again in a minute.',
    },
  },
  fr: {
    hero: {
      kicker: 'Coaching de ski privé, Mont Garceau',
      title: 'Pas encore *ouvert.*',
      lead: 'J’entraîne déjà huit coureurs U18 FIS. Le coaching privé vient ensuite, et c’est vous qui décidez de ce qui ouvre en premier.',
      cta: 'Choisir ce qui ouvre en premier',
    },
    method: {
      title: 'Un virage se gagne *au-dessus de la porte.*',
      copy: 'Mon travail de ligne vient du sport automobile\u00a0: faire l’effort tôt, puis laisser glisser le ski.',
      early: 'Tôt\u00a0: pression au-dessus de la porte',
      late: 'Tard\u00a0: pression en dessous',
      drawing:
        'Deux lignes autour d’une porte. La ligne hâtive termine presque tout son virage au-dessus de la porte. La ligne tardive fonce dessus et doit tourner en dessous.',
      steps: [
        { title: 'En piste', copy: 'Traçage, séances techniques et tactiques.' },
        { title: 'En vidéo', copy: 'Votre manche, image par image.' },
        { title: 'Le jour de la course', copy: 'Un plan de course fait pour vous.' },
      ],
    },
    proof: {
      title: 'Ce que j’enseigne, *je le cours encore.*',
      copy: 'Ce que je demande à mes huit coureurs, je le teste moi-même en course FIS.',
      mark: '75',
      markLabel: 'Jours sur neige avec le groupe chaque hiver',
      clip: {
        label: 'Julian Brunet passe des portes de slalom géant à l’entraînement',
        caption: 'Moi à l’entraînement, 2023',
        play: 'Lire la manche',
        pause: 'Pause',
      },
    },
    courses: {
      title: 'Trois tracés *à compléter.*',
      lead: 'Chaque personne plante une porte. Quand un tracé a toutes ses portes, je l’ouvre.',
      terms: 'Gratuit et anonyme. Ni compte, ni paiement.',
      photo: 'Un tracé de slalom géant désert vu d’en haut, portes rouges et bleues sur la neige damée',
    },
    items: {
      'private-on-snow': {
        title: 'Sur neige',
        copy: 'Slalom géant et slalom, en individuel ou en petit groupe, autour du Mont Garceau.',
        mailSubject: 'Prévenez-moi à l’ouverture du coaching sur neige',
      },
      'video-line-review': {
        title: 'Sur vidéo',
        copy: 'Envoyez-moi une manche. Je vous la commente image par image\u00a0: la ligne, la prise de carre et les exercices pour corriger.',
        mailSubject: 'Prévenez-moi à l’ouverture de l’analyse vidéo',
      },
      'fis-points-strategy': {
        title: 'Vos points',
        copy: 'Quelles courses choisir, quelle pénalité viser et comment comptent vos meilleurs résultats.',
        mailSubject: 'Prévenez-moi à l’ouverture de la planification des points FIS',
      },
    },
    gate: {
      total: 'portes dans ce tracé',
      left: 'portes à planter',
      none: 'Aucune porte pour l’instant. Plantez la première.',
      some: '{n} sur {goal} portes plantées',
      full: 'Les {goal} portes sont plantées. Ce tracé ouvre bientôt.',
      set: 'Planter une porte',
      undo: 'Retirer ma porte',
      thanks: 'Votre porte est plantée. C’est anonyme\u00a0: je ne peux pas vous joindre.',
      mail: 'Écrivez-moi pour savoir quand ça ouvre',
      mailBody:
        'Bonjour Julian,\n\nPrévenez-moi quand ça ouvre, s’il vous plaît.\n\nAnnée de naissance du coureur\u00a0:\nClub ou région\u00a0:\n\n(Moins de 18 ans\u00a0? Demandez à un parent d’envoyer ce courriel.)',
      failed: 'Ça n’a pas fonctionné. Réessayez dans une minute.',
    },
  },
};
