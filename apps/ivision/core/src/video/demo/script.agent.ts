/**
 * LE SCÉNARISTE D'UNE DÉMO D'APP — UN appel de modèle par film.
 *
 * Il lit l'objectif de la démo, la marque en une ligne et les CARTES des pages visitées (éléments actionnables
 * numérotés, sans image), et écrit : le titre du film, la phrase d'ouverture, 3 à 7 scènes (page, gestes par
 * numéro de la carte, titre de la carte d'étape, phrase de voix off avec sa transition) et la conclusion.
 * Pas de raisonnement, sortie structurée stricte et courte : quelques centaines de jetons. Aucune coordonnée, aucun HTML.
 *
 * Il ne voit JAMAIS un compte de démo ni l'étape de connexion : les cartes sont relevées après celle-ci. Tout ce qu'il
 * rend est revérifié par le code (pages connues, numéros de la carte, gestes permis).
 */
import { callFilmModel, FilmCallContext, ModelRun } from '../agents';
import { pageMapText, PageMap } from './recorder';
import { DEMO_LIMITS, type DemoActionKind, type DemoDevice, type DemoScript } from './types';

export interface ScriptInput {
  goal: string;
  brand: { name: string; line: string };
  language: string;
  durationSec: number;
  device: DemoDevice;
  maps: PageMap[];
  /** Le plan déjà écrit au calendrier (voix, temps forts) : le scénariste s'y tient. */
  plan?: string;
}

/** Le nombre de scènes d'écran d'une durée : une scène par ~10 s, carte comprise, entre 3 et 7. */
export const demoSceneCount = (durationSec: number): number => Math.max(DEMO_LIMITS.minScenes, Math.min(DEMO_LIMITS.scenes - 1, Math.round((durationSec - 8) / 10)));

const ACTIONS: DemoActionKind[] = ['show', 'click', 'type', 'scroll'];

const schema = (count: number) => ({
  type: 'object',
  additionalProperties: false,
  required: ['title', 'intro', 'scenes', 'outro'],
  properties: {
    title: { type: 'string' },
    intro: { type: 'string' },
    scenes: {
      type: 'array',
      minItems: Math.min(3, count),
      maxItems: count,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['page', 'card', 'line', 'actions'],
        properties: {
          page: { type: 'string' },
          card: { type: 'string' },
          line: { type: 'string' },
          actions: {
            type: 'array',
            minItems: 1,
            maxItems: 4,
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['kind', 'ref', 'label', 'text'],
              properties: { kind: { type: 'string', enum: ACTIONS }, ref: { type: ['integer', 'null'] }, label: { type: 'string' }, text: { type: 'string' } },
            },
          },
        },
      },
    },
    outro: { type: 'object', additionalProperties: false, required: ['line', 'tagline'], properties: { line: { type: 'string' }, tagline: { type: 'string' } } },
  },
});

export function scriptSystem(count: number): string {
  return `You script a short PRESENTATION FILM of a software or mobile app, made from real screen captures: the camera moves over each screen, a cursor clicks, text gets typed, a title card introduces each feature. You receive the goal, the brand, and the MAP of each visited page (PAGE id, path, numbered elements one can act on, with their position).
Write, in the film language:
- "title": the film title (max 6 words);
- "intro": the opening voice line said over the first screen (what the app is and for whom, max 20 words);
- "scenes": ${count} scenes, each one FEATURE shown on ONE page: "page" (a PAGE id from the maps), "card" (the title card before it, 2 to 5 words, no final period), "line" (the voice line, max 22 words, starting with a natural transition from the previous scene such as "Next, to…", "Then…", "And to…", saying simply what is happening on screen), "actions" (1 to 4 gestures on that page, in order): "show" (ref null, or the ref of the area to look at), "click" (ref of the element), "type" (ref of a field and "text": short FICTIONAL demo data, never a real person, an email of a real person, a password or payment data), "scroll" (ref of an element further down);
- "outro": "line" (the closing voice line, max 18 words) and "tagline" (max 7 words, for the end card).
The first scene is on P1. Use only refs that exist on that page's map, copy the label exactly. Never log in, sign up, log out, pay, delete, invite, send or submit anything. Answer JSON only.`;
}

export function scriptUser(input: ScriptInput, count: number): string {
  return [
    `FILM LANGUAGE: ${input.language}`,
    `GOAL: ${input.goal.slice(0, 500)}`,
    `BRAND: ${input.brand.name} — ${input.brand.line.slice(0, 160)}`,
    `DEVICE: ${input.device} · ${count} scenes · film ${input.durationSec}s`,
    input.plan ? `PLAN ALREADY WRITTEN (follow it): ${input.plan.slice(0, 600)}` : '',
    '',
    ...input.maps.map((m) => pageMapText(m, { width: input.device === 'mobile' ? 390 : 1440 })),
  ]
    .filter((l) => l !== '')
    .join('\n');
}

/** Le scénario rendu par le modèle, revérifié par le code. `null` : rien d'utilisable. */
export function parseDemoScript(raw: string, maps: PageMap[], count: number): DemoScript | null {
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(raw.replace(/^[^{]*/, '').replace(/[^}]*$/, ''));
  } catch {
    return null;
  }
  const str = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const byId = new Map(maps.map((m) => [m.id, m]));
  const scenes: DemoScript['scenes'] = [];
  for (const raw of Array.isArray(data.scenes) ? data.scenes.slice(0, count) : []) {
    const s = raw as Record<string, unknown>;
    const map = byId.get(str(s.page, 8)) ?? (scenes.length === 0 ? maps[0] : undefined);
    if (!map) continue;
    const refs = new Set(map.elements.map((e) => e.ref));
    const actions = (Array.isArray(s.actions) ? s.actions : [])
      .map((a) => a as Record<string, unknown>)
      .filter((a) => ACTIONS.includes(a.kind as DemoActionKind))
      .map((a) => ({ kind: a.kind as DemoActionKind, ref: typeof a.ref === 'number' && refs.has(a.ref) ? a.ref : null, label: str(a.label, 50), ...(a.kind === 'type' ? { text: str(a.text, 60) } : {}) }))
      .filter((a) => a.kind === 'show' || a.ref !== null)
      .filter((a) => a.kind !== 'type' || (a.text && map.elements.find((e) => e.ref === a.ref)?.kind === 'field'))
      .slice(0, 4);
    const line = str(s.line, 200);
    if (!line) continue;
    scenes.push({ id: `d${scenes.length + 1}`, page: map.id, card: str(s.card, 48).replace(/[.!]+$/, ''), line, actions: actions.length ? actions : [{ kind: 'show', ref: null, label: '' }] });
  }
  if (scenes.length < Math.min(DEMO_LIMITS.minScenes, maps.length ? DEMO_LIMITS.minScenes : 1)) return null;
  const outro = (data.outro ?? {}) as Record<string, unknown>;
  return { title: str(data.title, 60) || 'Demo', intro: str(data.intro, 200), scenes, outro: { line: str(outro.line, 180), tagline: str(outro.tagline, 60) } };
}

/** Le scénario du film (un appel). */
export async function writeDemoScript(ctx: FilmCallContext, input: ScriptInput): Promise<{ script: DemoScript | null; run: ModelRun }> {
  const count = demoSceneCount(input.durationSec);
  const run = await callFilmModel(ctx, 'video.planner', scriptSystem(count), scriptUser(input, count), (raw) => parseDemoScript(raw, input.maps, count) !== null, { schema: { name: 'app_demo_script', schema: schema(count) }, reasoning: false, temperature: 0.4 });
  return { script: run.raw ? parseDemoScript(run.raw, input.maps, count) : null, run };
}
