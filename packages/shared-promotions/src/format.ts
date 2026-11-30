/**
 * Montants affichés à côté d'une promotion. En zone CFA : « 2 500 F CFA » ; ailleurs le code de la
 * devise (« 0 GHS », « 1 200 KES »). Espaces fines insécables : un prix ne se coupe jamais en deux.
 */

const CFA = new Set(['XAF', 'XOF']);

export function currencyUnit(currency = 'XAF'): string {
  return CFA.has(currency.toUpperCase()) ? 'F CFA' : currency.toUpperCase();
}

export function formatAmount(amount: number, decimals = 0, locale = 'fr-FR'): string {
  return amount
    .toLocaleString(locale, { minimumFractionDigits: amount === 0 ? 0 : decimals, maximumFractionDigits: decimals })
    .replace(/\s/g, ' ');
}

/** Unités de solde (F en zone CFA) dans un crédit. */
export const CREDIT_UNITS = 25;

/** Crédits d'un prix en unités, arrondis au crédit supérieur (un prix affiché n'est jamais sous-estimé). */
export function creditsOf(units: number): number {
  return Math.ceil(Math.round(units) / CREDIT_UNITS);
}

/** Crédits d'un SOLDE, arrondis au crédit inférieur (ce qu'on peut réellement dépenser). */
export function balanceCredits(units: number): number {
  return Math.floor(Math.round(units) / CREDIT_UNITS);
}

/**
 * « 32 crédits », « 1 crédit » (« credits » sur une page anglaise). La plateforme n'affiche que des crédits ;
 * la devise n'apparaît qu'à l'achat de crédits (`formatMoney`).
 */
export function formatCredits(credits: number, locale?: string): string {
  const lang = (locale ?? (typeof document !== 'undefined' ? document.documentElement.lang : '') ?? 'fr').toLowerCase();
  const en = lang.startsWith('en');
  const word = en ? (credits === 1 ? 'credit' : 'credits') : credits > 1 ? 'crédits' : 'crédit';
  return `${formatAmount(credits, 0, en ? 'en-US' : 'fr-FR')} ${word}`;
}

/** Un prix en unités écrit en crédits : `formatCredits(creditsOf(units))`. */
export function formatPriceCredits(units: number, locale?: string): string {
  return formatCredits(creditsOf(units), locale);
}

export function formatMoney(amount: number, currency = 'XAF', decimals = 0, locale = 'fr-FR'): string {
  return `${formatAmount(amount, decimals, locale)} ${currencyUnit(currency)}`;
}

/**
 * Une chaîne de prix déjà écrite (« 10 F par jour », « 3 000 F CFA », « 45 GHS ») réécrite avec le
 * montant remisé, le reste intact : les écrans traduits gardent leurs mots. Quand le prix tombe à
 * zéro, « F » devient « F CFA » (« 0 F CFA par jour ») pour que la gratuité se lise sans ambiguïté.
 */
export function rewriteAmount(original: string, finalOf: (amount: number) => number, locale = 'fr-FR'): string {
  const match = original.match(/\d[\d\s  .,]*\d|\d/);
  if (!match) return original;
  const raw = match[0];
  const amount = Number(raw.replace(/[^\d]/g, ''));
  if (!Number.isFinite(amount)) return original;
  const final = finalOf(amount);
  let out = original.replace(raw, formatAmount(final, 0, locale));
  if (final === 0) out = out.replace(/^(\s*0[\s  ]*)F(?![A-Za-z])(?![\s  ]*CFA)/, '$1F CFA');
  return out;
}

/**
 * Une chaîne de prix écrite en francs (« Business plan · 2 000 F », « dès 125 F par mois ») réécrite en
 * crédits (« Business plan · 80 crédits ») : le montant ET son unité (F, F CFA, FCFA, XAF) sont remplacés,
 * le reste des mots est gardé. Le montant vient de `unitsOf` (prix à jour de l'API, remise appliquée).
 */
export function rewriteAsCredits(original: string, unitsOf: (amount: number) => number, locale?: string): string {
  const match = original.match(/(\d[\d\s\u00a0\u202f.,]*\d|\d)([\s\u00a0\u202f]*(?:F[\s\u00a0\u202f]*CFA|FCFA|XAF|F)(?![A-Za-z]))?/);
  if (!match) return original;
  const amount = Number(match[1].replace(/[^\d]/g, ''));
  if (!Number.isFinite(amount)) return original;
  return original.replace(match[0], formatPriceCredits(unitsOf(amount), locale));
}

/**
 * Le mot affiché à la place d'un prix tombé à zéro par une promotion : « Gratuit » (« Free » sur
 * une page anglaise). La langue vient de l'argument, sinon de `<html lang>`.
 */
export function freeLabel(locale?: string): string {
  const lang = (locale ?? (typeof document !== 'undefined' ? document.documentElement.lang : '') ?? 'fr').toLowerCase();
  return lang.startsWith('en') ? 'Free' : 'Gratuit';
}

/** Ce que lit un lecteur d'écran devant un prix barré, dans la langue de la page. */
export function srLabels(locale?: string): { normal: string; promo: string } {
  const lang = (locale ?? (typeof document !== 'undefined' ? document.documentElement.lang : '') ?? 'fr').toLowerCase();
  return lang.startsWith('en') ? { normal: 'Regular price:', promo: 'Price during the offer:' } : { normal: 'Prix normal :', promo: 'Prix pendant la promotion :' };
}

/**
 * Pages publiques (demandes du 29 et du 30/11/2026) : le PRIX EN DEVISE est mis en avant ; une promotion ne barre
 * que lui (« ~~1 250 F~~ Gratuit »). Les crédits ne sont jamais barrés : sur une carte d'offre, ils vont dans la
 * liste de ce que l'on reçoit (« 50 crédits inclus ») ; sur une ligne de tarif, ils suivent le prix, en discret.
 * Sur la plateforme, seuls les crédits restent affichés.
 */
export interface MoneyCreditsParts {
  /** Texte avant le montant (« Business plan · »). */
  before: string;
  /** Le prix en devise à payer (« 2 000 F », ou « Gratuit » pendant une promotion qui l'offre). */
  money: string;
  /** Le prix en devise avant promotion, barré ; `null` sans promotion. */
  moneyBefore: string | null;
  /** Les crédits correspondant à l'offre (prix normal), jamais barrés (« 80 crédits »). */
  credits: string;
  /** Texte après le montant (« par mois »). */
  after: string;
}

const AMOUNT_WITH_UNIT = /(\d[\d\s  .,]*\d|\d)([\s  ]*(?:F[\s  ]*CFA|FCFA|XAF|F)(?![A-Za-z]))?/;

/** Le prix en devise d'un nombre d'unités (« 2 000 F »), ou un prix local donné. */
export function moneyLabel(units: number, local?: { amount: number; currency: string; decimals?: number } | null, locale?: string): string {
  const lang = (locale ?? (typeof document !== 'undefined' ? document.documentElement.lang : '') ?? 'fr').toLowerCase();
  const numberLocale = lang.startsWith('en') ? 'en-US' : 'fr-FR';
  if (local) return `${formatAmount(local.amount, local.decimals ?? 0, numberLocale)} ${currencyUnit(local.currency)}`;
  return `${formatAmount(units, 0, numberLocale)} F`;
}

export function moneyCreditsParts(text: string, units: number, finalUnits: number, locale?: string, free = false): MoneyCreditsParts {
  const match = text.match(AMOUNT_WITH_UNIT);
  const at = match?.index ?? text.length;
  const discounted = finalUnits < units;
  return {
    before: match ? text.slice(0, at) : '',
    money: free ? freeLabel(locale) : moneyLabel(finalUnits, null, locale),
    moneyBefore: discounted ? moneyLabel(units, null, locale) : null,
    credits: formatPriceCredits(units, locale),
    after: match ? text.slice(at + match[0].length) : ` ${text}`.trimEnd(),
  };
}

/** « 50 crédits inclus » : la ligne qu'une carte d'offre ajoute à la liste de ce que l'on reçoit. */
export function creditsIncludedLabel(units: number, locale?: string): string {
  const lang = (locale ?? (typeof document !== 'undefined' ? document.documentElement.lang : '') ?? 'fr').toLowerCase();
  const credits = formatPriceCredits(units, locale);
  return lang.startsWith('en') ? `${credits} included` : `${credits} inclus`;
}

/** Ce que lit un lecteur d'écran devant les deux prix d'une page publique. */
export function moneyCreditsLabels(locale?: string): { money: string; credits: string } {
  const lang = (locale ?? (typeof document !== 'undefined' ? document.documentElement.lang : '') ?? 'fr').toLowerCase();
  return lang.startsWith('en') ? { money: 'Price:', credits: 'In credits:' } : { money: 'Prix :', credits: 'En crédits :' };
}
