import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { SiteHeader } from '@/home/components/SiteHeader';
import { SiteLegalFooter } from '@/home/components/SiteLegalFooter';
import { COURSE_SOCIALS, COURSE_STORY } from '@/home/components/courseStory';
import { getMediaSlot } from '@/home/data/mediaManifest';
import { BUSINESS_EMAIL, PARTNERS_COPY, PRESS_BIO } from '@/home/data/partnersData';
import type { Locale } from '@/home/data/runStore';
import { SUPPORTERS } from '@/home/data/supporters';
import '@/home/styles/course.css';
import '@/home/styles/partners.css';
import { buildPartnersJsonLd } from '@/data/seoData';
import { ContactTitle, GateNameField, GateNameProvider, NamedGate, PartnerMail } from './GateName';
import { CopyButton, PrintButton } from './KitActions';
import { SupportersRun } from './run/SupportersRun';

/** *Stars* turn italic, as on the home page. */
function rich(text: string): ReactNode {
  return text
    .split(/(\*[^*]+\*)/)
    .map((part, i) => (part.startsWith('*') ? <em key={i}>{part.slice(1, -1)}</em> : part));
}

/** Keeps a season such as 2024–25 on one line. The text to copy stays untouched. */
function seasons(text: string): ReactNode {
  return text.split(/(\d{4}–\d{2})/).map((part, i) =>
    i % 2 ? (
      <span key={i} className="nowrap">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

export function PartnersPage({ locale }: { locale: Locale }) {
  const { hero, supporters, photoCaption, offers, kit, contact, copied, copyFailed } = PARTNERS_COPY[locale];
  const { contact: shared } = COURSE_STORY[locale];
  const other: Locale = locale === 'fr' ? 'en' : 'fr';
  /** A name, linked when there is somewhere to go. */
  const outside = (name: ReactNode, href?: string) =>
    href ? (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {name} <span className="sr-only">{shared.newTab}</span>
      </a>
    ) : (
      name
    );
  /** A supporter's own mark, or its name in poster letters when it has none. */
  const signed = (name: string, logo?: string) =>
    logo ? <img src={logo} alt={name} loading="lazy" decoding="async" /> : <span className="run-lettered">{name}</span>;
  const race = getMediaSlot('gate03SuperSeries');
  const portrait = getMediaSlot('heroPortrait');

  return (
    <div className="course-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(buildPartnersJsonLd(locale)) }}
      />
      <SiteHeader routeLocale={locale} currentPath={locale === 'fr' ? '/fr/partenaires' : '/partners'} />
      <main id="start-gate" className="course-main vt-page-main">
        <GateNameProvider>
          <div className="course partners">
            <section className="name-here is-snow" aria-labelledby="partners-title">
              <NamedGate />
              <h1 id="partners-title">
                <span className="name-here-kicker">{hero.kicker}</span>{' '}
                <span className="name-here-title">{rich(hero.title)}</span>
              </h1>
              <div className="name-here-foot">
                <p className="name-here-lead">{hero.lead}</p>
                <GateNameField locale={locale} />
              </div>
            </section>

            <section className="run is-snow" aria-labelledby="supporters-title">
              <h2 id="supporters-title">{rich(supporters.title)}</h2>
              <div className="run-view">
                <picture>
                  <source media="(max-width: 599px)" srcSet="/media/supporters/run-still-s.webp" />
                  <img src="/media/supporters/run-still.webp" alt={supporters.alt} loading="lazy" decoding="async" />
                </picture>
                <SupportersRun pause={supporters.pause} play={supporters.play} />
              </div>
              <p className="run-credit">{supporters.credit}</p>
              <ul className="run-names">
                {SUPPORTERS.map((who) => (
                  <li key={who.id} data-gate={who.id}>
                    <h3>{outside(signed(who.name, who.gate.logo), who.href)}</h3>
                    <p>{who.role[locale]}</p>
                    {who.backers && (
                      <>
                        <h4>{supporters.behind}</h4>
                        <ul>
                          {who.backers.map((backer) => (
                            <li key={backer.name}>{outside(signed(backer.name, backer.logo), backer.href)}</li>
                          ))}
                        </ul>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </section>

            <section className="offers is-snow" aria-labelledby="offers-title">
              <header className="offers-head">
                <h2 id="offers-title">{rich(offers.title)}</h2>
                <p>{offers.lead}</p>
              </header>
              <ul>
                {offers.items.map((item) => (
                  <li key={item.title} className="offer">
                    <h3>{item.title}</h3>
                    <div className="offer-text">
                      <p>{item.copy}</p>
                      {item.links && (
                        <p className="offer-links">
                          {item.links.map((link) => (
                            <Link key={link.href} href={link.href} className="story-link">
                              {link.label}
                            </Link>
                          ))}
                        </p>
                      )}
                    </div>
                    <p className="offer-mark tabular-nums">
                      <b>{item.mark}</b> <span>{item.markLabel}</span>
                    </p>
                  </li>
                ))}
              </ul>
            </section>

            {race.webpSrc && (
              <figure className="race-photo is-night">
                <Image
                  src={race.webpSrc}
                  alt={race.alt[locale]}
                  width={race.width}
                  height={race.height}
                  loading="lazy"
                  quality={85}
                  sizes="100vw"
                />
                <figcaption>{photoCaption}</figcaption>
              </figure>
            )}

            <section id="kit" className="kit is-night" aria-labelledby="kit-title">
              {portrait.webpSrc && (
                <figure className="kit-portrait">
                  <Image
                    src={portrait.webpSrc}
                    alt={portrait.alt[locale]}
                    width={portrait.width}
                    height={portrait.height}
                    loading="lazy"
                    quality={85}
                    sizes="(max-width: 959px) 100vw, 46vw"
                  />
                </figure>
              )}
              <div className="kit-bio">
                <h2 id="kit-title">{rich(kit.title)}</h2>
                <p className="kit-print-head">
                  <b>Julian Hyun Brunet</b> <span>{kit.printRole}</span>
                </p>
                <blockquote>
                  <p>{seasons(PRESS_BIO[locale])}</p>
                </blockquote>
                <div className="kit-actions">
                  <CopyButton text={PRESS_BIO[locale]} label={kit.copyBio} copied={copied} failed={copyFailed} />
                  <CopyButton text={PRESS_BIO[other]} label={kit.copyOtherBio} copied={copied} failed={copyFailed} />
                </div>
              </div>
              <div className="kit-facts">
                <h3>{kit.factsLabel}</h3>
                <dl>
                  {kit.facts.map((fact) => (
                    <div key={fact.label}>
                      <dt>{fact.label}</dt>
                      <dd>
                        <b className="tabular-nums">{fact.value}</b>{' '}
                        {fact.href ? (
                          <a href={fact.href} target="_blank" rel="noopener noreferrer">
                            {fact.note} <span className="sr-only">{shared.newTab}</span>
                          </a>
                        ) : (
                          <span>{fact.note}</span>
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
                <div className="kit-foot">
                  <PrintButton label={kit.print} />
                  <p>{kit.photos}</p>
                </div>
              </div>
            </section>

            <section id="contact" className="contact is-cloth" aria-labelledby="contact-title">
              <svg className="cloth-hem" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
                <path d="M0 0H1000V4C880 20 760 52 620 74C440 102 210 104 0 84Z" />
              </svg>
              <h2 id="contact-title"><ContactTitle locale={locale} /></h2>
              <p className="contact-copy">{contact.copy}</p>
              <PartnerMail locale={locale} />
              <div className="kit-actions">
                <CopyButton text={BUSINESS_EMAIL} label={contact.copyEmail} copied={copied} failed={copyFailed} />
              </div>
              <div className="contact-foot">
                <ul aria-label={shared.socialsLabel}>
                  {COURSE_SOCIALS.map((social) => (
                    <li key={social.href}>
                      <a href={social.href} target="_blank" rel="noopener noreferrer">
                        {social.label} <span className="sr-only">{shared.newTab}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          </div>
        </GateNameProvider>
        <SiteLegalFooter routeLocale={locale} />
      </main>
    </div>
  );
}
