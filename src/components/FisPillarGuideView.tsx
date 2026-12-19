import Link from 'next/link';
import {
  formatRuleNumber,
  GUIDE_CATEGORY_TIERS,
  GUIDE_DISCIPLINE_ROWS,
  GUIDE_EASTERN_VENUES,
  GUIDE_SUPPORTED_FEEDS,
  PILLAR_GUIDE_COPY,
} from '@/data/guideData';
import type { Locale } from '@/data/runStore';

interface FisPillarGuideViewProps {
  locale: Locale;
}

/**
 * Pure Server Component (0 KB route-only client JS) rendering the canonical
 * bilingual 2026/27 FIS Alpine Points Rules & U18 Transition Guide.
 */
export function FisPillarGuideView({ locale }: FisPillarGuideViewProps) {
  const copy = PILLAR_GUIDE_COPY[locale];
  const s = copy.sections;

  return (
    <article className="guide-container" aria-labelledby="guide-page-title">
      <header className="guide-header">
        <div className="guide-top-row">
          <p className="guide-kicker">{copy.pageTag}</p>{' '}
          <Link
            href={copy.altLocaleHref}
            prefetch={false}
            hrefLang={locale === 'en' ? 'fr-CA' : 'en-CA'}
            className="guide-chip-link"
          >
            {copy.altLocaleLabel}
          </Link>
        </div>

        <h1 id="guide-page-title" className="guide-title">
          {copy.h1}
        </h1>
        <p className="guide-lead">{copy.lead}</p>
        <p className="guide-meta tabular-nums">{copy.metaLine}</p>

        <div className="guide-action-row">
          <Link href={copy.calcHref} prefetch={false} className="hub-btn hub-btn-accent">
            {copy.calcCtaLabel}
          </Link>{' '}
          <Link href={copy.hubHref} prefetch={false} className="hub-btn hub-btn-secondary">
            {copy.hubCtaLabel}
          </Link>{' '}
          <a
            href="/api/fis-rules.json"
            className="guide-chip-link"
          >
            {copy.openDataLabel}
          </a>
        </div>
      </header>

      <nav className="guide-toc" aria-label={copy.tocLabel}>
        <p className="hub-field-label">{copy.tocLabel.toUpperCase()}</p>
        <ul className="guide-toc-list">
          {copy.toc.map((item) => (
            <li key={item.id}>
              <a href={`#${item.id}`} className="guide-toc-link">
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      {/* 01 · Overview & Cadence */}
      <section id="overview" className="guide-section">
        <p className="guide-kicker">{s.overview.kicker}</p>
        <h2 className="guide-h2">{s.overview.title}</h2>
        <p className="guide-body">{s.overview.intro}</p>

        <div className="guide-card-grid">
          {s.overview.cards.map((card) => (
            <div key={card.label} className="guide-card">
              <p className="hub-field-label">{card.label}</p>
              <p className="guide-card-value">{card.value}</p>
              <p className="guide-body-sm">{card.detail}</p>
            </div>
          ))}
        </div>

        <div className="guide-callout">
          <p className="guide-body-sm">{s.overview.authorNote}</p>
          <a
            href="https://www.fis-ski.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="guide-inline-link"
          >
            {s.overview.officialFisLabel}
          </a>
        </div>
      </section>

      {/* 02 · Race Points & F-Values */}
      <section id="race-points" className="guide-section">
        <p className="guide-kicker">{s.racePoints.kicker}</p>
        <h2 className="guide-h2">{s.racePoints.title}</h2>
        <p className="guide-body">{s.racePoints.intro}</p>

        <div className="guide-eq-strip tabular-nums">{s.racePoints.formulaPrimary}</div>

        <div className="guide-card-grid">
          <div className="guide-card">
            <h3 className="guide-h3">{s.racePoints.workedTitle}</h3>
            <p className="guide-body-sm">{s.racePoints.workedBody}</p>
            <p className="guide-body-sm tabular-nums">{s.racePoints.formulaSecondary}</p>
          </div>
          <div className="guide-card">
            <h3 className="guide-h3">{s.racePoints.empiricalTitle}</h3>
            <p className="guide-body-sm">{s.racePoints.empiricalBody}</p>
            <p className="guide-body-sm tabular-nums">{s.racePoints.formulaInverse}</p>
          </div>
        </div>

        <div className="guide-table-wrap">
          <table className="guide-table tabular-nums">
            <thead>
              <tr>
                {s.racePoints.tableCols.map((col) => (
                  <th key={col} scope="col">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {GUIDE_DISCIPLINE_ROWS.map((row) => (
                <tr key={row.code}>
                  <td className="is-code">{row.code}</td>
                  <td>{row.name[locale]}</td>
                  <td>{row.group[locale]}</td>
                  <td className="is-accent">{row.fValue}</td>
                  <td>{formatRuleNumber(row.maxPoints, locale)}</td>
                  <td>{formatRuleNumber(row.doubleMax, locale)}</td>
                  <td className="is-code">{row.slotLabel[locale]}</td>
                  <td className="is-mono">{row.surchargeSummary[locale]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 03 · Best-3 Tech vs. Best-2 Speed */}
      <section id="best-3-tech" className="guide-section">
        <p className="guide-kicker">{s.best3.kicker}</p>
        <h2 className="guide-h2">{s.best3.title}</h2>
        <p className="guide-body">{s.best3.intro}</p>

        <div className="guide-table-wrap">
          <table className="guide-table tabular-nums">
            <thead>
              <tr>
                {s.best3.tableCols.map((col) => (
                  <th key={col} scope="col">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.best3.rows.map((row) => (
                <tr key={`${row.group}-${row.valid}`}>
                  <td className="is-code">{row.group}</td>
                  <td>{row.valid}</td>
                  <td>{row.base}</td>
                  <td className="is-accent">{row.multiplier}</td>
                  <td className="is-code">{row.flag}</td>
                  <td className="is-mono">{row.example}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="guide-callout">
          <h3 className="guide-h3">{s.best3.calloutTitle}</h3>
          <p className="guide-body-sm">{s.best3.calloutBody}</p>
        </div>
      </section>

      {/* 04 · Penalty Formula, +8.00 Adder & Category Floors */}
      <section id="penalty-adder" className="guide-section">
        <p className="guide-kicker">{s.penalty.kicker}</p>
        <h2 className="guide-h2">{s.penalty.title}</h2>
        <p className="guide-body">{s.penalty.intro}</p>

        <div className="guide-eq-strip tabular-nums">{s.penalty.formulaPenalty}</div>

        <ul className="guide-list">
          {s.penalty.bullets.map((bullet) => (
            <li key={bullet}>{bullet}</li>
          ))}
        </ul>

        <h3 className="guide-h3">{s.penalty.orderTitle}</h3>
        <div className="guide-card-grid">
          {s.penalty.orderCards.map((card) => (
            <div key={card.label} className="guide-card">
              <p className="hub-field-label">{card.label}</p>
              <p className="guide-card-value">{card.expr}</p>
              <p className="guide-h3">{card.result}</p>
              <p className="guide-body-sm">{card.detail}</p>
            </div>
          ))}
        </div>

        <h3 className="guide-h3">{s.penalty.catTableTitle}</h3>
        <div className="guide-table-wrap">
          <table className="guide-table tabular-nums">
            <thead>
              <tr>
                {s.penalty.catTableCols.map((col) => (
                  <th key={col} scope="col">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {GUIDE_CATEGORY_TIERS.map((row) => (
                <tr key={row.tier}>
                  <td className="is-code">{row.tier}</td>
                  <td className="is-mono">{row.codes.join(', ')}</td>
                  <td>{row.label[locale]}</td>
                  <td className="is-accent">{formatRuleNumber(row.minPenalty, locale)}</td>
                  <td className="is-code">{`+${formatRuleNumber(row.adder2027, locale)}`}</td>
                  <td className="is-mono">{formatRuleNumber(row.maxPenalty, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 05 · First-Year U18 Parent Transition Guide */}
      <section id="u18-parent-guide" className="guide-section">
        <p className="guide-kicker">{s.u18.kicker}</p>
        <h2 className="guide-h2">{s.u18.title}</h2>
        <p className="guide-body">{s.u18.intro}</p>

        <div className="guide-step-grid">
          {s.u18.steps.map((step) => (
            <div key={step.title} className="guide-card">
              <h3 className="guide-h3">{step.title}</h3>
              <p className="guide-body-sm">{step.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 06 · Eastern Canadian Venues & 4 NA Timing Feeds */}
      <section id="eastern-venues" className="guide-section">
        <p className="guide-kicker">{s.venues.kicker}</p>
        <h2 className="guide-h2">{s.venues.title}</h2>
        <p className="guide-body">{s.venues.intro}</p>

        <div className="guide-table-wrap">
          <table className="guide-table tabular-nums">
            <thead>
              <tr>
                {s.venues.tableCols.map((col) => (
                  <th key={col} scope="col">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {GUIDE_EASTERN_VENUES.map((row) => (
                <tr key={row.venue}>
                  <td className="is-code">{row.venue}</td>
                  <td>{row.region[locale]}</td>
                  <td className="is-mono">{row.disciplines}</td>
                  <td>{row.typicalTiers[locale]}</td>
                  <td className="is-mono">{row.timingFeed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h3 className="guide-h3">{s.venues.feedsTitle}</h3>
        <div className="guide-card-grid">
          {GUIDE_SUPPORTED_FEEDS.map((feed) => (
            <div key={feed.host} className="guide-card">
              <p className="hub-field-label">{feed.host}</p>
              <a
                href={feed.url}
                target="_blank"
                rel="noopener noreferrer"
                className="guide-inline-link"
              >
                {feed.name} ↗
              </a>
              <p className="guide-body-sm">{feed.role[locale]}</p>
            </div>
          ))}
        </div>

        <p className="guide-body-sm">{s.venues.attributionNote}</p>
      </section>

      <footer className="guide-footer-box">
        <p className="guide-kicker">{copy.linksHeading}</p>
        <nav className="guide-links-nav" aria-label={copy.linksHeading}>
          {copy.relatedLinks.map((lnk) => (
            <Link key={lnk.href} href={lnk.href} prefetch={false} className="guide-nav-link">
              {lnk.label}
            </Link>
          ))}
        </nav>
      </footer>
    </article>
  );
}
