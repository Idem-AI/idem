/**
 * LE COMPOSITEUR DE FILMS COMMUNAUTAIRE — les scènes HTML d'un film dans l'édition communautaire.
 *
 * Chaque scène pose ses textes (titre, texte, chiffre, appel à l'action) et son premier média, à la charte de la
 * marque ; une courte chorégraphie GSAP les fait entrer. Aucun appel de modèle : la composition est déterministe. Deux
 * mises en page (empilée, centrée) : « une autre version » d'une scène passe de l'une à l'autre.
 *
 * Contrat d'une scène (rendu HyperFrames, `rendering/hyperframes/composition.ts`) : un HTML avec `{{text.<clé>}}`,
 * `{{media.<id>}}`, `{{logo}}`, et un script qui reçoit `tl` (timeline GSAP), `root` (la scène) et `D` (sa durée).
 * Pour brancher un autre compositeur, remplacez ce module par un module qui exporte la même surface.
 */
import type { CreativityLevel } from '../../creativity/levels';
import type { FilmCallContext } from '../agents';
import type { DemoSceneSpec } from '../demo/types';
import { demoStageHtml, demoStageScript } from '../demo/stage';

export type FilmFormatId = 'story' | 'square' | 'portrait' | 'landscape';

/** La disposition retenue pour une scène (gardée avec elle pour la rejouer). */
export interface SceneConfig {
  layout: string;
  animations: Record<string, string>;
  [key: string]: unknown;
}

export interface FilmCatalogInfo {
  version: string;
  theme: string;
  vars?: Record<string, string>;
}

export interface SceneMedia {
  id: string;
  kind: 'image' | 'video';
  focus?: Partial<Record<FilmFormatId, { x: number; y: number }>>;
  calm?: Partial<Record<FilmFormatId, { x: number; y: number; w: number; h: number; light?: boolean }>>;
  aspect?: number;
}

export interface CatalogScene {
  key: string;
  duration: number;
  texts: Record<string, string>;
  media: SceneMedia[];
  role?: string;
  energy?: number;
  beat?: unknown;
  spoken?: Array<{ text: string; t: number }>;
  /** Scène d'écran d'une démo d'app (`video/demo`) : posée dans le cadre par défaut de son appareil. */
  demo?: DemoSceneSpec;
}

export interface ComposeInput {
  scenes: CatalogScene[];
  film: { title: string; concept: string; style?: string; seed: string | number };
  brand: { name: string; hasLogo: boolean; hasDarkLogo?: boolean; line: string; direction?: string };
  formats: FilmFormatId[];
  level: CreativityLevel;
  call: FilmCallContext;
  allowDark?: boolean;
  memoryKey?: string;
}

export interface ComposedScene {
  key: string;
  html: string;
  script: string;
  config: SceneConfig;
}

export interface ComposedFilm {
  version: string;
  theme: string;
  vars: Record<string, string>;
  scenes: ComposedScene[];
  trace: { source: 'llm' | 'code'; tokens: { input: number; output: number }; ms: number; failure?: string; detail: string };
}

export interface RevisePoint {
  at: number;
  zone: { x: number; y: number; w: number; h: number };
  roles: string[];
  texts?: string[];
}

const VERSION = 'community-1';
const THEME = 'plain';
const LAYOUTS = ['stack', 'center'] as const;

const TITLE = /^(headline|title|heading|hook)$/i;
const FIGURE = /^(figure|stat|number|metric|price|offer|value)$/i;
const CTA = /^(cta|action|button)$/i;
const SMALL = /^(label|caption|unit|attribution)$/i;

function textHtml(key: string): string {
  if (TITLE.test(key)) return `<h1 data-in class="font-display font-bold leading-[1.05] text-ink text-[8cqmin]">{{text.${key}}}</h1>`;
  if (FIGURE.test(key)) return `<p data-in class="font-display font-bold leading-[1] tabular-nums text-brand-primary text-[12cqmin]">{{text.${key}}}</p>`;
  if (CTA.test(key)) return `<p data-in class="self-start rounded-full bg-brand-primary px-[4cqmin] py-[2cqmin] font-semibold text-on-brand text-[4cqmin]">{{text.${key}}}</p>`;
  if (SMALL.test(key)) return `<p data-in class="leading-[1.3] text-muted text-[3.2cqmin]">{{text.${key}}}</p>`;
  return `<p data-in class="leading-[1.4] text-ink text-[4.4cqmin]">{{text.${key}}}</p>`;
}

function sceneHtml(scene: CatalogScene, layout: string, brand: ComposeInput['brand']): string {
  const keys = Object.keys(scene.texts).filter((k) => scene.texts[k]?.trim());
  // L'ordre de lecture : titre, chiffre, texte, petites lignes, appel à l'action.
  const rank = (k: string) => (TITLE.test(k) ? 0 : FIGURE.test(k) ? 1 : SMALL.test(k) ? 3 : CTA.test(k) ? 4 : 2);
  const texts = keys.sort((a, b) => rank(a) - rank(b)).map(textHtml).join('');
  const media = scene.media[0];
  const mediaHtml = media
    ? media.kind === 'video'
      ? `<video data-in src="{{media.${media.id}}}" muted playsinline class="min-h-0 w-full flex-1 rounded-[2cqmin] object-cover"></video>`
      : `<img data-in src="{{media.${media.id}}}" alt="" class="min-h-0 w-full flex-1 rounded-[2cqmin] object-cover">`
    : '';
  const logo = brand.hasLogo ? '<img data-in src="{{logo}}" alt="" class="h-[7cqmin] w-auto self-start object-contain">' : '';
  const align = layout === 'center' ? 'items-center justify-center text-center' : 'justify-end';
  return `<div class="flex h-full w-full flex-col gap-[3cqmin] bg-ground p-[8cqmin] ${align}">${logo}${mediaHtml}<div class="flex flex-col gap-[2cqmin] ${layout === 'center' ? 'items-center' : ''}">${texts}</div></div>`;
}

/** L'entrée de la scène : les éléments arrivent l'un après l'autre ; la sortie est un léger fondu. */
function sceneScript(layout: string): string {
  const from = layout === 'center' ? '{ opacity: 0, scale: 0.96 }' : '{ opacity: 0, y: 24 }';
  return `var items = root.querySelectorAll('[data-in]');
tl.from(items, Object.assign(${from}, { duration: 0.6, stagger: 0.12, ease: 'power2.out' }), 0.1);
if (D > 1.2) tl.to(root.firstElementChild, { opacity: 0, duration: 0.3, ease: 'power1.in' }, D - 0.3);`;
}

function assemble(scenes: CatalogScene[], brand: ComposeInput['brand'], configs: SceneConfig[]): ComposedScene[] {
  return scenes.map((scene, i) => {
    if (scene.demo) return { key: scene.key, html: demoStageHtml(scene.demo), script: demoStageScript(scene.demo), config: { layout: 'demo.stage', animations: {} } };
    const layout = LAYOUTS.includes(configs[i]?.layout as (typeof LAYOUTS)[number]) ? (configs[i].layout as string) : LAYOUTS[0];
    return { key: scene.key, html: sceneHtml(scene, layout, brand), script: sceneScript(layout), config: { layout, animations: {} } };
  });
}

export async function composeFilmFromCatalog(input: ComposeInput): Promise<ComposedFilm> {
  const t0 = Date.now();
  // Une scène sur deux centrée quand elle n'a pas de média : le film ne se répète pas.
  const configs = input.scenes.map((s, i): SceneConfig => ({ layout: !s.media.length && i % 2 === 1 ? 'center' : 'stack', animations: {} }));
  const scenes = assemble(input.scenes, input.brand, configs);
  return { version: VERSION, theme: THEME, vars: {}, scenes, trace: { source: 'code', tokens: { input: 0, output: 0 }, ms: Date.now() - t0, detail: `${scenes.length} scène(s)` } };
}

export async function reassembleFilm(input: Pick<ComposeInput, 'scenes' | 'brand' | 'formats'>, _themeId: string, configs: SceneConfig[]): Promise<ComposedScene[]> {
  return assemble(input.scenes, input.brand, configs);
}

/** L'autre mise en page de la scène, si elle n'a pas encore été essayée. */
export async function nextSceneConfig(_input: Pick<ComposeInput, 'scenes' | 'brand' | 'formats' | 'film'>, _index: number, tried: SceneConfig[]): Promise<SceneConfig | null> {
  const used = new Set(tried.map((t) => t.layout));
  const layout = LAYOUTS.find((l) => !used.has(l));
  return layout ? { layout, animations: {} } : null;
}

/** Une retouche écrite : l'autre mise en page (aucun modèle dans l'édition communautaire). */
export async function reviseSceneConfig(_input: ComposeInput, _index: number, _themeId: string, current: SceneConfig, _instruction: string, _point?: RevisePoint): Promise<{ config: SceneConfig; trace: ComposedFilm['trace'] }> {
  const layout = current.layout === 'center' ? 'stack' : 'center';
  return { config: { layout, animations: {} }, trace: { source: 'code', tokens: { input: 0, output: 0 }, ms: 0, detail: `mise en page ${layout}` } };
}

/** Les durées du film, gardées telles quelles. */
export function shapeCadence<T extends { duration: number; role?: string; texts: Record<string, string> }>(scenes: T[], _total: number): T[] {
  return scenes;
}

/** Aucun runtime embarqué : les scripts de scène sont du GSAP ordinaire. */
export const CATALOG_RUNTIME = '';
export const isCatalogScript = (_script?: string): boolean => false;

export async function videoCatalog(): Promise<{ version: string; source: string; nodes: Map<string, unknown>; rejected: unknown[] }> {
  return { version: VERSION, source: 'builtin', nodes: new Map(), rejected: [] };
}
export const refreshVideoCatalog = videoCatalog;
export function resetVideoCatalog(): void {}
