/**
 * Le serveur web commun des sites gratuits (Graine) — plan du 29/11/2026, fichier 16 § 5.
 *
 * Les sites Graine n'ont pas de conteneur chacun : un seul nginx par serveur (`idem-graine-web`) sert tous les sites,
 * chacun dans son dossier :
 *
 *   <data>/graine/sites/<uuid>/releases/<id>/html   une version
 *   <data>/graine/sites/<uuid>/current → releases/<id>   la version servie (bascule atomique, comme la voie rapide)
 *   <data>/graine/sites/<uuid>/asleep              présent : le site sert la page de veille (503, non indexable)
 *   <data>/graine/sites/<uuid>/paid                présent : le site est passé à une offre payante, sans la mention
 *
 * Traefik reconnaît le site par son adresse et ajoute l'en-tête `X-Idem-Site: <uuid>` (il écrase celui qu'enverrait un
 * visiteur) ; nginx sert le dossier de ce site. Mettre en veille, réveiller ou retirer la mention : poser ou ôter un
 * fichier, sans recharger nginx ni toucher aux autres sites.
 */
import YAML from 'yaml';
import { dataDir } from '../utils/paths';
import { GRAINE_FOOTER_HTML, SLEEP_PAGE_HTML } from './graine-site';

export const GRAINE_SHARED_CONTAINER = 'idem-graine-web';
export const GRAINE_SHARED_IMAGE = 'nginx:alpine';
export const graineRoot = (): string => `${dataDir()}/graine`;
export const graineSiteDir = (uuid: string): string => `${graineRoot()}/sites/${uuid.toLowerCase()}`;
export const SITE_HEADER = 'X-Idem-Site';

const sq = (s: string) => s.replace(/'/g, "\\'");

/** La configuration de nginx : un serveur pour tous les sites, choisi par l'en-tête posé par Traefik. */
export function sharedNginxConf(): string {
  return [
    'server {',
    '  listen 80 default_server;',
    '  set $site $http_x_idem_site;',
    '  root /sites/$site/current/html;',
    '  index index.html;',
    '  gzip on;',
    '  gzip_vary on;',
    '  gzip_min_length 1024;',
    '  gzip_types text/css text/plain text/xml application/javascript application/json application/xml image/svg+xml;',
    '  add_header X-Content-Type-Options "nosniff" always;',
    '  error_page 503 @sleep;',
    '  location = /__idem_health { access_log off; return 204; }',
    '  location / {',
    // Un identifiant d'application, rien d'autre : pas de chemin glissé dans l'en-tête.
    '    if ($site !~ "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$") { return 404; }',
    '    if (-f /sites/$site/asleep) { return 503; }',
    '    if (-f /sites/$site/paid) { rewrite ^ /__paid$uri last; }',
    '    sub_filter_once on;',
    `    sub_filter '</body>' '${sq(GRAINE_FOOTER_HTML)}';`,
    '    try_files $uri $uri/ /index.html;',
    '  }',
    // Une offre payante : les mêmes fichiers, sans la mention « Créé avec IDEM ».
    '  location ^~ /__paid/ {',
    '    internal;',
    '    rewrite ^/__paid(.*)$ $1 break;',
    '    try_files $uri $uri/ @paid_index;',
    '  }',
    '  location @paid_index { rewrite ^ /index.html break; }',
    '  location @sleep {',
    '    root /sleep;',
    '    add_header X-Robots-Tag "noindex" always;',
    '    add_header Cache-Control "no-store" always;',
    '    rewrite ^ /index.html break;',
    '  }',
    '}',
    '',
  ].join('\n');
}

/** La page de veille commune. */
export const SHARED_SLEEP_PAGE = SLEEP_PAGE_HTML;

/** Le compose du serveur commun : sur le réseau du proxy, aucun port publié (seul Traefik le joint). */
export function sharedCompose(network?: string): string {
  // Le même réseau que les applications de ce serveur (celui que Traefik joint) ; aucun nom inventé.
  return YAML.stringify({
    services: {
      web: {
        image: GRAINE_SHARED_IMAGE,
        container_name: GRAINE_SHARED_CONTAINER,
        restart: 'unless-stopped',
        volumes: [`${graineRoot()}/sites:/sites:ro`, `${graineRoot()}/conf:/etc/nginx/conf.d:ro`, `${graineRoot()}/sleep:/sleep:ro`],
        labels: ['traefik.enable=false', 'ideploy.managed=graine-shared'],
        ...(network ? { networks: [network] } : {}),
        healthcheck: { test: ['CMD-SHELL', 'wget -q -O /dev/null http://127.0.0.1/__idem_health || exit 1'], interval: '30s', timeout: '5s', retries: 3 },
      },
    },
    ...(network ? { networks: { [network]: { external: true } } } : {}),
  });
}
