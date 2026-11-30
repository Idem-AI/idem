import { Pipe, PipeTransform } from '@angular/core';

/**
 * Un prix en unités de solde (1 unité = 1 F en zone CFA) écrit en CRÉDITS : `6 925` → `277 crédits`.
 * La plateforme n'affiche que des crédits (plan du 29/11/2026) ; la devise reste réservée à l'achat de
 * crédits. 1 crédit = 25 unités, arrondi au crédit supérieur. Le nom `xaf` est gardé pour les gabarits.
 */
@Pipe({ name: 'xaf' })
export class XafPipe implements PipeTransform {
  transform(value: number | null | undefined): string {
    if (value === null || value === undefined || !Number.isFinite(value)) return '—';
    const credits = Math.ceil(Math.round(value) / 25);
    const en = typeof document !== 'undefined' && document.documentElement.lang.toLowerCase().startsWith('en');
    const word = en ? (credits === 1 ? 'credit' : 'credits') : credits > 1 ? 'crédits' : 'crédit';
    return `${credits.toLocaleString(en ? 'en-US' : 'fr-FR').replace(/\s/g, ' ')} ${word}`;
  }
}
