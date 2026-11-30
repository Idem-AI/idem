/**
 * Mise en ligne express d'un site DÉJÀ construit — ce qu'iCode envoie.
 *
 * Le chemin général construit une image par déploiement (`FROM nginx:alpine` +
 * `COPY dist`), la fait tourner à côté de la version en ligne (≥ 12 s),
 * remplace le conteneur, attend qu'il « tienne » (12 s + 15 s) et cherche son
 * port (jusqu'à 30 s). Pour des fichiers déjà prêts, tout cela ne protège rien :
 * il n'y a ni build qui puisse échouer, ni programme qui puisse planter.
 *
 * Ici le conteneur nginx est créé UNE fois, avec le dossier du site monté :
 *
 *   <workdir>/static/releases/<id>/html   une version (les fichiers reçus)
 *   <workdir>/static/current → releases/<id>   la version servie
 *   <workdir>/static/conf/default.conf     la configuration nginx
 *
 * Publier = déposer l'archive, la décompresser dans une nouvelle version, puis
 * basculer le lien `current` d'un seul `rename` (atomique : un visiteur voit
 * l'ancienne version ou la nouvelle, jamais un mélange). nginx lit les fichiers
 * à chaque requête : rien à redémarrer. Les versions précédentes restent sur le
 * disque (les 3 dernières) : revenir en arrière est un autre basculement.
 *
 * Deux allers-retours SSH au lieu d'une vingtaine : quelques secondes.
 */
import YAML from 'yaml';
import { writeFile, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { executeRemoteCommand, shellQuote, uploadRemoteFile } from '../ssh/ssh';
import { STATIC_NGINX_CONF } from '../docker/build-packs';
import { composeDirFile, composeProject, composeServiceName, generateComposeFile } from '../docker/compose';
import { writeFirewallFile } from '../services/firewall-file.service';
import { applyRoutes, retryPlatformCertificates } from '../services/routes-file.service';
import { ensureProxyReaches } from '../services/proxy-reach.service';
import logger from '../config/logger';
import { ApplicationRow, PrivateKeyRow, ServerRow } from '../models/ideploy.types';
import { buildSite, SiteBuild } from './static-build';
import pool from '../config/db.config';
import { SLEEP_NGINX_CONF, SLEEP_PAGE_HTML, staticConfForTier } from '../docker/graine-site';
import { pagesScript, reviewSite, splitPages } from '../services/site-review.client';
import { applySharedMeterState, isOnSharedServer } from './graine-shared-deploy';

/** Versions gardées sur le serveur : la servie et deux d'avant. */
const STATIC_RELEASES_KEPT = 3;
const STATIC_IMAGE = 'nginx:alpine';

/** La configuration du chemin général, servie depuis le dossier monté. */
export const FAST_STATIC_NGINX_CONF = STATIC_NGINX_CONF.replace('root /usr/share/nginx/html;', 'root /site/current/html;');

export { isPrebuiltStatic } from './prebuilt-static';

export interface FastStaticContext {
  deploymentUuid: string;
  app: ApplicationRow;
  server: ServerRow;
  key: PrivateKeyRow;
  workdir: string;
  archive: Buffer;
  labels?: string[];
  network?: string;
  log: (line: string) => Promise<void>;
  step: (label: string, fn: () => Promise<void>) => Promise<void>;
  markSwitched: () => void;
  /** The archive holds the project's sources: built on this server first (static-build.ts). */
  build?: SiteBuild;
}

/** Le compose du conteneur unique : nginx, le dossier du site et sa configuration montés en lecture seule. */
export function fastStaticCompose(app: ApplicationRow, siteDir: string, labels?: string[], network?: string): string {
  const base = YAML.parse(generateComposeFile(app, STATIC_IMAGE, labels, network, [], 80)) as {
    services: Record<string, Record<string, unknown>>;
  };
  const service = base.services[composeServiceName(app)];
  service.volumes = [`${siteDir}:/site:ro`, `${siteDir}/conf:/etc/nginx/conf.d:ro`];
  // Le site peut changer sous nginx sans qu'il soit relancé : la santé se lit par une requête.
  service.healthcheck = {
    test: ['CMD-SHELL', 'wget -q -O /dev/null http://127.0.0.1/ || exit 1'],
    interval: '30s',
    timeout: '5s',
    retries: 3,
    start_period: '5s',
  };
  return YAML.stringify(base);
}

export async function deployPrebuiltStatic(ctx: FastStaticContext): Promise<void> {
  // Un site gratuit (Graine), ou un site Graine passé à la Vitrine, est servi par le serveur web commun.
  {
    const state = await meterStateOf(ctx.app.uuid);
    if (state.tier === 'graine' || (state.tier === 'vitrine' && (await isOnSharedServer(ctx.server, ctx.key, ctx.app.uuid)))) {
      const { deploySharedStatic } = await import('./graine-shared-deploy');
      return deploySharedStatic(ctx, state);
    }
  }
  const { app, server, key, workdir, deploymentUuid, log } = ctx;
  const siteDir = `${workdir}/static`;
  const id = deploymentUuid.slice(0, 8);
  const release = `releases/${id}`;
  const publish = (app.publish_directory ?? 'dist').replace(/^\.?\/+|\/+$/g, '') || 'dist';
  const compose = fastStaticCompose(app, siteDir, ctx.labels, ctx.network);
  const project = composeProject(app);
  const service = composeServiceName(app);
  const q = shellQuote;

  await log('Prebuilt site: published as files, without building an image.');
  let confChanged = false;

  // The firewall file and the routes do not depend on the files: written while
  // the archive travels, not after. On a first publish the address was usually
  // prepared when iCode's window opened (address-reservation.service), so the
  // DNS wait returns at once. Awaited before the switch; a failure surfaces there.
  const routing = (async () => {
    await writeFirewallFile(server, key, app);
    return applyRoutes(server, key, app, { port: 80, waitForPlatformDnsMs: 90_000 });
  })();
  routing.catch(() => undefined);

  // La configuration nginx : réécrite seulement si elle a changé (le dossier est monté, nginx la relit au reload).
  // Elle dépend de l'offre tenue par IDEM : mention « Créé avec IDEM » sur Graine, page de veille si le site dort.
  const meter = await meterStateOf(app.uuid);
  const conf = Buffer.from(meter.status === 'active' ? staticConfForTier(meter.tier) : SLEEP_NGINX_CONF, 'utf8').toString('base64');
  const confScript = [
    `echo ${conf} | base64 -d > conf/default.conf.new`,
    'if cmp -s conf/default.conf.new conf/default.conf; then rm -f conf/default.conf.new; echo CONF_SAME; else mv -f conf/default.conf.new conf/default.conf; echo CONF_CHANGED; fi',
  ];

  // 1. Les fichiers, dans une nouvelle version (rien de ce qui est servi ne change encore).
  if (ctx.build) {
    const build = ctx.build;
    await ctx.step('Building the site', async () => {
      const prepared = await executeRemoteCommand(server, key, `mkdir -p ${q(`${siteDir}/releases`)} ${q(`${siteDir}/conf`)}`, { noRetry: true });
      if (prepared.exitCode !== 0) throw new Error(`Failed to prepare the site directory: ${prepared.stderr.slice(0, 300)}`);
      await buildSite({
        deploymentUuid,
        app,
        server,
        key,
        workdir,
        archive: ctx.archive,
        build,
        outputDir: `${siteDir}/${release}/html`,
        publish,
        log,
      });
      const r = await executeRemoteCommand(
        server,
        key,
        ['set -e', `cd ${q(siteDir)}`, ...confScript, `echo FILES=$(find ${q(`${release}/html`)} -type f | wc -l)`].join('\n'),
        { noRetry: true }
      );
      if (r.exitCode !== 0) throw new Error(`Preparing the site failed: ${(r.stderr || r.stdout).slice(0, 300)}`);
      const files = /FILES=\s*(\d+)/.exec(r.stdout)?.[1];
      if (files) await log(`${files} files built.`);
      confChanged = /CONF_CHANGED/.test(r.stdout);
    });
  } else await ctx.step('Uploading the site', async () => {
    const localArchive = join(tmpdir(), `ideploy-site-${deploymentUuid}.tgz`);
    const remoteArchive = `${siteDir}/incoming-${id}.tgz`;
    await writeFile(localArchive, ctx.archive);
    try {
      const prepared = await executeRemoteCommand(server, key, `mkdir -p ${q(`${siteDir}/releases`)} ${q(`${siteDir}/conf`)}`, { noRetry: true });
      if (prepared.exitCode !== 0) throw new Error(`Failed to prepare the site directory: ${prepared.stderr.slice(0, 300)}`);
      await uploadRemoteFile(server, key, localArchive, remoteArchive);
    } finally {
      await rm(localArchive, { force: true });
    }

    const script = [
      'set -e',
      `cd ${q(siteDir)}`,
      `R=${q(release)}`,
      'rm -rf "$R" && mkdir -p "$R/x"',
      `tar xzf ${q(`incoming-${id}.tgz`)} -C "$R/x" && rm -f ${q(`incoming-${id}.tgz`)}`,
      // Le dossier publié (`dist/`), ou les fichiers à la racine de l'archive.
      `if [ -f "$R/x/${publish}/index.html" ]; then mv "$R/x/${publish}" "$R/html"; elif [ -f "$R/x/index.html" ]; then mv "$R/x" "$R/html"; else echo "NO_INDEX" >&2; exit 3; fi`,
      'rm -rf "$R/x"',
      'chmod -R a+rX "$R/html"',
      ...confScript,
      'echo FILES=$(find "$R/html" -type f | wc -l)',
    ].join('\n');
    const r = await executeRemoteCommand(server, key, script, { noRetry: true });
    if (r.exitCode === 3 || /NO_INDEX/.test(r.stderr)) {
      throw new Error(`The site has no index.html (looked in ${publish}/ and at the root of the files sent).`);
    }
    if (r.exitCode !== 0) throw new Error(`Unpacking the site failed: ${(r.stderr || r.stdout).slice(0, 300)}`);
    const files = /FILES=\s*(\d+)/.exec(r.stdout)?.[1];
    if (files) await log(`${files} files received.`);
    confChanged = /CONF_CHANGED/.test(r.stdout);
  });

  // 1 bis. Un site gratuit (Graine) est relu avant d'être servi : imitation d'une organisation, codes secrets demandés.
  if (meter.tier === 'graine') {
    await ctx.step('Reviewing the free site', async () => {
      const read = await executeRemoteCommand(server, key, pagesScript(`${siteDir}/${release}/html`), { noRetry: true });
      const outcome = await reviewSite(app.uuid, app.fqdn?.split(',')[0]?.replace(/^https?:\/\//, '') || undefined, splitPages(read.stdout));
      if (outcome.verdict === 'block') {
        // La version refusée n'est jamais servie : elle est retirée, la version en ligne reste.
        await executeRemoteCommand(server, key, `rm -rf ${q(`${siteDir}/${release}`)}`, { noRetry: true }).catch(() => undefined);
        throw new Error(
          `Publication refused for a free site: ${outcome.reason || 'it looks like an imitation of an organisation or asks for secret codes.'} ` +
            'If this is a mistake, write to IDEM from the contact page.'
        );
      }
      await log(outcome.verdict === 'ok' ? '✓ Free site reviewed.' : 'Review unavailable: published without review (logged as critical).');
    });
  }

  // 2. Le conteneur unique : créé s'il n'existe pas (ou si son compose a changé), sinon laissé tel quel.
  ctx.markSwitched();
  await ctx.step('Switching to the new version', async () => {
    const { routed, waiting } = await routing;
    if (routed.length) await log(`Routes: ${routed.join(', ')}`);
    if (waiting.length) await log(`Waiting for DNS (not routed yet): ${waiting.join(', ')} — see Settings › domain.`);

    const b64 = Buffer.from(compose, 'utf8').toString('base64');
    const script = [
      'set -e',
      `cd ${q(workdir)}`,
      // La bascule : un lien temporaire renommé par-dessus l'ancien (rename(2), atomique).
      `ln -sfn ${q(release)} ${q(`${siteDir}/current.next`)}`,
      `mv -Tf ${q(`${siteDir}/current.next`)} ${q(`${siteDir}/current`)}`,
      `echo ${b64} | base64 -d > docker-compose.yml.next`,
      `RUNNING=$(docker ps -q -f ${q(`name=^${service}$`)})`,
      'if [ -n "$RUNNING" ] && cmp -s docker-compose.yml.next docker-compose.yml; then',
      '  rm -f docker-compose.yml.next; echo CONTAINER_KEPT',
      'else',
      '  mv -f docker-compose.yml.next docker-compose.yml',
      `  docker compose -p ${q(project)} up -d --remove-orphans 2>&1 || { docker compose -p ${q(project)} down --remove-orphans 2>/dev/null; docker compose -p ${q(project)} up -d --remove-orphans 2>&1; }`,
      '  echo CONTAINER_STARTED',
      'fi',
      `echo ${q(workdir)} > ${q(composeDirFile(app))}`,
    ].join('\n');
    const r = await executeRemoteCommand(server, key, script, { noRetry: true, onData: (c) => log(c) });
    if (r.exitCode !== 0) throw new Error(`Switching failed: ${(r.stderr || r.stdout).trim().slice(0, 300)}`);
    if (/CONTAINER_KEPT/.test(r.stdout) && confChanged) {
      await executeRemoteCommand(server, key, `docker exec ${q(service)} nginx -s reload`, { noRetry: true }).catch(() => undefined);
    }
    await log(/CONTAINER_KEPT/.test(r.stdout) ? 'Same server, new files: nothing to restart.' : 'Site server started.');
  });

  // 3. Le site répond : une vraie requête, depuis le conteneur. Quelques dixièmes de seconde d'habitude.
  await ctx.step('Checking the site answers', async () => {
    const probe =
      `for i in $(seq 1 30); do ` +
      `docker exec ${q(service)} wget -q -O /dev/null http://127.0.0.1/ 2>/dev/null && { echo OK; exit 0; }; sleep 0.5; ` +
      `done; docker logs --tail 40 ${q(service)} 2>&1; exit 1`;
    const r = await executeRemoteCommand(server, key, probe, { noRetry: true });
    if (r.exitCode !== 0) {
      // L'ancienne version reprend la main.
      await executeRemoteCommand(
        server,
        key,
        `cd ${q(siteDir)} && P=$(ls -1t releases | grep -vx ${q(id)} | head -n 1) && [ -n "$P" ] && ln -sfn "releases/$P" current.next && mv -Tf current.next current`,
        { noRetry: true }
      ).catch(() => undefined);
      throw new Error(`The site server did not answer.\n${(r.stdout || r.stderr).slice(-1500)}`);
    }
    await log('✓ The site answers.');
  });

  // 3 bis. …et le proxy le joint : ce que voit le visiteur. Sans ce contrôle, un conteneur hors du réseau partagé
  // passait le contrôle ci-dessus (fait depuis le conteneur) et le site affichait « Bad Gateway » (30/11/2026).
  if (ctx.network) {
    const network = ctx.network;
    await ctx.step('Checking the proxy reaches the site', async () => {
      const reach = await ensureProxyReaches(server, key, service, 80, network);
      if (reach.status === 'ok') {
        await log(reach.repaired ? '✓ The proxy reaches the site (reconnected to its network).' : '✓ The proxy reaches the site.');
        return;
      }
      if (reach.status === 'unknown') {
        await log(`Proxy check skipped: ${reach.detail || 'no answer'}.`);
        return;
      }
      logger.error('Proxy cannot reach a deployed site', { event: 'deploy.proxy_unreachable', appUuid: app.uuid, detail: reach.detail, alert: 'critical' });
      throw new Error(`The site is running but the proxy cannot reach it: visitors would see "Bad Gateway".\n${reach.detail}`);
    });
  }

  // Une adresse dont le certificat avait échoué avant ce correctif : redemandé une fois.
  void retryPlatformCertificates(server, key, app, 80);

  // 4. Le ménage, sans attendre : les vieilles versions, et les images du chemin général d'avant.
  void executeRemoteCommand(
    server,
    key,
    `cd ${q(`${siteDir}/releases`)} && ls -1t | grep -vx ${q(id)} | tail -n +${STATIC_RELEASES_KEPT} | xargs -r rm -rf; ` +
      `rm -rf ${q(`${workdir}/releases`)} ${q(`${workdir}/src`)}; ` +
      `docker images ${q(`ideploy-${app.uuid.toLowerCase()}`)} -q | xargs -r docker rmi >/dev/null 2>&1; true`,
    { noRetry: true }
  ).catch(() => undefined);
}

/** L'état voulu par IDEM pour une application (`idem_app_meters`) ; sans ligne, un site actif sans offre gratuite. */
export async function meterStateOf(uuid: string): Promise<{ status: 'active' | 'asleep' | 'archived'; tier: string | null }> {
  try {
    const { rows } = await pool.query<{ status: 'active' | 'asleep' | 'archived'; tier: string | null }>(
      'SELECT status, tier FROM idem_app_meters WHERE lower(application_uuid) = lower($1)',
      [uuid]
    );
    return rows[0] ?? { status: 'active', tier: null };
  } catch {
    return { status: 'active', tier: null };
  }
}

/**
 * Applique la veille, le réveil ou un changement d'offre à un site de la voie rapide, sans arrêter son conteneur :
 * seule la configuration nginx change (page de veille en 503 non indexable, ou le site avec ou sans la mention
 * Graine), puis nginx la relit. Rend `false` si l'application n'est pas servie par la voie rapide : l'appelant
 * l'arrête ou la relance alors comme les autres.
 */
export async function applyStaticMeterState(
  app: ApplicationRow,
  server: ServerRow,
  key: PrivateKeyRow,
  state: { status: 'active' | 'asleep' | 'archived'; tier: string | null }
): Promise<{ handled: boolean; success: boolean; output: string }> {
  // Un site du serveur commun des sites gratuits : un fichier témoin suffit.
  const shared = await applySharedMeterState(server, key, app.uuid, state);
  if (shared.handled) return shared;
  const q = shellQuote;
  const service = composeServiceName(app);
  const project = composeProject(app);
  const conf = state.status === 'active' ? staticConfForTier(state.tier) : SLEEP_NGINX_CONF;
  const confB64 = Buffer.from(conf, 'utf8').toString('base64');
  const pageB64 = Buffer.from(SLEEP_PAGE_HTML, 'utf8').toString('base64');
  const script = [
    `DIR=$(cat ${q(composeDirFile(app))} 2>/dev/null) || DIR=""`,
    '[ -n "$DIR" ] && [ -L "$DIR/static/current" ] && [ -d "$DIR/static/conf" ] || { echo NOT_STATIC; exit 0; }',
    'set -e',
    'cd "$DIR/static"',
    'mkdir -p sleep/html',
    `echo ${pageB64} | base64 -d > sleep/html/index.html`,
    'chmod -R a+rX sleep',
    `echo ${confB64} | base64 -d > conf/default.conf.new`,
    'mv -f conf/default.conf.new conf/default.conf',
    'cd "$DIR"',
    `if [ -z "$(docker ps -q -f ${q(`name=^${service}$`)})" ]; then docker compose -p ${q(project)} up -d 2>&1; else docker exec ${q(service)} nginx -s reload 2>&1; fi`,
    'echo STATIC_APPLIED',
  ].join('\n');
  const r = await executeRemoteCommand(server, key, script, { noRetry: true });
  if (/NOT_STATIC/.test(r.stdout)) return { handled: false, success: false, output: '' };
  return { handled: true, success: r.exitCode === 0 && /STATIC_APPLIED/.test(r.stdout), output: r.stdout + r.stderr };
}
