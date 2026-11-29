/**
 * Modèle économique de la plateforme.
 *
 * Transcription de la page de tarification publique
 * (`apps/landing/src/app/pages/pricing-page/`). Toute évolution de cette page
 * doit être répercutée ici — c'est la source de vérité commerciale.
 *
 * Trois principes structurent tout le reste :
 *
 *  1. **La devise de référence est le F CFA (XAF)**, pas le dollar. Les prix
 *     sont affichés en F, les montants USD ne sont que des approximations de
 *     comparaison. Les montants sont stockés en XAF entiers (le F CFA n'a pas
 *     de subdivision) et convertis en USD pour être comparés au coût des
 *     tokens, qui est facturé en dollars par les fournisseurs.
 *
 *  2. **Trois moteurs aux compteurs de crédits SÉPARÉS** : Business, AppGen et
 *     iDeploy. Un crédit Business ne paie pas une génération AppGen. Le grand
 *     livre est donc indexé par (utilisateur, moteur), et non par utilisateur.
 *
 *  3. **Le revenu n'est pas seulement de l'abonnement.** Packs à l'unité,
 *     recharges de crédits, Project Pass, passes 24 h/7 j, options managées et
 *     bundles pèsent autant dans le chiffre d'affaires : le modèle les traite
 *     tous comme des achats facturables.
 *
 * Aucun prestataire de paiement n'est branché : Mobile Money (MTN MoMo, Orange
 * Money) et carte sont déclarés mais aucun encaissement n'a lieu.
 */

// ============================================
// MOTEURS
// ============================================

/**
 * Les trois produits de la plateforme. Chacun a son propre compteur de crédits
 * et ses propres plans : un même utilisateur peut être abonné aux trois.
 */
export type BillingEngine = 'business' | 'appgen' | 'ideploy';

export const BILLING_ENGINES: BillingEngine[] = ['business', 'appgen', 'ideploy'];

// ============================================
// DEVISE
// ============================================

/**
 * Taux XAF → USD utilisé pour rapprocher le revenu du coût des tokens (facturé
 * en dollars). Surchargeable par `XAF_USD_RATE` sans redéploiement, car le taux
 * bouge et un taux figé faussrait le calcul de marge dans le temps.
 *
 * Valeur par défaut alignée sur les équivalences de la page publique
 * (2 999 F ≈ 5,2 $ → ~577 F/$).
 */
export const DEFAULT_XAF_PER_USD = 577;

export function getXafPerUsd(): number {
  const parsed = Number(process.env.XAF_USD_RATE);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_XAF_PER_USD;
}

/** Convertit un montant XAF en USD, pour comparaison avec le coût d'inférence. */
export function xafToUsd(amountXaf: number): number {
  return Math.round((amountXaf / getXafPerUsd()) * 100) / 100;
}

// ============================================
// PRODUITS
// ============================================

/**
 * Nature d'un produit facturable. Distinguer ces types est indispensable au
 * pilotage : un pack à l'unité et un abonnement ne se comparent pas (l'un est
 * ponctuel, l'autre récurrent) et seul le second alimente le MRR.
 */
export type BillingProductKind =
  /** Abonnement récurrent (mensuel ou annuel). */
  | 'subscription'
  /** Achat unique donnant des livrables + des crédits (Identity Pack…). */
  | 'pack'
  /** Achat de crédits secs (Boost, Standard, Growth, Power). */
  | 'recharge'
  /** Project Pass AppGen : débloque un projet (téléchargement, GitHub, déploiement). */
  | 'project_pass'
  /** Passe à durée limitée (24 h, 7 j). */
  | 'day_pass'
  /** Option mensuelle (WAF, autoscaling, sauvegardes, Social Starter/Pro…). */
  | 'addon'
  /** Offre groupée multi-moteurs à tarif remisé. */
  | 'bundle'
  /** Consommation hors forfait (bande passante, déploiement supplémentaire). */
  | 'overage';

export type BillingInterval = 'month' | 'year' | 'one_time';

export interface BillingProductModel {
  id?: string;
  /** Identifiant stable, référencé par les abonnements et les factures. */
  code: string;
  kind: BillingProductKind;
  /** `null` pour un bundle, qui couvre plusieurs moteurs. */
  engine: BillingEngine | null;
  name: string;
  description?: string;
  /** Prix en XAF (entier). */
  priceXaf: number;
  /**
   * Prix réduit quand l'achat part d'un projet IDEM déjà structuré.
   *
   * Propre à iSimulate : le moteur n'a alors ni document à analyser ni
   * informations à redemander, donc moins de tokens à consommer. C'est une
   * remise **justifiée par le coût réel**, pas une promotion — d'où un champ
   * dédié plutôt qu'un rabais appliqué à la volée.
   */
  idemPriceXaf?: number;
  interval: BillingInterval;
  /** Crédits accordés (par période pour un abonnement, une fois sinon). */
  credits: number;
  /** Durée de validité d'un passe, en heures. */
  validityHours?: number;
  /** Valeur de `users.subscription` impliquée par ce produit, s'il en implique une. */
  subscriptionTier?: 'free' | 'pro' | 'enterprise';
  /** Mis en avant sur la page publique. */
  highlighted?: boolean;
  features?: string[];
  /** Remise annoncée par rapport à l'achat séparé (ex. `-33%`). */
  discountLabel?: string;
  /** Alternative locale, pour l'argumentaire de la page publique. */
  localAlternative?: string;
  isActive: boolean;
  sortOrder?: number;
  createdAt?: Date;
  updatedAt?: Date;
}

// ============================================
// CRÉDITS
// ============================================

/**
 * Une RÉGÉNÉRATION demandée depuis le panneau « Identité visuelle », sur une
 * marque déjà en place, coûte 1,5 fois la génération simple équivalente : elle
 * relance le moteur sur un livrable déjà payé et livré.
 */
export const REGENERATION_MULTIPLIER = 1.5;

const REVISION_COST = 1;
const LOGO_RELAUNCH_COST = 10;
/** La charte graphique (session de logo + identité). */
const LOGO_BRAND_COST = 60;
/**
 * Vidéo motion design, au périmètre de référence (15 s, un format, HD) :
 * DEUX FOIS la charte graphique. Le prix réel suit le périmètre choisi
 * (cf. `services/Communication/video/video.pricing.ts`).
 */
const MOTION_VIDEO_REFERENCE_COST = 2 * LOGO_BRAND_COST;
const regeneration = (base: number) => Math.ceil(base * REGENERATION_MULTIPLIER);

/**
 * Barème Business : ce que coûte chaque livrable, en crédits.
 * Repris de la section « price list » de la page publique.
 */
export const BUSINESS_CREDIT_COSTS = {
  revision: REVISION_COST,
  flyer: 2,
  /** Visuel entièrement généré par IA, par opposition au moteur de templates. */
  ai_visual: 5,
  /** Carrousel ou jeu de diapositives, jusqu'à 10 vues. */
  carousel: 5,
  business_card: 10,
  /**
   * Relance de 4 visuels de logo au-delà de la session incluse.
   *
   * Le barème du modèle limite la session de logo à 8-10 visuels ; au-delà,
   * chaque relance se paie — c'est le poste le plus coûteux à produire.
   */
  logo_relaunch: LOGO_RELAUNCH_COST,
  /** Nouveaux logos (ou logo amélioré) depuis le panneau : 1,5 × une relance. */
  logo_regenerate: regeneration(LOGO_RELAUNCH_COST),
  /** Nouvelles palettes ou polices depuis le panneau : 1,5 × une révision. */
  brand_regenerate: regeneration(REVISION_COST),
  editorial_calendar: 15,
  /**
   * Une PÉRIODE de communication : son brief éditorial + ses contenus datés.
   * Même prix que l'ancien calendrier éditorial, dont elle prend la place —
   * mais chaque période neuve est un livrable neuf (cf. la portée passée à
   * `firstThenRevision`), sinon douze mois de plan coûteraient 26 crédits.
   */
  communication_plan: 15,
  pitch_deck: 35,
  /** Stratégie de communication complète : audit, cibles, canaux, ton. */
  communication_strategy: 40,
  financial_forecast: 40,
  /** Manuel de procédures (feuille de route du modèle). */
  procedures_manual: 45,
  /** Vidéo courte générée par IA (8 s) — le seul livrable réellement cher. */
  short_video: 60,
  logo_brand: LOGO_BRAND_COST,
  /** Vidéo motion design au périmètre de référence ; le prix réel suit le périmètre. */
  motion_video: MOTION_VIDEO_REFERENCE_COST,
  /**
   * Nouvel export d'une vidéo déjà payée (textes ou musique retouchés) : une
   * fraction du périmètre, calculée par `video.pricing.ts` — valeur nominale ici.
   */
  motion_video_rerender: Math.ceil(MOTION_VIDEO_REFERENCE_COST * 0.1),
  /** Kit juridique OHADA : statuts, pacte d'associés, CGV/CGU. */
  legal_kit: 65,
  business_plan: 70,
  /**
   * NOUVELLE MISE EN PAGE d'un document déjà rédigé : seul l'auteur des pages travaille (aucun texte réécrit, aucune
   * recherche) — environ le tiers du livrable, modulé par le cran de créativité.
   */
  business_plan_relayout: 25,
  pitch_deck_relayout: 12,
} as const;

/**
 * Crédits inclus dans un Project Pass AppGen (999 F) : ils couvrent les
 * modifications IA une fois le projet débloqué.
 */
export const APPGEN_PROJECT_PASS_CREDITS = 30;

/** Report de crédits non consommés, en mois (« 2-month rollover »). */
export const CREDIT_ROLLOVER_MONTHS = 2;

/** Bonus de fidélité maximal sur les crédits mensuels (« up to +30% »). */
export const MAX_LOYALTY_BONUS_RATE = 0.3;

// ============================================
// FACTURATION
// ============================================

/**
 * Remise annuelle : « annual billing, 2 months free (-16%) ».
 * 10 mois payés sur 12 ⇒ 16,67 % de remise.
 */
export const ANNUAL_DISCOUNT_RATE = 2 / 12;

/** Nombre d'échéances acceptées pour un paiement annuel (1 ou 3). */
export const ALLOWED_INSTALLMENTS = [1, 3] as const;

/**
 * Origine d'une ligne de facturation.
 *
 * `pawapay` couvre tout l'encaissement Mobile Money : l'opérateur réellement
 * débité (MTN, Orange, Wave…) est porté par la transaction, pas par la
 * facture — c'est le prestataire qui nous verse les fonds, et c'est lui qui
 * fait foi au rapprochement bancaire.
 *
 * `beta` et `welcome` ne sont pas des paiements mais des octrois : les isoler
 * évite de compter un accès offert comme du chiffre d'affaires.
 */
export type PaymentProvider =
  | 'manual'
  | 'pawapay'
  | 'beta'
  | 'welcome'
  | 'mtn_momo'
  | 'orange_money'
  | 'card';

/** Tarifs hors forfait, en XAF. */
export const OVERAGE_RATES = {
  /** Bande passante iDeploy au-delà du quota. */
  bandwidth_gb: 25,
  /** Déploiement au-delà des 5 gratuits (pack de 10 à 900 F). */
  deployment: 100,
} as const;

export type OverageKind = keyof typeof OVERAGE_RATES;

// ============================================
// ABONNEMENTS
// ============================================

export type SubscriptionStatus = 'active' | 'trialing' | 'past_due' | 'canceled' | 'expired';

export interface BillingSubscriptionModel {
  id?: string;
  userId: string;
  engine: BillingEngine;
  productCode: string;
  status: SubscriptionStatus;
  /** Montant réellement facturé par période, en XAF. */
  priceXaf: number;
  interval: BillingInterval;
  /** Échéances du paiement annuel (1 ou 3). */
  installments?: number;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  canceledAt?: Date;
  /** Périodes consécutives payées — alimente le bonus de fidélité. */
  consecutivePeriods?: number;
  provider: PaymentProvider;
  providerSubscriptionId?: string;
  providerCustomerId?: string;
  /**
   * Fin de la tolérance après une échéance impayée. Tant qu'elle n'est pas
   * dépassée, l'accès est maintenu : le Mobile Money n'ayant pas de
   * prélèvement automatique, un retard de paiement est la norme, pas un signal
   * de départ.
   */
  graceEndsAt?: Date;
  /** Résiliation demandée : l'accès court jusqu'à la fin de la période payée. */
  cancelAtPeriodEnd?: boolean;
  /** Regroupe les lignes issues d'un même bundle. */
  bundleId?: string;
  /** Dernière relance envoyée, pour ne pas relancer deux fois le même jour. */
  lastReminderAt?: Date;
  /** Paiement qui a ouvert la période courante. */
  paymentTransactionId?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

// ============================================
// ACHATS PONCTUELS
// ============================================

/**
 * Achat unique : pack, recharge, passe ou option. Séparé des abonnements pour
 * que le chiffre d'affaires ponctuel soit mesurable indépendamment du récurrent
 * (le mix des deux est un indicateur clé de ce modèle).
 */
export interface BillingPurchaseModel {
  id?: string;
  userId: string;
  productCode: string;
  kind: BillingProductKind;
  engine: BillingEngine | null;
  priceXaf: number;
  creditsGranted: number;
  /** Projet concerné, pour un Project Pass AppGen. */
  projectId?: string;
  /** Fin de validité, pour un passe à durée limitée. */
  expiresAt?: Date;
  provider: PaymentProvider;
  providerPaymentId?: string;
  /** Transaction qui a payé cet achat — index unique : une livraison par paiement. */
  paymentTransactionId?: string;
  /** Jour `YYYY-MM-DD` de l'achat. */
  day: string;
  createdAt?: Date;
  updatedAt?: Date;
}

// ============================================
// FACTURES
// ============================================

export type InvoiceStatus = 'draft' | 'open' | 'paid' | 'void' | 'uncollectible';

export interface BillingInvoiceModel {
  id?: string;
  userId: string;
  subscriptionId?: string;
  purchaseId?: string;
  productCode: string;
  kind: BillingProductKind;
  engine: BillingEngine | null;
  number: string;
  status: InvoiceStatus;
  /** Montant en XAF — devise de référence. */
  amountXaf: number;
  /** Équivalent USD au taux du jour, pour la comparaison au coût des tokens. */
  amountUsd: number;
  /** Taux XAF/USD appliqué, conservé pour pouvoir auditer la conversion. */
  xafPerUsd: number;
  periodStart?: Date;
  periodEnd?: Date;
  /** Jour `YYYY-MM-DD` de reconnaissance du revenu — clé d'agrégation. */
  day: string;
  issuedAt: Date;
  paidAt?: Date;
  provider: PaymentProvider;
  providerInvoiceId?: string;
  /** Transaction qui a réglé la facture. */
  paymentTransactionId?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

// ============================================
// GRAND LIVRE DE CRÉDITS
// ============================================

export type CreditEntryReason =
  | 'plan_grant'
  | 'pack_grant'
  | 'recharge'
  | 'pass_grant'
  | 'loyalty_bonus'
  | 'rollover_expiry'
  | 'manual_adjustment'
  | 'consumption'
  | 'refund'
  /**
   * Crédit de bienvenue accordé une fois aux comptes antérieurs à la
   * facturation. Sa propre raison, et non `manual_adjustment` : c'est ce qui
   * rend l'octroi rejouable sans risque (on sait qui l'a déjà reçu) et
   * mesurable séparément dans le panel admin.
   */
  | 'welcome_grant'
  /** Recharge du portefeuille en francs (mobile money ou code IDEM). */
  | 'topup'
  /** Conversion des anciens crédits en francs, à la bascule du modèle. */
  | 'conversion'
  /** Bonus de recharge ou geste commercial versé au portefeuille. */
  | 'bonus'
  /** Crédits de programme attribués à un bénéficiaire (compte `programme:<id>`). */
  | 'program_grant';

/**
 * Mouvement de crédits sur le compteur d'UN moteur.
 *
 * Append-only, avec `balanceAfter` : permet de justifier un solde, de rejouer un
 * litige, et de relier une consommation à la génération IA correspondante
 * (`aiUsageEventId`) — donc de comparer le prix payé en crédits au coût réel en
 * tokens, livrable par livrable.
 */
export interface CreditLedgerEntryModel {
  id?: string;
  userId: string;
  /** Moteur historique, portefeuille (`wallet`) ou compte de droits prépayés. */
  engine: import('./offer.model').LedgerAccount;
  delta: number;
  /** Solde du compteur de CE moteur après application. */
  balanceAfter: number;
  reason: CreditEntryReason;
  /** Livrable facturé, selon le barème du moteur. */
  action?: string;
  projectId?: string;
  feature?: string;
  element?: string;
  aiUsageEventId?: string;
  subscriptionId?: string;
  purchaseId?: string;
  /** Péremption des crédits reportés (rollover de 2 mois). */
  expiresAt?: Date;
  /**
   * Date à laquelle cet octroi a été traité par la tâche de péremption.
   *
   * Sans ce marqueur, la tâche relirait indéfiniment les mêmes écritures :
   * `expiresAt` reste dans le passé pour toujours. Il vaut aussi trace — on
   * sait quand et pourquoi un solde a fondu.
   */
  expiredAt?: Date;
  note?: string;
  /** Plafond auquel le mouvement se rattache (`kit:<projet>`, `croissance:2026-10`). */
  capKey?: string;
  day: string;
  createdAt?: Date;
  updatedAt?: Date;
}

// ============================================
// CATALOGUE PAR DÉFAUT
// ============================================

type SeedProduct = Omit<BillingProductModel, 'id' | 'createdAt' | 'updatedAt'>;

/**
 * Catalogue complet, transcrit de la page publique. Sert de graine :
 * `seedProducts()` n'écrase jamais un produit existant, pour qu'un prix ajusté
 * en production survive au redémarrage.
 */
export const DEFAULT_PRODUCTS: SeedProduct[] = [
  // ── Le portefeuille ──────────────────────────────────────────────────────
  //
  // Depuis le modèle « Créer, Garder, Faire tourner », le mobile money ne paie plus qu'une chose :
  // la RECHARGE du portefeuille, du montant choisi (100 F à 500 000 F, par pas de 50 F). Le prix
  // ci-dessous est celui de 3 000 F (l'offre de référence, le forfait Croissance), base des prix
  // locaux par pays, appliqués au prorata ; tout le reste (forfaits,
  // versions finales, packs, compteurs, domaines) s'achète depuis le portefeuille
  // (`models/offer.model.ts`). Les produits historiques plus bas restent pour les abonnements en
  // cours, désactivés à la vente par `npm run billing:migrate-offer`.
  {
    code: 'wallet-topup',
    kind: 'recharge',
    engine: null,
    name: 'Recharge du portefeuille',
    description: 'Créditez votre portefeuille IDEM du montant de votre choix. Bonus de 5 % dès 5 000 F, 10 % dès 10 000 F.',
    priceXaf: 3000,
    interval: 'one_time',
    credits: 3000,
    isActive: true,
    sortOrder: 1,
  },

  // ── A. IDEM Business ─────────────────────────────────────────────────────
  {
    code: 'business-discovery',
    kind: 'subscription',
    engine: 'business',
    name: 'Discovery',
    description: 'Explorer chaque livrable avant de payer (aperçus filigranés).',
    priceXaf: 0,
    interval: 'month',
    credits: 5,
    subscriptionTier: 'free',
    features: ['Aperçu filigrané de chaque livrable', '1 projet actif', 'Support communautaire'],
    isActive: true,
    sortOrder: 10,
  },
  {
    code: 'business-essential',
    kind: 'subscription',
    engine: 'business',
    name: 'Essential',
    description: "Le back-office virtuel de l'entrepreneur actif.",
    priceXaf: 2999,
    interval: 'month',
    credits: 150,
    subscriptionTier: 'pro',
    highlighted: true,
    features: [
      '150 crédits/mois, report sur 2 mois',
      'Documents légaux : génération + mises à jour',
      'Exports sans filigrane (Word, PPT, PDF)',
      'Bonus de fidélité jusqu’à +30 % de crédits',
    ],
    isActive: true,
    sortOrder: 20,
  },
  {
    code: 'business-growth',
    kind: 'subscription',
    engine: 'business',
    name: 'Growth',
    description: 'Pour les PME structurées qui pilotent leur activité dans IDEM.',
    priceXaf: 7999,
    interval: 'month',
    credits: 500,
    subscriptionTier: 'pro',
    features: [
      '500 crédits/mois (16 F le crédit)',
      '3 projets actifs',
      'Suivi prévisionnel vs réalisé + alertes',
      'Veille juridique OHADA incluse',
      'IDEM Social Starter inclus',
    ],
    isActive: true,
    sortOrder: 30,
  },
  {
    code: 'business-cabinet',
    kind: 'subscription',
    engine: 'business',
    name: 'Cabinet',
    description: 'Pour les agences, consultants et comptables à clientèle.',
    priceXaf: 19999,
    interval: 'month',
    credits: 1500,
    subscriptionTier: 'enterprise',
    features: [
      '1 500 crédits/mois (13,3 F le crédit)',
      '10 projets actifs (multi-clients)',
      'Livrables en marque blanche',
      'IDEM Social Pro inclus',
    ],
    isActive: true,
    sortOrder: 40,
  },

  // ── Packs Business (achat unique) ────────────────────────────────────────
  {
    code: 'pack-identity',
    kind: 'pack',
    engine: 'business',
    name: 'Identity Pack',
    description: 'Logo HD + charte graphique + cartes de visite personnalisables.',
    priceXaf: 1999,
    interval: 'one_time',
    credits: 80,
    localAlternative: '50 000 – 95 000 F chez un graphiste',
    isActive: true,
    sortOrder: 50,
  },
  {
    code: 'pack-strategy',
    kind: 'pack',
    engine: 'business',
    name: 'Strategy Pack',
    description: 'Business plan + pitch deck + prévisions financières sur 3 ans.',
    priceXaf: 2999,
    interval: 'one_time',
    credits: 155,
    localAlternative: '225 000 – 700 000 F chez un consultant',
    isActive: true,
    sortOrder: 60,
  },
  {
    code: 'pack-compliance',
    kind: 'pack',
    engine: 'business',
    name: 'Compliance Pack',
    description: 'Kit juridique OHADA (statuts, pacte d’associés, CGU) + manuel de procédures.',
    priceXaf: 2499,
    interval: 'one_time',
    credits: 120,
    localAlternative: '300 000 F et plus en cabinet',
    isActive: true,
    sortOrder: 70,
  },
  {
    code: 'pack-complete',
    kind: 'pack',
    engine: 'business',
    name: 'Full Business Pack',
    description: 'Identity + Strategy + Compliance : tout pour lancer crédible.',
    priceXaf: 4999,
    interval: 'one_time',
    credits: 265,
    discountLabel: '-33 % vs packs séparés',
    localAlternative: '500 000 – 1 000 000 F avec des prestataires locaux',
    highlighted: true,
    isActive: true,
    sortOrder: 80,
  },

  // ── Options Social ───────────────────────────────────────────────────────
  {
    code: 'social-starter',
    kind: 'addon',
    engine: 'business',
    name: 'IDEM Social Starter',
    description: '2 réseaux connectés, 30 publications programmées/mois.',
    priceXaf: 1999,
    interval: 'month',
    credits: 0,
    isActive: true,
    sortOrder: 90,
  },
  {
    code: 'social-pro',
    kind: 'addon',
    engine: 'business',
    name: 'IDEM Social Pro',
    description: '6 réseaux, publications illimitées, rapport mensuel.',
    priceXaf: 4999,
    interval: 'month',
    credits: 0,
    highlighted: true,
    isActive: true,
    sortOrder: 100,
  },

  // ── B. IDEM AppGen ───────────────────────────────────────────────────────
  {
    code: 'appgen-discovery',
    kind: 'subscription',
    engine: 'appgen',
    name: 'Discovery',
    description: '3 générations complètes par jour, aperçu navigateur illimité.',
    priceXaf: 0,
    interval: 'month',
    credits: 0,
    subscriptionTier: 'free',
    features: ['3 générations complètes/jour', 'Project Pass à 999 F par projet'],
    isActive: true,
    sortOrder: 110,
  },
  {
    code: 'appgen-starter',
    kind: 'subscription',
    engine: 'appgen',
    name: 'Starter',
    description: '7× moins cher au crédit que Lovable Pro.',
    priceXaf: 2999,
    interval: 'month',
    credits: 150,
    subscriptionTier: 'pro',
    highlighted: true,
    features: [
      'Générations initiales illimitées',
      'Project Pass inclus sur tous les projets',
      '150 crédits/mois, report sur 2 mois',
    ],
    isActive: true,
    sortOrder: 120,
  },
  {
    code: 'appgen-pro',
    kind: 'subscription',
    engine: 'appgen',
    name: 'Pro',
    description: 'Pour les builders qui livrent chaque semaine.',
    priceXaf: 9999,
    interval: 'month',
    credits: 550,
    subscriptionTier: 'pro',
    features: ['550 crédits/mois', 'Modèles IA premium', 'Support prioritaire'],
    isActive: true,
    sortOrder: 130,
  },
  {
    code: 'appgen-studio',
    kind: 'subscription',
    engine: 'appgen',
    name: 'Studio',
    description: 'Pour les agences qui construisent pour leurs clients.',
    priceXaf: 24999,
    interval: 'month',
    credits: 1500,
    subscriptionTier: 'enterprise',
    features: ['1 500 crédits/mois', '5 sièges', 'Accès API', 'Marque blanche'],
    isActive: true,
    sortOrder: 140,
  },
  {
    code: 'appgen-project-pass',
    kind: 'project_pass',
    engine: 'appgen',
    name: 'Project Pass',
    description:
      'Débloque un projet : modifications IA, téléchargement ZIP, push GitHub, déploiement.',
    priceXaf: 999,
    interval: 'one_time',
    credits: APPGEN_PROJECT_PASS_CREDITS,
    isActive: true,
    sortOrder: 150,
  },
  {
    code: 'appgen-pass-24h',
    kind: 'day_pass',
    engine: 'appgen',
    name: 'Passe 24 h',
    description: '« Je teste mon idée ce soir. »',
    priceXaf: 500,
    interval: 'one_time',
    credits: 25,
    validityHours: 24,
    isActive: true,
    sortOrder: 160,
  },
  {
    code: 'appgen-pass-7d',
    kind: 'day_pass',
    engine: 'appgen',
    name: 'Passe 7 jours',
    description: '« Je prépare la démo de vendredi. »',
    priceXaf: 1499,
    interval: 'one_time',
    credits: 90,
    validityHours: 24 * 7,
    isActive: true,
    sortOrder: 170,
  },

  // ── C. iDeploy ───────────────────────────────────────────────────────────
  {
    code: 'ideploy-hobby',
    kind: 'subscription',
    engine: 'ideploy',
    name: 'Hobby',
    description: 'Première mise en production gratuite, usage commercial autorisé.',
    priceXaf: 0,
    interval: 'month',
    credits: 0,
    subscriptionTier: 'free',
    features: [
      '2 apps (mise en veille après 30 min), 512 Mo',
      '5 déploiements gratuits, puis 100 F',
      '50 Go de trafic/mois',
    ],
    isActive: true,
    sortOrder: 180,
  },
  {
    code: 'ideploy-starter',
    kind: 'subscription',
    engine: 'ideploy',
    name: 'Deploy Starter',
    description: 'Vos apps restent éveillées, vos données sauvegardées.',
    priceXaf: 2999,
    interval: 'month',
    credits: 0,
    subscriptionTier: 'pro',
    highlighted: true,
    features: [
      '3 apps toujours actives',
      'Déploiements illimités',
      '100 Go de trafic/mois',
      '1 base persistante (2 Go) + sauvegardes hebdomadaires',
    ],
    isActive: true,
    sortOrder: 190,
  },
  {
    code: 'ideploy-pro',
    kind: 'subscription',
    engine: 'ideploy',
    name: 'Deploy Pro',
    description: 'Pour les produits en croissance réelle.',
    priceXaf: 9999,
    interval: 'month',
    credits: 0,
    subscriptionTier: 'pro',
    features: [
      '10 apps, pool de 8 Go de RAM',
      '500 Go de trafic/mois',
      '5 bases (10 Go) + sauvegardes quotidiennes',
      'Monitoring complet + alertes',
    ],
    isActive: true,
    sortOrder: 200,
  },
  {
    code: 'ideploy-scale',
    kind: 'subscription',
    engine: 'ideploy',
    name: 'Deploy Scale',
    description: 'Haute disponibilité pour charges sérieuses.',
    priceXaf: 24999,
    interval: 'month',
    credits: 0,
    subscriptionTier: 'enterprise',
    features: [
      '25 apps, pool de 24 Go, 2 To de trafic',
      'Haute disponibilité + autoscaling',
      'Bases illimitées (50 Go) + sauvegardes S3',
      'SLA 99,9 %',
    ],
    isActive: true,
    sortOrder: 210,
  },

  // ── Options managées iDeploy ─────────────────────────────────────────────
  { code: 'svc-waf', kind: 'addon', engine: 'ideploy', name: 'Pare-feu managé / WAF', priceXaf: 1499, interval: 'month', credits: 0, isActive: true, sortOrder: 220 },
  { code: 'svc-autoscaling', kind: 'addon', engine: 'ideploy', name: 'Autoscaling', priceXaf: 1999, interval: 'month', credits: 0, isActive: true, sortOrder: 230 },
  { code: 'svc-backups', kind: 'addon', engine: 'ideploy', name: 'Sauvegardes quotidiennes', priceXaf: 999, interval: 'month', credits: 0, isActive: true, sortOrder: 240 },
  { code: 'svc-monitoring', kind: 'addon', engine: 'ideploy', name: 'Monitoring avancé + alertes', priceXaf: 999, interval: 'month', credits: 0, isActive: true, sortOrder: 250 },
  { code: 'svc-database', kind: 'addon', engine: 'ideploy', name: 'Base managée supplémentaire', priceXaf: 999, interval: 'month', credits: 0, isActive: true, sortOrder: 260 },
  { code: 'svc-logs', kind: 'addon', engine: 'ideploy', name: 'Rétention de logs étendue', priceXaf: 499, interval: 'month', credits: 0, isActive: true, sortOrder: 270 },
  { code: 'svc-static-ip', kind: 'addon', engine: 'ideploy', name: 'IP statique dédiée', priceXaf: 1999, interval: 'month', credits: 0, isActive: true, sortOrder: 280 },
  { code: 'svc-sovereign', kind: 'addon', engine: 'ideploy', name: 'Hébergement souverain local', priceXaf: 1999, interval: 'month', credits: 0, isActive: true, sortOrder: 290 },
  {
    code: 'ideploy-deploy-pack-10',
    kind: 'pack',
    engine: 'ideploy',
    name: 'Pack 10 déploiements',
    description: 'Au-delà des 5 déploiements gratuits.',
    priceXaf: 900,
    interval: 'one_time',
    credits: 0,
    isActive: true,
    sortOrder: 300,
  },

  // ── I. iSimulate (facturé à l'acte, hors crédits) ────────────────────────
  //
  // Le seul moteur vendu à l'acte : une exécution consomme des dizaines
  // d'appels d'agents et de la recherche externe payante, et l'utilisateur voit
  // le prix avant de lancer. `idemPriceXaf` est le prix depuis un projet IDEM
  // déjà structuré — moins de tokens, donc moins cher.
  {
    code: 'sim-essential',
    kind: 'pack',
    engine: null,
    name: 'Simulation Essentielle',
    description: 'Analyse du projet, découverte des facteurs, 6 scénarios, indice de viabilité.',
    priceXaf: 2999,
    idemPriceXaf: 1999,
    interval: 'one_time',
    credits: 0,
    /**
     * Inactif tant que le pipeline ne différencie pas la profondeur.
     *
     * Aujourd'hui une exécution fait la même chose quel que soit le niveau :
     * seule la présence du rapport varie. Vendre une « Essentielle » moins
     * chère qui livrerait exactement la même analyse qu'une « Standard »
     * serait une promesse fausse. À activer quand le moteur saura s'arrêter
     * aux 6 scénarios.
     */
    isActive: false,
    sortOrder: 400,
  },
  {
    code: 'sim-standard',
    kind: 'pack',
    engine: null,
    name: 'Simulation Standard',
    description: 'Essentielle + recherche externe sourcée, stress tests et analyse de sensibilité.',
    priceXaf: 6999,
    idemPriceXaf: 4999,
    interval: 'one_time',
    credits: 0,
    isActive: true,
    sortOrder: 410,
  },
  {
    code: 'sim-deep',
    kind: 'pack',
    engine: null,
    name: 'Simulation Approfondie',
    description: 'Standard + Red Team, Customer Simulator, Investor Simulator et chocs extrêmes.',
    priceXaf: 19999,
    idemPriceXaf: 14999,
    interval: 'one_time',
    credits: 0,
    /**
     * Inactif pour la même raison que l'Essentielle : les laboratoires
     * adverses (Red Team, Customers, Investors) existent déjà, mais comme
     * endpoints lancés à la demande, pas comme profondeur d'offre. Les vendre
     * dans un forfait suppose de les enchaîner dans le pipeline.
     */
    isActive: false,
    sortOrder: 420,
  },
  {
    code: 'sim-report',
    kind: 'pack',
    engine: null,
    name: 'Rapport complet',
    description: 'Conditions de viabilité, sensibilité et recommandations priorisées.',
    priceXaf: 7999,
    idemPriceXaf: 4999,
    interval: 'one_time',
    credits: 0,
    isActive: true,
    sortOrder: 430,
  },
  {
    code: 'sim-pack',
    kind: 'pack',
    engine: null,
    name: 'Pack Simulation + Rapport',
    description: 'Simulation Standard et rapport complet, l’offre mise en avant.',
    priceXaf: 11999,
    idemPriceXaf: 8999,
    interval: 'one_time',
    credits: 0,
    discountLabel: '-31 % vs achat séparé',
    highlighted: true,
    isActive: true,
    sortOrder: 440,
  },
  {
    code: 'sim-rerun',
    kind: 'pack',
    engine: null,
    name: 'Re-simulation',
    description: 'Scénarios recalculés sur une base de facteurs déjà payée (sous 90 jours).',
    priceXaf: 1999,
    idemPriceXaf: 1499,
    interval: 'one_time',
    credits: 0,
    isActive: true,
    sortOrder: 450,
  },

  // ── Recharges de crédits (Business & AppGen, compteurs séparés) ──────────
  // `engine: null` : la même recharge alimente l'un ou l'autre compteur, le
  // moteur étant choisi à l'achat.
  { code: 'recharge-boost', kind: 'recharge', engine: null, name: 'Boost', description: '25 crédits — 20 F le crédit', priceXaf: 500, interval: 'one_time', credits: 25, isActive: true, sortOrder: 310 },
  { code: 'recharge-standard', kind: 'recharge', engine: null, name: 'Standard', description: '55 crédits — 18 F le crédit', priceXaf: 999, interval: 'one_time', credits: 55, isActive: true, sortOrder: 320 },
  { code: 'recharge-growth', kind: 'recharge', engine: null, name: 'Growth', description: '145 crédits — 17 F le crédit', priceXaf: 2499, interval: 'one_time', credits: 145, isActive: true, sortOrder: 330 },
  { code: 'recharge-power', kind: 'recharge', engine: null, name: 'Power', description: '320 crédits — 15,6 F le crédit', priceXaf: 4999, interval: 'one_time', credits: 320, isActive: true, sortOrder: 340 },

  // ── Bundles multi-moteurs ────────────────────────────────────────────────
  {
    code: 'bundle-launch',
    kind: 'bundle',
    engine: null,
    name: 'Launch Pack',
    description: 'Business Essential + AppGen Starter + Deploy Starter.',
    priceXaf: 7499,
    interval: 'month',
    // 150 Business + 150 AppGen : la répartition par moteur est faite à
    // l'octroi, ce total ne sert qu'à l'affichage.
    credits: 300,
    discountLabel: '-17 %',
    subscriptionTier: 'pro',
    isActive: true,
    sortOrder: 350,
  },
  {
    code: 'bundle-complete',
    kind: 'bundle',
    engine: null,
    name: 'IDEM Complete',
    description: 'Business Growth + AppGen Pro + Deploy Pro + Advisory Premium.',
    priceXaf: 29999,
    interval: 'month',
    credits: 1050,
    discountLabel: '-21 %',
    subscriptionTier: 'enterprise',
    isActive: true,
    sortOrder: 360,
  },
];

/**
 * Composition des bundles : quels crédits vont sur quel compteur. Nécessaire
 * parce que les compteurs sont séparés — un total global ne suffirait pas à
 * créditer correctement.
 */
export const BUNDLE_CREDIT_SPLIT: Record<string, Partial<Record<BillingEngine, number>>> = {
  'bundle-launch': { business: 150, appgen: 150 },
  'bundle-complete': { business: 500, appgen: 550 },
};

/**
 * Plans réellement ouverts par chaque bundle, moteur par moteur.
 *
 * Un bundle n'est pas un abonnement de plus : c'est trois abonnements vendus
 * ensemble. Sans cette table, souscrire « Launch Pack » créait une seule ligne
 * ancrée sur `business` — l'acheteur payait 7 499 F et n'obtenait ni le plan
 * AppGen ni le plan iDeploy qu'on lui avait promis.
 *
 * Le prix est porté par la première ligne et les suivantes valent 0 : le MRR
 * doit compter le bundle une fois, pas trois.
 */
export const BUNDLE_COMPOSITION: Record<
  string,
  { engine: BillingEngine; productCode: string }[]
> = {
  'bundle-launch': [
    { engine: 'business', productCode: 'business-essential' },
    { engine: 'appgen', productCode: 'appgen-starter' },
    { engine: 'ideploy', productCode: 'ideploy-starter' },
  ],
  'bundle-complete': [
    { engine: 'business', productCode: 'business-growth' },
    { engine: 'appgen', productCode: 'appgen-pro' },
    { engine: 'ideploy', productCode: 'ideploy-pro' },
  ],
};

/** Prix annuel d'un produit mensuel, remise « 2 mois offerts » appliquée. */
export function annualPriceXaf(monthlyPriceXaf: number): number {
  return Math.round(monthlyPriceXaf * 12 * (1 - ANNUAL_DISCOUNT_RATE));
}
