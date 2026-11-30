/**
 * LE FORMAT D'UNE DIRECTION ARTISTIQUE — la fiche que l'agent de la charte CHOISIT (une fiche, une déclinaison par
 * champ) ; une DA n'est jamais écrite par un modèle. Les fiches elles-mêmes viennent de `./source`.
 */
import { z } from 'zod';
import { STYLE_DATA } from '../design-system/tokens/styles.data';

export const DIRECTIONS_ENGINE = '1.0.0';

const Txt = (max: number) => z.string().min(1).max(max);
const Bi = (max: number) => z.object({ fr: Txt(max), en: Txt(max) });
const Mood = z.enum(['sober', 'editorial', 'bold', 'warm', 'playful', 'tech', 'luxury', 'organic', 'institutional', 'vibrant']);
const Density = z.enum(['airy', 'balanced', 'dense']);
const Id = z.string().regex(/^[a-z][a-z0-9-]{1,39}$/);
const VariantId = z.string().regex(/^[a-z][a-z0-9-]{0,15}$/);
const Variants = <T extends z.ZodRawShape>(shape: T) => z.array(z.object({ id: VariantId, ...shape })).min(2).max(8);

export const DirectionNode = z.object({
  id: Id,
  version: z.number().int().min(1).default(1),
  kind: z.literal('direction'),
  medium: z.literal('direction'),
  doc: z.object({ title: Txt(80), summary: Txt(320) }),
  name: Bi(60),
  essence: Bi(240),
  fitsBrands: Bi(320),
  surface: z.enum(['light', 'dark', 'either']),
  radius: z.number().min(0).max(64),
  typeRatio: z.number().min(1.2).max(1.7),
  selectable: z.boolean(),
  tags: z.object({ mood: z.array(Mood).min(1).max(5), density: Density, energy: z.number().int().min(1).max(5), imagery: z.string().max(20).optional() }),
  neighbors: z.array(Id).min(1).max(6),
  rules: z.object({ layout: Txt(800), color: Txt(800), typography: Txt(800), devices: Txt(800), imagery: Txt(800) }),
  image: z.object({
    modifier: Txt(600),
    negative: Txt(400),
    /**
     * LES TRAITEMENTS LOCAUX d'une photo de banque (24/11/2026), appliqués par le code sans aucun modèle, à COULEURS
     * NATURELLES (aucune teinte, aucune recoloration) : grain d'impression, contraste, ombres relevées, netteté,
     * vignetage léger, préférence pour le détourage. Une image générée les reçoit dans sa consigne, pas après coup.
     */
    local: z
      .object({
        grain: z.number().min(0).max(0.12).optional(),
        contrast: z.number().min(-0.2).max(0.2).optional(),
        lift: z.number().min(0).max(0.15).optional(),
        sharpen: z.number().min(0).max(1).optional(),
        vignette: z.number().min(0).max(0.3).optional(),
        cutout: z.enum(['prefer', 'never']).optional(),
      })
      .optional(),
  }),
  bans: z.array(Txt(200)).min(1).max(8),
  engine: z.object({
    strategies: z.array(z.string().max(30)).min(1),
    moods: z.array(z.string().max(30)).min(1),
    tensions: z.array(z.string().max(30)).min(1),
    densities: z.array(Density).min(1),
    accents: z.array(z.string().max(30)).min(1),
    pairings: z.array(Txt(80)).min(1),
  }),
  variants: z.object({
    tagline: Variants({ text: Txt(120) }),
    keywords: Variants({ items: z.array(Txt(60)).min(3).max(10) }),
    grid: Variants({ text: Txt(300), density: Density }),
    whitespace: Variants({ text: Txt(300) }),
    signatureMove: Variants({ text: Txt(300) }),
    recipes: Variants({ items: z.array(z.object({ name: Txt(60), use: Txt(40), zones: Txt(400) })).min(1).max(4) }),
    color: Variants({ distribution: Txt(40), application: Txt(300), contrast: Txt(120) }),
    typography: Variants({ scaleContrast: Txt(200), caseAndTracking: Txt(200), treatment: Txt(200) }),
    imagery: Variants({ medium: z.enum(['photography', 'illustration', 'render-3d', 'collage', 'abstract', 'mixed']), treatment: Txt(300), lighting: Txt(200), framing: Txt(200) }),
    graphicDevices: Variants({ items: z.array(Txt(120)).min(2).max(6) }),
  }),
  dos: z.array(Txt(200)).min(3).max(10),
  donts: z.array(Txt(200)).min(3).max(10),
  inspirations: z.array(z.object({ title: Txt(160), author: Txt(160), year: z.number().int().optional(), note: Txt(300), url: z.string().url().max(400).optional() })).min(5),
  authors: z.array(z.string().max(60)).max(10).optional(),
});
export type DirectionNode = z.infer<typeof DirectionNode>;
export type DirectionVariantField = keyof DirectionNode['variants'];

/** La version légère d'une DA, portée par chaque manifeste de gabarits (images, vidéos, iCode). */
export const DirectionInfo = z.object({
  id: Id,
  name: Bi(60).optional(),
  surface: z.enum(['light', 'dark', 'either']).optional(),
  selectable: z.boolean().optional(),
  radius: z.number().optional(),
  typeRatio: z.number().optional(),
  neighbors: z.array(Id).max(6).default([]),
  tags: z.object({ mood: z.array(z.string().max(24)).max(8).default([]), density: Density.optional(), energy: z.number().optional() }).partial().optional(),
});
export type DirectionInfo = z.infer<typeof DirectionInfo>;

export interface LoadedDirections {
  version: string;
  source: 'dir' | 'url' | 'cache' | 'snapshot' | 'empty';
  nodes: Map<string, DirectionNode>;
  rejected: Array<{ id: string; reason: string }>;
}

export function build(raw: unknown[], meta: { version: string; source: LoadedDirections['source'] }): LoadedDirections {
  const nodes = new Map<string, DirectionNode>();
  const rejected: LoadedDirections['rejected'] = [];
  for (const r of raw) {
    const parsed = DirectionNode.safeParse(r);
    const id = String((r as { id?: unknown })?.id ?? '?');
    if (!parsed.success) rejected.push({ id, reason: parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join(' ; ').slice(0, 300) });
    else if (nodes.has(id)) rejected.push({ id, reason: 'identifiant en double' });
    else nodes.set(id, parsed.data);
  }
  // Une voisine inconnue est retirée (la fiche reste servie).
  for (const n of nodes.values()) n.neighbors = n.neighbors.filter((x) => nodes.has(x));
  return { version: meta.version, source: meta.source, nodes, rejected };
}

/** Les données du moteur (`STYLE_DATA`) tirées des fiches : plus de table recopiée à tenir en accord. */
export function applyToStyleData(loaded: LoadedDirections): void {
  for (const d of loaded.nodes.values()) {
    STYLE_DATA[d.id] = {
      id: d.id,
      name: d.name.en,
      surface: d.surface,
      radius: d.radius,
      typeRatio: d.typeRatio,
      selectable: d.selectable,
      strategies: d.engine.strategies as never,
      moods: d.engine.moods as never,
      tensions: d.engine.tensions as never,
      densities: d.engine.densities,
      accents: d.engine.accents as never,
      pairings: d.engine.pairings,
    };
  }
}

