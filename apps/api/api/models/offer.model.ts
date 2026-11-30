/**
 * LE MODÈLE ÉCONOMIQUE — « Créer, Garder, Faire tourner, Grandir ».
 *
 * Source de vérité des prix de la plateforme, en F CFA (zone CFA) :
 * `Idem-bp/business model/07-modele-economique.md` en donne la justification, et
 * `config/generation-budgets.ts` le coût de chaque génération.
 *
 *  - **Créer** est gratuit : chaque livrable existe d'abord en ESQUISSE (petits modèles,
 *    sans recherche web, aucun fichier final) ;
 *  - **Garder** se paie au livrable, et le total d'un projet est PLAFONNÉ au Kit Entreprise ;
 *  - **Faire tourner** se paie au jour (compteurs iDeploy) ou au mois, avec un plafond
 *    automatique : les achats du mois qui atteignent le prix d'un forfait deviennent ce forfait ;
 *  - **Grandir** : commission sur les ventes, payeurs tiers, services humains.
 *
 * LES CRÉDITS (plan du 29/11/2026) : un seul solde, rechargé par mobile money ou par code IDEM,
 * paie tous les services. Le grand livre compte en unités de solde (1 unité = 1 F en zone CFA) ;
 * la plateforme AFFICHE des crédits : 1 crédit = `CREDIT_UNITS` unités = 25 F en zone CFA, et un
 * prix local par pays ailleurs (prix de la recharge × 25 / 3 000). Tous les prix ci-dessous sont des
 * multiples de 25 : ils tombent sur un nombre entier de crédits. Les prix ont été DIVISÉS PAR 2,5
 * (sauf les coûts de tiers : clips filmés par l'IA, domaines, honoraires), et tout ce qui se paie
 * chaque mois a un prix mensuel et un prix annuel (11 mensualités, 10 pour les forfaits IDEM).
 */

// ============================================
// CRÉDITS
// ============================================

/** Unités de solde (F en zone CFA) dans un crédit. */
export const CREDIT_UNITS = 25;

/** Crédits d'un montant en unités (arrondi au crédit supérieur : le prix affiché n'est jamais sous-estimé). */
export function creditsOf(units: number): number {
  return Math.ceil(units / CREDIT_UNITS);
}

/**
 * Bonus de recharge maximal (règle R1) : au-delà, une unité vaudrait moins que la valeur plancher de
 * 0,85 F après 3 % de frais (0,97 / 0,85 − 1 = 14,1 %).
 */
export const MAX_TOPUP_BONUS_RATE = 0.141;

// ============================================
// PORTEFEUILLE
// ============================================

/** Compte du grand livre qui porte le solde en francs (montants en F CFA entiers). */
export const WALLET_ACCOUNT = 'wallet' as const;

/**
 * Comptes de « droits prépayés », tenus dans le même grand livre que le portefeuille :
 *  - `appgen`         : modifications iCode incluses (Pass Projet, packs) — 1 unité = 1 modification ;
 *  - `icode_pass`     : Pass Projet iCode prépayés (packs), à appliquer à un projet ;
 *  - `vitrine_days`   : jours de compteur Vitrine prépayés (Pack Lancement).
 */
export const PREPAID_ACCOUNTS = ['appgen', 'icode_pass', 'vitrine_days'] as const;
export type PrepaidAccount = (typeof PREPAID_ACCOUNTS)[number];

/**
 * Crédits de programme (lauréats, cohortes, partenaires) : un compte par programme, `programme:<id>`, jamais le
 * portefeuille. Non remboursables, non transférables, consommés AVANT le portefeuille sur les services que le
 * programme couvre, et expirés à la fin de la convention (plan du 29/11/2026, fichier 03 § 3).
 */
export type ProgramAccount = `programme:${string}`;
export const programAccount = (programId: string): ProgramAccount => `programme:${programId}`;
export const isProgramAccount = (account: string): account is ProgramAccount => account.startsWith('programme:');

/** Les comptes du grand livre : moteurs historiques, portefeuille, droits prépayés et crédits de programme. */
export type LedgerAccount = 'business' | 'appgen' | 'ideploy' | typeof WALLET_ACCOUNT | 'icode_pass' | 'vitrine_days' | ProgramAccount;

/** Valeur d'un ancien crédit à la conversion en francs (prix de référence du crédit). */
export const LEGACY_CREDIT_XAF = 13;

/** Recharge du portefeuille : bornes et paliers de bonus. */
export const TOPUP = {
  minXaf: 100,
  maxXaf: 500_000,
  /** Les montants se règlent au crédit (25 F). */
  stepXaf: CREDIT_UNITS,
  /** Bonus de recharge, du plus haut palier au plus bas. */
  bonuses: [
    { fromXaf: 10_000, rate: 0.1 },
    { fromXaf: 5_000, rate: 0.05 },
  ],
  /** Montants proposés à l'écran. */
  suggestedXaf: [500, 1_000, 2_500, 5_000, 10_000],
} as const;

/** Bonus accordé pour une recharge de ce montant. */
export function topupBonusXaf(amountXaf: number): number {
  const tier = TOPUP.bonuses.find((bonus) => amountXaf >= bonus.fromXaf);
  // Arrondi au crédit inférieur : le solde reste un nombre entier de crédits.
  return tier ? Math.floor((amountXaf * Math.min(tier.rate, MAX_TOPUP_BONUS_RATE)) / CREDIT_UNITS) * CREDIT_UNITS : 0;
}

/** Montant valide pour une recharge ? */
export function isValidTopup(amountXaf: number): boolean {
  return Number.isInteger(amountXaf) && amountXaf >= TOPUP.minXaf && amountXaf <= TOPUP.maxXaf && amountXaf % TOPUP.stepXaf === 0;
}

/** Plus petite recharge suggérée qui couvre un manque (sinon le manque arrondi au pas). */
export function topupFor(missingXaf: number): number {
  const suggested = TOPUP.suggestedXaf.find((amount) => amount >= missingXaf);
  if (suggested) return suggested;
  return Math.ceil(missingXaf / TOPUP.stepXaf) * TOPUP.stepXaf;
}

// ============================================
// IDEM — LIVRABLES (Garder)
// ============================================

export type DeliverableKey =
  | 'logo_brand'
  | 'business_plan'
  | 'pitch_deck'
  | 'legal_kit'
  | 'financial_forecast'
  | 'business_card';

export interface DeliverableOffer {
  key: DeliverableKey;
  label: string;
  /** Prix de la version finale, à l'unité. */
  priceXaf: number;
}

/** Les livrables du Kit Entreprise, au prix de leur version finale. */
export const DELIVERABLES: Record<DeliverableKey, DeliverableOffer> = {
  logo_brand: { key: 'logo_brand', label: 'Logo + charte graphique', priceXaf: 600 },
  business_plan: { key: 'business_plan', label: 'Business plan', priceXaf: 800 },
  pitch_deck: { key: 'pitch_deck', label: 'Pitch deck', priceXaf: 400 },
  legal_kit: { key: 'legal_kit', label: 'Kit juridique OHADA', priceXaf: 600 },
  financial_forecast: { key: 'financial_forecast', label: 'Prévisionnel 3 ans', priceXaf: 400 },
  business_card: { key: 'business_card', label: 'Cartes de visite', priceXaf: 200 },
};

export const DELIVERABLE_KEYS = Object.keys(DELIVERABLES) as DeliverableKey[];

export function isDeliverable(value: unknown): value is DeliverableKey {
  return typeof value === 'string' && value in DELIVERABLES;
}

/** Plafond d'un projet : au-delà, tout le Kit Entreprise est débloqué. */
export let KIT_CAP_XAF = 1000;

/** Somme des versions finales à l'unité (ancrage affiché à côté du Kit). */
export let KIT_SUM_XAF = DELIVERABLE_KEYS.reduce((sum, key) => sum + DELIVERABLES[key].priceXaf, 0);

/** Version Signature (modèles les plus puissants), par livrable, hors plafond. */
export let SIGNATURE_PRICE_XAF = 400;

/** La toute première version finale d'un compte : 1 crédit (« le premier franc est le plus dur », P2). */
export let FIRST_PURCHASE_XAF = CREDIT_UNITS;

/** Retouches gratuites sur une version finale, après son achat. */
export const FINAL_EDIT_WINDOW_DAYS = 30;

/** Une retouche hors fenêtre et hors forfait. */
export let EDIT_PRICE_XAF = 50;

/** Nouvelle mise en page d'un document déjà rédigé, hors fenêtre et hors forfait. */
export const RELAYOUT_PRICE_XAF: Partial<Record<DeliverableKey, number>> = {
  business_plan: 200,
  pitch_deck: 125,
};

// ============================================
// IDEM — COMMUNICATION (Faire tourner)
// ============================================

/** Contenus de communication, à l'unité ; leur total du mois est plafonné au forfait Croissance. */
export const COMMUNICATION_PRICES = {
  flyer: 50,
  ai_visual: 50,
  carousel: 75,
  /** Vidéo motion design au périmètre de référence (15 s, un format, HD). */
  motion_video: 125,
  motion_video_rerender: 50,
  /** Un plan filmé par l'IA (5 s), toujours en option et affiché à part : coût de tiers, non divisé. */
  ai_clip: 1000,
  editorial_calendar: 225,
  communication_plan: 200,
  communication_strategy: 400,
  /** Clip vidéo IA : coût de tiers, non divisé. */
  short_video: 1500,
} as const;

export type CommunicationItem = keyof typeof COMMUNICATION_PRICES;

// ============================================
// FORFAITS ET PLAFONDS MENSUELS
// ============================================

export type PassCode = 'croissance' | 'entreprise' | 'createur';

export interface PassOffer {
  code: PassCode;
  label: string;
  monthlyXaf: number;
  /** IDEM Croissance et Entreprise : 10 mensualités (2 mois offerts) ; Créateur : 11. */
  annualXaf: number;
  /** Ce que le forfait couvre. */
  covers: string[];
}

export const PASSES: Record<PassCode, PassOffer> = {
  croissance: {
    code: 'croissance',
    label: 'IDEM Croissance',
    monthlyXaf: 1250,
    annualXaf: 12500,
    covers: [
      'Communication sans limite (usage loyal)',
      'Retouches illimitées sur tous les livrables',
      'Site vitrine toujours allumé',
      '20 modifications iCode par mois',
      'Une simulation par trimestre',
    ],
  },
  entreprise: {
    code: 'entreprise',
    label: 'IDEM Entreprise',
    monthlyXaf: 3150,
    annualXaf: 31500,
    covers: [
      'Tout IDEM Croissance',
      'Compteur Application iDeploy inclus',
      'iVision Créateur inclus',
      'Un domaine inclus (formule annuelle)',
    ],
  },
  createur: {
    code: 'createur',
    label: 'iVision Créateur',
    monthlyXaf: 850,
    annualXaf: 9400,
    covers: ['Exports HD sans signature (usage loyal : 60 visuels, 6 vidéos)'],
  },
};

/** Le forfait qu'un plafond mensuel accorde, et la clé de plafond correspondante. */
export const MONTHLY_CAPS: Record<'croissance' | 'createur', number> = {
  croissance: PASSES.croissance.monthlyXaf,
  createur: PASSES.createur.monthlyXaf,
};

/** Clé de plafond mensuel : `croissance:2026-10`. */
export function monthlyCapKey(cap: 'croissance' | 'createur', at = new Date()): string {
  return `${cap}:${at.toISOString().slice(0, 7)}`;
}

/** Clé de plafond d'un projet : `kit:<projectId>`. */
export function kitCapKey(projectId: string): string {
  return `kit:${projectId}`;
}

/** Fin du mois civil (UTC) d'une date. */
export function endOfMonth(at = new Date()): Date {
  return new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 1));
}

/** Forfait offert à l'inscription. */
export const WELCOME_PASS = { code: 'croissance' as PassCode, days: 7 };

/** Passe IDEM Croissance de 7 jours (P1), compté dans le plafond du mois. */
export let CROISSANCE_WEEK_PASS_XAF = 400;

// ============================================
// iCODE
// ============================================

export const ICODE = {
  /** Posséder le code : téléchargement, GitHub, déploiement en un clic. */
  projectPassXaf: 400,
  /** Modifications incluses dans le Pass Projet. */
  projectPassModifications: 30,
  /** Prix d'UNE modification (10 F) : elles se vendent par bloc de `modificationBlock` (2 crédits les 5). */
  modificationXaf: 10,
  /** Modifications d'un bloc acheté au portefeuille. */
  modificationBlock: 5,
  /** Une modification avec le modèle le plus puissant (3 unités d'un bloc). */
  premiumModificationXaf: 30,
  /** Unités de modification consommées par une action premium. */
  premiumUnits: 3,
  /** Pack de 100 modifications. */
  pack100Xaf: 800,
  pack100Modifications: 100,
  /** Modifications incluses chaque mois dans le forfait Croissance. */
  croissanceModificationsPerMonth: 20,
  /** Image générée pour un site : une modification. */
  siteImageUnits: 1,
  /** Clip vidéo généré pour un site : un plan filmé par l'IA. */
  siteVideoXaf: COMMUNICATION_PRICES.ai_clip,
} as const;

// ============================================
// iDEPLOY — COMPTEURS
// ============================================

export type MeterTier = 'graine' | 'veille' | 'vitrine' | 'application' | 'application_plus' | 'boutique';

/** Période d'un abonnement d'hébergement. */
export type MeterPeriod = 'month' | 'year';

export interface MeterOffer {
  tier: MeterTier;
  label: string;
  /** Prix par mois, en unités. */
  monthlyXaf: number;
  /** Prix par an (11 mensualités, arrondies), en unités. */
  annualXaf: number;
  description: string;
}

export const METERS: Record<MeterTier, MeterOffer> = {
  graine: { tier: 'graine', label: 'Graine', monthlyXaf: 0, annualXaf: 0, description: 'Site statique gratuit sur <nom>.ideploy.site, 5 par compte' },
  veille: { tier: 'veille', label: 'Veille', monthlyXaf: 0, annualXaf: 0, description: 'Application en veille, réveillée par un abonnement' },
  vitrine: { tier: 'vitrine', label: 'Vitrine', monthlyXaf: 125, annualXaf: 1400, description: 'Site toujours en ligne, nom de domaine, référencement complet' },
  application: { tier: 'application', label: 'Application', monthlyXaf: 625, annualXaf: 6900, description: 'Application + base de données' },
  application_plus: { tier: 'application_plus', label: 'Application+', monthlyXaf: 1900, annualXaf: 21000, description: '2 Go, sauvegardes quotidiennes' },
  boutique: { tier: 'boutique', label: 'Boutique', monthlyXaf: 0, annualXaf: 0, description: 'Vitrine + paiement mobile money, 4 % par vente' },
};

export const METER_TIERS = Object.keys(METERS) as MeterTier[];

export type MeterOption = 'waf' | 'autoscaling' | 'backups' | 'monitoring' | 'database' | 'logs' | 'static_ip' | 'sovereign';

/** Options de l'abonnement, par mois et par an. */
export const METER_OPTIONS: Record<MeterOption, { label: string; monthlyXaf: number; annualXaf: number }> = {
  waf: { label: 'Pare-feu avancé', monthlyXaf: 625, annualXaf: 6900 },
  autoscaling: { label: 'Montée en charge automatique', monthlyXaf: 875, annualXaf: 9600 },
  backups: { label: 'Sauvegardes quotidiennes', monthlyXaf: 450, annualXaf: 5000 },
  monitoring: { label: 'Surveillance avancée + alertes', monthlyXaf: 450, annualXaf: 5000 },
  database: { label: 'Base de données supplémentaire', monthlyXaf: 450, annualXaf: 5000 },
  logs: { label: 'Journaux conservés 90 jours', monthlyXaf: 200, annualXaf: 2200 },
  static_ip: { label: 'IP statique dédiée', monthlyXaf: 875, annualXaf: 9600 },
  sovereign: { label: 'Résidence nationale des données', monthlyXaf: 875, annualXaf: 9600 },
};

/**
 * GRAINE — l'hébergement gratuit (plan du 29/11/2026, fichier 16). Ouvert seulement sur un nœud dont le Mbps
 * coûte moins de `GRAINE.maxMbpsXaf` (règle neutre, quel que soit le fournisseur).
 */
export const GRAINE = {
  sitesPerAccount: 5,
  /** Trafic gratuit par site et par mois, en octets (0,5 Go). */
  monthlyBytesPerSite: 500 * 1024 * 1024,
  /** Première alerte, puis seconde à 100 %. */
  alertRatio: 0.8,
  /** Jours en ligne après le dépassement du plafond. */
  graceDays: 7,
  /** Au-delà : veille immédiate (un pic ne consomme pas un mois de bande passante en un jour). */
  hardStopRatio: 1.5,
  /** Mois de suite au-delà du plafond après lesquels seule la Vitrine réactive le site. */
  overLimitMonthsBeforeVitrine: 2,
  /** Sans visite humaine ni modification pendant ce nombre de jours : veille. */
  inactiveDays: 60,
  /** Alertes avant la veille pour inactivité, en jours. */
  inactivityAlertDays: [14, 3],
  /** Durée de conservation d'un site en veille avant suppression (avis à J-30). */
  keepAsleepDays: 365,
  /** Seuil d'ouverture : prix du Mbps (95e centile) sous lequel Graine est tenable. */
  maxMbpsXaf: 6286,
} as const;

/** Prix d'un abonnement d'hébergement pour une période, options comprises. */
export function meterPeriodXaf(tier: MeterTier, options: MeterOption[] = [], period: MeterPeriod = 'month'): number {
  const field = period === 'year' ? 'annualXaf' : 'monthlyXaf';
  return METERS[tier][field] + options.reduce((sum, option) => sum + (METER_OPTIONS[option]?.[field] ?? 0), 0);
}

/** Durée couverte par une période, en jours. */
export const METER_PERIOD_DAYS: Record<MeterPeriod, number> = { month: 30, year: 365 };

/** Équivalent journalier (affichage des jours couverts et des alertes de solde). */
export function meterDailyXaf(tier: MeterTier, options: MeterOption[] = []): number {
  return meterPeriodXaf(tier, options, 'month') / METER_PERIOD_DAYS.month;
}

/** Commission de la Boutique sur chaque vente encaissée, frais mobile money compris. */
export const BOUTIQUE_COMMISSION_RATE = 0.04;

/** Alerte de solde avant mise en veille, en jours. */
export const METER_ALERT_DAYS = 3;

/** Durée pendant laquelle une application endormie se réveille à la recharge, avant archivage. */
export const METER_SLEEP_GRACE_DAYS = 30;

/** Espace équipe iDeploy (jusqu'à 5 membres), par mois. */
export let DEPLOY_TEAM_SPACE_XAF = 625;

/** Espace équipe iDeploy, par an (11 mensualités). */
export let DEPLOY_TEAM_SPACE_ANNUAL_XAF = 6900;

// ============================================
// iSIMULATE
// ============================================

export type SimulationOffer = 'run' | 'report' | 'rerun' | 'deep';

/** Prix projet IDEM / prix public (business plan importé). */
export const SIMULATION_PRICES: Record<SimulationOffer, { idemXaf: number; publicXaf: number; label: string }> = {
  run: { idemXaf: 600, publicXaf: 1000, label: 'Simulation complète' },
  report: { idemXaf: 800, publicXaf: 800, label: 'Rapport pour la banque' },
  rerun: { idemXaf: 200, publicXaf: 200, label: 'Re-simulation (sous 90 jours)' },
  deep: { idemXaf: 3000, publicXaf: 3800, label: 'Simulation approfondie' },
};

/** Le niveau de simulation demandé par l'ancienne API, ramené aux offres. */
export function simulationOfferForTier(tier: string): SimulationOffer {
  if (tier === 'rerun' || tier === 'sim-rerun') return 'rerun';
  if (tier === 'deep' || tier === 'sim-deep') return 'deep';
  return 'run';
}

// ============================================
// PACKS
// ============================================

export type PackCode = 'lancement' | 'lancement_domaine' | 'a_plusieurs';

export interface PackOffer {
  code: PackCode;
  label: string;
  priceXaf: number;
  description: string;
}

export const PACKS: Record<PackCode, PackOffer> = {
  lancement: {
    code: 'lancement',
    label: 'Pack Lancement',
    priceXaf: 2000,
    description: 'Kit Entreprise + Pass Projet iCode (30 modifications) + 3 mois de site vitrine allumé',
  },
  lancement_domaine: {
    code: 'lancement_domaine',
    label: 'Pack Lancement + domaine',
    priceXaf: 8925,
    description: 'Pack Lancement + un domaine .com pendant un an, au coût',
  },
  a_plusieurs: {
    code: 'a_plusieurs',
    label: 'À plusieurs',
    priceXaf: 8000,
    description: '5 Packs Lancement à offrir (le 5ᵉ offert) : association, tontine, coopérative',
  },
};

/** Jours de Vitrine prépayés par un Pack Lancement. */
export const PACK_VITRINE_DAYS = 90;

/** Packs Lancement remis sous forme de codes par le pack « À plusieurs ». */
export const PACK_GROUP_SIZE = 5;

// ============================================
// NOMS DE DOMAINE
// ============================================

// Les prix et les commandes de domaines vivent dans iDomain (`apps/idomain`), seule source :
// l'API IDEM les lit par `services/idomain/idomain.client.ts`.

// ============================================
// CODES IDEM (agents, cadeaux)
// ============================================

export type IdemCodeKind = 'wallet' | 'pack_lancement';

/** Commission d'un agent sur les codes qu'il vend. */
export const AGENT_COMMISSION_RATE = 0.08;

// ============================================
// PRIX RÉGLABLES DEPUIS LE PANEL
// ============================================

/**
 * Les montants ci-dessus sont les VALEURS PAR DÉFAUT. Chaque offre a aussi un code dans la grille
 * de prix (`pricing.config.json`, produits `offer-…`, marqués `wallet: true`) : le panel admin peut
 * les surcharger, et l'API applique la grille effective à ces objets (au démarrage puis chaque
 * minute, `pricingService.refreshOffers`). Tout le code qui lit `DELIVERABLES`, `PASSES`, `ICODE`…
 * voit donc le prix réglé — l'affichage (`/billing/offers`) comme le débit.
 */

interface OfferPriceSlot {
  /** Libellé dans le panel. */
  label: string;
  /** Rubrique dans le panel. */
  group: OfferPriceGroup;
  get(): number;
  set(value: number): void;
  /** Prix « projet IDEM » (iSimulate) : le prix principal est le prix public. */
  idem?: { get(): number; set(value: number): void };
}

export type OfferPriceGroup = 'offer-idem' | 'offer-communication' | 'offer-passes' | 'offer-packs' | 'offer-icode' | 'offer-ideploy' | 'offer-isimulate';

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
const mutableIcode = ICODE as Mutable<typeof ICODE>;
const mutableCommunication = COMMUNICATION_PRICES as Mutable<typeof COMMUNICATION_PRICES>;

const COMMUNICATION_LABELS: Record<CommunicationItem, string> = {
  flyer: 'Visuel (et export HD iVision d’un visuel)',
  ai_visual: 'Visuel généré par l’IA',
  carousel: 'Carrousel',
  motion_video: 'Vidéo motion design (et export HD iVision d’une vidéo)',
  motion_video_rerender: 'Nouvel export vidéo',
  ai_clip: 'Plan filmé par l’IA (5 s)',
  editorial_calendar: 'Calendrier éditorial',
  communication_plan: 'Période de communication',
  communication_strategy: 'Stratégie de communication',
  short_video: 'Clip vidéo IA',
};

export const OFFER_PRICE_SLOTS: Record<string, OfferPriceSlot> = {
  ...Object.fromEntries(
    DELIVERABLE_KEYS.map((key) => [
      `offer-deliverable-${key}`,
      { label: `${DELIVERABLES[key].label} — version finale`, group: 'offer-idem', get: () => DELIVERABLES[key].priceXaf, set: (v: number) => (DELIVERABLES[key].priceXaf = v) },
    ])
  ),
  'offer-kit-cap': { label: 'Kit Entreprise complet (plafond par projet)', group: 'offer-idem', get: () => KIT_CAP_XAF, set: (v) => (KIT_CAP_XAF = v) },
  'offer-signature': { label: 'Version Signature (par livrable)', group: 'offer-idem', get: () => SIGNATURE_PRICE_XAF, set: (v) => (SIGNATURE_PRICE_XAF = v) },
  'offer-edit': { label: 'Retouche hors fenêtre et hors forfait', group: 'offer-idem', get: () => EDIT_PRICE_XAF, set: (v) => (EDIT_PRICE_XAF = v) },
  'offer-relayout-business_plan': { label: 'Nouvelle mise en page du business plan', group: 'offer-idem', get: () => RELAYOUT_PRICE_XAF.business_plan ?? 0, set: (v) => (RELAYOUT_PRICE_XAF.business_plan = v) },
  'offer-relayout-pitch_deck': { label: 'Nouvelle mise en page du pitch deck', group: 'offer-idem', get: () => RELAYOUT_PRICE_XAF.pitch_deck ?? 0, set: (v) => (RELAYOUT_PRICE_XAF.pitch_deck = v) },
  ...Object.fromEntries(
    (Object.keys(COMMUNICATION_PRICES) as CommunicationItem[]).map((item) => [
      `offer-comm-${item}`,
      { label: COMMUNICATION_LABELS[item], group: 'offer-communication', get: () => COMMUNICATION_PRICES[item], set: (v: number) => (mutableCommunication[item] = v as never) },
    ])
  ),
  ...Object.fromEntries(
    (Object.keys(PASSES) as PassCode[]).flatMap((code) => [
      [`offer-pass-${code}-month`, { label: `${PASSES[code].label} — par mois`, group: 'offer-passes', get: () => PASSES[code].monthlyXaf, set: (v: number) => (PASSES[code].monthlyXaf = v) }],
      [`offer-pass-${code}-year`, { label: `${PASSES[code].label} — par an`, group: 'offer-passes', get: () => PASSES[code].annualXaf, set: (v: number) => (PASSES[code].annualXaf = v) }],
    ])
  ),
  ...Object.fromEntries(
    (Object.keys(PACKS) as PackCode[]).map((code) => [
      `offer-pack-${code}`,
      { label: PACKS[code].label, group: 'offer-packs', get: () => PACKS[code].priceXaf, set: (v: number) => (PACKS[code].priceXaf = v) },
    ])
  ),
  'offer-icode-project-pass': { label: 'Pass Projet iCode', group: 'offer-icode', get: () => ICODE.projectPassXaf, set: (v) => (mutableIcode.projectPassXaf = v as never) },
  'offer-icode-modification': { label: 'Modification iCode', group: 'offer-icode', get: () => ICODE.modificationXaf, set: (v) => (mutableIcode.modificationXaf = v as never) },
  'offer-icode-premium': { label: 'Modification iCode (modèle le plus puissant)', group: 'offer-icode', get: () => ICODE.premiumModificationXaf, set: (v) => (mutableIcode.premiumModificationXaf = v as never) },
  'offer-icode-pack-100': { label: 'Pack 100 modifications iCode', group: 'offer-icode', get: () => ICODE.pack100Xaf, set: (v) => (mutableIcode.pack100Xaf = v as never) },
  ...Object.fromEntries(
    METER_TIERS.filter((tier) => METERS[tier].monthlyXaf > 0).flatMap((tier) => [
      [`offer-meter-${tier}-month`, { label: `${METERS[tier].label} — par mois`, group: 'offer-ideploy', get: () => METERS[tier].monthlyXaf, set: (v: number) => (METERS[tier].monthlyXaf = v) }],
      [`offer-meter-${tier}-year`, { label: `${METERS[tier].label} — par an`, group: 'offer-ideploy', get: () => METERS[tier].annualXaf, set: (v: number) => (METERS[tier].annualXaf = v) }],
    ])
  ),
  ...Object.fromEntries(
    (Object.keys(METER_OPTIONS) as MeterOption[]).flatMap((option) => [
      [`offer-meter-option-${option}-month`, { label: `Option ${METER_OPTIONS[option].label} — par mois`, group: 'offer-ideploy', get: () => METER_OPTIONS[option].monthlyXaf, set: (v: number) => (METER_OPTIONS[option].monthlyXaf = v) }],
      [`offer-meter-option-${option}-year`, { label: `Option ${METER_OPTIONS[option].label} — par an`, group: 'offer-ideploy', get: () => METER_OPTIONS[option].annualXaf, set: (v: number) => (METER_OPTIONS[option].annualXaf = v) }],
    ])
  ),
  'offer-deploy-team': { label: 'Espace équipe iDeploy — par mois', group: 'offer-ideploy', get: () => DEPLOY_TEAM_SPACE_XAF, set: (v) => (DEPLOY_TEAM_SPACE_XAF = v) },
  'offer-deploy-team-year': { label: 'Espace équipe iDeploy — par an', group: 'offer-ideploy', get: () => DEPLOY_TEAM_SPACE_ANNUAL_XAF, set: (v) => (DEPLOY_TEAM_SPACE_ANNUAL_XAF = v) },
  'offer-first-purchase': { label: 'Première version finale d’un compte', group: 'offer-idem', get: () => FIRST_PURCHASE_XAF, set: (v) => (FIRST_PURCHASE_XAF = v) },
  'offer-pass-croissance-week': { label: 'IDEM Croissance — passe 7 jours', group: 'offer-passes', get: () => CROISSANCE_WEEK_PASS_XAF, set: (v) => (CROISSANCE_WEEK_PASS_XAF = v) },
  ...Object.fromEntries(
    (Object.keys(SIMULATION_PRICES) as SimulationOffer[]).map((offer) => [
      `offer-sim-${offer}`,
      {
        label: SIMULATION_PRICES[offer].label,
        group: 'offer-isimulate',
        get: () => SIMULATION_PRICES[offer].publicXaf,
        set: (v: number) => (SIMULATION_PRICES[offer].publicXaf = v),
        idem: { get: () => SIMULATION_PRICES[offer].idemXaf, set: (v: number) => (SIMULATION_PRICES[offer].idemXaf = v) },
      },
    ])
  ),
};

/** Ce qu'il faut de la grille de prix pour régler les offres (forme minimale de `PricingConfig`). */
export interface OfferPricingSource {
  products: Record<string, { priceXaf: number; idemPriceXaf?: number }>;
}

/**
 * Applique la grille effective aux offres. Un code absent de la grille garde sa valeur par défaut ;
 * un montant invalide (négatif, non entier) est ignoré. Rend le nombre de montants modifiés.
 */
export function applyOfferPricing(source: OfferPricingSource): number {
  let changed = 0;
  for (const [code, slot] of Object.entries(OFFER_PRICE_SLOTS)) {
    const product = source.products[code];
    if (!product) continue;
    if (Number.isInteger(product.priceXaf) && product.priceXaf >= 0 && slot.get() !== product.priceXaf) {
      slot.set(product.priceXaf);
      changed += 1;
    }
    if (slot.idem && Number.isInteger(product.idemPriceXaf) && product.idemPriceXaf! >= 0 && slot.idem.get() !== product.idemPriceXaf) {
      slot.idem.set(product.idemPriceXaf!);
      changed += 1;
    }
  }
  if (changed > 0) {
    KIT_SUM_XAF = DELIVERABLE_KEYS.reduce((sum, key) => sum + DELIVERABLES[key].priceXaf, 0);
    MONTHLY_CAPS.croissance = PASSES.croissance.monthlyXaf;
    MONTHLY_CAPS.createur = PASSES.createur.monthlyXaf;
    mutableIcode.siteVideoXaf = COMMUNICATION_PRICES.ai_clip as never;
  }
  return changed;
}
