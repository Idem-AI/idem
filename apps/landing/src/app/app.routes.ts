import { Routes } from '@angular/router';

export const routes: Routes = [
  // Public layout routes (Landing Page)
  // L'accueil est servi à la racine de la langue (/fr/, /en/) : c'est son URL
  // canonique, sans redirection. /home reste accepté pour les anciens liens.
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./pages/home/home').then((m) => m.Home),
    data: { layout: 'public', seo: 'home' },
  },
  {
    path: 'home',
    pathMatch: 'full',
    redirectTo: '',
  },
  {
    path: 'african-market',
    loadComponent: () =>
      import('./pages/african-market-page/african-market-page').then((m) => m.AfricanMarketPage),
    data: { layout: 'public', seo: 'african-market' },
  },
  {
    path: 'open-source',
    loadComponent: () =>
      import('./pages/open-source-page/open-source-page').then((m) => m.OpenSourcePage),
    data: { layout: 'public', seo: 'open-source' },
  },
  {
    path: 'pricing',
    loadComponent: () => import('./pages/pricing-page/pricing-page').then((m) => m.PricingPage),
    data: { layout: 'public', seo: 'pricing' },
  },
  {
    path: 'about',
    loadComponent: () => import('./pages/about-page/about-page').then((m) => m.AboutPage),
    data: { layout: 'public', seo: 'about' },
  },
  {
    path: 'contact',
    loadComponent: () => import('./pages/contact-page/contact-page').then((m) => m.ContactPage),
    data: { layout: 'public', seo: 'contact' },
  },
  {
    path: 'blog',
    loadComponent: () => import('./pages/blog-page/blog-page').then((m) => m.BlogPage),
    data: { layout: 'public', seo: 'blog' },
  },
  {
    // Le référencement du billet est posé par la page, une fois le billet lu.
    path: 'blog/:slug',
    loadComponent: () =>
      import('./pages/blog-post-page/blog-post-page').then((m) => m.BlogPostPage),
    data: { layout: 'public', seo: 'blog' },
  },
  {
    path: 'idev',
    loadComponent: () => import('./pages/idev-page/idev-page').then((m) => m.IdevPage),
    data: { layout: 'public', seo: 'icode' },
  },
  {
    path: 'simulator',
    loadComponent: () =>
      import('./pages/simulation-page/simulation-page').then((m) => m.SimulationPage),
    data: { layout: 'public', seo: 'simulator' },
  },
  {
    path: 'ideploy',
    loadComponent: () => import('./pages/ideploy-page/ideploy-page').then((m) => m.IdeployPage),
    data: { layout: 'public', seo: 'ideploy' },
  },
  {
    path: 'idomain',
    loadComponent: () => import('./pages/idomain-page/idomain-page').then((m) => m.IdomainPage),
    data: { layout: 'public', seo: 'idomain' },
  },
  {
    path: 'ivision',
    loadComponent: () => import('./pages/ivision-page/ivision-page').then((m) => m.IvisionPage),
    data: { layout: 'public', seo: 'ivision' },
  },
  {
    // IDEM Compétitions : l'offre aux organisations, puis une page par service.
    path: 'competitions',
    loadComponent: () => import('./pages/competitions-page/competitions-page').then((m) => m.CompetitionsPage),
    data: { layout: 'public', seo: 'competitions' },
  },
  {
    path: 'competitions/ijury',
    loadComponent: () => import('./pages/competitions-page/competition-service-page').then((m) => m.CompetitionServicePage),
    data: { layout: 'public', seo: 'competitions-ijury', service: 'ijury' },
  },
  {
    path: 'competitions/iprepa',
    loadComponent: () => import('./pages/competitions-page/competition-service-page').then((m) => m.CompetitionServicePage),
    data: { layout: 'public', seo: 'competitions-iprepa', service: 'iprepa' },
  },
  {
    path: 'competitions/ielan',
    loadComponent: () => import('./pages/competitions-page/competition-service-page').then((m) => m.CompetitionServicePage),
    data: { layout: 'public', seo: 'competitions-ielan', service: 'ielan' },
  },
  {
    path: 'competitions/ipont',
    loadComponent: () => import('./pages/competitions-page/competition-service-page').then((m) => m.CompetitionServicePage),
    data: { layout: 'public', seo: 'competitions-ipont', service: 'ipont' },
  },
  {
    path: 'competitions/isceau',
    loadComponent: () => import('./pages/competitions-page/competition-service-page').then((m) => m.CompetitionServicePage),
    data: { layout: 'public', seo: 'competitions-isceau', service: 'isceau' },
  },
  {
    // La fiche d'un projet admis : rendue dans le navigateur (voir app.routes.server.ts).
    path: 'builders/:slug',
    loadComponent: () =>
      import('./pages/builder-detail-page/builder-detail-page').then((m) => m.BuilderDetailPage),
    data: { layout: 'public', seo: 'builders' },
  },
  {
    // Idem Builders : le programme, ses avantages et la vitrine des projets admis.
    path: 'builders',
    loadComponent: () => import('./pages/builders-page/builders-page').then((m) => m.BuildersPage),
    data: { layout: 'public', seo: 'builders' },
  },
  {
    path: 'premium-beta',
    loadComponent: () =>
      import('./pages/premium-beta-access/premium-beta-access').then((m) => m.PremiumBetaAccess),
    data: { layout: 'empty', seo: 'premium-beta' },
  },

  // Policy pages
  {
    path: 'delete-account',
    loadComponent: () =>
      import('./shared/components/delete-account/delete-account').then((m) => m.DeleteAccount),
    data: { layout: 'public', seo: 'delete-account' },
  },
  // Les textes juridiques passent tous par la même page : l'identifiant du
  // document (`legalDoc`) désigne son contenu dans `shared/legal/docs`, et son
  // chemin est celui que déclare `@idem/shared-footer` (LEGAL_DOCS), pour que
  // les liens des pieds de page des cinq applications ne puissent pas dériver.
  // `npm run check:legal` échoue si l'un des trois s'écarte des autres.
  {
    path: 'privacy-policy',
    loadComponent: () => import('./shared/legal/legal-page').then((m) => m.LegalPage),
    data: { layout: 'public', seo: 'privacy-policy', legalDoc: 'privacy-policy' },
  },
  {
    path: 'terms-of-service',
    loadComponent: () => import('./shared/legal/legal-page').then((m) => m.LegalPage),
    data: { layout: 'public', seo: 'terms-of-service', legalDoc: 'terms-of-service' },
  },
  {
    path: 'cookie-policy',
    loadComponent: () => import('./shared/legal/legal-page').then((m) => m.LegalPage),
    data: { layout: 'public', seo: 'cookie-policy', legalDoc: 'cookie-policy' },
  },
  {
    path: 'subprocessors',
    loadComponent: () => import('./shared/legal/legal-page').then((m) => m.LegalPage),
    data: { layout: 'public', seo: 'subprocessors', legalDoc: 'subprocessors' },
  },

  // Les compléments par service. Un complément ne remplace pas le texte
  // global : il le précise, et l'emporte sur lui pour son seul service.
  {
    path: 'privacy/icode',
    loadComponent: () => import('./shared/legal/legal-page').then((m) => m.LegalPage),
    data: { layout: 'public', seo: 'icode-privacy', legalDoc: 'icode-privacy' },
  },
  {
    path: 'terms/icode',
    loadComponent: () => import('./shared/legal/legal-page').then((m) => m.LegalPage),
    data: { layout: 'public', seo: 'icode-terms', legalDoc: 'icode-terms' },
  },
  {
    path: 'privacy/ideploy',
    loadComponent: () => import('./shared/legal/legal-page').then((m) => m.LegalPage),
    data: { layout: 'public', seo: 'ideploy-privacy', legalDoc: 'ideploy-privacy' },
  },
  {
    path: 'terms/ideploy',
    loadComponent: () => import('./shared/legal/legal-page').then((m) => m.LegalPage),
    data: { layout: 'public', seo: 'ideploy-terms', legalDoc: 'ideploy-terms' },
  },
  {
    path: 'privacy/ivision',
    loadComponent: () => import('./shared/legal/legal-page').then((m) => m.LegalPage),
    data: { layout: 'public', seo: 'ivision-privacy', legalDoc: 'ivision-privacy' },
  },
  {
    path: 'terms/ivision',
    loadComponent: () => import('./shared/legal/legal-page').then((m) => m.LegalPage),
    data: { layout: 'public', seo: 'ivision-terms', legalDoc: 'ivision-terms' },
  },
  {
    path: 'privacy/idomain',
    loadComponent: () => import('./shared/legal/legal-page').then((m) => m.LegalPage),
    data: { layout: 'public', seo: 'idomain-privacy', legalDoc: 'idomain-privacy' },
  },
  {
    path: 'terms/idomain',
    loadComponent: () => import('./shared/legal/legal-page').then((m) => m.LegalPage),
    data: { layout: 'public', seo: 'idomain-terms', legalDoc: 'idomain-terms' },
  },
  {
    path: 'privacy/simulator',
    loadComponent: () => import('./shared/legal/legal-page').then((m) => m.LegalPage),
    data: { layout: 'public', seo: 'isimulator-privacy', legalDoc: 'isimulator-privacy' },
  },
  {
    path: 'beta-policy',
    loadComponent: () =>
      import('./shared/components/beta-policy/beta-policy').then((m) => m.BetaPolicy),
    data: { layout: 'public', seo: 'beta-policy' },
  },
  {
    // Les deux textes acceptés avant une candidature Idem Builders (même version,
    // BUILDERS_LEGAL_VERSION) : conditions de participation et données personnelles.
    path: 'builders-terms',
    loadComponent: () =>
      import('./shared/components/builders-terms/builders-terms').then((m) => m.BuildersTerms),
    data: { layout: 'public', seo: 'builders-terms' },
  },
  {
    path: 'builders-privacy',
    loadComponent: () =>
      import('./shared/components/builders-privacy/builders-privacy').then(
        (m) => m.BuildersPrivacy,
      ),
    data: { layout: 'public', seo: 'builders-privacy' },
  },
  {
    // Conditions propres à la simulation : les conditions générales ne disent
    // rien de ce qu'un indice de viabilité vaut, ni du trajet d'un business
    // plan importé. C'est ce que l'utilisateur accepte avant chaque exécution.
    path: 'simulation-terms',
    loadComponent: () =>
      import('./shared/components/simulation-terms/simulation-terms').then(
        (m) => m.SimulationTerms,
      ),
    data: { layout: 'public', seo: 'simulation-terms' },
  },

  // 404 Not Found route
  {
    path: 'not-found',
    loadComponent: () =>
      import('./shared/components/not-found/not-found.component').then((m) => m.NotFoundComponent),
    data: { layout: 'public', seo: 'not-found' },
  },

  // Catch all unknown routes and redirect to 404
  { path: '**', redirectTo: 'not-found' },
];
