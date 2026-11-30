/**
 * Server target classification — pure predicates on a server row, no I/O, so
 * they stay trivially unit-testable and usable by both the real executor and
 * the domain services.
 */
import { isIP } from 'net';
import { ServerRow } from '../models/ideploy.types';

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', 'host.docker.internal']);

/**
 * Whether this process may run a server's commands on its own machine at all.
 *
 * Local execution is a development convenience: in production it would hand
 * whoever owns the server row a shell in the API container — with its
 * environment (database password, APP_KEY, OAuth secrets) and, through the
 * Docker socket, the platform host. So in production nothing is ever local,
 * whatever a row in the database says.
 */
export function isLocalExecutionAllowed(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV !== 'production';
}

/**
 * A "local" server is this machine itself (Coolify's localhost server concept):
 * commands run via the local Docker CLI instead of SSH. Lets you deploy on the
 * host running iDeploy with no SSH setup — ideal for local testing.
 *
 * Never true in production (see `isLocalExecutionAllowed`).
 */
export function isLocalServer(server: ServerRow, env: NodeJS.ProcessEnv = process.env): boolean {
  if (!isLocalExecutionAllowed(env)) return false;
  return server.uuid === '0' || LOCAL_HOSTS.has((server.ip || '').toLowerCase());
}

/** Names that always mean "this machine" or the Docker host, whatever DNS says. */
const RESERVED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'host.docker.internal',
  'gateway.docker.internal',
  'kubernetes.docker.internal',
]);

/** IPv4 literal → its four octets, or null. */
function ipv4Octets(ip: string): number[] | null {
  if (isIP(ip) !== 4) return null;
  return ip.split('.').map(Number);
}

/**
 * True for IPv4 addresses a user server can never legitimately have:
 * 0.0.0.0/8 (this host), 127.0.0.0/8 (loopback), 169.254.0.0/16 (link-local,
 * including the cloud metadata endpoint 169.254.169.254).
 */
function isReservedIpv4(ip: string): boolean {
  const o = ipv4Octets(ip);
  if (!o) return false;
  return o[0] === 0 || o[0] === 127 || (o[0] === 169 && o[1] === 254);
}

/**
 * True for IPv6 addresses a user server can never legitimately have: `::`
 * (unspecified), `::1` (loopback), fe80::/10 (link-local), and IPv4-mapped or
 * IPv4-compatible forms of a reserved IPv4 address (`::ffff:127.0.0.1`).
 */
function isReservedIpv6(ip: string): boolean {
  const hextets = ipv6Hextets(ip);
  if (!hextets) return false;

  const zeroUpTo = (n: number) => hextets.slice(0, n).every((h) => h === 0);
  if (zeroUpTo(8)) return true; // ::
  if (zeroUpTo(7) && hextets[7] === 1) return true; // ::1
  if ((hextets[0] & 0xffc0) === 0xfe80) return true; // fe80::/10

  // IPv4-mapped (::ffff:a.b.c.d) or IPv4-compatible (::a.b.c.d): judge the IPv4 inside.
  if (zeroUpTo(5) && (hextets[5] === 0xffff || hextets[5] === 0)) {
    const v4 = [hextets[6] >> 8, hextets[6] & 0xff, hextets[7] >> 8, hextets[7] & 0xff].join('.');
    return isReservedIpv4(v4);
  }
  return false;
}

/** IPv6 literal → its eight 16-bit groups (handles `::` and a trailing dotted IPv4), or null. */
function ipv6Hextets(ip: string): number[] | null {
  if (isIP(ip) !== 6) return null;
  let s = ip.toLowerCase().split('%')[0];

  // A trailing dotted quad stands for the last two groups.
  const dotted = s.match(/^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (dotted) {
    const o = dotted[2].split('.').map(Number);
    s = `${dotted[1]}${((o[0] << 8) | o[1]).toString(16)}:${((o[2] << 8) | o[3]).toString(16)}`;
  }

  const [head, tail] = s.split('::');
  const headParts = head ? head.split(':') : [];
  const tailParts = tail ? tail.split(':') : [];
  const fill = tail === undefined ? 0 : 8 - headParts.length - tailParts.length;
  const groups = [...headParts, ...Array(Math.max(fill, 0)).fill('0'), ...tailParts].map((g) => parseInt(g, 16));
  return groups.length === 8 && groups.every((g) => g >= 0 && g <= 0xffff) ? groups : null;
}

/** True for an IP literal (v4 or v6) that points at this machine or link-local space. */
export function isReservedIp(ip: string): boolean {
  return isReservedIpv4(ip) || isReservedIpv6(ip);
}

/**
 * Whether a host address typed for a server points at this machine (or the
 * Docker host / link-local space) by its very spelling — no DNS involved.
 *
 * Such an address must never be accepted for a user-registered server: a row
 * with it is what `isLocalServer` used to turn into "run bash in the API
 * container". The only local server is the one `ensureLocalServer` creates
 * itself, outside production.
 */
export function isReservedServerAddress(host: string): boolean {
  const h = host.trim().toLowerCase().replace(/\.$/, '');
  if (!h) return false;
  if (RESERVED_HOSTNAMES.has(h) || h.endsWith('.localhost')) return true;
  return isReservedIp(h);
}
