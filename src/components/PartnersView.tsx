'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRunStore } from '@/data/runStore';

type InquiryRole = 'SPONSOR' | 'CLUB' | 'ATHLETE' | 'MEDIA';

const CONTACT_EMAIL = 'julian@jbrunet.com';

const PARTNERS_COPY = {
  en: {
    tag: 'FINISH AREA / PARTNERS & COACHING',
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
    inquiryHeading: 'DIRECT INQUIRY',
    inquiryBody:
      'Equipment partnerships, U18/U21 coaching mandates, club hardware fabrication, and alpine timing/video collaborations.',
    roleLabel: 'INQUIRY TYPE',
    roles: [
      { id: 'SPONSOR' as InquiryRole, label: 'SPONSOR / BRAND' },
      { id: 'CLUB' as InquiryRole, label: 'SKI CLUB' },
      { id: 'ATHLETE' as InquiryRole, label: 'ATHLETE / PARENT' },
      { id: 'MEDIA' as InquiryRole, label: 'MEDIA' },
    ],
    nameLabel: 'YOUR NAME / ORGANIZATION',
    emailLabel: 'REPLY EMAIL',
    messageLabel: 'PROJECT OR MANDATE DETAILS',
    messagePlaceholder: 'Share timeline, goals, discipline, or partnership scope...',
    ctaInquiry: 'PREPARE INQUIRY / CONTACT →',
    ctaDirectMail: 'SEND VIA EMAIL CLIENT →',
    ctaCopyBrief: 'COPY INQUIRY BRIEF',
    ctaCopied: 'COPIED ✓',
    ctaReset: 'EDIT MESSAGE',
    ctaDossier: 'PRINT 1-PAGE DOSSIER',
    readyTitle: 'INQUIRY BRIEF READY',
    readySub:
      'Dispatch directly via email or copy the structured brief below for immediate response.',
    channelsHeading: 'VERIFIED CHANNELS & ECOSYSTEM',
    fisBioLabel: 'OFFICIAL FIS BIO · ID 256564 →',
    hubLabel: 'LIVE FIS TIMING ROOM →',
    shopLabel: 'ALPINE LAB & COACHING PACKAGES →',
    githubLabel: 'GITHUB · JHBRUNET →',
  },
  fr: {
    tag: 'AIRE D’ARRIVÉE / PARTENAIRES & COACHING',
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
    inquiryHeading: 'CONTACT DIRECT',
    inquiryBody:
      'Partenariats d’équipement, mandats d’entraînement U18/U21, fabrication d’outillage club et collaborations de chronométrage alpin.',
    roleLabel: 'TYPE DE DEMANDE',
    roles: [
      { id: 'SPONSOR' as InquiryRole, label: 'COMMANDITAIRE' },
      { id: 'CLUB' as InquiryRole, label: 'CLUB DE SKI' },
      { id: 'ATHLETE' as InquiryRole, label: 'ATHLÈTE / PARENT' },
      { id: 'MEDIA' as InquiryRole, label: 'MÉDIA' },
    ],
    nameLabel: 'NOM / ORGANISATION',
    emailLabel: 'COURRIEL DE RÉPONSE',
    messageLabel: 'DÉTAILS DU PROJET OU MANDAT',
    messagePlaceholder: 'Précisez l’échéancier, la discipline ou la portée du partenariat...',
    ctaInquiry: 'PRÉPARER LE CONTACT →',
    ctaDirectMail: 'OUVRIR DANS MON COURRIEL →',
    ctaCopyBrief: 'COPIER LE MESSAGE',
    ctaCopied: 'COPIÉ ✓',
    ctaReset: 'MODIFIER',
    ctaDossier: 'IMPRIMER DOSSIER 1 PAGE',
    readyTitle: 'MESSAGE PRÊT À ENVOYER',
    readySub:
      'Envoyez directement par courriel ou copiez le résumé structuré ci-dessous.',
    channelsHeading: 'CANAUX VÉRIFIÉS & ÉCOSYSTÈME',
    fisBioLabel: 'FICHE FIS OFFICIELLE · ID 256564 →',
    hubLabel: 'SALLE DE CHRONO FIS EN DIRECT →',
    shopLabel: 'LABO ALPIN & FORFAITS COACHING →',
    githubLabel: 'GITHUB · JHBRUNET →',
  },
} as const;

export function PartnersView() {
  const locale = useRunStore((s) => s.locale);
  const t = PARTNERS_COPY[locale];

  const [role, setRole] = useState<InquiryRole>('SPONSOR');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [copied, setCopied] = useState(false);

  const briefText = useMemo(() => {
    return [
      `JBRUNET.COM INQUIRY [${role}]`,
      `From: ${name.trim() || '—'}`,
      `Email: ${email.trim() || '—'}`,
      `Message:`,
      message.trim() || '—',
    ].join('\n');
  }, [role, name, email, message]);

  const mailtoHref = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
    `[${role}] Inquiry for Julian Brunet — ${name.trim() || 'jbrunet.com'}`
  )}&body=${encodeURIComponent(briefText)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(briefText);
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

      <section className="finish-grid" aria-label={t.inquiryHeading}>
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
            <span className="hub-field-label">{t.channelsHeading}</span>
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
              {t.shopLabel}
            </Link>
            <a
              href="https://github.com/jhbrunet"
              target="_blank"
              rel="noopener noreferrer"
              className="finish-channel-link"
            >
              {t.githubLabel}
            </a>
          </div>
        </div>

        <aside className="finish-inquiry-col">
          <h2 className="hub-subhead">{t.inquiryHeading}</h2>
          <p className="finish-body">{t.inquiryBody}</p>

          {!submitted ? (
            <form
              className="partners-inquiry-form"
              onSubmit={(e) => {
                e.preventDefault();
                setSubmitted(true);
              }}
            >
              <div className="hub-field">
                <span className="hub-field-label">{t.roleLabel}</span>
                <div className="partners-role-grid" role="group" aria-label={t.roleLabel}>
                  {t.roles.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      className={`shop-variant-btn ${role === r.id ? 'is-active' : ''}`}
                      aria-pressed={role === r.id}
                      onClick={() => setRole(r.id)}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="hub-field">
                <label htmlFor="partner-name" className="hub-field-label">
                  {t.nameLabel}
                </label>
                <input
                  id="partner-name"
                  type="text"
                  required
                  className="hub-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="hub-field">
                <label htmlFor="partner-email" className="hub-field-label">
                  {t.emailLabel}
                </label>
                <input
                  id="partner-email"
                  type="email"
                  required
                  className="hub-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="hub-field">
                <label htmlFor="partner-msg" className="hub-field-label">
                  {t.messageLabel}
                </label>
                <textarea
                  id="partner-msg"
                  rows={4}
                  required
                  className="hub-input shop-textarea"
                  placeholder={t.messagePlaceholder}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                />
              </div>

              <div className="finish-actions">
                <button type="submit" className="hub-btn hub-btn-accent">
                  {t.ctaInquiry}
                </button>
                <a href={mailtoHref} className="hub-btn hub-btn-secondary">
                  {CONTACT_EMAIL}
                </a>
              </div>
            </form>
          ) : (
            <div className="partners-submitted-card">
              <div className="hub-card-title">{t.readyTitle}</div>
              <p className="finish-body">{t.readySub}</p>
              <pre className="shop-order-preview">{briefText}</pre>
              <div className="finish-actions">
                <a href={mailtoHref} className="hub-btn hub-btn-accent">
                  {t.ctaDirectMail}
                </a>
                <button
                  type="button"
                  className="hub-btn hub-btn-secondary"
                  onClick={() => void handleCopy()}
                >
                  {copied ? t.ctaCopied : t.ctaCopyBrief}
                </button>
                <button
                  type="button"
                  className="hub-btn hub-btn-secondary"
                  onClick={() => setSubmitted(false)}
                >
                  {t.ctaReset}
                </button>
              </div>
            </div>
          )}
        </aside>
      </section>
    </div>
  );
}
