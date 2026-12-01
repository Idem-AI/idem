import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';

@Component({
  selector: 'iv-landing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
export class Landing {
  constructor() {
    void inject(Router).navigateByUrl('/studio', { replaceUrl: true });
  }
}
