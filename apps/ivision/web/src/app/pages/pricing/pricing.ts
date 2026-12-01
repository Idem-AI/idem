import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';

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
