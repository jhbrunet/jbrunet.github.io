import Link from 'next/link';
import type { Locale } from '@/data/runStore';
import { CONTACT_EMAIL, SOCIAL_CHANNELS } from '@/data/shopData';
import {
  PartnersCopyEmailButton,
  PartnersPrintButton,
} from './PartnersInteractiveLeaves';

const PARTNERS_COPY = {
  en: {
    tag: 'FINISH AREA / PARTNERS',
    title: 'PARTNERS',
    lead: 'Head Coach, U18 FIS Men at Club de Ski Mont Garceau. Former Équipe du Québec GS racer.',
    focalLeftLabel: 'BEST GS RACE',
    focalLeftVal: '34.95',
    focalLeftSub: '12th Mont Sainte-Anne · Apr 11, 2026',
    focalRightLabel: 'PEAK WORLD RANK',
    focalRightVal: '#459',
    focalRightSub: 'GS · 2024/25 Lists 5–13 Top 500',
    statsHeading: 'VERIFIED RECORD',
    stats: [
      { label: 'FULL NAME', value: 'JULIAN HYUN BRUNET (JBRUNET)' },
      { label: 'FIS CODE / ID', value: '6100596 / 256564' },
      { label: 'PROVINCIAL TITLE', value: '#1 U18 SUPER SERIES (2021–22)' },
      { label: 'FIS TOTALS', value: '147 ENTRIES · 96 FIN (65%) · 6 PODIUMS' },
      { label: 'CLUB', value: 'CLUB DE SKI MONT GARCEAU, QC' },
    ],
    contactHeading: 'DIRECT EMAIL',
    contactBody:
      'Coaching, clubs, equipment partners, and media—reach out by email. Zero forms or data collection on this site.',
    emailLabel: 'COACH EMAIL',
    ctaEmail: 'CONTACT · COACH@JBRUNET.COM →',
    ctaCopy: 'COPY EMAIL',
    ctaCopied: 'COPIED ✓',
    copiedAnnounce: 'Email address coach@jbrunet.com copied to clipboard.',
    ctaDossier: 'PRINT DOSSIER',
    socialsHeading: 'SOCIALS',
    recordsHeading: 'LINKS & TOOLS',
    fisBioLabel: 'FIS BIO · ID 256564 →',
    hubLabel: 'TIMING ROOM →',
    calcLabel: 'FIS POINTS CALCULATOR →',
    guideLabel: '2026/27 FIS GUIDE →',
    interestLabel: 'COACHING & LAB →',
    printFooterLeft: 'VERIFIED DOSSIER · HTTPS://WWW.JBRUNET.COM/PARTNERS',
    printFooterRight:
      'FIS CODE 6100596 · COMPETITOR ID 256564 · FIS-SKI.COM',
  },
  fr: {
    tag: 'AIRE D’ARRIVÉE / PARTENAIRES',
    title: 'PARTENAIRES',
    lead: 'Entraîneur-chef U18 FIS au Club de Ski Mont Garceau. Ancien spécialiste de GS d’Équipe du Québec.',
    focalLeftLabel: 'RECORD GS COURSE',
    focalLeftVal: '34,95',
    focalLeftSub: '12e Mont Sainte-Anne · 11 avr. 2026',
    focalRightLabel: 'SOMMET MONDIAL',
    focalRightVal: '#459',
    focalRightSub: 'GS · 2024/25 Listes 5–13 Top 500',
    statsHeading: 'DOSSIER VÉRIFIÉ',
    stats: [
      { label: 'NOM COMPLET', value: 'JULIAN HYUN BRUNET (JBRUNET)' },
      { label: 'CODE FIS / ID', value: '6100596 / 256564' },
      { label: 'TITRE PROVINCIAL', value: '#1 U18 SUPER SÉRIE (2021–22)' },
      { label: 'BILAN FIS', value: '147 INSCRIPTIONS · 96 FIN (65\u00a0%) · 6 PODIUMS' },
      { label: 'CLUB', value: 'CLUB DE SKI MONT GARCEAU, QC' },
    ],
    contactHeading: 'COURRIEL DIRECT',
    contactBody:
      'Coaching, clubs, équipement et médias — écrivez directement par courriel. Aucun formulaire ni collecte de données.',
    emailLabel: 'COURRIEL DIRECT',
    ctaEmail: 'CONTACT · COACH@JBRUNET.COM →',
    ctaCopy: 'COPIER COURRIEL',
    ctaCopied: 'COPIÉ ✓',
    copiedAnnounce: 'Adresse courriel coach@jbrunet.com copiée.',
    ctaDossier: 'IMPRIMER DOSSIER',
    socialsHeading: 'RÉSEAUX',
    recordsHeading: 'LIENS & OUTILS',
    fisBioLabel: 'FICHE FIS · ID 256564 →',
    hubLabel: 'SALLE DE CHRONO →',
    calcLabel: 'CALCULATEUR POINTS FIS →',
    guideLabel: 'GUIDE POINTS FIS 2026/27 →',
    interestLabel: 'COACHING & LABO →',
    printFooterLeft: 'DOSSIER VÉRIFIÉ · HTTPS://WWW.JBRUNET.COM/FR/PARTENAIRES',
    printFooterRight:
      'CODE FIS 6100596 · ID COMPÉTITEUR 256564 · FIS-SKI.COM',
  },
} as const;

interface PartnersViewProps {
  routeLocale?: Locale;
}

export function PartnersView({ routeLocale = 'en' }: PartnersViewProps = {}) {
  const locale: Locale = routeLocale;
  const t = PARTNERS_COPY[locale];

  return (
    <div className="finish-container">
      <header className="finish-header">
        <div className="finish-header-row">
          <div className="finish-header-copy">
            <p className="hub-page-tag">{t.tag}</p>{' '}
            <h1 className="finish-title">{t.title}</h1>{' '}
            <p className="finish-lead">{t.lead}</p>
          </div>{' '}
          <PartnersPrintButton label={t.ctaDossier} />
        </div>
      </header>

      <section className="finish-focal-strip" aria-label={t.statsHeading}>
        <div className="finish-focal-anchor">
          <span className="hub-field-label">{t.focalLeftLabel}</span>{' '}
          <span className="finish-focal-num tabular-nums">{t.focalLeftVal}</span>{' '}
          <span className="finish-focal-sub">{t.focalLeftSub}</span>
        </div>{' '}
        <div className="finish-focal-anchor is-secondary">
          <span className="hub-field-label">{t.focalRightLabel}</span>{' '}
          <span className="finish-focal-num is-ink tabular-nums">
            {t.focalRightVal}
          </span>{' '}
          <span className="finish-focal-sub">{t.focalRightSub}</span>
        </div>
      </section>

      <section className="finish-grid" aria-label={t.contactHeading}>
        <div className="finish-stats-col">
          <h2 className="hub-subhead">{t.statsHeading}</h2>
          <dl className="finish-dl">
            {t.stats.map((row) => (
              <div key={row.label} className="finish-dl-row">
                <dt className="hub-field-label">{row.label}</dt>{' '}
                <dd className="hub-mono">{row.value}</dd>{' '}
              </div>
            ))}
          </dl>

          <div className="finish-channels">
            <p className="hub-field-label">{t.recordsHeading}</p>{' '}
            <a
              href="https://www.fis-ski.com/DB/general/athlete-biography.html?sectorcode=AL&competitorid=256564"
              target="_blank"
              rel="noopener noreferrer"
              className="finish-channel-link"
            >
              {t.fisBioLabel}
            </a>{' '}
            <Link
              href={locale === 'fr' ? '/fr/chrono' : '/hub'}
              className="finish-channel-link"
            >
              {t.hubLabel}
            </Link>{' '}
            <Link
              href={
                locale === 'fr'
                  ? '/calculateur-points-fis'
                  : '/fis-points-calculator'
              }
              className="finish-channel-link"
            >
              {t.calcLabel}
            </Link>{' '}
            <Link
              href={
                locale === 'fr'
                  ? '/fr/guides/points-fis-2026-27'
                  : '/guides/fis-points-2026-27'
              }
              className="finish-channel-link"
            >
              {t.guideLabel}
            </Link>{' '}
            <Link
              href={locale === 'fr' ? '/fr/coaching' : '/coaching'}
              className="finish-channel-link"
            >
              {t.interestLabel}
            </Link>
          </div>
        </div>

        <aside className="finish-inquiry-col">
          <h2 className="hub-subhead">{t.contactHeading}</h2>
          <p className="finish-body">{t.contactBody}</p>

          <div className="partners-email-plate">
            <span className="hub-field-label">{t.emailLabel}</span>{' '}
            <span className="partners-email-address">{CONTACT_EMAIL}</span>
          </div>

          <div className="finish-actions">
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="hub-btn hub-btn-accent"
            >
              {t.ctaEmail}
            </a>{' '}
            <PartnersCopyEmailButton
              copyLabel={t.ctaCopy}
              copiedLabel={t.ctaCopied}
              copiedAnnounce={t.copiedAnnounce}
            />
          </div>

          <div className="finish-channels partners-socials-section">
            <p className="hub-field-label">{t.socialsHeading}</p>{' '}
            {SOCIAL_CHANNELS.map((s) => (
              <span key={s.id}>
                <a
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="finish-channel-link"
                >
                  {s.platform} · {s.handle} →
                </a>{' '}
              </span>
            ))}
          </div>
        </aside>
      </section>

      <div className="partners-print-footer">
        <span>{t.printFooterLeft}</span>
        <span>{t.printFooterRight}</span>
      </div>
    </div>
  );
}
