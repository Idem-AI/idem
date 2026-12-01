import { fontCatalogService } from '../font-catalog.service';

export interface SiteFont {
  family: string;
  cssUrl: string;
  source: string;
  weights: number[];
}

/** La police d'un nom donné, ou `null` : aucune police de ce nom (jamais inventée). */
export async function resolveSiteFont(userId: string, family: string): Promise<SiteFont | null> {
  const found = await fontCatalogService.resolve(family, undefined, userId).catch(() => null);
  if (!found?.cssUrl) return null;
  return { family: found.family, cssUrl: found.cssUrl, source: found.source, weights: found.weights ?? [] };
}
