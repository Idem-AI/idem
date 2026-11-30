import { IDEM, SEO_LOCALES, type SeoLocale, type ServiceId } from './ecosystem';
import type { OgKey } from './og';
import { CRAWLERS, LLMS_FULL_TXT_URL, LLMS_TXT_URL, blogSitemapUrl } from './blog';

/**
 * Les pages du landing (idem.africa/<langue>/…). Les titres et descriptions,
 * eux, sont traduits dans le landing (`$localize`) ; ici vivent ce que toutes
 * les langues partagent : le chemin, l'image, le sujet, la place dans le plan
 * du site. Les plans du site sont générés depuis cette liste.
 */
export type LandingPageId =
  | 'home'
  | 'pricing'
  | 'simulator'
  | 'icode'
  | 'ideploy'
  | 'idomain'
  | 'ivision'
  | 'about'
  | 'open-source'
  | 'african-market'
  | 'blog'
  | 'contact'
  | 'premium-beta'
  | 'builders'
  | 'competitions'
  | 'competitions-ijury'
  | 'competitions-iprepa'
  | 'competitions-ielan'
  | 'competitions-ipont'
  | 'competitions-isceau'
  | 'privacy-policy'
  | 'terms-of-service'
  | 'beta-policy'
  | 'builders-terms'
  | 'builders-privacy'
  | 'simulation-terms'
  | 'cookie-policy'
  | 'subprocessors'
  | 'icode-privacy'
  | 'icode-terms'
  | 'ideploy-privacy'
  | 'ideploy-terms'
  | 'ivision-privacy'
  | 'ivision-terms'
  | 'idomain-privacy'
  | 'idomain-terms'
  | 'isimulator-privacy'
  | 'not-found';

export interface LandingPage {
  id: LandingPageId;
  /** Chemin sans langue ; `''` = accueil. */
  path: string;
  og: OgKey;
  /** Le sujet de la page : un service, ou IDEM tout entier. */
  about: ServiceId | 'platform';
  pageType: 'WebPage' | 'AboutPage' | 'ContactPage' | 'CollectionPage';
  /** `null` : page non indexée (et absente du plan du site). */
  sitemap: { priority: number; changefreq: 'weekly' | 'monthly' | 'yearly' } | null;
}

export const LANDING_PAGES: Record<LandingPageId, LandingPage> = {
  home: {
    id: 'home',
    path: '',
    og: 'home',
    about: 'platform',
    pageType: 'WebPage',
    sitemap: { priority: 1, changefreq: 'weekly' },
  },
  pricing: {
    id: 'pricing',
    path: '/pricing',
    og: 'pricing',
    about: 'platform',
    pageType: 'WebPage',
    sitemap: { priority: 0.9, changefreq: 'weekly' },
  },
  simulator: {
    id: 'simulator',
    path: '/simulator',
    og: 'simulator',
    about: 'simulator',
    pageType: 'WebPage',
    sitemap: { priority: 0.9, changefreq: 'monthly' },
  },
  icode: {
    id: 'icode',
    path: '/idev',
    og: 'icode',
    about: 'icode',
    pageType: 'WebPage',
    sitemap: { priority: 0.9, changefreq: 'monthly' },
  },
  ideploy: {
    id: 'ideploy',
    path: '/ideploy',
    og: 'ideploy',
    about: 'ideploy',
    pageType: 'WebPage',
    sitemap: { priority: 0.9, changefreq: 'monthly' },
  },
  idomain: {
    id: 'idomain',
    path: '/idomain',
    og: 'idomain',
    about: 'idomain',
    pageType: 'WebPage',
    sitemap: { priority: 0.9, changefreq: 'monthly' },
  },
  ivision: {
    id: 'ivision',
    path: '/ivision',
    og: 'ivision',
    about: 'ivision',
    pageType: 'WebPage',
    sitemap: { priority: 0.9, changefreq: 'monthly' },
  },
  about: {
    id: 'about',
    path: '/about',
    og: 'about',
    about: 'platform',
    pageType: 'AboutPage',
    sitemap: { priority: 0.7, changefreq: 'monthly' },
  },
  'open-source': {
    id: 'open-source',
    path: '/open-source',
    og: 'open-source',
    about: 'platform',
    pageType: 'WebPage',
    sitemap: { priority: 0.7, changefreq: 'monthly' },
  },
  'african-market': {
    id: 'african-market',
    path: '/african-market',
    og: 'african-market',
    about: 'platform',
    pageType: 'WebPage',
    sitemap: { priority: 0.7, changefreq: 'monthly' },
  },
  blog: {
    id: 'blog',
    path: '/blog',
    og: 'blog',
    about: 'platform',
    pageType: 'CollectionPage',
    sitemap: { priority: 0.7, changefreq: 'weekly' },
  },
  contact: {
    id: 'contact',
    path: '/contact',
    og: 'contact',
    about: 'platform',
    pageType: 'ContactPage',
    sitemap: { priority: 0.6, changefreq: 'yearly' },
  },
  builders: {
    id: 'builders',
    path: '/builders',
    og: 'builders',
    about: 'platform',
    pageType: 'CollectionPage',
    sitemap: { priority: 0.8, changefreq: 'weekly' },
  },
  'competitions': {
    id: 'competitions',
    path: '/competitions',
    og: 'competitions',
    about: 'platform',
    pageType: 'CollectionPage',
    sitemap: { priority: 0.8, changefreq: 'monthly' },
  },
  'competitions-ijury': {
    id: 'competitions-ijury',
    path: '/competitions/ijury',
    og: 'competitions',
    about: 'platform',
    pageType: 'WebPage',
    sitemap: { priority: 0.7, changefreq: 'monthly' },
  },
  'competitions-iprepa': {
    id: 'competitions-iprepa',
    path: '/competitions/iprepa',
    og: 'competitions',
    about: 'platform',
    pageType: 'WebPage',
    sitemap: { priority: 0.7, changefreq: 'monthly' },
  },
  'competitions-ielan': {
    id: 'competitions-ielan',
    path: '/competitions/ielan',
    og: 'competitions',
    about: 'platform',
    pageType: 'WebPage',
    sitemap: { priority: 0.7, changefreq: 'monthly' },
  },
  'competitions-ipont': {
    id: 'competitions-ipont',
    path: '/competitions/ipont',
    og: 'competitions',
    about: 'platform',
    pageType: 'WebPage',
    sitemap: { priority: 0.7, changefreq: 'monthly' },
  },
  'competitions-isceau': {
    id: 'competitions-isceau',
    path: '/competitions/isceau',
    og: 'competitions',
    about: 'platform',
    pageType: 'WebPage',
    sitemap: { priority: 0.7, changefreq: 'monthly' },
  },
  'premium-beta': {
    id: 'premium-beta',
    path: '/premium-beta',
    og: 'beta',
    about: 'platform',
    pageType: 'WebPage',
    sitemap: { priority: 0.5, changefreq: 'monthly' },
  },
  'privacy-policy': {
    id: 'privacy-policy',
    path: '/privacy-policy',
    og: 'legal',
    about: 'platform',
    pageType: 'WebPage',
    sitemap: { priority: 0.3, changefreq: 'yearly' },
  },
  'terms-of-service': {
    id: 'terms-of-service',
    path: '/terms-of-service',
    og: 'legal',
    about: 'platform',
    pageType: 'WebPage',
    sitemap: { priority: 0.3, changefreq: 'yearly' },
  },
  'beta-policy': {
    id: 'beta-policy',
    path: '/beta-policy',
    og: 'legal',
    about: 'platform',
    pageType: 'WebPage',
    sitemap: { priority: 0.3, changefreq: 'yearly' },
  },
  'builders-terms': {
    id: 'builders-terms',
    path: '/builders-terms',
    og: 'legal',
    about: 'platform',
    pageType: 'WebPage',
    sitemap: { priority: 0.3, changefreq: 'yearly' },
  },
  'builders-privacy': {
    id: 'builders-privacy',
    path: '/builders-privacy',
    og: 'legal',
    about: 'platform',
    pageType: 'WebPage',
    sitemap: { priority: 0.3, changefreq: 'yearly' },
  },
  'simulation-terms': {
    id: 'simulation-terms',
    path: '/simulation-terms',
    og: 'legal',
    about: 'simulator',
    pageType: 'WebPage',
    sitemap: { priority: 0.3, changefreq: 'yearly' },
  },
  // Les textes juridiques transverses, et le complément de chaque service.
  // Les chemins viennent du registre `@idem/shared-footer` (LEGAL_DOCS) :
  // `npm run check:legal` échoue s'ils divergent.
  'cookie-policy': {
    id: 'cookie-policy',
    path: '/cookie-policy',
    og: 'legal',
    about: 'platform',
    pageType: 'WebPage',
    sitemap: { priority: 0.3, changefreq: 'yearly' },
  },
  subprocessors: {
    id: 'subprocessors',
    path: '/subprocessors',
    og: 'legal',
    about: 'platform',
    pageType: 'WebPage',
    sitemap: { priority: 0.3, changefreq: 'yearly' },
  },
  'icode-privacy': {
    id: 'icode-privacy',
    path: '/privacy/icode',
    og: 'legal',
    about: 'icode',
    pageType: 'WebPage',
    sitemap: { priority: 0.3, changefreq: 'yearly' },
  },
  'icode-terms': {
    id: 'icode-terms',
    path: '/terms/icode',
    og: 'legal',
    about: 'icode',
    pageType: 'WebPage',
    sitemap: { priority: 0.3, changefreq: 'yearly' },
  },
  'ideploy-privacy': {
    id: 'ideploy-privacy',
    path: '/privacy/ideploy',
    og: 'legal',
    about: 'ideploy',
    pageType: 'WebPage',
    sitemap: { priority: 0.3, changefreq: 'yearly' },
  },
  'ideploy-terms': {
    id: 'ideploy-terms',
    path: '/terms/ideploy',
    og: 'legal',
    about: 'ideploy',
    pageType: 'WebPage',
    sitemap: { priority: 0.3, changefreq: 'yearly' },
  },
  'ivision-privacy': {
    id: 'ivision-privacy',
    path: '/privacy/ivision',
    og: 'legal',
    about: 'ivision',
    pageType: 'WebPage',
    sitemap: { priority: 0.3, changefreq: 'yearly' },
  },
  'ivision-terms': {
    id: 'ivision-terms',
    path: '/terms/ivision',
    og: 'legal',
    about: 'ivision',
    pageType: 'WebPage',
    sitemap: { priority: 0.3, changefreq: 'yearly' },
  },
  'idomain-privacy': {
    id: 'idomain-privacy',
    path: '/privacy/idomain',
    og: 'legal',
    about: 'idomain',
    pageType: 'WebPage',
    sitemap: { priority: 0.3, changefreq: 'yearly' },
  },
  'idomain-terms': {
    id: 'idomain-terms',
    path: '/terms/idomain',
    og: 'legal',
    about: 'idomain',
    pageType: 'WebPage',
    sitemap: { priority: 0.3, changefreq: 'yearly' },
  },
  'isimulator-privacy': {
    id: 'isimulator-privacy',
    path: '/privacy/simulator',
    og: 'legal',
    about: 'simulator',
    pageType: 'WebPage',
    sitemap: { priority: 0.3, changefreq: 'yearly' },
  },
  'not-found': {
    id: 'not-found',
    path: '/not-found',
    og: 'not-found',
    about: 'platform',
    pageType: 'WebPage',
    sitemap: null,
  },
};

/**
 * L'URL canonique d'une page dans une langue. L'accueil finit par `/` :
 * c'est l'adresse que le serveur sert sans redirection.
 */
export function landingUrl(path: string, locale: SeoLocale): string {
  return `${IDEM.url}/${locale}${path || '/'}`;
}

/** Le plan du site d'une langue, avec les équivalents dans l'autre langue. */
export function renderLandingSitemap(locale: SeoLocale): string {
  const urls = Object.values(LANDING_PAGES)
    .filter((p) => p.sitemap)
    .map((p) => {
      const alternates = [
        ...SEO_LOCALES.map(
          (l) =>
            `    <xhtml:link rel="alternate" hreflang="${l}" href="${landingUrl(p.path, l)}" />`
        ),
        `    <xhtml:link rel="alternate" hreflang="x-default" href="${landingUrl(p.path, 'en')}" />`,
      ];
      return [
        '  <url>',
        `    <loc>${landingUrl(p.path, locale)}</loc>`,
        ...alternates,
        `    <changefreq>${p.sitemap!.changefreq}</changefreq>`,
        `    <priority>${p.sitemap!.priority.toFixed(1)}</priority>`,
        '  </url>',
      ].join('\n');
    });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!-- Généré par packages/shared-seo (npm run seo:sync), ne pas éditer à la main. -->',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
    '        xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n');
}

/** L'index des plans du site du landing. */
export function renderLandingSitemapIndex(): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!-- Généré par packages/shared-seo (npm run seo:sync), ne pas éditer à la main. -->',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...SEO_LOCALES.map(
      (l) => `  <sitemap>\n    <loc>${IDEM.url}/sitemap-${l}.xml</loc>\n  </sitemap>`
    ),
    // Les billets du blog, publiés sans nouvelle version du site : leur plan est servi par l'API
    // (derrière le landing, même domaine), toujours à jour.
    ...SEO_LOCALES.map((l) => `  <sitemap>\n    <loc>${blogSitemapUrl(l)}</loc>\n  </sitemap>`),
    '</sitemapindex>',
    '',
  ].join('\n');
}

/** Le `robots.txt` du landing. */
export function renderLandingRobots(): string {
  return [
    `# ${IDEM.name} — ${IDEM.url}`,
    '# Généré par packages/shared-seo (npm run seo:sync), ne pas éditer à la main.',
    '',
    'User-agent: *',
    'Allow: /',
    '',
    // Les moteurs et les assistants IA sont nommés un par un : IDEM veut être lu, compris et cité.
    '# Moteurs de recherche, assistants IA et aperçus de partage : bienvenus.',
    ...CRAWLERS.flatMap((bot) => [`User-agent: ${bot}`]),
    'Allow: /',
    '',
    `# Ce qu'est IDEM, pour les IA : ${LLMS_TXT_URL} (version complète : ${LLMS_FULL_TXT_URL})`,
    `Sitemap: ${IDEM.url}/sitemap.xml`,
    '',
  ].join('\n');
}
