import Link from 'next/link';
import type { Locale } from '@/home/data/runStore';
import { DUALITY_BAND_COPY } from './homeEditorialData';

interface EditorialDualityBandProps {
  routeLocale?: Locale;
}

export function EditorialDualityBand({
  routeLocale = 'en',
}: EditorialDualityBandProps) {
  const copy = DUALITY_BAND_COPY[routeLocale];

  return (
    <section
      id="manifesto-duality"
      className="duality-band contrast-band"
      aria-labelledby="duality-manifesto-heading"
    >
      <div className="duality-watermark" aria-hidden="true" translate="no">
        {copy.watermark}
      </div>

      <div className="duality-inner">
        <div className="duality-manifesto">
          <div className="duality-manifesto-lead">
            <div className="duality-kicker">{copy.kicker}</div>
            <h2 id="duality-manifesto-heading" className="duality-quote">
              {copy.quote}
            </h2>
          </div>
          <div className="duality-principles">
            {copy.principles.map((p) => (
              <div key={p.index} className="duality-principle">
                <span className="duality-principle-idx tabular-nums">
                  {p.index}
                </span>
                <div className="duality-principle-body">
                  <h3 className="duality-principle-title">{p.title}</h3>
                  <p className="duality-principle-text">{p.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="duality-split">
          {/* ON SNOW / SUR NEIGE */}
          <div className="duality-col is-on-snow">
            <div className="duality-col-head">
              <span className="duality-col-eyebrow">{copy.onSnow.eyebrow}</span>
              <h3 className="duality-col-title">
                <span className="duality-title-sans">
                  {copy.onSnow.titleTop}
                </span>{' '}
                <span className="duality-title-serif">
                  {copy.onSnow.titleBottom}
                </span>
              </h3>
            </div>
            <p className="duality-col-summary">{copy.onSnow.summary}</p>
            <ul className="duality-bullet-list">
              {copy.onSnow.bullets.map((b) => (
                <li key={b} className="duality-bullet-item">
                  {b}
                </li>
              ))}
            </ul>
            <ul className="duality-link-index">
              {copy.onSnow.links.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    prefetch={false}
                    className="duality-index-link"
                  >
                    <span className="duality-index-num tabular-nums">
                      {item.index}
                    </span>
                    <span className="duality-index-copy">
                      <span className="duality-index-title">{item.title}</span>
                      <span className="duality-index-desc">{item.desc}</span>
                    </span>
                    <span className="duality-index-arrow" aria-hidden="true">
                      →
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* OFF SNOW / HORS NEIGE */}
          <div className="duality-col is-off-snow">
            <div className="duality-col-head">
              <div className="duality-eyebrow-row">
                <span className="duality-col-eyebrow">
                  {copy.offSnow.eyebrow}
                </span>
                <span className="duality-rd-badge">{copy.offSnow.badge}</span>
              </div>
              <h3 className="duality-col-title">
                <span className="duality-title-sans">
                  {copy.offSnow.titleTop}
                </span>{' '}
                <span className="duality-title-serif">
                  {copy.offSnow.titleBottom}
                </span>
              </h3>
            </div>
            <p className="duality-col-summary">{copy.offSnow.summary}</p>
            <ul className="duality-bullet-list">
              {copy.offSnow.bullets.map((b) => (
                <li key={b} className="duality-bullet-item">
                  {b}
                </li>
              ))}
            </ul>
            <ul className="duality-link-index">
              {copy.offSnow.links.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    prefetch={false}
                    className="duality-index-link"
                  >
                    <span className="duality-index-num tabular-nums">
                      {item.index}
                    </span>
                    <span className="duality-index-copy">
                      <span className="duality-index-title">{item.title}</span>
                      <span className="duality-index-desc">{item.desc}</span>
                    </span>
                    <span className="duality-index-arrow" aria-hidden="true">
                      →
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
