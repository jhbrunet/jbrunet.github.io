import type { Graph, WebPage } from 'schema-dts';
import { toAbsoluteUrl } from '@/lib/routes';
import type { Locale } from './runStore';
import { buildBreadcrumbJsonLd, PERSON_IDENTITY, SITE_URL } from './seoData';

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
      en: 'Web hosting, Fluid Compute TypeScript Route Handlers, edge CDN delivery, and cookieless Speed Insights',
      fr: 'Hébergement Web, exécution Fluid Compute des gestionnaires de routes TypeScript, diffusion CDN et télémétrie Speed Insights sans témoin',
    },
    dataHandled: {
      en: 'Transient HTTP request metadata (IP address, user-agent, requested URL) for abuse prevention and uptime',
      fr: 'Métadonnées de requêtes HTTP transitoires (adresse IP, agent utilisateur, URL demandée) pour la sécurité et la disponibilité',
    },
    region: {
      en: 'United States (us-east-1) & global CDN edge nodes (outside Québec)',
      fr: 'États-Unis (us-east-1) et nœuds CDN mondiaux (hors Québec)',
    },
  },
  {
    provider: 'Neon / PostgreSQL',
    purpose: {
      en: 'Private server-side FIS U18+ athlete/list lookup (fis_athletes, fis_lists), nightly FIS calendar daily_races, archived public FIS & CJP race results, race_feed_links, and 30-day bare race_startlists',
      fr: 'Répertoire privé côté serveur FIS U18+ (fis_athletes, fis_lists), calendrier quotidien daily_races, résultats publics archivés de courses FIS et CJP, race_feed_links et listes de départ brutes race_startlists (30 jours)',
    },
    dataHandled: {
      en: 'Publicly published FIS U18+ competition identifiers, points, archived FIS/CJP race results (racer name, nation, age category, FIS/national codes, bib, times, status, and points), and bare bib/FIS code arrays ([{ b, f }]) ONLY — birthdates, birth years, and clubs are stripped from fis_athletes at ingestion; zero visitor PII stored',
      fr: 'Identifiants de compétition FIS U18+, points, résultats publics archivés FIS/CJP (nom, nation, catégorie d’âge, codes FIS et national, dossard, temps, statut et points) et paires dossard/code FIS brutes ([{ b, f }]) UNIQUEMENT — dates de naissance, années de naissance et clubs supprimés de fis_athletes à l’ingestion ; aucune donnée personnelle de visiteur',
    },
    region: {
      en: 'United States (us-east-1, outside Québec)',
      fr: 'États-Unis (us-east-1, hors Québec)',
    },
  },
  {
    provider: 'Upstash Redis',
    purpose: {
      en: 'Sliding-window rate limiting (/api/internal/*, /api/hub/*), single-flight live-timing cache, distributed cron locks, cookieless /api/internal/vitals aggregates, and anonymous /api/hub/interest counts',
      fr: 'Limitation de débit par fenêtre glissante (/api/internal/*, /api/hub/*), cache temps réel à requête unique, verrous cron distribués, agrégats /api/internal/vitals sans témoin et compteurs anonymes /api/hub/interest',
    },
    dataHandled: {
      en: 'Short-lived rate-limit keys, cached public timing payloads, lock tokens, and integer aggregate metrics only — zero names, emails, or profiling IDs',
      fr: 'Clés éphémères de débit, instantanés publics de chronométrage, jetons de verrouillage et compteurs entiers agrégés uniquement — aucun nom, courriel ou identifiant de profilage',
    },
    region: {
      en: 'United States (us-east-1, outside Québec)',
      fr: 'États-Unis (us-east-1, hors Québec)',
    },
  },
  {
    provider: 'Email Provider (coach@jbrunet.com — Google Workspace / Fastmail aligned domain migration)',
    purpose: {
      en: 'Receiving and replying to voluntary coaching, club, timing-feed permission, Law 25 privacy, or partnership emails (SPF -all, 2048-bit DKIM, DMARC, MTA-STS)',
      fr: 'Réception et réponse aux courriels directs volontaires (coaching, clubs, autorisations de flux chrono, demandes Loi 25 ou partenariats ; SPF -all, DKIM 2048 bits, DMARC, MTA-STS)',
    },
    dataHandled: {
      en: 'Only the sender email address and correspondence details you voluntarily transmit',
      fr: 'Uniquement l’adresse courriel de l’expéditeur et le contenu du message transmis volontairement',
    },
    region: {
      en: 'United States / Canada / Australia (outside Québec depending on mailbox routing)',
      fr: 'États-Unis / Canada / Australie (hors Québec selon le fournisseur de messagerie retenu)',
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
    lead: 'jbrunet.com is engineered on a minimal-data, zero-form architecture: no user accounts, no advertising cookies, and no third-party ad trackers. This policy explains our data practices, on-device start-list processing, and statutory rights under Québec’s Act respecting the protection of personal information in the private sector (Law 25) and Canada’s PIPEDA.',
    switchLabel: 'FR · POLITIQUE DE CONFIDENTIALITÉ',
    switchHref: '/fr/confidentialite',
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
          'jbrunet.com does not operate user accounts, login walls, HTML contact forms, payment checkouts, or behavioral advertising trackers. In normal browsing of the homepage, FIS Points Calculator, Coaching page, and Timing Room, we never ask for or store your name, email address, phone number, or birthdate.',
        ],
        bullets: [
          'Voluntary Direct Email: If you email coach@jbrunet.com for coaching, club, media, privacy, or partnership inquiries, we receive only the email address and message content you choose to share.',
          'Private Stripped FIS U18+ Directory: Our server-side lookup database stores only official public FIS U18+ codes, athlete names, nations, gender, and FIS points needed for live penalty calculations. Birthdates, birth years, and ski clubs are stripped at ingestion, athlete lookup APIs (/api/internal/athletes) are non-crawlable (robots.txt Disallow + X-Robots-Tag: noindex, nofollow, noarchive) and rate-limited, and zero public athlete HTML profile pages exist.',
          'Public Race Results: The Timing Room keeps the results of the FIS races and provincial junior championships (CJP) that are opened on the site: each racer’s name, nation, age category, FIS and national codes, bib, times, status, and points, as published by Alpine Canada Live, Live-Timing.com, FIS Live, or VOLA USSA. We add only the provisional points the site calculates. We do not collect anything from the racers themselves.',
          'Anonymous Interest Counters (/api/hub/interest) & Cookieless Web Vitals (/api/internal/vitals): Tapping a coaching interest toggle or passive Core Web Vitals telemetry increments only anonymous, aggregated counters (zero cookies, zero IP/athlete/user identifiers; PII fields strictly rejected).',
          'Technical Hosting Logs: Standard HTTP edge metadata (IP address, request path, timestamp, status code) is transiently processed by Vercel for abuse protection, rate limiting, and uptime.',
        ],
      },
      {
        id: 'browser-storage',
        heading: '2. On-Device Start-List Worker, Local Storage & Zero Cookies',
        paragraphs: [
          'This website sets zero advertising, cross-site tracking, or profiling cookies. Start-list parsing runs 100% locally in your browser, and functional preferences stay strictly on your device:',
        ],
        bullets: [
          '100% On-Device Start-List PDF/CSV Web Worker: When you import a FIS U18+ PDF or CSV start list in the Timing Room, pdfjs-dist runs inside an isolated client-side Web Worker (with eval and PDF scripting disabled). Raw PDF/CSV files, competitor names, birth years, and clubs never leave your device and are discarded immediately in browser memory; U14, U16, and non-FIS sheets are rejected locally. Only if you explicitly check the opt-in box does your browser send a bare [{ b, f }] JSON array (< 8 KB of bib numbers and 5–8 digit FIS codes) to /api/internal/startlist, persisted via INSERT ... ON CONFLICT DO NOTHING (no anonymous overwrites) once >= 80% valid FIS U18+ codes verify, and auto-purged after 30 days.',
          'localStorage preferences (7 functional keys only): language choice (jb_locale_v1), Snow/Dark theme (jb_hub_theme_v1), keyboard shortcut toggle (jb_shortcuts_v1), optional My FIS code shortcut (jb_hub_my_fis_v1), pinned racer tokens (jb_hub_pinned_v1), pinned team rosters (jb_hub_rosters_v1), and local interest vote state (jb_interest_votes_v1).',
          'sessionStorage: one-time homepage intro state (jb_intro_played_v1).',
          'IndexedDB cache (jbrunet_timing_hub_db_v2): scoped strictly to user_prefs (SET MY FIS code and pinned team rosters) and recent_races (up to 16 recently viewed public FIS and CJP races, LRU-evicted; the retired v1 store is automatically deleted) so active on-hill sheets open cleanly on weak resort cellular networks.',
          'You can clear all browser storage at any time via your browser site-data controls without losing access to any public calculator or timing tool.',
        ],
      },
      {
        id: 'minors',
        heading: '3. FIS U18+ Scope, Minors and Youth Races (Québec Law 25, s. 4.1)',
        paragraphs: [
          'The Timing Room does not show or keep youth races. It covers FIS races and provincial junior championships (CJP) only, which are for racers in the U18 age group and older (birth years 2010 and older for the 2026/27 season). Club, U16 and younger, and masters races are refused, excluded from ingestion and local start-list import, and their results are not stored. Some FIS and CJP racers are under 18; a racer or a parent can write to us about their results at any time (see section 5).',
          'In strict compliance with section 4.1 of Québec Law 25, we do not knowingly collect or retain personal information directly from minors under 14 years of age without verifiable parental or guardian consent. Public calculators require zero personal information from any user, and any coaching inquiry concerning an athlete under 18 (and strictly any matter touching an athlete under 14) must be initiated or confirmed by a parent or legal guardian.',
        ],
      },
      {
        id: 'cross-border',
        heading: '4. Privacy Impact Assessment & Cross-Border Safeguards (Law 25, s. 3.3 & s. 17)',
        paragraphs: [
          'Because jbrunet.com operates on cloud infrastructure located primarily in the United States and global edge nodes (Vercel, Neon/PostgreSQL in us-east-1, Upstash Redis in us-east-1, and aligned email routing on Google Workspace / Fastmail), transient HTTP logs, stripped public FIS U18+ lookups, public FIS/CJP race results, or voluntary emails may transit or reside outside Québec.',
          'Prior to launching our v3 architecture, the Privacy Officer completed a documented Privacy Impact Assessment (Law 25, s. 3.3 and s. 17) enforcing data minimization (zero DOB/club ingestion, bare bib/FIS code start lists), TLS encryption in transit, sliding-window rate limits, SSRF host allowlists, and vendor security safeguards, backed by a 5-year Confidentiality Incident Register.',
        ],
      },
      {
        id: 'retention-rights',
        heading: '5. Retention & Your Law 25 Rights (s. 27 Portability, s. 28.1 De-indexation & s. 32 Access)',
        paragraphs: [
          'Voluntary coaching and partnership emails are retained strictly within Canada’s Anti-Spam Legislation (CASL) limits — up to 6 months for an unanswered inquiry (CASL s. 10(10)(e)), up to 2 years after the end of a coaching engagement (CASL s. 10(10)(a)), and 3 years for minimal consent/suppression proof (CASL s. 13) — before deletion or anonymization. Community bare start-list entries (race_startlists) expire automatically after 30 days, and transient edge logs follow Vercel’s short retention window.',
          'Results of finished FIS and CJP races are kept without a fixed end date, as a public sports record. A racer, or the parent or guardian of a racer under 18, can ask us to correct them or take them off the site by writing to coach@jbrunet.com.',
        ],
        bullets: [
          'Right of Access & Rectification (Law 25, s. 32): Request confirmation, access to any personal information held about you, or correction of inaccurate data by emailing coach@jbrunet.com. Written response within 30 days.',
          'Right to Data Portability (Law 25, s. 27): Upon written request to coach@jbrunet.com, any computerized personal information you provided directly (or that is held about you in structured form) will be communicated to you — or transferred to an authorized third person/organization — in a structured, commonly used technological format (JSON or CSV) within 30 days.',
          'Right to De-indexation / Cessation of Dissemination (Law 25, s. 28.1): Where dissemination contravenes law or causes serious injury meeting statutory criteria, you may request cessation of dissemination or de-indexation of any hyperlink attached to your name by contacting coach@jbrunet.com (note that jbrunet.com publishes zero public athlete HTML profile pages and applies X-Robots-Tag: noindex, nofollow, noarchive on all /api/* routes).',
          'Consent Withdrawal & Regulatory Recourse: Reply "unsubscribe" or "stop" to any email to opt out (processed within 48h, never exceeding CASL’s 10-business-day ceiling). You may also file a complaint with the Commission d’accès à l’information du Québec (CAI) or the Office of the Privacy Commissioner of Canada (OPC).',
        ],
      },
    ],
  },
  fr: {
    pageTag: 'LÉGAL / LOI 25 (QUÉBEC) & LPRPDE',
    h1: 'POLITIQUE DE CONFIDENTIALITÉ',
    lead: 'jbrunet.com est conçu selon une architecture à collecte minimale et sans formulaire : aucun compte utilisateur, aucun témoin publicitaire et aucun traceur tiers de profilage. La présente politique détaille nos pratiques, le traitement local sur votre appareil et vos droits en vertu de la Loi sur la protection des renseignements personnels dans le secteur privé du Québec (Loi 25) et de la LPRPDE.',
    switchLabel: 'EN · PRIVACY POLICY',
    switchHref: '/privacy',
    siblingLabel: 'CONDITIONS D’UTILISATION →',
    siblingHref: '/fr/conditions',
    officerHeading: 'RESPONSABLE DE LA PROTECTION DES RENSEIGNEMENTS PERSONNELS (LOI 25, ART. 3.1)',
    subprocessorsHeading: 'HÉBERGEMENT ET SOUS-TRAITANTS HORS QUÉBEC (LOI 25, ART. 17)',
    subprocessorCols: ['FOURNISSEUR', 'RÔLE', 'DONNÉES TRAITÉES', 'LOCALISATION'],
    sections: [
      {
        id: 'collecte',
        heading: '1. Renseignements recueillis — et ce que nous ne recueillons pas',
        paragraphs: [
          'jbrunet.com n’utilise aucun compte utilisateur, aucun formulaire HTML de collecte, aucun paiement en ligne et aucun traceur publicitaire comportemental. Lors de la consultation normale de la page d’accueil, du Calculateur de points FIS, de la page Coaching ou de la Salle de Chrono, nous ne demandons ni ne conservons votre nom, votre courriel, votre numéro de téléphone ou votre date de naissance.',
        ],
        bullets: [
          'Courriels directs volontaires : si vous écrivez à coach@jbrunet.com pour du coaching, un club, les médias, une demande Loi 25 ou un partenariat, nous ne recevons que l’adresse courriel et les renseignements que vous choisissez de transmettre.',
          'Répertoire privé FIS U18+ épuré : notre base privée côté serveur ne conserve que les codes FIS publics U18+, noms, nations, genre et points FIS nécessaires aux calculs de pénalité. Les dates de naissance, années de naissance et clubs sont supprimés dès l’ingestion ; les routes API (/api/internal/athletes) sont non indexables (robots.txt Disallow + X-Robots-Tag: noindex, nofollow, noarchive) et limitées en débit, et aucune fiche HTML publique d’athlète n’existe.',
          'Résultats de courses publics : la Salle de Chrono conserve les résultats des courses FIS et des championnats juniors provinciaux (CJP) ouvertes sur le site : nom, nation, catégorie d’âge, codes FIS et national, dossard, temps, statut et points de chaque coureur, tels que publiés par Alpine Canada Live, Live-Timing.com, FIS Live ou VOLA USSA. Nous y ajoutons seulement les points provisoires calculés par le site. Nous ne recueillons rien auprès des coureurs eux-mêmes.',
          'Compteurs d’intérêt anonymes (/api/hub/interest) et télémétrie Web Vitals sans témoin (/api/internal/vitals) : un clic sur une carte ou une mesure passive de performance incrémente uniquement des compteurs agrégés sans témoin, sans adresse IP ni identifiant utilisateur (tout champ personnel est rejeté).',
          'Journaux techniques d’hébergement : des métadonnées HTTP transitoires (adresse IP, chemin demandé, horodatage, code de statut) sont traitées par Vercel pour la protection contre les abus et la continuité de service.',
        ],
      },
      {
        id: 'stockage-local',
        heading: '2. Analyse locale des listes de départ, stockage du navigateur et zéro témoin',
        paragraphs: [
          'Ce site ne dépose aucun témoin (cookie) publicitaire, de suivi intersites ou de profilage. L’analyse des listes de départ s’effectue à 100\u00a0% sur votre appareil et vos préférences fonctionnelles demeurent locales :',
        ],
        bullets: [
          'Web Worker local PDF/CSV 100\u00a0% sur l’appareil : lorsque vous importez une liste de départ FIS U18+ (PDF ou CSV) dans la Salle de Chrono, pdfjs-dist s’exécute dans un Web Worker isolé côté client (sans eval ni script PDF). Les fichiers bruts, noms d’athlètes, années de naissance et clubs ne sont jamais téléversés vers nos serveurs et sont détruits immédiatement en mémoire ; les listes U14, U16 et hors FIS sont rejetées localement. Seulement si vous cochez explicitement l’option de partage, votre navigateur transmet un tableau JSON minimal [{ b, f }] (< 8 Ko de dossards et codes FIS à 5–8 chiffres) à /api/internal/startlist, enregistré via INSERT ... ON CONFLICT DO NOTHING (aucun écrasement anonyme) après validation ≥ 80\u00a0% FIS U18+, puis purgé automatiquement après 30 jours.',
          'Préférences localStorage (7 clés fonctionnelles exactes) : choix de langue (jb_locale_v1), thème Neige/Sombre (jb_hub_theme_v1), préférence de raccourcis clavier (jb_shortcuts_v1), raccourci optionnel Mon code FIS (jb_hub_my_fis_v1), coureurs épinglés (jb_hub_pinned_v1), listes d’équipe épinglées (jb_hub_rosters_v1) et état local de vote d’intérêt (jb_interest_votes_v1).',
          'sessionStorage : état d’animation d’entrée unique par session (jb_intro_played_v1).',
          'Cache IndexedDB (jbrunet_timing_hub_db_v2) : limité strictement à user_prefs (code Mon FIS et listes d’équipe épinglées) et recent_races (jusqu’à 16 courses publiques FIS et CJP récentes par éviction LRU ; l’ancienne base v1 est supprimée automatiquement) pour accélérer l’ouverture sur les réseaux cellulaires en montagne.',
          'Vous pouvez effacer ces données locales en tout temps dans les paramètres de votre navigateur sans perdre l’accès aux outils publics.',
        ],
      },
      {
        id: 'mineurs',
        heading: '3. Portée FIS U18+, mineurs et courses de jeunes (Loi 25, art. 4.1)',
        paragraphs: [
          'La Salle de Chrono n’affiche ni ne conserve les courses de jeunes. Elle couvre seulement les courses FIS et les championnats juniors provinciaux (CJP), réservés aux coureurs de la catégorie U18 et plus (années de naissance 2010 et antérieures pour la saison 2026/27). Les courses de club, U16 et moins, et de maîtres sont refusées, exclues de l’ingestion serveur et de l’importation locale, et leurs résultats ne sont pas conservés. Certains coureurs FIS et CJP ont moins de 18 ans ; un coureur ou un parent peut nous écrire en tout temps au sujet de ses résultats (voir la section 5).',
          'Conformément à l’article 4.1 de la Loi 25, nous ne recueillons sciemment aucun renseignement personnel directement auprès d’un mineur de moins de 14 ans sans le consentement vérifiable du titulaire de l’autorité parentale ou du tuteur. Nos calculateurs publics ne demandent aucune donnée personnelle, et toute demande de coaching visant un athlète mineur (et strictement tout mineur de moins de 14 ans) doit être effectuée ou confirmée par un parent ou tuteur légal.',
        ],
      },
      {
        id: 'transferts',
        heading: '4. Évaluation des facteurs relatifs à la vie privée et transferts hors Québec (Loi 25, art. 3.3 et 17)',
        paragraphs: [
          'Puisque jbrunet.com s’appuie sur des infrastructures infonuagiques principalement situées aux États-Unis et sur des nœuds mondiaux (Vercel, Neon/PostgreSQL dans us-east-1, Upstash Redis dans us-east-1 et messagerie alignée sur Google Workspace / Fastmail), les journaux techniques transitoires, les données FIS publiques épurées, les résultats de courses publics FIS/CJP ou les courriels volontaires peuvent transiter ou être hébergés à l’extérieur du Québec.',
          'Avant le déploiement de l’architecture v3, le Responsable RPRP a complété une Évaluation des facteurs relatifs à la vie privée (EFVP — Loi 25, art. 3.3 et 17) imposant la minimisation des données (retrait des dates de naissance et clubs, listes de départ réduites aux dossards/codes FIS), le chiffrement TLS en transit, la limitation de débit, le filtrage strict SSRF et un registre des incidents conservé pendant 5 ans.',
        ],
      },
      {
        id: 'conservation-droits',
        heading: '5. Conservation et vos droits Loi 25 (art. 27 portabilité, art. 28.1 désindexation et art. 32 accès)',
        paragraphs: [
          'Les courriels volontaires de coaching ou de partenariat sont conservés uniquement selon les plafonds de la Loi canadienne anti-pourriel (LCAP) — au plus 6 mois pour une demande sans suite (LCAP art. 10(10)e)), 2 ans après la fin d’une relation de coaching (LCAP art. 10(10)a)) et 3 ans pour les preuves minimales de consentement ou de retrait (LCAP art. 13) — avant suppression ou anonymisation. Les listes de départ communautaires (race_startlists) expirent automatiquement après 30 jours, et les journaux Vercel suivent une rétention technique courte.',
          'Les résultats des courses FIS et CJP terminées sont conservés sans date de fin fixe, à titre de résultats sportifs publics. Un coureur, ou le parent ou tuteur d’un coureur de moins de 18 ans, peut demander leur correction ou leur retrait du site en écrivant à coach@jbrunet.com.',
        ],
        bullets: [
          'Droit d’accès et de rectification (Loi 25, art. 32) : demandez l’accès aux renseignements personnels détenus à votre sujet ou leur rectification en écrivant à coach@jbrunet.com. Réponse écrite sous 30 jours.',
          'Droit à la portabilité des données (Loi 25, art. 27) : sur demande écrite à coach@jbrunet.com, tout renseignement personnel informatisé recueilli auprès de vous vous sera communiqué — ou transmis à une personne ou organisation autorisée — dans un format technologique structuré et couramment utilisé (JSON ou CSV) dans un délai de 30 jours.',
          'Droit à la désindexation et à la cessation de diffusion (Loi 25, art. 28.1) : lorsque la diffusion contrevient à la loi ou cause un préjudice grave répondant aux critères légaux, vous pouvez demander la cessation de diffusion ou la désindexation de tout hyperlien rattaché à votre nom via coach@jbrunet.com (notez que jbrunet.com ne publie aucune page HTML de profil d’athlète et applique X-Robots-Tag: noindex, nofollow, noarchive sur tout /api/*).',
          'Retrait du consentement et recours : répondez « désabonner » à tout courriel pour cesser les suivis (traité sous 48 h, maximum 10 jours ouvrables selon la LCAP). Vous pouvez également déposer une plainte auprès de la Commission d’accès à l’information du Québec (CAI) ou du Commissariat à la protection de la vie privée du Canada.',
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
    lead: 'By accessing jbrunet.com, the FIS Points Calculator (/fis-points-calculator), or the Timing Room (/hub), you agree to these Terms of Use, including the FIS non-affiliation notice, provisional-calculation disclaimer, and Québec Bill 96 language-of-contract clause below.',
    switchLabel: 'FR · CONDITIONS D’UTILISATION',
    switchHref: '/fr/conditions',
    siblingLabel: 'PRIVACY POLICY →',
    siblingHref: '/privacy',
    sections: [
      {
        id: 'fis-non-affiliation',
        heading: '1. Independent Project — No FIS or Timing-Provider Affiliation',
        paragraphs: [
          'jbrunet.com is an independent coaching, portfolio, and alpine ski-racing utility website created and operated by Julian Brunet in Québec, Canada. It is NOT affiliated with, endorsed by, sponsored by, or officially connected to the International Ski and Snowboard Federation (FIS), Alpine Canada Alpin, Ski Québec Alpin, MEC Timing (Alpine Canada Live), Split Second Sports Timing (Live-Timing.com), or U.S. Ski & Snowboard / VOLA SARL.',
          'All trademarks, service marks, race names, and official federation acronyms (including "FIS") belong to their respective owners and are referenced strictly for descriptive, educational, and informational alpine-racing context.',
        ],
      },
      {
        id: 'provisional-estimates',
        heading: '2. Unofficial & Provisional Calculations Only',
        paragraphs: [
          'All race points, provisional race penalties, Run 2 target times, Best-3 next-list projections, community start-list penalty floors, and live timing telemetry displayed on jbrunet.com are unofficial informational estimates provided strictly "as is" and "as available".',
          'Official FIS race results, Technical Delegate (TD) penalties, and published FIS points lists are exclusively those issued by the International Ski and Snowboard Federation at fis-ski.com. Athletes, coaches, parents, and race officials must always verify official times, start lists, and points directly with the race jury and fis-ski.com before making competition, qualification, or travel decisions.',
        ],
      },
      {
        id: 'third-party-feeds',
        heading: '3. Third-Party Timing Feeds, Community Start Lists & Availability',
        paragraphs: [
          'Live race-day views in the Timing Room (/hub) depend on upstream North American timing feeds (Alpine Canada Live, Live-Timing.com, FIS Live, and VOLA USSA when authorized) and official FIS calendar schedules that may experience delays, kill switches, resort-imposed timing restrictions (e.g., hidden Run 2 times), maintenance outages, or rate limits. Community-shared start lists (COMMUNITY START LIST · UNVERIFIED) reflect only unverified bib-to-FIS-code pairs and are automatically overridden once live timing attaches.',
        ],
      },
      {
        id: 'acceptable-use',
        heading: '4. Acceptable Use & Intellectual Property',
        paragraphs: [
          'You may use the calculators and pages on jbrunet.com for personal athletic, FIS U18+ coaching, and educational purposes. You agree not to abuse, flood, scrape, bypass rate limits on our API endpoints (/api/hub/*, /api/internal/*), submit false community start lists, manipulate anonymous interest counters, or misrepresent unofficial estimates from this site as official FIS documents.',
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
      {
        id: 'bill96-language',
        heading: '6. Language of Contract (Québec Charter of the French Language — Bill 96, s. 55)',
        paragraphs: [
          'In accordance with section 55 of the Charter of the French Language (Québec Bill 96), the official French version of these Terms of Use is provided first and on equal footing at /fr/conditions.',
          'By choosing to view and accept these English Terms of Use (/terms), you acknowledge that the French version (/fr/conditions) was first made available to you and expressly wish that this English version govern your use. / Conformément à l’article 55 de la Charte de la langue française (Loi 96), la version française est remise en premier lieu à /fr/conditions ; en utilisant cette version anglaise, vous exprimez la volonté expresse d’être lié par celle-ci après avoir pu consulter la version française.',
        ],
      },
    ],
  },
  fr: {
    pageTag: 'LÉGAL / CONDITIONS & NON-AFFILIATION FIS',
    h1: 'CONDITIONS D’UTILISATION',
    lead: 'En accédant à jbrunet.com, au Calculateur de points FIS (/calculateur-points-fis) ou à la Salle de Chrono (/fr/chrono), vous acceptez les présentes conditions d’utilisation (contrat d’adhésion conforme à la Loi 96), incluant l’avis de non-affiliation à la FIS et l’avertissement relatif aux estimations provisoires.',
    switchLabel: 'EN · TERMS OF USE',
    switchHref: '/terms',
    siblingLabel: 'POLITIQUE DE CONFIDENTIALITÉ →',
    siblingHref: '/fr/confidentialite',
    sections: [
      {
        id: 'non-affiliation-fis',
        heading: '1. Projet indépendant — Aucune affiliation à la FIS ni aux chronométreurs',
        paragraphs: [
          'jbrunet.com est un site Web indépendant de portfolio, de coaching et d’outils de ski alpin conçu et exploité par Julian Brunet au Québec, Canada. Ce site n’est PAS affilié à la Fédération internationale de ski et de snowboard (FIS), à Canada Alpin, à Ski Québec Alpin, à MEC Timing (Alpine Canada Live), à Split Second Sports Timing (Live-Timing.com) ni à U.S. Ski & Snowboard / VOLA SARL, et n’est ni commandité ni approuvé par ces organismes.',
          'Toutes les marques de commerce, appellations de courses et acronymes officiels (incluant « FIS ») appartiennent à leurs propriétaires respectifs et ne sont mentionnés qu’à des fins descriptives, éducatives et informatives.',
        ],
      },
      {
        id: 'estimations-provisoires',
        heading: '2. Estimations provisoires et non officielles uniquement',
        paragraphs: [
          'Tous les points de course, pénalités provisoires, temps cibles de 2e manche, projections de prochaine liste (3 meilleurs résultats), planchers issus de listes de départ communautaires et données de chronométrage en direct affichés sur jbrunet.com constituent des estimations informatives non officielles fournies « telles quelles » et « selon disponibilité ».',
          'Seuls les résultats, pénalités validées par le Délégué Technique (DT) et listes de points publiés par la FIS sur fis-ski.com ont valeur officielle. Les athlètes, entraîneurs, parents et officiels doivent toujours vérifier les résultats officiels directement auprès du jury de course et sur fis-ski.com.',
        ],
      },
      {
        id: 'flux-tiers',
        heading: '3. Flux de chronométrage tiers, listes de départ communautaires et disponibilité',
        paragraphs: [
          'Les vues en direct de la Salle de Chrono (/fr/chrono) reposent sur les flux nord-américains externes (Alpine Canada Live, Live-Timing.com, FIS Live et VOLA USSA lorsque autorisé) et sur le calendrier FIS qui peuvent subir des délais, des mises en pause préventives, des restrictions imposées par la station (ex. temps de 2e manche masqués), des interruptions ou des limites de débit. Les listes de départ partagées par la communauté (LISTE COMMUNAUTAIRE · NON VÉRIFIÉE) ne contiennent que des paires dossard/code FIS non vérifiées et sont automatiquement remplacées dès l’activation du chronométrage en direct.',
        ],
      },
      {
        id: 'utilisation-acceptable',
        heading: '4. Utilisation acceptable et propriété intellectuelle',
        paragraphs: [
          'Vous pouvez utiliser les calculateurs et pages de jbrunet.com à des fins personnelles, sportives, d’entraînement FIS U18+ ou éducatives. Vous vous engagez à ne pas surcharger, extraire massivement, contourner les limites de débit des points d’accès API (/api/hub/*, /api/internal/*), soumettre de fausses listes de départ, manipuler les compteurs anonymes ou présenter les estimations de ce site comme des documents officiels de la FIS.',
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
      {
        id: 'loi96-langue',
        heading: '6. Langue du contrat (Charte de la langue française — Loi 96, art. 55)',
        paragraphs: [
          'Conformément à l’article 55 de la Charte de la langue française du Québec (Loi 96), les présentes conditions d’utilisation constituent un contrat d’adhésion rédigé et remis en français en premier lieu (/fr/conditions), de qualité et d’accessibilité au moins égales à la version anglaise (/terms).',
          'Aucune version anglaise ne lie un utilisateur au Québec sans qu’il ait d’abord eu la possibilité de prendre connaissance du présent texte français et d’exprimer sa volonté expresse de contracter en anglais.',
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
      'Independent site by Julian Brunet (Québec, Canada). Not affiliated with or endorsed by FIS, Alpine Canada Alpin, Live-Timing.com, or U.S. Ski & Snowboard (VOLA). All points, penalties, and live timing readouts are provisional estimates — always verify official results on fis-ski.com.',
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
      'Site indépendant exploité par Julian Brunet (Québec, Canada). Non affilié à la FIS, Canada Alpin, Live-Timing.com ni U.S. Ski & Snowboard (VOLA). Tous les points, pénalités et chronos en direct sont des estimations provisoires — vérifiez toujours les résultats officiels sur fis-ski.com.',
    privacyLabel: 'Politique de confidentialité (Loi 25)',
    privacyHref: '/fr/confidentialite',
    termsLabel: 'Conditions d’utilisation',
    termsHref: '/fr/conditions',
    officerLabel: 'Responsable RPRP (Loi 25)\u00a0: Julian Brunet',
    email: PERSON_IDENTITY.email,
    fisOfficialUrl: 'https://www.fis-ski.com/',
  },
} as const;

export function buildLegalJsonLd(
  kind: 'privacy' | 'terms',
  locale: Locale
): Graph {
  const isFr = locale === 'fr';
  const path =
    kind === 'privacy'
      ? isFr
        ? '/fr/confidentialite'
        : '/privacy'
      : isFr
      ? '/fr/conditions'
      : '/terms';
  const pageUrl = toAbsoluteUrl(path);
  const name =
    kind === 'privacy'
      ? isFr
        ? 'Politique de confidentialité (Loi 25) — Julian Brunet'
        : 'Privacy Policy (Québec Law 25) — Julian Brunet'
      : isFr
      ? 'Conditions d’utilisation & Non-affiliation FIS — Julian Brunet'
      : 'Terms of Use & FIS Non-Affiliation — Julian Brunet';
  const breadcrumbLabel =
    kind === 'privacy'
      ? isFr
        ? 'Politique de confidentialité'
        : 'Privacy Policy'
      : isFr
      ? 'Conditions d’utilisation'
      : 'Terms of Use';

  const webPageNode: WebPage = {
    '@type': 'WebPage',
    '@id': `${pageUrl}#legal`,
    url: pageUrl,
    name,
    inLanguage: isFr ? 'fr-CA' : 'en-CA',
    dateModified: '2026-12-18',
    isPartOf: { '@id': `${SITE_URL}/#website` },
    publisher: { '@id': `${SITE_URL}/#person` },
  };

  const breadcrumb = buildBreadcrumbJsonLd(
    [
      { name: 'Julian Brunet', path: isFr ? '/fr' : '/' },
      { name: breadcrumbLabel, path },
    ],
    `${pageUrl}#breadcrumb`
  );

  return {
    '@context': 'https://schema.org',
    '@graph': [webPageNode, breadcrumb],
  };
}
