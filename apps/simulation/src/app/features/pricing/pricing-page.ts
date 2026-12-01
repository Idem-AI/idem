import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';

@Component({
  selector: 'sim-pricing-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
export class PricingPage {
  constructor() {
    void inject(Router).navigateByUrl('/', { replaceUrl: true });
  }
}
