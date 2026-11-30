import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { CatalogEntry, Quote } from '../../core/models';
import { DomainSearch } from '../../shared/components/domain-search';

/** L'accueil d'iDomain dans l'édition communautaire : la recherche d'un nom. La connexion vient au moment de le prendre. */
@Component({
  selector: 'idm-home',
  imports: [TranslateModule, DomainSearch],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="mx-auto w-full max-w-3xl px-5 py-14">
      <h1 class="text-3xl font-semibold text-[var(--color-heading)]">{{ 'home.hero.title1' | translate }} {{ 'home.hero.title2' | translate }}</h1>
      <idm-domain-search class="mt-8" [publicPrices]="true" [initial]="initialQuery" [catalog]="catalog() ?? []" (chosen)="choose($event)" />
    </section>
  `,
})
export class HomePage {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly catalog = signal<CatalogEntry[] | null>(null);
  protected readonly initialQuery = inject(ActivatedRoute).snapshot.queryParamMap.get('q') ?? '';

  constructor() {
    this.api.catalog().subscribe({ next: (c) => this.catalog.set(c.extensions), error: () => this.catalog.set([]) });
  }

  protected async choose(q: Quote): Promise<void> {
    const target = `/checkout?domain=${encodeURIComponent(q.domain)}`;
    if (await this.auth.ensureLoaded()) void this.router.navigateByUrl(target);
    else this.auth.redirectToLogin(`${window.location.origin}${target}`);
  }
}
