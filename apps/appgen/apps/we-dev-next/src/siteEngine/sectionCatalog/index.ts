/**
 * LES COMPOSITIONS DE SECTIONS — édition communautaire : aucune composition prête. Chaque section, l'en-tête et le pied
 * de page sont écrits par l'auteur de code (`authoring.ts`) puis vérifiés (montage avec les données du site).
 *
 * Une édition hébergée peut remplacer ce module par des compositions prêtes (même surface) : les sections dont la
 * composition est connue sont alors assemblées par le code à partir de textes rédigés en un appel par page, et la
 * retouche « une autre mise en page » passe par `restyleSection`.
 */
import type { ReviewContext, ReviewTarget } from '../authoring.js';
import type { FactCheck } from '../factGuard.js';
import type { ManifestPage, ManifestSection, SiteManifest } from '../manifest.js';
import type { ModelCaller } from '../modelCaller.js';
import type { MapComponent, SiteMap } from '../siteMap.js';

export type SectionContent = Record<string, unknown>;

export interface ActionValue {
  label: string;
  target?: string;
}

export interface KindNode {
  id: string;
  layout: string;
  doc: { title: string; summary: string };
  fields: Record<string, unknown>;
}

export interface ShellNode {
  id: string;
  directions?: string[];
}

export interface CatalogDirection {
  id: string;
  neighbors: string[];
  name?: { fr?: string; en?: string };
  radius?: number;
  typeRatio?: number;
  density?: 'airy' | 'balanced' | 'dense';
}

export interface LoadedSectionCatalog {
  version: string;
  source: 'none';
  kinds: Map<string, KindNode>;
  sections: Array<{ id: string; directions?: string[] }>;
  headers: ShellNode[];
  footers: ShellNode[];
  styles: ShellNode[];
  rejected: Array<{ id: string; reason: string }>;
  directions: Map<string, CatalogDirection>;
}

const EMPTY: LoadedSectionCatalog = { version: 'community-1', source: 'none', kinds: new Map(), sections: [], headers: [], footers: [], styles: [], rejected: [], directions: new Map() };

export async function sectionCatalog(): Promise<LoadedSectionCatalog> {
  return EMPTY;
}

export function catalogDirection(_id?: string | null): CatalogDirection | undefined {
  return undefined;
}

/** Une graine stable tirée d'un texte (variété reproductible). */
export function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function inDirection<T extends { directions?: string[] }>(_catalog: LoadedSectionCatalog, list: T[], _direction?: string): T[] {
  return list;
}

export interface Composed {
  code: string;
  variant: string;
  fixes: string[];
}

export async function composeSection(_o: {
  catalog: LoadedSectionCatalog;
  review: ReviewContext;
  target: ReviewTarget;
  component: string;
  id: string;
  layout: string;
  opening: boolean;
  content: SectionContent;
  mediaKeys: string[];
  resolveHref: (action: ActionValue) => string | null;
  used: Map<string, number>;
  seed: number;
  label: string;
  direction?: string;
  level?: string;
}): Promise<Composed | null> {
  return null;
}

export async function composeShell(_all: ShellNode[], _review: ReviewContext, _target: ReviewTarget, _seed: number, _label: string, _level?: string, _styles: ShellNode[] = []): Promise<Composed | null> {
  return null;
}

export interface CopyTask {
  section: ManifestSection;
  kind: KindNode;
  visuals: number;
  source?: string;
}

export interface CopyResult {
  sections: Record<string, SectionContent>;
  removed: string[];
  providerDown: boolean;
}

export interface PageCopy {
  section(id: string): Promise<SectionContent | undefined>;
  done: Promise<CopyResult>;
}

/** Aucune composition : aucun texte à rédiger à part (l'auteur de code écrit la section avec ses textes). */
export function startPageCopy(_input: { caller: ModelCaller; label: string; language: string; manifest: SiteManifest; page: ManifestPage; tasks: CopyTask[]; factsText: string; request: string; check: FactCheck; targets: string[] }): PageCopy {
  return { section: async () => undefined, done: Promise.resolve({ sections: {}, removed: [], providerDown: false }) };
}

/** Les gammes de la jauge de créativité, de la plus sobre à la plus riche. */
export const TIERS = ['low', 'medium', 'high', 'ultra'] as const;
export type Tier = (typeof TIERS)[number];
export function tierOf(level?: string): Tier {
  const l = String(level ?? '').toLowerCase();
  return (TIERS as readonly string[]).includes(l) ? (l as Tier) : 'medium';
}

/**
 * LES CARTES ÉCRITES À LA MAIN. Une boîte qui a les coins d'une carte, du rembourrage et une bordure ou un fond reçoit
 * `ds-card` (le geste du projet : soulèvement, bordure de marque, ombre…) ; une tuile d'image (`relative
 * overflow-hidden rounded-card`) reçoit `ds-tile` (zoom de la photo). Jamais un cadre de média, un calque posé sur une
 * image, un bandeau plein (`bg-primary`) ni une mosaïque.
 */
export function markSurface(cls: string): string {
  const tokens = cls.split(/\s+/).filter(Boolean);
  if (!tokens.includes('rounded-card') || tokens.includes('ds-card') || tokens.includes('ds-tile')) return cls;
  const bare = tokens.map((t) => t.replace(/^(?:[a-z0-9-]+:)+/, ''));
  const has = (test: string | RegExp) => bare.some((t) => (typeof test === 'string' ? t === test : test.test(t)));
  if (has('absolute') || has('sticky') || has('fixed') || has(/^aspect-/) || has(/^bg-(primary|foreground|background|border)(\/\d+)?$/) || has('shadow-xl')) return cls;
  const padded = has(/^p[xy]?-\d/);
  const overflow = has('overflow-hidden');
  if (padded && !overflow && (has('border') || has('bg-card') || has(/^bg-(muted|secondary|accent)(\/\d+)?$/))) return `${cls} ds-card`;
  if (overflow && !padded && has('relative') && !has('grid') && !has('flex')) return `${cls} ds-tile`;
  return cls;
}

/** Les cartes d'un code déjà écrit : chaque `className="…"` est examiné. */
export function markSurfaces(code: string): string {
  return code.replace(/className="([^"]*)"/g, (_m, cls: string) => `className="${markSurface(cls.replace(/\s+/g, ' ').trim())}"`);
}

export interface RestyleInput {
  caller: ModelCaller;
  catalog: LoadedSectionCatalog;
  request: string;
  change: string;
  layout?: string;
  component: MapComponent;
  map: SiteMap;
  files: Record<string, string>;
  review: ReviewContext;
  language: string;
  fr: boolean;
}

/** Aucune composition prête : l'appelant retouche le code directement. */
export async function restyleSection(_input: RestyleInput): Promise<{ code: string; variant: string; reply: string } | null> {
  return null;
}
