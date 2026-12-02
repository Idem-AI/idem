/**
 * Startup migration: `monapp.idem.africa` → `monapp.ideploy.site`.
 *
 * iDeploy used to give applications their free address under `idem.africa`.
 * It now gives them `ideploy.site` (see config/platform-domain.config.ts). At
 * every start this job looks for applications still answering at a
 * `<name>.idem.africa` address, and moves each one:
 *
 *   1. the same name is claimed on ideploy.site (`buni.idem.africa` →
 *      `buni.ideploy.site`); a short id is added only if it is taken;
 *   2. the new address takes the old one's place in `fqdn` (first stays first);
 *   3. the proxy is told now when the application's routes allow it,
 *      otherwise a deployment is started — never "at the next deploy";
 *   4. the old record is removed from the idem.africa zone.
 *
 * No email is sent, neither to owners nor to the team (the migration was checked
 * by hand): the outcome is in the logs.
 *
 * The first version (6d10fd36a) never ran in production: it waited for
 * `IDEPLOY_PLATFORM_DOMAIN` to be changed in the `.env`, which nobody did, and
 * it rewrote `fqdn` without telling the proxy.
 *
 * Best-effort and idempotent: a failure for one application is logged and
 * retried at the next start; the server always starts.
 */
import { randomBytes } from 'crypto';
import pool from '../config/db.config';
import logger from '../config/logger';
import redis from '../config/redis.config';
import { LEGACY_PLATFORM_DOMAIN, PLATFORM_DOMAIN } from '../config/platform-domain.config';
import { RESERVED_LABELS, claimPlatformHost, releasePlatformHost } from './platform-domain.service';
import { getDnsProvider, getLegacyDnsProvider } from './dns/namecheap.client';
import { getServerForDestination } from './domain.service';

/** Several processes start together (API, workers): one of them runs the migration. */
const RUN_LOCK_KEY = 'ideploy:domain-migration:run';
const RUN_LOCK_TTL_MS = 30 * 60 * 1000;

export interface AppToMigrate {
  id: number;
  uuid: string;
  name: string;
  fqdn: string;
  teamId: number;
  destinationId: number | null;
  status: string | null;
  routesFileAt: string | null;
  /** The `idem.africa` address to move, e.g. `buni.idem.africa`. */
  oldHost: string;
}

export type MigrationOutcome =
  | { status: 'migrated'; newHost: string; applied: 'routed' | 'redeploying' | 'next_start' }
  | { status: 'failed'; reason: string };

export interface MigrationEntry {
  app: AppToMigrate;
  outcome: MigrationOutcome;
}

export interface MigrationReport {
  state: 'nothing_to_do' | 'succeeded' | 'partial' | 'failed';
  entries: MigrationEntry[];
  /** Set when the migration could not even start (Namecheap not configured, database unreadable). */
  blocker?: string;
}

const LEGACY_HOST = new RegExp(`^([a-z0-9](?:[a-z0-9-]*[a-z0-9])?)\\.${LEGACY_PLATFORM_DOMAIN.replace('.', '\\.')}$`);

/** Bare host of one `fqdn` entry. */
const hostOf = (part: string) => part.trim().replace(/^https?:\/\//i, '').replace(/[/:].*$/, '').toLowerCase();

/**
 * The address iDeploy gave this application under idem.africa, if any: one
 * label (`buni.idem.africa`, never `www.buni.idem.africa`, which a user typed),
 * outside IDEM's own names (`console`, `api`…).
 */
export function legacyHostOf(fqdn: string): string | null {
  for (const part of fqdn.split(',')) {
    const host = hostOf(part);
    const label = LEGACY_HOST.exec(host)?.[1];
    if (label && !RESERVED_LABELS.has(label)) return host;
  }
  return null;
}

/** `fqdn` with `oldHost` replaced by `newHost`, at the same place, scheme and path kept. */
export function rewriteFqdn(fqdn: string, oldHost: string, newHost: string): string {
  const parts = fqdn
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  const already = parts.some((part) => hostOf(part) === newHost);
  return parts
    .flatMap((part) => {
      if (hostOf(part) !== oldHost) return [part];
      if (already) return [];
      const scheme = /^http:\/\//i.test(part) ? 'http://' : 'https://';
      const rest = part.replace(/^https?:\/\//i, '').slice(oldHost.length);
      return [`${scheme}${newHost}${rest}`];
    })
    .join(',');
}

/** Applications still answering at a `<name>.idem.africa` address. */
export async function findApplicationsToMigrate(): Promise<AppToMigrate[]> {
  const { rows } = await pool.query(
    `SELECT a.id, a.uuid, a.name, a.fqdn, a.destination_id, a.status, a.routes_file_at, p.team_id
       FROM applications a
       JOIN environments e ON e.id = a.environment_id
       JOIN projects p     ON p.id = e.project_id
      WHERE a.fqdn ILIKE $1
      ORDER BY a.id ASC`,
    [`%.${LEGACY_PLATFORM_DOMAIN}%`]
  );
  return rows.flatMap((r) => {
    const oldHost = legacyHostOf(String(r.fqdn ?? ''));
    if (!oldHost) return [];
    return [
      {
        id: Number(r.id),
        uuid: String(r.uuid),
        name: String(r.name),
        fqdn: String(r.fqdn),
        teamId: Number(r.team_id),
        destinationId: r.destination_id === null ? null : Number(r.destination_id),
        status: r.status ? String(r.status) : null,
        routesFileAt: r.routes_file_at ? String(r.routes_file_at) : null,
        oldHost,
      },
    ];
  });
}

/** The proxy serves the new address now, or a deployment is started to do it. */
async function applyNewAddress(app: AppToMigrate): Promise<'routed' | 'redeploying' | 'next_start'> {
  const { applyDomainsLive } = await import('./domain-options.service');
  // The new record was written a moment ago: routed before the zone served it, the address was left out of the
  // routes file, and the old one too since `fqdn` no longer names it — both answered 404 (30/11/2026).
  const live = await applyDomainsLive(app.teamId, app.uuid, { waitForPlatformDnsMs: 90_000 }).catch((err) => {
    logger.warn('Domain migration: routes not applied live', { event: 'domain_migration.routes_failed', appUuid: app.uuid, reason: (err as Error).message });
    return { applied: false as const };
  });
  if (live.applied) return 'routed';
  // A stopped application is served again at its next start, with the new address.
  if (!app.status || app.status === 'exited') return 'next_start';
  const appService = await import('./application.service');
  const deploymentService = await import('./deployment.service');
  const fresh = await appService.getApplicationById(app.id);
  if (!fresh) return 'next_start';
  await deploymentService.createDeployment(fresh, app.teamId, {});
  return 'redeploying';
}

/** Move one application. Never throws. */
export async function migrateApplication(app: AppToMigrate): Promise<MigrationOutcome> {
  try {
    const server = app.destinationId ? await getServerForDestination(app.destinationId) : null;
    if (!server) return { status: 'failed', reason: 'Aucun serveur rattaché à l’application.' };

    const label = app.oldHost.slice(0, -(LEGACY_PLATFORM_DOMAIN.length + 1));
    const newHost = await claimPlatformHost(app.name, server.ip, { label, excludeApplicationId: app.id });
    if (!newHost) return { status: 'failed', reason: `L’adresse ${label}.${PLATFORM_DOMAIN} n’a pas pu être créée chez Namecheap.` };

    const newFqdn = rewriteFqdn(app.fqdn, app.oldHost, newHost);
    // Only if nobody changed the addresses meanwhile: otherwise the next start tries again.
    const { rowCount } = await pool.query('UPDATE applications SET fqdn = $1, updated_at = now() WHERE id = $2 AND fqdn = $3', [newFqdn, app.id, app.fqdn]);
    if (!rowCount) {
      await releasePlatformHost(newHost);
      return { status: 'failed', reason: 'Les adresses de l’application ont changé pendant la migration ; nouvel essai au prochain démarrage.' };
    }

    const applied = await applyNewAddress(app).catch((err) => {
      logger.warn('Domain migration: new address not applied', { event: 'domain_migration.apply_failed', appUuid: app.uuid, reason: (err as Error).message });
      return 'next_start' as const;
    });
    // The old record goes: users' applications do not stay under idem.africa.
    await releasePlatformHost(app.oldHost, getLegacyDnsProvider());

    logger.info('Domain migration: application migrated', {
      event: 'domain_migration.migrated',
      appUuid: app.uuid,
      oldHost: app.oldHost,
      newHost,
      applied,
    });
    return { status: 'migrated', newHost, applied };
  } catch (err) {
    logger.error('Domain migration: application not migrated', { event: 'domain_migration.error', appUuid: app.uuid, reason: (err as Error).message });
    return { status: 'failed', reason: (err as Error).message };
  }
}

// ── Run ─────────────────────────────────────────────────────────────────────

/** Move every application still under idem.africa, Returns what happened. */
export async function migrateAll(): Promise<MigrationReport> {
  let apps: AppToMigrate[];
  try {
    apps = await findApplicationsToMigrate();
  } catch (err) {
    return { state: 'failed', entries: [], blocker: `la base iDeploy n’a pas pu être lue (${(err as Error).message}).` };
  }
  if (apps.length === 0) return { state: 'nothing_to_do', entries: [] };

  if (!getDnsProvider()) {
    return {
      state: 'failed',
      entries: apps.map((app) => ({ app, outcome: { status: 'failed', reason: 'Compte Namecheap non configuré (NAMECHEAP_*).' } })),
      blocker: `le compte Namecheap n’est pas configuré (NAMECHEAP_API_USER, NAMECHEAP_API_KEY, NAMECHEAP_CLIENT_IP) : ${apps.length} application(s) restent sur ${LEGACY_PLATFORM_DOMAIN}.`,
    };
  }

  logger.info(`Domain migration: ${apps.length} application(s) to move to ${PLATFORM_DOMAIN}`, { event: 'domain_migration.started', count: apps.length });
  const entries: MigrationEntry[] = [];
  // One after the other: every write rewrites a whole Namecheap zone, under one lock.
  for (const app of apps) entries.push({ app, outcome: await migrateApplication(app) });

  const migrated = entries.filter((e) => e.outcome.status === 'migrated').length;
  const state = migrated === entries.length ? 'succeeded' : migrated === 0 ? 'failed' : 'partial';
  logger.info(`Domain migration done: ${migrated} moved, ${entries.length - migrated} failed`, {
    event: 'domain_migration.done',
    migrated,
    failed: entries.length - migrated,
    ...(state !== 'succeeded' ? { alert: 'critical' } : {}),
  });
  return { state, entries };
}

/**
 * At startup. Runs once even when several processes start together.
 * Never throws.
 */
export async function runDomainMigration(): Promise<void> {
  try {
    const token = randomBytes(8).toString('hex');
    // Not released at the end: a process starting a minute later does not run it again.
    const mine = await redis.set(RUN_LOCK_KEY, token, 'PX', RUN_LOCK_TTL_MS, 'NX');
    if (!mine) {
      logger.info('Domain migration: already run by another process', { event: 'domain_migration.skipped' });
      return;
    }
  } catch (err) {
    logger.warn('Domain migration: lock unavailable, running anyway', { event: 'domain_migration.lock_failed', reason: (err as Error).message });
  }

  const report = await migrateAll();
  if (report.state === 'nothing_to_do') {
    logger.info('Domain migration: nothing to migrate — already done.', { event: 'domain_migration.nothing_to_do' });
  }
  if (report.blocker) {
    logger.error('Domain migration: could not start', { event: 'domain_migration.blocked', reason: report.blocker, alert: 'critical' });
  }
}
