/**
 * LE RUNTIME DES SCÈNES D'ÉCRAN (`__demo`) — embarqué dans la page HyperFrames quand une scène en a besoin.
 *
 * Les gestes d'une démo filmée, repris du film du héros de la landing (`scratch/hero-film`) :
 *   · la CAMÉRA se promène sur la capture pleine page : `view(c) = {x: VW/2 − cx·z, y: VH/2 − cy·z, scale: z}`, bornée
 *     pour que la capture couvre toujours la fenêtre ;
 *   · le CURSEUR (flèche à l'ordinateur, point de toucher au téléphone) va vers l'élément (power3), le CLIC se voit
 *     (0,82 puis 1) avec une onde ;
 *   · la SAISIE rejoue de vraies images de la zone, une case de la planche toutes les deux lettres (une seule image :
 *     jamais une image pas encore décodée au moment de la capture) ;
 *   · le DÉFILEMENT descend la caméra, avec un flou bref au plus rapide (à la place du flou de mouvement) ;
 *   · le RACCORD SUR LE CLIC : l'écran d'arrivée remplace la capture au moment du clic.
 *
 * Les données de la scène (coordonnées, temps) viennent du code (`demo/stage.ts`) ; aucune ne vient d'un modèle.
 */
export const DEMO_RUNTIME = String.raw`(function () {
  if (window.__demo) return;
  var ease3 = 'power3.inOut', easeOut = 'power3.out';
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  window.__demo = function (tl, root, D, s) {
    var vp = root.querySelector('[data-demo-viewport]');
    var world = root.querySelector('[data-demo-world]');
    if (!vp || !world) return;
    var VW = s.viewport.width, VH = s.viewport.height, PW = s.page.width, PH = s.page.height;
    var fit = root.querySelector('[data-demo-fit]');
    if (fit) {
      // La fenêtre de l'appareil, mise à l'échelle dans la place que le cadre lui laisse (mesurée à l'exécution).
      var box = fit.getBoundingClientRect(), outer = root.getBoundingClientRect();
      var availW = fit.clientWidth || box.width || outer.width, availH = fit.clientHeight || box.height || outer.height;
      var k = Math.min(availW / VW, availH / VH);
      vp.style.transform = 'scale(' + k + ')';
      vp.style.transformOrigin = '0 0';
      vp.parentElement.style.width = (VW * k) + 'px';
      vp.parentElement.style.height = (VH * k) + 'px';
    }
    // La caméra : (cx, cy) le point CSS de la page au centre de la fenêtre, z le zoom.
    function view(c) {
      var z = c.z, x = VW / 2 - c.cx * z, y = VH / 2 - c.cy * z;
      x = clamp(x, VW - PW * z, 0); y = clamp(y, VH - PH * z, 0);
      return { x: x, y: y, scale: z, transformOrigin: '0 0' };
    }
    function at(sel, from, to, t, d, ease) { var el = typeof sel === 'string' ? root.querySelector(sel) : sel; if (!el) return; tl.fromTo(el, from, Object.assign({}, to, { duration: d, ease: ease, immediateRender: false }), t); }
    var cursor = root.querySelector('[data-demo-cursor]');
    var ripple = root.querySelector('[data-demo-ripple]');
    var after = root.querySelector('[data-demo-after]');
    var touch = s.device === 'mobile';
    var cam = { cx: VW / 2, cy: VH / 2, z: 1 };
    var tip = { x: VW * 0.78, y: VH * 0.86 };
    gsap.set(world, view(cam));
    if (cursor) gsap.set(cursor, { x: tip.x - 2, y: tip.y - 2, opacity: 0, scale: 1, transformOrigin: '2px 2px' });
    if (ripple) gsap.set(ripple, { opacity: 0, scale: 0.3 });
    if (after) gsap.set(after, { opacity: 0 });
    root.querySelectorAll('[data-demo-typing]').forEach(function (el) { gsap.set(el, { opacity: 0 }); });
    // Une dérive lente, toujours : un écran figé fait diaporama.
    var first = s.actions.length ? s.actions[0].at : D;
    if (first > 0.4) {
      var drift = { cx: cam.cx, cy: cam.cy + Math.min(40, (PH - VH) * 0.05), z: 1.03 };
      at(world, view(cam), view(drift), 0, Math.max(0.6, first), 'sine.inOut');
      cam = drift;
    }
    var visible = false;
    s.actions.forEach(function (a, i) {
      var b = a.box;
      var cx = b ? b.x + b.w / 2 : cam.cx, cy = b ? b.y + b.h / 2 : cam.cy;
      if (a.kind === 'scroll') {
        var to = { cx: VW / 2, cy: clamp((a.scrollTo || cy) + VH / 2, VH / 2, PH - VH / 2), z: 1 };
        at(world, view(cam), view(to), a.at, a.duration, ease3);
        tl.fromTo(world, { filter: 'blur(0px)' }, { filter: 'blur(3px)', duration: a.duration / 2, ease: 'power2.in', immediateRender: false }, a.at);
        tl.fromTo(world, { filter: 'blur(3px)' }, { filter: 'blur(0px)', duration: a.duration / 2, ease: 'power2.out', immediateRender: false }, a.at + a.duration / 2);
        cam = to;
        return;
      }
      if (a.kind === 'show') {
        var look = { cx: cx, cy: cy, z: Math.max(1, cam.z * 0.98) };
        at(world, view(cam), view(look), a.at, a.duration, 'sine.inOut');
        cam = look;
        return;
      }
      // Clic ou saisie : la caméra se rapproche de l'élément (la zone tient dans 70 % de la fenêtre), le curseur y va.
      var zoom = b ? clamp(Math.min((VW * 0.7) / Math.max(b.w, 40), (VH * 0.6) / Math.max(b.h, 24)), 1.15, a.kind === 'type' ? 2.2 : 1.8) : 1.4;
      var near = { cx: cx, cy: cy, z: zoom };
      var move = Math.min(0.9, a.duration * 0.55);
      at(world, view(cam), view(near), a.at, move, ease3);
      cam = near;
      if (cursor) {
        if (!visible) { at(cursor, { opacity: 0 }, { opacity: 1 }, a.at, 0.2, 'power1.out'); visible = true; }
        var aim = { x: cx - 2 + (touch ? -9 : 0), y: cy - 2 + (touch ? -9 : 0) };
        at(cursor, { x: tip.x - 2, y: tip.y - 2 }, aim, a.at, move, ease3);
        tip = { x: cx, y: cy };
        var c = a.at + move + 0.05;
        at(cursor, { scale: 1 }, { scale: 0.82 }, c, 0.06, 'power2.in');
        at(cursor, { scale: 0.82 }, { scale: 1 }, c + 0.06, 0.12, 'power2.out');
        if (ripple) {
          tl.set(ripple, { x: cx - 30, y: cy - 30 }, c);
          at(ripple, { opacity: 0.85, scale: 0.3 }, { opacity: 0, scale: 2.2 }, c + 0.03, 0.45, 'power2.out');
        }
        if (a.kind === 'type') at(cursor, { opacity: 1 }, { opacity: 0 }, c + 0.2, 0.25, 'power1.out'), (visible = false);
      }
      if (a.kind === 'type' && a.typing) {
        // La saisie : les cases de la planche, à intervalles réguliers sur la durée du geste.
        var ty = a.typing, el = root.querySelector('[data-demo-typing="' + i + '"]');
        if (el) {
          var sprite = el.querySelector('img');
          var t0 = a.at + move + 0.15, span = Math.max(0.4, a.duration - move - 0.25);
          tl.set(el, { opacity: 1 }, t0);
          for (var f = 0; f < ty.frames; f++) {
            var col = f % ty.cols, row = Math.floor(f / ty.cols);
            tl.set(sprite, { x: -col * ty.cell.w, y: -row * ty.cell.h }, t0 + (f / Math.max(1, ty.frames - 1)) * span);
          }
        }
      }
      if (a.kind === 'click' && after && i === s.actions.length - 1) {
        // Le raccord sur le clic : l'écran d'arrivée remplace la capture, la caméra recule pour le montrer.
        var cut = a.at + move + 0.18;
        tl.set(after, { opacity: 1 }, cut);
        var back = { cx: VW / 2, cy: VH / 2, z: 1 };
        at(world, view(near), view(back), cut + 0.05, 0.7, easeOut);
        cam = back;
        if (cursor) at(cursor, { opacity: 1 }, { opacity: 0 }, cut, 0.2, 'power1.out');
      }
    });
  };
})();`;

/** Un script de scène d'écran : uniquement des données pour le runtime. */
export const isDemoScript = (script?: string): boolean => Boolean(script && /^__demo\(tl, root, D, \{/.test(script.trim()));
