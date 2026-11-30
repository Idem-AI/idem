/**
 * LE RÉALISATEUR D'UNE DÉMO D'APP — de l'application à un storyboard prêt pour le pipeline ordinaire du moteur.
 *
 *   session isolée → connexion (compte de démo, par le code) → cartes des pages → scénario (UN appel)
 *   → captures scène par scène → minutage → storyboard : écran d'ouverture, puis pour chaque fonction une carte d'étape
 *     (scène ordinaire du compositeur) et son écran (scène `demo`), enfin la carte de fin (signature de la marque).
 *
 * Le pipeline (`createVideo`) reprend ensuite le film comme les autres : voix, musique, sons, assemblage par le
 * compositeur (les scènes d'écran dans leur cadre), contrôle, rendu. Le storyboard ordinaire (et son appel) est sauté.
 * Le compte de démo n'est demandé à l'hôte qu'au moment de la connexion, puis oublié ; la session est toujours fermée.
 */
import logger from '../../runtime/logger';
import type { FilmCallContext, ModelRun } from '../agents';
import type { MediaStorage } from '../assets/media';
import type { VideoMediaAsset } from '../contracts/model';
import type { Storyboard, StoryboardScene } from '../director/storyboard.agent';
import { demoMediaIds } from './stage';
import { closeDemoSession, exploreApp, loginWithDemoAccount, openDemoSession, recordScenes, type DemoSession } from './recorder';
import { writeDemoScript } from './script.agent';
import { CARD_SEC, END_SEC, fitDemoScenes } from './timing';
import type { DemoCapture, DemoLogin, DemoSceneSpec, DemoScript, DemoTarget } from './types';

export interface DemoFilmInput {
  target: DemoTarget;
  goal: string;
  language: string;
  durationSec: number;
  brand: { name: string; line: string };
  plan?: string;
  storage: MediaStorage;
  folder: string;
  call: FilmCallContext;
  /** Le compte de démo, résolu par l'hôte au moment de la connexion (usage unique) ; absent : pages publiques. */
  resolveLogin?: () => Promise<DemoLogin | null>;
  onProgress?: (stage: 'capturing' | 'scripting', data?: Record<string, unknown>) => void;
}

export interface DemoFilm {
  storyboard: Storyboard;
  assets: VideoMediaAsset[];
  /** La scène d'écran de chaque scène du storyboard (par rang), absente pour une carte. */
  specs: Array<DemoSceneSpec | undefined>;
  script: DemoScript;
  capture: DemoCapture;
  run: ModelRun;
}

export class DemoFilmError extends Error {}

const say = (language: string, fr: string, en: string) => (language.startsWith('en') ? en : fr);

/** Le film d'une démo : storyboard, médias, scènes d'écran. Lève `DemoFilmError` quand rien n'est filmable. */
export async function runDemoFilm(input: DemoFilmInput): Promise<DemoFilm> {
  let session: DemoSession | undefined;
  try {
    input.onProgress?.('capturing', { url: input.target.url });
    session = await openDemoSession(input.target.url, input.target.device);
    let login: DemoCapture['login'];
    if (input.resolveLogin) {
      const account = await input.resolveLogin();
      if (account) {
        login = await loginWithDemoAccount(session, account).catch(() => 'failed' as const);
        // Le compte n'est plus utile : ses champs sont vidés de l'objet (le GC fait le reste).
        account.password = '';
        account.username = '';
        logger.info('video.demo_login', { event: 'video.demo_login', result: login });
      }
    }
    const maps = await exploreApp(session);
    if (!maps[0]?.elements.length && !maps[0]?.height) throw new DemoFilmError('demo_nothing_to_film');
    input.onProgress?.('scripting', { pages: maps.length });
    const { script, run } = await writeDemoScript(input.call, { goal: input.goal, brand: input.brand, language: input.language, durationSec: input.durationSec, device: input.target.device, maps, ...(input.plan ? { plan: input.plan } : {}) });
    if (!script) throw new DemoFilmError(run.failure === 'no_model' ? 'model_unavailable' : 'demo_script_failed');
    input.onProgress?.('capturing', { scenes: script.scenes.length });
    const { capture, media } = await recordScenes(session, script, maps, { storage: input.storage, folder: input.folder, onScene: (done, total) => input.onProgress?.('capturing', { done, total }) });
    capture.login = login;
    const ok = script.scenes.map((s) => capture.scenes.find((c) => c.id === s.id)).filter((c): c is DemoCapture['scenes'][number] => !!c && c.ok);
    if (!ok.length) throw new DemoFilmError(capture.stopped || 'demo_capture_failed');
    const kept = script.scenes.filter((s) => ok.some((c) => c.id === s.id));
    const timed = fitDemoScenes(ok.map((c) => c.spec), kept.length - 1, input.durationSec);
    const assets: VideoMediaAsset[] = media.map((m) => ({ id: m.id, kind: 'image', url: m.url, origin: 'library', name: `app screen (${m.name})`, width: m.width, height: m.height, prep: { screen: true } }));
    const { storyboard, specs } = demoStoryboard(script, kept, timed, input);
    return { storyboard, assets, specs, script, capture, run };
  } finally {
    await closeDemoSession(session);
  }
}

/** Le storyboard : ouverture, puis carte + écran par fonction, enfin la signature. */
export function demoStoryboard(script: DemoScript, kept: DemoScript['scenes'], timed: Array<{ spec: DemoSceneSpec; duration: number }>, input: Pick<DemoFilmInput, 'language' | 'target' | 'brand'>): { storyboard: Storyboard; specs: Array<DemoSceneSpec | undefined> } {
  const scenes: StoryboardScene[] = [];
  const specs: Array<DemoSceneSpec | undefined> = [];
  let at = 0;
  const push = (s: Omit<StoryboardScene, 'start'>, spec?: DemoSceneSpec) => {
    scenes.push({ ...s, start: Math.round(at * 1000) / 1000 });
    specs.push(spec);
    at += s.duration;
  };
  kept.forEach((sc, i) => {
    const { spec, duration } = timed[i];
    if (i > 0) {
      push({ purpose: `step card: ${sc.card}`, visual: 'title card', motion: '', texts: { label: say(input.language, `Étape ${i + 1}`, `Step ${i + 1}`), headline: sc.card }, media: [], needs: [], role: 'statement', energy: 2, duration: CARD_SEC });
    }
    push({ purpose: `app screen: ${sc.card || 'opening'}`, visual: 'real screen capture of the app', motion: 'camera over the screen, cursor, typing', texts: {}, media: demoMediaIds(spec), needs: [], voice: i === 0 && script.intro ? `${script.intro} ${sc.line}`.trim() : sc.line, role: i === 0 ? 'hook' : 'feature', energy: 3, duration }, spec);
  });
  const domain = input.target.url.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  push({ purpose: 'brand close', visual: 'logo, tagline, address', motion: '', texts: { headline: script.outro.tagline || input.brand.name, cta: domain }, media: [], needs: [], ...(script.outro.line ? { voice: script.outro.line } : {}), role: 'signature', energy: 2, duration: END_SEC });
  return {
    storyboard: { title: script.title, concept: `${input.brand.name}: ${script.intro}`.slice(0, 300), bible: 'Real captures of the app, light ground, one window frame for the whole film.', scenes, fidelity: [], sound: 'subtle', music: 'calm' },
    specs,
  };
}
