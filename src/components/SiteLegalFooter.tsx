import Link from 'next/link';
import { LEGAL_FOOTER_COPY } from '@/data/legalData';
import type { Locale } from '@/data/runStore';

interface SiteLegalFooterProps {
  routeLocale?: Locale;
  isToolRoute?: boolean;
}

export function SiteLegalFooter({
  routeLocale = 'en',
  isToolRoute = false,
}: SiteLegalFooterProps) {
  const copy = LEGAL_FOOTER_COPY[routeLocale];

  return (
    <footer
      className={`site-legal-footer ${isToolRoute ? 'is-tool-route' : ''}`}
      data-site-legal-footer="true"
      aria-label={copy.ariaLabel}
    >
      <div className="site-legal-footer-inner">
        <div className="site-legal-top-grid">
          <div className="site-legal-disclaimer">
            <span className="site-legal-badge">{copy.disclaimerBadge}</span>
            <p className="site-legal-text">{copy.disclaimerText}</p>
          </div>
          <div className="site-legal-officer">
            <span className="site-legal-officer-label">{copy.officerLabel}</span>
            <a href={`mailto:${copy.email}`} className="site-legal-link is-email">
              {copy.email}
            </a>
          </div>
        </div>

        <div className="site-legal-bar">
          <nav className="site-legal-links" aria-label={copy.ariaLabel}>
            <Link href={copy.privacyHref} prefetch={false} className="site-legal-link">
              {copy.privacyLabel}
            </Link>{' '}
            <span className="site-legal-sep" aria-hidden="true">
              /
            </span>{' '}
            <Link href={copy.termsHref} prefetch={false} className="site-legal-link">
              {copy.termsLabel}
            </Link>{' '}
            <span className="site-legal-sep" aria-hidden="true">
              /
            </span>{' '}
            <a
              href={copy.fisOfficialUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="site-legal-link"
            >
              fis-ski.com ↗
            </a>
          </nav>
          <span className="site-legal-stamp tabular-nums" translate="no">
            JBRUNET.COM · FIS 6100596
          </span>
        </div>
      </div>
    </footer>
  );
}
