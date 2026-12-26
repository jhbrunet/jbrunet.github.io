'use client';

import { startTransition, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BrandLogoMark } from '@/components/BrandLogoMark';
import {
  BIB_IDENTITY,
  COURSE_GATE_STATUSES,
  COURSE_NAV_ITEMS,
  HERO_COPY,
  RUN_EXPERIENCE_COPY,
} from '@/home/data/siteChromeData';
import {
  formatRunClock,
  getRunTelemetry,
  subscribeRunTelemetry,
  useRunStore,
  type Locale,
} from '@/home/data/runStore';
import { playSplitTick, playStartWand } from '@/lib/alpineAudio';
import { isCmdOrCtrlK } from '@/home/lib/keyboardGuards';
import {
  getAlternateLocaleHref,
  inferLocaleFromPath,
  isNavItemActive,
  resolveNavHref,
} from './siteHeaderShared';

export interface SiteHeaderClientProps {
  routeLocale?: Locale;
}

export function SiteHeaderClient({ routeLocale }: SiteHeaderClientProps) {
  const pathname = usePathname() || '/';
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const mobileClockRef = useRef<HTMLSpanElement | null>(null);
  const drawerClockRef = useRef<HTMLSpanElement | null>(null);
  const hasSyncedThemeRef = useRef(false);

  const inferredRouteLocale = inferLocaleFromPath(pathname, routeLocale);
  const storeLocale = useRunStore((s) => s.locale);
  const locale: Locale = inferredRouteLocale ?? storeLocale;

  const hubTheme = useRunStore((s) => s.hubTheme);
  const activeGate = useRunStore((s) => s.activeGate);
  const mobileNavOpen = useRunStore((s) => s.mobileNavOpen);
  const soundEnabled = useRunStore((s) => s.soundEnabled);
  const shortcutsEnabled = useRunStore((s) => s.shortcutsEnabled);

  const setLocale = useRunStore((s) => s.setLocale);
  const toggleHubTheme = useRunStore((s) => s.toggleHubTheme);
  const toggleSound = useRunStore((s) => s.toggleSound);
  const toggleShortcuts = useRunStore((s) => s.toggleShortcuts);
  const hydrateLocale = useRunStore((s) => s.hydrateLocale);
  const hydrateHubTheme = useRunStore((s) => s.hydrateHubTheme);
  const hydrateShortcuts = useRunStore((s) => s.hydrateShortcuts);
  const setMobileNavOpen = useRunStore((s) => s.setMobileNavOpen);
  const setMobileCurveOpen = useRunStore((s) => s.setMobileCurveOpen);

  const copy = HERO_COPY[locale];
  const runCopy = RUN_EXPERIENCE_COPY[locale];

  const isHome = pathname === '/' || pathname === '/fr';
  const isCalcRoute =
    pathname.startsWith('/fis-points-calculator') ||
    pathname.startsWith('/calculateur-points-fis');
  const isHub =
    pathname.startsWith('/hub') ||
    pathname.startsWith('/fr/chrono') ||
    isCalcRoute;
  const isSnowMode = hubTheme === 'snow';

  const homeHref = locale === 'fr' ? '/fr' : '/';
  const altHref = getAlternateLocaleHref(pathname, locale);
  const altLocale: Locale = locale === 'en' ? 'fr' : 'en';
  const altLang = altLocale === 'fr' ? 'fr-CA' : 'en-CA';

  useEffect(() => {
    if (document.documentElement.dataset.theme === 'snow') {
      hydrateHubTheme();
    }
  }, [hydrateHubTheme]);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      startTransition(() => {
        if (inferredRouteLocale) {
          if (useRunStore.getState().locale !== inferredRouteLocale) {
            setLocale(inferredRouteLocale);
          }
        } else {
          hydrateLocale();
        }
        hydrateHubTheme();
        hydrateShortcuts();
      });
    }, 1800);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    inferredRouteLocale,
    setLocale,
    hydrateLocale,
    hydrateHubTheme,
    hydrateShortcuts,
  ]);

  useEffect(() => {
    const nextLang = locale === 'fr' ? 'fr-CA' : 'en-CA';
    if (document.documentElement.lang !== nextLang) {
      document.documentElement.lang = nextLang;
    }
  }, [locale]);

  useEffect(() => {
    if (!hasSyncedThemeRef.current) {
      hasSyncedThemeRef.current = true;
      if (hubTheme === 'snow' && document.documentElement.dataset.theme !== 'snow') {
        document.documentElement.dataset.theme = 'snow';
      }
      return;
    }
    const isSnow = document.documentElement.dataset.theme === 'snow';
    if (hubTheme === 'snow') {
      if (!isSnow) {
        document.documentElement.dataset.theme = 'snow';
      }
    } else if (isSnow) {
      delete document.documentElement.dataset.theme;
    }
  }, [hubTheme]);

  // Update mobile topbar and drawer clocks directly via refs without triggering React re-renders
  useEffect(() => {
    const formatted = formatRunClock(getRunTelemetry().elapsedSeconds);
    if (mobileClockRef.current) mobileClockRef.current.textContent = formatted;
    if (drawerClockRef.current) drawerClockRef.current.textContent = formatted;
    return subscribeRunTelemetry(({ elapsedSeconds }) => {
      const next = formatRunClock(elapsedSeconds);
      if (mobileClockRef.current) {
        mobileClockRef.current.textContent = next;
      }
      if (drawerClockRef.current) {
        drawerClockRef.current.textContent = next;
      }
    });
  }, [isHome, mobileNavOpen]);

  useEffect(() => {
    const st = useRunStore.getState();
    if (st.mobileNavOpen) setMobileNavOpen(false);
    if (st.mobileCurveOpen) setMobileCurveOpen(false);
  }, [pathname, setMobileNavOpen, setMobileCurveOpen]);

  // Mobile drawer lock + Escape + >=768px auto-close
  useEffect(() => {
    if (!mobileNavOpen) {
      if (document.documentElement.classList.contains('is-drawer-locked')) {
        document.documentElement.classList.remove('is-drawer-locked');
      }
      if (document.body.classList.contains('is-drawer-locked')) {
        document.body.classList.remove('is-drawer-locked');
      }
      if (document.body.style.overflow !== '') {
        document.body.style.overflow = '';
      }
      return;
    }
    document.documentElement.classList.add('is-drawer-locked');
    document.body.classList.add('is-drawer-locked');

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileNavOpen(false);
        requestAnimationFrame(() => {
          menuBtnRef.current?.focus();
        });
      }
    };

    const desktopMedia = window.matchMedia('(min-width: 768px)');
    const onViewportChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setMobileNavOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    desktopMedia.addEventListener('change', onViewportChange);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      desktopMedia.removeEventListener('change', onViewportChange);
      document.documentElement.classList.remove('is-drawer-locked');
      document.body.classList.remove('is-drawer-locked');
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileNavOpen, setMobileNavOpen]);

  // Global Cmd/Ctrl+K on non-Hub pages opens quick navigation / focuses gate scrubber
  useEffect(() => {
    if (isHub) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isCmdOrCtrlK(e)) return;
      e.preventDefault();
      if (window.innerWidth < 768) {
        setMobileNavOpen(true);
        requestAnimationFrame(() => {
          document
            .querySelector<HTMLElement>('#mobile-nav-drawer a, #mobile-nav-drawer button')
            ?.focus();
        });
      } else if (isHome) {
        const pip = document.querySelector<HTMLElement>('[data-gate-pip="01"]');
        if (pip) {
          pip.focus();
        } else {
          document.querySelector<HTMLElement>('.site-header-nav a')?.focus();
        }
      } else {
        document.querySelector<HTMLElement>('.site-header-nav a')?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isHub, isHome, setMobileNavOpen]);

  const handleToggleSound = () => {
    const next = toggleSound();
    if (next) playStartWand(true);
  };

  const handleQuickGateJump = (gateId: string) => {
    setMobileNavOpen(false);
    setMobileCurveOpen(false);
    const hash = gateId === '00' ? '#start-gate' : `#gate-${gateId}`;
    if (isHome) {
      window.dispatchEvent(new CustomEvent('run:scroll-to', { detail: hash }));
      if (window.location.hash !== hash) {
        window.history.replaceState(null, '', `${homeHref}${hash}`);
      }
    } else {
      window.location.href = `${homeHref}${hash}`;
    }
  };

  return (
    <>
      <header className="site-header vt-site-header" aria-label={copy.topbarAria}>
        <div className="site-header-inner">
          <div className="site-header-left">
            <Link
              href={homeHref}
              prefetch={false}
              className="site-header-brand"
              aria-label={`JBRUNET.COM — ${copy.homeAria}`}
              onClick={(e) => {
                setMobileNavOpen(false);
                if (isHome) {
                  e.preventDefault();
                  window.dispatchEvent(
                    new CustomEvent('run:scroll-to', { detail: '#start-gate' })
                  );
                }
              }}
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
                const isActive = isNavItemActive(item, pathname);
                const resolvedHref = resolveNavHref(item, locale);
                return (
                  <li key={item.gate} className="site-header-nav-item">
                    <Link
                      href={resolvedHref}
                      prefetch={false}
                      aria-current={isActive ? 'page' : undefined}
                      className={`site-header-link ${isActive ? 'is-active' : ''}`}
                    >
                      {item.label[locale]}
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
                  ref={mobileClockRef}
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
              className={`site-header-theme-btn ${isSnowMode ? 'is-snow' : ''}`}
              data-theme-toggle="true"
              aria-pressed={isSnowMode}
              aria-label={isSnowMode ? copy.darkModeAria : copy.snowModeAria}
              title={isSnowMode ? copy.darkModeAria : copy.snowModeAria}
              onClick={toggleHubTheme}
            >
              <svg
                className="topbar-theme-icon"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
              >
                {isSnowMode ? (
                  <path
                    d="M12.6 10.2A5.3 5.3 0 0 1 5.8 3.4a5.5 5.5 0 1 0 6.8 6.8Z"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinejoin="miter"
                  />
                ) : (
                  <>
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
                  </>
                )}
              </svg>{' '}
              <span className="site-header-theme-label">
                {isSnowMode ? copy.darkModeLabel : copy.snowModeLabel}
              </span>
            </button>{' '}
            <Link
              href={altHref}
              prefetch={false}
              hrefLang={altLang}
              className="site-header-lang-link"
              aria-label={
                locale === 'en'
                  ? 'FR — Passer en français'
                  : 'EN — Switch to English'
              }
              onClick={() => setLocale(altLocale)}
            >
              {locale === 'en' ? 'FR' : 'EN'}
            </Link>{' '}
            <button
              ref={menuBtnRef}
              type="button"
              className={`site-header-menu-btn menu-toggle ${
                mobileNavOpen ? 'is-active' : ''
              }`}
              aria-expanded={mobileNavOpen}
              aria-controls={mobileNavOpen ? 'mobile-nav-drawer' : undefined}
              aria-label={
                mobileNavOpen
                  ? `${copy.closeLabel} — ${
                      locale === 'en'
                        ? 'Close navigation menu'
                        : 'Fermer le menu de navigation'
                    }`
                  : `${copy.menuLabel} — ${
                      locale === 'en'
                        ? 'Open navigation menu'
                        : 'Ouvrir le menu de navigation'
                    }`
              }
              onClick={() => setMobileNavOpen(!mobileNavOpen)}
            >
              <span aria-hidden="true">{mobileNavOpen ? '×' : '≡'}</span>{' '}
              <span className="site-header-menu-label">
                {mobileNavOpen ? copy.closeLabel : copy.menuLabel}
              </span>
            </button>
          </div>
        </div>

        {isHome && (
          <div className="topbar-progress-track" aria-hidden="true">
            <span className="topbar-progress-fill" />
          </div>
        )}
      </header>

      {/* Mobile Drawer (< 768px) */}
      {mobileNavOpen && (
        <div
          id="mobile-nav-drawer"
          className="mobile-gate-drawer"
          role="dialog"
          aria-modal="true"
          aria-label={copy.drawerAria}
          data-lenis-prevent
        >
          <div className="mobile-drawer-topbar">
            <div className="mobile-drawer-brand">
              <BrandLogoMark variant="nav" />{' '}
              <div className="mobile-drawer-bib-text">
                <div className="rail-bib-code" translate="no">
                  {BIB_IDENTITY.nation}{' '}
                  <span aria-hidden="true">·</span>{' '}
                  FIS {BIB_IDENTITY.fisCode}
                </div>{' '}
                <div className="rail-bib-role">
                  {BIB_IDENTITY.disciplineRole[locale]}
                </div>
              </div>
            </div>{' '}
            <button
              type="button"
              className="mobile-drawer-close-btn"
              onClick={() => {
                setMobileNavOpen(false);
                requestAnimationFrame(() => menuBtnRef.current?.focus());
              }}
            >
              {copy.closeLabel} ×
            </button>
          </div>

          <div className="mobile-drawer-scroll">
            {isHome && (
              <div className="mobile-drawer-clock-strip tabular-nums">
                <span className="mobile-drawer-clock-label">{copy.runTimeLabel}</span>
                <span
                  ref={drawerClockRef}
                  className="mobile-drawer-clock-digits run-clock"
                  aria-live="off"
                >
                  00:00.00
                </span>
              </div>
            )}

            <nav aria-label={copy.primaryGatesAria}>
              <ul className="mobile-gate-list">
                {COURSE_NAV_ITEMS.map((item, idx) => {
                  const isActive = isNavItemActive(item, pathname);
                  const resolvedHref = resolveNavHref(item, locale);
                  const tagText = item.gateTag
                    ? item.gateTag[locale]
                    : locale === 'fr'
                    ? 'ACCUEIL'
                    : 'HOME';
                  const indexNum = String(idx + 1).padStart(2, '0');
                  return (
                    <li key={item.gate} className="mobile-gate-li">
                      <Link
                        href={resolvedHref}
                        prefetch={false}
                        aria-current={isActive ? 'page' : undefined}
                        className={`mobile-gate-item ${isActive ? 'is-active' : ''}`}
                        onClick={() => setMobileNavOpen(false)}
                      >
                        <span className="mobile-gate-lead">
                          <span className="mobile-gate-index tabular-nums" aria-hidden="true">
                            {indexNum}
                          </span>{' '}
                          <span className="mobile-gate-title">{item.label[locale]}</span>
                        </span>{' '}
                        <span className="rail-nav-gate-num">{tagText}</span>
                      </Link>{' '}
                    </li>
                  );
                })}
              </ul>
            </nav>

            <div className="mobile-drawer-scrubber">
              <p className="mobile-drawer-scrubber-label">
                {copy.scrubberTitle}
              </p>{' '}
              <div className="mobile-scrubber-grid">
                {COURSE_GATE_STATUSES.slice(1).map((g) => (
                  <button
                    key={g.gate}
                    type="button"
                    className={`mobile-scrubber-chip ${
                      isHome && activeGate === g.gate ? 'is-active' : ''
                    }`}
                    onClick={() => {
                      playSplitTick(soundEnabled);
                      handleQuickGateJump(g.gate);
                    }}
                  >
                    <span className="scrubber-chip-num">G{g.gate}</span>{' '}
                    <span className="scrubber-chip-sub">
                      {g.mobileShort[locale].replace(/^[GP]\d{2}\s*·\s*/, '')}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="rail-footer-bar">
            <span>{copy.locationTag}</span>{' '}
            <span className="site-legal-sep" aria-hidden="true">
              ·
            </span>{' '}
            <div className="rail-footer-controls">
              <button
                type="button"
                className={`rail-sfx-btn ${soundEnabled ? 'is-sound-on' : ''}`}
                aria-pressed={soundEnabled}
                onClick={handleToggleSound}
              >
                <span className="audio-dot" aria-hidden="true" />{' '}
                {soundEnabled ? runCopy.sfxOn : runCopy.sfxOff}
              </button>{' '}
              <button
                type="button"
                data-shortcuts-toggle="true"
                className={`rail-keys-btn ${shortcutsEnabled ? 'is-on' : 'is-off'}`}
                aria-pressed={shortcutsEnabled}
                aria-label={`${
                  shortcutsEnabled ? runCopy.keysHint : runCopy.keysOffHint
                } — ${runCopy.keysToggleAria}`}
                onClick={() => toggleShortcuts()}
              >
                {shortcutsEnabled ? runCopy.keysHint : runCopy.keysOffHint}
              </button>{' '}
              <button
                type="button"
                data-theme-toggle="true"
                className={`rail-theme-btn ${isSnowMode ? 'is-snow' : ''}`}
                aria-pressed={isSnowMode}
                aria-label={isSnowMode ? copy.darkModeAria : copy.snowModeAria}
                onClick={toggleHubTheme}
              >
                {isSnowMode ? copy.darkModeLabel : copy.snowModeLabel}
              </button>{' '}
              <Link
                href={altHref}
                prefetch={false}
                hrefLang={altLang}
                className="lang-toggle-btn"
                aria-label={
                  locale === 'en'
                    ? 'FR — Passer en français'
                    : 'EN — Switch to English'
                }
                onClick={() => {
                  setLocale(altLocale);
                  setMobileNavOpen(false);
                }}
              >
                {locale === 'en' ? 'FR' : 'EN'}
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
