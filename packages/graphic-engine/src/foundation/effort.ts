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
