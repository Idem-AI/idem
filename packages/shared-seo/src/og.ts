import type { SeoLocale } from './ecosystem';

export const OG_KEYS = [
  'home',
  'business',
  'simulator',
  'icode',
  'ideploy',
  'ivision',
  'pricing',
  'about',
  'open-source',
  'african-market',
  'blog',
  'contact',
  'beta',
  'builders',
  'legal',
  'not-found',
] as const;

export type OgKey = (typeof OG_KEYS)[number];

/** Le format recommandé par Facebook, LinkedIn, X et WhatsApp. */
export const OG_IMAGE_SIZE = { width: 1200, height: 630 } as const;

/** Où l'API sert les images. */
export const OG_IMAGE_BASE = 'https://api.idem.africa/og';

/** L'adresse de l'image de partage d'une page, dans la langue de la page. */
export function ogImageUrl(key: OgKey, locale: SeoLocale): string {
  return `${OG_IMAGE_BASE}/${locale}/${key}.png`;
}

export function isOgKey(value: string): value is OgKey {
  return (OG_KEYS as readonly string[]).includes(value);
}
