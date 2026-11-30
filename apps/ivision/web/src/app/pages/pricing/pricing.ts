import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';

/** L'édition communautaire n'a pas de page de tarifs : retour au produit. */
@Component({
  selector: 'iv-pricing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
export class PricingPage {
  constructor() {
    void inject(Router).navigateByUrl('/studio', { replaceUrl: true });
  }
}
