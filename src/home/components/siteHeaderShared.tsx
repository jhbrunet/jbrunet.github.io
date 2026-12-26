import Link from 'next/link';
import { BrandLogoMark } from '@/components/BrandLogoMark';
import { COURSE_NAV_ITEMS, HERO_COPY, type NavGateItem } from '@/home/data/siteChromeData';
import type { Locale } from '@/home/data/runStore';

export function inferLocaleFromPath(
  pathname: string,
  routeLocale?: Locale
): Locale | undefined {
  if (routeLocale) return routeLocale;
  if (
    pathname === '/fr' ||
    pathname.startsWith('/fr/') ||
    pathname.startsWith('/calculateur-points-fis') ||
    pathname.startsWith('/confidentialite') ||
    pathname.startsWith('/conditions')
  ) {
    return 'fr';
  }
  if (
    pathname === '/' ||
    pathname.startsWith('/hub') ||
    pathname.startsWith('/coaching') ||
    pathname.startsWith('/partners') ||
    pathname.startsWith('/fis-points-calculator') ||
    pathname.startsWith('/privacy') ||
    pathname.startsWith('/terms') ||
    pathname.startsWith('/shop') ||
    pathname.startsWith('/guides')
  ) {
    return 'en';
  }
  return undefined;
}

export function resolveNavHref(item: NavGateItem, locale: Locale): string {
  if (locale === 'fr') {
    if (item.gate === 'COURSE') return '/fr';
    if (item.gate === 'TIMING') return '/fr/chrono';
    if (item.gate === 'CALC') return '/calculateur-points-fis';
    if (item.gate === 'LAB') return '/fr/coaching';
    if (item.gate === 'FINISH') return '/fr/partenaires';
  } else {
    if (item.gate === 'COURSE') return '/';
    if (item.gate === 'TIMING') return '/hub';
    if (item.gate === 'CALC') return '/fis-points-calculator';
    if (item.gate === 'LAB') return '/coaching';
    if (item.gate === 'FINISH') return '/partners';
  }
  return item.href;
}

export function getAlternateLocaleHref(
  pathname: string,
  currentLocale: Locale
): string {
  const cleanPath = pathname.split('?')[0] || '/';
  const routePairs: Array<[string, string]> = [
    ['/fis-points-calculator', '/calculateur-points-fis'],
    ['/privacy', '/fr/confidentialite'],
    ['/terms', '/fr/conditions'],
    ['/hub', '/fr/chrono'],
    ['/coaching', '/fr/coaching'],
    ['/shop', '/fr/coaching'],
    ['/partners', '/fr/partenaires'],
    ['/guides/fis-points-2026-27', '/fr/guides/points-fis-2026-27'],
  ];

  for (const [enPath, frPath] of routePairs) {
    if (cleanPath === enPath || cleanPath.startsWith(`${enPath}/`)) {
      return frPath;
    }
    if (cleanPath === frPath || cleanPath.startsWith(`${frPath}/`)) {
      return enPath === '/shop' ? '/coaching' : enPath;
    }
  }
  if (cleanPath === '/confidentialite') return '/privacy';
  if (cleanPath === '/conditions') return '/terms';
  if (cleanPath === '/') return '/fr';
  if (cleanPath === '/fr') return '/';

  return currentLocale === 'en' ? '/fr' : '/';
}

export function isNavItemActive(
  item: NavGateItem,
  pathname: string
): boolean {
  if (item.gate === 'COURSE') {
    return pathname === '/' || pathname === '/fr';
  }
  if (item.gate === 'TIMING') {
    return pathname.startsWith('/hub') || pathname.startsWith('/fr/chrono');
  }
  if (item.gate === 'CALC') {
    return (
      pathname.startsWith('/fis-points-calculator') ||
      pathname.startsWith('/calculateur-points-fis')
    );
  }
  if (item.gate === 'LAB') {
    return (
      pathname.startsWith('/coaching') ||
      pathname.startsWith('/fr/coaching') ||
      pathname.startsWith('/shop')
    );
  }
  if (item.gate === 'FINISH') {
    return (
      pathname.startsWith('/partners') || pathname.startsWith('/fr/partenaires')
    );
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function SiteHeaderStaticBar({
  routeLocale = 'en',
  currentPath,
}: {
  routeLocale?: Locale;
  currentPath?: string;
}) {
  const copy = HERO_COPY[routeLocale];
  const homeHref = routeLocale === 'fr' ? '/fr' : '/';
  const fallbackPath = currentPath ?? homeHref;
  const altHref = getAlternateLocaleHref(fallbackPath, routeLocale);
  const altLang = routeLocale === 'en' ? 'fr-CA' : 'en-CA';
  const isHome = fallbackPath === '/' || fallbackPath === '/fr';

  return (
    <header className="site-header vt-site-header" aria-label={copy.topbarAria}>
      <div className="site-header-inner">
        <div className="site-header-left">
          <Link
            href={homeHref}
            prefetch={false}
            className="site-header-brand"
            aria-label={`JBRUNET.COM — ${copy.homeAria}`}
          >
            <BrandLogoMark variant="nav" />{' '}
            <span className="site-header-domain" translate="no">
              JBRUNET.COM
            </span>
          </Link>
        </div>{' '}
        <nav className="site-header-nav" aria-label={copy.railNavAria}>
          <ul className="site-header-nav-list">
            {COURSE_NAV_ITEMS.map((item) => {
              const resolvedHref = resolveNavHref(item, routeLocale);
              const isActive = currentPath
                ? isNavItemActive(item, currentPath)
                : false;
              return (
                <li key={item.gate} className="site-header-nav-item">
                  <Link
                    href={resolvedHref}
                    prefetch={false}
                    aria-current={isActive ? 'page' : undefined}
                    className={`site-header-link ${isActive ? 'is-active' : ''}`}
                  >
                    {item.label[routeLocale]}
                  </Link>{' '}
                </li>
              );
            })}
          </ul>
        </nav>{' '}
        <div className="site-header-controls">
          {isHome && (
            <>
              <span
                className="topbar-clock run-clock tabular-nums"
                aria-label={copy.runTimeLabel}
                aria-live="off"
              >
                00:00.00
              </span>{' '}
            </>
          )}
          <button
            type="button"
            className="site-header-theme-btn"
            data-theme-toggle="true"
            aria-pressed={false}
            aria-label={copy.snowModeAria}
            title={copy.snowModeAria}
          >
            <svg
              className="topbar-theme-icon"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
            >
              <rect
                x="5.5"
                y="5.5"
                width="5"
                height="5"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <path
                d="M8 1.5V3.5M8 12.5V14.5M1.5 8H3.5M12.5 8H14.5M3.4 3.4L4.8 4.8M11.2 11.2L12.6 12.6M12.6 3.4L11.2 4.8M4.8 11.2L3.4 12.6"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="square"
              />
            </svg>{' '}
            <span className="site-header-theme-label">{copy.snowModeLabel}</span>
          </button>{' '}
          <Link
            href={altHref}
            prefetch={false}
            hrefLang={altLang}
            className="site-header-lang-link"
            aria-label={
              routeLocale === 'en'
                ? 'FR — Passer en français'
                : 'EN — Switch to English'
            }
          >
            {routeLocale === 'en' ? 'FR' : 'EN'}
          </Link>{' '}
          <button
            type="button"
            className="site-header-menu-btn menu-toggle"
            aria-expanded={false}
            aria-label={
              routeLocale === 'en'
                ? 'MENU — Open navigation menu'
                : 'MENU — Ouvrir le menu de navigation'
            }
          >
            <span aria-hidden="true">≡</span>{' '}
            <span className="site-header-menu-label">{copy.menuLabel}</span>
          </button>
        </div>
      </div>

      {isHome && (
        <div className="topbar-progress-track" aria-hidden="true">
          <span className="topbar-progress-fill" />
        </div>
      )}
    </header>
  );
}
