/**
 * UNE SECTION REMISE EN FORME — « présente les services en cartes », « un autre style pour les témoignages ».
 *
 * La section garde ses textes, ses visuels et son ancre. La nouvelle mise en page vient des compositions de
 * `./sectionCatalog` (`restyleSection`) ; quand aucune ne convient (ou qu'il n'y en a pas), l'appelant retouche le
 * code directement.
 */
import { ChatLogger } from '../utils/logger.js';
import { LAYOUTS, ManifestSection } from './manifest.js';
import { readSavedDesign } from './plan.js';
import { sectionCatalog, type LoadedSectionCatalog } from './sectionCatalog/index.js';

export { restyleSection } from './sectionCatalog/index.js';
export type { RestyleInput } from './sectionCatalog/index.js';
import type { MapComponent } from './siteMap.js';

/** La section telle que le manifeste l'a prévue (composition, ancre), ou ce que le code en lit. */
export function sectionPlanOf(files: Record<string, string>, component: MapComponent): ManifestSection {
  const saved = readSavedDesign(files);
  const planned = saved?.manifest.pages.find((page) => page.key === component.page)?.sections.find((section) => section.component === component.name);
  if (planned) return planned;
  const code = files[component.path] ?? '';
  const id = code.match(/<Section\b[^>]*\bid="([^"]+)"/)?.[1] ?? component.name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
  return { id, component: component.name, brief: component.role ?? '', visual: component.images ? 'photo' : 'none' };
}

/** Les visuels qu'affiche la section (`media["home-hero"]`, `media["home-hero-2"]`…) : la nouvelle mise en page les garde. */
export function mediaKeysOf(code: string): string[] {
  return [...new Set(Array.from(String(code).matchAll(/\bmedia\[\s*['"]([^'"]+)['"]\s*\]/g)).map((m) => m[1]))];
}

/** Les compositions du catalogue, une ligne chacune, pour l'agent d'aiguillage. */
export function layoutMenuOf(catalog: LoadedSectionCatalog | null, fr: boolean): string {
  const ids = catalog?.kinds.size ? [...catalog.kinds.keys()] : Object.keys(LAYOUTS);
  return ids
    .map((id) => {
      const kind = catalog?.kinds.get(id);
      const text = kind?.doc.summary || (LAYOUTS as unknown as Record<string, readonly string[]>)[id]?.[fr ? 0 : 1] || '';
      return `- ${id} : ${text.slice(0, 110)}`;
    })
    .join('\n');
}

export async function loadCatalog(): Promise<LoadedSectionCatalog | null> {
  try {
    const catalog = await sectionCatalog();
    return catalog.sections.length ? catalog : null;
  } catch (error) {
    ChatLogger.warn('SITE_EDIT', 'Catalogue iCode indisponible pour la retouche', { message: (error as Error).message });
    return null;
  }
}

