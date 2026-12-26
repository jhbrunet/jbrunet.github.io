import type { ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  COMEBACK_LOG_2026,
  COURSE_COPY,
  DISCIPLINE_SPLITS,
  FIS_CURVE_POINTS,
} from '@/data/careerData';
import { getMediaSlot, type MediaSlotId } from '@/data/mediaManifest';
import type { Locale } from '@/data/runStore';
import { formatDecimal, formatNumericToken } from '@/lib/formatLocale';
import '@/styles/course.css';
import { CourseRuntime, ShortcutsToggle } from './CourseRuntime';
import { COURSE_SOCIALS, COURSE_STORY, type SeasonGate, type StoryCell } from './courseStory';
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
    <div className={`track ${odd ? 'is-right' : 'is-left'}`} data-connector={gate} aria-hidden="true">
      <span className="track-pole" />
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className={`track-lines ${paused ? 'is-paused' : ''}`}
        aria-hidden="true"
      >
        <path d={curve(-3)} />
        <path d={curve(3)} />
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
  return (
    <article id={`gate-${gate}`} data-gate-id={gate} className={`season ${className}`}>
      <div className="season-inner">
        <p className="season-when tabular-nums">
          <span>
            {story.gate} {gate}
          </span>{' '}
          <span>{season.years}</span>
        </p>
        <Track gate={gate} />
        <div className="season-body">
          <h2 className="season-title">{rich(season.title)}</h2>
          <p className="season-copy">{rich(season.copy)}</p>
        </div>
        {season.mark && (
          <p className="season-mark tabular-nums">
            <b>{season.mark.value}</b> <span>{season.mark.label}</span>
          </p>
        )}
        {children && <div className="season-extra">{children}</div>}
      </div>
    </article>
  );
}

function Cells({ cells }: { cells: StoryCell[] }) {
  return (
    <ul className="story-cells tabular-nums">
      {cells.map((cell) => (
        <li key={cell.label + cell.detail}>
          <b>{cell.value}</b> <span>{cell.label}</span> <span>{rich(cell.detail)}</span>
        </li>
      ))}
    </ul>
  );
}

function Results({
  locale,
  gate,
  rows,
}: {
  locale: Locale;
  gate: SeasonGate;
  rows: { k: string; v: string }[];
}) {
  const story = COURSE_STORY[locale];
  return (
    <details className="story-results">
      <summary>
        <span>
          {story.seasonNotes} <span className="sr-only">{story.seasons[gate].years}</span>
        </span>
      </summary>
      <dl className="tabular-nums">
        {rows.map((row) => (
          <div key={row.k + row.v}>
            <dt>{row.k}</dt> <dd>{row.v}</dd>
          </div>
        ))}
      </dl>
    </details>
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
  const { slope, contact, seasons } = story;
  const log = COURSE_COPY[locale].gates;

  const points: SlopePoint[] = FIS_CURVE_POINTS.map((p, i) => ({
    id: p.id,
    gs: p.gsPoints,
    sl: p.slPoints,
    tick: slope.ticks[i],
    gsText: formatDecimal(p.gsPoints, locale, 2),
    slText: p.slPoints === null ? null : `${slope.slalom} ${formatDecimal(p.slPoints, locale, 2)}`,
    place: p.isRacePbExtension
      ? slope.finish
      : locale === 'fr'
        ? `${p.gsRank.slice(1).replace(',', '\u00a0')}e ${slope.world}`
        : `${p.gsRank} ${slope.world}`,
  }));

  return (
    <section id="course-gates" className="course" aria-label={story.courseLabel}>
      <CourseRuntime />

      <aside id="course-telemetry-stage" className="course-line" aria-labelledby="course-heading">
        <header className="course-line-head">
          <h2 id="course-heading">{rich(slope.title)}</h2>
          <p>{slope.lead}</p>
        </header>
        <PointsSlope points={points} chartLabel={slope.chartLabel} name={slope.giantSlalom} />

        <div id="contextual-bay" className="course-splits tabular-nums">
          <div>
            <h3 id="splits-heading">{slope.splitsCaption}</h3>
            <p>
              {slope.splitsTotals}. {slope.splitsNote}
            </p>
            <p>{rich(slope.averageNote)}</p>
          </div>
          <table aria-labelledby="splits-heading">
            <thead>
              <tr>
                {slope.splitsCols.map((col) => (
                  <th key={col} scope="col">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {DISCIPLINE_SPLITS.map((row) => (
                <tr key={row.code}>
                  <th scope="row">{row.name[locale]}</th>
                  <td>
                    {row.entries} / {row.finishes}
                  </td>
                  <td>{row.top10}</td>
                  <td>{formatNumericToken(row.avgPts, locale)}</td>
                  <td>{formatNumericToken(row.bestPts, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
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
        <Results locale={locale} gate="03" rows={[...log.g03.rows]} />
      </Season>
      <Season gate="04" locale={locale}>
        <Cells cells={seasons['04'].cells ?? []} />
        <Results
          locale={locale}
          gate="04"
          rows={[...log.g04.leftRows.map((row) => ({ k: row.d, v: row.r })), ...log.g04.rightRows]}
        />
      </Season>
      <Season gate="05" locale={locale} className="is-glacier">
        <Photo slot="gate05EquipeQuebec" locale={locale} sizes="(max-width: 959px) 300vw, 115vw" className="is-wide" />
        <Cells cells={seasons['05'].cells ?? []} />
        <Results locale={locale} gate="05" rows={[...log.g05.blocks]} />
      </Season>
      <Season gate="06" locale={locale} />

      <Season gate="07" locale={locale} className="is-sheet contrast-band">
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
        <table role="table" className="race-sheet tabular-nums">
          <thead className="sr-only">
            <tr>
              {log.g07.cols.map((col) => (
                <th key={col} scope="col">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {COMEBACK_LOG_2026.map((race) => (
              <tr key={race.date.en} role="row" className={race.isBest ? 'is-best' : undefined}>
                <td role="cell">{raceDay(race.date[locale], locale)}</td>
                <td role="cell">{race.venue}</td>
                <td role="cell">{race.event[locale]}</td>
                <td role="cell">{race.result[locale]}</td>
                <td role="cell">{race.points[locale].replace(/ (PB|RECORD)$/, '')}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Link href={story.raceHref} prefetch={false} className="story-link">
          {story.raceLink}
        </Link>
      </Season>

      <Season gate="08" locale={locale} className="is-coach">
        <Link href={story.coachHref} prefetch={false} className="story-link">
          {story.coachLink}
        </Link>
        <Photo
          slot="gate08MontGarceau"
          locale={locale}
          sizes="(max-width: 959px) 100vw, 40vw"
          className="is-bench"
        />
      </Season>

      <div id="contact" className="contact">
        <h2>{rich(contact.title)}</h2>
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
                  {social.label}
                </a>
              </li>
            ))}
          </ul>
          <ShortcutsToggle on={story.keys.on} off={story.keys.off} />
        </div>
      </div>
    </section>
  );
}
