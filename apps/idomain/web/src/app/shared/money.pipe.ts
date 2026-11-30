import { Pipe, PipeTransform } from '@angular/core';

/**
 * Pages publiques d'iDomain (accueil, tarifs, recherche avant connexion) : le prix en francs d'abord (`6 925 F`).
 * Dans le compte, les prix s'écrivent en crédits (`xaf`).
 */
@Pipe({ name: 'money' })
export class MoneyPipe implements PipeTransform {
  transform(value: number | null | undefined): string {
    if (value === null || value === undefined || !Number.isFinite(value)) return '—';
    const en = typeof document !== 'undefined' && document.documentElement.lang.toLowerCase().startsWith('en');
    return `${Math.round(value).toLocaleString(en ? 'en-US' : 'fr-FR').replace(/\s/g, ' ')} F`;
  }
}
