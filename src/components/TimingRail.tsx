'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BrandLogoMark } from '@/components/BrandLogoMark';
import {
  BIB_IDENTITY,
  COURSE_GATE_STATUSES,
  COURSE_NAV_ITEMS,
  HERO_COPY,
  RUN_EXPERIENCE_COPY,
  type NavGateItem,
} from '@/data/careerData';
import {
  formatRunClock,
  subscribeRunTelemetry,
  useRunStore,
  type Locale,
} from '@/data/runStore';
import { playSplitTick, playStartWand } from '@/lib/alpineAudio';

interface TimingRailProps {
  routeLocale?: Locale;
}

export function TimingRail({ routeLocale }: TimingRailProps = {}) {
  const pathname = usePathname() || '/';
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const desktopClockRef = useRef<HTMLSpanElement | null>(null);
  const mobileClockRef = useRef<HTMLSpanElement | null>(null);
  const edgeBarsRef = useRef<HTMLDivElement | null>(null);

  const inferredRouteLocale: Locale | undefined =
    routeLocale ??
    (pathname === '/fr' ||
    pathname.startsWith('/fr/') ||
    pathname.startsWith('/calculateur-points-fis') ||
    pathname.startsWith('/confidentialite') ||
    pathname.startsWith('/conditions')
      ? 'fr'
      : pathname === '/' ||
        pathname.startsWith('/hub') ||
        pathname.startsWith('/coaching') ||
        pathname.startsWith('/partners') ||
        pathname.startsWith('/fis-points-calculator') ||
        pathname.startsWith('/privacy') ||
        pathname.startsWith('/terms')
      ? 'en'
      : undefined);

  // Atomic Zustand selectors — zero re-renders on scroll pixels!
  const storeLocale = useRunStore((s) => s.locale);
  const locale: Locale = inferredRouteLocale ?? storeLocale;
  const hubTheme = useRunStore((s) => s.hubTheme);
  const activeGate = useRunStore((s) => s.activeGate);
  const mobileNavOpen = useRunStore((s) => s.mobileNavOpen);
  const mobileCurveOpen = useRunStore((s) => s.mobileCurveOpen);
  const soundEnabled = useRunStore((s) => s.soundEnabled);
  const shortcutsEnabled = useRunStore((s) => s.shortcutsEnabled);
  const visitedGates = useRunStore((s) => s.visitedGates);
  const setLocale = useRunStore((s) => s.setLocale);
  const toggleLocale = useRunStore((s) => s.toggleLocale);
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
  const currentGateStatus =
    COURSE_GATE_STATUSES.find((g) => g.gate === activeGate) ??
    COURSE_GATE_STATUSES[0];

  const isHome = pathname === '/' || pathname === '/fr';
  const isCalcRoute =
    pathname.startsWith('/fis-points-calculator') ||
    pathname.startsWith('/calculateur-points-fis');
  const isHub =
    pathname.startsWith('/hub') ||
    pathname.startsWith('/fr/chrono') ||
    isCalcRoute;
  const isCoachingRoute =
    pathname.startsWith('/coaching') ||
    pathname.startsWith('/fr/coaching') ||
    pathname.startsWith('/shop');
  const isPartnersRoute =
    pathname.startsWith('/partners') || pathname.startsWith('/fr/partenaires');
  const isSnowMode = hubTheme === 'snow';
  const mobileTopLabel =
    !isHome || activeGate === '00'
      ? BIB_IDENTITY.mobileSlimBib
      : currentGateStatus.mobileShort[locale];

  const homeHref = locale === 'fr' ? '/fr' : '/';
  const hubHref = locale === 'fr' ? '/fr/chrono' : '/hub';
  const coachingHref = locale === 'fr' ? '/fr/coaching' : '/coaching';

  const handleToggleSound = () => {
    const next = toggleSound();
    if (next) playStartWand(true);
  };

  const handleToggleLocale = () => {
    const routePairs: Array<[string, string]> = [
      ['/fis-points-calculator', '/calculateur-points-fis'],
      ['/privacy', '/confidentialite'],
      ['/terms', '/conditions'],
      ['/hub', '/fr/chrono'],
      ['/coaching', '/fr/coaching'],
      ['/shop', '/fr/coaching'],
      ['/partners', '/fr/partenaires'],
    ];
    for (const [enPath, frPath] of routePairs) {
      if (pathname === enPath || pathname.startsWith(`${enPath}/`)) {
        setLocale('fr');
        window.location.href = frPath;
        return;
      }
      if (pathname === frPath || pathname.startsWith(`${frPath}/`)) {
        setLocale('en');
        window.location.href = enPath === '/shop' ? '/coaching' : enPath;
        return;
      }
    }
    if (pathname === '/') {
      setLocale('fr');
      window.location.href = '/fr';
      return;
    }
    if (pathname === '/fr') {
      setLocale('en');
      window.location.href = '/';
      return;
    }
    toggleLocale();
  };

  useEffect(() => {
    if (inferredRouteLocale) {
      setLocale(inferredRouteLocale);
    } else {
      hydrateLocale();
    }
    hydrateHubTheme();
    hydrateShortcuts();
  }, [
    inferredRouteLocale,
    setLocale,
    hydrateLocale,
    hydrateHubTheme,
    hydrateShortcuts,
  ]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    if (isHub && hubTheme === 'snow') {
      document.documentElement.dataset.theme = 'snow';
    } else {
      delete document.documentElement.dataset.theme;
    }
    return () => {
      delete document.documentElement.dataset.theme;
    };
  }, [isHub, hubTheme]);

  // Drive run clocks & 5-bar Edge-Load meter directly through DOM refs at 60–120fps without React re-renders
  useEffect(() => {
    return subscribeRunTelemetry(({ elapsedSeconds, velocity }) => {
      const formatted = formatRunClock(elapsedSeconds);
      if (desktopClockRef.current) {
        desktopClockRef.current.textContent = formatted;
      }
      if (mobileClockRef.current) {
        mobileClockRef.current.textContent = formatted;
      }
      if (edgeBarsRef.current) {
        const litCount = Math.round(velocity * 5);
        const bars = edgeBarsRef.current.children;
        for (let i = 0; i < bars.length; i += 1) {
          bars[i].classList.toggle('is-lit', i < litCount);
        }
      }
    });
  }, [isHome]);

  useEffect(() => {
    setMobileNavOpen(false);
    setMobileCurveOpen(false);
  }, [pathname, setMobileNavOpen, setMobileCurveOpen]);

  useEffect(() => {
    document.documentElement.classList.toggle('is-drawer-locked', mobileNavOpen);
    document.body.classList.toggle('is-drawer-locked', mobileNavOpen);

    if (!mobileNavOpen) {
      document.body.style.overflow = '';
      return () => {
        document.documentElement.classList.remove('is-drawer-locked');
        document.body.classList.remove('is-drawer-locked');
        document.body.style.overflow = '';
      };
    }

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

    const desktopMedia = window.matchMedia('(min-width: 960px)');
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

  const resolveNavHref = (item: NavGateItem) => {
    if (locale === 'fr') {
      if (item.gate === '00') return '/fr#start-gate';
      if (item.gate === '01–08') return '/fr#course-gates';
      if (item.gate === 'TIMING') return '/fr/chrono';
      if (item.gate === 'CALC') return '/calculateur-points-fis';
      if (item.gate === 'LAB') return '/fr/coaching';
      if (item.gate === 'FINISH') return '/fr/partenaires';
    } else {
      if (item.gate === 'CALC') return '/fis-points-calculator';
      if (item.gate === 'LAB') return '/coaching';
    }
    return item.href;
  };

  const isNavItemActive = (item: NavGateItem) => {
    if (isHome) {
      if (item.gate === activeGate) return true;
      if (
        item.gate === '01–08' &&
        Number(activeGate) >= 1 &&
        Number(activeGate) <= 8
      ) {
        return true;
      }
      return false;
    }
    if (item.gate === 'TIMING') {
      return pathname.startsWith('/hub') || pathname.startsWith('/fr/chrono');
    }
    if (item.gate === 'CALC') {
      return isCalcRoute;
    }
    if (item.gate === 'LAB') {
      return isCoachingRoute;
    }
    if (item.gate === 'FINISH') {
      return isPartnersRoute;
    }
    if (item.href.startsWith('/#')) return false;
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  const handleNavClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    href: string,
    closeMobile = false
  ) => {
    if (closeMobile) {
      setMobileNavOpen(false);
    }
    const hashIdx = href.indexOf('#');
    if (hashIdx !== -1 && isHome) {
      const hash = href.slice(hashIdx);
      const target = document.querySelector(hash);
      if (target) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('run:scroll-to', { detail: hash }));
        if (window.location.hash !== hash) {
          window.history.replaceState(null, '', `${homeHref}${hash}`);
        }
      }
    }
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

  const routeSectorName =
    pathname.startsWith('/hub') || pathname.startsWith('/fr/chrono')
      ? copy.routeHub
      : isCalcRoute
      ? copy.routeCalc
      : isCoachingRoute
      ? copy.routeShop
      : isPartnersRoute
      ? copy.routePartners
      : pathname.startsWith('/privacy') || pathname.startsWith('/confidentialite')
      ? copy.routePrivacy
      : pathname.startsWith('/terms') || pathname.startsWith('/conditions')
      ? copy.routeTerms
      : copy.routeNotFound;

  return (
    <>
      {/* Mobile: Single Unified Fixed Telemetry Top Bar (< 960px) */}
      <header
        className={`timing-topbar ${isHub ? 'is-hub-topbar' : ''}`}
        aria-label={copy.topbarAria}
      >
        <div className="topbar-left">
          <Link
            href={homeHref}
            className="topbar-home-link"
            aria-label={copy.homeAria}
            onClick={(e) => {
              if (isHome) {
                e.preventDefault();
                window.dispatchEvent(
                  new CustomEvent('run:scroll-to', { detail: '#start-gate' })
                );
              }
            }}
          >
            <BrandLogoMark variant="nav" />
          </Link>{' '}
          <span className="topbar-bib">{mobileTopLabel}</span>
        </div>

        <div className="topbar-right">
          {isHome && (
            <>
              <span
                ref={mobileClockRef}
                className="topbar-clock tabular-nums"
                aria-label={copy.runTimeLabel}
              >
                00:00.00
              </span>{' '}
              <button
                type="button"
                className={`topbar-curve-btn ${
                  mobileCurveOpen ? 'is-active' : ''
                }`}
                aria-pressed={mobileCurveOpen}
                aria-controls="mobile-telemetry-drawer"
                onClick={() => setMobileCurveOpen(!mobileCurveOpen)}
              >
                {mobileCurveOpen ? copy.curveCloseLabel : copy.curveLabel}
              </button>
            </>
          )}
          {!isHome && (
            <>
              {isHub && (
                <button
                  type="button"
                  className={`topbar-theme-btn ${isSnowMode ? 'is-snow' : ''}`}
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
                  </svg>
                  <span>{isSnowMode ? copy.darkModeLabel : copy.snowModeLabel}</span>
                </button>
              )}{' '}
              <button
                type="button"
                className="topbar-lang-btn"
                onClick={handleToggleLocale}
                aria-label={copy.langToggleAria}
              >
                {locale === 'en' ? 'FR' : 'EN'}
              </button>
            </>
          )}
        </div>

        {/* Baked-in 2px Run Progress Hairline driven via --course-progress CSS var */}
        {isHome && (
          <div className="topbar-progress-track" aria-hidden="true">
            <span className="topbar-progress-fill" />
          </div>
        )}
      </header>

      {/* Mobile: Thumb-Zone Floating Bottom Command Dock (< 960px) */}
      <nav
        className="mobile-bottom-dock"
        aria-label={copy.mobileDockAria}
      >
        <Link
          href={homeHref}
          className={`dock-item ${isHome ? 'is-active' : ''}`}
          aria-current={isHome ? 'page' : undefined}
          onClick={(e) => {
            setMobileNavOpen(false);
            setMobileCurveOpen(false);
            if (isHome) {
              e.preventDefault();
              window.dispatchEvent(
                new CustomEvent('run:scroll-to', { detail: '#start-gate' })
              );
            }
          }}
        >
          <span className="dock-code" aria-hidden="true">
            00
          </span>{' '}
          <span className="dock-label">{copy.dockRun}</span>
        </Link>

        <Link
          href={hubHref}
          className={`dock-item ${
            pathname.startsWith('/hub') || pathname.startsWith('/fr/chrono')
              ? 'is-active'
              : ''
          }`}
          aria-current={
            pathname.startsWith('/hub') || pathname.startsWith('/fr/chrono')
              ? 'page'
              : undefined
          }
        >
          <span className="dock-live-sq" aria-hidden="true" />{' '}
          <span className="dock-label">{copy.dockTools}</span>
        </Link>

        <Link
          href={coachingHref}
          className={`dock-item ${isCoachingRoute ? 'is-active' : ''}`}
          aria-current={isCoachingRoute ? 'page' : undefined}
        >
          <span className="dock-code" aria-hidden="true">
            02
          </span>{' '}
          <span className="dock-label">{copy.dockShop}</span>
        </Link>

        <button
          ref={menuBtnRef}
          type="button"
          className={`dock-item dock-menu-trigger ${
            mobileNavOpen ? 'is-active' : ''
          }`}
          aria-expanded={mobileNavOpen}
          aria-controls="mobile-gate-drawer"
          aria-label={
            mobileNavOpen
              ? locale === 'en'
                ? 'Close navigation menu'
                : 'Fermer le menu de navigation'
              : locale === 'en'
              ? 'Open navigation menu'
              : 'Ouvrir le menu de navigation'
          }
          onClick={() => setMobileNavOpen(!mobileNavOpen)}
        >
          <span className="dock-code" aria-hidden="true">
            {mobileNavOpen ? '×' : '≡'}
          </span>{' '}
          <span className="dock-label">
            {mobileNavOpen ? copy.closeLabel : copy.dockMenu}
          </span>
        </button>
      </nav>

      {/* Mobile Full-Viewport Architectural Gate & Route Drawer (Immune to scroll detachment) */}
      {mobileNavOpen && (
        <div
          id="mobile-gate-drawer"
          className="mobile-gate-drawer"
          role="dialog"
          aria-modal="true"
          aria-label={copy.drawerAria}
          data-lenis-prevent
        >
          <div className="mobile-drawer-topbar">
            <div className="mobile-drawer-brand">
              <BrandLogoMark variant="nav" />
              <div className="mobile-drawer-bib-text">
                <div className="rail-bib-code">
                  {BIB_IDENTITY.nation} · FIS {BIB_IDENTITY.fisCode}
                </div>
                <div className="rail-bib-role">
                  {BIB_IDENTITY.disciplineRole[locale]}
                </div>
              </div>
            </div>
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
            <nav className="mobile-gate-list" aria-label={copy.primaryGatesAria}>
              {COURSE_NAV_ITEMS.map((item) => {
                const isActive = isNavItemActive(item);
                const resolvedHref = resolveNavHref(item);
                return (
                  <Link
                    key={item.gate}
                    href={resolvedHref}
                    aria-current={
                      isActive
                        ? resolvedHref.startsWith('/#')
                          ? 'location'
                          : 'page'
                        : undefined
                    }
                    className={`mobile-gate-item ${isActive ? 'is-active' : ''}`}
                    onClick={(e) => handleNavClick(e, resolvedHref, true)}
                  >
                    <span>{item.label[locale]}</span>{' '}
                    <span className="rail-nav-gate-num">
                      {item.gateTag ? item.gateTag[locale] : item.gate}
                    </span>
                  </Link>
                );
              })}
            </nav>

            <div className="mobile-drawer-scrubber">
              <div className="mobile-drawer-scrubber-label">
                {copy.scrubberTitle}
              </div>
              <div className="mobile-scrubber-grid">
                {COURSE_GATE_STATUSES.slice(1).map((g) => (
                  <button
                    key={g.gate}
                    type="button"
                    className={`mobile-scrubber-chip ${
                      isHome && activeGate === g.gate ? 'is-active' : ''
                    }`}
                    onClick={() => handleQuickGateJump(g.gate)}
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
            <span>{copy.locationTag}</span>
            <div className="rail-footer-controls">
              <button
                type="button"
                className={`rail-sfx-btn ${soundEnabled ? 'is-sound-on' : ''}`}
                aria-pressed={soundEnabled}
                onClick={handleToggleSound}
              >
                <span className="audio-dot" aria-hidden="true" />
                {soundEnabled ? runCopy.sfxOn : runCopy.sfxOff}
              </button>
              {isHub && (
                <button
                  type="button"
                  className={`rail-theme-btn ${isSnowMode ? 'is-snow' : ''}`}
                  aria-pressed={isSnowMode}
                  aria-label={isSnowMode ? copy.darkModeAria : copy.snowModeAria}
                  onClick={toggleHubTheme}
                >
                  {isSnowMode ? copy.darkModeLabel : copy.snowModeLabel}
                </button>
              )}
              <button
                type="button"
                className="lang-toggle-btn"
                onClick={handleToggleLocale}
                aria-label={copy.langToggleAria}
              >
                {locale === 'en' ? 'FR' : 'EN'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Desktop: Persistent Timing & Gate Navigation Rail (Cols 1-2) */}
      <aside className="timing-rail" aria-label={copy.railAria}>
        <div>
          {/* Brand Monogram + Compact Bib Block at Top of Rail */}
          <div className="rail-bib-block">
            <div className="rail-brand-row">
              <Link
                href={homeHref}
                className="rail-bib-home-link"
                aria-label={copy.homeAria}
              >
                <BrandLogoMark variant="nav" />
              </Link>{' '}
              <span className="rail-brand-domain">JBRUNET.COM</span>
            </div>
            <div className="rail-bib-code">
              {BIB_IDENTITY.nation} · FIS {BIB_IDENTITY.fisCode}
            </div>
            <div className="rail-bib-role">
              {BIB_IDENTITY.disciplineRole[locale]}
            </div>
          </div>

          {/* Persistent Timing-Board Clock on /, static route indicator elsewhere */}
          {isHome ? (
            <div className="rail-clock-box">
              <div className="rail-clock-head-row">
                <span className="rail-clock-label">{copy.runTimeLabel}</span>{' '}
                <span
                  key={activeGate}
                  className={`rail-split-delta tabular-nums ${
                    activeGate === '07' || activeGate === '08' ? 'is-peak' : ''
                  }`}
                >
                  {currentGateStatus.splitDelta[locale]}
                </span>
              </div>
              <span
                ref={desktopClockRef}
                className="rail-clock-digits tabular-nums"
                aria-live="off"
              >
                00:00.00
              </span>

              {/* Live 5-bar Edge-Load Velocity Meter + Gate Completion Tally */}
              <div className="rail-edge-row tabular-nums">
                <span className="rail-edge-label">{runCopy.edgeLoad}</span>
                <div
                  ref={edgeBarsRef}
                  className="rail-edge-bars"
                  aria-hidden="true"
                >
                  <span className="rail-edge-bar" />
                  <span className="rail-edge-bar" />
                  <span className="rail-edge-bar" />
                  <span className="rail-edge-bar" />
                  <span className="rail-edge-bar" />
                </div>
                <span className="rail-gates-tally">
                  {visitedGates.length}/8 {runCopy.gatesUnit}
                </span>
              </div>

              <span className="rail-gate-status">
                {currentGateStatus.label[locale]}
              </span>

              {/* Clickable 8-Gate Completion Pip Matrix (Zeigarnik progress loop) */}
              <div
                className="rail-gate-pips"
                role="group"
                aria-label={copy.scrubberTitle}
              >
                {COURSE_GATE_STATUSES.slice(1).map((g) => {
                  const isCurrent = activeGate === g.gate;
                  const isVisited = visitedGates.includes(g.gate);
                  return (
                    <button
                      key={g.gate}
                      type="button"
                      className={`rail-gate-pip ${
                        isCurrent ? 'is-active' : isVisited ? 'is-visited' : ''
                      }`}
                      title={g.label[locale]}
                      aria-label={g.label[locale]}
                      aria-current={isCurrent ? 'step' : undefined}
                      onClick={() => {
                        playSplitTick(soundEnabled);
                        handleQuickGateJump(g.gate);
                      }}
                    >
                      {g.gate}
                    </button>
                  );
                })}
              </div>

              <div className="rail-progress-bar" aria-hidden="true">
                <span className="rail-progress-bar-fill" />
              </div>

              <button
                type="button"
                className={`rail-keys-hint rail-keys-toggle ${
                  shortcutsEnabled ? 'is-on' : 'is-off'
                }`}
                aria-pressed={shortcutsEnabled}
                aria-label={runCopy.keysToggleAria}
                onClick={() => toggleShortcuts()}
              >
                {shortcutsEnabled ? runCopy.keysHint : runCopy.keysOffHint}
              </button>
            </div>
          ) : (
            <div className="rail-route-box">
              <span className="rail-route-kicker">{copy.sectorLabel}</span>{' '}
              <span className="rail-route-name">{routeSectorName}</span>
            </div>
          )}

          {/* Persistent Gate & Ecosystem Navigation */}
          <nav className="rail-nav" aria-label={copy.railNavAria}>
            {COURSE_NAV_ITEMS.map((item) => {
              const isActive = isNavItemActive(item);
              const resolvedHref = resolveNavHref(item);
              const tagText = item.gateTag ? item.gateTag[locale] : item.gate;
              return (
                <Link
                  key={item.gate}
                  href={resolvedHref}
                  aria-current={
                    isActive
                      ? resolvedHref.startsWith('/#')
                        ? 'location'
                        : 'page'
                      : undefined
                  }
                  onClick={(e) => handleNavClick(e, resolvedHref, false)}
                  className={`rail-nav-link ${isActive ? 'is-active' : ''}`}
                >
                  <span>{item.label[locale]}</span>{' '}
                  <span className="rail-nav-gate-num">{tagText}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="rail-footer-bar is-desktop-stacked">
          <span className="rail-footer-loc">{copy.locationTag}</span>
          <div className="rail-footer-controls">
            <button
              type="button"
              className={`rail-sfx-btn ${soundEnabled ? 'is-sound-on' : ''}`}
              aria-pressed={soundEnabled}
              onClick={handleToggleSound}
            >
              <span className="audio-dot" aria-hidden="true" />
              {soundEnabled ? runCopy.sfxOn : runCopy.sfxOff}
            </button>
            {isHub && (
              <button
                type="button"
                className={`rail-theme-btn ${isSnowMode ? 'is-snow' : ''}`}
                aria-pressed={isSnowMode}
                aria-label={isSnowMode ? copy.darkModeAria : copy.snowModeAria}
                onClick={toggleHubTheme}
              >
                {isSnowMode ? copy.darkModeLabel : copy.snowModeLabel}
              </button>
            )}
            <button
              type="button"
              className="lang-toggle-btn"
              onClick={handleToggleLocale}
              aria-label={copy.langToggleAria}
            >
              {locale === 'en' ? 'FR' : 'EN'}
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
