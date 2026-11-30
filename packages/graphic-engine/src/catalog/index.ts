/**
 * LE COMPOSITEUR COMMUNAUTAIRE — la disposition des pages dans l'édition communautaire (interface : `composer-api.ts`).
 *
 * Une page = un en-tête (titre, chapô) puis ses blocs, empilés dans l'ordre du contenu, à la charte de la marque. Le
 * moteur remplit les clés, dessine les graphiques, tableaux et galeries, puis vérifie que la page s'affiche (et la
 * réduit si elle déborde d'une toile fixe). Aucun appel de modèle : la disposition est déterministe.
 *
 * Pour brancher un autre compositeur, remplacez ce module par un module qui exporte `openComposer` et `composerAdmin`
 * avec la même interface.
 */
import type { Block, SectionContent } from '../contracts/content-model';
import type { ComposeOutcome, ComposeRequest, ComposerAdmin, ComposerHost, ImageNeeds, LayoutChoice, OpenComposer, PageComposer } from '../composer-api';
import type { DesignTokens } from '../design-system/tokens';
import type { FormatDef } from '../design-system/formats';
import type { ContentMap } from '../runtime/content-map';

const VERSION = 'community-1';
const LAYOUT = 'stack';

const px = (n: number) => `${Math.round(n)}px`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);

/** Les champs qui portent un chiffre, un titre ou un texte courant. */
const VALUE_FIELDS = new Set(['value', 'date', 'offer', 'amount', 'figure']);
const HEAD_FIELDS = new Set(['title', 'label', 'name', 'headline', 'heading', 'styleName', 'statement', 'brandName']);
const SMALL_FIELDS = new Set(['caption', 'note', 'source', 'attribution', 'readingKey', 'detail', 'dateLabel', 'documentLabel', 'role', 'hex']);
/** Les champs déjà portés par la primitive (graphique, tableau) ou montrés autrement. */
const SKIP_IN_TEXT = new Set(['alt']);

interface Styles {
  title: string;
  lede: string;
  heading: string;
  body: string;
  small: string;
  value: string;
  gap: string;
  gapSm: string;
  tableText: string;
}

function styles(tokens: DesignTokens, format: FormatDef): Styles {
  const s = tokens.size;
  const gap = Math.max(8, format.unit * 2);
  return {
    title: `font-display font-bold leading-[1.1] text-ink text-[${px(s['3xl'])}]`,
    lede: `leading-[1.5] text-muted text-[${px(s.lg)}]`,
    heading: `font-display font-semibold leading-[1.25] text-ink text-[${px(s.lg)}]`,
    body: `leading-[1.55] text-ink text-[${px(s.base)}]`,
    small: `leading-[1.4] text-muted text-[${px(s.sm)}]`,
    value: `font-display font-bold leading-[1] tabular-nums text-brand-primary text-[${px(s['2xl'])}]`,
    gap: `gap-[${px(gap)}]`,
    gapSm: `gap-[${px(Math.max(4, gap / 2))}]`,
    tableText: `text-[${px(s.sm)}]`,
  };
}

/** La classe d'un texte d'après le nom de son champ. */
function textClass(key: string, st: Styles): string {
  const leaf = key.split('.').filter((p) => !/^\d+$/.test(p)).pop() ?? key;
  if (HEAD_FIELDS.has(leaf)) return st.heading;
  if (VALUE_FIELDS.has(leaf)) return st.value;
  if (SMALL_FIELDS.has(leaf)) return st.small;
  return st.body;
}

/** Les entrées d'un bloc, dans l'ordre du contenu. */
function blockEntries(map: ContentMap, blockId: string): Array<{ key: string; kind: string }> {
  return [...map.entries.values()].filter((e) => e.key.startsWith(`${blockId}.`) && !SKIP_IN_TEXT.has(e.key.split('.').pop() ?? '')).map((e) => ({ key: e.key, kind: e.kind }));
}

/** Les entrées regroupées par élément de liste (`bloc.items.0.*`), pour les poser en cartes. */
function groupByItem(entries: Array<{ key: string; kind: string }>, blockId: string): Array<{ group: string; entries: Array<{ key: string; kind: string }> }> {
  const groups: Array<{ group: string; entries: Array<{ key: string; kind: string }> }> = [];
  for (const e of entries) {
    const rest = e.key.slice(blockId.length + 1).split('.');
    const group = rest.length >= 3 && /^\d+$/.test(rest[1]) ? `${rest[0]}.${rest[1]}` : rest[0];
    const last = groups[groups.length - 1];
    if (last && last.group === group) last.entries.push(e);
    else groups.push({ group, entries: [e] });
  }
  return groups;
}

function entryHtml(e: { key: string; kind: string }, st: Styles): string {
  if (e.kind === 'url') return `<img src="{{${e.key}}}" alt="" class="max-h-[60%] w-full min-h-0 flex-1 object-cover">`;
  if (e.kind === 'icon') return `<idem-icon name="{{${e.key}}}" class="h-[28px] w-[28px] text-brand-primary"></idem-icon>`;
  return `<p class="${textClass(e.key, st)}">{{${e.key}}}</p>`;
}

/** Un bloc : sa primitive quand le code le dessine, sinon ses textes (les listes d'objets en cartes). */
function blockHtml(block: Block, map: ContentMap, st: Styles, markers: boolean): string {
  const id = block.id;
  const texts = (keys: string[]) => keys.filter((k) => map.entries.has(k)).map((k) => `<p class="${textClass(k, st)}">{{${k}}}</p>`).join('');
  if (block.kind === 'chart') return `<div class="flex min-h-[200px] min-w-0 flex-1 flex-col ${st.gapSm}">${texts([`${id}.title`])}<idem-chart data-block="${id}" class="min-h-0 w-full flex-1"></idem-chart>${texts([`${id}.readingKey`])}</div>`;
  if (block.kind === 'table') return `<div class="flex w-full min-w-0 flex-col ${st.gapSm}"><idem-table data-block="${id}" class="w-full ${st.tableText} [&_th]:bg-brand-primary [&_th]:text-on-brand"></idem-table>${texts([`${id}.caption`])}</div>`;
  if (block.kind === 'mockupShowcase') return `<idem-gallery data-block="${id}" class="min-h-[240px] w-full flex-1"></idem-gallery>`;
  if (block.kind === 'patternGrid') {
    const n = (block as unknown as { patterns?: unknown[] }).patterns?.length ?? 0;
    const tiles = Array.from({ length: n }, (_, i) => `<div class="flex flex-col ${st.gapSm}"><idem-pattern-tile data-block="${id}" data-index="${i}" class="h-[120px] w-full"></idem-pattern-tile>${texts([`${id}.patterns.${i}.name`])}</div>`).join('');
    return `<div class="grid grid-cols-3 ${st.gap}">${tiles}</div>`;
  }
  if (block.kind === 'swatches') {
    const items = (block as unknown as { items?: Array<{ hex?: string }> }).items ?? [];
    const cells = items
      .map((it, i) => (/^#[0-9a-f]{6}$/i.test(it.hex ?? '') ? `<div class="flex flex-col ${st.gapSm}"><div class="h-[72px] w-full border-[1px] border-rule bg-[${it.hex}]"></div>${texts([`${id}.items.${i}.name`, `${id}.items.${i}.hex`, `${id}.items.${i}.role`])}</div>` : ''))
      .join('');
    return `<div class="grid grid-cols-4 ${st.gap}">${cells}</div>`;
  }
  if (block.kind === 'contact') {
    const side = (block as unknown as { side?: string }).side;
    const fields = [...map.entries.keys()].filter((k) => !k.includes('.') && k !== 'title' && k !== 'lede');
    const line = (k: string) => (markers ? `<p data-field="${esc(k)}" class="${st.small}">{{${k}}}</p>` : `<p data-field="${esc(k)}" class="${st.small}">{{${k}}}</p>`);
    if (side === 'front') return `<div class="flex h-full flex-col items-start justify-center ${st.gap}"><idem-logo variant="primary" class="h-[48px]"></idem-logo>${fields.map(line).join('')}</div>`;
    return `<div class="flex h-full flex-col justify-center ${st.gapSm}">${fields.map(line).join('')}</div>`;
  }
  const entries = blockEntries(map, id);
  if (block.kind === 'cover') return `<div class="flex h-full flex-col justify-between ${st.gap}"><idem-logo variant="primary" class="h-[56px]"></idem-logo><div class="flex flex-col ${st.gapSm}">${entries.map((e) => (e.key.endsWith('.brandName') ? `<h1 class="${st.title}">{{${e.key}}}</h1>` : entryHtml(e, st))).join('')}</div></div>`;
  const groups = groupByItem(entries, id);
  const cards = groups.filter((g) => g.entries.length > 1 && /\.\d+$/.test(g.group));
  const parts = groups.map((g) => {
    if (g.entries.length > 1 && /\.\d+$/.test(g.group)) return `<div class="flex min-w-0 flex-col ${st.gapSm} border-t-[2px] border-rule pt-[10px]">${g.entries.map((e) => entryHtml(e, st)).join('')}</div>`;
    return g.entries.map((e) => entryHtml(e, st)).join('');
  });
  // Une liste d'objets (au moins deux cartes) se pose en rangée ; le reste s'empile.
  if (cards.length >= 2 && cards.length === groups.length) return `<div class="grid grid-cols-${Math.min(4, cards.length)} ${st.gap}">${parts.join('')}</div>`;
  return `<div class="flex min-w-0 flex-col ${st.gapSm}">${parts.join('')}</div>`;
}

function pageHtml(section: SectionContent, map: ContentMap, tokens: DesignTokens, format: FormatDef, markers: boolean): string {
  const st = styles(tokens, format);
  const head = [map.entries.has('title') ? `<h2 class="${st.title}">{{title}}</h2>` : '', map.entries.has('lede') ? `<p class="max-w-[60ch] ${st.lede}">{{lede}}</p>` : ''].join('');
  const body = section.blocks.map((b) => blockHtml(b, map, st, markers)).join('');
  // Une toile sans contenu à poser (avatar, face de marque) : la marque seule, au centre.
  if (!head && !body) return '<div class="flex h-full w-full items-center justify-center p-[12%]"><idem-logo variant="primary" class="h-[96px]"></idem-logo></div>';
  if (format.kind === 'flow') return `<div class="flex w-full min-w-0 flex-col ${st.gap}">${head ? `<div class="flex flex-col ${st.gapSm}">${head}</div>` : ''}${body}</div>`;
  const s = format.safe;
  // Une toile en largeur avec plusieurs blocs : deux colonnes (un tableau à côté de son graphique), sinon une pile.
  const columns = format.width > format.height * 1.2 && section.blocks.length >= 2;
  const bodyClass = columns ? `grid min-h-0 min-w-0 flex-1 grid-cols-2 content-start ${st.gap}` : `flex min-h-0 min-w-0 flex-1 flex-col ${st.gap}`;
  return `<div class="flex h-full w-full min-w-0 flex-col ${st.gap} pt-[${px(s.top)}] pr-[${px(s.right)}] pb-[${px(s.bottom)}] pl-[${px(s.left)}]">${head ? `<div class="flex shrink-0 flex-col ${st.gapSm}">${head}</div>` : ''}<div class="${bodyClass}">${body}</div></div>`;
}

/** Les besoins de la première image de la page : la moitié de la toile, pleine largeur. */
function imageNeeds(section: SectionContent, format: FormatDef): ImageNeeds | null {
  if (!section.blocks.some((b) => b.kind === 'figure')) return null;
  const width = format.width - format.safe.left - format.safe.right;
  const height = Math.round((format.kind === 'fixed' ? format.height : format.width) * 0.45);
  const aspect = Math.round((width / Math.max(1, height)) * 1000) / 1000;
  return { shape: 'rect', subject: 'any', framing: 'thirds', aspect, width: Math.round(width), height, orientation: aspect > 1.15 ? 'landscape' : aspect < 0.87 ? 'portrait' : 'square', bleed: false };
}

class CommunityComposer implements PageComposer {
  constructor(private readonly host: ComposerHost) {}

  fingerprint(config: LayoutChoice): string {
    return String(config.layout ?? LAYOUT);
  }

  parts(config: LayoutChoice): string[] {
    return [String(config.layout ?? LAYOUT)];
  }

  async compose(o: ComposeRequest): Promise<ComposeOutcome> {
    const config: LayoutChoice = { layout: LAYOUT };
    if (o.planOnly) return { plan: { config, image: imageNeeds(o.section, o.format) } };
    const markers = (this.host.options.bindings ?? 'values') === 'markers';
    const html = pageHtml(o.section, o.map, this.host.tokens, o.format, markers);
    const r = this.host.pagedFlow(o.format)
      ? await this.host.renderPaged(html, o.map, o.section.id, o.recorder, o.quality, o.format)
      : await this.host.render(html, o.map, o.section.id, o.recorder, o.quality, o.format);
    const page = r.ok ? r.page : r.partial;
    if (!page) return null;
    const summary = `${VERSION} · ${LAYOUT}`;
    o.recorder.repair({ code: 'layout_pick', detail: summary, by: 'code' });
    return { page, config, version: VERSION, summary };
  }

  async remember(): Promise<string[]> {
    return [];
  }
}

export const openComposer: OpenComposer = async (host) => new CommunityComposer(host);

export const composerAdmin: ComposerAdmin = {
  async status() {
    return { version: VERSION, layouts: [LAYOUT] };
  },
  async refresh() {
    return { version: VERSION };
  },
};
