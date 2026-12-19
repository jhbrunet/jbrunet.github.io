import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import robots from '@/app/robots';
import sitemap from '@/app/sitemap';
import { buildLegalJsonLd } from '@/data/legalData';
import {
  buildCalculatorJsonLd,
  buildCoachingJsonLd,
  buildGuideJsonLd,
  buildHomeJsonLd,
  buildHubJsonLd,
  buildPartnersJsonLd,
  buildRootGraphJsonLd,
  CALC_GUIDE_COPY,
  HUB_SEO_FOOTER_BY_LOCALE,
  PERSON_IDENTITY,
  serializeJsonLd,
} from '@/data/seoData';
import {
  buildClusterAlternates,
  buildClusterHreflangMap,
  CANONICAL_PATHS,
  CANONICAL_ROUTE_CLUSTERS,
  CANONICAL_ROUTES,
  NON_INDEXABLE_PATHS,
  SITE_URL,
  toAbsoluteUrl,
} from '@/lib/routes';

function walkFiles(dir: string, exts: string[], out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, exts, out);
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

describe('C10/C11 Central Routes & Reciprocal hreflang', () => {
  it('registers exactly 8 route clusters (16 canonical EN/FR-CA routes: 14 core + 2 pillar guides)', () => {
    expect(CANONICAL_ROUTE_CLUSTERS).toHaveLength(8);
    expect(CANONICAL_ROUTES).toHaveLength(16);
    expect(CANONICAL_PATHS).toHaveLength(16);
    expect(new Set(CANONICAL_PATHS).size).toBe(16);
  });

  it('emits self-canonical URL and symmetrical 5-tag reciprocal hreflang for every route', () => {
    for (const cluster of CANONICAL_ROUTE_CLUSTERS) {
      const enAlt = buildClusterAlternates(cluster.id, 'en');
      const frAlt = buildClusterAlternates(cluster.id, 'fr');

      expect(enAlt.canonical).toBe(toAbsoluteUrl(cluster.en));
      expect(frAlt.canonical).toBe(toAbsoluteUrl(cluster.fr));

      const expectedMap = {
        'en-CA': toAbsoluteUrl(cluster.en),
        en: toAbsoluteUrl(cluster.en),
        'fr-CA': toAbsoluteUrl(cluster.fr),
        fr: toAbsoluteUrl(cluster.fr),
        'x-default': toAbsoluteUrl(cluster[cluster.xDefaultLocale]),
      };

      expect(buildClusterHreflangMap(cluster.id)).toEqual(expectedMap);
      expect(enAlt.languages).toEqual(expectedMap);
      expect(frAlt.languages).toEqual(expectedMap);
    }
  });

  it('sitemap() emits all 16 routes with static ISO lastModified and 5-tag alternates', () => {
    const entries = sitemap();
    expect(entries).toHaveLength(16);

    for (const entry of entries) {
      expect(typeof entry.lastModified).toBe('string');
      expect(String(entry.lastModified)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Object.keys(entry.alternates?.languages ?? {}).sort()).toEqual([
        'en',
        'en-CA',
        'fr',
        'fr-CA',
        'x-default',
      ]);
    }

    const urls = new Set(entries.map((e) => e.url));
    for (const route of CANONICAL_ROUTES) {
      expect(urls.has(route.url)).toBe(true);
    }
  });

  it('robots() allows all 16 canonical paths and disallows /api/, /sig, /sig/', () => {
    const cfg = robots();
    const rules = Array.isArray(cfg.rules) ? cfg.rules : [cfg.rules];
    expect(rules[0]?.userAgent).toBe('*');
    expect(rules[0]?.allow).toEqual([...CANONICAL_PATHS]);
    expect(rules[0]?.disallow).toEqual([...NON_INDEXABLE_PATHS]);
    expect(cfg.sitemap).toBe(`${SITE_URL}/sitemap.xml`);
    expect(cfg.host).toBe(SITE_URL);
  });

  it('public/llms.txt includes all 16 canonical URLs, /api/fis-rules.json, canonical FIS bio, and reconciled 2026/27 FIS rules', () => {
    const llms = readFileSync(join(process.cwd(), 'public/llms.txt'), 'utf8');

    for (const route of CANONICAL_ROUTES) {
      expect(llms).toContain(route.url);
    }
    expect(llms).toContain('/fr/confidentialite');
    expect(llms).toContain('/fr/conditions');
    expect(llms).toContain('/guides/fis-points-2026-27');
    expect(llms).toContain('/fr/guides/points-fis-2026-27');
    expect(llms).toContain('/api/fis-rules.json');
    expect(llms).toContain('6100596');
    expect(llms).toContain(
      'https://www.fis-ski.com/DB/general/athlete-biography.html?sectorcode=al&competitorid=256564'
    );
    expect(llms).toContain('+8.00');
    expect(llms).toContain('BEFORE clamping');
    expect(llms).toContain('Best 3');
    expect(llms).toContain('Best 2');
    expect(llms).toContain('ROUND_HALF_UP');
    expect(llms).not.toMatch(/\bficr\b/i);
    expect(llms).not.toContain('competitorid=6100596');
  });

  it('keeps zero client imports of routes/seoData/legalData/guideData (0 KB client JS impact)', () => {
    const clientFiles = walkFiles(join(process.cwd(), 'src'), ['.ts', '.tsx']).filter(
      (file) => {
        const content = readFileSync(file, 'utf8').trimStart();
        return content.startsWith("'use client'") || content.startsWith('"use client"');
      }
    );

    for (const file of clientFiles) {
      const content = readFileSync(file, 'utf8');
      expect(content).not.toMatch(/from\s+['"]@\/lib\/routes['"]/);
      expect(content).not.toMatch(/from\s+['"]@\/data\/seoData['"]/);
      expect(content).not.toMatch(/from\s+['"]@\/data\/legalData['"]/);
      expect(content).not.toMatch(/from\s+['"]@\/data\/guideData['"]/);
    }
  });
});

describe('C10 Server JSON-LD (schema-dts & XSS-safe)', () => {
  it('serializeJsonLd() escapes < to \\u003c and round-trips cleanly', () => {
    const payload = buildRootGraphJsonLd('en');
    const malicious = {
      ...payload,
      '@graph': [
        ...payload['@graph'],
        {
          '@type': 'WebPage' as const,
          name: '</script><script>alert("xss")</script>',
        },
      ],
    };

    const serialized = serializeJsonLd(malicious);
    expect(serialized).not.toContain('<');
    expect(serialized).toContain('\\u003c/script>');
    expect(() => JSON.parse(serialized)).not.toThrow();
    expect(JSON.stringify(JSON.parse(serialized))).toContain('6100596');
  });

  it('root graph emits localized Person with BOTH FIS Code 6100596 and competitorid=256564, without global tool nodes', () => {
    expect(PERSON_IDENTITY.fisCode).toBe('6100596');
    expect(PERSON_IDENTITY.fisCompetitorId).toBe('256564');
    expect(PERSON_IDENTITY.sameAs[0]).toBe(
      'https://www.fis-ski.com/DB/general/athlete-biography.html?sectorcode=al&competitorid=256564'
    );

    const graphNodes = (g: { '@graph': readonly unknown[] }) =>
      g['@graph'] as unknown as Array<Record<string, unknown>>;

    for (const locale of ['en', 'fr'] as const) {
      const graph = buildRootGraphJsonLd(locale);
      const nodes = graphNodes(graph);
      const types = nodes.map((n) => n['@type']);
      expect(types).toEqual(['WebSite', 'Person']);

      const person = nodes[1];
      expect(person.identifier).toBe('6100596');
      expect(person.sameAs).toContain(
        'https://www.fis-ski.com/DB/general/athlete-biography.html?sectorcode=al&competitorid=256564'
      );
      expect(JSON.stringify(person)).not.toContain('competitorid=6100596');
    }
  });

  it('home pages emit ProfilePage + BreadcrumbList', () => {
    const graphNodes = (g: { '@graph': readonly unknown[] }) =>
      g['@graph'] as unknown as Array<Record<string, unknown>>;

    for (const locale of ['en', 'fr'] as const) {
      const graph = buildHomeJsonLd(locale);
      const nodes = graphNodes(graph);
      expect(nodes.map((n) => n['@type'])).toEqual([
        'ProfilePage',
        'BreadcrumbList',
      ]);
      expect((nodes[0].mainEntity as Record<string, unknown>)['@id']).toBe(
        `${SITE_URL}/#person`
      );
    }
  });

  it('calculator & hub routes emit $0 CAD WebApplication, zero aggregateRating, BreadcrumbList & 1:1 visible FAQPage', () => {
    const graphNodes = (g: { '@graph': readonly unknown[] }) =>
      g['@graph'] as unknown as Array<Record<string, unknown>>;

    for (const locale of ['en', 'fr'] as const) {
      const calcGraph = buildCalculatorJsonLd(locale);
      const calcNodes = graphNodes(calcGraph);
      expect(calcNodes.map((n) => n['@type'])).toEqual([
        'WebApplication',
        'FAQPage',
        'BreadcrumbList',
      ]);
      const calcApp = calcNodes[0];
      expect(calcApp.aggregateRating).toBeUndefined();
      expect(calcApp.offers).toMatchObject({
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'CAD',
      });

      const calcFaq = calcNodes[1];
      const expectedCalcFaqs = CALC_GUIDE_COPY[locale].faqs;
      const calcQuestions = calcFaq.mainEntity as Array<Record<string, unknown>>;
      expect(calcQuestions).toHaveLength(expectedCalcFaqs.length);
      calcQuestions.forEach((q, idx) => {
        expect(q.name).toBe(expectedCalcFaqs[idx].q);
        expect((q.acceptedAnswer as Record<string, unknown>).text).toBe(
          expectedCalcFaqs[idx].a
        );
      });

      const expectedAdderText = locale === 'fr' ? '+8,00' : '+8.00';
      const serializedCalc = serializeJsonLd(calcGraph);
      expect(serializedCalc).toContain(expectedAdderText);
      if (locale === 'fr') {
        expect(serializedCalc).toContain('/fr/chrono');
        expect(serializedCalc).not.toContain('(/hub)');
      }

      const hubGraph = buildHubJsonLd(locale);
      const hubNodes = graphNodes(hubGraph);
      expect(hubNodes.map((n) => n['@type'])).toEqual([
        'WebApplication',
        'FAQPage',
        'BreadcrumbList',
      ]);
      const hubApp = hubNodes[0];
      expect(hubApp.aggregateRating).toBeUndefined();
      expect(hubApp.offers).toMatchObject({
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'CAD',
      });

      const hubFaq = hubNodes[1];
      const expectedHubFaqs = HUB_SEO_FOOTER_BY_LOCALE[locale].faqs;
      const hubQuestions = hubFaq.mainEntity as Array<Record<string, unknown>>;
      expect(hubQuestions).toHaveLength(expectedHubFaqs.length);
      hubQuestions.forEach((q, idx) => {
        expect(q.name).toBe(expectedHubFaqs[idx].q);
        expect((q.acceptedAnswer as Record<string, unknown>).text).toBe(
          expectedHubFaqs[idx].a
        );
      });
    }
  });

  it('coaching routes emit 3 Service nodes + WebPage + BreadcrumbList', () => {
    const graphNodes = (g: { '@graph': readonly unknown[] }) =>
      g['@graph'] as unknown as Array<Record<string, unknown>>;

    for (const locale of ['en', 'fr'] as const) {
      const graph = buildCoachingJsonLd(locale);
      const nodes = graphNodes(graph);
      const services = nodes.filter((n) => n['@type'] === 'Service');
      expect(services).toHaveLength(3);
      expect(nodes.some((n) => n['@type'] === 'WebPage')).toBe(true);
      expect(nodes.some((n) => n['@type'] === 'BreadcrumbList')).toBe(true);
      for (const svc of services) {
        expect((svc.provider as Record<string, unknown>)['@id']).toBe(
          `${SITE_URL}/#person`
        );
      }
    }
  });

  it('partners & legal routes emit ContactPage/WebPage + BreadcrumbList', () => {
    const graphNodes = (g: { '@graph': readonly unknown[] }) =>
      g['@graph'] as unknown as Array<Record<string, unknown>>;

    for (const locale of ['en', 'fr'] as const) {
      const partnersNodes = graphNodes(buildPartnersJsonLd(locale));
      expect(partnersNodes.map((n) => n['@type'])).toEqual([
        'ContactPage',
        'BreadcrumbList',
      ]);

      for (const kind of ['privacy', 'terms'] as const) {
        const legalNodes = graphNodes(buildLegalJsonLd(kind, locale));
        expect(legalNodes.map((n) => n['@type'])).toEqual([
          'WebPage',
          'BreadcrumbList',
        ]);
      }
    }
  });

  it('pillar guides emit Article + BreadcrumbList referencing canonical Person & WebSite', () => {
    const graphNodes = (g: { '@graph': readonly unknown[] }) =>
      g['@graph'] as unknown as Array<Record<string, unknown>>;

    for (const locale of ['en', 'fr'] as const) {
      const nodes = graphNodes(buildGuideJsonLd(locale));
      expect(nodes.map((n) => n['@type'])).toEqual([
        'Article',
        'BreadcrumbList',
      ]);
      const article = nodes[0];
      expect(article.inLanguage).toBe(locale === 'fr' ? 'fr-CA' : 'en-CA');
      expect((article.author as Record<string, unknown>)['@id']).toBe(
        `${SITE_URL}/#person`
      );
      expect((article.publisher as Record<string, unknown>)['@id']).toBe(
        `${SITE_URL}/#person`
      );
      expect((article.isPartOf as Record<string, unknown>)['@id']).toBe(
        `${SITE_URL}/#website`
      );
      expect(article.datePublished).toBe('2026-12-19');
      expect(article.aggregateRating).toBeUndefined();
    }
  });

  it('never emits aggregateRating or raw < across any JSON-LD builder', () => {
    const graphs = [
      buildRootGraphJsonLd('en'),
      buildRootGraphJsonLd('fr'),
      buildHomeJsonLd('en'),
      buildHomeJsonLd('fr'),
      buildCalculatorJsonLd('en'),
      buildCalculatorJsonLd('fr'),
      buildHubJsonLd('en'),
      buildHubJsonLd('fr'),
      buildCoachingJsonLd('en'),
      buildCoachingJsonLd('fr'),
      buildPartnersJsonLd('en'),
      buildPartnersJsonLd('fr'),
      buildLegalJsonLd('privacy', 'en'),
      buildLegalJsonLd('privacy', 'fr'),
      buildLegalJsonLd('terms', 'en'),
      buildLegalJsonLd('terms', 'fr'),
      buildGuideJsonLd('en'),
      buildGuideJsonLd('fr'),
    ];

    for (const g of graphs) {
      const raw = serializeJsonLd(g);
      expect(raw).not.toContain('<');
      expect(raw).not.toMatch(/aggregateRating/i);
    }
  });
});
