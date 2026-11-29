/* =====================================================================
   CELEBRAI 2026 — Camada de ambientação celestial (celebrai-fx.js)
   Nuvens nas passagens entre dobras, lens flare, poeira dourada,
   câmera guiada pelo scroll e "viagem pelas nuvens" no menu.
   Sem dependências. Funciona na versão pronta (site/) e no projeto
   editável (public/assets/fx/). Respeita prefers-reduced-motion.
   ===================================================================== */
(() => {
  'use strict';
  const script = document.currentScript;
  const BASE = new URL('.', script ? script.src : location.href).href;
  const RM = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.documentElement;
  root.classList.add('fx');
  if (RM) root.classList.add('fx-still');

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const bell = (x, w) => Math.exp(-(x / w) * (x / w));
  const ease = (t) => t * t * (3 - 2 * t);
  const PROT_NEAR = 120, PROT_FADE = 140;           // px: proteção dos botões contra o véu das nuvens
  const PROTECT = '.synopsis-head, .synopsis-acts, .synopsis-text, .solists-head, .solo-cover, .cast-heading, .cast-rail, .cast-rail-controls, .personal-content, .personal-preview, .finale-content';
  const el = (tag, cls, parent) => { const n = document.createElement(tag); if (cls) n.className = cls; if (parent) parent.appendChild(n); return n; };
  const img = (file, cls, parent) => { const n = el('img', cls, parent); n.src = BASE + file; n.alt = ''; n.decoding = 'async'; n.draggable = false; return n; };

  let vw = innerWidth, vh = innerHeight, mobile = vw <= 700;
  let sections = [], seams = [], hots = [], world, fixed, flare, dust, travelLayer;
  let mouseX = .5, mouseY = .3, scrollY0 = scrollY, velocity = 0, intensity = 0, traveling = false, act = 0;

  /* ---------- montagem ---------- */
  function whenReady(fn) {
    const ok = () => document.querySelector('main#inicio > footer') && document.querySelector('.cast-rail');
    if (ok()) return fn();
    const mo = new MutationObserver(() => { if (ok()) { mo.disconnect(); fn(); } });
    mo.observe(document.body, { childList: true, subtree: true });
  }

  function buildFixed() {
    fixed = el('div', 'fx-fixed', document.body);
    fixed.setAttribute('aria-hidden', 'true');
    el('div', 'fx-rays', fixed);
    el('div', 'fx-wash', fixed);
    dust = el('canvas', 'fx-dust', fixed);
    flare = el('div', 'fx-flare', fixed);
    const parts = [
      ['flare-core.webp', 'fl-core', 0], ['flare-streak.webp', 'fl-streak', 0],
      ['flare-orb.webp', 'fl-g fl-a', .32], ['flare-hex.webp', 'fl-g fl-b', .62],
      ['flare-ring.webp', 'fl-g fl-c', .95], ['flare-hex.webp', 'fl-g fl-d', 1.28],
      ['flare-orb.webp', 'fl-g fl-e', 1.62],
    ];
    flare.parts = parts.map(([file, cls, k]) => { const n = img(file, cls, flare); n.k = k; return n; });
    flare.core = flare.parts[0];

    travelLayer = el('div', 'fx-travel', document.body);
    travelLayer.setAttribute('aria-hidden', 'true');
    el('div', 'tv-wash', travelLayer);
    img('cloud-bank-2.webp', 'tv-c tv-l', travelLayer);
    img('cloud-bank.webp', 'tv-c tv-r', travelLayer);
    img('cloud-bank-l.webp', 'tv-c tv-bl', travelLayer);
    img('cloud-bank-r.webp', 'tv-c tv-br', travelLayer);
    img('cloud-wisp.webp', 'tv-c tv-t', travelLayer);
    img('flare-core.webp', 'tv-sun', travelLayer);
  }

  function buildWorld() {
    world = el('div', 'fx-world', document.body);
    world.setAttribute('aria-hidden', 'true');
    sections = [...document.querySelectorAll('main#inicio > section, main#inicio > footer')];
    sections.forEach((s, i) => { s.classList.add('fx-cam'); s.dataset.fxDir = i % 2 ? '-1' : '1'; });
    seams = sections.slice(1).map((s, i) => {
      const seam = el('div', 'fx-seam', world);
      seam.dataset.after = sections[i].id || 'secao';
      const flip = i % 2 === 1;
      seam.layers = {
        glow: el('div', 'sm-glow', seam),
        back: img(i % 3 === 1 ? 'cloud-bank-2.webp' : 'cloud-bank.webp', 'sm-back' + (flip ? ' flip' : ''), seam),
        left: img('cloud-bank-l.webp', 'sm-side sm-left', seam),
        right: img('cloud-bank-r.webp', 'sm-side sm-right', seam),
        wisp: img('cloud-wisp.webp', 'sm-wisp' + (flip ? '' : ' flip'), seam),
        front: img(i % 2 ? 'cloud-bank.webp' : 'cloud-bank-2.webp', 'sm-front', seam),
      };
      seam.section = s;
      // Ministérios → Envie o convite: o branco da arte encontra o céu; a nuvem de fundo fica mais densa
      seam.boost = sections[i].id === 'frentes' ? 1.3 : 1;
      return seam;
    });
    measure();
  }

  function measure() {
    vw = innerWidth; vh = innerHeight; mobile = vw <= 700;
    // altura pelo fim do <main>: usar scrollHeight incluiria a própria camada e o
    // deslocamento das revelações, e a página ganhava uma faixa vazia no fim
    const main = document.querySelector('main#inicio');
    const docH = main.getBoundingClientRect().bottom + scrollY;
    world.style.height = docH + 'px';
    seams.forEach((seam) => {
      const r = seam.section.getBoundingClientRect();
      const ov = parseFloat(getComputedStyle(seam.section).marginTop) || 0; // dobras sobrepostas usam margem negativa
      seam.y = r.top + scrollY - ov / 2;
      seam.style.top = seam.y + 'px';
    });
    sections.forEach((s) => { const r = s.getBoundingClientRect(); s.top = r.top + scrollY; s.h = r.height; });
    /* botões pintados na arte (Abrir convite, Salvar na agenda, Como chegar, Abrir no mapa).
       As frações são medidas dentro da caixa da arte, então não dependem da câmera. */
    hots = [];
    sections.forEach((s) => {
      const box = s.firstElementChild, list = s.querySelectorAll('.hot');
      s.hotY = null;
      if (!box || !list.length) return;
      const br = box.getBoundingClientRect();
      let sum = 0;
      list.forEach((n) => {
        const r = n.getBoundingClientRect();
        const a = (r.top - br.top) / br.height, b = (r.bottom - br.top) / br.height;
        hots.push({ top: s.top + a * s.h, bottom: s.top + b * s.h });
        sum += (a + b) / 2;
      });
      s.hotY = sum / list.length;
      // a câmera dá zoom a partir dos botões, para que eles não saiam da dobra
      if (!s.classList.contains('fold-opening')) box.style.transformOrigin = `50% ${(s.hotY * 100).toFixed(2)}%`;
    });
    /* pessoas e informações das dobras montadas em HTML: as nuvens não passam por cima delas */
    // nas dobras com arte o título fica no alto da imagem: a faixa de cima também é protegida
    sections.forEach((s) => { if (s.classList.contains('fold') && !s.classList.contains('fold-opening')) hots.push({ top: s.top, bottom: s.top + s.h * .3 }); });
    document.querySelectorAll(PROTECT).forEach((n) => {
      const r = n.getBoundingClientRect();
      if (r.height) hots.push({ top: r.top + scrollY, bottom: r.bottom + scrollY });
    });
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    dust.width = vw * dpr; dust.height = vh * dpr; dust.dpr = dpr;
    seedDust();
    frame(performance.now(), true);
  }

  /* ---------- poeira dourada ---------- */
  let motes = [];
  function seedDust() {
    const n = RM ? 0 : mobile ? 22 : 48;
    motes = Array.from({ length: n }, () => ({
      x: Math.random(), y: Math.random(), z: .3 + Math.random() * .9,
      r: .6 + Math.random() * 2.2, vx: (Math.random() - .5) * .006, vy: -.004 - Math.random() * .01,
      ph: Math.random() * 6.28, sp: .6 + Math.random() * 1.6,
    }));
  }
  function drawDust(t, dt) {
    const c = dust.getContext('2d'), d = dust.dpr, W = dust.width, H = dust.height;
    c.clearRect(0, 0, W, H);
    c.globalCompositeOperation = 'lighter';
    for (const m of motes) {
      m.x += m.vx * dt * m.z; m.y += (m.vy * m.z - velocity * .00009 * m.z) * dt;
      if (m.y < -.05) { m.y = 1.05; m.x = Math.random(); } if (m.y > 1.05) m.y = -.05;
      if (m.x < -.05) m.x = 1.05; if (m.x > 1.05) m.x = -.05;
      const tw = .45 + .55 * Math.sin(t * .001 * m.sp + m.ph);
      const R = m.r * d * (1 + m.z) * (1 + intensity * .6);
      const x = m.x * W, y = m.y * H;
      const g = c.createRadialGradient(x, y, 0, x, y, R * 4);
      const a = (.25 + .55 * tw) * (.55 + intensity * .45);
      g.addColorStop(0, `rgba(255,248,222,${a})`);
      g.addColorStop(.25, `rgba(255,222,150,${a * .45})`);
      g.addColorStop(1, 'rgba(255,210,120,0)');
      c.fillStyle = g; c.fillRect(x - R * 4, y - R * 4, R * 8, R * 8);
    }
  }

  /* ---------- quadro a quadro ---------- */
  let last = performance.now();
  function frame(now, force) {
    const dt = Math.min(64, now - last); last = now;
    const sy = scrollY;
    velocity = velocity * .85 + (sy - scrollY0) * .15 * (16 / Math.max(dt, 1)); scrollY0 = sy;
    const center = sy + vh * .5;
    /* as nuvens só aparecem enquanto a pessoa rola a página; parada, a tela fica limpa */
    const want = traveling ? 1 : clamp(Math.abs(velocity) / 4, 0, 1);
    act += (want - act) * (want > act ? .25 : .045);

    /* passagens de nuvem */
    let I = 0, P = 0;
    for (const seam of seams) {
      const q = (seam.y - center) / vh; // >0 abaixo do centro, <0 acima
      const on = Math.abs(q) < 1.5;
      if (seam.on !== on || force) { seam.on = on; seam.style.visibility = on ? 'visible' : 'hidden'; }
      if (!on) continue;
      const L = seam.layers;
      const pass = bell(q, mobile ? .16 : .2);         // ápice da travessia (mais curta no celular)
      const near = bell(q, mobile ? .3 : .4);
      I = Math.max(I, pass);
      /* proteção dos botões: se a emenda (ou a nuvem que se desloca com ela)
         passa a menos de ~120 px de um botão visível, as camadas recuam */
      const ys = sy, seamY = seam.y - ys;
      const marks = [seamY, seamY - q * .7 * vh, seamY - q * .46 * vh];
      let prot = 0;
      for (const h of hots) {
        const top = h.top - ys, bottom = h.bottom - ys;
        if (bottom < -40 || top > vh + 40) continue;
        for (const m of marks) {
          const d = m < top ? top - m : m > bottom ? m - bottom : 0;
          prot = Math.max(prot, 1 - ease(clamp((d - PROT_NEAR) / PROT_FADE, 0, 1)));
        }
      }
      P = Math.max(P, prot);
      const keep = (k) => (RM ? 1 : act) * (1 - prot * k);
      if (RM) {
        L.back.style.opacity = (.55 * keep(.8)).toFixed(3); L.left.style.opacity = L.right.style.opacity = (.5 * keep(.7)).toFixed(3);
        L.front.style.opacity = 0; L.wisp.style.opacity = (.35 * keep(.95)).toFixed(3); L.glow.style.opacity = (.4 * keep(.95)).toFixed(3);
        continue;
      }
      const out = clamp(-q, 0, 1.5);                   // já atravessou: nuvens se abrem
      const inn = clamp(q, 0, 1.5);                    // ainda vai atravessar
      /* com a tela parada as nuvens continuam, mas se afastam para as laterais
         e para a faixa da emenda, longe de pessoas e textos */
      const rest = 1 - act;
      const spread = Math.max(ease(clamp(Math.abs(q) / .9, 0, 1)), rest);
      const sideX = spread * (mobile ? 42 : 26) + rest * (mobile ? 22 : 10);
      const keepRest = (k, base, kr) => (act + rest * base) * (1 - prot * (k * act + kr * rest));
      L.back.style.transform = `translate(-50%,calc(-50% + ${q * 14}vh)) scale(${(1 + out * .35) * (seam.boost > 1 ? 1.15 : 1)})`;
      L.back.style.opacity = Math.min(1, near * .85 * seam.boost * keepRest(.75, .45, .9)).toFixed(3);
      L.left.style.transform = `translate(${-sideX}vw, calc(-55% + ${-q * 22}vh)) scale(${1 + out * .5})`;
      L.right.style.transform = `translate(${sideX}vw, calc(-45% + ${-q * 30}vh)) scale(${1 + out * .55})`;
      L.left.style.opacity = L.right.style.opacity = (bell(q, .6) * .9 * keepRest(.7, .85, .35)).toFixed(3);
      L.wisp.style.transform = `translate(-50%, calc(-50% + ${-q * 46}vh)) scale(${1.1 + out * .8})`;
      L.wisp.style.opacity = (bell(q + .05, mobile ? .24 : .32) * .7 * keep(.95)).toFixed(3);
      const fz = 1 + out * 2.4 + inn * .2;
      L.front.style.transform = `translate(-50%, calc(-50% + ${-q * 70}vh)) scale(${fz})`;
      L.front.style.opacity = (pass * (mobile ? .45 : .68) * keep(.95)).toFixed(3);
      L.glow.style.opacity = (bell(q, mobile ? .22 : .3) * .6 * keep(.95)).toFixed(3);
      L.glow.style.transform = `translate(-50%,-50%) scale(${1 + pass * .35})`;
    }
    if (!traveling) I *= (mobile ? .5 : 1) * (1 - P * .8) * act;
    else I = 1;
    intensity = intensity * .8 + I * .2;
    fixed.style.setProperty('--fx-i', intensity.toFixed(3));

    /* câmera por dobra */
    if (!RM) for (const s of sections) {
      const p = clamp((center - (s.top + s.h / 2)) / ((vh + s.h) / 2), -1.2, 1.2); // <0 entrando, >0 saindo
      if (Math.abs(p) > 1.15 && s.fxIdle && !force) continue;
      s.fxIdle = Math.abs(p) > 1.15;
      const a = Math.abs(p), dir = +s.dataset.fxDir;
      let sc, ty, tx, r;
      if (s.classList.contains('fold-opening')) {
        const o = clamp(p, 0, 1);                       // a câmera mergulha pelos portões
        sc = 1 + o * .4; ty = -o * 9; tx = 0; r = 0;
      } else if (s.tagName === 'FOOTER') {
        sc = 1 + clamp(-p, 0, 1) * .12; ty = p * 4; tx = 0; r = 0;
      } else if (s.hotY != null) {
        // dobra com botões: sem deslocamento vertical, só zoom ancorado nos botões
        sc = 1 + a * .12; ty = 0; tx = p * 1.2 * dir; r = p * .3 * dir;
      } else {
        sc = 1 + a * .15; ty = p * 6; tx = p * 1.2 * dir; r = p * .38 * dir;
      }
      s.style.setProperty('--fx-s', sc.toFixed(4));
      s.style.setProperty('--fx-ty', ty.toFixed(3) + '%');
      s.style.setProperty('--fx-tx', tx.toFixed(3) + '%');
      s.style.setProperty('--fx-r', r.toFixed(3) + 'deg');
      s.style.setProperty('--fx-p', p.toFixed(3));
    }

    /* lens flare */
    /* a fonte fica nas faixas laterais de cima (x 8–30% ou 70–92%, y 3–12%),
       longe da marca. Ao trocar de lado, o flare some e reaparece do outro. */
    const t = now * .001;
    const u = Math.sin(t * .07 + sy * .0007);
    const side = u < 0 ? -1 : 1;
    const fx = clamp(.2 + .21 * Math.abs(u) + (mouseX - .5) * -.06 * side, .2, .42);
    const sx = vw * (.5 + side * fx);
    const syy = vh * clamp(.075 + .045 * Math.cos(t * .05 + sy * .0005) + (mouseY - .5) * -.03, .03, .12);
    const cross = ease(clamp(Math.abs(u) / .22, 0, 1));
    const cx = vw * .5, cy = vh * .55;
    const hero = sections[0];
    const heroVis = hero ? clamp(1 - (sy - hero.top) / hero.h, 0, 1) : 0;
    flare.core.style.opacity = (.9 - .4 * heroVis).toFixed(3);
    for (const n of flare.parts) {
      const x = sx + (cx - sx) * n.k * 2, y = syy + (cy - syy) * n.k * 2;
      n.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
    }
    flare.style.opacity = ((RM ? .35 : .32 + act * .18 + intensity * .4) * (RM ? 1 : cross) * (1 - P * .6)).toFixed(3);

    if (!RM) drawDust(now, dt);
  }

  function loop(now) { frame(now); requestAnimationFrame(loop); }

  /* ---------- revelações com profundidade ---------- */
  function reveals() {
    const targets = [
      '.synopsis-head', '.synopsis-acts', '.synopsis-text', '.solists-head', '.solo-cover', '.cast-heading', '.cast-rail', '.cast-rail-controls',
      '.personal-content:not(.personal-share)', '.personal-preview', '.personal-share', '.finale-content',
    ];
    const nodes = document.querySelectorAll(targets.join(','));
    nodes.forEach((n, i) => { n.setAttribute('data-fx-rv', ''); n.style.setProperty('--rv-d', (i % 3) * .12 + 's'); });
    if (RM) { nodes.forEach((n) => n.setAttribute('data-fx-in', '')); return; }
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) { e.target.setAttribute('data-fx-in', ''); io.unobserve(e.target); }
    }), { threshold: .18, rootMargin: '0px 0px -8% 0px' });
    nodes.forEach((n) => io.observe(n));
  }

  /* ---------- viagem pelas nuvens (menu, abrir convite, voltar ao início) ---------- */
  function travel(target) {
    if (!target) return;
    if (RM || traveling) { target.scrollIntoView({ behavior: 'instant', block: 'start' }); return; }
    traveling = true;
    travelLayer.classList.remove('tv-out');
    travelLayer.classList.add('tv-in');
    setTimeout(() => {
      target.scrollIntoView({ behavior: 'instant', block: 'start' });
      travelLayer.classList.replace('tv-in', 'tv-out');
      // imagens que terminam de carregar podem empurrar a dobra alguns px: realinha sob as nuvens
      const align = () => { if (Math.abs(target.getBoundingClientRect().top - (parseFloat(getComputedStyle(target).scrollMarginTop) || 0)) > 1) target.scrollIntoView({ behavior: 'instant', block: 'start' }); };
      setTimeout(align, 160); setTimeout(align, 480);
      setTimeout(() => { travelLayer.classList.remove('tv-out'); traveling = false; }, 1150);
    }, 620);
  }
  function hookNavigation() {
    window.addEventListener('click', (e) => {
      const cta = e.target.closest('.hero-cta');
      if (cta) { e.preventDefault(); e.stopPropagation(); travel(document.getElementById('convite')); return; }
      const a = e.target.closest('.menu a[href^="#"], .celebrai-finale a[href^="#"]');
      if (a) {
        const id = a.getAttribute('href').slice(1);
        const target = id === 'inicio' ? document.getElementById('abertura') : document.getElementById(id);
        if (target) { e.preventDefault(); travel(target); } // o React ainda fecha o menu
      }
    }, true);
  }

  /* ---------- início ---------- */
  whenReady(() => {
    buildFixed();
    buildWorld();
    reveals();
    hookNavigation();
    addEventListener('resize', () => { clearTimeout(measure.t); measure.t = setTimeout(measure, 120); });
    addEventListener('load', measure);
    new ResizeObserver(() => { clearTimeout(measure.t); measure.t = setTimeout(measure, 120); }).observe(document.querySelector('main#inicio'));
    addEventListener('pointermove', (e) => { mouseX = e.clientX / vw; mouseY = e.clientY / vh; }, { passive: true });
    requestAnimationFrame(loop);
  });
})();
