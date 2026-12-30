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
 * printed large every time. The others follow it four at a time (two on a phone), new ones on every lap.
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
    // Patio Design first: it is the largest. The others are the names on the club's own page
    // (clubgarceau.ca/fr/sponsors, last archived on March 8, 2026). Confirm them with the club each season.
    backers: [
      { name: 'Patio Design', href: 'https://patiodesign.ca/', logo: logo('patio-design'), color: '#da291c' },
      { name: 'ACDF Architecture', href: 'https://acdf.ca/', logo: logo('acdf') },
      { name: 'Aviseo', href: 'https://aviseo.ca/', logo: logo('aviseo') },
      { name: 'BIRDZ', href: 'https://birdz.ca/', logo: logo('birdz') },
      { name: 'Cadrin & Co', href: 'https://www.cadrin-co.com/' },
      { name: 'Centre dentaire et d’implantologie Boucherville', href: 'https://www.dentisteboucherville.com/', logo: logo('boucherville') },
      { name: 'Couche-Tard', href: 'https://www.couche-tard.com/', logo: logo('couche-tard') },
      { name: 'Délices d’Autrefois', href: 'https://delicesdautrefois.ca/', logo: logo('delices') },
      { name: 'Desjardins', href: 'https://www.desjardins.com/', logo: logo('desjardins') },
      { name: 'HEC3', href: 'https://www.hec3.com/', logo: logo('hec3') },
      { name: 'JOVACO', href: 'https://www.jovaco.com/', logo: logo('jovaco') },
      { name: 'McGill St-Laurent', href: 'https://mcgillstlaurent.com/', logo: logo('mcgill-st-laurent') },
      { name: 'Monette Barakett', href: 'https://monette-barakett.com/', logo: logo('monette-barakett') },
      { name: 'Richard Jolicoeur architecte', href: 'https://richardjolicoeurarchitecte.ca/', logo: logo('richard-jolicoeur') },
      { name: 'Stingray', href: 'https://www.stingray.com/', logo: logo('stingray') },
      { name: 'Surfacex', href: 'https://surfacex.com/', logo: logo('surfacex') },
      { name: 'Technoflex International', href: 'https://technoflexintl.com/', logo: logo('technoflex') },
    ],
  },
];
