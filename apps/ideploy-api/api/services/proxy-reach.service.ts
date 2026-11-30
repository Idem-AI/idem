/**
 * Le proxy joint-il le conteneur de l'application ? — vérifié comme Traefik le fait.
 *
 * Retour client du 30/11/2026 : « le déploiement passe, mais le site affiche Bad Gateway ». Le contrôle de fin de
 * déploiement interrogeait nginx depuis SON propre conteneur (127.0.0.1) : il réussit même quand Traefik ne peut pas
 * le joindre (conteneur hors du réseau partagé, proxy détaché de ce réseau). Le visiteur reçoit alors un 502 de
 * Traefik pendant que le journal dit « ✓ The site answers ».
 *
 * Ici la requête part du conteneur du proxy, vers le nom et le port écrits dans le fichier de routes : même
 * résolution de nom, même réseau, même connexion. Si elle échoue faute de connexion, le conteneur et le proxy sont
 * (re)branchés sur le réseau de l'application, puis la requête est refaite.
 */
import { executeRemoteCommand, shellQuote } from '../ssh/ssh';
import { PrivateKeyRow, ServerRow } from '../models/ideploy.types';

export const PROXY_CONTAINER_NAME = 'ideploy-proxy';

export type ProxyReach =
  | { status: 'ok'; repaired: boolean }
  /** Le proxy ne joint pas le conteneur, même après réparation : le site renverrait un 502. */
  | { status: 'unreachable'; detail: string }
  /** Impossible de savoir (proxy absent, commande indisponible) : rien n'est affirmé. */
  | { status: 'unknown'; detail: string };

/**
 * Ce que busybox wget écrit quand la CONNEXION échoue (et non quand le site répond une erreur HTTP : une page de
 * veille en 503 ou un 404 prouvent que le proxy joint bien le conteneur).
 */
export const CONNECTION_FAILURE = /bad address|can't connect|connection refused|timed out|no route to host|network is unreachable|host is unreachable/i;

/** Le script : sonde, répare au besoin, ressonde. Marqueurs REACH_OK / REACH_REPAIRED / REACH_FAIL / REACH_UNKNOWN. */
export function proxyReachScript(host: string, port: number, network: string, proxy = PROXY_CONTAINER_NAME): string {
  const q = shellQuote;
  const url = q(`http://${host}:${port}/`);
  const failure = CONNECTION_FAILURE.source;
  return [
    `if [ -z "$(docker ps -q -f ${q(`name=^${proxy}$`)})" ]; then echo REACH_UNKNOWN proxy not running; exit 0; fi`,
    // 0 : le site a répondu ; une erreur HTTP compte aussi comme joint. Seule une erreur de connexion est un échec.
    `probe() { for i in 1 2 3 4 5 6; do OUT=$(docker exec ${q(proxy)} wget -q -T 3 -O /dev/null ${url} 2>&1) && return 0; ` +
      `echo "$OUT" | grep -Eqi ${q(failure)} || { case "$OUT" in *"server returned error"*) return 0;; *) echo "$OUT" > /tmp/ideploy-reach.$$; return 2;; esac; }; sleep 0.5; done; return 1; }`,
    'probe; R=$?',
    'if [ $R -eq 0 ]; then echo REACH_OK; exit 0; fi',
    `if [ $R -eq 2 ]; then echo "REACH_UNKNOWN $(cat /tmp/ideploy-reach.$$ 2>/dev/null | head -c 300)"; rm -f /tmp/ideploy-reach.$$; exit 0; fi`,
    // Réparation : chacun des deux branché sur le réseau de l'application (sans effet s'il y est déjà).
    `for C in ${q(host)} ${q(proxy)}; do ` +
      `docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$C" 2>/dev/null | tr ' ' '\\n' | grep -qx ${q(network)} ` +
      `|| docker network connect ${q(network)} "$C" 2>&1; done`,
    'probe; R=$?',
    'if [ $R -eq 0 ]; then echo REACH_REPAIRED; exit 0; fi',
    `echo "REACH_FAIL $OUT"`,
    `echo "app networks: $(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' ${q(host)} 2>&1)"`,
    `echo "proxy networks: $(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' ${q(proxy)} 2>&1)"`,
    `echo "app state: $(docker inspect -f '{{.State.Status}} restarts={{.RestartCount}}' ${q(host)} 2>&1)"`,
    'exit 0',
  ].join('\n');
}

export function parseProxyReach(stdout: string): ProxyReach {
  if (/REACH_REPAIRED/.test(stdout)) return { status: 'ok', repaired: true };
  if (/REACH_OK/.test(stdout)) return { status: 'ok', repaired: false };
  const fail = stdout.indexOf('REACH_FAIL');
  if (fail >= 0) return { status: 'unreachable', detail: stdout.slice(fail + 'REACH_FAIL'.length).trim().slice(0, 1200) };
  const unknown = /REACH_UNKNOWN\s*(.*)/.exec(stdout);
  return { status: 'unknown', detail: (unknown?.[1] ?? stdout).trim().slice(0, 300) };
}

/** Never throws: an SSH failure is `unknown`. */
export async function ensureProxyReaches(
  server: ServerRow,
  key: PrivateKeyRow,
  host: string,
  port: number,
  network: string
): Promise<ProxyReach> {
  try {
    const r = await executeRemoteCommand(server, key, proxyReachScript(host, port, network), { noRetry: true });
    return parseProxyReach(r.stdout);
  } catch (err) {
    return { status: 'unknown', detail: (err as Error).message.slice(0, 300) };
  }
}
