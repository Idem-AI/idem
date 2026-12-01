import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';

@Component({
  selector: 'app-landing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
export class LandingComponent {
  constructor() {
    void inject(Router).navigateByUrl('/dashboard', { replaceUrl: true });
  }
}
