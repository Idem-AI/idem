/**
 * LE MINUTAGE D'UNE DÉMO — les temps de chaque geste, posés par le code.
 *
 * Chaque geste a sa durée de base (montrer, cliquer, taper, défiler), avec des respirations pour LIRE l'écran ; la
 * saisie va 1,6 fois plus vite qu'à la main (assez pour qu'on lise encore). Les scènes d'écran sont ensuite mises à
 * l'échelle pour remplir la durée achetée, cartes et fin comprises ; la voix off les allongera encore si une phrase
 * est plus longue (`fitScenesToVoice`) : le temps gagné tombe à la fin de la scène, en tenue.
 */
import type { DemoSceneSpec } from './types';

export const CARD_SEC = 1.6;
export const END_SEC = 4.5;
const LEAD = 0.6;
const HOLD = 0.9;
/** La saisie, plus rapide qu'à la main. */
export const TYPING_SPEED = 1.6;

/** La durée de base d'un geste. */
function gestureSec(a: DemoSceneSpec['actions'][number]): number {
  if (a.kind === 'show') return 1.6;
  if (a.kind === 'scroll') return 1.6;
  if (a.kind === 'type') return Math.max(1.8, 0.9 + ((a.typing?.frames ?? 10) * 0.18) / TYPING_SPEED);
  return 1.9;
}

/** Les temps d'une scène d'écran (s, depuis son début) et sa durée. */
export function timeScene(spec: DemoSceneSpec, factor = 1): { spec: DemoSceneSpec; duration: number } {
  let t = LEAD * factor;
  const actions = spec.actions.map((a) => {
    const d = gestureSec(a) * factor;
    const placed = { ...a, at: Math.round(t * 1000) / 1000, duration: Math.round(d * 1000) / 1000 };
    t += d + 0.25 * factor;
    return placed;
  });
  return { spec: { ...spec, actions }, duration: Math.round((t + HOLD * factor) * 1000) / 1000 };
}

/**
 * Les scènes d'écran mises à l'échelle pour que le film tienne dans `totalSec` (cartes et fin comptées), sans aller
 * sous 0,8 ni au-delà de 1,8 fois leur durée de base.
 */
export function fitDemoScenes(specs: DemoSceneSpec[], cards: number, totalSec: number): Array<{ spec: DemoSceneSpec; duration: number }> {
  const base = specs.map((s) => timeScene(s));
  const fixed = cards * CARD_SEC + END_SEC;
  const sum = base.reduce((n, b) => n + b.duration, 0);
  const factor = Math.max(0.8, Math.min(1.8, (totalSec - fixed) / Math.max(1, sum)));
  const timed = specs.map((s) => timeScene(s, factor));
  // Peu de scènes pour la durée achetée : les gestes ne s'étirent pas au-delà de 1,8 (ils traîneraient) — le temps
  // qui reste devient une tenue de lecture à la fin de chaque écran, et le film dure exactement ce qui a été acheté.
  const left = totalSec - fixed - timed.reduce((n, t) => n + t.duration, 0);
  if (left <= 0 || !timed.length) return timed;
  return timed.map((t) => ({ ...t, duration: Math.round((t.duration + left / timed.length) * 1000) / 1000 }));
}
