import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { IdemLoaderComponent } from '@idem/shared-loader/angular';
import { AppMeter, MeterCatalog, MeterPeriod, MeterService, MeterTier, UserDomain } from '../../../shared/services/meter.service';
import { environment } from '../../../../environments/environment';
import { DomainPurchaseComponent } from '@idem/shared-idomain/angular';
import { BalanceCreditsPipe, CreditsPipe, PromoBannerComponent, PromoPriceComponent, PromotionsStore } from '@idem/shared-promotions/angular';
import { creditsOf, formatCredits, freeLabel } from '@idem/shared-promotions';
import { IllustrationComponent } from '../../../shared/components/illustration/illustration';
import { PhoneVerifyCardComponent } from './phone-verify-card';

/**
 * L'hébergement : 5 sites statiques gratuits (Graine), puis un abonnement par application, au mois ou à l'année,
 * payé en crédits. L'écran répond à trois questions :
 *  1. « Combien de temps mon solde tient-il ? » — le solde en crédits et les jours couverts ;
 *  2. « Que me coûte chaque application ? » — son offre, sa période, ses options, son état ;
 *  3. « Comment avoir mon nom ? » — acheter un domaine.
 */
@Component({
  selector: 'app-subscription-page',
  imports: [TranslateModule, FormsModule, DatePipe, IdemLoaderComponent, IllustrationComponent, DomainPurchaseComponent, PromoPriceComponent, PromoBannerComponent, CreditsPipe, BalanceCreditsPipe, PhoneVerifyCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="mb-1 text-2xl font-bold">{{ 'meters.title' | translate }}</h1>
    <p class="mb-6 text-sm" style="color: var(--color-text-secondary)">{{ 'meters.subtitle' | translate }}</p>

    @if (error()) {
      <p class="mb-4 text-sm" role="alert" style="color:var(--color-danger);">{{ error() }}</p>
    }

    @if (view(); as v) {
      <idem-promo-banner class="mb-6 block" />
      @if (v.phoneVerified === false && hasStaticSite()) {
        <app-phone-verify-card (verified)="reload()" />
      }
      <!-- 1. Le solde -->
      <section class="glass-card mb-6 flex flex-wrap items-center gap-6 p-5">
        <app-illustration name="cowries" [width]="96" />
        <div class="min-w-0 flex-1 basis-48">
          <p class="text-sm" style="color: var(--color-text-tertiary)">{{ 'meters.wallet' | translate }}</p>
          <p class="text-2xl font-bold tabular-nums">{{ v.walletXaf | balanceCredits }}</p>
          <p class="text-sm" style="color: var(--color-text-secondary)">
            @if (v.daysCovered === null) {
              {{ 'meters.nothingToPay' | translate }}
            } @else {
              {{ 'meters.daysCovered' | translate: { days: v.daysCovered } }}
            }
          </p>
        </div>
        <a class="inner-button" [href]="topUpUrl()">{{ 'meters.topUp' | translate }}</a>
      </section>

      <!-- 2. Une application = une offre -->
      <h2 class="mb-3 font-semibold">{{ 'meters.apps' | translate }}</h2>
      @if (v.meters.length === 0) {
        <p class="glass-card p-5 text-sm" style="color: var(--color-text-secondary)">{{ 'meters.noApps' | translate }}</p>
      }
      <div class="space-y-3">
        @for (meter of v.meters; track meter.appUuid) {
          <section class="glass-card p-4">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="min-w-0">
                <p class="font-semibold">{{ meter.appName }}</p>
                @if (meter.fqdn) {
                  <p class="truncate text-xs" style="color: var(--color-text-tertiary)">{{ meter.fqdn }}</p>
                }
                <p class="mt-1 text-xs" [style.color]="meter.status === 'active' ? 'var(--color-success)' : 'var(--color-warning)'">
                  {{ 'meters.status.' + meter.status | translate }}
                  @if (meter.paidUntil && meter.status === 'active' && meter.coveredBy === 'wallet') {
                    · {{ 'meters.paidUntil' | translate: { date: (meter.paidUntil | date: 'd MMMM y') } }}
                  } @else if (meter.coveredBy && meter.coveredBy !== 'wallet') {
                    · {{ 'meters.coveredBy.' + meter.coveredBy | translate }}
                  }
                </p>
                @if (meter.status === 'asleep' && meter.asleepReason) {
                  <p class="mt-1 text-xs" style="color: var(--color-text-secondary)">{{ 'meters.asleepReason.' + meter.asleepReason | translate }}</p>
                }
              </div>
              <div class="text-right">
                @if (meter.tier === 'graine' || meter.periodXaf === 0) {
                  <p class="text-lg font-semibold">{{ freeText() }}</p>
                } @else {
                  <p class="text-lg font-semibold tabular-nums"><idem-promo-price item="ideploy.meter" [xaf]="meter.periodXaf" [showBadge]="false" /></p>
                  <p class="text-xs" style="color: var(--color-text-tertiary)">{{ (meter.period === 'year' ? 'meters.perYear' : 'meters.perMonth') | translate }}</p>
                }
              </div>
            </div>

            @if (meter.tier === 'graine') {
              <div class="mt-3">
                <p class="text-xs" style="color: var(--color-text-secondary)">{{ 'meters.graineTraffic' | translate: { percent: trafficPercent(meter) } }}</p>
                <div class="mt-1 h-1.5 w-full overflow-hidden rounded-full" style="background: var(--color-surface-2)" role="progressbar" [attr.aria-valuenow]="trafficPercent(meter)" aria-valuemin="0" aria-valuemax="100" [attr.aria-label]="'meters.graineTraffic' | translate: { percent: trafficPercent(meter) }">
                  <div class="h-full rounded-full" [style.width.%]="trafficPercent(meter)" [style.background]="trafficPercent(meter) >= 80 ? 'var(--color-warning)' : 'var(--color-primary-500)'"></div>
                </div>
                <p class="mt-2 text-xs" style="color: var(--color-text-tertiary)">{{ 'meters.graineHint' | translate }}</p>
              </div>
            }

            <div class="mt-3 flex flex-wrap items-end gap-3">
              <label class="text-xs" style="color: var(--color-text-tertiary)">
                {{ 'meters.tier' | translate }}
                <select class="!w-60" [ngModel]="meter.tier" (ngModelChange)="setTier(meter, $event)" [disabled]="busy() === meter.appUuid">
                  @for (tier of tiersFor(meter); track tier.tier) {
                    <option [value]="tier.tier">{{ tier.label }} — {{ tierPrice(tier.monthlyXaf) }}</option>
                  }
                </select>
              </label>
              @if (meter.periodXaf > 0) {
                <fieldset class="flex items-center gap-3 text-xs" [disabled]="busy() === meter.appUuid">
                  <legend class="sr-only">{{ 'meters.period' | translate }}</legend>
                  <label class="flex items-center gap-1"><input type="radio" [name]="'period-' + meter.appUuid" [checked]="meter.period !== 'year'" (change)="setPeriod(meter, 'month')" /> {{ 'meters.monthly' | translate }}</label>
                  <label class="flex items-center gap-1"><input type="radio" [name]="'period-' + meter.appUuid" [checked]="meter.period === 'year'" (change)="setPeriod(meter, 'year')" /> {{ 'meters.yearly' | translate }}</label>
                  @if (annualOf(meter.tier); as annual) {
                    <span style="color: var(--color-text-tertiary)">{{ annual | credits }} · {{ 'meters.yearlyHint' | translate: { monthly: (annual / 12 | credits) } }}</span>
                  }
                </fieldset>
              }
              @if (meter.status !== 'active') {
                <button type="button" class="inner-button button-sm" [disabled]="busy() === meter.appUuid" (click)="wake(meter)">
                  @if (busy() === meter.appUuid) {
                    <idem-loader size="xs" />
                  }
                  {{ 'meters.wake' | translate }}
                </button>
              }
              @if (busy() === meter.appUuid && meter.status === 'active') {
                <idem-loader size="xs" />
              }
            </div>
            @if (tierDescription(meter.tier); as description) {
              <p class="mt-2 text-xs" style="color: var(--color-text-secondary)">{{ description }}</p>
            }

            @if (meter.tier !== 'veille' && meter.tier !== 'graine') {
              <fieldset class="mt-3">
                <legend class="text-xs" style="color: var(--color-text-tertiary)">{{ 'meters.options' | translate }}</legend>
                <div class="mt-1 grid grid-cols-1 gap-1 sm:grid-cols-2">
                  @for (option of catalog()?.meterOptions ?? []; track option.code) {
                    <label class="flex items-center gap-2 text-xs">
                      <input type="checkbox" [checked]="meter.options.includes(option.code)" (change)="toggleOption(meter, option.code)" [disabled]="busy() === meter.appUuid" />
                      <span>{{ option.label }} · {{ (meter.period === 'year' ? option.annualXaf : option.monthlyXaf) | credits }} {{ (meter.period === 'year' ? 'meters.perYear' : 'meters.perMonth') | translate }}</span>
                    </label>
                  }
                </div>
              </fieldset>
            }
          </section>
        }
      </div>

      <!-- 3. Le nom de domaine -->
      <section class="glass-card mt-8 p-5">
        <div class="flex flex-wrap items-center gap-4">
          <app-illustration name="facade" [width]="72" />
          <div class="min-w-0 flex-1">
            <h2 class="font-semibold">{{ 'meters.domainTitle' | translate }}</h2>
            <p class="text-xs" style="color: var(--color-text-secondary)">
              @for (entry of domainPrices(); track entry.ext) {
                <span class="mr-3">.{{ entry.ext }} : {{ entry.priceXaf | credits }} {{ 'meters.firstYear' | translate }} · {{ entry.renewalXaf | credits }}/{{ 'meters.year' | translate }}</span>
              }
            </p>
          </div>
        </div>
        <div class="mt-3 flex flex-wrap items-end gap-2">
          <button type="button" class="outer-button" (click)="buyingDomain.set(true)">{{ 'meters.orderDomain' | translate }}</button>
        </div>
        @if (orders().length) {
          <ul class="mt-3 space-y-1 text-xs">
            @for (order of orders(); track order.id) {
              <li class="flex justify-between gap-3">
                <span>{{ order.name }}</span>
                <span style="color: var(--color-text-tertiary)">{{ 'meters.domainStatus.' + order.status | translate }}</span>
              </li>
            }
          </ul>
        }
      </section>
      @if (buyingDomain()) {
        <idem-domain-purchase [apiUrl]="idomainApi" [lang]="lang" [topupUrl]="topUpUrl()" (closed)="buyingDomain.set(false); reloadDomains()" (finished)="reloadDomains()" />
      }
    } @else if (!error()) {
      <idem-loader block [label]="'meters.loading' | translate" />
    }
  `,
})
export class SubscriptionPageComponent implements OnInit {
  private readonly meters = inject(MeterService);
  private readonly translate = inject(TranslateService);

  private readonly promotions = inject(PromotionsStore);

  /** Prix mensuel d'une offre, écrit dans une liste (un <option> ne peut pas contenir de prix barré). */
  protected tierPrice(monthlyXaf: number): string {
    if (monthlyXaf === 0) return this.freeText();
    const price = this.promotions.price('ideploy.meter', monthlyXaf);
    const perMonth = `${formatCredits(creditsOf(monthlyXaf), this.lang)} ${this.translate.instant('meters.perMonth')}`;
    if (price.discountXaf <= 0) return perMonth;
    if (price.free) return `${freeLabel(this.lang)} (${this.translate.instant('meters.insteadOf', { price: perMonth })})`;
    return `${formatCredits(creditsOf(price.finalXaf), this.lang)} ${this.translate.instant('meters.perMonth')} (${this.translate.instant('meters.insteadOf', { price: perMonth })})`;
  }

  protected freeText(): string {
    return freeLabel(this.lang);
  }

  /** Les offres proposées : Graine seulement pour un site statique (et dans la limite de 5 par compte). */
  protected tiersFor(meter: AppMeter): MeterCatalog['meters'] {
    const all = this.catalog()?.meters ?? [];
    const limit = this.catalog()?.graine?.sitesPerAccount ?? 5;
    const graines = (this.view()?.meters ?? []).filter((m) => m.tier === 'graine' && m.status !== 'archived' && m.appUuid !== meter.appUuid).length;
    return all.filter((tier) => {
      if (tier.tier === 'graine') return meter.isStatic === true && (meter.tier === 'graine' || graines < limit);
      if (tier.tier === 'veille') return meter.tier === 'veille';
      return true;
    });
  }

  protected annualOf(tier: MeterTier): number | null {
    const annual = this.catalog()?.meters.find((m) => m.tier === tier)?.annualXaf ?? 0;
    return annual > 0 ? annual : null;
  }

  protected trafficPercent(meter: AppMeter): number {
    return Math.min(100, Math.round((meter.trafficRatio ?? 0) * 100));
  }

  protected readonly view = signal<{ meters: AppMeter[]; walletXaf: number; daysCovered: number | null; phoneVerified?: boolean } | null>(null);
  /** Un site statique au moins : l'hébergement gratuit le concerne. */
  protected readonly hasStaticSite = computed(() => (this.view()?.meters ?? []).some((m) => m.isStatic === true));
  protected readonly catalog = signal<MeterCatalog | null>(null);
  protected readonly orders = signal<UserDomain[]>([]);
  /** La fenêtre d'achat d'un nom (iDomain, sans quitter iDeploy). */
  protected readonly buyingDomain = signal(false);
  protected readonly idomainApi = environment.services.idomain.api;
  protected readonly lang = this.translate.currentLang || this.translate.getDefaultLang() || 'fr';
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal<string | null>(null);

  protected readonly domainPrices = computed(() =>
    Object.entries(this.catalog()?.domains ?? {}).map(([ext, price]) => ({ ext, ...price })),
  );

  ngOnInit(): void {
    this.reload();
    this.meters.catalog().subscribe({ next: (catalog) => this.catalog.set(catalog), error: (e) => this.report(e) });
    this.meters.domains().subscribe({ next: (r) => this.orders.set(r.domains), error: () => this.orders.set([]) });
  }

  protected reloadDomains(): void {
    this.meters.domains().subscribe({ next: (r) => this.orders.set(r.domains), error: () => undefined });
  }

  protected topUpUrl(): string {
    return this.meters.topUpUrl();
  }

  protected tierDescription(tier: MeterTier): string | null {
    return this.catalog()?.meters.find((m) => m.tier === tier)?.description ?? null;
  }

  protected setTier(meter: AppMeter, tier: MeterTier): void {
    this.apply(meter, () => this.meters.configure(meter.appUuid, { tier }));
  }

  protected setPeriod(meter: AppMeter, period: MeterPeriod): void {
    if (meter.period === period) return;
    this.apply(meter, () => this.meters.configure(meter.appUuid, { period }));
  }

  protected toggleOption(meter: AppMeter, code: string): void {
    const options = meter.options.includes(code) ? meter.options.filter((o) => o !== code) : [...meter.options, code];
    this.apply(meter, () => this.meters.configure(meter.appUuid, { options }));
  }

  protected wake(meter: AppMeter): void {
    this.apply(meter, () => this.meters.wake(meter.appUuid));
  }

  private apply(meter: AppMeter, call: () => ReturnType<MeterService['wake']>): void {
    this.busy.set(meter.appUuid);
    this.error.set(null);
    call().subscribe({
      next: () => {
        this.busy.set(null);
        this.reload();
      },
      error: (e) => {
        this.busy.set(null);
        this.report(e);
        this.reload();
      },
    });
  }

  protected reload(): void {
    this.meters.list().subscribe({ next: (view) => this.view.set(view), error: (e) => this.report(e) });
  }

  /** Un solde insuffisant (402) dit ce qui manque et renvoie vers la recharge. */
  private report(err: unknown): void {
    const body = (err as { status?: number; error?: { message?: string; missingXaf?: number } })?.error;
    const status = (err as { status?: number })?.status;
    if (status === 402 && body?.missingXaf) {
      this.error.set(this.translate.instant('meters.missing', { missing: formatCredits(creditsOf(body.missingXaf), this.lang) }));
      return;
    }
    this.error.set(body?.message ?? this.translate.instant('subscription.genericError'));
  }
}
