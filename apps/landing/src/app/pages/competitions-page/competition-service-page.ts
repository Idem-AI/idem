import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PageArtComponent } from '../../shared/components/page-art/page-art';
import { COMMON, SERVICES, type CompetitionServiceKey } from './competitions-content';
import { competitionsUrl } from './competitions-url';

/** La page d'un service d'IDEM Compétitions (iJury, iPrépa, iÉlan, iPont, iSceau) : choisie par la route. */
@Component({
  selector: 'app-competition-service-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, PageArtComponent],
  styleUrls: ['../../shared/styles/editorial-page.css', './competitions-page.css'],
  template: `
    @if (service(); as s) {
      <div class="ed-page">
        <header class="ed-section ed-section-hero ed-wrap">
          <a routerLink="/competitions" class="cp-eyebrow ed-rise">← {{ common.back }}</a>
          <p class="cp-name ed-mt-6 ed-rise">{{ s.name }} · {{ s.tagline }}</p>
          <h1 class="ed-display ed-display-wide ed-rise ed-mt-4">{{ s.title }}</h1>

          <div class="grid gap-12 ed-mt-12 lg:grid-cols-12 lg:gap-16 lg:items-center">
            <div class="lg:col-span-6 ed-rise ed-rise-2">
              <p class="ed-lede ed-lede-wide">{{ s.lede }}</p>
              <p class="ed-body ed-mt-6">{{ s.audience }}</p>
              <div class="flex flex-col gap-3 sm:flex-row ed-mt-10">
                <a [href]="primary().href" class="inner-button">{{ primary().label }}</a>
                @if (s.key !== 'isceau' && s.key !== 'ipont') {
                  <a [href]="consoleUrl + '/#organisations'" class="outer-button">{{ packsLabel }}</a>
                }
              </div>
            </div>
            <figure class="lg:col-span-6 ed-art ed-art-fill ed-rise ed-rise-3">
              <app-page-art [scene]="s.scene" />
            </figure>
          </div>
        </header>

        <section class="ed-rule">
          <div class="ed-section ed-wrap">
            <div class="grid gap-12 lg:grid-cols-12 lg:gap-16">
              <h2 class="ed-h2 lg:col-span-5">{{ common.steps }}</h2>
              <ol class="lg:col-span-7 ed-rows ed-rows-closed">
                @for (step of s.steps; track step.title; let i = $index) {
                  <li class="ed-row grid gap-x-8 gap-y-3 sm:grid-cols-[5rem_1fr] sm:items-baseline">
                    <p class="cp-step">{{ i + 1 }}</p>
                    <div>
                      <h3 class="ed-h3">{{ step.title }}</h3>
                      <p class="ed-body ed-mt-2">{{ step.body }}</p>
                    </div>
                  </li>
                }
              </ol>
            </div>
          </div>
        </section>

        <section class="ed-rule">
          <div class="ed-section ed-wrap">
            <h2 class="ed-h2 max-w-3xl">{{ common.guarantees }}</h2>
            <ul class="ed-rows ed-rows-3 ed-rows-closed ed-mt-12">
              @for (g of s.guarantees; track g.title) {
                <li class="ed-row">
                  <h3 class="ed-h3">{{ g.title }}</h3>
                  <p class="ed-body ed-mt-2">{{ g.body }}</p>
                </li>
              }
            </ul>
          </div>
        </section>

        <section class="ed-rule">
          <div class="ed-section ed-wrap">
            <div class="grid gap-12 lg:grid-cols-12 lg:gap-16">
              <h2 class="ed-h2 lg:col-span-5">{{ common.others }}</h2>
              <ul class="lg:col-span-7 ed-rows">
                @for (o of others(); track o.key) {
                  <li>
                    <a [routerLink]="['/competitions', o.key]" class="ed-link-row">
                      <span class="flex items-center gap-6">
                        <app-page-art [scene]="o.scene" class="cp-row-art" />
                        <span>
                          <span class="cp-name block">{{ o.name }} · {{ o.tagline }}</span>
                          <span class="ed-h3 block ed-mt-1">{{ o.title }}</span>
                        </span>
                      </span>
                      <svg class="ed-link-arrow" width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <path d="M4 12h15m0 0l-5.5-5.5M19 12l-5.5 5.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
                      </svg>
                    </a>
                  </li>
                }
              </ul>
            </div>
          </div>
        </section>
      </div>
    }
  `,
})
export class CompetitionServicePage {
  private readonly route = inject(ActivatedRoute);
  protected readonly common = COMMON;
  protected readonly consoleUrl = competitionsUrl();
  protected readonly packsLabel = $localize`:@@competitions-service.cta.packs:See the packs and their prices`;
  private readonly key = this.route.snapshot.data['service'] as CompetitionServiceKey;
  protected readonly service = computed(() => SERVICES.find((s) => s.key === this.key) ?? null);
  protected readonly others = computed(() => SERVICES.filter((s) => s.key !== this.key));

  /** L'action qui va avec le service : ouvrir son espace, vérifier un rapport, lire l'annuaire. */
  protected readonly primary = computed(() => {
    if (this.key === 'isceau') return { label: COMMON.verify, href: `${this.consoleUrl}/verifier` };
    if (this.key === 'ipont') return { label: COMMON.directory, href: `${this.consoleUrl}/partenaires` };
    return { label: COMMON.open, href: `${this.consoleUrl}/organisation` };
  });
}
