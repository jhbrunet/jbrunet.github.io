import Link from 'next/link';
import {
  LEGAL_EFFECTIVE_DATE,
  LEGAL_SUBPROCESSORS,
  PRIVACY_OFFICER,
  PRIVACY_POLICY_COPY,
  TERMS_COPY,
} from '@/data/legalData';
import type { Locale } from '@/data/runStore';

interface LegalDocumentViewProps {
  kind: 'privacy' | 'terms';
  locale: Locale;
}

export function LegalDocumentView({ kind, locale }: LegalDocumentViewProps) {
  const isPrivacy = kind === 'privacy';
  const doc = isPrivacy ? PRIVACY_POLICY_COPY[locale] : TERMS_COPY[locale];
  const updatedPrefix = locale === 'fr' ? 'DERNIÈRE MISE À JOUR' : 'EFFECTIVE DATE';
  const homeLabel = locale === 'fr' ? '← RETOUR À L’ACCUEIL' : '← BACK TO HOME';

  return (
    <article className="legal-doc-container" aria-labelledby="legal-doc-title">
      <header className="legal-doc-header">
        <div className="legal-doc-meta-row">
          <p className="hub-page-tag">{doc.pageTag}</p>{' '}
          <div className="legal-doc-actions">
            <Link
              href={doc.switchHref}
              hrefLang={locale === 'en' ? 'fr-CA' : 'en-CA'}
              className="fis-calc-locale-link"
            >
              {doc.switchLabel}
            </Link>{' '}
            <Link href={doc.siblingHref} className="fis-calc-locale-link">
              {doc.siblingLabel}
            </Link>
          </div>
        </div>

        <h1 id="legal-doc-title" className="legal-doc-title">
          {doc.h1}
        </h1>
        <p className="legal-doc-lead">{doc.lead}</p>
        <p className="legal-doc-updated tabular-nums">
          {locale === 'fr'
            ? `${updatedPrefix}\u00a0: ${LEGAL_EFFECTIVE_DATE.fr}`
            : `${updatedPrefix}: ${LEGAL_EFFECTIVE_DATE.en}`}
        </p>
      </header>

      {isPrivacy && (
        <section
          className="legal-officer-card"
          aria-label={PRIVACY_POLICY_COPY[locale].officerHeading}
        >
          <p className="hub-field-label">
            {PRIVACY_POLICY_COPY[locale].officerHeading}
          </p>{' '}
          <dl className="legal-officer-dl">
            <div className="legal-officer-row">
              <dt>{locale === 'fr' ? 'NOM' : 'NAME'}</dt>{' '}
              <dd>{PRIVACY_OFFICER.name}</dd>{' '}
            </div>
            <div className="legal-officer-row">
              <dt>{locale === 'fr' ? 'TITRE' : 'TITLE'}</dt>{' '}
              <dd>{PRIVACY_OFFICER.title[locale]}</dd>{' '}
            </div>
            <div className="legal-officer-row">
              <dt>{locale === 'fr' ? 'STATUT' : 'STATUS'}</dt>{' '}
              <dd>{PRIVACY_OFFICER.status[locale]}</dd>{' '}
            </div>
            <div className="legal-officer-row">
              <dt>{locale === 'fr' ? 'LIEU' : 'LOCATION'}</dt>{' '}
              <dd>{PRIVACY_OFFICER.location[locale]}</dd>{' '}
            </div>
            <div className="legal-officer-row">
              <dt>{locale === 'fr' ? 'COURRIEL' : 'EMAIL'}</dt>{' '}
              <dd>
                <a
                  href={`mailto:${PRIVACY_OFFICER.email}`}
                  className="legal-inline-link"
                >
                  {PRIVACY_OFFICER.email}
                </a>
              </dd>
            </div>
          </dl>
        </section>
      )}

      <div className="legal-doc-sections">
        {doc.sections.map((section) => (
          <section
            key={section.id}
            id={section.id}
            className="legal-doc-section"
          >
            <h2 className="legal-doc-h2">{section.heading}</h2>
            {section.paragraphs.map((para) => (
              <p key={para} className="legal-doc-body">
                {para}
              </p>
            ))}
            {section.bullets && section.bullets.length > 0 && (
              <ul className="legal-doc-list">
                {section.bullets.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
          </section>
        ))}

        {isPrivacy && (
          <section
            id="subprocessors"
            className="legal-doc-section"
            aria-label={PRIVACY_POLICY_COPY[locale].subprocessorsHeading}
          >
            <h2 className="legal-doc-h2">
              {PRIVACY_POLICY_COPY[locale].subprocessorsHeading}
            </h2>
            <div className="fis-guide-table-wrap">
              <table className="fis-guide-table legal-table">
                <thead>
                  <tr>
                    {PRIVACY_POLICY_COPY[locale].subprocessorCols.map((col) => (
                      <th key={col} scope="col">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {LEGAL_SUBPROCESSORS.map((row) => (
                    <tr key={row.provider}>
                      <td className="is-code">{row.provider}</td>
                      <td>{row.purpose[locale]}</td>
                      <td>{row.dataHandled[locale]}</td>
                      <td>{row.region[locale]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>

      <nav className="legal-doc-back-nav" aria-label={homeLabel}>
        <Link href={locale === 'fr' ? '/fr' : '/'} className="fis-guide-link">
          {homeLabel}
        </Link>{' '}
        <Link href={doc.siblingHref} className="fis-guide-link">
          {doc.siblingLabel}
        </Link>
      </nav>
    </article>
  );
}
