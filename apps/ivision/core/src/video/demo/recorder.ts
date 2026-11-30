/**
 * L'ENREGISTREUR DES DÉMOS D'APP (v2) — l'application visitée dans un contexte de navigateur isolé, puis filmée scène
 * par scène : une capture PLEINE PAGE au début de chaque scène, la place de chaque élément visé (pixels CSS de la page),
 * les images de la saisie (une toutes les deux lettres, réunies en une planche) et l'écran d'arrivée du dernier clic.
 *
 * Deux temps :
 *   1. `exploreApp` : la connexion (si un compte de démo est donné), la page d'accueil et jusqu'à trois pages de la même
 *      origine, relevées en CARTES (éléments actionnables numérotés) — c'est tout ce que l'agent scénariste lit ;
 *   2. `recordScenes` : chaque scène du scénario jouée sur sa page.
 *
 * Sûreté, fixée dans le code :
 *   · la garde réseau des rendus (jamais d'adresse privée), même origine que la cible, bornes de pages, d'actions et
 *     de temps (`DEMO_LIMITS`) ; un mur anti-robot arrête la démo ;
 *   · la CONNEXION est faite par le code, jamais par un modèle : le formulaire est repéré par son champ mot de passe ;
 *     aucune capture pendant la connexion ; le mot de passe n'est tapé que dans le champ masqué, puis oublié ;
 *   · seul le DERNIER clic d'une scène est réellement joué (pour l'écran d'arrivée), jamais un envoi de formulaire ni
 *     un lien vers une autre origine.
 */
import crypto from 'crypto';
import sharp from 'sharp';
import type { Browser, BrowserContext, Page } from 'puppeteer';
import logger from '../../runtime/logger';
import { installRenderNetworkGuard, isRenderUrlAllowed } from '../../render/network-guard';
import { normalizeSiteUrl } from '../../site/site-scanner';
import { isWallPage, settle, waitBotWall } from '../../site/site-crawler';
import { REMOVE_CONSENT_SCRIPT } from '../../site/site-tech';
import { filmBrowser, releaseFilmBrowser } from '../rendering/runner';
import type { MediaStorage } from '../assets/media';
import { DEMO_LIMITS, type DemoBox, type DemoCapture, type DemoDevice, type DemoLogin, type DemoScript, type DemoSceneAction } from './types';

const VIEWPORTS: Record<DemoDevice, { width: number; height: number; deviceScaleFactor: number; isMobile: boolean; hasTouch: boolean }> = {
  desktop: { width: 1440, height: 900, deviceScaleFactor: 2, isMobile: false, hasTouch: false },
  mobile: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';

/** Un élément de la carte d'une page, en pixels CSS de la PAGE. */
export interface PageElement extends DemoBox {
  ref: number;
  kind: 'button' | 'link' | 'field' | 'select';
  label: string;
  /** Lien : l'adresse visée (même origine seulement). */
  href?: string;
}

export interface PageMap {
  id: string;
  url: string;
  title: string;
  height: number;
  elements: PageElement[];
}

/**
 * La carte de la page (code passé en texte : jamais d'aide TypeScript dans la page). Coordonnées de la PAGE ; jamais
 * un champ mot de passe, caché ou fichier ; au plus 50 éléments.
 */
const PAGE_MAP_SCRIPT = (maxH: number) => `(() => {
  const sx = scrollX, sy = scrollY, out = [];
  document.querySelectorAll('[data-idem-ref]').forEach((el) => el.removeAttribute('data-idem-ref'));
  const nodes = document.querySelectorAll('a[href], button, [role=button], [role=link], [role=tab], input, textarea, select, summary');
  for (const el of nodes) {
    if (out.length >= 50) break;
    const r = el.getBoundingClientRect();
    const x = r.left + sx, y = r.top + sy;
    if (r.width < 8 || r.height < 8 || y + r.height < 0 || y > ${maxH} || r.right < 0 || r.left > innerWidth) continue;
    const st = getComputedStyle(el);
    if (st.visibility === 'hidden' || st.display === 'none' || Number(st.opacity) < 0.1) continue;
    const tag = el.tagName.toLowerCase(), type = (el.getAttribute('type') || '').toLowerCase();
    if (type === 'password' || type === 'hidden' || type === 'file') continue;
    const kind = tag === 'select' ? 'select' : tag === 'textarea' || (tag === 'input' && !['button', 'submit', 'checkbox', 'radio', 'reset', 'image'].includes(type)) ? 'field' : tag === 'a' || el.getAttribute('role') === 'link' ? 'link' : 'button';
    const label = (el.getAttribute('aria-label') || el.innerText || el.value || el.getAttribute('placeholder') || el.getAttribute('title') || '').replace(/\\s+/g, ' ').trim().slice(0, 50);
    if (!label) continue;
    el.setAttribute('data-idem-ref', String(out.length + 1));
    const href = tag === 'a' ? el.href : '';
    out.push({ ref: out.length + 1, kind, label, x: Math.round(x), y: Math.round(y), w: Math.round(r.width), h: Math.round(r.height), ...(href ? { href } : {}) });
  }
  return { title: document.title.slice(0, 80), height: Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0), elements: out };
})()`;

/** La carte lue par l'agent : compacte (place en % de la page, libellés courts). */
export function pageMapText(map: PageMap, viewport: { width: number }): string {
  const lines = map.elements.slice(0, 40).map((e) => `#${e.ref} ${e.kind} "${e.label.slice(0, 40)}" at ${Math.round(((e.x + e.w / 2) / viewport.width) * 100)}%,${Math.round(e.y)}px`);
  return `PAGE ${map.id} ${new URL(map.url).pathname} "${map.title}" (height ${map.height}px)\n${lines.join('\n')}`;
}

export interface DemoSession {
  page: Page;
  context: BrowserContext;
  browser: Browser;
  origin: string;
  device: DemoDevice;
  started: number;
  pages: number;
}

/** Une adresse de la même origine que la cible (sinon `null`). */
function sameOrigin(session: Pick<DemoSession, 'origin'>, raw: string): string | null {
  try {
    const u = new URL(raw, session.origin);
    return u.origin === session.origin && (u.protocol === 'https:' || u.protocol === 'http:') ? u.toString() : null;
  } catch {
    return null;
  }
}

async function openPage(session: DemoSession, url: string): Promise<void> {
  if (Date.now() - session.started > DEMO_LIMITS.wallMs) throw new Error('demo_timeout');
  if (++session.pages > DEMO_LIMITS.pages) throw new Error('demo_too_many_pages');
  await session.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25_000 });
  await waitBotWall(session.page).catch(() => false);
  if (await isWallPage(session.page).catch(() => false)) throw new Error('demo_bot_wall');
  await settle(session.page, 600);
  await session.page.evaluate(REMOVE_CONSENT_SCRIPT).catch(() => undefined);
  await session.page.evaluate('window.scrollTo(0, 0)').catch(() => undefined);
}

/** Ouvre la session : contexte isolé (ses propres cookies, effacés à la fin), garde réseau, appareil. */
export async function openDemoSession(rawUrl: string, device: DemoDevice): Promise<DemoSession> {
  const url = normalizeSiteUrl(rawUrl);
  if (!(await isRenderUrlAllowed(url))) throw new Error('demo_blocked_url');
  const browser = await filmBrowser();
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setUserAgent(UA);
  await page.setViewport(VIEWPORTS[device]);
  await installRenderNetworkGuard(page, (req) => !['media', 'websocket', 'eventsource'].includes(req.resourceType()));
  const session: DemoSession = { page, context, browser, origin: new URL(url).origin, device, started: Date.now(), pages: 0 };
  await openPage(session, url);
  return session;
}

export async function closeDemoSession(session: DemoSession | undefined): Promise<void> {
  if (!session) return;
  await session.context.close().catch(() => undefined);
  releaseFilmBrowser();
}

/**
 * LA CONNEXION, par le code : le champ mot de passe de la page (ou de `loginUrl`), le champ d'identifiant le plus
 * proche avant lui dans le même formulaire, puis l'envoi de CE formulaire. Aucune capture, aucun journal du compte.
 */
export async function loginWithDemoAccount(session: DemoSession, login: DemoLogin): Promise<'ok' | 'failed' | 'unsupported'> {
  const page = session.page;
  if (login.loginUrl) {
    const target = sameOrigin(session, login.loginUrl);
    if (!target) return 'unsupported';
    await openPage(session, target);
  }
  const found = await page.evaluate(`(() => {
    const pw = [...document.querySelectorAll('input[type=password]')].find((el) => el.offsetParent !== null);
    if (!pw) return false;
    const form = pw.form || pw.closest('form') || document;
    const fields = [...form.querySelectorAll('input')].filter((el) => ['text', 'email', 'tel', ''].includes((el.getAttribute('type') || '').toLowerCase()) && el.offsetParent !== null);
    const user = fields.filter((el) => el.compareDocumentPosition(pw) & Node.DOCUMENT_POSITION_FOLLOWING).pop() || fields[0];
    if (!user) return false;
    user.setAttribute('data-idem-login', 'user'); pw.setAttribute('data-idem-login', 'pass');
    const submit = form.querySelector('button[type=submit], input[type=submit]') || form.querySelector('button');
    if (submit) submit.setAttribute('data-idem-login', 'submit');
    return true;
  })()`).catch(() => false);
  if (!found) return 'unsupported';
  await page.type('[data-idem-login="user"]', login.username, { delay: 10 }).catch(() => undefined);
  await page.type('[data-idem-login="pass"]', login.password, { delay: 10 }).catch(() => undefined);
  const before = page.url();
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 15_000 }).catch(() => undefined),
    page.evaluate(`(() => { const s = document.querySelector('[data-idem-login="submit"]'); const p = document.querySelector('[data-idem-login="pass"]'); if (s) s.click(); else if (p && p.form) p.form.requestSubmit(); })()`).catch(() => undefined),
  ]);
  await settle(page, 700);
  // Une connexion réussie quitte le formulaire : plus de champ mot de passe visible, ou une autre adresse.
  const stillForm = await page.evaluate(`Boolean([...document.querySelectorAll('input[type=password]')].find((el) => el.offsetParent !== null))`).catch(() => true);
  await page.evaluate(`document.querySelectorAll('[data-idem-login]').forEach((el) => { if (el.getAttribute('type') === 'password') el.value = ''; el.removeAttribute('data-idem-login'); })`).catch(() => undefined);
  return !stillForm || page.url() !== before ? 'ok' : 'failed';
}

async function mapPage(session: DemoSession, id: string): Promise<PageMap> {
  const maxH = Math.min(DEMO_LIMITS.pageHeight, VIEWPORTS[session.device].height * 5);
  const raw = (await session.page.evaluate(PAGE_MAP_SCRIPT(maxH)).catch(() => ({ title: '', height: 0, elements: [] }))) as { title: string; height: number; elements: PageElement[] };
  return { id, url: session.page.url(), title: raw.title, height: Math.min(raw.height || VIEWPORTS[session.device].height, maxH), elements: raw.elements.filter((e) => !e.href || sameOrigin(session, e.href)) };
}

/**
 * L'EXPLORATION : la page d'arrivée (après connexion) et jusqu'à trois pages de la même origine, liées depuis elle
 * (les liens de navigation d'abord : ceux du haut de la page). Rend les cartes, rien d'autre.
 */
export async function exploreApp(session: DemoSession, maxExtra = 3): Promise<PageMap[]> {
  const maps: PageMap[] = [await mapPage(session, 'P1')];
  const seen = new Set([maps[0].url.split('#')[0]]);
  const links = maps[0].elements
    .filter((e) => e.kind === 'link' && e.href)
    .sort((a, b) => a.y - b.y)
    .map((e) => sameOrigin(session, e.href!))
    .filter((u): u is string => !!u && !seen.has(u.split('#')[0]) && !/\.(pdf|zip|png|jpe?g|mp4)$/i.test(u));
  for (const url of [...new Set(links)].slice(0, maxExtra)) {
    try {
      await openPage(session, url);
      const map = await mapPage(session, `P${maps.length + 1}`);
      if (seen.has(map.url.split('#')[0])) continue;
      seen.add(map.url.split('#')[0]);
      maps.push(map);
    } catch (error) {
      if (/timeout|too_many|bot_wall/.test((error as Error).message)) break;
    }
  }
  return maps;
}

/** L'élément d'une action sur la carte COURANTE : même numéro et même libellé, sinon le même libellé ailleurs. */
function locate(map: PageMap, ref: number | null, label: string): PageElement | undefined {
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();
  const byRef = ref ? map.elements.find((e) => e.ref === ref) : undefined;
  if (byRef && (!label || norm(byRef.label) === norm(label))) return byRef;
  return (label ? map.elements.find((e) => norm(e.label) === norm(label)) : undefined) ?? byRef;
}

/** Un clic qui ne doit jamais être joué : autre origine, téléchargement, envoi de formulaire. */
async function unsafeClick(session: DemoSession, el: PageElement): Promise<boolean> {
  if (el.href && !sameOrigin(session, el.href)) return true;
  return Boolean(await session.page.evaluate(`(() => { const el = document.querySelector('[data-idem-ref="${el.ref}"]'); if (!el) return true; const t = (el.getAttribute('type') || '').toLowerCase(); return t === 'submit' || el.hasAttribute('download') || (el.tagName === 'BUTTON' && el.form && t !== 'button'); })()`).catch(() => true));
}

export interface RecordOptions {
  storage: MediaStorage;
  folder: string;
  /** L'identifiant des médias de cette démo (préfixe des noms de fichiers). */
  key?: string;
  onScene?: (done: number, total: number) => void;
}

export interface RecordedMedia {
  id: string;
  url: string;
  width: number;
  height: number;
  name: string;
}

/**
 * Joue les scènes du scénario et rend leurs scènes jouables (`DemoSceneSpec`, temps encore relatifs à 0 : le
 * minutage les pose ensuite) et les médias téléversés. Une scène qui échoue est marquée, les autres continuent.
 */
export async function recordScenes(session: DemoSession, script: DemoScript, maps: PageMap[], opts: RecordOptions): Promise<{ capture: DemoCapture; media: RecordedMedia[] }> {
  const vp = VIEWPORTS[session.device];
  const key = opts.key ?? crypto.randomBytes(4).toString('hex');
  const media: RecordedMedia[] = [];
  const capture: DemoCapture = { scenes: [], pages: session.pages };
  let actionsLeft: number = DEMO_LIMITS.actions;
  const upload = async (buf: Buffer, name: string, width: number, height: number, mime = 'image/jpeg'): Promise<string> => {
    const id = `demo-${key}-${name}`;
    const up = await opts.storage.uploadFile(buf, `${id}.${mime === 'image/png' ? 'png' : 'jpg'}`, opts.folder, mime);
    media.push({ id, url: up.downloadURL, width, height, name });
    return id;
  };
  for (let k = 0; k < script.scenes.length; k++) {
    const sc = script.scenes[k];
    opts.onScene?.(k, script.scenes.length);
    try {
      const pageUrl = maps.find((m) => m.id === sc.page)?.url ?? sameOrigin(session, sc.page) ?? maps[0].url;
      if (session.page.url().split('#')[0] !== pageUrl.split('#')[0] || k > 0) await openPage(session, pageUrl);
      const map = await mapPage(session, sc.page);
      const height = Math.max(vp.height, map.height);
      // La capture pleine page, avant toute action (bornée à `pageHeight`).
      const full = Buffer.from(await session.page.screenshot({ type: 'jpeg', quality: 86, clip: { x: 0, y: 0, width: vp.width, height }, captureBeyondViewport: true }));
      const screen = await upload(full, `s${k + 1}-page`, vp.width * vp.deviceScaleFactor, height * vp.deviceScaleFactor);
      const actions: DemoSceneAction[] = [];
      let after: string | undefined;
      const wanted = sc.actions.slice(0, Math.max(1, Math.min(6, actionsLeft)));
      for (let a = 0; a < wanted.length; a++) {
        const act = wanted[a];
        actionsLeft--;
        if (act.kind === 'show') {
          actions.push({ kind: 'show', at: 0, duration: 0, ...(act.ref ? { box: boxOf(locate(map, act.ref, act.label)) } : {}) });
          continue;
        }
        const el = locate(await mapPage(session, sc.page), act.ref, act.label);
        if (!el) continue;
        const box = boxOf(el)!;
        if (act.kind === 'scroll') {
          actions.push({ kind: 'scroll', at: 0, duration: 0, box, scrollTo: Math.max(0, Math.min(height - vp.height, el.y - vp.height * 0.3)) });
          continue;
        }
        if (act.kind === 'type' && el.kind === 'field' && act.text) {
          const typing = await typeFrames(session, el, act.text.slice(0, 60), (buf, w, h) => upload(buf, `s${k + 1}-type${a + 1}`, w, h, 'image/png'));
          actions.push({ kind: 'type', at: 0, duration: 0, box, ...(typing ? { typing } : {}) });
          continue;
        }
        if (act.kind === 'click') {
          actions.push({ kind: 'click', at: 0, duration: 0, box });
          // Seul le dernier clic de la scène est joué : l'écran d'arrivée (fenêtre) en vient.
          if (a === wanted.length - 1 && !(await unsafeClick(session, el))) {
            await session.page.evaluate(`document.querySelector('[data-idem-ref="${el.ref}"]')?.scrollIntoView({ block: 'center' })`).catch(() => undefined);
            await Promise.all([session.page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 8000 }).catch(() => undefined), session.page.click(`[data-idem-ref="${el.ref}"]`).catch(() => undefined)]);
            if (sameOrigin(session, session.page.url())) {
              await settle(session.page, 500);
              await session.page.evaluate('window.scrollTo(0, 0)').catch(() => undefined);
              const shot = Buffer.from(await session.page.screenshot({ type: 'jpeg', quality: 86 }));
              after = await upload(shot, `s${k + 1}-after`, vp.width * vp.deviceScaleFactor, vp.height * vp.deviceScaleFactor);
            }
          }
        }
      }
      capture.scenes.push({ id: sc.id, ok: true, spec: { device: session.device, screen, page: { width: vp.width, height }, viewport: { width: vp.width, height: vp.height }, address: displayAddress(pageUrl), actions, ...(after ? { after } : {}) } });
    } catch (error) {
      const reason = (error as Error).message;
      logger.warn('video.demo_scene_failed', { scene: sc.id, reason: reason.slice(0, 160) });
      capture.scenes.push({ id: sc.id, ok: false, reason, spec: { device: session.device, screen: '', page: { width: vp.width, height: vp.height }, viewport: { width: vp.width, height: vp.height }, actions: [] } });
      if (/timeout|too_many|bot_wall/.test(reason)) {
        capture.stopped = reason;
        break;
      }
    }
  }
  capture.pages = session.pages;
  return { capture, media };
}

const boxOf = (el?: PageElement): DemoBox | undefined => (el ? { x: el.x, y: el.y, w: el.w, h: el.h } : undefined);
const displayAddress = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '').slice(0, 60);

/**
 * La SAISIE filmée : le texte tapé dans le vrai champ, une image de la zone toutes les `typeEvery` lettres, réunies en
 * une planche (4 colonnes) — le runtime fait défiler les cases. Le champ est remis vide ensuite (la page reste celle
 * de la capture pleine page pour la suite de la scène).
 */
async function typeFrames(session: DemoSession, el: PageElement, text: string, upload: (buf: Buffer, w: number, h: number) => Promise<string>): Promise<DemoSceneAction['typing'] | undefined> {
  const page = session.page;
  const vp = VIEWPORTS[session.device];
  const sel = `[data-idem-ref="${el.ref}"]`;
  const pad = 6;
  const box = { x: Math.max(0, el.x - pad), y: Math.max(0, el.y - pad), w: Math.min(vp.width, el.w + pad * 2), h: el.h + pad * 2 };
  await page.focus(sel).catch(() => undefined);
  await page.evaluate(`(() => { const el = document.querySelector('${sel}'); if (el) { el.style.caretColor = 'transparent'; } })()`).catch(() => undefined);
  const frames: Buffer[] = [];
  const shoot = async () => frames.push(Buffer.from(await page.screenshot({ type: "png", clip: { x: box.x, y: box.y, width: box.w, height: box.h }, captureBeyondViewport: true })));
  await shoot();
  for (let i = 0; i < text.length; i += DEMO_LIMITS.typeEvery) {
    await page.keyboard.type(text.slice(i, i + DEMO_LIMITS.typeEvery));
    await shoot();
  }
  await page.evaluate(`(() => { const el = document.querySelector('${sel}'); if (el) { el.value = ''; el.blur(); } window.scrollTo(0, 0); })()`).catch(() => undefined);
  if (frames.length < 2) return undefined;
  const cols = Math.min(4, frames.length);
  const rows = Math.ceil(frames.length / cols);
  const cw = Math.round(box.w * vp.deviceScaleFactor);
  const ch = Math.round(box.h * vp.deviceScaleFactor);
  const sheet = await sharp({ create: { width: cw * cols, height: ch * rows, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } })
    .composite(await Promise.all(frames.map(async (f, i) => ({ input: await sharp(f).resize(cw, ch, { fit: 'fill' }).toBuffer(), left: (i % cols) * cw, top: Math.floor(i / cols) * ch }))))
    .png({ compressionLevel: 9 })
    .toBuffer();
  const sprite = await upload(sheet, cw * cols, ch * rows);
  return { sprite, frames: frames.length, cols, cell: { w: box.w, h: box.h }, every: DEMO_LIMITS.typeEvery, box };
}
