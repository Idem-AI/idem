/**
 * LES DIRECTIONS ARTISTIQUES — le format d'une fiche (`./schema`) et la source des fiches (`./source`). L'agent de la
 * charte CHOISIT une fiche et une déclinaison par champ ; tout ce qui dépend d'une DA (jetons, prompts) se lit ici.
 */
import { directionsSync } from './source';
import type { DirectionNode, DirectionVariantField } from './schema';

export { DirectionNode, DirectionInfo, DIRECTIONS_ENGINE } from './schema';
export type { DirectionVariantField, LoadedDirections } from './schema';
export { directionsSync, directionCatalog, refreshDirections, resetDirections } from './source';

export function getDirection(id?: string | null): DirectionNode | undefined {
  return id ? directionsSync().get(String(id).trim()) : undefined;
}

/** Les DA que l'agent de la charte peut proposer (les fonds sombres obligatoires restent hors choix : surface claire). */
export function selectableDirections(): DirectionNode[] {
  return [...directionsSync().values()].filter((d) => d.selectable);
}

/** La déclinaison choisie d'un champ, ou la première (un identifiant inconnu ne casse jamais une charte). */
export function pickVariant<F extends DirectionVariantField>(d: DirectionNode, field: F, id?: string | null): DirectionNode['variants'][F][number] {
  const list = d.variants[field] as Array<{ id: string }>;
  return (list.find((v) => v.id === id) ?? list[0]) as DirectionNode['variants'][F][number];
}
