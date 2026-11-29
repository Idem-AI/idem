/**
 * Les sites hébergés gratuitement (offre Graine, plan du 29/11/2026) : ce qui les distingue d'un site payant.
 *
 *   - La mention « Créé avec IDEM » et le bouton « Signaler ce site », ajoutés par nginx avant `</body>` de chaque
 *     page (`sub_filter`) : non retirables par le site, et sans toucher à ses fichiers.
 *   - La page de veille : servie quand IDEM met le site en veille (trafic gratuit dépassé, inactivité), avec
 *     un statut 503 et `X-Robots-Tag: noindex` pour que les moteurs ne l'indexent pas à la place du site.
 *
 * La veille d'un site statique ne coupe pas son conteneur : seule sa configuration nginx change (racine sur la
 * page de veille), puis revient au réveil. Les versions du site restent en place : rien n'est supprimé, le réveil
 * est immédiat (un `nginx -s reload`).
 */
import { STATIC_NGINX_CONF } from './build-packs';

/** La configuration des sites statiques servis depuis le dossier monté (même valeur que static-fast-path.ts). */
const SITE_CONF = STATIC_NGINX_CONF.replace('root /usr/share/nginx/html;', 'root /site/current/html;');

/** Où signaler un site : le formulaire de contact d'IDEM, prérempli (sujet « report » et adresse du site). */
const REPORT_URL = 'https://idem.africa/contact?subject=report&site=$host';
const IDEM_URL = 'https://idem.africa/?ref=graine';

/**
 * La mention, en une ligne (sub_filter remplace une chaîne par une chaîne). Styles en ligne, surface claire,
 * contraste AA, cibles de 24 px : elle ne dépend d'aucune feuille du site et ne casse pas sa mise en page.
 */
export const GRAINE_FOOTER_HTML =
  '<div data-idem-graine style="all:initial;display:flex;justify-content:center;gap:12px;flex-wrap:wrap;' +
  'padding:10px 16px;background:#ffffff;border-top:1px solid #e5e7eb;font:13px/24px system-ui,-apple-system,Segoe UI,sans-serif;color:#374151">' +
  `<a href="${IDEM_URL}" style="color:#1f2937;text-decoration:underline" rel="noopener">Créé avec IDEM</a>` +
  '<span aria-hidden="true" style="color:#9ca3af">·</span>' +
  `<a href="${REPORT_URL}" style="color:#1f2937;text-decoration:underline" rel="noopener nofollow">Signaler ce site</a>` +
  '</div></body>';

/** La configuration nginx d'un site selon son offre : la mention en pied de page sur Graine seulement. */
export function staticConfForTier(tier: string | null | undefined): string {
  return tier === 'graine' ? graineNginxConf() : SITE_CONF;
}

/** La configuration nginx d'un site Graine : celle de tous les sites statiques, plus la mention en pied de page. */
export function graineNginxConf(): string {
  const inject = [
    '  sub_filter_once on;',
    `  sub_filter '</body>' '${GRAINE_FOOTER_HTML.replace(/'/g, "\\'")}';`,
  ].join('\n');
  return SITE_CONF.replace('  index index.html;', `  index index.html;\n${inject}`);
}

/** La configuration de la page de veille : toute adresse répond la même page, en 503, non indexable (le contrôle local reçoit 204). */
export const SLEEP_NGINX_CONF = [
  'server {',
  '  listen 80;',
  '  root /site/sleep/html;',
  '  add_header X-Robots-Tag "noindex" always;',
  '  add_header Cache-Control "no-store" always;',
  '  add_header Retry-After "3600" always;',
  '  error_page 503 /index.html;',
  '  location = /index.html { internal; }',
  // Le contrôle de santé du conteneur (wget local) reste vert : la veille n'est pas une panne.
  '  location / { if ($remote_addr = 127.0.0.1) { return 204; } return 503; }',
  '}',
  '',
].join('\n');

/** La page de veille, en français et en anglais : les faits, sans menace (fichier 11, section 6). */
export const SLEEP_PAGE_HTML = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Site en veille</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#ffffff;color:#1f2937;font:16px/1.6 system-ui,-apple-system,Segoe UI,sans-serif}
  main{max-width:34rem;padding:2rem}
  h1{font-size:1.5rem;margin:0 0 .5rem}
  p{margin:.25rem 0;color:#374151}
  .en{margin-top:1.5rem;padding-top:1.5rem;border-top:1px solid #e5e7eb}
  a{color:#1f2937}
</style>
</head>
<body>
<main>
  <h1>Ce site est en veille</h1>
  <p>Rien n’a été supprimé. Son propriétaire peut le remettre en ligne en un clic depuis IDEM.</p>
  <div class="en" lang="en">
    <h1>This website is asleep</h1>
    <p>Nothing was deleted. Its owner can bring it back online in one click from IDEM.</p>
  </div>
  <p class="en"><a href="${IDEM_URL}">Créé avec IDEM</a></p>
</main>
</body>
</html>
`;
