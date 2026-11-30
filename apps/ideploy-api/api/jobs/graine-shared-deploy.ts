/**
 * Mise en ligne d'un site sur le serveur web commun des sites gratuits (docker/graine-shared.ts) — plan du 29/11/2026,
 * fichier 16 § 5 : la voie rapide (dépôt, version, bascule atomique d'un lien), sans conteneur propre au site.
 *
 * Servis ici : les sites Graine, et un site Graine passé à la Vitrine (même serveur, sans la mention). Une application
 * avec serveur garde ses machines à elle.
 */
import { rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { executeRemoteCommand, shellQuote, uploadRemoteFile } from '../ssh/ssh';
import { composeDirFile, composeProject } from '../docker/compose';
import { GRAINE_SHARED_CONTAINER, graineRoot, graineSiteDir, SHARED_SLEEP_PAGE, sharedCompose, sharedNginxConf, SITE_HEADER } from '../docker/graine-shared';
import { writeFirewallFile } from '../services/firewall-file.service';
import { applyRoutes } from '../services/routes-file.service';
import { ensureProxyReaches } from '../services/proxy-reach.service';
import logger from '../config/logger';
import { pagesScript, reviewSite, splitPages } from '../services/site-review.client';
import { buildSite } from './static-build';
import type { FastStaticContext } from './static-fast-path';

const q = shellQuote;
const RELEASES_KEPT = 3;

/** Le serveur commun, créé s'il n'existe pas ; sa configuration réécrite si elle a changé (puis relue par nginx). */
export async function ensureSharedServer(server: FastStaticContext['server'], key: FastStaticContext['key'], network?: string): Promise<void> {
  const root = graineRoot();
  const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');
  const script = [
    'set -e',
    `mkdir -p ${q(`${root}/sites`)} ${q(`${root}/conf`)} ${q(`${root}/sleep`)}`,
    `cd ${q(root)}`,
    `echo ${b64(sharedNginxConf())} | base64 -d > conf/default.conf.new`,
    'if cmp -s conf/default.conf.new conf/default.conf; then rm -f conf/default.conf.new; CONF=same; else mv -f conf/default.conf.new conf/default.conf; CONF=changed; fi',
    `echo ${b64(SHARED_SLEEP_PAGE)} | base64 -d > sleep/index.html`,
    `echo ${b64(sharedCompose(network))} | base64 -d > docker-compose.yml.next`,
    `RUNNING=$(docker ps -q -f ${q(`name=^${GRAINE_SHARED_CONTAINER}$`)})`,
    'if [ -n "$RUNNING" ] && cmp -s docker-compose.yml.next docker-compose.yml; then',
    '  rm -f docker-compose.yml.next',
    `  if [ "$CONF" = changed ]; then docker exec ${q(GRAINE_SHARED_CONTAINER)} nginx -s reload; fi`,
    'else',
    '  mv -f docker-compose.yml.next docker-compose.yml',
    '  docker compose -p idem-graine up -d 2>&1',
    'fi',
    'echo SHARED_READY',
  ].join('\n');
  const r = await executeRemoteCommand(server, key, script, { noRetry: true });
  if (r.exitCode !== 0 || !/SHARED_READY/.test(r.stdout)) throw new Error(`Shared web server not ready: ${(r.stderr || r.stdout).slice(0, 300)}`);
}

export async function deploySharedStatic(ctx: FastStaticContext, meter: { status: string; tier: string | null }): Promise<void> {
  const { app, server, key, deploymentUuid, log } = ctx;
  const siteDir = graineSiteDir(app.uuid);
  const id = deploymentUuid.slice(0, 8);
  const release = `releases/${id}`;
  const publish = (app.publish_directory ?? 'dist').replace(/^\.?\/+|\/+$/g, '') || 'dist';

  await log('Free site: published on the shared web server, without a container of its own.');
  await ctx.step('Preparing the shared web server', () => ensureSharedServer(server, key, ctx.network));

  // Les routes ne dépendent pas des fichiers : écrites pendant que l'archive voyage.
  const routing = (async () => {
    await writeFirewallFile(server, key, app);
    return applyRoutes(server, key, app, { waitForPlatformDnsMs: 90_000, shared: { target: `${GRAINE_SHARED_CONTAINER}:80`, header: { name: SITE_HEADER, value: app.uuid.toLowerCase() } } });
  })();
  routing.catch(() => undefined);

  // 1. Les fichiers, dans une nouvelle version.
  if (ctx.build) {
    const build = ctx.build;
    await ctx.step('Building the site', async () => {
      await executeRemoteCommand(server, key, `mkdir -p ${q(`${siteDir}/releases`)}`, { noRetry: true });
      await buildSite({ deploymentUuid, app, server, key, workdir: ctx.workdir, archive: ctx.archive, build, outputDir: `${siteDir}/${release}/html`, publish, log });
    });
  } else {
    await ctx.step('Uploading the site', async () => {
      const local = join(tmpdir(), `ideploy-site-${deploymentUuid}.tgz`);
      const remote = `${siteDir}/incoming-${id}.tgz`;
      await writeFile(local, ctx.archive);
      try {
        await executeRemoteCommand(server, key, `mkdir -p ${q(`${siteDir}/releases`)}`, { noRetry: true });
        await uploadRemoteFile(server, key, local, remote);
      } finally {
        await rm(local, { force: true });
      }
      const r = await executeRemoteCommand(
        server,
        key,
        [
          'set -e',
          `cd ${q(siteDir)}`,
          `R=${q(release)}`,
          'rm -rf "$R" && mkdir -p "$R/x"',
          `tar xzf ${q(`incoming-${id}.tgz`)} -C "$R/x" && rm -f ${q(`incoming-${id}.tgz`)}`,
          `if [ -f "$R/x/${publish}/index.html" ]; then mv "$R/x/${publish}" "$R/html"; elif [ -f "$R/x/index.html" ]; then mv "$R/x" "$R/html"; else echo NO_INDEX >&2; exit 3; fi`,
          'rm -rf "$R/x"',
          'chmod -R a+rX "$R/html"',
          'echo FILES=$(find "$R/html" -type f | wc -l)',
        ].join('\n'),
        { noRetry: true },
      );
      if (r.exitCode === 3) throw new Error(`The site has no index.html (looked in ${publish}/ and at the root of the files sent).`);
      if (r.exitCode !== 0) throw new Error(`Unpacking the site failed: ${(r.stderr || r.stdout).slice(0, 300)}`);
      const files = /FILES=\s*(\d+)/.exec(r.stdout)?.[1];
      if (files) await log(`${files} files received.`);
    });
  }

  // 1 bis. Relecture anti-hameçonnage d'un site gratuit, avant qu'il soit servi.
  if (meter.tier === 'graine') {
    await ctx.step('Reviewing the free site', async () => {
      const read = await executeRemoteCommand(server, key, pagesScript(`${siteDir}/${release}/html`), { noRetry: true });
      const outcome = await reviewSite(app.uuid, app.fqdn?.split(',')[0]?.replace(/^https?:\/\//, '') || undefined, splitPages(read.stdout));
      if (outcome.verdict === 'block') {
        await executeRemoteCommand(server, key, `rm -rf ${q(`${siteDir}/${release}`)}`, { noRetry: true }).catch(() => undefined);
        throw new Error(`Publication refused for a free site: ${outcome.reason || 'it looks like an imitation of an organisation or asks for secret codes.'} If this is a mistake, write to IDEM from the contact page.`);
      }
      await log(outcome.verdict === 'ok' ? '✓ Free site reviewed.' : 'Review unavailable: published without review (logged as critical).');
    });
  }

  // 2. La bascule : le lien `current`, et l'état voulu par IDEM (mention, veille) en fichiers témoins.
  ctx.markSwitched();
  await ctx.step('Switching to the new version', async () => {
    const { routed, waiting } = await routing;
    if (routed.length) await log(`Routes: ${routed.join(', ')}`);
    if (waiting.length) await log(`Waiting for DNS (not routed yet): ${waiting.join(', ')} — see Settings › domain.`);
    const project = composeProject(app);
    const r = await executeRemoteCommand(
      server,
      key,
      [
        'set -e',
        `cd ${q(siteDir)}`,
        `ln -sfn ${q(release)} current.next && mv -Tf current.next current`,
        meter.tier === 'graine' ? 'rm -f paid' : 'touch paid',
        meter.status === 'active' ? 'rm -f asleep' : 'touch asleep',
        // Le conteneur propre d'avant (voie rapide), s'il existait, n'a plus rien à servir.
        `OLD=$(cat ${q(composeDirFile(app))} 2>/dev/null || true); if [ -n "$OLD" ] && [ -f "$OLD/docker-compose.yml" ]; then (cd "$OLD" && docker compose -p ${q(project)} down --remove-orphans >/dev/null 2>&1 || true); fi`,
        'echo SWITCHED',
      ].join('\n'),
      { noRetry: true },
    );
    if (r.exitCode !== 0 || !/SWITCHED/.test(r.stdout)) throw new Error(`Switching failed: ${(r.stderr || r.stdout).slice(0, 300)}`);
  });

  // 3. Le site répond, par le serveur commun, avec son en-tête.
  await ctx.step('Checking the site answers', async () => {
    const probe = `docker exec ${q(GRAINE_SHARED_CONTAINER)} wget -q -O /dev/null --header ${q(`${SITE_HEADER}: ${app.uuid.toLowerCase()}`)} http://127.0.0.1/ && echo OK`;
    const r = await executeRemoteCommand(server, key, probe, { noRetry: true });
    if (!/OK/.test(r.stdout) && meter.status === 'active') {
      await executeRemoteCommand(server, key, `cd ${q(siteDir)} && P=$(ls -1t releases | grep -vx ${q(id)} | head -n 1) && [ -n "$P" ] && ln -sfn "releases/$P" current.next && mv -Tf current.next current`, { noRetry: true }).catch(() => undefined);
      throw new Error('The shared web server did not answer for this site.');
    }
    await log('✓ The site answers.');
  });

  // 3 bis. …et le proxy joint le serveur commun : ce que voit le visiteur (« Bad Gateway » sinon, 30/11/2026).
  if (ctx.network) {
    const network = ctx.network;
    await ctx.step('Checking the proxy reaches the site', async () => {
      const reach = await ensureProxyReaches(server, key, GRAINE_SHARED_CONTAINER, 80, network);
      if (reach.status === 'ok') {
        await log(reach.repaired ? '✓ The proxy reaches the site (reconnected to its network).' : '✓ The proxy reaches the site.');
        return;
      }
      if (reach.status === 'unknown') {
        await log(`Proxy check skipped: ${reach.detail || 'no answer'}.`);
        return;
      }
      logger.error('Proxy cannot reach the shared web server', { event: 'deploy.proxy_unreachable', appUuid: app.uuid, detail: reach.detail, alert: 'critical' });
      throw new Error(`The site is running but the proxy cannot reach it: visitors would see "Bad Gateway".\n${reach.detail}`);
    });
  }

  // 4. Le ménage : les vieilles versions.
  void executeRemoteCommand(server, key, `cd ${q(`${siteDir}/releases`)} && ls -1t | grep -vx ${q(id)} | tail -n +${RELEASES_KEPT} | xargs -r rm -rf; true`, { noRetry: true }).catch(() => undefined);
}

/**
 * Veille, réveil, offre changée d'un site du serveur commun : un fichier témoin, sans recharger nginx. `false` si le
 * site n'est pas sur le serveur commun.
 */
export async function applySharedMeterState(
  server: FastStaticContext['server'],
  key: FastStaticContext['key'],
  uuid: string,
  state: { status: string; tier: string | null },
): Promise<{ handled: boolean; success: boolean; output: string }> {
  const dir = graineSiteDir(uuid);
  const r = await executeRemoteCommand(
    server,
    key,
    [
      `[ -L ${q(`${dir}/current`)} ] || { echo NOT_SHARED; exit 0; }`,
      `cd ${q(dir)}`,
      state.status === 'active' ? 'rm -f asleep' : 'touch asleep',
      state.tier === 'graine' ? 'rm -f paid' : 'touch paid',
      'echo SHARED_APPLIED',
    ].join('\n'),
    { noRetry: true },
  );
  if (/NOT_SHARED/.test(r.stdout)) return { handled: false, success: false, output: '' };
  return { handled: true, success: r.exitCode === 0 && /SHARED_APPLIED/.test(r.stdout), output: r.stdout + r.stderr };
}

/** Le site est-il déjà servi par le serveur commun ? */
export async function isOnSharedServer(server: FastStaticContext['server'], key: FastStaticContext['key'], uuid: string): Promise<boolean> {
  const r = await executeRemoteCommand(server, key, `[ -L ${q(`${graineSiteDir(uuid)}/current`)} ] && echo SHARED || true`, { noRetry: true });
  return /SHARED/.test(r.stdout);
}
