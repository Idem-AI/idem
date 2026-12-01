
import { readFileSync } from 'fs';
import { dirname, join } from 'path';

/** Le nom de famille sous lequel la police de marque est déclarée. */
export const BRAND_FONT_FAMILY = 'Vilevile';

/** Familles servies depuis le paquet partagé, jamais depuis Google. */
export const SELF_HOSTED_FAMILIES = new Set([BRAND_FONT_FAMILY.toLowerCase()]);

let cached: string | null = null;

/**
 * Le `<style>` déclarant Vilevile, polices embarquées en base64.
 *
 * Renvoie une chaîne vide si le paquet partagé est introuvable : un rendu sans
 * la police de marque vaut mieux qu'un rendu qui échoue, et l'avertissement
 * dit où regarder.
 */
export function brandFontFaceStyle(): string {
  if (cached !== null) return cached;

  try {
    const cssPath = require.resolve('@idem/shared-styles/fonts/fonts.css');
    const fontsDir = dirname(cssPath);
    const css = readFileSync(cssPath, 'utf8').replace(
      /url\('\.\/([^']+)'\)/g,
      (_match, file: string) => {
        const data = readFileSync(join(fontsDir, file)).toString('base64');
        return `url(data:font/woff2;base64,${data})`;
      }
    );
    cached = [
      "<style>",
      css,
      `:root { --idem-font-tracking: ${bakedTracking()}; }`,
      iconStyles(fontsDir),
      "</style>",
    ].join("\n");
  } catch (error) {
    console.warn(
      '[brand-font] Vilevile introuvable dans @idem/shared-styles — les rendus ' +
        'serveur sortiront en police système.',
      error
    );
    cached = '';
  }
  return cached;
}

/**
 * Les classes `.pi-*`, telles que le design system les publie. Elles pointent
 * déjà sur Vilevile : il n'y a qu'à les recopier dans le document.
 */
function iconStyles(fontsDir: string): string {
  try {
    return readFileSync(join(fontsDir, 'icons.css'), 'utf8');
  } catch {
    return '';
  }
}

/**
 * L'approche que Vilevile porte dans ses chasses, lue dans le design system
 * pour qu'il n'y ait qu'un seul endroit où cette valeur est écrite.
 */
function bakedTracking(): string {
  try {
    const css = readFileSync(require.resolve('@idem/shared-styles/styles.css'), 'utf8');
    const match = css.match(/--idem-font-tracking:\s*([^;]+);/);
    if (match) return match[1].trim();
  } catch {
    /* on retombe sur la valeur de la police telle que fabriquée */
  }
  return '-0.09em';
}

/** Vrai si la famille demandée est servie depuis le paquet partagé. */
export function isSelfHostedFamily(family?: string | null): boolean {
  return SELF_HOSTED_FAMILIES.has(String(family ?? '').trim().toLowerCase());
}
