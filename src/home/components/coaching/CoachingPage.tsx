import Image from 'next/image';
import type { ReactNode } from 'react';
import { SiteHeader } from '@/home/components/SiteHeader';
import { SiteLegalFooter } from '@/home/components/SiteLegalFooter';
import { COURSE_SOCIALS, COURSE_STORY } from '@/home/components/courseStory';
import { COACHING_COPY, COACH_EMAIL } from '@/home/data/coachingData';
import { getMediaSlot } from '@/home/data/mediaManifest';
import type { Locale } from '@/home/data/runStore';
import '@/home/styles/course.css';
import '@/home/styles/coaching.css';
import { buildCoachingJsonLd } from '@/data/seoData';
import { CoursesToSet } from './CoursesToSet';

/** *Stars* turn italic, as on the home page. */
function rich(text: string): ReactNode {
  return text
    .split(/(\*[^*]+\*)/)
    .map((part, i) => (part.startsWith('*') ? <em key={i}>{part.slice(1, -1)}</em> : part));
}

function Gate({ className, sizes, priority = false }: { className: string; sizes: string; priority?: boolean }) {
  return (
    <Image
      src="/media/hero/run-gate.webp"
      alt=""
      width={605}
      height={1334}
      quality={85}
      sizes={sizes}
      priority={priority}
      className={className}
    />
  );
}

/** Two ski tracks along one curve. */
const EARLY = [
  'M150 -10C420 30 772 60 782 300C788 452 600 560 330 650',
  'M150 6C412 46 754 74 764 300C770 440 588 546 318 634',
];
const LATE = 'M150 -2C360 110 640 236 800 420C900 536 760 612 560 650';

export function CoachingPage({ locale }: { locale: Locale }) {
  const { hero, method, proof, courses } = COACHING_COPY[locale];
  const { contact } = COURSE_STORY[locale];
  const glacier = getMediaSlot('gate05EquipeQuebec');

  return (
    <div className="course-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(buildCoachingJsonLd(locale)) }}
      />
      <SiteHeader routeLocale={locale} currentPath={locale === 'fr' ? '/fr/coaching' : '/coaching'} />
      <main id="start-gate" className="course-main vt-page-main">
        <div className="course coaching">
          <section className="unset is-snow" aria-labelledby="coaching-title">
            <div className="unset-hill" aria-hidden="true">
              <Gate className="unset-gate is-third" sizes="6vw" />
              <Gate className="unset-gate is-second" sizes="12vw" />
              <Gate className="unset-gate is-first" sizes="(max-width: 959px) 44vw, 25vw" priority />
            </div>
            <h1 id="coaching-title">
              <span className="unset-kicker">{hero.kicker}</span>{' '}
              <span className="unset-title">{rich(hero.title)}</span>
            </h1>
            <div className="unset-foot">
              <p>{hero.lead}</p>
              <a href="#courses" className="story-link is-down">
                {hero.cta}
              </a>
            </div>
          </section>

          <section className="method is-snow" aria-labelledby="method-title">
            <div className="method-text">
              <h2 id="method-title">{rich(method.title)}</h2>
              <p>{method.copy}</p>
            </div>
            <figure className="turn">
              <svg viewBox="0 0 1000 640" className="turn-lines" role="img" aria-label={method.drawing}>
                <path d={LATE} className="turn-late" />
                {EARLY.map((d) => (
                  <path key={d} d={d} className="turn-early" />
                ))}
                <circle cx="684" cy="141" r="9" className="turn-press is-early" />
                <circle cx="833" cy="485" r="9" className="turn-press is-late" />
              </svg>
              <Gate className="turn-gate" sizes="(max-width: 959px) 24vw, 14vw" />
              <figcaption>
                <span className="turn-label is-early">{method.early}</span>{' '}
                <span className="turn-label is-late">{method.late}</span>
              </figcaption>
            </figure>
            <ul className="method-steps">
              {method.steps.map((step) => (
                <li key={step.title}>
                  <h3>{step.title}</h3>
                  <p>{step.copy}</p>
                </li>
              ))}
            </ul>
          </section>

          <section className="proof is-night" aria-labelledby="proof-title">
            <div className="proof-row">
              <div>
                <h2 id="proof-title">{rich(proof.title)}</h2>
                <p>{proof.copy}</p>
              </div>
              <p className="season-mark tabular-nums">
                <b>{proof.mark}</b> <span>{proof.markLabel}</span>
              </p>
            </div>
            {glacier.webpSrc && (
              <figure className="story-photo is-wide">
                <Image
                  src={glacier.webpSrc}
                  alt={glacier.alt[locale]}
                  width={glacier.width}
                  height={glacier.height}
                  loading="lazy"
                  quality={85}
                  sizes="(max-width: 959px) 230vw, 115vw"
                />
              </figure>
            )}
          </section>

          <section id="courses" className="courses is-night" aria-labelledby="courses-title">
            <header className="courses-head">
              <h2 id="courses-title">{rich(courses.title)}</h2>
              <div>
                <p>{courses.lead}</p>
                <p className="courses-terms">{courses.terms}</p>
              </div>
            </header>
            <CoursesToSet locale={locale} />
            <span className="finish-line" aria-hidden="true" />
          </section>

          <section id="contact" className="contact is-snow" aria-labelledby="contact-title">
            <h2 id="contact-title">{rich(contact.title)}</h2>
            <a href={`mailto:${COACH_EMAIL}`} className="coach-mail">
              {COACH_EMAIL}
            </a>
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
            </div>
          </section>
        </div>
        <SiteLegalFooter routeLocale={locale} />
      </main>
    </div>
  );
}
