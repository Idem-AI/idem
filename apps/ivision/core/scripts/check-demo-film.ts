/**
 * `npm run check:demo-film` — GRATUIT (scénariste SIMULÉ, application locale) : les films « démo de l'app ».
 *
 *   connexion   le compte de démo ouvre l'application ; il n'apparaît ni dans les cartes, ni dans l'appel au modèle,
 *               ni dans les médias ; il est vidé après usage ; une page de connexion d'une autre origine est refusée ;
 *   cartes      l'accueil et les pages liées de la même origine, sans champ mot de passe ;
 *   scénariste  UN appel, sortie structurée, raisonnement coupé ; numéros inconnus écartés ;
 *   captures    pleine page par scène, saisie en planche (une case toutes les deux lettres + la case vide), le
 *               bouton d'envoi d'un formulaire jamais cliqué ;
 *   storyboard  écran d'ouverture, carte + écran par fonction, signature ; durée proche de celle achetée ;
 *   runtime     dans un vrai navigateur, le curseur arrive au centre de l'élément cliqué ;
 *   compositeur les scènes d'écran posées dans un cadre, les cartes assemblées comme des scènes ordinaires ;
 *   sons, prix  un clic de souris par clic, le clavier pendant la saisie ; la démo coûte 1,5 fois le prix.
 */
process.env.RENDER_ALLOWED_HOSTS = 'localhost';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import type { AgentCallOptions } from '../src/creativity/orchestrator';
import { closeFilmBrowser, filmBrowser, releaseFilmBrowser } from '../src/video/rendering/runner';
import { closeDemoSession, exploreApp, loginWithDemoAccount, openDemoSession, recordScenes } from '../src/video/demo/recorder';
import { parseDemoScript, writeDemoScript } from '../src/video/demo/script.agent';
import { runDemoFilm } from '../src/video/demo/director';
import { DEMO_RUNTIME } from '../src/video/demo/runtime';
import { demoStageHtml, demoStageScript } from '../src/video/demo/stage';
import { timeScene } from '../src/video/demo/timing';
import { demoBeds } from '../src/video/demo/sound';
import { composeFilmFromCatalog } from '../src/video/catalog';
import { videoCost } from '../src/video/pricing';
import type { DemoLogin, DemoScript, DemoSceneSpec } from '../src/video/demo/types';
import type { VideoFilm } from '../src/video/contracts/model';

let failed = 0;
const ok = (label: string, cond: boolean, detail = '') => {
  if (!cond) failed++;
  console.log(`${cond ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`);
};

const SECRET = 'Pa55-Very-Secret';
const USER = 'demo@facturo.test';
const css = `body{font:18px system-ui;margin:0;background:#fbfaf7;color:#16181d}nav{display:flex;gap:24px;padding:20px 40px;border-bottom:1px solid #ddd}main{padding:40px}input{font-size:18px;padding:12px;width:420px;display:block;margin:12px 0}button{padding:12px 20px;font-size:18px}.row{height:220px;border-bottom:1px solid #eee}`;
const page = (body: string) => `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Facturo</title><style>${css}</style><body>${body}</body></html>`;
const NAV = `<nav><a href="/app">Tableau de bord</a><a href="/clients">Clients</a><a href="/new">Nouvelle facture</a></nav>`;
const LOGIN = page(`<main><h1>Connexion à Facturo</h1><form method="post" action="/session"><input name="email" type="email" aria-label="E-mail" placeholder="E-mail"><input name="password" type="password" aria-label="Mot de passe"><button type="submit">Se connecter</button></form></main>`);
const APP = page(`${NAV}<main><h1>Bonjour Awa</h1><p>12 factures ce mois-ci</p><input aria-label="Rechercher une facture" placeholder="Rechercher une facture"><button type="button">Exporter</button>${'<div class="row"></div>'.repeat(6)}</main>`);
const CLIENTS = page(`${NAV}<main><h1>Clients</h1><button type="button">Ajouter un client</button>${'<div class="row"></div>'.repeat(4)}</main>`);
const NEW = page(`${NAV}<main><h1>Nouvelle facture</h1><form method="post" action="/invoice"><input aria-label="Nom du client" placeholder="Nom du client"><button>Enregistrer</button></form></main>`);

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idem-demo-film-'));
  const posted: string[] = [];
  const server = http.createServer((req, res) => {
    const authed = /(^|;\s*)s=1/.test(req.headers.cookie || '');
    if (req.method === 'POST') {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        posted.push(`${req.url}`);
        if (req.url === '/session' && body.includes(encodeURIComponent(SECRET))) {
          res.writeHead(302, { 'set-cookie': 's=1; Path=/', location: '/app' });
          res.end();
        } else {
          res.writeHead(303, { location: '/login' });
          res.end();
        }
      });
      return;
    }
    if (req.url === '/login' || !authed) {
      if (req.url !== '/login') {
        res.writeHead(302, { location: '/login' });
        return res.end();
      }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(LOGIN);
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(req.url?.startsWith('/clients') ? CLIENTS : req.url?.startsWith('/new') ? NEW : APP);
  });
  await new Promise<void>((r) => server.listen(0, 'localhost', () => r()));
  const port = (server.address() as { port: number }).port;
  const url = `http://localhost:${port}/app`;
  const uploads: Array<{ name: string; size: number }> = [];
  const storage = { uploadFile: async (content: Buffer, name: string) => (uploads.push({ name, size: content.length }), fs.writeFileSync(path.join(dir, name), content), { downloadURL: `file://${path.join(dir, name)}` }) };

  try {
    // ── Connexion et cartes.
    const session = await openDemoSession(url, 'desktop');
    ok('sans session, l’application renvoie vers la connexion', /\/login$/.test(session.page.url()), session.page.url());
    const foreign = await loginWithDemoAccount(session, { username: USER, password: SECRET, loginUrl: 'https://evil.example/login' });
    ok('une page de connexion d’une autre origine est refusée', foreign === 'unsupported');
    const login = await loginWithDemoAccount(session, { username: USER, password: SECRET });
    ok('le compte de démo ouvre l’application (connexion par le code)', login === 'ok', `${login} · ${session.page.url()}`);
    const maps = await exploreApp(session);
    ok('cartes : l’accueil et les pages liées de la même origine', maps.length >= 3, maps.map((m) => new URL(m.url).pathname).join(' '));
    ok('aucun champ mot de passe, aucun compte dans les cartes', !JSON.stringify(maps).includes(SECRET) && !JSON.stringify(maps).includes(USER) && !maps.some((m) => m.elements.some((e) => /mot de passe/i.test(e.label))));

    // ── Le scénariste, simulé : il vise les éléments par numéro.
    const P = (pathname: string) => maps.find((m) => new URL(m.url).pathname === pathname)!;
    const ref = (pathname: string, label: string) => P(pathname)?.elements.find((e) => e.label === label)?.ref ?? 0;
    let seen: { system: string; user: string; options?: AgentCallOptions } | null = null;
    const answer = {
      title: 'Facturo en une minute',
      intro: 'Voici Facturo, la facturation simple pour les commerçants.',
      scenes: [
        { page: P('/app').id, card: 'Votre tableau de bord', line: 'Tout commence sur le tableau de bord.', actions: [{ kind: 'show', ref: null, label: '', text: '' }, { kind: 'type', ref: ref('/app', 'Rechercher une facture'), label: 'Rechercher une facture', text: 'Boutique Awa' }] },
        { page: P('/clients').id, card: 'Vos clients', line: 'Ensuite, vos clients sont rangés au même endroit.', actions: [{ kind: 'click', ref: ref('/clients', 'Ajouter un client'), label: 'Ajouter un client', text: '' }] },
        { page: P('/new').id, card: 'Une facture en un clic', line: 'Et pour facturer, un nom suffit.', actions: [{ kind: 'type', ref: ref('/new', 'Nom du client'), label: 'Nom du client', text: 'Awa' }, { kind: 'click', ref: ref('/new', 'Enregistrer'), label: 'Enregistrer', text: '' }, { kind: 'click', ref: 999, label: 'Nope', text: '' }] },
      ],
      outro: { line: 'Facturo, vos factures sans effort.', tagline: 'Facturez sans effort' },
    };
    const call = async (req: { system: string; user: string; options?: AgentCallOptions }) => ((seen = req), JSON.stringify(answer));
    const written = await writeDemoScript({ level: 'medium', call: call as never }, { goal: 'Présenter Facturo', brand: { name: 'Facturo', line: 'Facturation simple' }, language: 'fr', durationSec: 60, device: 'desktop', maps });
    const s = seen as { system: string; user: string; options?: AgentCallOptions } | null;
    ok('scénariste : un appel, sortie structurée, raisonnement coupé', !!s?.options?.schema && s.options.reasoning === false);
    ok('scénariste : le compte n’est jamais montré au modèle', !!s && !s.user.includes(SECRET) && !s.user.includes(USER) && !s.system.includes(SECRET));
    const script = written.script as DemoScript;
    ok('scénario relu par le code : 3 scènes, le numéro inconnu écarté', script?.scenes.length === 3 && script.scenes[2].actions.length === 2, JSON.stringify(script?.scenes.map((x) => x.actions.length)));
    ok('scénario illisible → aucun scénario', parseDemoScript('pas du json', maps, 5) === null);

    // ── Les captures.
    const { capture, media } = await recordScenes(session, script, maps, { storage, folder: 'demo', key: 'chk' });
    await closeDemoSession(session);
    ok('une capture pleine page par scène', capture.scenes.every((c) => c.ok && c.spec.screen) && capture.scenes.length === 3, capture.scenes.map((c) => c.reason || 'ok').join(','));
    const s1 = capture.scenes[0].spec;
    ok('la capture couvre toute la page (au-delà de la fenêtre)', s1.page.height > s1.viewport.height, `${s1.page.height}px`);
    const typing = s1.actions.find((a) => a.kind === 'type')?.typing;
    ok('saisie : une planche, une case toutes les deux lettres (+ la case vide)', !!typing && typing.frames === Math.ceil('Boutique Awa'.length / 2) + 1, `${typing?.frames} cases`);
    const sheet = typing ? media.find((m) => m.id === typing.sprite) : undefined;
    ok('la planche est une seule image', !!sheet && sheet.width >= typing!.cell.w * typing!.cols, sheet ? `${sheet.width}×${sheet.height}` : 'absente');
    ok('le bouton d’envoi d’un formulaire n’est jamais cliqué', !posted.includes('/invoice'), posted.join(','));
    ok('aucun média ne vient de la page de connexion', !uploads.some((u) => /login|session/i.test(u.name)) && uploads.every((u) => u.name.startsWith('demo-chk-')));
    const s3 = capture.scenes[2].spec;
    ok('les boîtes visées sont dans la page capturée', capture.scenes.every((c) => c.spec.actions.every((a) => !a.box || (a.box.x >= 0 && a.box.y >= 0 && a.box.x + a.box.w <= c.spec.page.width + 1 && a.box.y + a.box.h <= c.spec.page.height + 1))));

    // ── Le film complet (réalisateur) : storyboard, compte vidé.
    const account: DemoLogin = { username: USER, password: SECRET };
    let asked = 0;
    const film = await runDemoFilm({ target: { source: 'url', url, device: 'desktop' }, goal: 'Présenter Facturo', language: 'fr', durationSec: 60, brand: { name: 'Facturo', line: 'Facturation simple' }, storage, folder: 'film', call: { level: 'medium', call: call as never }, resolveLogin: async () => (asked++, account) });
    ok('le compte est demandé une fois, puis vidé', asked === 1 && account.password === '' && account.username === '');
    const sb = film.storyboard;
    const roles = sb.scenes.map((x) => x.role).join(',');
    ok('storyboard : écran, puis carte + écran par fonction, signature', roles === 'hook,statement,feature,statement,feature,signature', roles);
    ok('les cartes portent « Étape n » et leur titre', sb.scenes[1].texts.label === 'Étape 2' && sb.scenes[1].texts.headline === 'Vos clients');
    ok('chaque écran garde sa scène jouable, jamais une carte', film.specs.every((sp, i) => (sb.scenes[i].role === 'statement' || sb.scenes[i].role === 'signature' ? !sp : !!sp)));
    const total = sb.scenes.reduce((n, x) => n + x.duration, 0);
    ok('durée proche de celle achetée', total > 40 && total < 75, `${total.toFixed(1)} s`);
    ok('voix : l’ouverture puis une phrase par fonction', /Voici Facturo/.test(sb.scenes[0].voice || '') && !!sb.scenes[2].voice);

    // ── Le runtime, dans un vrai navigateur : le curseur arrive au centre de l'élément cliqué.
    const timed = timeScene(s3).spec;
    const clickAction = timed.actions.find((a) => a.kind === 'click')!;
    const blank = `data:image/png;base64,${(await sharp({ create: { width: 8, height: 8, channels: 3, background: '#ffffff' } }).png().toBuffer()).toString('base64')}`;
    const html = demoStageHtml(timed).replace(/\{\{media\.[\w-]+\}\}/g, blank);
    const gsapJs = fs.readFileSync(require.resolve('gsap/dist/gsap.min.js'), 'utf8');
    const browser = await filmBrowser();
    const tab = await browser.newPage();
    try {
      await tab.setViewport({ width: 1920, height: 1080 });
      await tab.setContent(`<!doctype html><html><body style="margin:0"><div id="s" style="position:relative;width:1920px;height:1080px;overflow:hidden">${html}</div><script>${gsapJs}</script><script>${DEMO_RUNTIME}</script><script>var tl = gsap.timeline({ paused: true }); (function (tl, root, D, gsap) { ${demoStageScript(timed)} })(tl, document.getElementById('s'), 8, gsap); window.__tl = tl;</script></body></html>`);
      const pressAt = clickAction.at + Math.min(0.9, clickAction.duration * 0.55) + 0.05;
      const pos = (await tab.evaluate(`(() => { window.__tl.seek(${pressAt}); const c = document.querySelector('[data-demo-cursor]'); return { x: gsap.getProperty(c, 'x'), y: gsap.getProperty(c, 'y'), o: gsap.getProperty(c, 'opacity') }; })()`)) as { x: number; y: number; o: number };
      const b = clickAction.box!;
      ok('runtime : le curseur arrive au centre de l’élément cliqué', Math.abs(pos.x + 2 - (b.x + b.w / 2)) < 2 && Math.abs(pos.y + 2 - (b.y + b.h / 2)) < 2 && pos.o > 0.9, `${Math.round(pos.x)},${Math.round(pos.y)} vs ${Math.round(b.x + b.w / 2)},${Math.round(b.y + b.h / 2)}`);
      const errs = (await tab.evaluate(`window.__tl.duration()`)) as number;
      ok('runtime : la scène a une chorégraphie', errs > 1, `${errs.toFixed(2)} s`);
    } finally {
      await tab.close();
      releaseFilmBrowser();
    }

    // ── Le compositeur (surface commune aux deux éditions).
    const demoScene = (key: string, spec: DemoSceneSpec) => ({ key, duration: 6, texts: {}, media: [], demo: spec });
    const composed = await composeFilmFromCatalog({
      scenes: [demoScene('s1', s1), { key: 's2', duration: 1.6, texts: { label: 'Étape 2', headline: 'Vos clients' }, media: [], role: 'statement' }, demoScene('s3', s3), { key: 's4', duration: 4.5, texts: { headline: 'Facturez sans effort', cta: 'facturo.test' }, media: [], role: 'signature' }],
      film: { title: 'Facturo', concept: 'démo', seed: 7 },
      brand: { name: 'Facturo', hasLogo: false, line: 'Facturo' },
      formats: ['landscape'],
      level: 'low',
      call: { level: 'low' },
    });
    const byKey = new Map(composed.scenes.map((x) => [x.key, x]));
    ok('compositeur : scènes d’écran posées dans un cadre', ['s1', 's3'].every((k) => /data-demo-viewport/.test(byKey.get(k)?.html || '') && /^__demo\(tl, root, D, \{/.test(byKey.get(k)?.script || '')));
    ok('compositeur : un seul cadre pour tout le film', byKey.get('s1')?.config.stage === byKey.get('s3')?.config.stage);
    ok('compositeur : les cartes restent des scènes ordinaires', !/data-demo-viewport/.test(byKey.get('s2')?.html || '') && !/__demo/.test(byKey.get('s2')?.script || ''));

    // ── Les sons de la démo, sur les gestes.
    const vf = { durationSec: 30, scenes: [{ key: 's1', start: 0, duration: 8, demo: timeScene(s1).spec }, { key: 's2', start: 8, duration: 1.6 }, { key: 's3', start: 9.6, duration: 8, demo: timed }] } as unknown as VideoFilm;
    const beds = demoBeds(vf);
    const clicks = beds.filter((x) => /mouseclick/.test(x.file));
    const keys = beds.filter((x) => /typing/.test(x.file));
    ok('sons : un clic de souris par clic ou saisie, le clavier pendant la saisie, un souffle sur la carte', clicks.length === 3 && keys.length === 2 && beds.some((x) => /swish/.test(x.file)), `${clicks.length} clics, ${keys.length} saisies`);
    ok('sons : le clic tombe quand le curseur appuie', Math.abs(clicks[clicks.length - 1].at - (9.6 + press(timed) - 0.01)) < 0.02);

    // ── Le prix.
    const scope = { durationSec: 60 as const, formats: ['landscape' as const], quality: 'hd' as const };
    ok('la démo de l’app coûte 1,5 fois le prix', videoCost(scope, 'appdemo') === Math.ceil(videoCost(scope) * 1.5), `${videoCost(scope)} → ${videoCost(scope, 'appdemo')}`);

    // ── La garde réseau : jamais une adresse privée.
    const blocked = await openDemoSession('http://127.0.0.1:9/', 'desktop').then(async (x) => (await closeDemoSession(x), false)).catch((e) => /blocked/.test((e as Error).message));
    ok('une adresse privée est refusée', blocked);
  } finally {
    server.close();
    await closeFilmBrowser();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(failed ? `\n${failed} échec(s)` : '\nTout passe.');
  process.exit(failed ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

/** L'instant où le curseur appuie, pour la dernière action « clic » de la scène (même formule que le runtime). */
function press(spec: DemoSceneSpec): number {
  const a = [...spec.actions].reverse().find((x) => x.kind === 'click')!;
  return a.at + Math.min(0.9, a.duration * 0.55) + 0.05;
}
