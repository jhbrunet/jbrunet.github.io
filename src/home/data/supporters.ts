import type { Locale } from './runStore';

/**
 * THE GATES OF THE RUN. One entry here is one gate on /partners and /fr/partenaires.
 *
 * To add a supporter, copy an entry and change it. That is all: the loop gets longer by itself,
 * left and right keep alternating, and the name appears in the list under the scene.
 *
 *   {
 *     id: 'acme',
 *     name: 'Acme',                                  // printed on the cloth when there is no logo
 *     href: 'https://acme.example/',
 *     role: { en: 'Skis', fr: 'Skis' },
 *     gate: { cloth: '#d4001a', ink: '#ffffff' },    // cloth colour, lettering colour
 *   },
 *
 * Optional, inside `gate`:
 *   logo:    '/media/supporters/acme.svg'            // one-colour SVG; the cloth tints it with `ink`,
 *                                                    // the list under the scene shows it in its own fill
 *   band:    { color: '#fbe74a', edge: '#7ecbec' }   // a wide stripe behind the logo, with a thin one under it
 *   pattern: 'hex'                                   // a quiet honeycomb woven into the cloth
 *
 * Optional, beside `gate`: `backers`, the companies that help through this supporter. The first one is
 * printed large every time. The others follow it three at a time (two on a phone), new ones on every lap.
 *
 * Two entries make a loop of two gates. The blank "Your name here" gate lives in the hero, not in the run.
 */
export interface Backer {
  name: string;
  href?: string;
  /** One-colour SVG. Without it, the name is lettered. */
  logo?: string;
  /** Own colour, for the first backer only. The others share the supporter's cloth colour. */
  color?: string;
}

export interface GateDesign {
  cloth: string;
  ink: string;
  logo?: string;
  band?: { color: string; edge?: string };
  pattern?: 'hex';
}

export interface Supporter {
  id: string;
  name: string;
  href?: string;
  role: Record<Locale, string>;
  gate: GateDesign;
  backers?: Backer[];
}

const logo = (file: string) => `/media/supporters/${file}.svg`;

export const SUPPORTERS: Supporter[] = [
  {
    id: 'level',
    name: 'Level',
    href: 'https://levelgloves.com/',
    role: { en: 'Gloves', fr: 'Gants' },
    // The race mitt: black, a yellow band, a sky-blue edge, a cube weave.
    gate: { cloth: '#0c0c0e', ink: '#0c0c0e', logo: logo('level'), band: { color: '#fbe74a', edge: '#7ecbec' }, pattern: 'hex' },
  },
  {
    id: 'garceau',
    name: 'Club de Ski Garceau',
    href: 'https://clubgarceau.ca/',
    role: { en: 'The club where I coach', fr: 'Le club où j’entraîne' },
    gate: { cloth: '#273b5e', ink: '#ffffff', logo: logo('garceau'), band: { color: '#ffffff', edge: '#d15139' } },
    // Patio Design first, followed by the rest of the club's current sponsor banner in banner order.
    // Confirm them with the club each season.
    backers: [
      { name: 'Patio Design', href: 'https://patiodesign.ca/', logo: logo('patio-design'), color: '#da291c' },
      { name: 'Stingray', href: 'https://www.stingray.com/', logo: logo('stingray') },
      { name: 'Lafantaisie', href: 'https://quailafantaisie.com/', logo: logo('lafantaisie') },
      { name: 'Dupin·Després Immobilier', href: 'https://dupindespres.com/', logo: logo('dupin-despres') },
      { name: 'Ricochet', href: 'https://groupericochet.com/', logo: logo('ricochet') },
      { name: 'Dynamix', href: 'https://lescouleursdynamix.com/', logo: logo('dynamix') },
      { name: 'abc stratégies d’assurance', href: 'https://www.abcstrategies.ca/', logo: logo('abc-strategies') },
      { name: 'Solterra', href: 'https://www.solterra.ca/', logo: logo('solterra') },
      { name: 'Mackenzie Placements', href: 'https://www.mackenzieinvestments.com/', logo: logo('mackenzie') },
      { name: 'Kodem', href: 'https://www.kodem.ca/', logo: logo('kodem') },
    ],
  },
];
