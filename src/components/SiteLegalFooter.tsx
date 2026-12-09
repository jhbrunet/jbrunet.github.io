'use client';

import Link from 'next/link';
import { LEGAL_FOOTER_COPY } from '@/data/legalData';
import { useRunStore, type Locale } from '@/data/runStore';

interface SiteLegalFooterProps {
  routeLocale?: Locale;
  isToolRoute?: boolean;
}

export function SiteLegalFooter({
  routeLocale,
  isToolRoute = false,
}: SiteLegalFooterProps) {
  const storeLocale = useRunStore((s) => s.locale);
  const locale: Locale = routeLocale ?? storeLocale;
  const copy = LEGAL_FOOTER_COPY[locale];

  return (
    <footer
      className={`site-legal-footer ${isToolRoute ? 'is-tool-route' : ''}`}
      aria-label={copy.ariaLabel}
    >
      <div className="site-legal-footer-inner">
        <div className="site-legal-disclaimer">
          <span className="site-legal-badge">{copy.disclaimerBadge}</span>{' '}
          <p className="site-legal-text">{copy.disclaimerText}</p>
        </div>

        <div className="site-legal-bar">
          <nav className="site-legal-links" aria-label={copy.ariaLabel}>
            <Link href={copy.privacyHref} className="site-legal-link">
              {copy.privacyLabel}
            </Link>
            <span className="site-legal-sep" aria-hidden="true">
              ·
            </span>
            <Link href={copy.termsHref} className="site-legal-link">
              {copy.termsLabel}
            </Link>
            <span className="site-legal-sep" aria-hidden="true">
              ·
            </span>
            <a
              href={copy.fisOfficialUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="site-legal-link"
            >
              fis-ski.com ↗
            </a>
          </nav>

          <div className="site-legal-officer">
            <span>{copy.officerLabel}</span>{' '}
            <span className="site-legal-sep" aria-hidden="true">
              ·
            </span>{' '}
            <a href={`mailto:${copy.email}`} className="site-legal-link is-email">
              {copy.email}
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
