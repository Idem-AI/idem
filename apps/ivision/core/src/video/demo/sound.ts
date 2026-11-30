/**
 * LES SONS D'UNE DÉMO D'APP — de vrais enregistrements (CC0, `assets/demo-sfx`), posés sur les gestes du runtime :
 * un clic de souris à chaque clic (au moment où le curseur appuie), le clavier d'un portable pendant chaque saisie,
 * un souffle très doux sous chaque carte d'étape. Niveaux bas, fixés ici : un détail qui se sent, jamais un effet.
 *
 * Ils passent par le bus des bruitages du mixage (`mixAudio`, `ambience`) avec leur propre niveau ; la voix les
 * efface comme les autres effets. Les temps reprennent ceux du runtime `__demo` (`demo/runtime.ts`).
 */
import fs from 'fs';
import path from 'path';
import type { VideoFilm } from '../contracts/model';

const DIR = path.resolve(__dirname, '../../../assets/demo-sfx');
const file = (name: string): string | undefined => {
  const f = path.join(DIR, name);
  return fs.existsSync(f) ? f : undefined;
};

/** Niveaux (dB) sur le bus des bruitages : un clic net mais discret, un clavier en fond, un souffle à peine. */
export const DEMO_SOUND_DB = { click: -15, typing: -18, card: -24 } as const;

export interface DemoBed {
  file: string;
  at: number;
  duration: number;
  db: number;
}

/** Les sons de la démo, datés sur le film. Vide pour un film sans scène d'écran. */
export function demoBeds(film: VideoFilm): DemoBed[] {
  if (!film.scenes.some((s) => s.demo)) return [];
  const click = file('mouseclick.wav');
  const typing = file('typing.wav');
  const swish = file('swish.wav');
  const beds: DemoBed[] = [];
  film.scenes.forEach((sc, i) => {
    const next = film.scenes[i + 1];
    // La carte d'étape : celle qui précède une scène d'écran (hors première scène).
    if (!sc.demo && next?.demo && i > 0 && swish) beds.push({ file: swish, at: Math.max(0, sc.start - 0.1), duration: 1.1, db: DEMO_SOUND_DB.card });
    if (!sc.demo) return;
    for (const a of sc.demo.actions) {
      if (a.kind !== 'click' && a.kind !== 'type') continue;
      const move = Math.min(0.9, a.duration * 0.55);
      const press = sc.start + a.at + move + 0.05;
      if (click) beds.push({ file: click, at: Math.max(0, press - 0.01), duration: 0.22, db: DEMO_SOUND_DB.click });
      if (a.kind === 'type' && a.typing && typing) {
        const t0 = sc.start + a.at + move + 0.15;
        const span = Math.max(0.4, a.duration - move - 0.25);
        beds.push({ file: typing, at: t0, duration: Math.min(2.8, span), db: DEMO_SOUND_DB.typing });
      }
    }
  });
  return beds.filter((b) => b.at < film.durationSec - 0.1);
}
