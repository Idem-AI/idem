/**
 * Ce que chaque application consomme, envoyé à IDEM pour les offres gratuites (Graine).
 *
 * IDEM tient les compteurs : c'est lui qui alerte à 80 % et 100 % du trafic gratuit, accorde le délai de
 * grâce, met en veille à 150 % et décide de l'inactivité (60 jours sans visite ni modification). iDeploy,
 * qui possède le proxy, ne fait que relever ce qu'il a servi :
 *
 *   - les octets envoyés aux visiteurs (`DownstreamContentSize` du journal Traefik) ;
 *   - la dernière visite d'une PAGE (une requête GET réussie qui demande un document, pas un fichier) :
 *     c'est la forme de la requête qui compte, pas son auteur ;
 *   - la dernière mise en ligne réussie (la « modification »).
 *
 * Le relevé passe par `POST {IDEM_API_URL}/internal/meters/traffic`, avec la clé déjà partagée entre les
 * deux API (`INTERNAL_API_KEY`). Sans clé, rien n'est envoyé ; un envoi raté est retenté au passage suivant
 * (les octets restent en attente dans Redis), jamais perdu ni compté deux fois.
 */
import axios from 'axios';
import pool from '../config/db.config';
import logger from '../config/logger';
import redis from '../config/redis.config';
import type { AccessLogEntry } from './traffic-ingestion.service';

const IDEM_API_URL = process.env.IDEM_API_URL || 'http://localhost:3001';
/** Octets relevés mais pas encore acceptés par IDEM, par application. */
const PENDING_KEY = 'ideploy:meter-usage:pending';
/** Dernière visite d'une page connue, par application (ISO). */
const VISIT_KEY = 'ideploy:meter-usage:visit';
/** Taille d'un envoi : IDEM en accepte 5 000. */
const BATCH = 1000;

/** Une requête qui a servi une page à un visiteur : GET réussi, sur un chemin sans extension de fichier ou en .html. */
export function isPageVisit(entry: AccessLogEntry): boolean {
  if (entry.blocked || entry.method !== 'GET' || entry.status < 200 || entry.status >= 300) return false;
  const path = entry.path.split('?')[0] ?? '';
  const last = path.slice(path.lastIndexOf('/') + 1);
  return !last.includes('.') || last.endsWith('.html');
}

/** Octets servis et dernière visite d'une page, par application, pour un lot de lignes du journal. */
export function summarize(entries: AccessLogEntry[]): Map<string, { bytes: number; lastVisit: Date | null }> {
  const out = new Map<string, { bytes: number; lastVisit: Date | null }>();
  for (const e of entries) {
    if (e.blocked) continue;
    const current = out.get(e.applicationUuid) ?? { bytes: 0, lastVisit: null };
    current.bytes += Math.max(0, e.bytes);
    if (isPageVisit(e) && !Number.isNaN(e.at.getTime()) && (!current.lastVisit || e.at > current.lastVisit)) current.lastVisit = e.at;
    out.set(e.applicationUuid, current);
  }
  return out;
}

/** Ajoute un lot au relevé en attente (Redis), puis tente l'envoi. */
export async function reportUsage(entries: AccessLogEntry[]): Promise<void> {
  const summary = summarize(entries);
  if (summary.size > 0) {
    const multi = redis.multi();
    for (const [uuid, s] of summary) {
      if (s.bytes > 0) multi.hincrby(PENDING_KEY, uuid, s.bytes);
      if (s.lastVisit) multi.hset(VISIT_KEY, uuid, s.lastVisit.toISOString());
    }
    await multi.exec();
  }
  await flushUsage();
}

/** Dernière mise en ligne réussie de chaque application demandée. */
async function lastDeployments(uuids: string[]): Promise<Map<string, string>> {
  if (uuids.length === 0) return new Map();
  const { rows } = await pool.query<{ uuid: string; at: Date }>(
    `SELECT lower(a.uuid) AS uuid, max(q.updated_at) AS at
       FROM applications a
       JOIN application_deployment_queues q ON q.application_id = a.id::text AND q.status = 'finished'
      WHERE lower(a.uuid) = ANY($1)
      GROUP BY a.uuid`,
    [uuids]
  );
  return new Map(rows.filter((r) => r.at).map((r) => [r.uuid, new Date(r.at).toISOString()]));
}

/** Envoie le relevé en attente ; ce qui est accepté est retiré, le reste attend le passage suivant. */
export async function flushUsage(): Promise<number> {
  const key = process.env.INTERNAL_API_KEY;
  if (!key) return 0;
  const pending = await redis.hgetall(PENDING_KEY);
  const visits = await redis.hgetall(VISIT_KEY);
  const uuids = [...new Set([...Object.keys(pending), ...Object.keys(visits)])].slice(0, BATCH);
  if (uuids.length === 0) return 0;

  const deployed = await lastDeployments(uuids).catch(() => new Map<string, string>());
  const reports = uuids.map((uuid) => ({
    appUuid: uuid,
    bytes: Number(pending[uuid] ?? 0),
    ...(visits[uuid] ? { lastHumanVisitAt: visits[uuid] } : {}),
    ...(deployed.get(uuid) ? { modifiedAt: deployed.get(uuid) } : {}),
  }));

  try {
    await axios.post(`${IDEM_API_URL}/internal/meters/traffic`, { reports }, { headers: { 'x-api-key': key }, timeout: 15_000 });
  } catch (err) {
    logger.warn('meters.usage_report_failed', { event: 'meters.usage_report_failed', apps: reports.length, message: (err as Error).message });
    return 0;
  }

  // Retirer exactement ce qui a été envoyé : des octets arrivés pendant l'envoi restent en attente.
  const multi = redis.multi();
  for (const r of reports) {
    if (r.bytes > 0) multi.hincrby(PENDING_KEY, r.appUuid, -r.bytes);
    if (visits[r.appUuid]) multi.hdel(VISIT_KEY, r.appUuid);
  }
  await multi.exec();
  // Les compteurs retombés à zéro ne restent pas dans le hash.
  const after = await redis.hgetall(PENDING_KEY);
  const empty = Object.entries(after).filter(([, v]) => Number(v) <= 0).map(([k]) => k);
  if (empty.length) await redis.hdel(PENDING_KEY, ...empty);
  return reports.length;
}
