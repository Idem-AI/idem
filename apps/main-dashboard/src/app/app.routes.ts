import { Routes } from '@angular/router';
import { authGuard, publicGuard } from './guards/auth.guard';
import { surveyGuard } from './guards/survey.guard';
import { guidedAccessGuard } from './guards/guided-access.guard';
import { translationChunkGuard } from './shared/i18n/translation-chunks';
import { withProjectAccess } from './guards/project-access.guard';
import { EXTENSION_ROUTES } from './modules/extensions/extensions.routes';

export const routes: Routes = withProjectAccess([
  // Redirect root to console
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'console',
  },

  {
    path: 'login',
    title: 'navigation.titles.login',
    loadComponent: () => import('./modules/auth/pages/login/login').then((m) => m.Login),
    canActivate: [publicGuard],
    data: { layout: 'bare' },
  },

  // ============================================
  // CONSOLE ET PROJETS
  // ============================================
  {
    // `/console` et `/projects` servaient deux listes de projets différentes,
    // à maintenir séparément : celle-ci cherchait, filtrait et classait, celle
    // -là non. Une seule page désormais, sous les deux adresses — `/console`
    // reste l'adresse historique, liée depuis le logo et d'autres applications.
    path: 'console',
    title: 'navigation.titles.console',
    loadComponent: () =>
      import('./modules/dashboard/pages/projects-list/projects-list').then((m) => m.ProjectsList),
    canActivate: [authGuard, surveyGuard],
    data: { layout: 'empty' },
  },
  {
    path: 'dashboard',
    redirectTo: 'console',
    pathMatch: 'full',
  },
  {
    // Choisir un projet n'est pas naviguer dans un projet : la barre latérale
    // n'aurait ici que des liens vers les sections d'un projet qu'on n'a pas
    // encore choisi. Barre du haut seule.
    path: 'projects',
    title: 'navigation.titles.projects',
    loadComponent: () =>
      import('./modules/dashboard/pages/projects-list/projects-list').then((m) => m.ProjectsList),
    canActivate: [authGuard, surveyGuard],
    data: { layout: 'empty' },
  },

  // ============================================
  // MON COMPTE (layout: 'dashboard')
  //
  // Un seul espace pour l'offre, les crédits, les paiements, les factures et
  // le profil. Ces informations vivaient sur trois écrans sans lien entre eux,
  // sous une seconde barre latérale ; elles répondent toutes à la même
  // question — « où en est mon compte » — et tiennent donc au même endroit.
  // ============================================
  {
    path: 'account',
    loadComponent: () =>
      import('./modules/account/pages/account-shell/account-shell').then((m) => m.AccountShellPage),
    canActivate: [authGuard],
    // Même règle que la liste des projets : le compte n'appartient à aucun
    // projet, donc pas de navigation de projet à l'écran.
    data: { layout: 'empty' },
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'account.tabs.overview',
        loadComponent: () =>
          import('./modules/account/pages/account-overview/account-overview').then(
            (m) => m.AccountOverviewPage,
          ),
      },
      {
        path: 'plans',
        title: 'billing.plans.title',
        loadComponent: () =>
          import('./modules/account/pages/account-plans/account-plans').then(
            (m) => m.AccountPlansPage,
          ),
      },
      {
        path: 'usage',
        title: 'account.tabs.usage',
        loadComponent: () =>
          import('./modules/account/pages/account-usage/account-usage').then(
            (m) => m.AccountUsagePage,
          ),
      },
      {
        path: 'payments',
        title: 'account.tabs.payments',
        loadComponent: () =>
          import('./modules/account/pages/account-payments/account-payments').then(
            (m) => m.AccountPaymentsPage,
          ),
      },
      {
        path: 'profile',
        title: 'navigation.titles.profilePage',
        loadComponent: () =>
          import('./modules/account/pages/account-profile/account-profile').then(
            (m) => m.AccountProfilePage,
          ),
      },
    ],
  },

  // ============================================
  // IDEM BUILDERS
  //
  // La candidature au programme : hors de tout projet (on y choisit justement
  // le projet à présenter), donc sans barre latérale de projet. Adresse liée
  // depuis le bouton « Rejoindre » de la landing : un visiteur sans compte
  // passe par /login?returnUrl=/builders et revient ici.
  // ============================================
  {
    path: 'builders',
    title: 'navigation.titles.builders',
    loadComponent: () =>
      import('./modules/builders/pages/builders-page/builders-page').then((m) => m.BuildersPage),
    canActivate: [authGuard],
    data: { layout: 'empty' },
  },

  // ============================================
  // FACTURATION
  //
  // `/billing/*` reste l'adresse publique du paiement : AppGen, Simulation et
  // iDeploy y renvoient depuis leurs propres interfaces, et des liens déjà
  // partagés la portent. Les anciennes pages de consultation redirigent vers
  // « Mon compte » ; seul le paiement lui-même vit encore ici.
  // ============================================
  {
    // Après paiement : ce qui a été débité, ce que ça change, où reprendre.
    // Avec la barre du haut, et non en pleine page comme le paiement : une fois
    // payé, on veut justement pouvoir repartir travailler.
    path: 'billing/success',
    title: 'account.outcome.title',
    loadComponent: () =>
      import('./modules/account/pages/payment-outcome/payment-outcome').then(
        (m) => m.PaymentOutcomePage,
      ),
    canActivate: [authGuard],
    data: { layout: 'empty' },
  },
  { path: 'billing', redirectTo: 'account', pathMatch: 'full' },
  { path: 'billing/plans', redirectTo: 'account/plans', pathMatch: 'full' },
  // Lié depuis trois menus sans avoir jamais existé : menait au 404.
  { path: 'settings', redirectTo: 'account/profile', pathMatch: 'full' },
  // Page de paiement partagée : AppGen, Simulation et iDeploy y renvoient avec
  // un code produit et une adresse de retour filtrée.
  {
    path: 'billing/checkout',
    title: 'billing.checkout.title',
    loadComponent: () =>
      import('./modules/billing/pages/billing-checkout-page/billing-checkout-page').then(
        (m) => m.BillingCheckoutPage,
      ),
    canActivate: [authGuard],
    // Sans chrome : payer est une tâche qu'on termine, pas un endroit d'où
    // l'on navigue. Tout ce qui invite à partir travaille contre.
    data: { layout: 'bare' },
  },

  // ============================================
  // ONBOARDING (layout: 'empty')
  // ============================================
  {
    path: 'welcome',
    title: 'navigation.titles.welcome',
    loadComponent: () =>
      import('./modules/onboarding/pages/welcome-survey/welcome-survey').then(
        (m) => m.WelcomeSurveyPage,
      ),
    canActivate: [authGuard],
    data: { layout: 'empty' },
  },

  // ============================================
  // GUIDED MODE ROUTES (layout: 'guided')
  // ============================================
  {
    path: 'guided',
    title: 'navigation.titles.guided',
    loadComponent: () =>
      import('./modules/guided/pages/guided-home/guided-home').then((m) => m.GuidedHomePage),
    canActivate: [authGuard, surveyGuard],
    data: { layout: 'guided' },
  },

  // Le mode Chat a été retiré : les anciens liens et favoris retombent sur le
  // tableau de bord au lieu d'un 404.
  { path: 'chat', redirectTo: 'project/dashboard', pathMatch: 'full' },
  { path: 'chat/new', redirectTo: 'project/dashboard', pathMatch: 'full' },

  // ============================================
  // PROJECT DASHBOARD ROUTES (layout: 'dashboard')
  // ============================================
  {
    path: 'project/dashboard',
    title: 'navigation.titles.dashboard',
    loadComponent: () =>
      import('./modules/dashboard/pages/dashboard/dashboard').then((m) => m.DashboardComponent),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard' },
  },
  {
    path: 'project/branding',
    title: 'navigation.titles.branding',
    loadComponent: () =>
      import('./modules/dashboard/pages/show-branding/show-branding').then(
        (m) => m.ShowBrandingComponent,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard' },
  },
  {
    path: 'project/complete-branding',
    title: 'navigation.titles.completeBranding',
    loadComponent: () =>
      import('./modules/dashboard/pages/complete-branding/complete-branding').then(
        (m) => m.CompleteBrandingPage,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'empty' },
  },
  {
    path: 'project/business-cards',
    title: 'navigation.titles.businessCards',
    loadComponent: () =>
      import('./modules/dashboard/pages/business-cards/business-cards').then(
        (m) => m.BusinessCardsPage,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard' },
  },
  {
    path: 'project/business-cards/edit',
    title: 'navigation.titles.businessCardsEdit',
    loadComponent: () =>
      import('./modules/dashboard/pages/document-editor/document-editor').then(
        (m) => m.DocumentEditorComponent,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'empty', documentType: 'business-card' },
  },
  {
    path: 'project/branding/display',
    title: 'navigation.titles.brandingDisplay',
    loadComponent: () =>
      import('./modules/dashboard/pages/show-branding/components/branding-display/branding-display').then(
        (m) => m.BrandingDisplayComponent,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard' },
  },
  {
    path: 'project/branding/generate',
    title: 'navigation.titles.brandingGenerate',
    loadComponent: () =>
      import('./modules/dashboard/pages/show-branding/branding-generation/branding-generation-page').then(
        (m) => m.BrandingGenerationPage,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard' },
  },
  {
    path: 'project/branding/logo-variations',
    title: 'navigation.titles.logoVariations',
    loadComponent: () =>
      import('./modules/dashboard/pages/create-project/components/logo-variations/logo-variations').then(
        (m) => m.LogoVariationsComponent,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard' },
  },
  {
    path: 'project/branding/select-colors',
    title: 'navigation.titles.selectColors',
    loadComponent: () =>
      import('./modules/dashboard/pages/create-project/components/color-selection/color-selection').then(
        (m) => m.ColorSelectionComponent,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard' },
  },
  {
    path: 'project/branding/select-typography',
    title: 'navigation.titles.selectTypography',
    loadComponent: () =>
      import('./modules/dashboard/pages/create-project/components/typography-selection/typography-selection').then(
        (m) => m.TypographySelectionComponent,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard' },
  },
  {
    // Liste des business plans : un projet en garde plusieurs.
    path: 'project/business-plan',
    title: 'navigation.titles.businessPlans',
    loadComponent: () =>
      import('./modules/dashboard/pages/deliverable-list/deliverable-list').then(
        (m) => m.DeliverableListPage,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard', deliverable: 'businessPlan' },
  },
  {
    path: 'project/business-plan/generate',
    title: 'navigation.titles.businessPlanGenerate',
    loadComponent: () =>
      import('./modules/dashboard/pages/show-business-plan/business-plan-generation/business-plan-generation-page').then(
        (m) => m.BusinessPlanGenerationPage,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard' },
  },
  {
    path: 'project/business-plan/edit',
    title: 'navigation.titles.businessPlanEdit',
    loadComponent: () =>
      import('./modules/dashboard/pages/document-editor/document-editor').then(
        (m) => m.DocumentEditorComponent,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'empty', documentType: 'business-plan' },
  },
  {
    // Déclarée après `generate` et `edit` : un segment littéral n'est pas un identifiant.
    path: 'project/business-plan/:documentId',
    title: 'navigation.titles.businessPlan',
    loadComponent: () =>
      import('./modules/dashboard/pages/show-business-plan/show-business-plan').then(
        (m) => m.ShowBusinessPlan,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard' },
  },
  {
    path: 'project/pitch-deck/edit',
    title: 'navigation.titles.pitchDeckEdit',
    loadComponent: () =>
      import('./modules/dashboard/pages/document-editor/document-editor').then(
        (m) => m.DocumentEditorComponent,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'empty', documentType: 'pitch-deck' },
  },
  {
    path: 'project/branding/edit',
    title: 'navigation.titles.brandingEdit',
    loadComponent: () =>
      import('./modules/dashboard/pages/document-editor/document-editor').then(
        (m) => m.DocumentEditorComponent,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'empty', documentType: 'branding' },
  },
  {
    path: 'project/communication/flyer/edit',
    title: 'navigation.titles.flyerEdit',
    loadComponent: () =>
      import('./modules/dashboard/pages/document-editor/document-editor').then(
        (m) => m.DocumentEditorComponent,
      ),
    canActivate: [translationChunkGuard('communication'), authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'empty', documentType: 'flyer' },
  },
  {
    // Une vidéo sur sa propre page : lecteur, retouches, téléchargement.
    path: 'project/communication/videos/:videoId',
    title: 'navigation.titles.communication',
    loadComponent: () =>
      import('./modules/dashboard/pages/show-communication/video-page/video-page').then(
        (m) => m.VideoPage,
      ),
    canActivate: [translationChunkGuard('communication'), authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard' },
  },
  {
    path: 'project/communication',
    title: 'navigation.titles.communication',
    loadComponent: () =>
      import('./modules/dashboard/pages/show-communication/show-communication').then(
        (m) => m.ShowCommunication,
      ),
    canActivate: [translationChunkGuard('communication'), authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard' },
  },
  {
    // Liste des pitch decks : un projet en garde plusieurs (levée, banque, clients…).
    path: 'project/pitch-deck',
    title: 'navigation.titles.pitchDecks',
    loadComponent: () =>
      import('./modules/dashboard/pages/deliverable-list/deliverable-list').then(
        (m) => m.DeliverableListPage,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard', deliverable: 'pitchDeck' },
  },
  {
    // Choix du type de deck, avant la génération.
    path: 'project/pitch-deck/new',
    title: 'navigation.titles.pitchDeckNew',
    loadComponent: () =>
      import('./modules/dashboard/pages/show-pitch-deck/pitch-deck-new/pitch-deck-new').then(
        (m) => m.PitchDeckNewPage,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard' },
  },
  {
    // Après `new` et `edit` : un segment littéral n'est pas un identifiant.
    path: 'project/pitch-deck/:documentId',
    title: 'navigation.titles.pitchDeck',
    loadComponent: () =>
      import('./modules/dashboard/pages/show-pitch-deck/show-pitch-deck').then(
        (m) => m.ShowPitchDeck,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard' },
  },
  {
    path: 'project/legal-docs',
    title: 'navigation.titles.legalDocs',
    loadComponent: () =>
      import('./modules/dashboard/pages/legal-docs/legal-docs').then((m) => m.LegalDocsPage),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard' },
  },
  {
    path: 'project/legal-docs/edit',
    title: 'navigation.titles.legalDocEdit',
    loadComponent: () =>
      import('./modules/dashboard/pages/document-editor/document-editor').then(
        (m) => m.DocumentEditorComponent,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'empty', documentType: 'legal-doc' },
  },
  {
    // Après `edit` : un segment littéral n'est pas un identifiant.
    path: 'project/legal-docs/:documentId',
    title: 'navigation.titles.legalDoc',
    loadComponent: () =>
      import('./modules/dashboard/pages/legal-docs/show-legal-doc/show-legal-doc').then(
        (m) => m.ShowLegalDocPage,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard' },
  },
  {
    // Récapitulatif seulement : simuler appartient à `apps/simulation`, qui
    // partage la même session IDEM.
    path: 'project/simulations',
    title: 'navigation.titles.simulations',
    loadComponent: () =>
      import('./modules/dashboard/pages/simulations-overview/simulations-overview').then(
        (m) => m.SimulationsOverview,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard' },
  },
  {
    path: 'project/advisor',
    title: 'navigation.titles.advisor',
    loadComponent: () =>
      import('./modules/dashboard/pages/advisor/advisor').then((m) => m.AdvisorPage),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard' },
  },
  // Le plan (diagrammes) n'a plus d'entrée à lui : c'est la première étape
  // d'une application complète, dans « Site et app ». Les anciennes adresses
  // y mènent encore.
  { path: 'project/diagrams', redirectTo: 'project/development/diagrams', pathMatch: 'full' },
  {
    path: 'project/diagrams/generate',
    redirectTo: 'project/development/diagrams/generate',
    pathMatch: 'full',
  },
  {
    path: 'project/development/diagrams',
    title: 'navigation.titles.diagrams',
    loadComponent: () =>
      import('./modules/dashboard/pages/show-diagrams/show-diagrams').then(
        (m) => m.ShowDiagramsComponent,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard' },
  },
  {
    path: 'project/development/diagrams/generate',
    title: 'navigation.titles.diagramsGenerate',
    loadComponent: () =>
      import('./modules/dashboard/pages/show-diagrams/diagram-generation/diagram-generation-page').then(
        (m) => m.DiagramGenerationPage,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard' },
  },
  // Un projet peut avoir son site vitrine et son application : il n'y a plus
  // rien à choisir avant de commencer. L'ancienne page de choix mène à « Site & App ».
  { path: 'project/development/create', redirectTo: 'project/development', pathMatch: 'full' },
  {
    path: 'project/development',
    title: 'navigation.titles.development',
    loadComponent: () =>
      import('./modules/dashboard/pages/development/show-development/show-development').then(
        (m) => m.ShowDevelopment,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard' },
  },
  {
    path: 'project/ideploy',
    title: 'navigation.titles.ideploy',
    loadComponent: () =>
      import('./modules/dashboard/pages/ideploy-overview/ideploy-overview').then(
        (m) => m.IDeployOverview,
      ),
    canActivate: [authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard' },
  },
  // Mettre en ligne passe par iDeploy, et une seule page le résume. Les
  // anciennes pages de déploiement (Terraform) n'ont plus d'adresse ; les
  // liens déjà partagés mènent à la nouvelle.
  { path: 'project/deployments', redirectTo: 'project/ideploy', pathMatch: 'full' },
  { path: 'project/deployments/create', redirectTo: 'project/ideploy', pathMatch: 'full' },
  { path: 'project/deployments/:id', redirectTo: 'project/ideploy', pathMatch: 'full' },

  // Le profil a rejoint « Mon compte » : l'identité et l'offre se consultaient
  // sur deux écrans qui se contredisaient.
  { path: 'project/profile', redirectTo: 'account/profile', pathMatch: 'full' },

  // ============================================
  // FINANCE MODULE ROUTES (layout: 'dashboard')
  // ============================================
  {
    path: 'project/finance',
    title: 'navigation.titles.finance',
    loadComponent: () =>
      import('./modules/dashboard/pages/finance/finance-overview/finance-overview').then(
        (m) => m.FinanceOverviewComponent,
      ),
    canActivate: [translationChunkGuard('finance'), authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard' },
  },
  {
    path: 'project/finance/sheet',
    title: 'navigation.titles.finance',
    loadComponent: () =>
      import('./modules/dashboard/pages/finance/finance-sheet/finance-sheet').then(
        (m) => m.FinanceSheetComponent,
      ),
    canActivate: [translationChunkGuard('finance'), authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard' },
  },
  {
    path: 'project/finance/products',
    title: 'navigation.titles.financeProducts',
    loadComponent: () =>
      import('./modules/dashboard/pages/finance/finance-section-stub/finance-section-stub').then(
        (m) => m.FinanceSectionStubComponent,
      ),
    canActivate: [translationChunkGuard('finance'), authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard', sectionKey: 'products' },
  },
  {
    path: 'project/finance/sales',
    title: 'navigation.titles.financeSales',
    loadComponent: () =>
      import('./modules/dashboard/pages/finance/finance-section-stub/finance-section-stub').then(
        (m) => m.FinanceSectionStubComponent,
      ),
    canActivate: [translationChunkGuard('finance'), authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard', sectionKey: 'salesObjectives' },
  },
  {
    path: 'project/finance/charges',
    title: 'navigation.titles.financeCharges',
    loadComponent: () =>
      import('./modules/dashboard/pages/finance/finance-section-stub/finance-section-stub').then(
        (m) => m.FinanceSectionStubComponent,
      ),
    canActivate: [translationChunkGuard('finance'), authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard', sectionKey: 'variableCharges' },
  },
  {
    path: 'project/finance/fixed-charges',
    title: 'navigation.titles.financeFixedCharges',
    loadComponent: () =>
      import('./modules/dashboard/pages/finance/finance-section-stub/finance-section-stub').then(
        (m) => m.FinanceSectionStubComponent,
      ),
    canActivate: [translationChunkGuard('finance'), authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard', sectionKey: 'fixedCharges' },
  },
  {
    path: 'project/finance/taxes',
    title: 'navigation.titles.financeTaxes',
    loadComponent: () =>
      import('./modules/dashboard/pages/finance/finance-section-stub/finance-section-stub').then(
        (m) => m.FinanceSectionStubComponent,
      ),
    canActivate: [translationChunkGuard('finance'), authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard', sectionKey: 'taxesParams' },
  },
  {
    path: 'project/finance/revenue',
    title: 'navigation.titles.financeRevenue',
    loadComponent: () =>
      import('./modules/dashboard/pages/finance/finance-section-stub/finance-section-stub').then(
        (m) => m.FinanceSectionStubComponent,
      ),
    canActivate: [translationChunkGuard('finance'), authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard', sectionKey: 'revenueParams' },
  },
  {
    path: 'project/finance/investments',
    title: 'navigation.titles.financeInvestments',
    loadComponent: () =>
      import('./modules/dashboard/pages/finance/finance-section-stub/finance-section-stub').then(
        (m) => m.FinanceSectionStubComponent,
      ),
    canActivate: [translationChunkGuard('finance'), authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard', sectionKey: 'investments' },
  },
  {
    path: 'project/finance/amortization',
    title: 'navigation.titles.financeAmortization',
    loadComponent: () =>
      import('./modules/dashboard/pages/finance/finance-section-stub/finance-section-stub').then(
        (m) => m.FinanceSectionStubComponent,
      ),
    canActivate: [translationChunkGuard('finance'), authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard', sectionKey: 'amortization' },
  },
  {
    path: 'project/finance/financing',
    title: 'navigation.titles.financeFinancing',
    loadComponent: () =>
      import('./modules/dashboard/pages/finance/finance-section-stub/finance-section-stub').then(
        (m) => m.FinanceSectionStubComponent,
      ),
    canActivate: [translationChunkGuard('finance'), authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard', sectionKey: 'financing' },
  },
  {
    path: 'project/finance/calendar',
    title: 'navigation.titles.financeCalendar',
    loadComponent: () =>
      import('./modules/dashboard/pages/finance/finance-section-stub/finance-section-stub').then(
        (m) => m.FinanceSectionStubComponent,
      ),
    canActivate: [translationChunkGuard('finance'), authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard', sectionKey: 'fiscalCalendar' },
  },
  {
    path: 'project/finance/ratios-params',
    title: 'navigation.titles.financeRatiosParams',
    loadComponent: () =>
      import('./modules/dashboard/pages/finance/finance-section-stub/finance-section-stub').then(
        (m) => m.FinanceSectionStubComponent,
      ),
    canActivate: [translationChunkGuard('finance'), authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard', sectionKey: 'ratiosParams' },
  },
  {
    path: 'project/finance/exploitation',
    title: 'navigation.titles.financeExploitation',
    loadComponent: () =>
      import('./modules/dashboard/pages/finance/finance-section-stub/finance-section-stub').then(
        (m) => m.FinanceSectionStubComponent,
      ),
    canActivate: [translationChunkGuard('finance'), authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard', sectionKey: 'compteExploitation' },
  },
  {
    path: 'project/finance/bilan',
    title: 'navigation.titles.financeBilan',
    loadComponent: () =>
      import('./modules/dashboard/pages/finance/finance-section-stub/finance-section-stub').then(
        (m) => m.FinanceSectionStubComponent,
      ),
    canActivate: [translationChunkGuard('finance'), authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard', sectionKey: 'bilan' },
  },
  {
    path: 'project/finance/cashflow',
    title: 'navigation.titles.financeCashflow',
    loadComponent: () =>
      import('./modules/dashboard/pages/finance/finance-section-stub/finance-section-stub').then(
        (m) => m.FinanceSectionStubComponent,
      ),
    canActivate: [translationChunkGuard('finance'), authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard', sectionKey: 'fluxTresorerie' },
  },
  {
    path: 'project/finance/ratios',
    title: 'navigation.titles.financeRatios',
    loadComponent: () =>
      import('./modules/dashboard/pages/finance/finance-section-stub/finance-section-stub').then(
        (m) => m.FinanceSectionStubComponent,
      ),
    canActivate: [translationChunkGuard('finance'), authGuard, surveyGuard, guidedAccessGuard],
    data: { layout: 'dashboard', sectionKey: 'ratios' },
  },

  // ============================================
  // ÉQUIPE DU PROJET
  //
  // Le propriétaire invite, règle les accès, crée des groupes. Réservée au
  // propriétaire (`project-space-routes.ts`) : un membre reçoit la 404.
  // ============================================
  {
    path: 'project/team',
    title: 'navigation.titles.team',
    loadComponent: () => import('./modules/team/pages/team-page/team-page').then((m) => m.TeamPage),
    canActivate: [authGuard, surveyGuard],
    data: { layout: 'dashboard' },
  },
  {
    // Lien de l'e-mail d'invitation. Hors de tout projet : on n'en fait pas
    // encore partie. Un visiteur déconnecté passe par la connexion et revient.
    path: 'invitations/:token',
    title: 'navigation.titles.invitation',
    loadComponent: () =>
      import('./modules/team/pages/invitation-page/invitation-page').then((m) => m.InvitationPage),
    canActivate: [authGuard],
    data: { layout: 'empty' },
  },

  // Project creation route
  {
    path: 'create-project',
    title: 'navigation.titles.createProject',
    loadComponent: () =>
      import('./modules/dashboard/pages/create-project/create-project').then(
        (m) => m.CreateProjectComponent,
      ),
    // Comme l'écran de connexion : le profil seul en haut à droite, sans
    // crédits ni barre, et sans le dock de changement de mode.
    data: { layout: 'empty', topbar: 'minimal', modeDock: false },
  },
  // 404 Not Found route
  {
    path: 'not-found',
    title: 'navigation.titles.notFound',
    loadComponent: () =>
      import('./shared/components/not-found/not-found.component').then((m) => m.NotFoundComponent),
    data: { layout: 'empty' },
  },

  // Catch all unknown routes and redirect to 404
  // Les pages propres à une édition (`modules/extensions`), avant la page introuvable.
  ...EXTENSION_ROUTES,

  { path: '**', redirectTo: 'not-found' },
]);
