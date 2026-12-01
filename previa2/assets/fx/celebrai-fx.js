/* =====================================================================
   CELEBRAI 2026 — Camada de ambientação celestial (celebrai-fx.js)
   Passagens de nuvem entre as seções guiadas pela rolagem, lens flare,
   poeira dourada, câmera por dobra e "viagem pelas nuvens" no menu.
   Sem dependências. Respeita prefers-reduced-motion.

   Passagem = trecho de rolagem em que a seção atual some sob as nuvens e a
   próxima aparece. O progresso depende só da posição da rolagem: para quando
   a pessoa para e volta ao rolar para cima.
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
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const el = (tag, cls, parent) => { const n = document.createElement(tag); if (cls) n.className = cls; if (parent) parent.appendChild(n); return n; };
  const img = (file, cls, parent) => { const n = el('img', cls, parent); n.src = BASE + file; n.alt = ''; n.decoding = 'async'; n.draggable = false; return n; };

  /* ---------- as passagens: chave = id da seção atual ---------- */
  // k = variação; cover = quanto encobre no ápice; veil = véu de tela inteira; tint = cor do véu e do brilho
  const PASS = {
    abertura:     { k: 'travessia', cover: 1,   veil: .9,  tint: 'gold'  }, // Abertura → Convite
    convite:      { k: 'cortina',   cover: .95, veil: .8,  tint: 'sky'   }, // Convite → Sinopse
    sinopse:      { k: 'subida',    cover: .95, veil: .82, tint: 'sky', shift: .12, out: .68 }, // Sinopse → A jornada
    jornada:      { k: 'clarao',    cover: .85, veil: .72, tint: 'gold'  }, // A jornada → Solistas
    solistas:     { k: 'nevoa',     cover: .6,  veil: .42, tint: 'sky'   }, // Solistas → Elenco
    elenco:       { k: 'vento',     cover: .9,  veil: .78, tint: 'sky'   }, // Elenco → Ministérios
    frentes:      { k: 'densa',     cover: 1,   veil: .92, tint: 'white' }, // Ministérios → Envie o convite
    compartilhar: { k: 'descida',   cover: .9,  veil: .8,  tint: 'sky', shift: .2, out: .64 }, // Envie o convite → Onde a eternidade começa
    local:        { k: 'final',     cover: .92, veil: .82, tint: 'gold'  }, // Onde a eternidade começa → Encerramento
  };
  // lens flare: posição da luz em cada arte (fração da largura e da altura da seção); s = força
  const FLARE = {
    abertura: { x: .5, y: .2, mx: .5, my: .16, s: .75 },
    jornada:  { x: .5, y: .42, mx: .5, my: .2, s: .7 },
    solistas: { x: .5, y: .3, mx: .5, my: .26, s: .55 },
    local:    { x: .63, y: .32, mx: .5, my: .5, s: .85 },
  };
  const HOT = '.hot, .personal-actions, #personalName, .solo-cover, .cast-rail-controls, .finale-content .action';

  let vw = innerWidth, vh = innerHeight, mobile = vw <= 700, tablet = vw > 700 && vw < 1100;
  let sections = [], seams = [], hots = [], slots = [], fixed, flare, dust, veil, travelLayer;
  let mouseX = .5, mouseY = .3, scrollY0 = scrollY, velocity = 0, intensity = 0, traveling = false, travelTarget = null;
  let lastW = vw, maxY = 0;

  /* ---------- montagem ---------- */
  function whenReady(fn) {
    const ok = () => document.querySelector('main#inicio > footer') && document.querySelector('.cast-rail');
    if (ok()) return fn();
    const mo = new MutationObserver(() => { if (ok()) { mo.disconnect(); fn(); } });
    mo.observe(document.body, { childList: true, subtree: true });
  }

  function buildFixed() {
    veil = el('div', 'fx-veil', document.body);
    veil.setAttribute('aria-hidden', 'true');
    const pass = el('div', 'fx-pass', document.body);
    pass.setAttribute('aria-hidden', 'true');
    // 3 conjuntos de nuvens reaproveitados pelas passagens próximas (antes: 6 imagens em cada uma das 9 passagens)
    for (let i = 0; i < 3; i++) {
      const s = el('div', 'fx-slot', pass);
      s.L = {
        glow: el('div', 'ps-glow', s),
        back: img('cloud-bank-2.webp', 'ps-back', s),
        left: img('cloud-bank-l.webp', 'ps-side', s),
        right: img('cloud-bank-r.webp', 'ps-side', s),
        wisp: img('cloud-wisp.webp', 'ps-wisp', s),
        front: img('cloud-bank.webp', 'ps-front', s),
      };
      s.cache = {};
      slots.push(s);
    }

    fixed = el('div', 'fx-fixed', document.body);
    fixed.setAttribute('aria-hidden', 'true');
    // raios desenhados uma vez numa imagem com transparência própria (antes: gradiente cônico + máscara recalculados na tela inteira)
    const rc = document.createElement('canvas'); rc.width = rc.height = 768;
    const g = rc.getContext('2d');
    for (let a = 0; a < 360; a += 13) {
      g.beginPath(); g.moveTo(384, 384);
      g.arc(384, 384, 384, (a + 5) * Math.PI / 180, (a + 6.5) * Math.PI / 180); g.closePath();
      g.fillStyle = 'rgba(255,244,214,.55)'; g.fill();
    }
    g.globalCompositeOperation = 'destination-in';
    const m = g.createRadialGradient(384, 384, 0, 384, 384, 384);
    m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(.12, 'rgba(0,0,0,0)'); m.addColorStop(.44, '#000'); m.addColorStop(.96, 'rgba(0,0,0,.35)'); m.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = m; g.fillRect(0, 0, 768, 768);
    const rays = el('img', 'fx-rays', fixed); rays.alt = ''; rays.src = rc.toDataURL('image/png');
    el('div', 'fx-wash', fixed);
    dust = el('canvas', 'fx-dust', fixed);
    flare = el('div', 'fx-flare', fixed);
    const parts = [
      ['flare-core-a.webp', 'fl-core', 0], ['flare-streak-a.webp', 'fl-streak', 0],
      ['flare-orb-a.webp', 'fl-g fl-a', .32], ['flare-hex-a.webp', 'fl-g fl-b', .62],
      ['flare-ring-a.webp', 'fl-g fl-c', .95], ['flare-hex-a.webp', 'fl-g fl-d', 1.28],
      ['flare-orb-a.webp', 'fl-g fl-e', 1.62],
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
    img('flare-core-a.webp', 'tv-sun', travelLayer);
  }

  function buildSeams() {
    sections = [...document.querySelectorAll('main#inicio > section, main#inicio > footer')];
    sections.forEach((s, i) => { s.classList.add('fx-cam'); s.dataset.fxDir = i % 2 ? '-1' : '1'; s.cam = {}; });
    seams = sections.slice(1).map((s, i) => {
      const id = sections[i].id || 'secao';
      const prev = s.previousElementSibling, gap = prev && prev.classList.contains('sky-passage') ? prev : null;
      return { section: s, from: id, cfg: PASS[id] || PASS.solistas, flip: i % 2 === 1, gap };
    });
    measure(true);
  }

  function measure(widthChanged) {
    vw = innerWidth; mobile = vw <= 700; tablet = vw > 700 && vw < 1100;
    // no celular a altura muda quando a barra do navegador aparece ou some: a referência só muda com a largura
    if (widthChanged || !mobile) vh = innerHeight;
    seams.forEach((seam) => {
      const r = seam.section.getBoundingClientRect();
      const ov = parseFloat(getComputedStyle(seam.section).marginTop) || 0; // dobras sobrepostas usam margem negativa
      seam.y = r.top + scrollY - ov / 2;
      // passagem com espaço próprio: o centro da passagem é o centro desse trecho de céu
      if (seam.gap) { const g = seam.gap.getBoundingClientRect(); seam.y = g.top + scrollY + g.height / 2; seam.spanFix = g.height * .8; }
    });
    sections.forEach((s) => { const r = s.getBoundingClientRect(); s.top = r.top + scrollY; s.h = r.height; });
    // a passagem nunca é mais longa que as seções vizinhas: entre duas passagens o conteúdo fica totalmente legível
    seams.forEach((seam, i) => { seam.minH = Math.min(sections[i].h, sections[i + 1].h); });
    sections.forEach((s) => {
      const box = s.firstElementChild, list = s.querySelectorAll('.hot');
      s.hotY = null;
      if (!box || !list.length) return;
      const br = box.getBoundingClientRect();
      let sum = 0;
      list.forEach((n) => { const r = n.getBoundingClientRect(); sum += ((r.top + r.bottom) / 2 - br.top) / br.height; });
      s.hotY = sum / list.length;
      // a câmera dá zoom a partir dos botões, para que eles não saiam da dobra
      if (!s.classList.contains('fold-opening')) box.style.transformOrigin = `50% ${(s.hotY * 100).toFixed(2)}%`;
    });
    hots = [...document.querySelectorAll(HOT)].map((n) => { const r = n.getBoundingClientRect(); return { top: r.top + scrollY, bottom: r.bottom + scrollY }; }).filter((h) => h.bottom > h.top);
    if (widthChanged || !dust.width) {
      const dpr = Math.min(devicePixelRatio || 1, 1.5) * .5; // meia resolução: a poeira é desfocada de propósito
      dust.width = Math.round(vw * dpr); dust.height = Math.round(Math.max(vh, innerHeight) * dpr); dust.dpr = dpr;
      if (!motes.length || widthChanged) seedDust();
    }
    lastW = vw;
    maxY = document.documentElement.scrollHeight - innerHeight;
    frame(performance.now(), true);
  }

  /* ---------- poeira dourada (sprite pronto em vez de gradiente por partícula) ---------- */
  let motes = [], sprite = null;
  function seedDust() {
    const n = RM ? 0 : mobile ? 0 : 30; // celular: sem poeira (reduz peso e piscar)
    motes = Array.from({ length: n }, () => ({
      x: Math.random(), y: Math.random(), z: .3 + Math.random() * .9,
      r: .5 + Math.random() * 1.3, vx: (Math.random() - .5) * .004, vy: -.002 - Math.random() * .005,
      ph: Math.random() * 6.28, sp: .35 + Math.random() * .9, rot: Math.random() * .6 - .3,
    }));
    // cintilação de quatro pontas (estrela de luz), no lugar das bolinhas
    sprite = document.createElement('canvas'); sprite.width = sprite.height = 64;
    const c = sprite.getContext('2d');
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 12);
    g.addColorStop(0, 'rgba(255,255,250,1)'); g.addColorStop(.35, 'rgba(255,240,200,.55)'); g.addColorStop(1, 'rgba(255,225,160,0)');
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    const ray = (w, h) => { const lg = c.createLinearGradient(32 - w, 0, 32 + w, 0); lg.addColorStop(0, 'rgba(255,236,190,0)'); lg.addColorStop(.5, 'rgba(255,252,240,.95)'); lg.addColorStop(1, 'rgba(255,236,190,0)'); c.fillStyle = lg; c.beginPath(); c.ellipse(32, 32, w, h, 0, 0, 6.29); c.fill(); };
    ray(31, 1.3); c.save(); c.translate(32, 32); c.rotate(Math.PI / 2); c.translate(-32, -32); ray(31, 1.3); c.restore();
    c.save(); c.translate(32, 32); c.rotate(Math.PI / 4); c.translate(-32, -32); ray(14, .8); c.rotate(0); c.restore();
    c.save(); c.translate(32, 32); c.rotate(-Math.PI / 4); c.translate(-32, -32); ray(14, .8); c.restore();
  }
  function drawDust(t, dt) {
    const c = dust.getContext('2d'), d = dust.dpr, W = dust.width, H = dust.height;
    c.clearRect(0, 0, W, H);
    c.globalCompositeOperation = 'lighter';
    for (const m of motes) {
      m.x += m.vx * dt * m.z; m.y += (m.vy * m.z - velocity * .00009 * m.z) * dt;
      if (m.y < -.05) { m.y = 1.05; m.x = Math.random(); } if (m.y > 1.05) m.y = -.05;
      if (m.x < -.05) m.x = 1.05; if (m.x > 1.05) m.x = -.05;
      const tw = Math.pow(Math.max(0, Math.sin(t * .001 * m.sp + m.ph)), 3); // acende e apaga, como um brilho
      const R = m.r * d * (1 + m.z) * (.55 + .7 * tw) * (1 + intensity * .4) * 6;
      c.globalAlpha = Math.min(1, (.12 + .88 * tw) * (.6 + intensity * .4));
      c.drawImage(sprite, m.x * W - R, m.y * H - R, R * 2, R * 2);
    }
    c.globalAlpha = 1;
  }

  /* ---------- escrita só quando o valor muda ---------- */
  const put = (n, cache, key, prop, v) => { if (cache[key] !== v) { cache[key] = v; n.style[prop] = v; } };
  const tr = (x, y, s) => `translate(calc(-50% + ${x.toFixed(2)}vw), calc(-50% + ${y.toFixed(2)}vh)) scale(${s.toFixed(3)})`;

  /* posição das nuvens de cada variação, em coordenadas da tela.
     a = chegada (0→1), r = saída (0→1), c = cobertura (0→1→0) */
  function place(s, cfg, a, r, c, flip) {
    const L = s.L, C = s.cache, k = cfg.k, n = 1 - a, f = flip ? -1 : 1;
    const o = { back: 0, left: 0, right: 0, wisp: 0, front: 0, glow: 0 };
    const p = { back: [0, 0, 1], left: [-40, 0, 1], right: [40, 0, 1], wisp: [0, 0, 1], front: [0, 0, 1], glow: [0, 0, 1] };
    if (k === 'subida' || k === 'densa' || k === 'descida') {
      const dir = k === 'descida' ? -1 : 1, D = k === 'densa' ? 1.15 : 1;
      p.front = [8 * f, dir * (72 * n - 72 * r), 1.25]; o.front = Math.min(1, c * 1.5) * D;
      p.back = [-6 * f, dir * (46 * n - 46 * r), 1.1]; o.back = Math.min(1, c * 1.2) * D;
      p.left = [-(34 + 14 * n + 14 * r), dir * (30 * n - 38 * r), 1.05]; p.right = [34 + 14 * n + 14 * r, dir * (36 * n - 30 * r), 1.05];
      o.left = o.right = c * .9;
      p.wisp = [0, dir * (95 * n - 95 * r), 1.2]; o.wisp = c * .65;
      o.glow = c * (k === 'densa' ? .8 : .45);
    } else if (k === 'cortina' || k === 'final') {
      const side = 20 + 58 * n + 58 * r;
      p.left = [-side, 4 * n - 4 * r, 1.15]; p.right = [side, -4 * n + 4 * r, 1.15]; o.left = o.right = Math.min(1, c * 1.4);
      p.back = [0, 10 * n - 10 * r, 1.05 + .2 * r]; o.back = c * .8;
      p.front = [0, 26 * n - 26 * r, 1.1]; o.front = c * .5;
      p.wisp = [-30 * n * f + 30 * r * f, 0, 1.1]; o.wisp = c * .5;
      o.glow = c * (k === 'final' ? .95 : .4); p.glow = [0, 0, .8 + .5 * c];
    } else if (k === 'vento') {
      p.front = [f * (90 * n - 90 * r), 6, 1.2]; o.front = Math.min(1, c * 1.4);
      p.back = [f * (64 * n - 64 * r), -8, 1.08]; o.back = c * .9;
      p.wisp = [f * (120 * n - 120 * r), -18, 1.15]; o.wisp = c * .7;
      p.left = [-38 + f * (30 * n - 30 * r), 14, 1]; p.right = [38 + f * (30 * n - 30 * r), -12, 1]; o.left = o.right = c * .7;
      o.glow = c * .35;
    } else if (k === 'travessia') {
      p.front = [0, 12 * n - 18 * r, .8 + 1.5 * a + 1.4 * r]; o.front = Math.min(1, c * 1.3);
      p.back = [0, 6 * n - 10 * r, 1 + .5 * a + .9 * r]; o.back = c * .95;
      const side = 12 + 30 * n + 34 * r;
      p.left = [-side, 8, 1 + .4 * r]; p.right = [side, -6, 1 + .4 * r]; o.left = o.right = c * .9;
      p.wisp = [0, 30 * n - 40 * r, 1.2 + r]; o.wisp = c * .6;
      o.glow = c * .9; p.glow = [0, 0, .7 + .6 * c];
    } else if (k === 'clarao') {
      o.glow = c; p.glow = [0, 0, .5 + .9 * a];
      p.wisp = [0, 70 * n - 70 * r, 1.2]; o.wisp = c * .75;
      p.back = [0, 30 * n - 30 * r, 1.05]; o.back = c * .55;
      p.left = [-(36 + 20 * n + 20 * r), 10, 1]; p.right = [36 + 20 * n + 20 * r, -10, 1]; o.left = o.right = c * .6;
      p.front = [0, 40 * n - 40 * r, 1.1]; o.front = c * .35;
    } else { // névoa: as duas seções já dividem o mesmo céu, a passagem é leve
      p.back = [0, 22 * n - 22 * r, 1.05]; o.back = c * .6;
      p.wisp = [f * (20 * n - 20 * r), 0, 1.15]; o.wisp = c * .6;
      p.left = [-40, 8, 1]; p.right = [40, -8, 1]; o.left = o.right = c * .5;
      o.glow = c * .25;
    }
    for (const key in L) {
      const [x, y, sc] = p[key];
      put(L[key], C, key + 't', 'transform', tr(x, y, sc));
      put(L[key], C, key + 'o', 'opacity', clamp(o[key], 0, 1).toFixed(3));
    }
  }

  /* ---------- quadro a quadro ---------- */
  let last = performance.now(), lastSy = -1, idleSince = performance.now(), running = false;
  function frame(now, force) {
    const dt = Math.min(64, now - last); last = now;
    const sy = scrollY;
    const inst = (sy - scrollY0) * (16 / Math.max(dt, 1)); scrollY0 = sy;
    velocity += (inst - velocity) * (1 - Math.exp(-dt / 90)); // suavização por tempo: igual em 60 Hz e 120 Hz
    const moved = sy !== lastSy; lastSy = sy;
    if (moved) idleSince = now;

    if (moved || force) {
      /* passagens */
      const base = vh * (mobile ? .55 : tablet ? .62 : .7);
      const active = [];
      for (const seam of seams) {
        const span = seam.spanFix || Math.max(180, Math.min(base, seam.minH * .42));
        // shift: a passagem acontece um pouco antes (a nuvem sai antes de o título da próxima seção chegar)
        const sY = seam.y - (seam.cfg.shift || 0) * vh;
        let q = (sY - sy - vh * .5) / span;
        // última passagem: a página acaba antes do fim da passagem, então ela é comprimida até o fim da rolagem
        const start = sY - vh * .5 - span;
        if (start + 2 * span > maxY && sy > start) q = 1 - 2 * clamp((sy - start) / Math.max(1, maxY - start), 0, 1);
        if (Math.abs(q) < 1.05) active.push({ seam, q });
      }
      let veilOp = 0, veilTint = 'sky', I = 0;
      slots.forEach((s, i) => {
        const it = active[i];
        if (!it) { if (s.on) { s.on = false; s.classList.remove('on'); } return; }
        if (!s.on) { s.on = true; s.classList.add('on'); }
        const { seam, q } = it, cfg = seam.cfg;
        if (s.kind !== cfg.k) { // troca as imagens do conjunto conforme a variação
          s.kind = cfg.k;
          s.L.back.src = BASE + (cfg.k === 'densa' || cfg.k === 'subida' ? 'cloud-bank-2.webp' : 'cloud-bank.webp');
          s.L.front.src = BASE + (cfg.k === 'densa' ? 'cloud-bank-2.webp' : 'cloud-bank.webp');
          s.L.glow.className = 'ps-glow ' + cfg.tint;
        }
        const u = clamp((1 - q) / 2, 0, 1);
        const a = smooth(0, .5, u), r = smooth(.5, 1, u);
        const out = cfg.out || .84;
        let c = smooth(.16, .46, u) * (1 - smooth(Math.min(.54, out - .16), out, u));
        /* botões e campos visíveis perto do meio da tela: a passagem encobre menos */
        let prot = 0;
        if (!seam.gap) for (const h of hots) {
          const top = h.top - sy, bottom = h.bottom - sy;
          if (bottom < vh * .08 || top > vh * .92) continue;
          const inBand = Math.min(bottom, vh * .92) - Math.max(top, vh * .08);
          prot = Math.max(prot, smooth(0, 40, inBand));
        }
        c *= cfg.cover * (1 - .5 * prot);
        if (RM) { c *= .35; place(s, cfg, .5, 0, c, seam.flip); }
        else place(s, cfg, a, r, c, seam.flip);
        const v = c * cfg.veil * (RM ? .5 : 1);
        if (v > veilOp) { veilOp = v; veilTint = cfg.tint; }
        I = Math.max(I, c);
      });
      put(veil, veil.cache || (veil.cache = {}), 'o', 'opacity', veilOp.toFixed(3));
      if (veil.tint !== veilTint) { veil.tint = veilTint; veil.className = 'fx-veil ' + veilTint; }
      intensity = traveling ? 1 : I;
      fixed.style.setProperty('--fx-i', intensity.toFixed(3));
      fixed.classList.toggle('fx-calm', intensity < .02);

      /* câmera por dobra: nas artes, direto no transform da caixa (sem variáveis CSS na seção inteira) */
      if (!RM) for (const s of sections) {
        const p = clamp((sy + vh * .5 - (s.top + s.h / 2)) / ((vh + s.h) / 2), -1.2, 1.2);
        if (Math.abs(p) > 1.15 && s.fxIdle && !force) continue;
        s.fxIdle = Math.abs(p) > 1.15;
        const a = Math.abs(p), dir = +s.dataset.fxDir;
        let sc, ty, tx, rr;
        if (s.classList.contains('fold-opening')) { const o = clamp(p, 0, 1); sc = 1; ty = -o * 4; tx = 0; rr = 0; } // sem zoom na rolagem: a arte mantém a proporção
        else if (s.tagName === 'FOOTER') { sc = 1 + clamp(-p, 0, 1) * .12; ty = p * 4; tx = 0; rr = 0; }
        else if (s.hotY != null) { sc = 1 + a * .12; ty = 0; tx = p * 1.2 * dir; rr = p * .3 * dir; }
        else { sc = 1 + a * .15; ty = p * 6; tx = p * 1.2 * dir; rr = p * .38 * dir; }
        if (s.classList.contains('fold')) {
          const box = s.firstElementChild;
          put(box, s.cam, 's', 'scale', sc.toFixed(4));
          put(box, s.cam, 't', 'translate', `${tx.toFixed(2)}% ${ty.toFixed(2)}%`);
          put(box, s.cam, 'r', 'rotate', `${rr.toFixed(2)}deg`);
        } else {
          // seções em HTML: o céu é um ::before, que só recebe variáveis
          const key = `${sc.toFixed(3)}|${ty.toFixed(2)}|${tx.toFixed(2)}|${rr.toFixed(2)}`;
          if (s.cam.k !== key) {
            s.cam.k = key;
            s.style.setProperty('--fx-s', sc.toFixed(3)); s.style.setProperty('--fx-ty', ty.toFixed(2) + '%');
            s.style.setProperty('--fx-tx', tx.toFixed(2) + '%'); s.style.setProperty('--fx-r', rr.toFixed(2) + 'deg');
          }
        }
      }
    }

    /* lens flare: só nos trechos com fonte de luz na arte; nasce na luz e cruza a tela conforme a rolagem */
    let best = null, bw = 0;
    for (const s of sections) {
      const A = FLARE[s.id]; if (!A) continue;
      const ax = mobile ? A.mx : A.x, ay = mobile ? A.my : A.y;
      const py = s.top + s.h * ay - sy; // posição da luz na tela
      const w = smooth(-.15, .25, py / innerHeight) * (1 - smooth(.55, .95, py / innerHeight));
      if (w > bw) { bw = w; best = { x: vw * ax + (mouseX - .5) * 14, y: py, s: A.s }; }
    }
    if (best) {
      const cx = vw * .5 + (vw * .5 - best.x) * .35, cy = innerHeight * .62;
      for (const n of flare.parts) {
        const x = best.x + (cx - best.x) * n.k * 1.6, y = best.y + (cy - best.y) * n.k * 1.6;
        n.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
      }
    }
    const fo = (bw * (best ? best.s : 0) * (RM ? .5 : 1)).toFixed(3);
    if (flare.o !== fo) { flare.o = fo; flare.style.opacity = fo; flare.style.visibility = +fo > .01 ? 'visible' : 'hidden'; }

    if (!RM) drawDust(now, dt);
  }

  /* o loop dorme 1,2 s depois que a rolagem para; rolar, redimensionar ou mover o mouse acorda */
  function loop(now) {
    frame(now);
    const idle = now - idleSince;
    fixed.classList.toggle('fx-idle', idle > 900 && !traveling);
    if (idle < 1200 || traveling || Math.abs(velocity) > .05) requestAnimationFrame(loop);
    else running = false;
  }
  function wake() { if (running) return; running = true; last = performance.now(); requestAnimationFrame(loop); }

  /* ---------- revelações ---------- */
  function reveals() {
    const targets = [
      '.synopsis-head', '.synopsis-lead', '.syn-carousel', '.synopsis-text', '.solists-head', '.solo-cover', '.cast-heading', '.cast-rail', '.cast-rail-controls',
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

  /* transicao elegante por dobra: cada secao (menos a Abertura) faz um fade
     suave ao entrar na tela. So opacity -> leve e fluido, uma vez so. Substitui
     a camera guiada pela rolagem (que pesava no celular). */
  function foldReveals() {
    const folds = sections.filter((s) => !s.classList.contains('fold-opening'));
    folds.forEach((s) => s.setAttribute('data-fx-fold', ''));
    if (RM) { folds.forEach((s) => s.setAttribute('data-fx-fold-in', '')); return; }
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) { e.target.setAttribute('data-fx-fold-in', ''); io.unobserve(e.target); }
    }), { threshold: .05, rootMargin: '0px 0px 12% 0px' });
    folds.forEach((s) => io.observe(s));
  }

  /* brilho em algumas nuvens: pontos de luz dourada nas bordas das nuvens, acendendo devagar */
  function cloudGlints() {
    if (RM) return;
    const spots = {
      '.sky-passage': [[18, 30, 1], [74, 22, .8], [52, 58, 1.2], [88, 64, .7], [38, 82, .9], [64, 40, 1]],
      '#convite': [[10, 28, .9], [88, 34, 1], [20, 72, .8], [78, 80, 1.1], [50, 16, .7]],
      '#sinopse': [[12, 86, .9], [86, 90, 1.1], [28, 18, .8], [72, 14, 1], [50, 62, .7]],
      '#solistas': [[8, 88, 1], [91, 84, .9], [30, 96, .7], [18, 28, .9], [82, 24, 1.1]],
      '#elenco': [[10, 22, .9], [88, 28, 1], [16, 82, .8], [80, 86, 1]],
      '#frentes': [[12, 26, .9], [86, 32, 1], [22, 76, .8], [70, 86, 1]],
      '.personal-invite': [[14, 90, 1], [70, 94, 1.2], [24, 22, .8], [82, 18, 1]],
      '#local': [[14, 28, .9], [84, 34, 1], [20, 78, .8], [72, 88, 1]],
      'main#inicio > footer': [[22, 70, 1], [78, 64, .9], [40, 28, .8], [62, 22, 1]],
    };
    for (const sel in spots) {
      const host = document.querySelector(sel); if (!host) continue;
      spots[sel].forEach(([x, y, k], i) => {
        const n = el('span', 'fx-glint', host); n.setAttribute('aria-hidden', 'true');
        n.style.cssText = `left:${x}%;top:${y}%;--gk:${k};animation-delay:${(-i * 2.3 - x * .05).toFixed(2)}s`;
      });
    }
  }

  /* animações infinitas das seções fora da tela ficam pausadas */
  function pauseOffscreen() {
    const io = new IntersectionObserver((entries) => entries.forEach((e) => e.target.classList.toggle('fx-off', !e.isIntersecting)), { rootMargin: '200px 0px' });
    sections.forEach((s) => io.observe(s));
  }

  /* ---------- viagem pelas nuvens (menu, abrir convite, voltar ao início) ---------- */
  // o último clique vence: um clique durante a viagem só troca o destino
  function travel(target) {
    if (!target) return;
    travelTarget = target;
    if (RM) { target.scrollIntoView({ behavior: 'instant', block: 'start' }); return; }
    if (traveling) return;
    traveling = true; wake();
    travelLayer.classList.remove('tv-out');
    travelLayer.classList.add('tv-in');
    const go = () => travelTarget.scrollIntoView({ behavior: 'instant', block: 'start' });
    setTimeout(() => {
      go();
      travelLayer.classList.replace('tv-in', 'tv-out');
      const align = () => { const tg = travelTarget; if (Math.abs(tg.getBoundingClientRect().top - (parseFloat(getComputedStyle(tg).scrollMarginTop) || 0)) > 1) go(); };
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
  /* Sinopse: deixa o quadro "Eternidade" à frente por padrão.
     A troca é controlada pelo React (os <li> usam data-pos: 0 = frente).
     No carregamento a Sinopse ainda está escondida (data-fx-rv), então damos
     um clique na Eternidade e ela já aparece à frente, sem salto visível.
     O clicar-e-trocar dos outros quadros continua funcionando normalmente. */
  function synopsisFront(tries) {
    const car = document.querySelector('.syn-carousel');
    const etern = car && [...car.children].find((li) => /eternidade/i.test(li.textContent || ''));
    if (!etern) { if (tries > 0) setTimeout(() => synopsisFront(tries - 1), 200); return; }
    if (etern.getAttribute('data-pos') === '0') return; // já está à frente
    const hit = etern.querySelector('button,[role="button"],figure,img') || etern.firstElementChild;
    if (hit) hit.click();
    // re-verifica depois de a troca assentar; o teste data-pos===0 no topo
    // evita clicar de novo quando a Eternidade já estiver à frente
    if (tries > 0) setTimeout(() => synopsisFront(tries - 1), 400);
  }

  /* rodapé: crédito de autoria. Injetado pela camada fx (o app React não o inclui).
     Louvor Nacional Renascer / Fabinho Amaral, com o @ linkando o Instagram. */
  function footerCredit() {
    const host = document.querySelector('.celebrai-finale .finale-content') || document.querySelector('main#inicio > footer');
    if (!host || host.querySelector('.fx-credit')) return;
    // logos (Louvor Nacional + Renascer) recoloridos em dourado via mascara, com legenda
    const marcas = el('div', 'fx-marcas', host);
    const grp = el('div', 'fx-mk-group', marcas);
    const mk1 = el('div', 'fx-mk fx-mk-nacional', grp); mk1.setAttribute('role', 'img'); mk1.setAttribute('aria-label', 'Louvor Nacional');
    const cap = el('div', 'fx-marcas-cap', grp); cap.textContent = 'Nacional e Internacional';
    const mk2 = el('div', 'fx-mk fx-mk-renascer', marcas); mk2.setAttribute('role', 'img'); mk2.setAttribute('aria-label', 'Renascer');
    const p = document.createElement('p');
    p.className = 'fx-credit';
    const a = document.createElement('a');
    a.href = 'https://www.instagram.com/fal.binhoo/';
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = '@fal.binhoo';
    p.append('Criado por Louvor Nacional Renascer — por Fabinho Amaral (');
    p.append(a);
    p.append(')');
    host.appendChild(p);
  }

  /* marca da Igreja Renascer no topo da abertura (canto superior esquerdo, sobre o ceu) */
  function headerBrand() {
    const host = document.getElementById('abertura');
    if (!host || host.querySelector('.fx-brand-top')) return;
    const b = el('div', 'fx-brand-top', host);
    b.setAttribute('role', 'img');
    b.setAttribute('aria-label', 'Igreja Renascer em Cristo');
  }

  /* faixa de nuvem sobre cada emenda, para disfarcar a juncao entre as dobras.
     Overlay no body (as secoes tem overflow:clip e nao deixam uma nuvem vazar
     pela borda), reposicionado quando o layout muda. */
  function seamBands() {
    if (RM) return;
    const main = document.querySelector('main#inicio');
    if (!main) return;
    let host = document.querySelector('.fx-bands');
    if (!host) { host = el('div', 'fx-bands', document.body); host.setAttribute('aria-hidden', 'true'); }
    host.style.height = Math.round(main.getBoundingClientRect().bottom + scrollY) + 'px';
    host.innerHTML = '';
    const secs = [...main.children].filter((s) => getComputedStyle(s).display !== 'none' && !s.classList.contains('fold-opening') && s.id !== 'convite' && s.id !== 'abertura');
    secs.forEach((s, i) => {
      const y = Math.round(s.getBoundingClientRect().top + scrollY);
      const im = img(i % 2 ? 'cloud-bank-2.webp' : 'cloud-bank.webp', 'fx-band', host);
      im.style.top = y + 'px';
    });
  }

  /* contagem regressiva no lugar do botao "Como chegar" do Convite: mesmo tamanho
     e visual de botao, mostrando a contagem. O clique do mapa sai (o Local ja tem
     "Abrir no mapa"). */
  function countdown() {
    const hot = [...document.querySelectorAll('#convite .hot')].find((h) => /como chegar/i.test(h.textContent || ''));
    if (!hot || document.querySelector('.fx-countdown')) return;
    const host = hot.offsetParent || hot.parentElement;
    const target = new Date('2026-12-19T20:00:00-03:00').getTime();
    const cd = el('div', 'fx-countdown', host);
    cd.setAttribute('aria-label', 'Contagem regressiva para a cantata');
    const nums = [['DIAS'], ['HORAS'], ['MIN'], ['SEG']].map(([l]) => {
      const c = el('div', 'fx-cd-cell', cd);
      const n = el('b', 'fx-cd-num', c); n.textContent = '00';
      const s = el('span', 'fx-cd-lab', c); s.textContent = l;
      return n;
    });
    const place = () => {
      // ocupa o lugar do botao "Como chegar", cobrindo-o por completo (a arte do pilulo
      // dourado "COMO CHEGAR" e um pouco maior que a area clicavel, por isso expandimos).
      hot.style.visibility = 'hidden'; // tira o "Como chegar" (o Local tem "Abrir no mapa")
      const padX = Math.round(hot.offsetWidth * 0.11) + 4, padY = 7;
      cd.style.top = (hot.offsetTop - padY) + 'px';
      cd.style.left = (hot.offsetLeft - padX) + 'px';
      cd.style.width = (hot.offsetWidth + padX * 2) + 'px';
      cd.style.height = (hot.offsetHeight + padY * 2) + 'px';
    };
    const upd = () => {
      const ms = Math.max(0, target - Date.now());
      const parts = [Math.floor(ms / 864e5), Math.floor(ms % 864e5 / 36e5), Math.floor(ms % 36e5 / 6e4), Math.floor(ms % 6e4 / 1e3)];
      parts.forEach((v, i) => { nums[i].textContent = String(v).padStart(2, '0'); });
    };
    place(); upd();
    setInterval(upd, 1000);
    countdown.place = place;
  }

  /* toque/clique no ceu faz nascer uma cintilacao dourada ali (interacao leve) */
  function skySparkle() {
    if (RM) return;
    addEventListener('pointerdown', (e) => {
      const t = e.target;
      if (!t || typeof t.closest !== 'function' || t.closest('a,button,input,textarea,select,label,[role="button"],.hot,.fx-countdown,.menu')) return;
      const s = el('span', 'fx-spark', document.body);
      s.style.left = e.clientX + 'px';
      s.style.top = e.clientY + 'px';
      s.addEventListener('animationend', () => s.remove());
    }, { passive: true });
  }

  whenReady(() => {
    buildFixed();
    buildSeams();
    reveals();
    foldReveals();
    cloudGlints();
    pauseOffscreen();
    hookNavigation();
    synopsisFront(8);
    footerCredit();
    headerBrand();
    seamBands();
    countdown();
    skySparkle();
    const remeasure = () => { clearTimeout(measure.t); measure.t = setTimeout(() => { measure(innerWidth !== lastW); seamBands(); if (countdown.place) countdown.place(); wake(); }, 120); };
    addEventListener('resize', () => {
      // barra do navegador do celular: só a altura muda, até ~160 px. Nada é remedido.
      if (mobile && innerWidth === lastW && Math.abs(innerHeight - vh) < 160) return;
      remeasure();
    });
    addEventListener('load', remeasure);
    new ResizeObserver(remeasure).observe(document.querySelector('main#inicio'));
    addEventListener('scroll', wake, { passive: true });
    addEventListener('pointermove', (e) => { mouseX = e.clientX / vw; mouseY = e.clientY / innerHeight; wake(); }, { passive: true });
    wake();
  });
})();
