import type { Locale } from './runStore';
import { PERSON_IDENTITY, SITE_URL } from './seoData';

export const LEGAL_EFFECTIVE_DATE = {
  en: 'December 27, 2026',
  fr: '27 décembre 2026',
} as const;

export const PRIVACY_OFFICER = {
  name: PERSON_IDENTITY.name,
  email: PERSON_IDENTITY.email,
  location: {
    en: 'Mont Garceau / Saint-Donat, Québec, Canada',
    fr: 'Mont Garceau / Saint-Donat, Québec, Canada',
  },
  title: {
    en: 'Privacy Officer (Law 25 — Responsable de la protection des renseignements personnels)',
    fr: 'Responsable de la protection des renseignements personnels (Loi 25)',
  },
  status: {
    en: 'Sole proprietor (independent operator)',
    fr: 'Travailleur autonome (exploitant indépendant)',
  },
} as const;

export interface LegalSection {
  id: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface SubprocessorRow {
  provider: string;
  purpose: Record<Locale, string>;
  dataHandled: Record<Locale, string>;
  region: Record<Locale, string>;
}

export const LEGAL_SUBPROCESSORS: SubprocessorRow[] = [
  {
    provider: 'Vercel Inc.',
    purpose: {
      en: 'Web hosting, serverless API execution, and global edge delivery',
      fr: 'Hébergement Web, exécution des API sans serveur et diffusion CDN',
    },
    dataHandled: {
      en: 'Transient HTTP request metadata (IP address, user-agent, requested URL) for security and uptime',
      fr: 'Métadonnées de requêtes HTTP transitoires (adresse IP, agent utilisateur, URL) pour la sécurité et la disponibilité',
    },
    region: {
      en: 'United States & global CDN edge nodes (outside Québec)',
      fr: 'États-Unis et nœuds CDN mondiaux (hors Québec)',
    },
  },
  {
    provider: 'Upstash / Vercel KV',
    purpose: {
      en: 'Storage of anonymous aggregate interest counters (/api/hub/interest) and of public FIS and CJP race results for the Timing Room',
      fr: 'Stockage des compteurs d’intérêt agrégés anonymes (/api/hub/interest) et des résultats publics de courses FIS et CJP pour la Salle de Chrono',
    },
    dataHandled: {
      en: 'Interest counters: whole numbers per topic, no personal data. Race results: racer name, club, nation, age category, FIS and national codes, bib, times, status, and points. No visitor data',
      fr: 'Compteurs d’intérêt : nombres entiers par thème, aucune donnée personnelle. Résultats de courses : nom, club, nation, catégorie d’âge, codes FIS et national, dossard, temps, statut et points des coureurs. Aucune donnée sur les visiteurs',
    },
    region: {
      en: 'United States (outside Québec)',
      fr: 'États-Unis (hors Québec)',
    },
  },
  {
    provider: 'Email Forwarding Provider (coach@jbrunet.com)',
    purpose: {
      en: 'Receiving and replying to voluntary direct coaching or partnership emails',
      fr: 'Réception et réponse aux courriels directs volontaires (coaching ou partenariats)',
    },
    dataHandled: {
      en: 'Only the sender address and message content you voluntarily send',
      fr: 'Uniquement l’adresse de l’expéditeur et le message que vous envoyez volontairement',
    },
    region: {
      en: 'Canada / United States (outside Québec depending on routing)',
      fr: 'Canada / États-Unis (hors Québec selon l’acheminement)',
    },
  },
];

export const PRIVACY_POLICY_COPY: Record<
  Locale,
  {
    pageTag: string;
    h1: string;
    lead: string;
    switchLabel: string;
    switchHref: string;
    siblingLabel: string;
    siblingHref: string;
    officerHeading: string;
    subprocessorsHeading: string;
    subprocessorCols: [string, string, string, string];
    sections: LegalSection[];
  }
> = {
  en: {
    pageTag: 'LEGAL / QUEBEC LAW 25 & PIPEDA',
    h1: 'PRIVACY POLICY',
    lead: 'jbrunet.com is engineered on a minimal-data, zero-form architecture: no user accounts, no advertising cookies, and no third-party ad trackers. This policy explains our data practices in accordance with Québec’s Act respecting the protection of personal information in the private sector (Law 25) and Canada’s PIPEDA.',
    switchLabel: 'FR · POLITIQUE DE CONFIDENTIALITÉ',
    switchHref: '/confidentialite',
    siblingLabel: 'TERMS OF USE →',
    siblingHref: '/terms',
    officerHeading: 'PRIVACY OFFICER (QUEBEC LAW 25, S. 3.1)',
    subprocessorsHeading: 'HOSTING & CROSS-BORDER SUBPROCESSORS (LAW 25, S. 17)',
    subprocessorCols: ['PROVIDER', 'ROLE', 'DATA HANDLED', 'LOCATION'],
    sections: [
      {
        id: 'what-we-collect',
        heading: '1. Information We Collect — and What We Do Not',
        paragraphs: [
          'jbrunet.com does not operate user accounts, login walls, HTML contact forms, payment checkouts, or behavioral advertising trackers. In normal browsing of the homepage, FIS Points Calculator, and Timing Room, we do not ask for or store your name, email address, or phone number.',
        ],
        bullets: [
          'Voluntary Direct Email: If you email coach@jbrunet.com for coaching, club, media, or partnership inquiries, we receive only the email address and details you choose to share.',
          'Anonymous Interest Counters (/api/hub/interest): Tapping an interest button increments an aggregate integer counter per topic. The API strictly rejects personal fields (name, email, phone).',
          'Public Race Results: The Timing Room keeps the results of the FIS races and provincial junior championships (CJP) that are opened on the site: each racer’s name, club, nation, age category, FIS and national codes, bib, times, status, and points, as published by Live-Timing.com, FIS, or FICR Italy. We add only the provisional points the site calculates. We do not collect anything from the racers themselves.',
          'Technical Hosting Logs: Standard web server and edge logs (IP address, request path, timestamp, status code) are transiently processed by our hosting provider (Vercel) to protect against abuse and maintain uptime.',
        ],
      },
      {
        id: 'browser-storage',
        heading: '2. Local Browser Storage & Cookies',
        paragraphs: [
          'This website sets no advertising, cross-site tracking, or profiling cookies. To make the Timing Room and calculators fast and usable on mountain cellular connections, the site stores strictly functional preferences locally in your browser (never transmitted as a user profile):',
        ],
        bullets: [
          'localStorage preferences: language choice (jb_locale_v1), Snow/Dark theme (jb_hub_theme_v1), keyboard shortcut preference (jb_shortcuts_v1), optional My FIS code shortcut (jb_hub_my_fis_v1), pinned racer tokens (jb_hub_pinned_v1), and local vote toggle state (jb_interest_votes_v1).',
          'sessionStorage: one-time homepage intro state (jb_intro_played_v1).',
          'IndexedDB cache (jbrunet_timing_hub_db_v2): local cache of the FIS and CJP races you opened recently, so sheets load instantaneously offline or on weak resort networks.',
          'You can clear all local data at any time through your browser’s site-data settings without losing access to any public tool.',
        ],
      },
      {
        id: 'minors',
        heading: '3. Minors and Youth Races (Québec Law 25, s. 4.1)',
        paragraphs: [
          'The Timing Room does not show or keep youth races. It covers FIS races and provincial junior championships (CJP) only, which are for racers in the U18 age group and older. Club, U16 and younger, and masters races are refused, and their results are not stored. Some FIS and CJP racers are under 18; a racer or a parent can write to us about their results at any time (see section 5).',
          'Our public FIS points calculators and timing tools are accessible to ski racers of all ages without submitting any personal information. In compliance with section 4.1 of Québec Law 25, we do not knowingly collect personal information directly from minors under 14 years of age without the consent of a parent or holder of parental authority. Any coaching inquiry concerning a minor under 14 must be initiated by a parent or legal guardian.',
        ],
      },
      {
        id: 'cross-border',
        heading: '4. Cross-Border Transfers & Safeguards (Law 25, s. 17)',
        paragraphs: [
          'Because jbrunet.com uses cloud infrastructure hosted primarily in the United States and global edge locations (Vercel, Upstash/Vercel KV, and email routing), technical request logs, public race results, or voluntary emails may transit or be stored outside Québec. Before relying on these providers, we evaluate their security posture, TLS encryption in transit, minimal-data architecture, and contractual privacy commitments.',
        ],
      },
      {
        id: 'retention-rights',
        heading: '5. Retention, Security & Your Rights (Law 25, s. 32)',
        paragraphs: [
          'Voluntary coaching and partnership emails are retained only as long as reasonably necessary to respond to your inquiry, manage an active coaching relationship, or meet applicable legal obligations, after which they are securely deleted. Transient edge logs follow Vercel’s standard short retention window.',
          'Results of finished FIS and CJP races are kept without a fixed end date, as a public sports record. A racer, or the parent or guardian of a racer under 18, can ask us to correct them or take them off the site by writing to coach@jbrunet.com.',
          'Under Québec Law 25 and PIPEDA, you have the right to request access to personal information we hold about you, request rectification of inaccurate data, or withdraw consent to ongoing email correspondence. We respond to all written privacy requests within 30 days. You may also file a complaint with the Commission d’accès à l’information du Québec (CAI) or the Office of the Privacy Commissioner of Canada.',
        ],
      },
    ],
  },
  fr: {
    pageTag: 'LÉGAL / LOI 25 (QUÉBEC) & LPRPDE',
    h1: 'POLITIQUE DE CONFIDENTIALITÉ',
    lead: 'jbrunet.com est conçu selon une architecture à collecte minimale et sans formulaire : aucun compte utilisateur, aucun témoin publicitaire et aucun traceur tiers de profilage. La présente politique explique nos pratiques conformément à la Loi sur la protection des renseignements personnels dans le secteur privé du Québec (Loi 25) et à la LPRPDE.',
    switchLabel: 'EN · PRIVACY POLICY',
    switchHref: '/privacy',
    siblingLabel: 'CONDITIONS D’UTILISATION →',
    siblingHref: '/conditions',
    officerHeading: 'RESPONSABLE DE LA PROTECTION DES RENSEIGNEMENTS PERSONNELS (LOI 25, ART. 3.1)',
    subprocessorsHeading: 'HÉBERGEMENT ET SOUS-TRAITANTS HORS QUÉBEC (LOI 25, ART. 17)',
    subprocessorCols: ['FOURNISSEUR', 'RÔLE', 'DONNÉES TRAITÉES', 'LOCALISATION'],
    sections: [
      {
        id: 'collecte',
        heading: '1. Renseignements recueillis — et ce que nous ne recueillons pas',
        paragraphs: [
          'jbrunet.com n’utilise aucun compte utilisateur, aucun formulaire HTML de collecte, aucun paiement en ligne et aucun traceur publicitaire comportemental. Lors de la consultation normale de la page d’accueil, du Calculateur de points FIS ou de la Salle de Chrono, nous ne demandons ni ne conservons votre nom, votre courriel ou votre numéro de téléphone.',
        ],
        bullets: [
          'Courriels directs volontaires : si vous écrivez à coach@jbrunet.com pour du coaching, un club, les médias ou un partenariat, nous ne recevons que l’adresse courriel et les renseignements que vous choisissez de transmettre.',
          'Compteurs d’intérêt anonymes (/api/hub/interest) : un clic sur une carte d’intérêt incrémente uniquement un compteur entier agrégé par thème. L’API rejette strictement tout champ personnel (nom, courriel, téléphone).',
          'Résultats de courses publics : la Salle de Chrono conserve les résultats des courses FIS et des championnats juniors provinciaux (CJP) ouvertes sur le site : nom, club, nation, catégorie d’âge, codes FIS et national, dossard, temps, statut et points de chaque coureur, tels que publiés par Live-Timing.com, la FIS ou FICR Italie. Nous y ajoutons seulement les points provisoires calculés par le site. Nous ne recueillons rien auprès des coureurs eux-mêmes.',
          'Journaux techniques d’hébergement : des journaux serveur transitoires (adresse IP, chemin demandé, horodatage, code de statut) sont traités par notre hébergeur (Vercel) pour la sécurité et la continuité de service.',
        ],
      },
      {
        id: 'stockage-local',
        heading: '2. Stockage local du navigateur et témoins (cookies)',
        paragraphs: [
          'Ce site ne dépose aucun témoin publicitaire, de suivi intersites ou de profilage. Pour assurer la rapidité et la résilience de la Salle de Chrono et des calculateurs sur les réseaux cellulaires en montagne, le site enregistre uniquement des préférences fonctionnelles dans votre navigateur (jamais transmises à titre de profil utilisateur) :',
        ],
        bullets: [
          'Préférences localStorage : choix de langue (jb_locale_v1), thème Neige/Sombre (jb_hub_theme_v1), préférence de raccourcis clavier (jb_shortcuts_v1), raccourci optionnel Mon code FIS (jb_hub_my_fis_v1), coureurs épinglés (jb_hub_pinned_v1) et état local de vote (jb_interest_votes_v1).',
          'sessionStorage : état d’animation d’entrée unique par session (jb_intro_played_v1).',
          'Cache IndexedDB (jbrunet_timing_hub_db_v2) : copie locale des courses FIS et CJP que vous avez ouvertes récemment, afin d’accélérer le chargement hors ligne ou sur réseau faible.',
          'Vous pouvez effacer ces données locales en tout temps dans les paramètres de votre navigateur sans perdre l’accès aux outils publics.',
        ],
      },
      {
        id: 'mineurs',
        heading: '3. Mineurs et courses de jeunes (Loi 25, art. 4.1)',
        paragraphs: [
          'La Salle de Chrono n’affiche ni ne conserve les courses de jeunes. Elle couvre seulement les courses FIS et les championnats juniors provinciaux (CJP), réservés aux coureurs de la catégorie U18 et plus. Les courses de club, U16 et moins, et de maîtres sont refusées et leurs résultats ne sont pas conservés. Certains coureurs FIS et CJP ont moins de 18 ans ; un coureur ou un parent peut nous écrire en tout temps au sujet de ses résultats (voir la section 5).',
          'Nos calculateurs de points FIS et outils de chronométrage publics sont accessibles aux skieurs de tout âge sans aucune saisie de renseignements personnels. Conformément à l’article 4.1 de la Loi 25, nous ne recueillons sciemment aucun renseignement personnel directement auprès d’un mineur de moins de 14 ans sans le consentement du titulaire de l’autorité parentale ou du tuteur. Toute demande de coaching visant un mineur de moins de 14 ans doit être effectuée par un parent ou tuteur légal.',
        ],
      },
      {
        id: 'transferts',
        heading: '4. Communication hors Québec et mesures de protection (Loi 25, art. 17)',
        paragraphs: [
          'Puisque jbrunet.com s’appuie sur des infrastructures infonuagiques principalement situées aux États-Unis et sur des nœuds mondiaux (Vercel, Upstash/Vercel KV et acheminement courriel), les journaux techniques, les résultats de courses publics ou les courriels volontaires peuvent transiter ou être hébergés à l’extérieur du Québec. Nous privilégions une architecture à collecte minimale, le chiffrement TLS en transit et des fournisseurs offrant des garanties contractuelles et techniques reconnues.',
        ],
      },
      {
        id: 'conservation-droits',
        heading: '5. Conservation, sécurité et vos droits (Loi 25, art. 32)',
        paragraphs: [
          'Les courriels volontaires liés au coaching ou aux partenariats sont conservés uniquement pendant la durée nécessaire au suivi de votre demande, à la relation de coaching ou aux obligations légales applicables, puis supprimés de façon sécuritaire. Les journaux techniques transitoires suivent la fenêtre de rétention courte standard de Vercel.',
          'Les résultats des courses FIS et CJP terminées sont conservés sans date de fin fixe, à titre de résultats sportifs publics. Un coureur, ou le parent ou tuteur d’un coureur de moins de 18 ans, peut demander leur correction ou leur retrait du site en écrivant à coach@jbrunet.com.',
          'En vertu de la Loi 25 et de la LPRPDE, vous disposez du droit de demander l’accès aux renseignements personnels détenus à votre sujet, leur rectification s’ils sont inexacts, ou le retrait de votre consentement à des échanges ultérieurs. Nous répondons par écrit à toute demande dans un délai maximal de 30 jours. Vous pouvez également déposer une plainte auprès de la Commission d’accès à l’information du Québec (CAI).',
        ],
      },
    ],
  },
};

export const TERMS_COPY: Record<
  Locale,
  {
    pageTag: string;
    h1: string;
    lead: string;
    switchLabel: string;
    switchHref: string;
    siblingLabel: string;
    siblingHref: string;
    sections: LegalSection[];
  }
> = {
  en: {
    pageTag: 'LEGAL / TERMS & FIS NON-AFFILIATION',
    h1: 'TERMS OF USE',
    lead: 'By accessing jbrunet.com, the FIS Points Calculator, or the Timing Room (/hub), you agree to these Terms of Use, including the FIS non-affiliation notice and provisional-calculation disclaimer below.',
    switchLabel: 'FR · CONDITIONS D’UTILISATION',
    switchHref: '/conditions',
    siblingLabel: 'PRIVACY POLICY →',
    siblingHref: '/privacy',
    sections: [
      {
        id: 'fis-non-affiliation',
        heading: '1. Independent Project — No FIS or Timing-Provider Affiliation',
        paragraphs: [
          'jbrunet.com is an independent coaching, portfolio, and alpine ski-racing utility website created and operated by Julian Brunet in Québec, Canada. It is NOT affiliated with, endorsed by, sponsored by, or officially connected to the International Ski and Snowboard Federation (FIS), Alpine Canada Alpin, Ski Québec Alpin, Live-Timing.com, or the Federazione Italiana Cronometristi (FICR).',
          'All trademarks, service marks, race names, and official federation acronyms (including "FIS") belong to their respective owners and are referenced strictly for descriptive, educational, and informational alpine-racing context.',
        ],
      },
      {
        id: 'provisional-estimates',
        heading: '2. Unofficial & Provisional Calculations Only',
        paragraphs: [
          'All race points, provisional race penalties, Run 2 target times, Best-3 next-list projections, and live timing telemetry displayed on jbrunet.com are unofficial informational estimates provided strictly "as is" and "as available".',
          'Official FIS race results, Technical Delegate (TD) penalties, and published FIS points lists are exclusively those issued by the International Ski and Snowboard Federation at fis-ski.com. Athletes, coaches, parents, and race officials must always verify official times, start lists, and points directly with the race jury and fis-ski.com before making competition, qualification, or travel decisions.',
        ],
      },
      {
        id: 'third-party-feeds',
        heading: '3. Third-Party Timing Feeds & Availability',
        paragraphs: [
          'Live race-day views in the Timing Room (/hub) depend on publicly accessible upstream timing feeds and federation schedules that may experience delays, resort-imposed timing restrictions (e.g., hidden Run 2 times), maintenance outages, or rate limits. jbrunet.com makes no warranty of uninterrupted, error-free, or real-time availability during any race.',
        ],
      },
      {
        id: 'acceptable-use',
        heading: '4. Acceptable Use & Intellectual Property',
        paragraphs: [
          'You may use the calculators and pages on jbrunet.com for personal athletic, coaching, and educational purposes. You agree not to abuse, flood, scrape, or attempt to disrupt our API endpoints (/api/hub/*), manipulate anonymous interest counters, or misrepresent unofficial estimates from this site as official FIS documents.',
          'Original code, visual design, prose, and photography on jbrunet.com remain the intellectual property of Julian Brunet unless otherwise credited.',
        ],
      },
      {
        id: 'liability-law',
        heading: '5. Limitation of Liability & Governing Law',
        paragraphs: [
          'To the fullest extent permitted by applicable law, Julian Brunet shall not be liable for any direct, indirect, incidental, or consequential damages arising from reliance on provisional calculations, delayed timing data, or temporary unavailability of this website.',
          'These Terms of Use are governed by the laws of the Province of Québec and the federal laws of Canada applicable therein. For any legal or compliance inquiry, contact coach@jbrunet.com.',
        ],
      },
    ],
  },
  fr: {
    pageTag: 'LÉGAL / CONDITIONS & NON-AFFILIATION FIS',
    h1: 'CONDITIONS D’UTILISATION',
    lead: 'En accédant à jbrunet.com, au Calculateur de points FIS ou à la Salle de Chrono (/hub), vous acceptez les présentes conditions d’utilisation, incluant l’avis de non-affiliation à la FIS et l’avertissement relatif aux estimations provisoires.',
    switchLabel: 'EN · TERMS OF USE',
    switchHref: '/terms',
    siblingLabel: 'POLITIQUE DE CONFIDENTIALITÉ →',
    siblingHref: '/confidentialite',
    sections: [
      {
        id: 'non-affiliation-fis',
        heading: '1. Projet indépendant — Aucune affiliation à la FIS ni aux chronométreurs',
        paragraphs: [
          'jbrunet.com est un site Web indépendant de portfolio, de coaching et d’outils de ski alpin conçu et exploité par Julian Brunet au Québec, Canada. Ce site n’est PAS affilié à la Fédération internationale de ski et de snowboard (FIS), à Canada Alpin, à Ski Québec Alpin, à Live-Timing.com ni à la Federazione Italiana Cronometristi (FICR), et n’est ni commandité ni approuvé par ces organismes.',
          'Toutes les marques de commerce, appellations de courses et acronymes officiels (incluant « FIS ») appartiennent à leurs propriétaires respectifs et ne sont mentionnés qu’à des fins descriptives, éducatives et informatives.',
        ],
      },
      {
        id: 'estimations-provisoires',
        heading: '2. Estimations provisoires et non officielles uniquement',
        paragraphs: [
          'Tous les points de course, pénalités provisoires, temps cibles de 2e manche, projections de prochaine liste et données de chronométrage en direct affichés sur jbrunet.com constituent des estimations informatives non officielles fournies « telles quelles » et « selon disponibilité ».',
          'Seuls les résultats, pénalités validées par le Délégué Technique (DT) et listes de points publiés par la FIS sur fis-ski.com ont valeur officielle. Les athlètes, entraîneurs, parents et officiels doivent toujours vérifier les résultats officiels directement auprès du jury de course et sur fis-ski.com.',
        ],
      },
      {
        id: 'flux-tiers',
        heading: '3. Flux de chronométrage tiers et disponibilité',
        paragraphs: [
          'Les vues en direct de la Salle de Chrono (/hub) reposent sur des flux de chronométrage externes qui peuvent subir des délais, des restrictions imposées par la station (ex. temps de 2e manche masqués), des interruptions ou des limites de débit. jbrunet.com ne garantit aucune disponibilité ininterrompue ou en temps réel lors d’une compétition.',
        ],
      },
      {
        id: 'utilisation-acceptable',
        heading: '4. Utilisation acceptable et propriété intellectuelle',
        paragraphs: [
          'Vous pouvez utiliser les calculateurs et pages de jbrunet.com à des fins personnelles, sportives, d’entraînement ou éducatives. Vous vous engagez à ne pas surcharger, extraire massivement ou perturber les points d’accès API (/api/hub/*), ni manipuler les compteurs anonymes, ni présenter les estimations de ce site comme des documents officiels de la FIS.',
          'Le code original, le design visuel, les textes et les photographies publiés sur jbrunet.com demeurent la propriété intellectuelle de Julian Brunet, sauf mention contraire.',
        ],
      },
      {
        id: 'responsabilite-loi',
        heading: '5. Limitation de responsabilité et droit applicable',
        paragraphs: [
          'Dans toute la mesure permise par la loi applicable, Julian Brunet ne pourra être tenu responsable de tout dommage direct, indirect, accessoire ou consécutif découlant de l’utilisation d’estimations provisoires, de délais de chronométrage ou d’une indisponibilité temporaire du site.',
          'Les présentes conditions sont régies par les lois de la province de Québec et les lois fédérales du Canada qui s’y appliquent. Pour toute question juridique ou de conformité, écrivez à coach@jbrunet.com.',
        ],
      },
    ],
  },
};

export const LEGAL_FOOTER_COPY = {
  en: {
    ariaLabel: 'Legal disclaimers and privacy links',
    disclaimerBadge: 'UNOFFICIAL TOOL · NOT AFFILIATED WITH FIS',
    disclaimerText:
      'Independent site by Julian Brunet (Québec, Canada). Not affiliated with or endorsed by FIS, Live-Timing.com, or FICR. All points, penalties, and live timing readouts are provisional estimates — always verify official results on fis-ski.com.',
    privacyLabel: 'Privacy Policy (Law 25)',
    privacyHref: '/privacy',
    termsLabel: 'Terms of Use',
    termsHref: '/terms',
    officerLabel: 'Privacy Officer (Law 25): Julian Brunet',
    email: PERSON_IDENTITY.email,
    fisOfficialUrl: 'https://www.fis-ski.com/',
  },
  fr: {
    ariaLabel: 'Avis juridiques et confidentialité',
    disclaimerBadge: 'OUTIL NON OFFICIEL · NON AFFILIÉ À LA FIS',
    disclaimerText:
      'Site indépendant exploité par Julian Brunet (Québec, Canada). Non affilié à la FIS, Live-Timing.com ou FICR. Tous les points, pénalités et chronos en direct sont des estimations provisoires — vérifiez toujours les résultats officiels sur fis-ski.com.',
    privacyLabel: 'Politique de confidentialité (Loi 25)',
    privacyHref: '/confidentialite',
    termsLabel: 'Conditions d’utilisation',
    termsHref: '/conditions',
    officerLabel: 'Responsable RPRP (Loi 25) : Julian Brunet',
    email: PERSON_IDENTITY.email,
    fisOfficialUrl: 'https://www.fis-ski.com/',
  },
} as const;

export function buildLegalJsonLd(kind: 'privacy' | 'terms', locale: Locale) {
  const path =
    kind === 'privacy'
      ? locale === 'fr'
        ? '/confidentialite'
        : '/privacy'
      : locale === 'fr'
      ? '/conditions'
      : '/terms';
  const name =
    kind === 'privacy'
      ? locale === 'fr'
        ? 'Politique de confidentialité (Loi 25) — Julian Brunet'
        : 'Privacy Policy (Québec Law 25) — Julian Brunet'
      : locale === 'fr'
      ? 'Conditions d’utilisation & Non-affiliation FIS — Julian Brunet'
      : 'Terms of Use & FIS Non-Affiliation — Julian Brunet';

  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': `${SITE_URL}${path}#legal`,
    url: `${SITE_URL}${path}`,
    name,
    inLanguage: locale === 'fr' ? 'fr-CA' : 'en-CA',
    dateModified: '2026-12-08',
    isPartOf: { '@id': `${SITE_URL}/#website` },
    publisher: { '@id': `${SITE_URL}/#person` },
  };
}
