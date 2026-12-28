import type { Locale } from './runStore';

export const BUSINESS_EMAIL = 'business@jbrunet.com';

export const FIS_PROFILE_URL =
  'https://www.fis-ski.com/DB/general/athlete-biography.html?sectorcode=AL&competitorid=256564';

/** *Stars* turn italic. {name} is the brand typed on the gate. */
interface PartnersCopy {
  hero: {
    kicker: string;
    title: string;
    lead: string;
    label: string;
    hint: string;
    mail: string;
    mailNamed: string;
  };
  photoCaption: string;
  offers: {
    title: string;
    lead: string;
    items: Array<{
      title: string;
      copy: string;
      mark: string;
      markLabel: string;
      links?: Array<{ label: string; href: string }>;
    }>;
  };
  kit: {
    title: string;
    photos: string;
    factsLabel: string;
    facts: Array<{ label: string; value: string; note?: string; href?: string }>;
    copyBio: string;
    copyOtherBio: string;
    print: string;
    printRole: string;
  };
  contact: { title: string; copy: string; copyEmail: string };
  copied: string;
  copyFailed: string;
  mailSubject: string;
  mailSubjectNamed: string;
}

/** The short biography, ready to paste. Third person, no pronoun in English. */
export const PRESS_BIO: Record<Locale, string> = {
  en: 'Julian Hyun Brunet is a FIS alpine racer and the head coach of the U18 FIS men at Club de Ski Mont Garceau, Québec. A giant slalom specialist, Brunet won the U18 Super Series in 2021–22, raced for Équipe du Québec in 2024–25 and has ranked as high as 459th in the world. Best race: 34.95 FIS points at Mont Sainte-Anne in April 2026.',
  fr: 'Julian Hyun Brunet est coureur FIS en ski alpin et entraîneur-chef des U18 FIS masculins au Club de Ski Mont Garceau, au Québec. Spécialiste du slalom géant, Brunet a remporté la Super Série U18 en 2021–22, a couru pour l’Équipe du Québec en 2024–25 et a atteint le 459e rang mondial. Meilleure course\u00a0: 34,95 points FIS au Mont Sainte-Anne, en avril 2026.',
};

export const PARTNERS_COPY: Record<Locale, PartnersCopy> = {
  en: {
    hero: {
      kicker: 'Partners and media, Mont Garceau',
      title: 'Your name *here.*',
      lead: 'Race gates carry names. Try yours.',
      label: 'Your brand',
      hint: 'Only a preview. Nothing is saved or sent.',
      mail: 'Write to me about it',
      mailNamed: 'Write to me about {name}',
    },
    photoCaption: 'Giant slalom, Super Series',
    offers: {
      title: 'What we can do *together.*',
      lead: 'I race, I coach and I build timing tools. Each one is a way to work with me.',
      items: [
        {
          title: 'Put your gear through a race',
          copy: 'Skis, suits, tuning tools, timing gear. I can use it on snow and at the bench, then tell people what held up and what didn’t.',
          mark: '147',
          markLabel: 'FIS race entries',
        },
        {
          title: 'Tell it in two languages',
          copy: 'Short videos and posts in English and in French, filmed on snow, for my own channels or for yours.',
          mark: 'EN/FR',
          markLabel: 'filmed, written, spoken',
        },
        {
          title: 'Quote a racer',
          copy: 'Interviews, comments and plain answers on FIS points, course lines and race timing. I built the points calculator and the timing room on this site.',
          mark: '#459',
          markLabel: 'world GS rank, 2024–25',
          links: [
            { label: 'Points calculator', href: '/fis-points-calculator' },
            { label: 'Timing room', href: '/hub' },
          ],
        },
      ],
    },
    kit: {
      title: 'Facts, ready *to quote.*',
      photos: 'Need photos? Write to me for the originals.',
      factsLabel: 'Verified record',
      facts: [
        { label: 'Role', value: 'Head coach, U18 FIS men', note: 'Club de Ski Mont Garceau' },
        { label: 'Best GS race', value: '34.95 FIS points', note: '12th, Mont Sainte-Anne, April 11, 2026' },
        { label: 'Best world rank', value: '#459 in giant slalom', note: '2024–25, FIS lists 5 to 13' },
        { label: 'FIS record', value: '147 entries, 96 finishes', note: '1 win, 6 podiums' },
        { label: 'Title', value: 'U18 Super Series champion', note: '2021–22' },
        { label: 'FIS code', value: '6100596', note: 'See the FIS profile', href: FIS_PROFILE_URL },
      ],
      copyBio: 'Copy this bio',
      copyOtherBio: 'Copy it in French',
      print: 'Print the one-page version',
      printRole: 'FIS alpine racer and head coach, U18 FIS men, Club de Ski Mont Garceau',
    },
    contact: {
      title: 'Let’s *talk.*',
      copy: 'Tell me who you are, what you have in mind and when. English or French, both work.',
      copyEmail: 'Copy the address',
    },
    copied: 'Copied',
    copyFailed: 'Copying is blocked here. Select the text instead.',
    mailSubject: 'Partnership',
    mailSubjectNamed: 'Partnership: {name}',
  },
  fr: {
    hero: {
      kicker: 'Partenaires et médias, Mont Garceau',
      title: 'Votre nom *ici.*',
      lead: 'Les portes de course affichent des noms. Essayez le vôtre.',
      label: 'Votre marque',
      hint: 'Simple aperçu. Rien n’est enregistré ni envoyé.',
      mail: 'M’écrire à ce sujet',
      mailNamed: 'M’écrire au sujet de {name}',
    },
    photoCaption: 'Slalom géant, Super Série',
    offers: {
      title: 'Ce qu’on peut faire *ensemble.*',
      lead: 'Je cours, j’entraîne et je bâtis des outils de chrono. Chaque volet est une façon de travailler avec moi.',
      items: [
        {
          title: 'Mettre votre matériel en course',
          copy: 'Skis, combinaisons, outils d’affûtage, chronométrage. Je peux l’utiliser sur la neige et à l’atelier, puis dire aux gens ce qui a tenu et ce qui n’a pas tenu.',
          mark: '147',
          markLabel: 'inscriptions FIS',
        },
        {
          title: 'Le raconter en deux langues',
          copy: 'De courtes vidéos et des publications en français et en anglais, filmées sur la neige, pour mes réseaux ou pour les vôtres.',
          mark: 'FR/EN',
          markLabel: 'filmé, écrit, parlé',
        },
        {
          title: 'Citer un coureur',
          copy: 'Entrevues, commentaires et réponses claires sur les points FIS, les lignes et le chronométrage. J’ai bâti le calculateur de points et la salle de chrono de ce site.',
          mark: '#459',
          markLabel: 'rang mondial en GS, 2024–25',
          links: [
            { label: 'Calculateur de points', href: '/calculateur-points-fis' },
            { label: 'Salle de chrono', href: '/fr/chrono' },
          ],
        },
      ],
    },
    kit: {
      title: 'Des faits, prêts *à citer.*',
      photos: 'Besoin de photos? Écrivez-moi pour les originaux.',
      factsLabel: 'Dossier vérifié',
      facts: [
        { label: 'Rôle', value: 'Entraîneur-chef, U18 FIS masculin', note: 'Club de Ski Mont Garceau' },
        { label: 'Meilleure course en GS', value: '34,95 points FIS', note: '12e, Mont Sainte-Anne, 11 avril 2026' },
        { label: 'Meilleur rang mondial', value: '#459 en slalom géant', note: '2024–25, listes FIS 5 à 13' },
        { label: 'Bilan FIS', value: '147 inscriptions, 96 arrivées', note: '1 victoire, 6 podiums' },
        { label: 'Titre', value: 'Champion de la Super Série U18', note: '2021–22' },
        { label: 'Code FIS', value: '6100596', note: 'Voir la fiche FIS', href: FIS_PROFILE_URL },
      ],
      copyBio: 'Copier cette bio',
      copyOtherBio: 'La copier en anglais',
      print: 'Imprimer la version d’une page',
      printRole: 'Coureur FIS en ski alpin et entraîneur-chef, U18 FIS masculin, Club de Ski Mont Garceau',
    },
    contact: {
      title: 'Parlons-*en.*',
      copy: 'Dites-moi qui vous êtes, ce que vous avez en tête et pour quand. En français ou en anglais.',
      copyEmail: 'Copier l’adresse',
    },
    copied: 'Copié',
    copyFailed: 'La copie est bloquée ici. Sélectionnez plutôt le texte.',
    mailSubject: 'Partenariat',
    mailSubjectNamed: 'Partenariat\u00a0: {name}',
  },
};
