import Link from 'next/link';
import { LEGAL_FOOTER_COPY } from '@/data/legalData';
import type { Locale } from '@/home/data/runStore';
import { FOOTER_EDITORIAL_NAV } from './homeEditorialData';

interface SiteLegalFooterProps {
  routeLocale?: Locale;
  isToolRoute?: boolean;
}

export function SiteLegalFooter({
  routeLocale = 'en',
  isToolRoute = false,
}: SiteLegalFooterProps) {
  const copy = LEGAL_FOOTER_COPY[routeLocale];
  const editorialNav = FOOTER_EDITORIAL_NAV[routeLocale];

  return (
    <footer
      className={`site-legal-footer ${isToolRoute ? 'is-tool-route' : 'is-monograph-footer'}`}
      data-site-legal-footer="true"
      aria-label={copy.ariaLabel}
    >
      <div className="site-legal-footer-inner">
        {!isToolRoute && (
          <div className="footer-monograph-masthead">
            <span className="footer-masthead-wordmark" translate="no">
              {editorialNav.brandLine}
            </span>
            <span className="footer-masthead-meta tabular-nums">
              {editorialNav.subLine}
            </span>
          </div>
        )}

        <div
          className={`site-legal-top-grid ${
            isToolRoute ? '' : 'has-route-col'
          }`}
        >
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
          {!isToolRoute && (
            <nav
              className="footer-platform-nav"
              aria-label={editorialNav.routesHeading}
            >
              <span className="footer-col-label">
                {editorialNav.routesHeading}
              </span>
              <ul className="footer-platform-list">
                {editorialNav.links.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      prefetch={false}
                      className="footer-platform-link"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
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
