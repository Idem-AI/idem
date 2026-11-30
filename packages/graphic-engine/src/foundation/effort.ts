/**
 * LE BUDGET D'AGENTS PAR CRAN — combien de tâches du moteur sont déléguées à l'IA (hors mise en page, qui revient au
 * compositeur, `composer-api.ts`).
 *
 *   explore        quatre pistes d'idée écrites par un agent, puis une retenue par le code (Ultra seulement)
 *   judge          le juge visuel à questions fermées (un appel de vision par composition mesurée)
 */
import type { CreativityLevel } from '../contracts/common';

export interface LevelEffort {
  explore: boolean;
  judge: boolean;
}

/** Ni exploration de pistes ni juge visuel, à aucun cran (le cran règle la mise en page, pas le nombre d’appels). */
export const EFFORT: Record<CreativityLevel, LevelEffort> = {
  low: { explore: false, judge: false },
  medium: { explore: false, judge: false },
  high: { explore: false, judge: false },
  ultra: { explore: false, judge: false },
};

export const effortFor = (level: CreativityLevel): LevelEffort => EFFORT[level] ?? EFFORT.medium;
