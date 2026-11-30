/**
 * Relecture anti-hameçonnage d'un site gratuit (Graine) avant sa mise en ligne (plan du 29/11/2026, fichier 16 § 6).
 *
 * iDeploy lit les pages HTML de la nouvelle version, en tire la STRUCTURE (titre, texte visible, champs des
 * formulaires) et l'envoie à IDEM (`POST /internal/ideploy/site-review`), où un agent juge. Aucune décision n'est
 * prise ici sur des mots : l'extraction ne fait que rendre la page lisible.
 *
 * Si IDEM ne répond pas, la mise en ligne continue sans relecture (journalisé en alerte critique) : un incident ne doit pas
 * bloquer tous les sites gratuits ; le bouton « Signaler » et le panel restent le second filet.
 */
import axios from 'axios';
import logger from '../config/logger';
import { shellQuote } from '../ssh/ssh';

const IDEM_API_URL = process.env.IDEM_API_URL || 'http://localhost:3001';

export interface ReviewedPage {
  path: string;
  title?: string;
  text: string;
  forms: { action?: string; fields: { type: string; name?: string; label?: string }[] }[];
}

const attr = (tag: string, name: string): string | undefined => {
  const m = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return m ? (m[2] ?? m[3] ?? m[4] ?? '').trim() : undefined;
};

const decode = (text: string) =>
  text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");

/** Titre, texte visible et formulaires d'une page HTML. */
export function readPage(path: string, html: string): ReviewedPage {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  const body = html.replace(/<(script|style|noscript|template|svg)[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  const forms: ReviewedPage['forms'] = [];
  for (const m of body.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)) {
    const labels = new Map<string, string>();
    for (const l of m[2].matchAll(/<label\b([^>]*)>([\s\S]*?)<\/label>/gi)) {
      const target = attr(l[1], 'for');
      if (target) labels.set(target, decode(l[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim());
    }
    const fields: ReviewedPage['forms'][number]['fields'] = [];
    for (const f of m[2].matchAll(/<(input|select|textarea)\b([^>]*)>/gi)) {
      const type = (f[1].toLowerCase() === 'input' ? attr(f[2], 'type') ?? 'text' : f[1].toLowerCase()).toLowerCase();
      if (type === 'hidden' || type === 'submit' || type === 'button') continue;
      const id = attr(f[2], 'id');
      const label = (id && labels.get(id)) || attr(f[2], 'placeholder') || attr(f[2], 'aria-label');
      fields.push({ type: type.slice(0, 40), name: attr(f[2], 'name')?.slice(0, 100), label: label?.slice(0, 200) });
    }
    forms.push({ action: attr(m[1], 'action')?.slice(0, 500), fields: fields.slice(0, 50) });
  }
  const text = decode(body.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  return { path: path.slice(0, 300), title: title ? decode(title).trim().slice(0, 300) : undefined, text: text.slice(0, 20_000), forms: forms.slice(0, 20) };
}

/** Découpe la sortie du script distant (`@@FILE <chemin>` puis le contenu) en pages. */
export function splitPages(stdout: string): ReviewedPage[] {
  const pages: ReviewedPage[] = [];
  const parts = stdout.split(/^@@FILE (.+)$/m);
  for (let i = 1; i + 1 < parts.length; i += 2) pages.push(readPage(parts[i].replace(/^\.\//, '/'), parts[i + 1]));
  // La page d'accueil d'abord : c'est elle qu'un visiteur voit en premier.
  return pages.sort((a, b) => (a.path === '/index.html' ? -1 : b.path === '/index.html' ? 1 : a.path.localeCompare(b.path))).slice(0, 30);
}

/** Le script distant : les pages HTML de la version (30 au plus, 200 Ko chacune, 1,5 Mo en tout). */
export function pagesScript(htmlDir: string): string {
  return (
    `cd ${shellQuote(htmlDir)} && find . -type f \\( -name '*.html' -o -name '*.htm' \\) -size -300k | head -n 30 | ` +
    `while read -r f; do echo "@@FILE $f"; head -c 200000 "$f"; echo; done | head -c 1500000`
  );
}

export type ReviewOutcome = { verdict: 'ok' } | { verdict: 'block'; reason: string; category: string } | { verdict: 'unavailable'; message: string };

export async function reviewSite(appUuid: string, host: string | undefined, pages: ReviewedPage[]): Promise<ReviewOutcome> {
  const key = process.env.INTERNAL_API_KEY;
  if (!key) return { verdict: 'unavailable', message: 'INTERNAL_API_KEY missing' };
  if (pages.length === 0) return { verdict: 'ok' };
  try {
    const { data } = await axios.post(
      `${IDEM_API_URL}/internal/ideploy/site-review`,
      { appUuid, host, pages },
      { headers: { 'x-api-key': key }, timeout: 60_000 }
    );
    const result = data?.data as { verdict?: string; reason?: string; category?: string } | undefined;
    if (result?.verdict === 'block') return { verdict: 'block', reason: result.reason ?? '', category: result.category ?? 'none' };
    return { verdict: 'ok' };
  } catch (err) {
    const message = (err as Error).message;
    logger.error('site.review_unavailable', { event: 'site.review_unavailable', appUuid, message, alert: 'critical' });
    return { verdict: 'unavailable', message };
  }
}
