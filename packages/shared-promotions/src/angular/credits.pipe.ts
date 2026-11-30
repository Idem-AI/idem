import { Pipe, PipeTransform } from '@angular/core';
import { balanceCredits, creditsOf, formatCredits } from '../format';

/**
 * Un PRIX en unités de solde écrit en crédits : `{{ 800 | credits }}` → « 32 crédits ». Arrondi au crédit supérieur.
 * La plateforme n'affiche que des crédits ; la devise est réservée à l'achat de crédits.
 */
@Pipe({ name: 'credits' })
export class CreditsPipe implements PipeTransform {
  transform(units: number | null | undefined, mode: 'price' | 'exact' = 'price', locale?: string): string {
    const value = Number(units ?? 0);
    // `exact` (relevé) : un mouvement qui ne tombe pas juste garde une décimale (« 0,4 crédit »).
    if (mode === 'exact' && value % 25 !== 0) {
      const credits = Math.round((value / 25) * 10) / 10;
      return `${credits.toLocaleString(locale?.startsWith('en') ? 'en-US' : 'fr-FR')} ${locale?.startsWith('en') ? 'credits' : 'crédit' + (Math.abs(credits) >= 2 ? 's' : '')}`;
    }
    return formatCredits(creditsOf(value), locale);
  }
}

/** Un SOLDE en unités écrit en crédits, arrondi au crédit inférieur (ce qu'on peut dépenser). */
@Pipe({ name: 'balanceCredits' })
export class BalanceCreditsPipe implements PipeTransform {
  transform(units: number | null | undefined, locale?: string): string {
    return formatCredits(balanceCredits(Number(units ?? 0)), locale);
  }
}
