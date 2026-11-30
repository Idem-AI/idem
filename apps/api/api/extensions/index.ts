/**
 * LES EXTENSIONS DE L'API — édition communautaire : aucune.
 *
 * Une édition peut fournir ici des routes de plus (`mountExtensions`), des ports de plus pour le moteur graphique
 * (`graphicHostExtras`), un suivi des livrables mesurés (`onGenerationRecord`) et les en-têtes que ses routes reçoivent
 * du navigateur (`extensionCorsHeaders`), sans toucher au reste de l'API.
 */
import type { Express } from 'express';
import type { EngineHost, GenerationRecord } from '@idem/graphic-engine';

export function mountExtensions(_app: Express): void {}

export const extensionCorsHeaders: string[] = [];

export function graphicHostExtras(): Partial<EngineHost> {
  return {};
}

export function onGenerationRecord(_record: GenerationRecord): void {}
