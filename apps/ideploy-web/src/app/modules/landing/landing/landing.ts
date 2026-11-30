import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';

/** L'accueil de l'édition communautaire : directement la console (qui demande la connexion). */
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
