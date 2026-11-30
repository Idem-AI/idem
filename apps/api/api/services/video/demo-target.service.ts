/**
 * LES FILMS « DÉMO DE L'APP » côté IDEM — quelles applications filmer, et le compte de démo.
 *
 *   · `demoTargetsOf` : les applications du projet construites ou déployées avec IDEM (iCode, iDeploy), proposées
 *     dans l'interface et à l'agent ; leur adresse vient de nos propres enregistrements, jamais du navigateur ;
 *   · `demoRequestOf` : la cible demandée, revérifiée (une app IDEM doit être l'une de celles du projet ; une adresse
 *     externe exige que l'utilisateur ait déclaré avoir le droit de la filmer) ;
 *   · le COMPTE DE DÉMO n'est jamais stocké, même chiffré : il reste dans une fermeture à usage unique, lue par le
 *     moteur au moment de la connexion (la capture a lieu pendant la requête de création), puis effacée. Il est retiré
 *     du corps de la requête dès sa lecture : aucun journal d'erreur ne peut le contenir.
 */
import { projectService } from '../project.service';
import { journeyService } from '../journey/journey.service';
import type { DemoDevice, DemoLogin, DemoTarget } from '../../../../ivision/core/src/video/demo/types';

const clean = (url: string) => url.trim().replace(/\/+$/, '');
const withProtocol = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`);

/** Les applications du projet que l'on peut filmer (adresse publique connue). */
export async function demoTargetsOf(userId: string, projectId: string): Promise<DemoTarget[]> {
  const out: DemoTarget[] = [];
  for (const product of ['app', 'site'] as const) {
    const d = await projectService.getAppDeployment(userId, projectId, product).catch(() => null);
    const url = typeof d?.url === 'string' ? d.url : '';
    if (url) out.push({ source: 'idem-app', url: clean(withProtocol(url)), device: 'desktop', name: String(d?.appName || d?.name || (product === 'app' ? 'Application' : 'Site')).slice(0, 60) });
  }
  for (const link of await journeyService.appLinksOfProject(userId, projectId).catch(() => [])) {
    if (link.url) out.push({ source: 'idem-app', url: clean(withProtocol(link.url)), device: 'desktop', name: (link.appName || link.product).slice(0, 60) });
  }
  const seen = new Set<string>();
  return out.filter((t) => !seen.has(t.url) && seen.add(t.url));
}

export class DemoRequestError extends Error {}

/**
 * La demande de démo du corps de la requête, vérifiée : la cible, l'objectif, l'appareil, et la lecture unique du
 * compte. Le compte est RETIRÉ du corps de la requête ici.
 */
export async function demoRequestOf(userId: string, projectId: string, body: Record<string, unknown> | undefined): Promise<{ demo?: { url: string; goal?: string; device?: DemoDevice; target: DemoTarget; plan?: string }; resolveDemoLogin?: () => Promise<DemoLogin | null> }> {
  const raw = body?.demo && typeof body.demo === 'object' ? (body.demo as Record<string, unknown>) : null;
  if (!raw) return {};
  // Le compte d'abord, retiré du corps quoi qu'il arrive ensuite.
  const loginRaw = raw.login && typeof raw.login === 'object' ? (raw.login as Record<string, unknown>) : null;
  delete raw.login;
  const device: DemoDevice = raw.device === 'mobile' ? 'mobile' : 'desktop';
  const goal = typeof raw.goal === 'string' && raw.goal.trim() ? raw.goal.trim().slice(0, 600) : undefined;
  const plan = typeof raw.plan === 'string' && raw.plan.trim() ? raw.plan.trim().slice(0, 800) : undefined;
  const source = raw.source === 'idem-app' ? 'idem-app' : 'url';
  const asked = typeof raw.url === 'string' ? clean(withProtocol(raw.url.slice(0, 500))) : '';
  if (!asked) return {};
  let target: DemoTarget;
  if (source === 'idem-app') {
    const known = await demoTargetsOf(userId, projectId);
    const match = known.find((t) => t.url === asked);
    if (!match) throw new DemoRequestError('demo_unknown_app');
    target = { ...match, device };
  } else {
    // Une adresse externe : l'utilisateur déclare avoir le droit de la filmer (la garde réseau du moteur refuse les
    // adresses privées).
    if (raw.consent !== true) throw new DemoRequestError('demo_consent_required');
    target = { source: 'url', url: asked, device, name: asked.replace(/^https?:\/\//, '').replace(/\/.*$/, ''), consent: { at: new Date().toISOString() } };
  }
  let resolveDemoLogin: (() => Promise<DemoLogin | null>) | undefined;
  const username = typeof loginRaw?.username === 'string' ? loginRaw.username.slice(0, 200) : '';
  const password = typeof loginRaw?.password === 'string' ? loginRaw.password.slice(0, 200) : '';
  if (username && password) {
    let held: DemoLogin | null = { username, password, ...(typeof loginRaw?.loginUrl === 'string' && loginRaw.loginUrl.trim() ? { loginUrl: withProtocol(loginRaw.loginUrl.trim().slice(0, 500)) } : {}) };
    // Usage unique : la première lecture le rend et l'oublie.
    resolveDemoLogin = async () => {
      const out = held;
      held = null;
      return out;
    };
  }
  return { demo: { url: target.url, target, device, ...(goal ? { goal } : {}), ...(plan ? { plan } : {}) }, ...(resolveDemoLogin ? { resolveDemoLogin } : {}) };
}
