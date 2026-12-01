import type { Express } from 'express';
import type { EngineHost, GenerationRecord } from '@idem/graphic-engine';

export function mountExtensions(_app: Express): void {}

export const extensionCorsHeaders: string[] = [];

export function graphicHostExtras(): Partial<EngineHost> {
  return {};
}

export function onGenerationRecord(_record: GenerationRecord): void {}
