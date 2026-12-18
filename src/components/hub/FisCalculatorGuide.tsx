import Link from 'next/link';
import type { Locale } from '@/data/runStore';
import {
  CALC_GUIDE_COPY,
  FIS_CATEGORY_FLOORS,
  FIS_DISCIPLINE_TABLE,
} from '@/data/seoData';
import { formatNumericToken } from '@/lib/formatLocale';

interface FisCalculatorGuideProps {
  locale: Locale;
}

/**
 * Pure Server Component (zero client JS) rendering authoritative, crawlable
 * 2026/27 FIS Alpine Points formulas, F-value tables, category penalty floors,
 * and native <details> FAQ accordions directly below the interactive calculator.
 */
export function FisCalculatorGuide({ locale }: FisCalculatorGuideProps) {
  const copy = CALC_GUIDE_COPY[locale];

  return (
    <article
      className="hub-container fis-guide-shell"
      aria-label={copy.formulaTitle}
    >
      {/* 01 · Formula + Worked Example */}
      <section id="fis-formula" className="fis-guide-section">
        <p className="fis-guide-kicker">{copy.formulaKicker}</p>{' '}
        <h2 className="fis-guide-h2">{copy.formulaTitle}</h2>
        <p className="fis-guide-lead">{copy.formulaLead}</p>

        <div className="fis-guide-formula-grid">
          <div className="fis-guide-formula-card">
            <div className="fis-guide-eq tabular-nums">{copy.formulaExpr}</div>
            <div className="fis-guide-eq-sub">{copy.totalExpr}</div>
            <dl className="fis-guide-vars">
              {copy.formulaVars.map((v) => (
                <div key={v.sym} className="fis-guide-var-row">
                  <dt className="fis-guide-var-sym">{v.sym}</dt>{' '}
                  <dd className="fis-guide-var-desc">{v.desc}</dd>{' '}
                </div>
              ))}
            </dl>
          </div>

          <div className="fis-guide-worked-card">
            <h3 className="fis-guide-h3">{copy.workedTitle}</h3>
            <p className="fis-guide-body">{copy.workedBody}</p>
          </div>
        </div>
      </section>

      {/* 02 · Official 2026/27 F-Values & Best-3 Table */}
      <section id="fis-f-values" className="fis-guide-section">
        <p className="fis-guide-kicker">{copy.fTableKicker}</p>{' '}
        <h2 className="fis-guide-h2">{copy.fTableTitle}</h2>

        <div className="fis-guide-table-wrap">
          <table className="fis-guide-table tabular-nums">
            <thead>
              <tr>
                {copy.fTableCols.map((col) => (
                  <th key={col} scope="col">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {FIS_DISCIPLINE_TABLE.map((row) => (
                <tr key={row.code}>
                  <td className="is-code">{row.code}</td>
                  <td>{row.name[locale]}</td>
                  <td className="is-accent">{row.fValue}</td>
                  <td>{formatNumericToken(row.maxPoints, locale)}</td>
                  <td>{formatNumericToken(row.doubleMax, locale)}</td>
                  <td>{row.listSlots2027[locale]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 03 · 2026/27 Penalty Formula & Category Floors */}
      <section id="fis-penalty-rules" className="fis-guide-section">
        <p className="fis-guide-kicker">{copy.penaltyKicker}</p>{' '}
        <h2 className="fis-guide-h2">{copy.penaltyTitle}</h2>

        <div className="fis-guide-eq-strip tabular-nums">{copy.penaltyExpr}</div>

        <ul className="fis-guide-list">
          {copy.penaltyBullets.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>

        <h3 className="fis-guide-h3 fis-guide-subtable-title">
          {copy.catTableTitle}
        </h3>
        <div className="fis-guide-table-wrap">
          <table className="fis-guide-table tabular-nums">
            <thead>
              <tr>
                {copy.catTableCols.map((col) => (
                  <th key={col} scope="col">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {FIS_CATEGORY_FLOORS.map((row) => (
                <tr key={row.level}>
                  <td className="is-code">{row.level}</td>
                  <td className="is-mono">{row.codes}</td>
                  <td>{row.label[locale]}</td>
                  <td className="is-accent">{formatNumericToken(row.minPenalty, locale)}</td>
                  <td>{formatNumericToken(row.adder2027, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 04 · FAQ Accordion (Matches FAQPage JSON-LD 1:1) */}
      <section id="fis-faq" className="fis-guide-section">
        <p className="fis-guide-kicker">{copy.faqKicker}</p>{' '}
        <h2 className="fis-guide-h2">{copy.faqTitle}</h2>

        <div className="fis-guide-faq-list">
          {copy.faqs.map((item) => (
            <details key={item.q} className="fis-guide-faq-item">
              <summary className="fis-guide-faq-q">{item.q}</summary>{' '}
              <p className="fis-guide-faq-a">
                {item.a}
                {item.link && (
                  <>
                    {' '}
                    <Link href={item.link.href} prefetch={false} className="fis-guide-link">
                      {item.link.label}
                    </Link>
                  </>
                )}
              </p>{' '}
            </details>
          ))}
        </div>
      </section>

      {/* Author Attribution & Internal Link Hub */}
      <footer className="fis-guide-author">
        <p className="fis-guide-kicker">{copy.authorKicker}</p>{' '}
        <p className="fis-guide-body">{copy.authorBio}</p>
        <nav
          className="fis-guide-links"
          aria-label={locale === 'en' ? 'Related jbrunet.com pages' : 'Pages associées jbrunet.com'}
        >
          {copy.authorLinks.map((lnk) => (
            <span key={lnk.href}>
              <Link href={lnk.href} prefetch={false} className="fis-guide-link">
                {lnk.label}
              </Link>{' '}
            </span>
          ))}
        </nav>
      </footer>
    </article>
  );
}
