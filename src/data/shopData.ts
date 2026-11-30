import type { Locale } from './runStore';

export type ShopCategory = 'ALL' | 'COACHING' | 'LAB' | 'GEAR';

export interface ShopProductSpec {
  label: Record<Locale, string>;
  value: Record<Locale, string>;
}

export interface ShopProduct {
  id: string;
  sku: string;
  category: Exclude<ShopCategory, 'ALL'>;
  name: Record<Locale, string>;
  tagline: Record<Locale, string>;
  description: Record<Locale, string>;
  priceCad: number;
  status: 'AVAILABLE' | 'MADE_TO_ORDER' | 'DROP_01';
  imageWebp: string;
  imageAvif: string;
  imageAlt: Record<Locale, string>;
  variants: string[];
  specs: ShopProductSpec[];
}

export const SHOP_CATEGORIES: Array<{
  id: ShopCategory;
  label: Record<Locale, string>;
}> = [
  { id: 'ALL', label: { en: 'ALL', fr: 'TOUT' } },
  { id: 'COACHING', label: { en: 'COACHING', fr: 'COACHING' } },
  { id: 'LAB', label: { en: 'ALPINE LAB', fr: 'LABO ALPIN' } },
  { id: 'GEAR', label: { en: 'GEAR', fr: 'ÉQUIPEMENT' } },
];

export const SHOP_PRODUCTS: ShopProduct[] = [
  {
    id: 'video-line-geometry',
    sku: 'JB-COA-01',
    category: 'COACHING',
    name: {
      en: '2-Run Line Geometry & Video Audit',
      fr: 'Audit vidéo & géométrie de ligne (2 manches)',
    },
    tagline: {
      en: 'Frame-by-frame GS / SL trajectory and edge-angle breakdown',
      fr: 'Analyse image par image des trajectoires GS / SL et angles de carre',
    },
    description: {
      en: 'Upload two race or training runs. Receive a 12–15 minute voice-over diagnostic mapping turn initiation timing, fall-line pressure, tactical gate-exit height, and three prioritized drills for your next training block.',
      fr: 'Téléversez deux manches de course ou d’entraînement. Recevez un diagnostic commenté de 12–15 min sur le déclenchement, l’appui en ligne de pente, la hauteur de sortie et trois éducatifs ciblés.',
    },
    priceCad: 140,
    status: 'AVAILABLE',
    imageWebp: '/media/shop/line-geometry.webp',
    imageAvif: '/media/shop/line-geometry.avif',
    imageAlt: {
      en: 'Blue-hour giant slalom pitch with freshly dyed alpine race line curving through red and blue gates',
      fr: 'Piste de slalom géant à l’aube avec ligne de course tracée entre les portes rouges et bleues',
    },
    variants: ['GS · 2 RUNS', 'SL · 2 RUNS', 'U16 / U18 PACK'],
    specs: [
      {
        label: { en: 'TURNAROUND', fr: 'DÉLAI' },
        value: { en: '48 HOURS', fr: '48 HEURES' },
      },
      {
        label: { en: 'FORMAT', fr: 'FORMAT' },
        value: { en: 'HD ANNOTATED + PDF DRILL SHEET', fr: 'VIDÉO ANNOTÉE HD + FICHE PDF' },
      },
      {
        label: { en: 'DISCIPLINES', fr: 'DISCIPLINES' },
        value: { en: 'GS · SL · SG', fr: 'GS · SL · SG' },
      },
      {
        label: { en: 'DELIVERY', fr: 'LIVRAISON' },
        value: { en: 'PRIVATE LINK', fr: 'LIEN PRIVÉ' },
      },
    ],
  },
  {
    id: 'fis-season-strategy',
    sku: 'JB-COA-02',
    category: 'COACHING',
    name: {
      en: '2026/27 FIS Points & Race Calendar Strategy',
      fr: 'Stratégie points FIS & calendrier 2026/27',
    },
    tagline: {
      en: '1-on-1 season optimization for Best-3 scoring lists',
      fr: 'Consultation 1-à-1 optimisée pour les listes Best-3',
    },
    description: {
      en: '60-minute video session for FIS U18/U21 athletes and families navigating the 2026/27 Best-3 scoring shift and +8.00 adder. Includes penalty-target modeling, race selection shortlist, and pre-race tactical checklists.',
      fr: 'Séance vidéo de 60 min pour coureurs FIS U18/U21 et familles face aux règles Best-3 et l’ajout +8.00 de 2026/27. Inclut modélisation de pénalités, sélection de courses et plans tactiques.',
    },
    priceCad: 220,
    status: 'AVAILABLE',
    imageWebp: '/media/shop/season-strategy.webp',
    imageAvif: '/media/shop/season-strategy.avif',
    imageAlt: {
      en: 'Matte black mechanical alpine stopwatch with safety-orange sweep hand beside an anodized drafting triangle on dark contour slate',
      fr: 'Chronomètre mécanique alpin noir mat à aiguille orange avec équerre anodisée sur ardoise topographique',
    },
    variants: ['ATHLETE · 60 MIN', 'CLUB / STAFF · 90 MIN'],
    specs: [
      {
        label: { en: 'SESSION', fr: 'SÉANCE' },
        value: { en: '60 MIN LIVE CALL', fr: 'APPEL 60 MIN' },
      },
      {
        label: { en: 'MODELING', fr: 'MODÉLISATION' },
        value: { en: '2026/27 BEST-3 + PENALTY TARGETS', fr: 'BEST-3 2026/27 + CIBLES PÉNALITÉ' },
      },
      {
        label: { en: 'LANGUAGE', fr: 'LANGUE' },
        value: { en: 'EN / FR BILINGUAL', fr: 'BILINGUE FR / EN' },
      },
      {
        label: { en: 'OUTPUT', fr: 'LIVRABLE' },
        value: { en: 'CUSTOM SEASON ROADMAP', fr: 'FEUILLE DE ROUTE SAISON' },
      },
    ],
  },
  {
    id: 'edge-bevel-guide',
    sku: 'JB-LAB-87',
    category: 'LAB',
    name: {
      en: 'CF-Composite Side-Edge Bevel Guide',
      fr: 'Guide d’affûtage latéral composite carbone',
    },
    tagline: {
      en: '3D-engineered PETG-CF chassis · stainless wear plate · orange lock screw',
      fr: 'Châssis PETG-CF imprimé 3D · plaque acier · vis moletée orange',
    },
    description: {
      en: 'Designed and printed in-house at Mont Garceau for cold wax rooms. Carbon-fiber-reinforced frame eliminates flex under heavy file pressure, paired with a flat-ground stainless base guide and gloved-hand knurled thumbscrew.',
      fr: 'Conçu et imprimé au Mont Garceau pour les ateliers froids. Châssis renforcé de fibre de carbone sans flexion sous pression, plaque d’usure en acier inoxydable et vis moletée manipulable avec gants.',
    },
    priceCad: 48,
    status: 'MADE_TO_ORDER',
    imageWebp: '/media/shop/edge-bevel-guide.webp',
    imageAvif: '/media/shop/edge-bevel-guide.avif',
    imageAlt: {
      en: 'Matte black carbon-fiber 3D-printed ski edge bevel guide with machined stainless wear plate and anodized safety-orange thumbscrew on dark slate',
      fr: 'Guide d’affûtage en composite carbone noir mat avec plaque inox et vis anodisée orange sur ardoise',
    },
    variants: ['87° (3° SIDE)', '88° (2° SIDE)', '86° (4° RACE)'],
    specs: [
      {
        label: { en: 'MATERIAL', fr: 'MATÉRIAU' },
        value: { en: 'PETG-CF + 304 STAINLESS', fr: 'PETG-CF + INOX 304' },
      },
      {
        label: { en: 'WEIGHT', fr: 'POIDS' },
        value: { en: '118 G', fr: '118 G' },
      },
      {
        label: { en: 'COMPATIBILITY', fr: 'COMPATIBILITÉ' },
        value: { en: 'ALL 20–25 MM FILES & DIAMONDS', fr: 'LIMES & DIAMANTS 20–25 MM' },
      },
      {
        label: { en: 'LEAD TIME', fr: 'PRODUCTION' },
        value: { en: '5 BUSINESS DAYS · QC', fr: '5 JOURS OUVRABLES · QC' },
      },
    ],
  },
  {
    id: 'pole-camera-mount',
    sku: 'JB-LAB-27',
    category: 'LAB',
    name: {
      en: 'Gate-Pole Telemetry & Camera Clamp',
      fr: 'Pince caméra & télémétrie sur piquet',
    },
    tagline: {
      en: 'Sub-zero PA12-CF clamp for 27 mm & 30 mm slalom / GS poles',
      fr: 'Pince PA12-CF grand froid pour piquets SL / GS 27 mm et 30 mm',
    },
    description: {
      en: 'Lock repeatable coach video angles directly onto spare poles or B-net stakes without removing mittens. Quick-release anodized cam lever, stainless captive bolts, and standard 3-prong action camera interface.',
      fr: 'Verrouillez des angles vidéo reproductibles sur piquet ou filet B sans retirer les mitaines. Levier rapide anodisé, visserie inox captive et interface caméra 3 broches standard.',
    },
    priceCad: 65,
    status: 'MADE_TO_ORDER',
    imageWebp: '/media/shop/pole-camera-mount.webp',
    imageAvif: '/media/shop/pole-camera-mount.avif',
    imageAlt: {
      en: 'Matte black carbon-composite 3D-printed slalom gate-pole camera clamp with safety-orange quick-release locking levers on obsidian slate',
      fr: 'Pince caméra en composite carbone noir mat pour piquet de slalom avec leviers rapides orange sur ardoise',
    },
    variants: ['27 MM POLE', '30 MM POLE', 'DUAL SLEEVE KIT'],
    specs: [
      {
        label: { en: 'MATERIAL', fr: 'MATÉRIAU' },
        value: { en: 'PA12-CF COLD-RATED (-30 °C)', fr: 'PA12-CF GRAND FROID (-30 °C)' },
      },
      {
        label: { en: 'WEIGHT', fr: 'POIDS' },
        value: { en: '94 G', fr: '94 G' },
      },
      {
        label: { en: 'MOUNT', fr: 'FIXATION' },
        value: { en: '3-PRONG + 1/4-20 INSERT', fr: '3 BROCHES + INSERT 1/4-20' },
      },
      {
        label: { en: 'LEAD TIME', fr: 'PRODUCTION' },
        value: { en: '5 BUSINESS DAYS · QC', fr: '5 JOURS OUVRABLES · QC' },
      },
    ],
  },
  {
    id: 'bench-spacer-set',
    sku: 'JB-LAB-12',
    category: 'LAB',
    name: {
      en: 'Wax-Room Vise Spacer & Brake Kit',
      fr: 'Ensemble cales d’étau & freins d’atelier',
    },
    tagline: {
      en: 'Precision pair of carbon-nylon bench risers with alignment index rings',
      fr: 'Paire de cales carbone-nylon avec bagues d’alignement anodisées',
    },
    description: {
      en: 'Levels race-plate GS and SL skis cleanly across portable travel benches without scratching sidewalls. Recessed elastomeric contact pads grip bases securely during scraping and brass brushing.',
      fr: 'Met à niveau les skis à plaque de course sur établi portable sans marquer les chants. Appuis antidérapants encastrés pour un maintien stable au raclage et au brossage.',
    },
    priceCad: 38,
    status: 'MADE_TO_ORDER',
    imageWebp: '/media/shop/bench-spacer-set.webp',
    imageAvif: '/media/shop/bench-spacer-set.avif',
    imageAlt: {
      en: 'Two matte black carbon-infused 3D-printed ski vise alignment blocks with anodized safety-orange center index rings on dark obsidian slate',
      fr: 'Deux cales d’étau de ski en carbone imprimé 3D noir mat avec bagues d’alignement orange sur ardoise',
    },
    variants: ['STANDARD PAIR', 'CLUB 4-PACK'],
    specs: [
      {
        label: { en: 'MATERIAL', fr: 'MATÉRIAU' },
        value: { en: 'PA12-CF + TPU GRIP', fr: 'PA12-CF + APPUI TPU' },
      },
      {
        label: { en: 'WEIGHT', fr: 'POIDS' },
        value: { en: '142 G (PAIR)', fr: '142 G (PAIRE)' },
      },
      {
        label: { en: 'FIT', fr: 'COMPATIBILITÉ' },
        value: { en: 'SWIX / TOKO / VOLA VISES', fr: 'ÉTAUX SWIX / TOKO / VOLA' },
      },
      {
        label: { en: 'LEAD TIME', fr: 'PRODUCTION' },
        value: { en: '3–5 BUSINESS DAYS', fr: '3–5 JOURS OUVRABLES' },
      },
    ],
  },
  {
    id: 'alpine-field-cap',
    sku: 'JB-GR-01',
    category: 'GEAR',
    name: {
      en: 'Alpine Field Cap — Edition 01',
      fr: 'Casquette technique Alpine — Édition 01',
    },
    tagline: {
      en: 'Matte obsidian ripstop shell · taped seams · safety-orange tab',
      fr: 'Nylon ripstop obsidienne · coutures étanches · étiquette orange',
    },
    description: {
      en: 'Low-profile 6-panel weatherproof technical cap built for spring race hills, glacier mornings, and start-shack inspection. Minimal tonal construction with subtle orange side tab. First small-batch drop.',
      fr: 'Casquette technique 6 panneaux imperméable pour les pistes de printemps, glaciers matinaux et reconnaissances. Finition ton sur ton avec étiquette latérale orange. Premier tirage limité.',
    },
    priceCad: 45,
    status: 'DROP_01',
    imageWebp: '/media/shop/alpine-field-cap.webp',
    imageAvif: '/media/shop/alpine-field-cap.avif',
    imageAlt: {
      en: 'Structured matte obsidian black ripstop technical 6-panel cap with taped seams and tiny safety-orange side tab resting on dark basalt stone',
      fr: 'Casquette technique 6 panneaux noire obsidienne en ripstop à coutures étanches et étiquette orange sur pierre de basalte',
    },
    variants: ['ONE SIZE · OBSIDIAN'],
    specs: [
      {
        label: { en: 'SHELL', fr: 'TISSU' },
        value: { en: '3L WATERPROOF RIPSTOP', fr: 'RIPSTOP IMPERMÉABLE 3L' },
      },
      {
        label: { en: 'WEIGHT', fr: 'POIDS' },
        value: { en: '64 G', fr: '64 G' },
      },
      {
        label: { en: 'BATCH', fr: 'TIRAGE' },
        value: { en: 'EDITION 01 · LIMITED', fr: 'ÉDITION 01 · LIMITÉ' },
      },
      {
        label: { en: 'SHIPPING', fr: 'EXPÉDITION' },
        value: { en: 'CANADA & US', fr: 'CANADA & É.-U.' },
      },
    ],
  },
];

export const SHOP_COPY = {
  en: {
    tag: 'ALPINE LAB / COACHING & HARDWARE',
    title: 'ALPINE LAB',
    lead: 'Remote race-line diagnostics, 2026/27 FIS strategy, and carbon-composite 3D-printed ski-tech hardware engineered on snow at Mont Garceau.',
    bagBtn: 'BAG',
    filterAria: 'Filter Alpine Lab catalog',
    addToBag: 'ADD TO BAG',
    addedLabel: 'ADDED ✓',
    reserveDrop: 'RESERVE DROP 01',
    statusAvailable: 'IN STOCK',
    statusMadeToOrder: '3D PRINTED · QC',
    statusDrop: 'EDITION 01',
    variantLabel: 'SPEC / OPTION',
    bagTitle: 'ORDER BAG',
    bagEmpty: 'Your bag is empty. Select a coaching review, 3D-printed tool, or gear edition.',
    bagClose: 'CLOSE',
    bagSubtotal: 'ESTIMATED TOTAL (CAD)',
    bagExpressNote:
      'Direct reservation & Stripe / Apple Pay invoice sent within 24 hours. Club bulk orders welcome.',
    bagCheckoutBtn: 'PROCEED TO RESERVATION →',
    bagClearBtn: 'CLEAR',
    bagRemove: 'REMOVE',
    checkoutTitle: 'RESERVE / DIRECT CHECKOUT',
    checkoutLead:
      'Enter your details to receive an instant Stripe Express Pay (Apple Pay / Card) invoice link or schedule your coaching slot.',
    checkoutName: 'NAME / ATHLETE OR CLUB',
    checkoutEmail: 'EMAIL',
    checkoutNotes: 'NOTES (DISCIPLINE, VIDEO LINK, OR SHIPPING POSTAL CODE)',
    checkoutSubmit: 'CONFIRM RESERVATION →',
    checkoutDoneTitle: 'RESERVATION PREPARED',
    checkoutDoneBody:
      'Your order summary is ready. Send via your email client or copy the order sheet below for immediate confirmation.',
    checkoutMailto: 'OPEN EMAIL DISPATCH →',
    checkoutCopy: 'COPY ORDER SUMMARY',
    checkoutCopied: 'COPIED ✓',
    checkoutBack: '← BACK TO BAG',
    clubBannerLabel: 'CUSTOM CLUB HARDWARE OR TEAM VIDEO BLOCKS?',
    clubBannerCta: 'PARTNER & CLUB INQUIRY →',
    toolsBridgeLabel: 'MODELING YOUR 2026/27 TARGET POINTS FIRST?',
    toolsBridgeCta: 'OPEN TIMING ROOM →',
  },
  fr: {
    tag: 'LABO ALPIN / COACHING & MATÉRIEL',
    title: 'LABO ALPIN',
    lead: 'Diagnostics vidéo de trajectoire, stratégie FIS 2026/27 et outillage d’atelier imprimé 3D en composite carbone conçu sur neige au Mont Garceau.',
    bagBtn: 'PANIER',
    filterAria: 'Filtrer le catalogue Labo Alpin',
    addToBag: 'AJOUTER',
    addedLabel: 'AJOUTÉ ✓',
    reserveDrop: 'RÉSERVER ÉD. 01',
    statusAvailable: 'DISPONIBLE',
    statusMadeToOrder: 'IMPRIMÉ 3D · QC',
    statusDrop: 'ÉDITION 01',
    variantLabel: 'OPTION',
    bagTitle: 'PANIER DE COMMANDE',
    bagEmpty: 'Votre panier est vide. Sélectionnez un audit vidéo, un outil imprimé 3D ou un article.',
    bagClose: 'FERMER',
    bagSubtotal: 'TOTAL ESTIMÉ (CAD)',
    bagExpressNote:
      'Lien de paiement Stripe / Apple Pay ou confirmation de séance envoyé sous 24 heures. Commandes clubs disponibles.',
    bagCheckoutBtn: 'PASSER À LA RÉSERVATION →',
    bagClearBtn: 'VIDER',
    bagRemove: 'RETIRER',
    checkoutTitle: 'RÉSERVATION / COMMANDE DIRECTE',
    checkoutLead:
      'Indiquez vos coordonnées pour recevoir votre lien Stripe Express Pay (Apple Pay / Carte) ou planifier votre séance.',
    checkoutName: 'NOM / ATHLÈTE OU CLUB',
    checkoutEmail: 'COURRIEL',
    checkoutNotes: 'NOTES (DISCIPLINE, LIEN VIDÉO OU CODE POSTAL)',
    checkoutSubmit: 'CONFIRMER LA RÉSERVATION →',
    checkoutDoneTitle: 'RÉSERVATION PRÊTE',
    checkoutDoneBody:
      'Votre sommaire de commande est prêt. Envoyez-le par courriel ou copiez-le ci-dessous pour confirmation immédiate.',
    checkoutMailto: 'ENVOYER PAR COURRIEL →',
    checkoutCopy: 'COPIER LE SOMMAIRE',
    checkoutCopied: 'COPIÉ ✓',
    checkoutBack: '← RETOUR AU PANIER',
    clubBannerLabel: 'BESOIN D’OUTILLAGE CLUB SUR MESURE OU SUIVI D’ÉQUIPE ?',
    clubBannerCta: 'CONTACT CLUB & PARTENAIRES →',
    toolsBridgeLabel: 'SIMULER VOS POINTS CIBLES 2026/27 AVANT ?',
    toolsBridgeCta: 'OUVRIR LA SALLE DE CHRONO →',
  },
} as const;
