import Link from 'next/link';
import type { Locale } from '@/data/runStore';
import {
  buildCoachingMailto,
  CODEX_0484_PREVIEW_COPY,
  CONTACT_EMAIL,
  INTEREST_COPY,
  INTEREST_TOPICS,
  SOCIAL_CHANNELS,
} from '@/data/shopData';
import {
  CoachingInterestProvider,
  CoachingTopicVoteSlot,
  CoachingTotalPill,
  CopyEmailButton,
} from './CoachingInteractiveLeaves';

interface ShopViewProps {
  routeLocale?: Locale;
}

export function ShopView({ routeLocale = 'en' }: ShopViewProps = {}) {
  const locale: Locale = routeLocale;
  const t = INTEREST_COPY[locale];
  const codex = CODEX_0484_PREVIEW_COPY[locale];
  const primaryMailtoHref = buildCoachingMailto(locale);
  const timingHref = locale === 'fr' ? '/fr/chrono' : '/hub';
  const calcHref =
    locale === 'fr' ? '/calculateur-points-fis' : '/fis-points-calculator';

  return (
    <CoachingInterestProvider>
      <div className="shop-container">
        <header className="shop-header">
          <div className="shop-header-top">
            <span className="hub-page-tag">{t.tag}</span>{' '}
            <CoachingTotalPill
              totalVotesLabel={t.totalVotesLabel}
              earlyGaugeLabel={t.earlyGaugeLabel}
            />
          </div>

          <h1 className="shop-title">{t.title}</h1>
          <p className="shop-lead">{t.lead}</p>

          <div className="coaching-meta-strip">
            <span className="coaching-meta-pill is-sla">{t.slaBadge}</span>{' '}
            <span className="coaching-meta-pill is-u18">
              {t.eligibilityBadge}
            </span>{' '}
            <span className="coaching-meta-note">{t.slaDetail}</span>
          </div>

          <div className="interest-privacy-banner" role="note">
            {t.privacyStrip}
          </div>
        </header>

        <section
          className="coaching-tracks-section"
          aria-labelledby="coaching-tracks-heading"
        >
          <div className="coaching-section-head">
            <p className="hub-field-label">{t.deliverablesKicker}</p>{' '}
            <h2 id="coaching-tracks-heading" className="coaching-section-h2">
              {t.deliverablesHeading}
            </h2>
          </div>

          <div className="interest-grid">
            {INTEREST_TOPICS.map((topic) => {
              const deliverables = topic.deliverables[locale];
              const trackMailto = topic.mailtoSubject
                ? buildCoachingMailto(locale, topic.id)
                : null;

              return (
                <article key={topic.id} className="interest-card">
                  <div className="interest-card-head tabular-nums">
                    <span className="interest-card-code">
                      {topic.index} / {topic.category[locale]}
                    </span>{' '}
                    <span className="interest-goal-meta">
                      {topic.format[locale]} · {t.goalPrefix} {topic.signalGoal}
                    </span>
                  </div>

                  <div className="interest-card-body">
                    <h3 className="interest-card-title">
                      {topic.title[locale]}
                    </h3>
                    <p className="interest-card-desc">
                      {topic.summary[locale]}
                    </p>

                    <div className="coaching-deliverables-block">
                      <p className="coaching-deliverables-label">
                        {t.deliverablesLabel}
                      </p>
                      <ul className="coaching-deliverables-list">
                        {deliverables.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="coaching-card-actions">
                      {trackMailto ? (
                        <a
                          href={trackMailto}
                          className="hub-btn hub-btn-secondary coaching-track-mailto"
                        >
                          {t.inquireTrackCta}
                        </a>
                      ) : (
                        <Link
                          href={timingHref}
                          prefetch={false}
                          className="hub-btn hub-btn-secondary coaching-track-mailto"
                        >
                          {t.openToolsCta}
                        </Link>
                      )}

                      <CoachingTopicVoteSlot
                        topicId={topic.id}
                        signalGoal={topic.signalGoal}
                        interestedUnit={t.interestedUnit}
                        cardRecordedBadge={t.cardRecordedBadge}
                        cardOpenBadge={t.cardOpenBadge}
                        syncingLabel={t.syncingLabel}
                        votedBtn={t.votedBtn}
                        voteBtn={t.voteBtn}
                      />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Codex 0484 Line-Geometry Preview (Pure SSR SVG + Telemetry Bridge) */}
        <section
          className="codex-preview-section"
          aria-labelledby="codex-preview-heading"
        >
          <div className="codex-preview-header">
            <div>
              <p className="hub-page-tag">{codex.kicker}</p>{' '}
              <h2 id="codex-preview-heading" className="coaching-section-h2">
                {codex.title}
              </h2>
              <p className="codex-preview-meta tabular-nums">
                {codex.metaStrip}
              </p>
            </div>{' '}
            <Link
              href={codex.telemetryHref}
              prefetch={false}
              className="hub-btn hub-btn-accent codex-telemetry-link"
            >
              {codex.telemetryCta}
            </Link>
          </div>

          <p className="codex-preview-lead">{codex.lead}</p>

          <div className="codex-preview-canvas">
            <div className="codex-legend-row">
              <span className="codex-legend-item is-optimal">
                <span className="codex-legend-swatch is-optimal" aria-hidden="true" />{' '}
                {codex.legendOptimal}
              </span>{' '}
              <span className="codex-legend-item is-drift">
                <span className="codex-legend-swatch is-drift" aria-hidden="true" />{' '}
                {codex.legendDrift}
              </span>
            </div>

            <svg
              viewBox="0 0 640 240"
              className="codex-preview-svg"
              role="img"
              aria-label={codex.svgAriaLabel}
            >
              <rect
                x="1"
                y="1"
                width="638"
                height="238"
                className="codex-svg-bg"
              />
              {/* Slope contour & rise-line grid */}
              <line x1="28" y1="76" x2="612" y2="76" className="codex-grid-line" />
              <line x1="28" y1="120" x2="612" y2="120" className="codex-fall-line" />
              <line x1="28" y1="164" x2="612" y2="164" className="codex-grid-line" />
              <line x1="170" y1="20" x2="170" y2="220" className="codex-grid-line" />
              <line x1="330" y1="20" x2="330" y2="220" className="codex-grid-line" />
              <line x1="490" y1="20" x2="490" y2="220" className="codex-grid-line" />

              {/* Late-drift arc (+0.42s) dropping low past G2 */}
              <path
                d="M 38 148 C 102 152, 134 118, 174 88 C 218 58, 286 144, 342 184 C 392 216, 446 156, 496 106 C 534 72, 576 92, 610 124"
                className="codex-arc-drift"
              />

              {/* Optimal high-apex trajectory (34.95 pace) */}
              <path
                d="M 38 128 C 94 118, 134 76, 174 74 C 216 72, 266 138, 330 160 C 394 182, 448 92, 496 80 C 536 72, 576 106, 610 120"
                className="codex-arc-optimal"
              />

              {/* 3 GS Gate Panels */}
              <rect x="166" y="64" width="12" height="16" className="codex-gate-panel-ink" />
              <rect x="324" y="152" width="12" height="18" className="codex-gate-panel-accent" />
              <rect x="490" y="70" width="12" height="16" className="codex-gate-panel-ink" />

              {/* Early-apex pressure markers */}
              <circle cx="146" cy="79" r="5" className="codex-apex-marker" />
              <circle cx="300" cy="147" r="5.5" className="codex-apex-marker" />
              <circle cx="468" cy="91" r="5" className="codex-apex-marker" />

              {/* Crisp Swiss tabular labels */}
              <text x="40" y="34" className="codex-svg-text">
                {codex.svgFallLineLabel}
              </text>
              <text x="172" y="54" textAnchor="middle" className="codex-svg-text">
                {codex.svgGateLabels[0]}
              </text>
              <text x="330" y="42" textAnchor="middle" className="codex-svg-text-accent">
                {codex.svgGateLabels[1]}
              </text>
              <text x="496" y="54" textAnchor="middle" className="codex-svg-text">
                {codex.svgGateLabels[2]}
              </text>
              <text x="304" y="128" textAnchor="middle" className="codex-svg-text-accent">
                {codex.svgOptimalTag}
              </text>
              <text x="366" y="212" textAnchor="middle" className="codex-svg-text">
                {codex.svgDriftTag}
              </text>
            </svg>
          </div>

          <div className="codex-callouts-grid">
            {codex.callouts.map((c) => (
              <div key={c.code} className="codex-callout-card">
                <span className="codex-callout-code tabular-nums">{c.code}</span>{' '}
                <h3 className="codex-callout-title">{c.title}</h3>
                <p className="codex-callout-body">{c.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Direct Email (Pre-filled mailto + 1-tap Copy) + FIS U18+ Eligibility + Socials */}
        <section
          className="interest-footer-grid"
          aria-labelledby="coaching-contact-heading"
        >
          <div className="interest-contact-box">
            <h2 id="coaching-contact-heading" className="coaching-section-h2">
              {t.contactTitle}
            </h2>
            <p className="interest-contact-lead">{t.contactLead}</p>

            <div className="coaching-sla-box">
              <span className="coaching-meta-pill is-sla">{t.slaBadge}</span>{' '}
              <span className="coaching-sla-text">{t.slaDetail}</span>
            </div>

            <div className="interest-contact-actions">
              <a
                href={primaryMailtoHref}
                className="hub-btn hub-btn-accent"
              >
                {t.emailCta}
              </a>{' '}
              <CopyEmailButton
                email={CONTACT_EMAIL}
                copyLabel={t.copyEmailBtn}
                copiedLabel={t.copiedEmailBtn}
                copiedAnnounce={t.copiedEmailAnnounce}
              />
            </div>
          </div>

          <div className="interest-socials-box">
            <div className="coaching-eligibility-box">
              <h3 className="coaching-sub-h3">{t.eligibilityTitle}</h3>
              <p className="coaching-eligibility-body">{t.eligibilityBody}</p>
            </div>

            <h3 className="coaching-sub-h3">{t.socialsTitle}</h3>
            <div className="finish-channels is-compact">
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
          </div>
        </section>

        <section className="shop-footer-bridges" aria-label={t.toolsBridgeCta}>
          <div className="hub-shop-bridge">
            <p className="hub-shop-bridge-lead">{t.toolsBridgeLead}</p>{' '}
            <div className="coaching-bridge-actions">
              <Link
                href={timingHref}
                prefetch={false}
                className="hub-btn hub-btn-secondary"
              >
                {t.toolsBridgeCta}
              </Link>{' '}
              <Link
                href={calcHref}
                prefetch={false}
                className="hub-btn hub-btn-secondary"
              >
                {t.calcBridgeCta}
              </Link>
            </div>
          </div>
        </section>
      </div>
    </CoachingInterestProvider>
  );
}
