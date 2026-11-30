/**
 * Prix d'une vidéo motion design, selon le PÉRIMÈTRE choisi par l'utilisateur.
 *
 * Règle de départ (décision produit) : au périmètre de référence — 15 s, un
 * format, HD — une vidéo coûte DEUX FOIS la charte graphique. Le prix vient du
 * barème d'IDEM (`BUSINESS_CREDIT_COSTS.motion_video`), jamais d'un nombre recopié :
 * l'hôte le branche au démarrage (`setVideoPricingBase`) ; si la charte change de prix, la
 * vidéo suit, dans IDEM comme dans iVision (qui fait chiffrer et débiter par l'API IDEM).
 *
 * Le périmètre module ensuite ce prix :
 *   - la DURÉE, presque linéaire (une scène de plus = du rendu et de la copie) ;
 *   - chaque FORMAT supplémentaire, moins cher que le premier : la copie, la
 *     musique et le storyboard sont réutilisés, seul le rendu est refait ;
 *   - la QUALITÉ, qui pèse sur le temps de rendu (60 i/s = deux fois plus
 *     d'images à capturer).
 *
 * Un nouvel export après retouche ne repaie pas la vidéo : il coûte une
 * fraction du périmètre, plus la différence si le périmètre a été élargi.
 */
import { CreativityLevel, creativityCost } from '../creativity/levels';
import {
  VIDEO_DURATIONS,
  VIDEO_FORMATS,
  VIDEO_QUALITIES,
  VideoDuration,
  VideoFormat,
  VideoQuality,
  VideoScope,
  VideoType,
} from './contracts/model';

/** Le barème de l'hôte : prix de référence (2 × la charte) et prix d'une révision. */
const base = { referenceCost: 120, minRerender: 1 };

/** Branché par l'hôte au démarrage, depuis son barème (IDEM : `BUSINESS_CREDIT_COSTS`). */
export function setVideoPricingBase(next: Partial<typeof base>): void {
  Object.assign(base, Object.fromEntries(Object.entries(next).filter(([, v]) => typeof v === 'number' && v > 0)));
}

export const VIDEO_PRICING = {
  /** 15 s · 1 format · HD = 2 × la charte. */
  get referenceCost(): number {
    return base.referenceCost;
  },
  durationFactor: { 6: 0.5, 15: 1, 30: 1.75, 60: 3, 90: 4.25, 120: 5.5, 180: 8 } as Record<VideoDuration, number>,
  /** Chaque format au-delà du premier ajoute 35 % du prix du premier. */
  extraFormatFactor: 0.35,
  qualityFactor: { standard: 0.8, hd: 1, premium: 1.3 } as Record<VideoQuality, number>,
  /** Un nouvel export coûte 10 % du périmètre (minimum : une révision). */
  rerenderFactor: 0.1,
  /**
   * Les familles plus chères à produire : la démo de l'app filme l'application de l'utilisateur (navigateur, connexion,
   * captures pleine page, saisie image par image) — 1,5 fois le prix, à la création comme aux exports.
   */
  typeFactor: { appdemo: 1.5 } as Partial<Record<VideoType, number>>,
  get minRerender(): number {
    return base.minRerender;
  },
};

export const DEFAULT_VIDEO_SCOPE: VideoScope = { durationSec: 15, formats: ['story'], quality: 'hd' };

/**
 * Périmètre validé : valeurs hors liste ramenées au plus proche, formats
 * dédoublonnés. Une requête mal formée donne un périmètre valide, jamais une
 * erreur 500 — mais le prix est toujours calculé sur CE périmètre normalisé.
 */
export function normalizeScope(raw: unknown): VideoScope {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof VideoScope, unknown>>;

  const requested = Number(input.durationSec);
  const durationSec = Number.isFinite(requested)
    ? VIDEO_DURATIONS.reduce((best, d) => (Math.abs(d - requested) < Math.abs(best - requested) ? d : best))
    : DEFAULT_VIDEO_SCOPE.durationSec;

  const formats = (Array.isArray(input.formats) ? input.formats : [input.formats])
    .filter((f): f is VideoFormat => VIDEO_FORMATS.includes(f as VideoFormat))
    .filter((f, i, all) => all.indexOf(f) === i);

  const quality = VIDEO_QUALITIES.includes(input.quality as VideoQuality)
    ? (input.quality as VideoQuality)
    : DEFAULT_VIDEO_SCOPE.quality;

  return {
    durationSec,
    formats: formats.length ? formats : [...DEFAULT_VIDEO_SCOPE.formats],
    quality,
  };
}

/** Prix complet d'une vidéo pour ce périmètre (et cette famille : la démo de l'app coûte plus). */
export function videoCost(scope: VideoScope, type?: VideoType | string): number {
  const s = normalizeScope(scope);
  const formatsFactor = 1 + VIDEO_PRICING.extraFormatFactor * (s.formats.length - 1);
  return Math.ceil(
    VIDEO_PRICING.referenceCost *
      VIDEO_PRICING.durationFactor[s.durationSec] *
      formatsFactor *
      VIDEO_PRICING.qualityFactor[s.quality] *
      (VIDEO_PRICING.typeFactor[type as VideoType] ?? 1)
  );
}

/**
 * Prix d'un nouvel export.
 *
 * - le premier export est INCLUS dans le prix de la vidéo ;
 * - ensuite : 10 % du périmètre demandé, plus la différence avec ce qui a déjà
 *   été payé si le périmètre grandit (ajouter un format, passer en premium).
 */
export function exportCost(opts: { paidCredits: number; exportCount: number; scope: VideoScope; creativity?: CreativityLevel; type?: VideoType }): number {
  // Le cran de créativité choisi à la création s'applique aussi au périmètre élargi ; la famille aussi.
  const full = creativityCost(videoCost(opts.scope, opts.type), opts.creativity || 'medium');
  const upgrade = Math.max(0, full - (opts.paidCredits || 0));
  if (opts.exportCount <= 0) return upgrade;
  const fee = Math.max(VIDEO_PRICING.minRerender, Math.ceil(full * VIDEO_PRICING.rerenderFactor));
  return upgrade + fee;
}

/** Table publique : le front calcule le prix en direct sans aller-retour. */
export function pricingTable() {
  return {
    referenceCost: VIDEO_PRICING.referenceCost,
    durationFactor: VIDEO_PRICING.durationFactor,
    extraFormatFactor: VIDEO_PRICING.extraFormatFactor,
    qualityFactor: VIDEO_PRICING.qualityFactor,
    rerenderFactor: VIDEO_PRICING.rerenderFactor,
    typeFactor: VIDEO_PRICING.typeFactor,
    minRerender: VIDEO_PRICING.minRerender,
    durations: VIDEO_DURATIONS,
    formats: VIDEO_FORMATS,
    qualities: VIDEO_QUALITIES,
  };
}
