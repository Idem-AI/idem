import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { IdemLoaderComponent } from '@idem/shared-loader/angular';
import { environment } from '../../../../environments/environment';

/**
 * Vérifier son numéro pour l'hébergement gratuit (Graine : 5 sites statiques par compte vérifié, un compte par
 * numéro). IDEM envoie un code par WhatsApp ; c'est sa saisie ICI qui prouve le numéro. Vérifier ne donne pas
 * accès à la publication depuis WhatsApp, réservée aux forfaits.
 */
@Component({
  selector: 'app-phone-verify-card',
  imports: [FormsModule, TranslateModule, IdemLoaderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="glass-card mb-6 p-5" aria-labelledby="phone-verify-title">
      <h2 id="phone-verify-title" class="text-base font-semibold">{{ 'meters.phone.title' | translate }}</h2>
      <p class="mt-1 text-sm" style="color: var(--color-text-secondary)">{{ 'meters.phone.lead' | translate }}</p>

      @if (step() === 'phone') {
        <form class="mt-4 flex flex-wrap items-end gap-3" (ngSubmit)="send()">
          <label class="flex min-w-0 flex-1 basis-56 flex-col gap-1 text-sm">
            <span>{{ 'meters.phone.number' | translate }}</span>
            <input class="min-w-0" type="tel" name="phone" autocomplete="tel" inputmode="tel" required [(ngModel)]="phone" [attr.aria-describedby]="error() ? 'phone-verify-error' : null" />
          </label>
          <button type="submit" class="inner-button" [disabled]="busy() || !phone.trim()">
            @if (busy()) { <idem-loader size="xs" /> }
            {{ 'meters.phone.send' | translate }}
          </button>
        </form>
      } @else {
        <form class="mt-4 flex flex-wrap items-end gap-3" (ngSubmit)="confirm()">
          <label class="flex min-w-0 flex-1 basis-56 flex-col gap-1 text-sm">
            <span>{{ 'meters.phone.code' | translate }}</span>
            <input class="min-w-0 tracking-widest" type="text" name="code" autocomplete="one-time-code" maxlength="6" required [(ngModel)]="code" [attr.aria-describedby]="error() ? 'phone-verify-error' : null" />
          </label>
          <button type="submit" class="inner-button" [disabled]="busy() || code.trim().length < 6">
            @if (busy()) { <idem-loader size="xs" /> }
            {{ 'meters.phone.confirm' | translate }}
          </button>
          <button type="button" class="outer-button" (click)="step.set('phone')">{{ 'meters.phone.change' | translate }}</button>
        </form>
      }
      @if (error()) {
        <p id="phone-verify-error" class="mt-3 text-sm" role="alert" style="color: var(--color-danger)">{{ error() }}</p>
      }
    </section>
  `,
})
export class PhoneVerifyCardComponent {
  private readonly http = inject(HttpClient);
  private readonly translate = inject(TranslateService);
  private readonly api = `${environment.services.api.url}/whatsapp/link`;

  /** Le numéro est vérifié : la page recharge les offres. */
  readonly verified = output<void>();

  protected readonly step = signal<'phone' | 'code'>('phone');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected phone = '';
  protected code = '';

  protected send(): void {
    this.run(this.http.post(this.api, { phone: this.phone.trim(), purpose: 'verify' }, { withCredentials: true }), () => {
      this.code = '';
      this.step.set('code');
    });
  }

  protected confirm(): void {
    this.run(this.http.post(`${this.api}/confirm`, { code: this.code.trim() }, { withCredentials: true }), () => this.verified.emit());
  }

  private run(call: ReturnType<HttpClient['post']>, done: () => void): void {
    this.busy.set(true);
    this.error.set(null);
    call.subscribe({
      next: () => {
        this.busy.set(false);
        done();
      },
      error: (err: { error?: { message?: string } }) => {
        this.busy.set(false);
        this.error.set(err?.error?.message ?? this.translate.instant('subscription.genericError'));
      },
    });
  }
}
