'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRunStore } from '@/data/runStore';
import { CONTACT_EMAIL, SOCIAL_CHANNELS } from '@/data/shopData';

const PARTNERS_COPY = {
  en: {
    tag: 'FINISH AREA / CONTACT & PARTNERS',
    title: 'PARTNERS',
    lead: 'Head Coach, U18 FIS Men (eight first-year athletes, 2026–27) at Club de Ski Mont Garceau. Former Équipe du Québec GS specialist.',
    focalLeftLabel: 'BEST GS RACE',
    focalLeftVal: '34.95',
    focalLeftSub: '12th Mont Sainte-Anne · Apr 11, 2026',
    focalRightLabel: 'PEAK WORLD RANK',
    focalRightVal: '#459',
    focalRightSub: 'GS · 2024/25 List 6 (Lists 5–13 Top 500)',
    statsHeading: 'VERIFIED CAREER RECORD',
    stats: [
      { label: 'FIS CODE / ID', value: '6100596 / 256564' },
      { label: 'PROVINCIAL TITLE', value: '#1 U18 SUPER SERIES (2021–22)' },
      { label: 'FIS TOTALS', value: '147 ENTRIES · 96 FIN (65%) · 6 PODIUMS' },
      { label: 'CLUB', value: 'CLUB DE SKI MONT GARCEAU, QC' },
    ],
    contactHeading: 'DIRECT CONTACT (EMAIL)',
    contactBody:
      'Coaching questions, club collaborations, equipment partnerships, and media inquiries go directly by email. No contact forms or personal data are collected on this site.',
    emailLabel: 'COACH EMAIL',
    ctaEmail: 'CONTACT · COACH@JBRUNET.COM →',
    ctaCopy: 'COPY EMAIL',
    ctaCopied: 'COPIED ✓',
    ctaDossier: 'PRINT 1-PAGE DOSSIER',
    socialsHeading: 'SOCIALS',
    recordsHeading: 'VERIFIED RECORD & TOOLS',
    fisBioLabel: 'OFFICIAL FIS BIO · ID 256564 →',
    hubLabel: 'LIVE FIS TIMING ROOM →',
    interestLabel: 'COACHING INTEREST VOTE →',
  },
  fr: {
    tag: 'AIRE D’ARRIVÉE / CONTACT & PARTENAIRES',
    title: 'PARTENAIRES',
    lead: 'Entraîneur-chef U18 FIS masculin (huit coureurs de première année, 2026–27) au Club de Ski Mont Garceau. Ancien spécialiste de GS d’Équipe du Québec.',
    focalLeftLabel: 'RECORD GS COURSE',
    focalLeftVal: '34.95',
    focalLeftSub: '12e Mont Sainte-Anne · 11 avr 2026',
    focalRightLabel: 'SOMMET MONDIAL',
    focalRightVal: '#459',
    focalRightSub: 'GS · 2024/25 Liste 6 (Listes 5–13 Top 500)',
    statsHeading: 'DOSSIER DE CARRIÈRE VÉRIFIÉ',
    stats: [
      { label: 'CODE FIS / ID', value: '6100596 / 256564' },
      { label: 'TITRE PROVINCIAL', value: '#1 U18 SUPER SÉRIE (2021–22)' },
      { label: 'BILAN FIS', value: '147 INSCRIPTIONS · 96 FIN (65 %) · 6 PODIUMS' },
      { label: 'CLUB', value: 'CLUB DE SKI MONT GARCEAU, QC' },
    ],
    contactHeading: 'CONTACT DIRECT (COURRIEL)',
    contactBody:
      'Coaching, collaborations de clubs, partenariats d’équipement et demandes médias passent directement par courriel. Aucun formulaire ni donnée personnelle n’est collecté sur ce site.',
    emailLabel: 'COURRIEL COACH',
    ctaEmail: 'CONTACT · COACH@JBRUNET.COM →',
    ctaCopy: 'COPIER LE COURRIEL',
    ctaCopied: 'COPIÉ ✓',
    ctaDossier: 'IMPRIMER DOSSIER 1 PAGE',
    socialsHeading: 'RÉSEAUX SOCIAUX',
    recordsHeading: 'DOSSIER VÉRIFIÉ & OUTILS',
    fisBioLabel: 'FICHE FIS OFFICIELLE · ID 256564 →',
    hubLabel: 'SALLE DE CHRONO FIS EN DIRECT →',
    interestLabel: 'SONDAGE D’INTÉRÊT COACHING →',
  },
} as const;

export function PartnersView() {
  const locale = useRunStore((s) => s.locale);
  const t = PARTNERS_COPY[locale];
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard restriction
    }
  };

  return (
    <div className="finish-container">
      <header className="finish-header">
        <div className="finish-header-row">
          <div className="finish-header-copy">
            <span className="hub-page-tag">{t.tag}</span>
            <h1 className="finish-title">{t.title}</h1>
            <p className="finish-lead">{t.lead}</p>
          </div>
          <button
            type="button"
            className="hub-btn hub-btn-secondary finish-print-btn"
            onClick={() => window.print()}
          >
            {t.ctaDossier}
          </button>
        </div>
      </header>

      <section className="finish-focal-strip" aria-label={t.statsHeading}>
        <div className="finish-focal-anchor">
          <span className="hub-field-label">{t.focalLeftLabel}</span>
          <span className="finish-focal-num tabular-nums">{t.focalLeftVal}</span>
          <span className="finish-focal-sub">{t.focalLeftSub}</span>
        </div>
        <div className="finish-focal-anchor is-secondary">
          <span className="hub-field-label">{t.focalRightLabel}</span>
          <span className="finish-focal-num is-ink tabular-nums">
            {t.focalRightVal}
          </span>
          <span className="finish-focal-sub">{t.focalRightSub}</span>
        </div>
      </section>

      <section className="finish-grid" aria-label={t.contactHeading}>
        <div className="finish-stats-col">
          <h2 className="hub-subhead">{t.statsHeading}</h2>
          <dl className="finish-dl">
            {t.stats.map((row) => (
              <div key={row.label} className="finish-dl-row">
                <dt className="hub-field-label">{row.label}</dt>
                <dd className="hub-mono">{row.value}</dd>
              </div>
            ))}
          </dl>

          <div className="finish-channels">
            <span className="hub-field-label">{t.recordsHeading}</span>
            <a
              href="https://www.fis-ski.com/DB/general/athlete-biography.html?sectorcode=AL&competitorid=256564"
              target="_blank"
              rel="noopener noreferrer"
              className="finish-channel-link"
            >
              {t.fisBioLabel}
            </a>
            <Link href="/hub" className="finish-channel-link">
              {t.hubLabel}
            </Link>
            <Link href="/shop" className="finish-channel-link">
              {t.interestLabel}
            </Link>
          </div>
        </div>

        <aside className="finish-inquiry-col">
          <h2 className="hub-subhead">{t.contactHeading}</h2>
          <p className="finish-body">{t.contactBody}</p>

          <div className="partners-email-plate">
            <span className="hub-field-label">{t.emailLabel}</span>
            <span className="partners-email-address">{CONTACT_EMAIL}</span>
          </div>

          <div className="finish-actions">
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="hub-btn hub-btn-accent"
            >
              {t.ctaEmail}
            </a>
            <button
              type="button"
              className="hub-btn hub-btn-secondary"
              onClick={() => void handleCopy()}
            >
              {copied ? t.ctaCopied : t.ctaCopy}
            </button>
          </div>

          <div className="finish-channels partners-socials-section">
            <span className="hub-field-label">{t.socialsHeading}</span>
            {SOCIAL_CHANNELS.map((s) => (
              <a
                key={s.id}
                href={s.href}
                target="_blank"
                rel="noopener noreferrer"
                className="finish-channel-link"
              >
                {s.platform} · {s.handle} →
              </a>
            ))}
          </div>
        </aside>
      </section>
    </div>
  );
}
