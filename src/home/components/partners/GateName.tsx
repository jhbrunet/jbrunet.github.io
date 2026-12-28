'use client';

import Image from 'next/image';
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { BUSINESS_EMAIL, PARTNERS_COPY } from '@/home/data/partnersData';
import type { Locale } from '@/home/data/runStore';
import { printOnCloth } from './clothPrint';

const NAME_MAX = 24;

const GateNameContext = createContext<{ name: string; setName: (name: string) => void }>({
  name: '',
  setName: () => {},
});

/** The brand typed in the hero, shared with every mail link on the page. It never leaves the browser. */
export function GateNameProvider({ children }: { children: ReactNode }) {
  const [name, setName] = useState('');
  return <GateNameContext.Provider value={{ name, setName }}>{children}</GateNameContext.Provider>;
}

function useMailto(locale: Locale): string {
  const { name } = useContext(GateNameContext);
  const { mailSubject, mailSubjectNamed } = PARTNERS_COPY[locale];
  const brand = name.trim();
  // A function, so "$&" in a brand is not read as a replacement pattern.
  const subject = brand ? mailSubjectNamed.replace('{name}', () => brand) : mailSubject;
  return `mailto:${BUSINESS_EMAIL}?subject=${encodeURIComponent(subject)}`;
}

/** The hero's gate. Its cloth stays blank until someone writes on it. */
export function NamedGate() {
  const { name } = useContext(GateNameContext);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let live = true;
    const draw = () => {
      if (live && canvas.current) printOnCloth(canvas.current, name.trim());
    };
    draw();
    // The poster font is only fetched once something asks for it.
    void document.fonts?.ready.then(draw);
    return () => {
      live = false;
    };
  }, [name]);

  return (
    <div className="named-gate" aria-hidden="true">
      <Image
        src="/media/hero/run-gate.webp"
        alt=""
        width={605}
        height={1334}
        quality={90}
        sizes="(max-width: 959px) 90vw, 46vw"
        priority
        className="named-gate-img"
      />
      <canvas ref={canvas} className="named-gate-print" />
      {name.trim() === '' && <span className="named-gate-caret" />}
    </div>
  );
}

export function GateNameField({ locale }: { locale: Locale }) {
  const { name, setName } = useContext(GateNameContext);
  const { hero } = PARTNERS_COPY[locale];
  const id = useId();
  const mailto = useMailto(locale);
  const brand = name.trim();

  return (
    <div className="gate-name">
      <label htmlFor={id}>{hero.label}</label>
      <input
        id={id}
        type="text"
        value={name}
        maxLength={NAME_MAX}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="done"
        aria-describedby={`${id}-hint`}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
      <p id={`${id}-hint`}>{hero.hint}</p>
      <div className="gate-name-next">
        <a href={mailto} className="gate-name-mail">
          {brand ? hero.mailNamed.replace('{name}', () => brand) : hero.mail}
        </a>
        <a href="#kit" className="story-link is-down">
          {hero.kit}
        </a>
      </div>
    </div>
  );
}

/** The last heading, addressed to the name on the gate once there is one. */
export function ContactTitle({ locale }: { locale: Locale }) {
  const { name } = useContext(GateNameContext);
  const { title, titleNamed } = PARTNERS_COPY[locale].contact;
  const [before, after] = titleNamed;
  const brand = name.trim();
  return brand ? (
    <>
      <span className="nowrap">{before}</span> <em>{/[.!?]$/.test(brand) ? brand : brand + after}</em>
    </>
  ) : (
    <>
      {title[0]}
      <em>{title[1]}</em>
    </>
  );
}

export function PartnerMail({ locale }: { locale: Locale }) {
  return (
    <a href={useMailto(locale)} className="partner-mail">
      {BUSINESS_EMAIL}
    </a>
  );
}
