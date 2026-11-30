/**
 * LA SCÈNE D'ÉCRAN — le HTML et le script d'une scène de démo, posés par le code.
 *
 * Le compositeur (catalogue ou communautaire) choisit le CADRE (`DemoFrame`) ; ce module en tire le fragment HTML
 * (médias par `{{media.<id>}}`, remplis par la composition) et le script `__demo(...)`, uniquement des données.
 * Thème clair seulement : la scène prend le fond de la marque (`bg-ground`).
 */
import type { DemoSceneSpec } from './types';

/** Les cadres possibles d'une scène d'écran. */
export type DemoFrame = 'browser' | 'window' | 'phone' | 'bare';

export interface DemoFrameStyle {
  frame: DemoFrame;
  /** Rayon des coins et ombre du cadre (pixels de la scène). */
  radius: number;
  shadow: 'soft' | 'deep' | 'none';
  /** La part de la scène que le cadre occupe (0..1). */
  fill: number;
}

/** Le cadre par défaut d'un appareil (édition communautaire, ou catalogue sans scène de démo). */
export function defaultFrame(device: DemoSceneSpec['device']): DemoFrameStyle {
  return device === 'mobile' ? { frame: 'phone', radius: 46, shadow: 'deep', fill: 0.9 } : { frame: 'browser', radius: 16, shadow: 'soft', fill: 0.9 };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const SHADOWS: Record<DemoFrameStyle['shadow'], string> = {
  soft: '0 30px 70px -24px rgba(15,23,42,.28), 0 2px 6px rgba(15,23,42,.06)',
  deep: '0 50px 90px -30px rgba(15,23,42,.45)',
  none: 'none',
};
const ARROW = '<path d="M2 2 L2 33 L10 26 L15.5 38.5 L21 36 L15.6 23.8 L26 23.8 Z" fill="#ffffff" stroke="#0f172a" stroke-width="2.2" stroke-linejoin="round"/>';

/** Le fragment HTML de la scène d'écran. */
export function demoStageHtml(spec: DemoSceneSpec, style: DemoFrameStyle = defaultFrame(spec.device)): string {
  const { width: PW, height: PH } = spec.page;
  const { width: VW, height: VH } = spec.viewport;
  const touch = spec.device === 'mobile';
  const typing = spec.actions
    .map((a, i) => (a.typing ? `<div data-demo-typing="${i}" style="position:absolute;left:${a.typing.box.x}px;top:${a.typing.box.y}px;width:${a.typing.cell.w}px;height:${a.typing.cell.h}px;overflow:hidden"><img src="{{media.${a.typing.sprite}}}" alt="" style="position:absolute;left:0;top:0;width:${a.typing.cell.w * a.typing.cols}px;height:${a.typing.cell.h * Math.ceil(a.typing.frames / a.typing.cols)}px;display:block;max-width:none"></div>` : ''))
    .join('');
  const world = `<div data-demo-world style="position:absolute;left:0;top:0;width:${PW}px;height:${PH}px">
<img src="{{media.${spec.screen}}}" alt="" style="position:absolute;left:0;top:0;width:${PW}px;height:${PH}px;display:block;max-width:none">
${spec.after ? `<img data-demo-after src="{{media.${spec.after}}}" alt="" style="position:absolute;left:0;top:0;width:${VW}px;height:${VH}px;display:block;max-width:none">` : ''}
${typing}
<div data-demo-ripple style="position:absolute;left:0;top:0;width:60px;height:60px;border-radius:50%;border:3px solid currentColor" class="text-brand-primary"></div>
${touch ? '<div data-demo-cursor style="position:absolute;left:0;top:0;width:22px;height:22px;border-radius:50%;background:rgba(15,23,42,.28);border:2px solid rgba(255,255,255,.95)"></div>' : `<svg data-demo-cursor viewBox="0 0 30 42" style="position:absolute;left:0;top:0;width:30px;height:42px" aria-hidden="true">${ARROW}</svg>`}
</div>`;
  const viewport = `<div style="position:relative;overflow:hidden"><div data-demo-viewport style="position:absolute;left:0;top:0;width:${VW}px;height:${VH}px;overflow:hidden;background:#fff">${world}</div></div>`;
  const shadow = SHADOWS[style.shadow];
  const pct = Math.round(style.fill * 100);
  let frame: string;
  if (style.frame === 'phone') {
    frame = `<div style="padding:14px;border-radius:${style.radius}px;background:#0f172a;box-shadow:${shadow};height:${pct}%;max-width:${pct}%;aspect-ratio:${VW + 28} / ${VH + 28};display:flex"><div data-demo-fit style="flex:1;display:flex;align-items:flex-start;justify-content:center;border-radius:${Math.max(8, style.radius - 12)}px;overflow:hidden;background:#fff">${viewport}</div></div>`;
  } else if (style.frame === 'bare') {
    frame = `<div data-demo-fit style="width:${pct}%;height:${pct}%;display:flex;align-items:center;justify-content:center"><div style="border-radius:${style.radius}px;overflow:hidden;box-shadow:${shadow}">${viewport}</div></div>`;
  } else {
    const bar = style.frame === 'browser'
      ? `<div style="height:44px;flex:none;display:flex;align-items:center;gap:8px;padding:0 16px;background:#f8fafc;border-bottom:1px solid #e2e8f0"><i style="width:11px;height:11px;border-radius:50%;background:#ff5f57"></i><i style="width:11px;height:11px;border-radius:50%;background:#febc2e"></i><i style="width:11px;height:11px;border-radius:50%;background:#28c840"></i>${spec.address ? `<span style="margin-left:18px;flex:1;max-width:60%;height:28px;border-radius:9px;background:#fff;border:1px solid #e2e8f0;display:flex;align-items:center;padding:0 12px;font:500 14px/1 system-ui,sans-serif;color:#334155;white-space:nowrap;overflow:hidden">${esc(spec.address)}</span>` : ''}</div>`
      : `<div style="height:32px;flex:none;display:flex;align-items:center;gap:7px;padding:0 14px;background:#f8fafc;border-bottom:1px solid #e2e8f0"><i style="width:10px;height:10px;border-radius:50%;background:#cbd5e1"></i><i style="width:10px;height:10px;border-radius:50%;background:#cbd5e1"></i><i style="width:10px;height:10px;border-radius:50%;background:#cbd5e1"></i></div>`;
    frame = `<div style="width:${pct}%;height:${pct}%;display:flex;flex-direction:column;border-radius:${style.radius}px;overflow:hidden;background:#fff;box-shadow:${shadow}">${bar}<div data-demo-fit style="flex:1;min-height:0;display:flex;align-items:flex-start;justify-content:center;background:#fff">${viewport}</div></div>`;
  }
  return `<div class="bg-ground" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center">${frame}</div>`;
}

/** Le script de la scène : les données que le runtime `__demo` joue. */
export function demoStageScript(spec: DemoSceneSpec): string {
  const data = { device: spec.device, page: spec.page, viewport: spec.viewport, actions: spec.actions.map((a) => ({ kind: a.kind, at: a.at, duration: a.duration, ...(a.box ? { box: a.box } : {}), ...(a.typing ? { typing: { frames: a.typing.frames, cols: a.typing.cols, cell: a.typing.cell } } : {}), ...(a.scrollTo !== undefined ? { scrollTo: a.scrollTo } : {}) })) };
  return `__demo(tl, root, D, ${JSON.stringify(data).replace(/</g, '\\u003c')});`;
}

/** Les médias d'une scène d'écran (capture, écran d'arrivée, planches) : ils doivent figurer dans `FilmScene.media`. */
export function demoMediaIds(spec: DemoSceneSpec): string[] {
  return [spec.screen, ...(spec.after ? [spec.after] : []), ...spec.actions.flatMap((a) => (a.typing ? [a.typing.sprite] : []))];
}
