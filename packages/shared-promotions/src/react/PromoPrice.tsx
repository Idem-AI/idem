import { bannerPromotion, promotionTexts } from '../client';
import { pageLang } from '../pay-section';
import { localAmountAfter, priceWithPromotions } from '../engine';
import { creditsOf, currencyUnit, formatAmount, formatCredits, freeLabel, moneyCreditsLabels, moneyLabel, rewriteAmount, rewriteAsCredits, srLabels } from '../format';
import type { PublicPromotion } from '../model';
import { offerPriceXaf, type OffersCatalog } from '../offers';

export interface PromoPriceProps {
  promotions: PublicPromotion[];
  item: string | null;
  xaf: number;
  amount?: number | null;
  currency?: string;
  decimals?: number;
  unit?: string | null;
  showBadge?: boolean;
  className?: string;
  /** Afficher la devise au lieu des crédits (achat de crédits seulement). */
  money?: boolean;
  /** Pages publiques : le prix en devise d'abord ; `inline` le fait suivre des crédits, `stack` (carte) les laisse à la liste. */
  withMoney?: boolean;
  layout?: 'inline' | 'stack';
  showCredits?: boolean;
}

const srOnly = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' } as const;
const tertiary = 'var(--color-text-tertiary, currentColor)';

/** Pages publiques : le prix en devise d'abord, seul barré par une promotion — même rendu que `<idem-promo-price [withMoney]>`. */
function MoneyCredits({ xaf, finalXaf, free, discounted, layout, showCredits, badge, className }: { xaf: number; finalXaf: number; free: boolean; discounted: boolean; layout: 'inline' | 'stack'; showCredits: boolean; badge?: string; className?: string }) {
  const labels = moneyCreditsLabels();
  return (
    <span className={className} style={{ display: 'inline-flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '0.45em' }}>
      {discounted ? (
        <del style={{ fontSize: '0.62em', fontWeight: 500, color: tertiary }}>
          <span style={srOnly}>{srLabels().normal} </span>
          {moneyLabel(xaf)}
        </del>
      ) : null}
      <span style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
        <span style={srOnly}>{labels.money} </span>
        {discounted && free ? freeLabel() : moneyLabel(discounted ? finalXaf : xaf)}
      </span>
      {badge ? (
        <span style={{ fontSize: '0.5em', fontWeight: 600, padding: '0.15em 0.55em', borderRadius: 999, alignSelf: 'center', background: 'color-mix(in srgb, currentColor 10%, transparent)' }}>{badge}</span>
      ) : null}
      {layout === 'inline' && showCredits ? (
        <span style={{ fontSize: '0.8em', fontWeight: 400, color: tertiary, whiteSpace: 'nowrap' }}>
          <span style={srOnly}>{labels.credits} </span>· {formatCredits(creditsOf(xaf))}
        </span>
      ) : null}
    </span>
  );
}

/** Un prix, barré quand une promotion le réduit — même rendu que `<idem-promo-price>`. */
export function PromoPrice({ promotions, item, xaf, amount = null, currency = 'XAF', decimals = 0, unit = null, showBadge = true, className, money = false, withMoney = false, layout = 'inline', showCredits = true }: PromoPriceProps) {
  const price = priceWithPromotions(promotions, item, xaf);
  if (withMoney) {
    const promo = price.applied[0] ? promotions.find((entry) => entry.id === price.applied[0].id) : undefined;
    const discounted = price.discountXaf > 0 && promo?.display?.strikethrough !== false;
    return (
      <MoneyCredits xaf={xaf} finalXaf={discounted ? price.finalXaf : xaf} free={price.free} discounted={discounted} layout={layout} showCredits={showCredits} className={className} badge={showBadge && discounted && promo ? promotionTexts(promo, pageLang()).badge : undefined} />
    );
  }
  // Par défaut en CRÉDITS : la devise est réservée à l'achat de crédits (`money`).
  const base = money ? amount ?? xaf : xaf;
  const suffix = unit ?? currencyUnit(currency);
  const write = (value: number) =>
    !money ? formatCredits(creditsOf(value)) : suffix ? `${formatAmount(value, decimals)} ${suffix}` : formatAmount(value, decimals);
  const promotion = price.applied[0] ? promotions.find((entry) => entry.id === price.applied[0].id) : undefined;
  if (price.discountXaf <= 0 || promotion?.display?.strikethrough === false) return <span className={className}>{write(base)}</span>;
  return (
    <span className={className} style={{ display: 'inline-flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '0.4em' }}>
      <del style={{ fontSize: '0.62em', fontWeight: 500, opacity: 0.7 }}>
        <span style={srOnly}>{srLabels().normal} </span>
        {write(base)}
      </del>
      <span>
        <span style={srOnly}>{srLabels().promo} </span>
        {price.free ? freeLabel() : write(localAmountAfter(price, base, decimals))}
      </span>
      {showBadge && promotion && promotionTexts(promotion, pageLang()).badge ? (
        <span style={{ fontSize: '0.5em', fontWeight: 600, padding: '0.15em 0.55em', borderRadius: 999, alignSelf: 'center', background: 'color-mix(in srgb, currentColor 10%, transparent)' }}>
          {promotionTexts(promotion, pageLang()).badge}
        </span>
      ) : null}
    </span>
  );
}

/** Le bandeau de la campagne en cours, ou rien. */
export function PromoBanner({ promotions, className, lang }: { promotions: PublicPromotion[]; className?: string; lang?: string | null }) {
  const promo = bannerPromotion(promotions);
  if (!promo) return null;
  const texts = promotionTexts(promo, pageLang(lang));
  const until = promo.endsAt ? texts.until(promo.endsAt) : '';
  return (
    <aside role="status" aria-label={texts.title} className={className}>
      <strong>{texts.title}</strong> {texts.message}
      {until ? <span style={{ display: 'block', opacity: 0.75, fontSize: '0.85em' }}>{until}</span> : null}
    </aside>
  );
}

/** Une chaîne de prix existante, barrée et réécrite avec le montant remisé (même rendu que `<idem-promo-text>`). */
export function PromoText({
  promotions,
  item,
  xaf: fallbackXaf,
  text: fallbackText,
  className,
  offers = null,
  source = null,
  money = false,
}: {
  promotions: PublicPromotion[];
  item: string | null;
  xaf: number;
  text: string;
  className?: string;
  /** Catalogue servi par l'API (`useOffers`) et où y lire le prix : le montant écrit n'est qu'un secours. */
  offers?: OffersCatalog | null;
  source?: string | null;
  /** Garder la devise (achat de crédits) ; par défaut le montant s'écrit en crédits. */
  money?: boolean;
}) {
  const live = source ? offerPriceXaf(offers, source) : null;
  const xaf = live ?? fallbackXaf;
  const text = !money
    ? rewriteAsCredits(fallbackText, () => xaf)
    : live !== null && live !== fallbackXaf
      ? rewriteAmount(fallbackText, () => live)
      : fallbackText;
  const price = priceWithPromotions(promotions, item, xaf);
  const promotion = price.applied[0] ? promotions.find((entry) => entry.id === price.applied[0].id) : undefined;
  if (price.discountXaf <= 0 || promotion?.display?.strikethrough === false) return <span className={className}>{text}</span>;
  return (
    <span className={className} style={{ display: 'inline-flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '0.4em' }}>
      <del style={{ opacity: 0.7 }}>
        <span style={srOnly}>{srLabels().normal} </span>
        {text}
      </del>
      <span>
        <span style={srOnly}>{srLabels().promo} </span>
        {price.free ? freeLabel() : !money ? rewriteAsCredits(fallbackText, () => localAmountAfter(price, xaf)) : rewriteAmount(text, (amount) => localAmountAfter(price, amount))}
      </span>
    </span>
  );
}
