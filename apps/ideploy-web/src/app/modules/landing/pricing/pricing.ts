import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';

@Component({
  selector: 'app-pricing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
export class PricingComponent {
  constructor() {
    void inject(Router).navigateByUrl('/dashboard', { replaceUrl: true });
  }
}
