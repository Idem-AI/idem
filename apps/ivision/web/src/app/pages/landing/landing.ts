import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';

/** L'accueil de l'édition communautaire : directement le studio (la page de présentation n'en fait pas partie). */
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
