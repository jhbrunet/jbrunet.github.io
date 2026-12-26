import type { ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { COMEBACK_LOG_2026, DISCIPLINE_SPLITS, FIS_CURVE_POINTS } from '@/home/data/careerData';
import { getMediaSlot, type MediaSlotId } from '@/home/data/mediaManifest';
import type { Locale } from '@/home/data/runStore';
import { formatDecimal, formatNumericToken } from '@/home/lib/formatLocale';
import '@/home/styles/course.css';
import { CourseRuntime, ShortcutsToggle } from './CourseRuntime';
import { COURSE_SOCIALS, COURSE_STORY, type SeasonGate } from './courseStory';
import { PointsSlope, type SlopePoint } from './PointsSlope';

interface TheCourseProps {
  routeLocale?: Locale;
}

/** Two ski tracks weaving from gate to gate. Each season draws its own stretch; together they are one line. */
function Track({ gate }: { gate: SeasonGate }) {
  const odd = Number(gate) % 2 === 1;
  const paused = gate === '02' || gate === '06';
  const [from, to] = odd ? [30, 70] : [70, 30];
  const curve = (dx: number) =>
    `M${from + dx} 0C${from + dx} 45 ${to + dx} 55 ${to + dx} 100`;
  return (
    <div
      className={`track ${odd ? 'is-right' : 'is-left'} ${paused ? 'is-paused' : ''}`}
      data-connector={gate}
      aria-hidden="true"
    >
      {gate !== '07' && <span className="track-pole" />}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="track-lines" aria-hidden="true">
        <path d={curve(-5)} />
        <path d={curve(5)} />
      </svg>
    </div>
  );
}

/** Plain copy with two rules: *stars* turn italic; "Nor-Am" and "2021–22" never break at their dash. */
function rich(text: string): ReactNode {
  return text.split(/(Nor-Am|\d{4}–\d{2}|\*[^*]+\*)/).map((part, i) => {
    if (/^(Nor-Am|\d{4}–\d{2})$/.test(part)) {
      return (
        <span key={i} className="nowrap">
          {part}
        </span>
      );
    }
    return part.startsWith('*') ? <em key={i}>{part.slice(1, -1)}</em> : part;
  });
}

/** "Apr 09, 2026" reads "Apr 9"; French months take their full abbreviation, as everywhere else on the page. */
function raceDay(date: string, locale: Locale): string {
  const day = date.replace(/,? 2026$/, '').replace(/\b0(\d)\b/, '$1');
  return locale === 'fr' ? day.replace(/\b(jan|avr)\b/, (m) => (m === 'jan' ? 'janv.' : 'avr.')) : day;
}

/** "#1,291" reads "1,291st in the world", "1 291e au monde". */
function worldPlace(rank: string, world: string, locale: Locale): string {
  const digits = rank.replace('#', '');
  if (locale === 'fr') return `${digits.replace(',', '\u00a0')}e ${world}`;
  const n = Number(digits.replace(',', ''));
  const teen = n % 100 > 10 && n % 100 < 14;
  return `${digits}${(!teen && ['', 'st', 'nd', 'rd'][n % 10]) || 'th'} ${world}`;
}

function Season({
  gate,
  locale,
  className = '',
  children,
}: {
  gate: SeasonGate;
  locale: Locale;
  className?: string;
  children?: ReactNode;
}) {
  const story = COURSE_STORY[locale];
  const season = story.seasons[gate];
  const id = `gate-${gate}`;
  return (
    <article
      id={id}
      data-gate-id={gate}
      className={`season ${className}`}
      aria-labelledby={`${id}-when ${id}-title`}
    >
      <div className="season-inner">
        <p id={`${id}-when`} className="season-when tabular-nums">
          <span>
            {story.gate} {gate}
          </span>{' '}
          <span>{season.years}</span>
        </p>
        {gate !== '08' && <Track gate={gate} />}
        <div className="season-body">
          <h2 id={`${id}-title`} className="season-title">
            {rich(season.title)}
          </h2>
          {season.copy && <p className="season-copy">{rich(season.copy)}</p>}
        </div>
        {season.mark && (
          <p className="season-mark tabular-nums">
            <b>{season.mark.value}</b> <span>{season.mark.label}</span>
          </p>
        )}
        {children}
      </div>
    </article>
  );
}

function Photo({
  slot,
  locale,
  sizes,
  className,
}: {
  slot: MediaSlotId;
  locale: Locale;
  sizes: string;
  className: string;
}) {
  const media = getMediaSlot(slot);
  const src = media.webpSrc ?? media.src;
  if (!media.available || !src) return null;
  return (
    <figure className={`story-photo ${className}`}>
      <Image
        src={src}
        alt={media.alt[locale]}
        width={media.width}
        height={media.height}
        loading="lazy"
        quality={85}
        sizes={sizes}
      />
    </figure>
  );
}

export function TheCourse({ routeLocale = 'en' }: TheCourseProps = {}) {
  const locale: Locale = routeLocale;
  const story = COURSE_STORY[locale];
  const { slope, totals, contact, seasons, sheet } = story;

  const points: SlopePoint[] = FIS_CURVE_POINTS.map((p, i) => ({
    id: p.id,
    gs: p.gsPoints,
    tick: slope.ticks[i],
    gsText: formatDecimal(p.gsPoints, locale, 2),
    place: p.isRacePbExtension ? slope.best : worldPlace(p.gsRank, slope.world, locale),
  }));

  return (
    <section id="course-gates" className="course" aria-label={story.courseLabel}>
      <CourseRuntime />

      <aside id="course-telemetry-stage" className="course-line" aria-labelledby="course-heading">
        <header className="course-line-head">
          <h2 id="course-heading">{rich(slope.title)}</h2>
          <p>{slope.lead}</p>
        </header>
        <PointsSlope points={points} chartLabel={slope.chartLabel} name={sheet.giantSlalom} />

        <div id="contextual-bay" className="course-splits tabular-nums">
          <h3 id="splits-heading">{totals.title}</h3>
          <p>{totals.average}</p>
          <details className="course-log">
            <summary>{totals.logTitle}</summary>
            <table aria-labelledby="splits-heading">
              <thead>
                <tr>
                  {totals.cols.map((col) => (
                    <th key={col} scope="col">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {DISCIPLINE_SPLITS.map((row) => (
                  <tr key={row.code}>
                    <th scope="row">{row.code === 'GS' ? sheet.giantSlalom : row.name[locale]}</th>
                    <td>
                      {row.entries} / {row.finishes}
                    </td>
                    <td>{formatNumericToken(row.avgPts, locale)}</td>
                    <td>{formatNumericToken(row.bestPts, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <dl>
              {totals.log.map((entry) => (
                <div key={entry.season}>
                  <dt>{entry.season}</dt> <dd>{rich(entry.notes)}</dd>
                </div>
              ))}
            </dl>
          </details>
        </div>
      </aside>

      <Season gate="01" locale={locale} className="is-brief" />
      <Season gate="02" locale={locale} className="is-brief" />
      <Season gate="03" locale={locale}>
        <Photo
          slot="gate03SuperSeries"
          locale={locale}
          sizes="(max-width: 959px) 100vw, 70vw"
          className="is-champion"
        />
      </Season>
      <Season gate="04" locale={locale}>
        <ul className="story-cells tabular-nums">
          {(seasons['04'].cells ?? []).map((cell) => (
            <li key={cell.detail}>
              <b>{cell.value}</b> <span>{cell.label}</span> <span>{cell.detail}</span>
            </li>
          ))}
        </ul>
      </Season>
      <Season gate="05" locale={locale} className="is-glacier is-night">
        <Photo
          slot="gate05EquipeQuebec"
          locale={locale}
          sizes="(max-width: 959px) 230vw, 115vw"
          className="is-wide"
        />
      </Season>
      <Season gate="06" locale={locale} className="is-brief is-away is-night" />

      <Season gate="07" locale={locale} className="is-sheet is-snow">
        {/* The gate from the hero, already in the browser's cache by the time anyone gets here. */}
        <Image
          src="/media/hero/run-gate.webp"
          alt=""
          width={605}
          height={1334}
          loading="lazy"
          quality={85}
          sizes="(max-aspect-ratio: 5/4) 48vw, 23vw"
          className="sheet-gate"
        />
        <table role="table" className="race-sheet tabular-nums" aria-labelledby="gate-07-title">
          <thead role="rowgroup" className="sr-only">
            <tr role="row">
              {sheet.cols.map((col) => (
                <th key={col} role="columnheader" scope="col">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {COMEBACK_LOG_2026.map((race) => {
              const points = race.points[locale].replace(/ (PB|RECORD)$/, '');
              return (
                <tr key={race.date.en} role="row" className={race.isBest ? 'is-best' : undefined}>
                  <td role="cell">{raceDay(race.date[locale], locale)}</td>
                  <td role="cell">{race.venue}</td>
                  <td role="cell">{/\bSL\b/.test(race.event.en) ? sheet.slalom : sheet.giantSlalom}</td>
                  <td role="cell">{race.result[locale]}</td>
                  <td role="cell">
                    {/\d/.test(points) ? (
                      points
                    ) : (
                      <>
                        <span aria-hidden="true">–</span>
                        <span className="sr-only">{sheet.noPoints}</span>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <Link href={story.raceHref} prefetch={false} className="story-link">
          {story.raceLink}
        </Link>
        <span className="finish-line" aria-hidden="true" />
      </Season>

      <Season gate="08" locale={locale} className="is-coach is-night">
        <Link href={story.coachHref} prefetch={false} className="story-link">
          {story.coachLink}
        </Link>
        <Photo
          slot="gate08MontGarceau"
          locale={locale}
          sizes="(max-width: 959px) 100vw, 50vw"
          className="is-bench"
        />
      </Season>

      <section id="contact" className="contact is-snow" aria-labelledby="contact-title">
        <h2 id="contact-title">{rich(contact.title)}</h2>
        <ul className="contact-routes">
          {contact.routes.map((route) => (
            <li key={route.email}>
              <a href={`mailto:${route.email}`}>
                <span>{route.label}</span> <b>{route.email}</b>
              </a>
            </li>
          ))}
        </ul>
        <div className="contact-foot">
          <ul aria-label={contact.socialsLabel}>
            {COURSE_SOCIALS.map((social) => (
              <li key={social.href}>
                <a href={social.href} target="_blank" rel="noopener noreferrer">
                  {social.label} <span className="sr-only">{contact.newTab}</span>
                </a>
              </li>
            ))}
          </ul>
          <ShortcutsToggle on={story.keys.on} off={story.keys.off} />
        </div>
      </section>
    </section>
  );
}
