#!/usr/bin/env node
// scripts/verify-seo-ssr.mjs — Live SSR Technical SEO, Reciprocal hreflang, JSON-LD & Client Bundle Audit
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const BASE_URL = process.env.VERIFY_BASE_URL || 'http://localhost:3000';
const SITE_URL = 'https://www.jbrunet.com';

const CLUSTERS = [
  { id: 'home', en: '/', fr: '/fr', kind: 'profile' },
  {
    id: 'calculator',
    en: '/fis-points-calculator',
    fr: '/calculateur-points-fis',
    kind: 'tool',
  },
  { id: 'hub', en: '/hub', fr: '/fr/chrono', kind: 'tool' },
  { id: 'coaching', en: '/coaching', fr: '/fr/coaching', kind: 'coaching' },
  { id: 'partners', en: '/partners', fr: '/fr/partenaires', kind: 'partners' },
  { id: 'privacy', en: '/privacy', fr: '/fr/confidentialite', kind: 'legal' },
  { id: 'terms', en: '/terms', fr: '/fr/conditions', kind: 'legal' },
  {
    id: 'guides',
    en: '/guides/fis-points-2026-27',
    fr: '/fr/guides/points-fis-2026-27',
    kind: 'article',
  },
];

const BUNDLE_BENCHMARK_ROUTES = {
  home: '/',
  hub: '/hub',
  calc: '/fis-points-calculator',
  coaching: '/coaching',
  legal: '/privacy',
  partners: '/partners',
  guides: '/guides/fis-points-2026-27',
  guides_fr: '/fr/guides/points-fis-2026-27',
};

const failures = [];
function assert(cond, label, detail = '') {
  if (!cond) {
    failures.push(`${label}${detail ? `: ${detail}` : ''}`);
    console.error(`FAIL  ${label}${detail ? `: ${detail}` : ''}`);
  } else {
    console.log(`PASS  ${label}`);
  }
}

function toAbsoluteUrl(path) {
  return path === '/' ? SITE_URL : `${SITE_URL}${path}`;
}

function decodeHtmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function parseLinkTags(html) {
  const links = [];
  const tagRe = /<link\b([^>]*)>/gi;
  let match;
  while ((match = tagRe.exec(html)) !== null) {
    const attrs = {};
    const attrRe = /([a-zA-Z0-9:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let attrMatch;
    while ((attrMatch = attrRe.exec(match[1])) !== null) {
      const key = attrMatch[1].toLowerCase();
      const val = decodeHtmlEntities(attrMatch[2] ?? attrMatch[3] ?? '');
      attrs[key] = val;
    }
    links.push(attrs);
  }
  return links;
}

function extractJsonLdScripts(html) {
  const scripts = [];
  const re =
    /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = re.exec(html)) !== null) {
    scripts.push(match[1]);
  }
  return scripts;
}

function extractVisibleText(html) {
  const stripped = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return decodeHtmlEntities(stripped).replace(/\s+/g, ' ').trim();
}

function measureRouteBundle(html) {
  const scriptRe = /<script\b([^>]*)>/gi;
  const withNomodSeen = new Set();
  const execOnlySeen = new Set();
  let match;

  while ((match = scriptRe.exec(html)) !== null) {
    const attrs = match[1];
    const srcMatch = attrs.match(/\bsrc=["']([^"']+)["']/i);
    if (!srcMatch) continue;
    const src = srcMatch[1];
    if (!src.startsWith('/_next/static/chunks/')) continue;

    const cleanRel = src.split('?')[0].replace(/^\/_next\//, '');
    withNomodSeen.add(cleanRel);
    if (!/\bnomodule\b/i.test(attrs)) {
      execOnlySeen.add(cleanRel);
    }
  }

  const sumGzipKb = (relPaths) => {
    let totalBytes = 0;
    for (const rel of relPaths) {
      const diskPath = join(process.cwd(), '.next', rel);
      if (!existsSync(diskPath)) {
        throw new Error(`Missing chunk on disk: ${diskPath}`);
      }
      totalBytes += gzipSync(readFileSync(diskPath)).length;
    }
    return Number((totalBytes / 1024).toFixed(2));
  };

  return {
    with_nomod: sumGzipKb(withNomodSeen),
    exec_only: sumGzipKb(execOnlySeen),
    chunks: [...withNomodSeen],
  };
}

const routeHreflangs = new Map();
const routeHtmlCache = new Map();

for (const cluster of CLUSTERS) {
  const expectedAlternates = {
    'en-ca': toAbsoluteUrl(cluster.en),
    en: toAbsoluteUrl(cluster.en),
    'fr-ca': toAbsoluteUrl(cluster.fr),
    fr: toAbsoluteUrl(cluster.fr),
    'x-default': toAbsoluteUrl(cluster.en),
  };

  for (const locale of ['en', 'fr']) {
    const routePath = cluster[locale];
    const expectedCanonical = toAbsoluteUrl(routePath);
    const res = await fetch(`${BASE_URL}${routePath}`);
    const html = await res.text();
    routeHtmlCache.set(routePath, html);

    assert(res.status === 200, `HTTP 200 on ${routePath}`, `got ${res.status}`);
    if (res.status !== 200) continue;

    const expectedLang = locale === 'fr' ? 'fr-CA' : 'en-CA';
    assert(
      new RegExp(`<html[^>]*\\blang="${expectedLang}"`, 'i').test(html),
      `<html lang="${expectedLang}"> on ${routePath}`
    );

    const h1Count = (html.match(/<h1[\s>]/gi) || []).length;
    assert(h1Count === 1, `Single <h1> on ${routePath}`, `found ${h1Count}`);

    const links = parseLinkTags(html);
    const canonicals = links.filter((l) => l.rel === 'canonical');
    assert(
      canonicals.length === 1 && canonicals[0].href === expectedCanonical,
      `Self-canonical on ${routePath}`,
      `got ${JSON.stringify(canonicals)}`
    );

    const alternates = links.filter((l) => l.rel === 'alternate' && l.hreflang);
    const altMap = {};
    for (const alt of alternates) {
      altMap[alt.hreflang.toLowerCase()] = alt.href;
    }
    routeHreflangs.set(routePath, altMap);

    assert(
      Object.keys(altMap).length === 5 &&
        Object.entries(expectedAlternates).every(([k, v]) => altMap[k] === v),
      `5-tag reciprocal hreflang on ${routePath}`,
      `got ${JSON.stringify(altMap)}`
    );

    // JSON-LD parsing & schema assertions
    const rawScripts = extractJsonLdScripts(html);
    assert(
      rawScripts.length >= 2,
      `JSON-LD scripts >= 2 on ${routePath}`,
      `found ${rawScripts.length}`
    );

    const allNodes = [];
    for (const [idx, raw] of rawScripts.entries()) {
      assert(
        !raw.includes('<'),
        `XSS-safe JSON-LD script #${idx + 1} (no raw '<') on ${routePath}`
      );
      assert(
        !/aggregateRating/i.test(raw),
        `No aggregateRating in script #${idx + 1} on ${routePath}`
      );
      let parsed;
      try {
        parsed = JSON.parse(raw);
        assert(true, `JSON.parse valid script #${idx + 1} on ${routePath}`);
      } catch (err) {
        assert(false, `JSON.parse valid script #${idx + 1} on ${routePath}`, err.message);
        continue;
      }
      if (Array.isArray(parsed['@graph'])) {
        allNodes.push(...parsed['@graph']);
      } else {
        allNodes.push(parsed);
      }
    }

    const types = new Set(allNodes.map((n) => n['@type']));
    assert(types.has('WebSite'), `WebSite node on ${routePath}`);
    assert(types.has('Person'), `Person node on ${routePath}`);
    assert(types.has('BreadcrumbList'), `BreadcrumbList node on ${routePath}`);

    const person = allNodes.find((n) => n['@type'] === 'Person');
    assert(
      person?.identifier === '6100596' &&
        Array.isArray(person?.sameAs) &&
        person.sameAs.includes(
          'https://www.fis-ski.com/DB/general/athlete-biography.html?sectorcode=al&competitorid=256564'
        ) &&
        !JSON.stringify(person).includes('competitorid=6100596'),
      `Person dual FIS fields on ${routePath}`
    );

    if (cluster.kind === 'profile') {
      assert(types.has('ProfilePage'), `ProfilePage node on ${routePath}`);
    } else if (cluster.kind === 'tool') {
      const appNode = allNodes.find((n) => n['@type'] === 'WebApplication');
      assert(
        Boolean(appNode) &&
          appNode.offers?.price === '0' &&
          appNode.offers?.priceCurrency === 'CAD' &&
          !types.has('SoftwareApplication'),
        `WebApplication ($0 CAD) on ${routePath}`
      );
      const faqNode = allNodes.find((n) => n['@type'] === 'FAQPage');
      assert(Boolean(faqNode), `FAQPage node on ${routePath}`);
      if (faqNode && Array.isArray(faqNode.mainEntity)) {
        const visibleText = extractVisibleText(html);
        for (const q of faqNode.mainEntity) {
          const qNorm = q.name.replace(/\s+/g, ' ').trim();
          const aNorm = q.acceptedAnswer?.text?.replace(/\s+/g, ' ').trim() || '';
          assert(
            visibleText.includes(qNorm) && visibleText.includes(aNorm),
            `1:1 visible FAQ match on ${routePath}: "${qNorm.slice(0, 40)}..."`
          );
        }
      }
    } else if (cluster.kind === 'coaching') {
      const services = allNodes.filter((n) => n['@type'] === 'Service');
      assert(
        services.length === 3,
        `3 Service nodes on ${routePath}`,
        `found ${services.length}`
      );
    } else if (cluster.kind === 'partners') {
      assert(types.has('ContactPage'), `ContactPage node on ${routePath}`);
    } else if (cluster.kind === 'legal') {
      assert(types.has('WebPage'), `WebPage node on ${routePath}`);
    } else if (cluster.kind === 'article') {
      const articleNode = allNodes.find((n) => n['@type'] === 'Article');
      assert(
        Boolean(articleNode) &&
          articleNode.author?.['@id'] === `${SITE_URL}/#person` &&
          articleNode.inLanguage === expectedLang,
        `Article node on ${routePath}`
      );
    }
  }

  // Bidirectional reciprocity across pair
  const enMap = routeHreflangs.get(cluster.en);
  const frMap = routeHreflangs.get(cluster.fr);
  assert(
    JSON.stringify(enMap) === JSON.stringify(frMap),
    `Bidirectional hreflang symmetry for cluster ${cluster.id}`
  );
}

// Non-canonical /sig check
const sigRes = await fetch(`${BASE_URL}/sig`);
const sigHtml = await sigRes.text();
const sigLinks = parseLinkTags(sigHtml);
assert(sigRes.status === 200, 'HTTP 200 on /sig');
assert(
  sigLinks.filter((l) => l.rel === 'canonical').length === 0,
  'Zero inherited canonical link on noindex /sig'
);
assert(
  /<meta[^>]*name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(sigHtml),
  'Robots noindex meta tag on /sig'
);

// /sitemap.xml check
const smRes = await fetch(`${BASE_URL}/sitemap.xml`);
const smXml = await smRes.text();
assert(smRes.status === 200, 'HTTP 200 on /sitemap.xml');
for (const cluster of CLUSTERS) {
  for (const locale of ['en', 'fr']) {
    const absUrl = toAbsoluteUrl(cluster[locale]);
    assert(
      smXml.includes(`<loc>${absUrl}</loc>`),
      `sitemap.xml contains <loc>${absUrl}</loc>`
    );
  }
}
assert(
  (smXml.match(/hreflang="x-default"/g) || []).length === 16,
  'sitemap.xml includes 16 x-default alternates'
);

// /robots.txt check
const rbRes = await fetch(`${BASE_URL}/robots.txt`);
const rbTxt = await rbRes.text();
assert(rbRes.status === 200, 'HTTP 200 on /robots.txt');
for (const cluster of CLUSTERS) {
  assert(rbTxt.includes(`Allow: ${cluster.en}`), `robots.txt Allow: ${cluster.en}`);
  assert(rbTxt.includes(`Allow: ${cluster.fr}`), `robots.txt Allow: ${cluster.fr}`);
}
assert(rbTxt.includes('Disallow: /api/'), 'robots.txt Disallow: /api/');
assert(rbTxt.includes('Disallow: /sig'), 'robots.txt Disallow: /sig');
assert(rbTxt.includes('Disallow: /sig/'), 'robots.txt Disallow: /sig/');
assert(
  rbTxt.includes(`Sitemap: ${SITE_URL}/sitemap.xml`),
  'robots.txt declares Sitemap URL'
);

// /llms.txt check
const llmsRes = await fetch(`${BASE_URL}/llms.txt`);
const llmsTxt = await llmsRes.text();
assert(llmsRes.status === 200, 'HTTP 200 on /llms.txt');
assert(
  llmsTxt.includes('/fr/confidentialite') &&
    llmsTxt.includes('/fr/conditions') &&
    llmsTxt.includes('/guides/fis-points-2026-27') &&
    llmsTxt.includes('/fr/guides/points-fis-2026-27') &&
    llmsTxt.includes('/api/fis-rules.json') &&
    llmsTxt.includes(
      'https://www.fis-ski.com/DB/general/athlete-biography.html?sectorcode=al&competitorid=256564'
    ) &&
    llmsTxt.includes('+8.00') &&
    !/\bficr\b/i.test(llmsTxt) &&
    !llmsTxt.includes('competitorid=6100596'),
  '/llms.txt synced with 16 canonical routes, /api/fis-rules.json, FIS bio & 2026/27 rules'
);

// Client JS bundle zero-regression check vs C10.json
const c10 = JSON.parse(
  readFileSync(join(process.cwd(), '.agents/handoffs/C10.json'), 'utf8')
);
const measuredBundles = { with_nomod: {}, exec_only: {} };
const chunkSets = {};
for (const [key, routePath] of Object.entries(BUNDLE_BENCHMARK_ROUTES)) {
  const html = routeHtmlCache.get(routePath);
  const measured = measureRouteBundle(html);
  measuredBundles.with_nomod[key] = measured.with_nomod;
  measuredBundles.exec_only[key] = measured.exec_only;
  chunkSets[key] = new Set(measured.chunks);

  const c10Nomod = c10.perf_delta.bundles_kb_gz_with_nomod[key];
  const c10Exec = c10.perf_delta.bundles_kb_gz_exec_only[key];
  if (typeof c10Nomod === 'number' && typeof c10Exec === 'number') {
    assert(
      measured.with_nomod <= c10Nomod + 0.05 && measured.exec_only <= c10Exec + 0.05,
      `Bundle ${key} (${routePath}) <= C10`,
      `with_nomod=${measured.with_nomod} (C10=${c10Nomod}), exec_only=${measured.exec_only} (C10=${c10Exec})`
    );
  }
  const hasPdfjsRuntime = measured.chunks.some((rel) => {
    const content = readFileSync(join(process.cwd(), '.next', rel), 'utf8');
    return /pdfjs|PDFDocumentProxy|GlobalWorkerOptions|pdf\.worker\.min/i.test(content);
  });
  assert(
    !hasPdfjsRuntime,
    `Zero pdfjs in initial chunks on ${routePath}`
  );
}

// Route-only client JS check for pure Server Component pillar guides (<= 12 KB gz above shared shell)
const legalChunks = chunkSets.legal;
const routeOnlyGuidesKb = {};
for (const key of ['guides', 'guides_fr']) {
  const extraChunks = [...chunkSets[key]].filter((rel) => !legalChunks.has(rel));
  let extraBytes = 0;
  for (const rel of extraChunks) {
    extraBytes += gzipSync(readFileSync(join(process.cwd(), '.next', rel))).length;
  }
  const extraKb = Number((extraBytes / 1024).toFixed(2));
  routeOnlyGuidesKb[key] = extraKb;
  assert(
    extraKb <= 12,
    `Route-only client JS <= 12 KB gz on ${BUNDLE_BENCHMARK_ROUTES[key]}`,
    `got ${extraKb} KB gz (${extraChunks.length} extra chunk(s))`
  );
}

console.log('\nMeasured C11 client bundles (KB gz):', JSON.stringify(measuredBundles));
console.log('Measured C11 route-only guide client JS (KB gz):', JSON.stringify(routeOnlyGuidesKb));

if (failures.length > 0) {
  console.error(`\nSEO SSR AUDIT FAILED (${failures.length} issue(s))`);
  process.exit(1);
}
console.log('\nALL LIVE SEO SSR & BUNDLE REGRESSION CHECKS PASSED.');
