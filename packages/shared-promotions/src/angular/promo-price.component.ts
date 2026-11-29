import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { promotionTexts } from '../client';
import { pageLang } from '../pay-section';
import { localAmountAfter } from '../engine';
import { creditsOf, formatAmount, formatCredits, currencyUnit, freeLabel, moneyCreditsLabels, moneyLabel, srLabels } from '../format';
import { PromotionsStore } from './promotions.store';

/**
 * Un prix, barré quand une promotion le réduit : « ~~32 crédits~~ Gratuit ».
 *
 * PAR DÉFAUT EN CRÉDITS (plan du 29/11/2026) : la plateforme n'affiche que des crédits. `money` affiche la devise
 * (`amount` / `currency`), réservée aux écrans d'achat de crédits.
 *
 *   <idem-promo-price item="pack.lancement" [xaf]="5000" />
 *   <idem-promo-price item="pass.croissance" [xaf]="3000" [amount]="local.amount" [currency]="local.currency" />
 *
 * `xaf` est le prix de référence (celui sur lequel la remise se calcule, comme au débit) ; `amount`
 * et `currency` affichent un prix local, remisé dans la même proportion. Sans promotion, seul le prix
 * s'affiche, exactement comme avant. Le style du nombre est celui de l'hôte (`.offer-amount`…).
 */
@Component({
  selector: 'idem-promo-price',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'idem-promo-price' },
  styles: `
    .vh { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
    :host { display: inline-flex; align-items: baseline; flex-wrap: wrap; gap: 0.4em; }
    del { font-size: 0.62em; font-weight: 500; color: var(--color-text-tertiary, currentColor); opacity: 0.85; text-decoration-thickness: 0.08em; }
    .badge { font-size: 0.5em; font-weight: 600; letter-spacing: 0.02em; padding: 0.15em 0.55em; border-radius: 999px;
      color: var(--color-primary-600, currentColor); background: color-mix(in srgb, var(--color-primary-500, currentColor) 12%, transparent); align-self: center; }
    .mc { display: inline-flex; align-items: baseline; flex-wrap: wrap; gap: 0.45em; }
    .mc-was { font-size: 0.62em; font-weight: 500; color: var(--color-text-tertiary, currentColor); text-decoration-thickness: 0.08em; }
    .mc-price { font-weight: 700; color: inherit; white-space: nowrap; }
    .mc-hint { font-size: 0.8em; font-weight: 400; color: var(--color-text-tertiary, currentColor); white-space: nowrap; }
  `,
  template: `
    @if (withMoney()) {
      <!-- Pages publiques : le prix en devise d'abord ; une promotion ne barre que lui, jamais les crédits. -->
      <span class="mc">
        @if (moneyView().moneyBefore; as was) {
          <del class="mc-was"><span class="vh">{{ labels().normal }} </span>{{ was }}</del>
        }
        <span class="mc-price"><span class="vh">{{ mcLabels().money }} </span>{{ moneyView().money }}</span>
        @if (showBadge() && view().badge && view().discounted) {
          <span class="badge">{{ view().badge }}</span>
        }
        @if (layout() === 'inline' && showCredits()) {
          <span class="mc-hint"><span class="vh">{{ mcLabels().credits }} </span>· {{ moneyView().credits }}</span>
        }
      </span>
    } @else if (view().discounted) {
      <del><span class="vh">{{ labels().normal }} </span>{{ view().original }}</del>
      <span><span class="vh">{{ labels().promo }} </span>{{ view().final }}</span>
      @if (showBadge() && view().badge) {
        <span class="badge">{{ view().badge }}</span>
      }
    } @else {
      <span>{{ view().original }}</span>
    }
  `,
})
export class PromoPriceComponent {
  private readonly store = inject(PromotionsStore);
  /** Libellés pour les lecteurs d'écran, dans la langue de la page. */
  protected readonly labels = computed(() => srLabels());

  /** Article du catalogue des promotions (`pack.lancement`, `deliverable.business_plan`…). */
  readonly item = input<string | null>(null);
  /** Prix de référence en F CFA. */
  readonly xaf = input.required<number>();
  /** Prix local à afficher (sinon `xaf`). */
  readonly amount = input<number | null>(null);
  readonly currency = input<string>('XAF');
  readonly decimals = input<number>(0);
  /** Unité écrite après le nombre ; `''` pour laisser l'hôte l'écrire. */
  readonly unit = input<string | null>(null);
  readonly showBadge = input(true);
  /** Afficher la devise au lieu des crédits (achat de crédits seulement). */
  readonly money = input(false);
  /**
   * Où lire le prix à jour sur l'API (`pack.lancement`, `pass.croissance:year`, `meter:vitrine`…) :
   * `xaf` n'est alors qu'un prix de secours. Sans `source`, `xaf` fait foi.
   */
  readonly source = input<string | null>(null);
  /**
   * Pages publiques : le prix en devise d'abord, seul barré par une promotion. `inline` (ligne de tarif) le fait
   * suivre des crédits en discret ; `stack` (carte d'offre) les laisse à la liste « N crédits inclus ».
   */
  readonly withMoney = input(false);
  readonly layout = input<'inline' | 'stack'>('inline');
  readonly showCredits = input(true);
  protected readonly mcLabels = computed(() => moneyCreditsLabels());

  protected readonly moneyView = computed(() => {
    const xaf = this.store.offerPrice(this.source(), this.xaf());
    const price = this.store.price(this.item(), xaf);
    const local = this.amount() !== null ? { amount: this.amount()!, currency: this.currency(), decimals: this.decimals() } : null;
    const promotion = price.applied[0] ? this.store.promotions().find((entry) => entry.id === price.applied[0].id) : undefined;
    const discounted = price.discountXaf > 0 && promotion?.display?.strikethrough !== false;
    const ratio = xaf > 0 ? price.finalXaf / xaf : 1;
    const finalLocal = local ? { ...local, amount: local.amount * ratio } : null;
    return {
      money: discounted && price.free ? freeLabel() : moneyLabel(discounted ? price.finalXaf : xaf, discounted ? finalLocal : local),
      moneyBefore: discounted ? moneyLabel(xaf, local) : null,
      // Les crédits de l'offre (prix normal) : jamais barrés.
      credits: formatCredits(creditsOf(xaf)),
    };
  });

  protected readonly view = computed(() => {
    const xaf = this.store.offerPrice(this.source(), this.xaf());
    const price = this.store.price(this.item(), xaf);
    const money = this.money();
    const base = money ? this.amount() ?? xaf : xaf;
    const decimals = money ? this.decimals() : 0;
    const unit = this.unit() ?? currencyUnit(this.currency());
    const write = (value: number) =>
      !money ? formatCredits(creditsOf(value)) : unit ? `${formatAmount(value, decimals)} ${unit}` : formatAmount(value, decimals);
    const promotion = price.applied[0] ? this.store.promotions().find((entry) => entry.id === price.applied[0].id) : undefined;
    return {
      discounted: price.discountXaf > 0 && promotion?.display?.strikethrough !== false,
      original: write(base),
      // Un prix offert s'écrit « Gratuit », pas « 0 F CFA ».
      final: price.free ? freeLabel() : write(localAmountAfter(price, base, decimals)),
      badge: promotion ? promotionTexts(promotion, pageLang()).badge : '',
    };
  });
}
