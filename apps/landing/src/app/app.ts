import { ChangeDetectionStrategy, Component } from '@angular/core';
import { environment } from '../environments/environment';

/** La page d'accueil de l'édition communautaire : le chemin vers le tableau de bord. */
@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="flex min-h-screen flex-col items-center justify-center gap-6 px-5 text-center">
      <h1 class="text-4xl font-semibold text-[var(--color-heading)]">IDEM</h1>
      <p class="max-w-md text-text-secondary" i18n="@@community.lead">Your own IDEM instance.</p>
      <a class="inner-button" [href]="dashboard" i18n="@@community.open">Open the dashboard</a>
    </main>
  `,
})
export class App {
  protected readonly dashboard = environment.services.dashboard.url;
}
