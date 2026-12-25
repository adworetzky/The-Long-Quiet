// The Long Quiet: page UI. Game rules live in core.js (window.LQ).
{
  const KEY = 'longquiet.save.v2';
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let mapZoom = 1, logSec = 'story', resBr = 'all', seenTech = null, buyN = 1, resMode = 'list', selTech = null;
  let s = null, view = 'ship', tab = 'goals', last = Date.now(), info = null, sig = '', picSig = '', lastSave = 0, seenDrones = 0, autoView = true;

  // ---------------------------------------------------------------- numbers
  // settings live apart from the save, so they survive a reset
  const SKEY = 'longquiet.settings';
  const opt = Object.assign({ notation: 'short', sound: false, pic: 'auto', calm: !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) },
    (() => { try { return JSON.parse(localStorage.getItem(SKEY)) || {}; } catch (e) { return {}; } })());
  const saveOpt = () => { try { localStorage.setItem(SKEY, JSON.stringify(opt)); } catch (e) { /* storage off */ } document.documentElement.classList.toggle('calm', !!opt.calm); };
  const SUF = ['', 'k', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
  const trim1 = (x) => (Math.floor(x * 10) / 10).toFixed(1).replace(/\.0$/, '');
  function fmt(n) {
    if (!isFinite(n)) return '0';
    const a = Math.abs(n), sign = n < 0 ? '−' : '';
    if (a < 10) return sign + trim1(a);
    if (a < 1000) return sign + Math.floor(a);
    const e = Math.floor(Math.log10(a));
    if (opt.notation === 'sci' && a >= 1e6) return sign + trim1(a / Math.pow(10, e)) + 'e' + e;
    const k = Math.floor(e / 3);
    if (k >= SUF.length) return sign + trim1(a / Math.pow(10, e)) + 'e' + e;
    return sign + trim1(a / Math.pow(1000, k)) + SUF[k];
  }
  // quiet little tones, off unless switched on
  let actx = null;
  const TONES = { build: [520, 0.05], research: [660, 0.12], complete: [440, 0.3], signal: [880, 0.15], milestone: [740, 0.25], tap: [300, 0.03] };
  function sfx(kind) {
    if (!opt.sound || !TONES[kind]) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const [f, d] = TONES[kind], t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(f, t); if (kind === 'complete' || kind === 'milestone') o.frequency.linearRampToValueAtTime(f * 1.5, t + d);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.08, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.05);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + d + 0.08);
    } catch (e) { /* no audio */ }
  }
  function fmtRate(n) {
    if (Math.abs(n) < 0.005) return '';
    const a = Math.abs(n), v = a < 1 ? a.toFixed(2) : a < 10 ? a.toFixed(1) : fmt(a);
    return (n > 0 ? '+' : '−') + v + '/s';
  }
  function fmtTime(sec) {
    sec = Math.max(0, Math.ceil(sec));
    if (sec < 60) return sec + 's';
    if (sec < 3600) return Math.floor(sec / 60) + 'm ' + (sec % 60) + 's';
    if (sec < 86400) return Math.floor(sec / 3600) + 'h ' + Math.floor((sec % 3600) / 60) + 'm';
    return Math.floor(sec / 86400) + 'd ' + Math.floor((sec % 86400) / 3600) + 'h';
  }
  const rn = (r) => LQ.RES_INFO[r].name.toLowerCase();

  // ---------------------------------------------------------------- save
  function fresh(o) {
    if (!o || typeof o !== 'object' || !o.r || o.v !== 2) return null;
    const base = LQ.newGame(Date.now(), o.legacy, o.codex);
    for (const k in base) if (!(k in o)) o[k] = base[k];
    for (const r of LQ.RES) if (typeof o.r[r] !== 'number' || !isFinite(o.r[r])) o.r[r] = 0;
    for (const k in base.star) if (!(k in o.star)) o.star[k] = base.star[k];
    for (const k in base.legacy) if (!(k in o.legacy)) o.legacy[k] = base.legacy[k];
    for (const k in base.stats) if (!(k in o.stats)) o.stats[k] = base.stats[k];
    for (const k in o.tech) if (!LQ.T[k]) delete o.tech[k];
    o.mods = (o.mods || []).filter((id) => LQ.MOD[id]);
    return o;
  }
  function readLocal() { try { return fresh(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return null; } }
  function save() {
    s.saved = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* storage off: the hot snapshot and save codes still work */ }
    lastSave = s.saved;
  }
  const offlineMax = () => (s.legacy.perks.longwatch ? 172800 : 86400);

  // ---------------------------------------------------------------- dialogs (queued)
  const dq = []; let dOpen = false;
  function dialog(o) { return new Promise((res) => { dq.push({ o, res }); pump(); }); }
  function pump() {
    if (dOpen || !dq.length) return;
    const { o, res } = dq.shift();
    dOpen = true;
    $('dlg-title').textContent = o.title;
    $('dlg-body').innerHTML = o.body || '';
    const inp = $('dlg-input');
    inp.hidden = !o.input; inp.value = ''; inp.placeholder = o.input || '';
    const btns = o.buttons || [{ label: 'Continue', value: true, primary: true }];
    $('dlg-btns').innerHTML = btns.map((b, i) => `<button data-i="${i}" class="${b.primary ? 'pri' : ''}">${esc(b.label)}</button>`).join('');
    $('dlg').hidden = false;
    (o.input ? inp : $('dlg-btns').querySelector('.pri') || $('dlg-btns').firstChild).focus();
    $('dlg-btns').onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      $('dlg').hidden = true; dOpen = false;
      res({ value: btns[+b.dataset.i].value, text: inp.value });
      setTimeout(pump, 60);
    };
  }
  function pop(el, text) {
    if (opt.calm) return;
    const r = el.getBoundingClientRect();
    const f = document.createElement('span'); f.className = 'popnum'; f.textContent = text;
    f.style.left = (r.left + r.width / 2) + 'px'; f.style.top = r.top + 'px';
    document.body.appendChild(f); setTimeout(() => f.remove(), 700);
    if (navigator.vibrate) try { navigator.vibrate(8); } catch (e) { /* not allowed here */ }
  }
  function toast(t) {
    const el = document.createElement('div');
    el.className = 'toast'; el.textContent = t;
    const box = $('toasts'); while (box.children.length >= 3) box.firstChild.remove();
    box.appendChild(el);
    setTimeout(() => el.remove(), 3400);
  }
  const logHTML = (l) => `<blockquote class="logq"><p class="who">${esc(l.who)}</p><p>${esc(l.text)}</p></blockquote>`;

  // ---------------------------------------------------------------- pictures
  const SEC = {
    bridge: { svg: '<path d="M170 8 L194 30 L194 40 L146 40 L146 30 Z"/>', side: 'r', ly: 24, lx: 194, lyy: 30 },
    bay: { svg: '<rect x="150" y="44" width="40" height="18" rx="3"/>', side: 'l', ly: 55, lx: 150, lyy: 53 },
    archive: { svg: '<rect x="108" y="66" width="56" height="40" rx="4"/>', side: 'l', ly: 86, lx: 108, lyy: 86 },
    hangar: { svg: '<path d="M176 66 h56 l18 14 v26 h-74 Z"/><path class="trim" d="M236 84 v18 M242 88 v14"/>', side: 'r', ly: 86, lx: 250, lyy: 92 },
    fab: { svg: '<rect x="108" y="110" width="56" height="38" rx="4"/><path class="trim" d="M118 120 h36 M118 128 h36 M118 136 h20"/>', side: 'l', ly: 129, lx: 108, lyy: 129 },
    foundry: { svg: '<rect x="176" y="110" width="56" height="38" rx="4"/><circle class="trim" cx="194" cy="129" r="8"/><circle class="trim" cx="216" cy="129" r="8"/>', side: 'r', ly: 129, lx: 232, lyy: 129 },
    life: { svg: '<rect x="112" y="152" width="116" height="20" rx="3"/>', side: 'r', ly: 162, lx: 228, lyy: 162 },
    cryo: { svg: '<rect x="98" y="176" width="144" height="64" rx="8"/>', side: 'l', ly: 208, lx: 98, lyy: 208 },
    ice: { svg: '<rect x="98" y="244" width="46" height="30" rx="5"/><rect x="196" y="244" width="46" height="30" rx="5"/>', side: 'l', ly: 259, lx: 98, lyy: 259 },
    reactor: { svg: '<circle cx="170" cy="259" r="15"/><circle class="trim" cx="170" cy="259" r="7"/>', side: 'r', ly: 290, lx: 182, lyy: 268 },
    drive: { svg: '<path d="M148 282 h14 l5 34 h-24 Z"/><path d="M163 282 h14 l5 38 h-24 Z"/><path d="M178 282 h14 l5 34 h-24 Z"/>', side: 'r', ly: 316, lx: 200, lyy: 306 },
    spine: { svg: '', side: 'l', ly: 26, lx: 168, lyy: 42 }
  };
  const HARD = [[96, 100], [244, 100], [92, 196], [248, 196], [96, 250], [244, 250], [118, 300], [222, 300], [140, 40], [200, 40]];
  function buildSchematic() {
    let pods = '';
    for (let row = 0; row < 3; row++) for (let col = 0; col < 9; col++) {
      pods += `<rect class="pod" x="${108 + col * 14.2}" y="${184 + row * 17}" width="9" height="12" rx="2" style="animation-delay:${((row * 9 + col) * 0.37) % 4}s"/>`;
    }
    let secs = '', labels = '';
    for (const d of LQ.DECKS) {
      const c = SEC[d.id];
      if (d.id !== 'spine') secs += `<g class="sec-g" id="sec-${d.id}" data-deck="${d.id}">${c.svg}</g>`;
      const tx = c.side === 'l' ? 92 : 248;
      labels += `<g class="lab" id="lab-${d.id}" data-deck="${d.id}"><line x1="${c.side === 'l' ? 95 : 245}" y1="${c.ly - 4}" x2="${c.lx}" y2="${c.lyy}"/><text x="${tx}" y="${c.ly}" text-anchor="${c.side === 'l' ? 'end' : 'start'}">${esc(d.name)}</text></g>`;
    }
    // a slow starfield behind the ship, seeded so it never jumps
    const sr = rng(4242); let stars = '';
    for (let i = 0; i < 46; i++) stars += `<circle cx="${(sr() * 340).toFixed(1)}" cy="${(sr() * 330).toFixed(1)}" r="${(0.4 + sr() * 0.9).toFixed(2)}" style="opacity:${(0.25 + sr() * 0.6).toFixed(2)}"/>`;
    // hull hardpoints, one per module slot, lit when a module is fitted
    let hard = '';
    HARD.forEach(([x, y], i) => { hard += `<g class="hp" id="hp-${i}"><rect x="${x - 4}" y="${y - 4}" width="8" height="8" rx="1.5" transform="rotate(45 ${x} ${y})"/></g>`; });
    let drones = '';
    for (let i = 0; i < 16; i++) drones += `<circle class="dr" r="2.6" cx="${i % 2 ? 173 : 167}" cy="0" style="animation-duration:${7 + (i * 1.7) % 6}s;animation-delay:-${(i * 2.3) % 9}s"/>`;
    $('pic-ship').innerHTML = `
      <defs><pattern id="grid" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M10 0H0V10" fill="none" class="gridline"/></pattern></defs>
      <g id="starfield" class="starfield">${stars}</g>
      <rect width="340" height="330" fill="url(#grid)"/>
      <ellipse id="shieldring" cx="170" cy="164" rx="112" ry="166" class="shieldring"/>
      <path class="hull" d="M170 2 L200 28 L238 60 L256 82 L256 150 L248 174 L250 278 L206 280 L200 324 L140 324 L134 280 L90 278 L92 174 L102 150 L102 62 L140 28 Z"/>
      <g id="sec-spine" class="sec-g spine" data-deck="spine"><line x1="170" y1="40" x2="170" y2="282"/><circle cx="170" cy="64" r="2.5"/><circle cx="170" cy="108" r="2.5"/><circle cx="170" cy="150" r="2.5"/><circle cx="170" cy="242" r="2.5"/></g>
      <g id="glow" class="glow"><ellipse cx="170" cy="326" rx="22" ry="7"/></g>
      ${secs}<g id="hard">${hard}</g><g id="pods">${pods}</g><g id="drones">${drones}</g>${labels}
      <text id="modline" class="maptxt" x="6" y="322"></text>`;
  }
  function updateSchematic() {
    const next = LQ.nextDeck(s);
    for (const d of LQ.DECKS) {
      const st = s.proj[d.id] ? 'on' : next === d ? 'next' : 'off';
      for (const el of [$('sec-' + d.id), $('lab-' + d.id)]) if (el && el.dataset.st !== st) { el.dataset.st = st; el.setAttribute('class', el.id.startsWith('sec') ? 'sec-g ' + (d.id === 'spine' ? 'spine ' : '') + st : 'lab ' + st); }
    }
    $('pods').setAttribute('class', s.proj.cryo ? 'on' : s.proj.life ? 'warm' : '');
    $('shieldring').setAttribute('class', 'shieldring' + (s.proj.shield ? ' on' : ''));
    const dr = $('drones').children;
    const home = Math.max(0, s.drones - s.away);
    for (let i = 0; i < dr.length; i++) dr[i].style.display = i < Math.min(16, home) ? '' : 'none';
    const sl = LQ.slots(s), nm = (s.mods || []).length;
    for (let i = 0; i < HARD.length; i++) { const g = $('hp-' + i); if (!g) continue; const c = 'hp' + (i < nm ? ' on' : i < sl ? ' open' : ''); if (g.getAttribute('class') !== c) g.setAttribute('class', c); }
    $('modline').textContent = '';
    const frac = LQ.DECKS.filter((d) => s.proj[d.id]).length / LQ.DECKS.length;
    const hull = $('pic-ship').querySelector('.hull'); if (hull) { const v = (0.25 + frac * 0.75).toFixed(2); if (hull.dataset.v !== v) { hull.dataset.v = v; hull.style.strokeOpacity = v; hull.classList.toggle('whole', frac === 1); } }
    $('glow').setAttribute('class', 'glow' + (s.proj.drive ? ' on' : ''));
  }
  function flash(id) { const g = $('sec-' + id); if (!g) return; g.classList.add('flash'); setTimeout(() => g.classList.remove('flash'), 1600); }

  const RING_R = [0, 56, 94, 128, 152];
  function sysXY(x) { const a = (x.a - 90) * Math.PI / 180; return [170 + RING_R[x.ring] * Math.cos(a), 165 + RING_R[x.ring] * Math.sin(a)]; }
  const GLYPH = {
    ice: (x, y) => `<circle cx="${x}" cy="${y}" r="7"/><ellipse class="trim" cx="${x}" cy="${y}" rx="12" ry="3.5"/>`,
    gas: (x, y) => `<circle cx="${x}" cy="${y}" r="9"/><path class="trim" d="M${x - 8} ${y - 3}h16M${x - 9} ${y + 2}h18"/>`,
    belt: (x, y) => `<circle cx="${x - 7}" cy="${y + 2}" r="2"/><circle cx="${x - 2}" cy="${y - 3}" r="2.5"/><circle cx="${x + 4}" cy="${y + 1}" r="2"/><circle cx="${x + 8}" cy="${y - 2}" r="1.6"/>`,
    comet: (x, y) => `<circle cx="${x + 4}" cy="${y}" r="3.5"/><path class="trim" d="M${x} ${y - 2}l-10 -3M${x} ${y + 2}l-10 3M${x} ${y}h-12"/>`,
    white: (x, y) => `<circle cx="${x}" cy="${y}" r="4"/><circle class="trim" cx="${x}" cy="${y}" r="9"/>`,
    red: (x, y) => `<circle class="hotfill" cx="${x}" cy="${y}" r="7"/><circle class="trim" cx="${x}" cy="${y}" r="12" stroke-dasharray="2 3"/>`,
    ocean: (x, y) => `<circle cx="${x}" cy="${y}" r="6"/><path class="trim" d="M${x - 4} ${y}q2 -2 4 0t4 0"/>`,
    home: (x, y) => `<circle class="hotfill" cx="${x - 14}" cy="${y - 6}" r="4"/><circle class="world" cx="${x}" cy="${y}" r="8"/>`
  };
  function buildStars() {
    const fr = LQ.foldRange(s);
    let h = '<defs><pattern id="grid2" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M10 0H0V10" fill="none" class="gridline"/></pattern></defs><rect width="340" height="330" fill="url(#grid2)"/>';
    for (let r = 1; r <= 4; r++) h += `<circle class="ring ${r <= fr ? 'inrange' : ''}" cx="170" cy="165" r="${RING_R[r]}"/>`;
    const loc = s.star.loc;
    const here = loc && LQ.SYS[loc] ? sysXY(LQ.SYS[loc]) : [170, 165];
    for (const f of s.star.flights) { const [x, y] = sysXY(LQ.SYS[f.sys]); h += `<line class="flight" x1="${here[0]}" y1="${here[1]}" x2="${x}" y2="${y}"/>`; }
    for (const ms of s.star.missions) { const site = LQ.SITE[ms.site]; const [x, y] = sysXY(LQ.SYS[site.sys]); h += `<circle class="team" cx="${x}" cy="${y}" r="15"/>`; }
    for (const x of LQ.SYSTEMS) {
      if (!LQ.sysOpen(s, x.id)) continue;
      const [px, py] = sysXY(x);
      const known = !!s.star.known[x.id];
      const st = s.star.claimed[x.id] ? 'claimed' : known ? 'known' : 'unknown';
      h += `<g class="sys ${st}" data-sys="${x.id}">`;
      h += `<circle class="hit" cx="${px}" cy="${py}" r="18"/>`;
      h += known ? GLYPH[x.type](px, py) : `<circle cx="${px}" cy="${py}" r="6" class="unk"/><text class="q" x="${px}" y="${py + 4}" text-anchor="middle">?</text>`;
      h += `<text class="sname" x="${px}" y="${py + 23}" text-anchor="middle">${esc(known ? LQ.sysName(s, x.id) : 'Unscouted')}</text></g>`;
    }
    h += `<g class="shipmark" transform="translate(${here[0]} ${here[1] - (loc === 'drift' ? 0 : 0)})"><path d="M0 -9 L6 6 L0 3 L-6 6 Z"/></g>`;
    h += `<text class="maptxt" x="6" y="16">The Drift</text><text class="maptxt" x="334" y="16" text-anchor="end">Fold range: ring ${fr}</text>`;
    $('pic-stars').innerHTML = h;
  }
  // the land around the colony, different on every world (seeded by the run, so it stays put)
  function rng(seed) { let x = (seed >>> 0) || 1; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 10000) / 10000; }; }
  function terrain() {
    const r = rng(Math.floor((s.created || 1) / 1000) + 7), b = s.biome;
    let h = `<g class="terra t-${esc(b || 'valley')}">`;
    if (b === 'coast') {
      const side = r() < 0.5 ? 0 : 340, dir = side ? -1 : 1, far = side ? 520 : -180;
      let d = `M${far} -20 L${side + dir * 30} -20`; for (let y = 0; y <= 330; y += 30) d += ` L${side + dir * (30 + r() * 26)} ${y}`; d += ` L${side + dir * 30} 350 L${far} 350Z`;
      h += `<path class="sea" d="${d}"/>`;
      for (let i = 0; i < 7; i++) { const y = 20 + i * 45 + r() * 10, x = side + dir * (10 + r() * 14); h += `<path class="wave" d="M${x - 6} ${y} q3 -3 6 0 t6 0"/>`; }
    } else if (b === 'valley') {
      const top = r() < 0.5, y0 = top ? 70 + r() * 40 : 230 + r() * 40, x1 = 90 + r() * 60;
      const d = top ? `M-160 ${y0 + (top ? 30 : -30)} Q${x1 * 0.6} ${y0 - 20} ${x1} -5` : `M-160 ${y0 + (top ? 30 : -30)} Q${x1 * 0.6} ${y0 + 30} ${x1} 335`;
      h += `<path class="river" d="${d}"/>`;
      for (let i = 0; i < 9; i++) { const x = r() * 340, y = r() < 0.5 ? 10 + r() * 30 : 290 + r() * 30; h += `<path class="hill" d="M${x - 14} ${y + 6} Q${x} ${y - 10} ${x + 14} ${y + 6}"/>`; }
    } else if (b === 'mesa') {
      for (let k = 0; k < 3; k++) { const cx = r() < 0.5 ? 30 + r() * 30 : 280 + r() * 30, cy = 40 + r() * 250, rr = 18 + r() * 14;
        for (let j = 0; j < 3; j++) h += `<ellipse class="contour" cx="${cx}" cy="${cy}" rx="${rr + j * 9}" ry="${(rr + j * 9) * 0.6}"/>`; }
    } else if (b === 'marsh') {
      for (let i = 0; i < 16; i++) { const a = r() * Math.PI * 2, d = 150 + r() * 40, x = 170 + d * Math.cos(a), y = 170 + d * Math.sin(a) * 0.95; h += `<ellipse class="mat" cx="${x}" cy="${y}" rx="${6 + r() * 12}" ry="${4 + r() * 6}"/>`; }
    } else {
      for (let i = 0; i < 30; i++) { const x = r() * 340, y = r() * 330; if (Math.hypot(x - 170, y - 170) < 150) continue; h += `<path class="ice" d="M${x - 3} ${y}h6M${x} ${y - 3}v6"/>`; }
    }
    return h + '</g>';
  }
  function buildColony() {
    const cp = info.caps;
    const cx = 170, cy = 170;
    let h = '<defs><pattern id="grid3" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M10 0H0V10" fill="none" class="gridline"/></pattern></defs><rect width="340" height="330" fill="url(#grid3)"/>';
    const ring = (r, n, lit, shape, label) => {
      let o = `<circle class="ring" cx="${cx}" cy="${cy}" r="${r}"/>`;
      for (let i = 0; i < n; i++) {
        const a = (-90 + 20 + (i * (360 - 40)) / (n - 1)) * Math.PI / 180;
        const x = cx + r * Math.cos(a), y = cy + r * Math.sin(a);
        o += shape(x, y, a, i < lit ? 'lit' : '');
      }
      return o + `<text class="rlabel" x="${cx}" y="${cy - r + 4}" text-anchor="middle">${label}</text>`;
    };
    const svc = ['dome', 'sawmill', 'quarry', 'clinic', 'school', 'granary', 'turbine', 'geo', 'works'].reduce((a, id) => a + (s.b[id] || 0), 0);
    h += terrain();
    h += ring(142, 14, Math.min(14, (s.b.commons || 0) + (s.proj.charter ? 4 : 0) + (s.proj.city ? 4 : 0) + (s.proj.memorial ? 1 : 0)), (x, y, a, c) => `<rect class="cel ${c}" x="${x - 4}" y="${y - 4}" width="8" height="8" transform="rotate(45 ${x} ${y})"/>`, 'Town');
    h += ring(114, 20, Math.min(20, s.b.field || 0), (x, y, a, c) => `<rect class="cel ${c}" x="${x - 6}" y="${y - 3}" width="12" height="6" transform="rotate(${a * 180 / Math.PI + 90} ${x} ${y})"/>`, 'Fields');
    h += ring(86, 16, Math.min(16, svc), (x, y, a, c) => `<circle class="cel ${c}" cx="${x}" cy="${y}" r="5"/>`, 'Works');
    h += ring(56, 14, Math.min(14, Math.ceil(cp.house / 60)), (x, y, a, c) => `<rect class="cel ${c}" x="${x - 4}" y="${y - 4}" width="8" height="8" rx="1"/>`, 'Homes');
    h += `<circle class="pad ${s.proj.landing ? 'lit' : ''}" cx="${cx}" cy="${cy}" r="18"/><text class="padh" x="${cx}" y="${cy + 5}" text-anchor="middle">H</text>`;
    if (s.flags && s.flags.orchardA && !(s.flags.orchardEnd && !s.flags.orchardFruit && !s.flags.orchardSeeds)) {
      const big = s.flags.orchardB ? (s.flags.orchardFruit || s.flags.orchardSeeds ? 1.6 : 1.2) : 0.8;
      h += `<g class="tree" transform="translate(318 292) scale(${big})"><path d="M0 10V0"/><circle cx="0" cy="-5" r="6"/>${s.flags.orchardFruit || s.flags.orchardSeeds ? '<circle class="fruit" cx="-3" cy="-6" r="1.4"/><circle class="fruit" cx="3" cy="-3" r="1.4"/>' : ''}</g>`;
    }
    h += `<text class="maptxt" x="6" y="16">${esc(s.worldName || 'The colony')}</text><text class="maptxt" x="334" y="16" text-anchor="end" id="ctop"></text>`;
    h += `<text class="maptxt" x="6" y="322" id="cbot"></text>`;
    $('pic-colony').innerHTML = h;
  }
  function updateColonyText() {
    const t = $('ctop'); if (!t) return;
    t.textContent = `${LQ.SEASONS[s.season].name} · ${s.pop.toLocaleString('en-US')} awake`;
    $('cbot').textContent = `Morale ${Math.round(info.morale * 100)}%${s.starving ? ' · food is short' : ''}`;
  }

  // ---------------------------------------------------------------- resources
  const VIEW_RES = {
    ship: ['scrap', 'power', 'data', 'alloy', 'ice', 'circuits'],
    stars: ['deut', 'metal', 'survey', 'samples', 'exotics', 'power', 'alloy', 'circuits', 'ice'],
    colony: ['food', 'timber', 'stone', 'medicine', 'knowledge', 'power', 'alloy']
  };
  function buildResTiles() {
    $('res').innerHTML = LQ.RES.map((r) => `<div id="res-${r}" hidden><span>${LQ.RES_INFO[r].name}</span><b>0</b><small></small><em></em><i></i></div>`).join('');
  }

  // ---------------------------------------------------------------- costs
  function costHTML(c) {
    return '<span class="cost">' + Object.keys(c).map((r) => `<span data-r="${r}" data-v="${c[r]}">${fmt(c[r])} ${rn(r)}</span>`).join('') + '</span>';
  }
  function barsHTML(c) {
    return '<div class="bars">' + Object.keys(c).map((r) => `<div data-r="${r}" data-v="${c[r]}"><i></i><span>${LQ.RES_INFO[r].name}</span><b>${fmt(c[r])}</b></div>`).join('') + '</div>';
  }
  function eta(c) {
    let worst = 0;
    const cp = info.caps.res;
    for (const r of Object.keys(c).sort((a, b) => (a === "scrap") - (b === "scrap"))) {
      const need = c[r] - s.r[r];
      if (need <= 0) continue;
      if (c[r] > cp[r]) { const b = LQ.BUILD.find((x) => x.cap && x.cap[r] && LQ.unlockedBuild(s, x)); return { text: 'Needs more ' + rn(r) + ' storage' + (b ? ': build a ' + b.name.toLowerCase() : ''), bad: true }; }
      const rate = info.rates[r];
      if (rate <= 0.0001) {
        if (r === 'scrap' && view === 'ship') return { text: s.proj.bay ? 'Tap Salvage, or build a salvage rig' : 'Tap Salvage to gather scrap', bad: true };
        const b = LQ.BUILD.find((x) => x.prod && x.prod[r] && LQ.unlockedBuild(s, x)), j = LQ.JOBS.find((x) => x.prod && x.prod[r] && LQ.unlockedJob(s, x));
        return { text: 'No ' + rn(r) + ' coming in yet' + (b ? ': build a ' + b.name.toLowerCase() : j ? ': give a ' + j.name.toLowerCase() + ' some work' : ''), bad: true };
      }
      worst = Math.max(worst, need / rate);
    }
    return worst ? { text: 'Ready in ' + fmtTime(worst) } : { text: 'Ready', ok: true };
  }
  function progress(c) {
    let p = 1;
    for (const r in c) p = Math.min(p, c[r] ? s.r[r] / c[r] : 1);
    return Math.max(0, Math.min(1, p));
  }
  const costAttr = (c) => esc(JSON.stringify(c));

  function effectLine(def) {
    const m = LQ.mults(s);
    const mm = LQ.mul(m, def.tag) * (def.kind === 'drone' && LQ.onPath(s, 'kin') ? 1.25 : 1);
    const bits = [];
    const draw = (LQ.has(s, 'heat') ? 0.75 : 1) * (LQ.has(s, 'overclock') ? 1.2 : 1);
    if (def.prod) for (const r in def.prod) bits.push('+' + +(def.prod[r] * mm).toPrecision(3) + ' ' + rn(r) + '/s');
    if (def.use) for (const r in def.use) bits.push('−' + +(def.use[r] * (r === 'power' ? draw : 1)).toPrecision(3) + ' ' + rn(r) + '/s');
    if (def.kind === 'drone') bits.push('−' + LQ.DRONE_POWER + ' power/s');
    if (def.cap) for (const r in def.cap) {
      const f = (def.id === 'rack' && s.tech.compress) || (def.id === 'node' && s.tech.deep) ? 1.5 : 1;
      bits.push('+' + fmt(def.cap[r] * f) + ' ' + rn(r) + ' storage');
    }
    if (def.drone) bits.push('+' + def.drone + ' drone berth' + (def.drone > 1 ? 's' : ''));
    if (def.house) bits.push('homes for ' + def.house);
    if (def.morale) bits.push('morale +' + Math.round(def.morale * 100) + '%');
    if (def.season) bits.push('seasonal');
    return bits.join(' · ');
  }

  // ---------------------------------------------------------------- list items
  function item(o) {
    return `<div class="item ${o.cls || ''}" ${o.attr || ''}><div class="nm"><h3>${o.title}</h3>${o.count != null ? `<span class="count">${o.count}</span>` : ''}${o.tag ? `<span class="tag">${o.tag}</span>` : ''}</div>`
      + (o.btn ? `<div class="side-btn">${o.btn}</div>` : '') + (o.sub ? `<div class="sub">${o.sub}</div>` : '') + (o.wide || '') + '</div>';
  }
  function btn(d, id, label, c, opts) {
    opts = opts || {};
    return `<button class="act ${opts.pri ? 'pri' : ''}" data-do="${d}" ${id ? `data-id="${id}"` : ''} ${c ? `data-cost='${costAttr(c)}'` : ''} ${opts.extra || ''}>${esc(label)}</button>`;
  }
  const reasonBtn = (text) => `<button class="act reason" disabled data-blocked="1">${esc(text)}</button>`;
  const sec = (t, right) => `<h4 class="sec"><span>${t}</span>${right ? `<span>${right}</span>` : ''}</h4>`;

  // ---------------------------------------------------------------- panels
  const projTitle = (p) => p.id === 'wave' ? 'Wake the next ' + LQ.nextWave(s).toLocaleString('en-US') + ' sleepers' : p.name;
  function projItem(p, feat) {
    const c = LQ.projCost(s, p);
    if (feat) {
      return item({ cls: 'feat', title: esc(projTitle(p)), tag: p.deck ? 'Next deck' : '', sub: p.unlocks ? 'Unlocks ' + esc(p.unlocks) : '',
        btn: btn('complete', p.id, p.deck ? 'Restore' : 'Complete', c, { pri: true }), wide: barsHTML(c) + `<div class="wide eta" data-eta='${costAttr(c)}'></div>` });
    }
    return item({ title: esc(projTitle(p)), sub: costHTML(c) + (p.unlocks ? `<br>${esc(p.unlocks)}` : ''), btn: btn('complete', p.id, 'Complete', c, { pri: true }) });
  }

  const gainText = (g) => Object.entries(g).map(([r, v]) => '+' + fmt(v) + ' ' + rn(r)).join(', ');
  function traitCard() {
    if (!s.traitOffer) return '';
    return item({ cls: 'feat hotb', title: 'What shape is this ark in?', tag: 'Choose one',
      wide: '<p class="wide">Every derelict is different. Pick the condition this ship starts in. It lasts the whole run.</p><div class="opts">'
        + s.traitOffer.map((id) => { const t = LQ.TRAIT[id]; return `<div class="opt"><b>${esc(t.name)}</b><span>${esc(t.text)}</span>${btn('trait', id, 'Choose')}</div>`; }).join('') + '</div>' });
  }
  function chalCard() {
    if (!s.legacy.runs || s.challenge || s.chalDone || s.traitOffer) return '';
    return item({ cls: 'feat', title: 'Take on a challenge?', tag: 'Optional',
      wide: '<p class="wide">A harder run pays more legacy when you launch the seed ark. You can only choose now, at the start.</p><div class="opts">'
        + LQ.CHALLENGES.map((c) => `<div class="opt"><b>${esc(c.name)}</b><span>${esc(c.text)} Beat it once: ${esc(c.reward.toLowerCase())}${s.legacy.chals && s.legacy.chals[c.id] ? ' (earned)' : ''}</span>${btn('chal', c.id, 'Accept')}</div>`).join('')
        + `<div class="opt"><b>No challenge</b><span>Play this run as normal.</span>${btn('chal', '', 'Skip')}</div></div>` });
  }
  function eventCard() {
    if (!s.event) return '';
    const e = LQ.EVT[s.event.id]; if (!e) return '';
    return item({ cls: 'feat hotb', title: esc(e.title), tag: e.season != null ? LQ.SEASONS[e.season].name : e.chain ? 'Story signal' : 'Signal', attr: 'data-row="event"',
      wide: `<p class="wide">${esc(e.text)} <span class="mini">Fades in <span data-end="${s.event.until}"></span>.</span></p><div class="opts">`
        + e.opts.map((o, i) => { const c = LQ.eventCost(s, o), g = LQ.eventGain(s, o);
          return `<div class="opt"><b>${esc(o.label)}</b><span>${esc(o.text)}${Object.keys(g).length ? ' (' + gainText(g) + ')' : ''}</span>${Object.keys(c).length ? costHTML(c) : ''}<button class="act" data-do="event" data-n="${i}" ${Object.keys(c).length ? `data-cost='${costAttr(c)}'` : ''}>${esc(o.label)}</button></div>`; }).join('') + '</div>' });
  }
  function buffLine() {
    const b = (s.buffs || []).filter((x) => x.until > s.played);
    return b.length ? `<p class="buffs">${b.map((x) => `<span>${esc(x.name)} <span data-end="${x.until}"></span></span>`).join('')}</p>` : '';
  }
  function panelGoals() {
    const a = LQ.act(s);
    const actNames = ['', 'Restore the ship', 'Cross the Drift', 'Build ' + esc(s.worldName || 'the colony')];
    const all = LQ.PROJ.filter((p) => !p.auto);
    const nDone = all.filter((p) => s.proj[p.id]).length;
    let h = `<div class="acthead"><h2>${actNames[a]}</h2><div class="meter"><i style="width:${(nDone / all.length) * 100}%"></i></div><span>Journey ${Math.floor((nDone / all.length) * 100)}%${s.legacy.runs ? ` · run ${s.legacy.runs + 1}` : ''}</span></div>`;
    h += traitCard() + chalCard() + eventCard() + buffLine();
    if (!s.proj.bay) h += '<p class="hint">Tap Salvage to gather scrap. Ten scrap wakes the maintenance bay, which lets you build machines that salvage for you.</p>';
    if (s.proj.archive && !s.path) h += pathItems(false);
    else if (s.path && s.legacy.perks.twin && !s.path2) h += pathItems(true);
    if (s.sites.wreck && !s.wreck) h += item({ cls: 'feat hotb', title: 'The Lantern\'s wreck', tag: 'A choice',
      wide: '<p class="wide">Strip it for parts: the shuttle hangar and lander bay cost 40% less. Or leave it whole as a memorial: the Lantern\'s seed vault gives the colony food +25% and a little more morale.</p><div class="btns">' + btn('wreck', 'strip', 'Strip it for parts') + btn('wreck', 'memorial', 'Leave a memorial') + '</div>' });
    if (s.proj.surveyLife && !s.worldName) h += item({ cls: 'feat hotb', title: 'Name the world', sub: 'Everyone who lands will call it by the name you choose.', btn: btn('name', '', 'Name it', null, { pri: true }) });
    if (LQ.canLaunch(s)) h += item({ cls: 'feat hotb', title: 'Launch the seed ark', tag: 'Prestige', sub: `Start a new run with lasting bonuses. This run earns <b>${LQ.legacyEarned(s)}</b> legacy.`, btn: btn('launch', '', 'Launch', null, { pri: true }) });
    const nd = LQ.nextDeck(s);
    if (nd) h += LQ.projState(s, nd) === 'open' ? projItem(nd, true) : item({ cls: 'feat', title: esc(nd.name), tag: 'Next deck', sub: `<span class="tag">${esc(LQ.reqText(s, nd))}</span>`, wide: barsHTML(LQ.projCost(s, nd)) });
    const open = LQ.PROJ.filter((p) => !p.deck && LQ.projState(s, p) === 'open');
    if (LQ.projState(s, LQ.WAVE_PROJ) === 'open') open.push(LQ.WAVE_PROJ);
    if (open.length) h += sec('Goals you can work on') + '<div class="list">' + open.map((p) => projItem(p)).join('') + '</div>';
    const blocked = LQ.PROJ.filter((p) => !p.deck && LQ.projState(s, p) === 'blocked' && p.act <= a);
    if (LQ.done(s, 'wave1') && LQ.projState(s, LQ.WAVE_PROJ) === 'blocked') blocked.push(LQ.WAVE_PROJ);
    if (blocked.length) h += sec('Waiting on something') + '<div class="waiting">' + blocked.map((p) => `<div><b>${esc(projTitle(p))}</b><span>${esc(LQ.reqText(s, p))}</span></div>`).join('') + '</div>';
    const doneP = LQ.PROJ.filter((p) => s.proj[p.id] && p.act === a);
    if (doneP.length) h += `<p class="mini">Done: ${doneP.map((p) => esc(p.name)).join(', ')}.</p>`;
    if (a === 1) h += '<p class="mini">Somewhere aft, 4,096 people are asleep and waiting. The ship has to fly again before they can go anywhere.</p>';
    if (a === 2) h += '<p class="mini">Somewhere out here is a world that can hold them.</p>';
    if (LQ.canSing(s)) h += `<p class="mini">Your ${s.legacy.worlds.length} worlds can now sing to the Chorus, a second, bigger kind of fresh start. It waits under Legacy in the More tab.</p>`;
    if (s.challenge) h += `<p class="mini">Challenge: ${esc(LQ.CHAL[s.challenge].name)}. ${esc(LQ.CHAL[s.challenge].text)}</p>`;
    if (s.proj.landing && LQ.BIO[s.biome]) h += `<p class="mini">${esc(s.worldName || 'This world')} is ${esc(LQ.BIO[s.biome].name)}. ${esc(LQ.BIO[s.biome].text)}</p>`;
    return h;
  }
  function pathItems(second) {
    const opts = Object.entries(LQ.PATHS).filter(([k]) => k !== s.path);
    return sec(second ? 'Twin paths: choose a second path' : 'Ward asks: what should the ship put first?')
      + `<p class="hint">${second ? 'Your legacy lets you walk two paths this run.' : 'Your path shapes this run: its upgrades, how it plays and whose story you hear. A future run can choose differently.'}</p><div class="list">`
      + opts.map(([k, p]) => item({ cls: 'feat', title: esc(p.name), tag: esc(p.who), sub: esc(p.style) + '<br>' + esc(p.perks), btn: btn('path', k, 'Choose', null, { pri: true, extra: `data-second="${second ? 1 : ''}"` }) })).join('') + '</div>';
  }

  const modOpen = (m) => !m.req || m.req(s) === true;
  function moduleSection() {
    const sl = LQ.slots(s), mods = s.mods || [];
    const avail = LQ.MODULES.filter((m) => modOpen(m) && !mods.includes(m.id));
    if (!sl && !avail.length && !mods.length) return '';
    let h = sec('Hull modules', `${mods.length} of ${sl} slots`);
    if (!sl) h += '<p class="hint">Restoring the foundry opens your first module slot. More slots come from other decks and research.</p>';
    if (mods.length) h += '<div class="mods">' + mods.map((id) => { const m = LQ.MOD[id];
      return `<div><b>${esc(m.name)}</b><span>${esc(m.text)}</span><button data-do="uninstall" data-id="${id}" aria-label="Remove ${esc(m.name)}">×</button></div>`; }).join('') + '</div>';
    const full = mods.length >= sl;
    const rows = avail.map((m) => { const c = LQ.modCost(s, m);
      return item({ title: esc(m.name), sub: `<span class="fx">${esc(m.text)}</span><br>${costHTML(c)}`, btn: full ? reasonBtn(sl ? 'Slots full' : 'No slot yet') : btn('install', m.id, 'Install', c) }); }).join('');
    if (avail.length) h += full ? `<details class="more"><summary>${avail.length} other modules${sl ? ' to swap in' : ''}</summary><div class="list">${rows}</div></details>` : '<div class="list">' + rows + '</div>';
    if (s.modSwaps) h += '<p class="mini">Each install costs more than the last, so choose a loadout that suits how you play.</p>';
    return h;
  }
  function panelBuild() {
    const groups = [['ship', 'Ship'], ['out', 'Outposts and modules'], ['colony', 'Colony']];
    const first = { ship: 'ship', stars: 'out', colony: 'colony' }[view];
    groups.sort((x, y) => (x[0] === first ? -1 : y[0] === first ? 1 : 0));
    let h = autoLine('build') + moduleSection();
    if (LQ.BUILD.some((b) => LQ.unlockedBuild(s, b) && (s.b[b.id] || 0) >= 5)) h += '<div class="chips buy"><span>Build</span>' + [[1, '×1'], [10, '×10'], [0, 'Max']].map(([n, l]) => `<button data-do="buyn" data-n="${n}" aria-pressed="${buyN === n}">${l}</button>`).join('') + '</div>';
    for (const [g, title] of groups) {
      const list = LQ.BUILD.filter((b) => b.group === g && LQ.unlockedBuild(s, b));
      if (!list.length) continue;
      h += sec(title) + '<div class="list">' + list.map((b) => {
        const c = buyN > 1 ? LQ.buildCostN(s, b, buyN) : LQ.buildCost(s, b);
        const maxed = b.max && (s.b[b.id] || 0) >= b.max;
        return item({ title: esc(b.name), count: s.b[b.id] || 0, attr: `title="${esc(b.text)}"`,
          sub: `<span class="fx">${effectLine(b)}${b.prod && LQ.nextBoost(s, b) ? ` · <span class="boost">×1.25 output at ${LQ.nextBoost(s, b)}</span>` : ''}</span><br>${maxed ? 'Built as many as can help' : costHTML(c)}`,
          btn: maxed ? '' : btn('build', b.id, buyN === 1 ? 'Build' : buyN === 0 ? 'Max' : 'Build 10', buyN === 0 ? LQ.buildCost(s, b) : c) });
      }).join('') + '</div>';
    }
    return h || '<p class="empty">Restore the maintenance bay to start building.</p>';
  }

  function jobItems(kind, steps) {
    return '<div class="list">' + LQ.JOBS.filter((j) => j.kind === kind && LQ.unlockedJob(s, j)).map((j) => {
      const st = `<div class="stepper">${steps.filter((n) => n < 0).map((n) => `<button data-do="job" data-id="${j.id}" data-n="${n}" aria-label="${-n} fewer ${esc(j.name)}">${n === -1 ? '−' : '−' + -n}</button>`).join('')}
        <output id="job-${j.id}">${s.jobs[j.id] || 0}</output>
        ${steps.filter((n) => n > 0).map((n) => `<button data-do="job" data-id="${j.id}" data-n="${n}" aria-label="${n} more ${esc(j.name)}">${n === 1 ? '+' : '+' + n}</button>`).join('')}</div>`;
      return `<div class="item" title="${esc(j.text)}"><div class="nm"><h3>${esc(j.name)}</h3></div>${st}<div class="sub fx">${effectLine(j)}</div></div>`;
    }).join('') + '</div>';
  }
  function panelCrew() {
    let h = `<div class="crewhead"><span><b id="dr-count">${s.drones}</b> / <span id="dr-cap">${info.caps.drone}</span> drones</span><span class="idle" id="dr-idle"></span>
      <span class="boot"><span class="meter"><i id="dr-boot"></i></span></span></div>`;
    h += jobItems('drone', s.drones >= 20 ? [-5, -1, 1, 5] : [-1, 1]);
    h += `<p class="mini">Working drones draw ${LQ.DRONE_POWER} power/s each. Idle drones and away teams draw nothing.</p>`;
    if (s.pop > 0) {
      h += sec('Colonists') + `<div class="crewhead"><span><b id="pop-count">${fmt(s.pop)}</b> awake</span><span class="idle" id="pop-idle"></span><span class="idle" id="pop-line"></span></div>`;
      h += jobItems('pop', [-10, -1, 1, 10]);
      h += '<p class="mini">Each colonist eats 0.08 food/s. Morale changes how hard everyone works, and winter cuts what fields and farmers grow.</p>';
    }
    if (LQ.has(s, 'laws')) {
      const cool = s.played - (s.lawT || -1e9) < LQ.LAW_COOLDOWN;
      h += sec('Laws', cool ? `next change in <span data-end="${s.lawT + LQ.LAW_COOLDOWN}"></span>` : 'one per area') + '<div class="list">' + LQ.LAWS.map((c) => {
        const cur = (s.laws || {})[c.cat];
        return item({ title: esc(c.cat), tag: cur ? esc(LQ.LAW[cur].name) : 'No law', wide: '<div class="opts">' + c.opts.map((o) =>
          `<div class="opt ${cur === o.id ? 'on' : ''}"><b>${esc(o.name)}</b><span>${esc(o.text)}</span><button class="act" data-do="law" data-cat="${c.cat}" data-id="${cur === o.id ? '' : o.id}" ${cool ? 'disabled data-blocked="1"' : ''}>${cur === o.id ? 'Repeal' : 'Pass'}</button></div>`).join('') + '</div>' });
      }).join('') + '</div>';
    }
    return h;
  }

  // the research web as a map: time runs left to right, each branch has its own lane
  let mapLayout = null;
  function techLayout() {
    if (mapLayout) return mapLayout;
    const T = LQ.TECH, dep = {};
    const d = (t) => dep[t.id] != null ? dep[t.id] : (dep[t.id] = (t.needs || []).length ? 1 + Math.max(...t.needs.map((n) => d(LQ.T[n]))) : 0);
    T.forEach(d);
    const colKeys = [...new Set(T.map((t) => t.act * 100 + dep[t.id]))].sort((a, b) => a - b);
    const col = (t) => colKeys.indexOf(t.act * 100 + dep[t.id]);
    const brs = Object.keys(LQ.BRANCHES);
    const W = 112, H = 30, PAD = 8;
    let y = 20; const pos = {}, lanes = [];
    for (const b of brs) {
      const list = T.filter((t) => t.br === b);
      if (!list.length) continue;
      const stack = {}; y += 14;
      for (const t of list) { const c = col(t); const k = stack[c] = (stack[c] || 0); pos[t.id] = { x: PAD + c * W, y: y + k * H }; stack[c]++; }
      const h = Math.max(...Object.values(stack)) * H;
      lanes.push({ b, y, h }); y += h + 14;
    }
    mapLayout = { pos, lanes, w: PAD * 2 + colKeys.length * W, h: y, eras: [1, 2, 3].map((a) => ({ a, x: PAD + colKeys.findIndex((k) => Math.floor(k / 100) === a) * W })) };
    return mapLayout;
  }
  function techState(t) {
    if (t.path && !LQ.onPath(s, t.path)) return 'other';
    if (s.tech[t.id]) return 'known';
    if (LQ.unlockedTech(s, t)) return LQ.exclTaken(s, t) ? 'alt' : 'open';
    if ((!t.req || t.req(s) === true) || (t.needs || []).some((n) => s.tech[n])) return 'soon';
    return 'hidden';
  }
  function researchMap() {
    const L = techLayout();
    const short = (n) => (n.length > 15 ? n.slice(0, 14) + '…' : n);
    let g = L.eras.map((e) => `<text class="era" x="${e.x}" y="12">${['', 'The ship', 'The stars', 'The colony'][e.a]}</text>`).join('');
    g += L.lanes.map((l) => `<rect class="lane" x="0" y="${l.y - 20}" width="${L.w}" height="${l.h + 18}" rx="6"/><text class="lanet" x="10" y="${l.y - 8}">${esc(LQ.BRANCHES[l.b])}</text>`).join('');
    for (const t of LQ.TECH) for (const n of t.needs || []) {
      const a = L.pos[n], b = L.pos[t.id];
      g += `<path class="edge ${s.tech[n] ? 'lit' : ''}" d="M${a.x + 102} ${a.y + 11} C${a.x + 108} ${a.y + 11} ${b.x - 6} ${b.y + 11} ${b.x} ${b.y + 11}"/>`;
    }
    for (const t of LQ.TECH) {
      const p = L.pos[t.id], st = techState(t);
      if (st === 'other') continue;
      const label = st === 'hidden' ? '?' : short(t.name) + (t.repeat && s.tech[t.id] ? ' ' + s.tech[t.id] : '');
      g += `<g class="tn ${st}${selTech === t.id ? ' sel' : ''}${t.excl ? ' ex' : ''}" data-tech="${t.id}" transform="translate(${p.x},${p.y})"><rect width="102" height="22" rx="${t.excl ? 11 : 4}"/><text x="51" y="15">${esc(label)}</text></g>`;
    }
    let h = `<div class="mapwrap"><div class="mapbox"><svg width="${Math.round(L.w * mapZoom)}" height="${Math.round(L.h * mapZoom)}" viewBox="0 0 ${L.w} ${L.h}" role="img" aria-label="Research map">${g}</svg></div>
      <div class="zoom"><button data-do="zoom" data-n="1.25" aria-label="Zoom in">+</button><button data-do="zoom" data-n="0.8" aria-label="Zoom out">−</button></div></div>`;
    h += '<p class="mini">Bright: known. Outlined: ready to research. Dim: coming up. Round ends: either-or choices. Tap any idea for details. Pinch or use + and − to zoom.</p>';
    const t = selTech && LQ.T[selTech];
    if (t) {
      const st = techState(t);
      if (st === 'hidden') h += item({ title: 'An idea you have not found yet', sub: 'Keep restoring the ship and exploring to uncover it.' });
      else {
        const other = LQ.exclTaken(s, t);
        const c = other ? LQ.switchCost(s, t) : LQ.techCost(s, t);
        const needs = (t.needs || []).filter((n) => !s.tech[n]).map((n) => techState(LQ.T[n]) === 'hidden' ? 'an undiscovered idea' : LQ.T[n].name);
        h += item({ cls: 'feat', title: esc(t.name), tag: esc(LQ.BRANCHES[t.br]) + (t.excl ? ' · either-or' : ''),
          sub: `<span class="fx">${esc(t.text)}</span>${needs.length ? '<br>After ' + esc(needs.join(' and ')) : ''}${other ? '<br>Replaces ' + esc(other.name) + ' (switching costs double)' : ''}${st !== 'known' || t.repeat ? '<br>' + costHTML(c) : ''}`,
          btn: st === 'open' || st === 'alt' || (t.repeat && st === 'known') ? btn('research', t.id, other ? 'Switch' : t.repeat && s.tech[t.id] ? 'Refine' : 'Research', c) : st === 'known' ? reasonBtn('Known') : reasonBtn('Not yet') });
      }
    }
    return h;
  }
  // zoom the research map without rebuilding it, keeping the middle of the view still
  function setZoom(z, cx, cy) {
    const mb = $('panel').querySelector('.mapbox'); const svg = mb && mb.querySelector('svg'); if (!svg) return;
    z = Math.max(0.45, Math.min(1.8, z));
    const L = techLayout(), k = z / mapZoom;
    const px = cx != null ? cx : mb.clientWidth / 2, py = cy != null ? cy : mb.clientHeight / 2;
    const sx = (mb.scrollLeft + px) * k - px, sy = (mb.scrollTop + py) * k - py;
    mapZoom = z; svg.setAttribute('width', Math.round(L.w * z)); svg.setAttribute('height', Math.round(L.h * z));
    mb.scrollLeft = sx; mb.scrollTop = sy;
  }
  let pinch = null;
  document.addEventListener('touchstart', (e) => {
    const mb = e.target.closest && e.target.closest('.mapbox');
    if (mb && e.touches.length === 2) { const [a, b] = e.touches; const r = mb.getBoundingClientRect(); pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z: mapZoom, cx: (a.clientX + b.clientX) / 2 - r.left, cy: (a.clientY + b.clientY) / 2 - r.top }; }
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    const [a, b] = e.touches; setZoom(pinch.z * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / pinch.d, pinch.cx, pinch.cy);
  }, { passive: false });
  document.addEventListener('touchend', (e) => { if (e.touches.length < 2) pinch = null; });
  function panelResearch() {
    const T = LQ.TECH;
    if (!seenTech) seenTech = new Set(T.filter((t) => LQ.unlockedTech(s, t)).map((t) => t.id));
    const isNew = (t) => !seenTech.has(t.id);
    const known = T.filter((t) => s.tech[t.id] && !t.repeat).length, total = T.filter((t) => !t.repeat).length;
    const brs = Object.keys(LQ.BRANCHES).filter((b) => T.some((t) => t.br === b && (LQ.unlockedTech(s, t) || s.tech[t.id])));
    if (resBr !== 'all' && !brs.includes(resBr)) resBr = 'all';
    const inBr = (t) => resBr === 'all' || t.br === resBr;
    let h = `<div class="crewhead"><span><b>${known}</b> of ${total} ideas known</span><span class="idle">${LQ.refineLevels(s) ? 'refined ' + LQ.refineLevels(s) + ' times' : ''}</span></div>`;
    h += '<div class="chips">' + [['list', 'List'], ['map', 'Map']].map(([k, l]) => `<button data-do="resmode" data-id="${k}" aria-pressed="${resMode === k}">${l}</button>`).join('') + '</div>';
    h += autoLine('research');
    if (resMode === 'map') { for (const t of T) if (LQ.unlockedTech(s, t)) seenTech.add(t.id); return h + researchMap(); }
    h += '<div class="chips">' + ['all'].concat(brs).map((b) => `<button data-do="br" data-id="${b}" aria-pressed="${resBr === b}">${b === 'all' ? 'All' : esc(LQ.BRANCHES[b])}</button>`).join('') + '</div>';
    // either-or doctrines
    const groups = Object.keys(LQ.EXCL).filter((g) => T.some((t) => t.excl === g && inBr(t) && (LQ.unlockedTech(s, t) || s.tech[t.id])));
    const undecided = groups.filter((g) => !T.some((t) => t.excl === g && s.tech[t.id]));
    const decided = groups.filter((g) => !undecided.includes(g));
    if (undecided.length) h += sec('Choose a direction') + '<div class="list">' + undecided.map((g) => item({ cls: 'feat', title: esc(LQ.EXCL[g]), tag: 'Choose one',
      wide: '<div class="opts">' + T.filter((t) => t.excl === g).map((t) => { const c = LQ.techCost(s, t); const ok = LQ.unlockedTech(s, t);
        return `<div class="opt"><b>${esc(t.name)}${isNew(t) ? ' <i class="new">New</i>' : ''}</b><span>${esc(t.text)}</span>${costHTML(c)}${ok ? btn('research', t.id, 'Choose', c) : reasonBtn('Not yet')}</div>`; }).join('') + '</div>' })).join('') + '</div>';
    if (decided.length) h += sec('Directions taken', 'switching costs double') + '<div class="list">' + decided.map((g) => {
      const opts = T.filter((t) => t.excl === g), taken = opts.find((t) => s.tech[t.id]), alt = opts.find((t) => t !== taken);
      const c = LQ.switchCost(s, alt), ok = LQ.unlockedTech(s, alt);
      return item({ title: esc(taken.name), tag: esc(LQ.EXCL[g]), sub: `<span class="fx">${esc(taken.text)}</span><br>Or switch to ${esc(alt.name)}: ${esc(alt.text)} ${Object.keys(c).length ? costHTML(c) : ''}`,
        btn: ok ? btn('research', alt.id, 'Switch', c) : '' });
    }).join('') + '</div>';
    // repeatables
    const rep = T.filter((t) => t.repeat && inBr(t) && LQ.unlockedTech(s, t));
    if (rep.length) h += sec('Refinement', 'all production +4% a level') + '<div class="list">' + rep.map((t) => { const c = LQ.techCost(s, t);
      return item({ title: esc(t.name), count: 'Lv ' + (s.tech[t.id] || 0), sub: `<span class="fx">${esc(t.text)}</span><br>${costHTML(c)}`, btn: btn('research', t.id, 'Refine', c) }); }).join('') + '</div>';
    // open ideas by branch
    const open = T.filter((t) => !t.excl && !t.repeat && inBr(t) && LQ.unlockedTech(s, t) && !s.tech[t.id]);
    const byBr = {}; for (const t of open) (byBr[t.br || 'ind'] = byBr[t.br || 'ind'] || []).push(t);
    for (const b of Object.keys(LQ.BRANCHES)) {
      const list = byBr[b]; if (!list) continue;
      list.sort((x, y) => Object.values(LQ.techCost(s, x))[0] - Object.values(LQ.techCost(s, y))[0]);
      h += sec(esc(LQ.BRANCHES[b])) + '<div class="list">' + list.map((t) => { const c = LQ.techCost(s, t);
        return item({ cls: t.key ? 'keyb' : '', title: esc(t.name), tag: isNew(t) ? '<i class="new">New</i>' : t.path ? esc(LQ.PATHS[t.path].name) + ' path' : t.key ? 'Key' : '',
          sub: `<span class="fx">${esc(t.text)}</span><br>${costHTML(c)}`, btn: btn('research', t.id, 'Research', c) }); }).join('') + '</div>';
    }
    if (!open.length && !rep.length && !groups.length) h += '<p class="empty">Nothing to research here right now.</p>';
    // coming up: gate met, but other ideas needed first
    const soon = T.filter((t) => inBr(t) && !s.tech[t.id] && !LQ.needsMet(s, t) && (!t.req || t.req(s) === true) && (t.needs || []).some((n) => s.tech[n] || LQ.unlockedTech(s, LQ.T[n])));
    if (soon.length) h += sec('Coming up') + '<div class="waiting">' + soon.slice(0, 10).map((t) => `<div><b>${esc(t.name)}</b><span>after ${t.needs.filter((n) => !s.tech[n]).map((n) => esc(LQ.T[n].name)).join(' and ')}</span></div>`).join('') + '</div>';
    const doneT = T.filter((t) => s.tech[t.id] && !t.repeat && inBr(t));
    if (doneT.length) h += `<details class="more"><summary>Known ideas (${doneT.length})</summary><p class="mini">${doneT.map((t) => esc(t.name)).join(', ')}.</p></details>`;
    for (const t of T) if (LQ.unlockedTech(s, t)) seenTech.add(t.id);
    return h;
  }

  function panelMissions() {
    const loc = s.star.loc;
    const here = loc && LQ.SYS[loc];
    let claim = '';
    if (here && LQ.SYS[loc].type !== 'home' && LQ.SYS[loc].type !== 'white') {
      if (s.star.claimed[loc]) claim = 'Claimed. Its outposts are in Build.';
      else { const c = LQ.claimCost(s, loc); claim = 'Claim it to build outposts here: ' + costHTML(c); }
    }
    const canClaim = here && !s.star.claimed[loc] && LQ.SYS[loc].type !== 'home' && LQ.SYS[loc].type !== 'white';
    let h = item({ cls: 'feat', title: esc(here ? LQ.sysName(s, loc) : 'The edge of the Drift'), tag: 'Ship is here',
      sub: esc(here ? LQ.SYS[loc].kind : 'Nothing here but the dark. Scout a system, then fold to it.') + (claim ? '<br>' + claim : ''),
      btn: canClaim ? btn('claim', '', 'Claim', LQ.claimCost(s, loc)) : '' });
    const sites = LQ.visibleSites(s).filter((x) => x.sys === loc);
    const out = s.star.missions;
    const flights = s.star.flights;
    if (out.length || flights.length) h += sec('Out right now') + '<div class="waiting">' + out.map((m) => `<div><b>${esc(LQ.SITE[m.site].name)}</b><span data-end="${m.end}"></span></div>`).join('')
      + flights.map((f) => `<div><b>Probe to ${esc(LQ.sysName(s, f.sys))}</b><span data-end="${f.end}"></span></div>`).join('') + '</div>';
    if (sites.length) {
      h += sec('Away teams', `${LQ.idle(s)} idle drones`) + '<div class="list">' + sites.map((site) => {
        const ok = LQ.canSend(s, site.id);
        return item({ cls: site.once ? 'keyb' : '', title: esc(site.name), tag: site.once ? 'Story' : '',
          sub: `<span class="fx">${site.drones} drones · ${fmtTime(LQ.siteDur(s, site))}</span><br>Brings back ${Object.entries(site.reward).map(([r, v]) => fmt(v) + ' ' + rn(r)).join(', ')}${site.log ? ', and a log' : ''}`,
          btn: ok === true ? btn('send', site.id, 'Send') : reasonBtn(ok) });
      }).join('') + '</div>';
    }
    if (s.proj.probebay) h += sec('Probes') + item({ title: 'Probes ready', count: s.star.probes, sub: 'Each costs ' + costHTML(LQ.PROBE_COST), btn: btn('probe', '', 'Build', LQ.PROBE_COST) });
    else h += '<p class="mini">Build the probe bay (in Goals) to scout systems before you fold to them.</p>';
    h += sec('Systems', 'Fold range: ring ' + LQ.foldRange(s)) + '<div class="list">';
    for (const x of LQ.SYSTEMS) {
      if (!LQ.sysOpen(s, x.id)) continue;
      const known = s.star.known[x.id];
      const cf = LQ.canFold(s, x.id), cpb = LQ.canProbe(s, x.id);
      const fc = LQ.foldCost(s, x.id);
      let b = '';
      if (!known) b = cpb === true ? btn('launchprobe', x.id, 'Probe') : reasonBtn(cpb);
      else if (loc !== x.id) b = cf === true ? btn('fold', x.id, 'Fold', fc) : reasonBtn(cf);
      h += item({ attr: `data-sysrow="${x.id}"`, title: esc(known ? LQ.sysName(s, x.id) : 'Unscouted system'), tag: s.star.claimed[x.id] ? 'Claimed' : loc === x.id ? 'Here' : '',
        sub: `Ring ${x.ring}${known ? ' · ' + esc(x.kind) : ''}${!known && cpb === true ? ' · probe takes ' + fmtTime(LQ.probeTime(s, x.id)) : ''}${known && loc !== x.id && cf === true ? ' · fold costs ' + costHTML(fc) : ''}`, btn: b });
    }
    return h + '</div>';
  }

  function chorusSection() {
    const lg = s.legacy, nw = (lg.worlds || []).length;
    if (!nw && !lg.songs && !lg.echoes) return '';
    let h = sec('The Chorus', lg.songs ? `${lg.echoes || 0} echoes · ${lg.songs} song${lg.songs > 1 ? 's' : ''}` : '');
    h += `<p class="hint">Once ${LQ.CHORUS_AT} worlds are founded, they can sing to each other. Singing gives up your legacy, legacy upgrades and the worlds' bonus, and starts a fresh derelict, in return for echoes. Echoes buy much bigger changes, and they are never lost. Milestones, story logs and challenge rewards stay too.</p>`;
    if (LQ.canSing(s)) h += item({ cls: 'feat hotb', title: 'Sing to the Chorus', tag: LQ.echoesEarned(s) + ' echoes', sub: 'More legacy earned before you sing means more echoes. Founding more worlds first is never wasted.', btn: btn('sing', '', 'Sing', null, { pri: true }) });
    else h += `<p class="mini">${nw} of ${LQ.CHORUS_AT} worlds founded since the last song.</p>`;
    if (lg.songs || lg.echoes) h += '<div class="list">' + LQ.CHORUS.map((c) => { const lv = LQ.chorusLv(s, c.id), max = c.max || 1, cc = LQ.chorusCost(s, c);
      return item({ cls: lv ? 'keyb' : '', title: esc(c.name), count: max > 1 ? lv + '/' + max : lv ? 'Owned' : null, sub: esc(c.text), btn: lv < max ? `<button class="act" data-do="chorus" data-id="${c.id}" ${(lg.echoes || 0) >= cc ? '' : 'disabled data-blocked="1"'}>${cc} echo${cc > 1 ? 'es' : ''}</button>` : '' }); }).join('') + '</div>';
    return h;
  }
  function autoLine(kind) {
    const id = kind === 'build' ? 'foreman' : 'scholar';
    if (!LQ.chorusLv(s, id)) return '';
    const off = s.autoOff && s.autoOff[kind];
    return `<div class="setrow"><span>${kind === 'build' ? 'Ward builds the cheapest machine every 10s' : 'Ward researches the cheapest idea every 20s'}</span><div class="chips"><button data-do="auto" data-id="${kind}" aria-pressed="${!off}">${off ? 'Paused' : 'On'}</button></div></div>`;
  }
  function panelLog() {
    const lg = s.legacy;
    const secs = [['story', 'Story'], ['deeds', 'Milestones'], ['legacy', 'Legacy'], ['stats', 'Stats'], ['settings', 'Settings']];
    let h = '<div class="chips">' + secs.map(([k, l]) => `<button data-do="logsec" data-id="${k}" aria-pressed="${logSec === k}">${l}${k === 'legacy' && lg.points ? ' · ' + lg.points : ''}</button>`).join('') + '</div>';
    if (logSec === 'story') {
      const found = Object.keys(s.codex).filter((k) => LQ.LOGS[k]);
      h += sec('Story logs', `${found.length} of ${Object.keys(LQ.LOGS).length} found`);
      h += found.length ? '<div class="codex">' + found.map((k) => { const l = LQ.LOGS[k]; return `<details><summary>${esc(l.title)}</summary>${logHTML(l)}</details>`; }).join('') + '</div>' : '<p class="empty">None yet. They turn up as you restore the ship.</p>';
      h += sec('Ship log') + '<ol class="log">' + s.log.slice().reverse().slice(0, 40).map((l) => `<li><time>${fmtTime(l.t || 0)}</time><p>${esc(l.text)}</p></li>`).join('') + '</ol>';
    } else if (logSec === 'deeds') {
      const nd = LQ.deedCount(s);
      h += sec('Milestones', `${nd} of ${LQ.DEEDS.length} · all production +${nd}%`) + '<p class="hint">Milestones last forever, across every run. Each adds 1% to everything.</p><div class="deeds">'
        + LQ.DEEDS.map((d) => { const got = lg.deeds && lg.deeds[d.id]; const v = Math.min(d.goal, d.at(s));
          return `<div class="${got ? 'got' : ''}" title="${esc(d.text)}"><b>${esc(d.name)}</b><span>${got ? 'Done' : esc(d.text)}</span>${got ? '' : `<i style="width:${(v / d.goal) * 100}%"></i>`}</div>`; }).join('') + '</div>';
    } else if (logSec === 'legacy') {
      h += sec('Legacy', `${lg.points} to spend`) + `<p class="hint">${lg.runs || 0} seed arks launched · ${(lg.worlds || []).length} worlds founded${(lg.worlds || []).length ? ` (all production +${lg.worlds.length * 10}%)` : ''}. Every legacy point you have ever earned adds 0.25% to all production, spent or not, and each world makes probes and away teams 10% quicker. This run would earn ${LQ.legacyEarned(s)}${s.challenge ? ', including the challenge bonus' : ''}.</p>`;
      h += chorusSection();
      h += sec('Legacy upgrades') + '<div class="list">' + LQ.PERKS.map((p) => { const lv = lg.perks[p.id] || 0, max = p.max || 1, pc = LQ.perkCost(s, p);
        return item({ title: esc(p.name), count: max > 1 ? lv + '/' + max : lv ? 'Owned' : null, sub: esc(p.text), btn: lv < max ? `<button class="act" data-do="perk" data-id="${p.id}" ${lg.points >= pc ? '' : 'disabled data-blocked="1"'}>${pc} legacy</button>` : '' }); }).join('') + '</div>';
    } else if (logSec === 'stats') {
      const row = (k, v) => `<div><span>${k}</span><b>${v}</b></div>`;
      const made = Object.entries(s.stats.made || {}).filter(([r]) => LQ.RES_INFO[r]).sort((a, b) => b[1] - a[1]).slice(0, 8);
      const dirs = LQ.TECH.filter((t) => t.excl && s.tech[t.id]).map((t) => t.name);
      h += sec('This run') + '<div class="stats">' + row('Time played', fmtTime(s.played)) + row('Salvage taps', fmt(s.taps))
        + row('Machines built', fmt(Object.values(s.b).reduce((a, x) => a + x, 0))) + row('Ideas known', LQ.TECH.filter((t) => s.tech[t.id] && !t.repeat).length)
        + row('Signals answered', s.stats.events || 0) + row('Folds', s.stats.folds || 0) + row('Away teams home', s.stats.teams || 0) + row('Colonists awake', fmt(s.pop)) + '</div>';
      if (made.length) h += sec('Made this run') + '<div class="stats">' + made.map(([r, v]) => row(LQ.RES_INFO[r].name, fmt(v))).join('') + '</div>';
      h += sec('How this run is set up') + '<div class="stats wide">'
        + row('Path', s.path ? esc(LQ.PATHS[s.path].name) + (s.path2 ? ' and ' + esc(LQ.PATHS[s.path2].name) : '') : 'Not chosen yet')
        + row('Ark condition', (s.traits || []).length ? s.traits.map((t) => esc(LQ.TRAIT[t].name)).join(', ') : 'None')
        + row('Challenge', s.challenge ? esc(LQ.CHAL[s.challenge].name) : 'None')
        + row('Directions', dirs.length ? esc(dirs.join(', ')) : 'None yet')
        + row('Modules', (s.mods || []).length ? s.mods.map((m) => esc(LQ.MOD[m].name)).join(', ') : 'None')
        + row('Laws', Object.values(s.laws || {}).length ? Object.values(s.laws).map((l) => esc(LQ.LAW[l].name)).join(', ') : 'None')
        + (s.proj.landing ? row('World', esc(s.worldName || 'Unnamed') + ', ' + esc((LQ.BIO[s.biome] || {}).name || '')) : '') + '</div>';
      const ws = lg.worlds || [];
      h += sec('Worlds founded', ws.length ? `${fmt(lg.earned || 0)} legacy earned in all` : '');
      h += ws.length ? '<div class="waiting">' + ws.map((w, i) => `<div><b>${i + 1}. ${esc(w.name)}</b><span>${[w.biome && LQ.BIO[w.biome] ? LQ.BIO[w.biome].name : '', w.path ? LQ.PATHS[w.path].name + ' path' : '', fmt(w.pop) + ' people', w.time ? fmtTime(w.time) : '', w.earned ? w.earned + ' legacy' : '', w.challenge ? LQ.CHAL[w.challenge].name : ''].filter(Boolean).map(esc).join(' · ')}</span></div>`).join('') + '</div>'
        + (lg.best ? `<p class="mini">Fastest seed ark: ${fmtTime(lg.best)}.</p>` : '') : '<p class="empty">Launch a seed ark to found your first world.</p>';
    } else {
      h += sec('Settings') + `<div class="setrow"><span>Big numbers</span><div class="chips">${[['short', '1.2M'], ['sci', '1.2e6']].map(([k, l]) => `<button data-do="opt" data-id="notation" data-n="${k}" aria-pressed="${opt.notation === k}">${l}</button>`).join('')}</div></div>
        <div class="setrow"><span>Sound</span><div class="chips">${[['0', 'Off'], ['1', 'On']].map(([k, l]) => `<button data-do="opt" data-id="sound" data-n="${k}" aria-pressed="${!!opt.sound === (k === '1')}">${l}</button>`).join('')}</div></div>
        <div class="setrow"><span>Ship picture</span><div class="chips">${[['show', 'Show'], ['hide', 'Folded']].map(([k, l]) => `<button data-do="opt" data-id="pic" data-n="${k}" aria-pressed="${picFolded() === (k === 'hide')}">${l}</button>`).join('')}</div></div>
        <div class="setrow"><span>Motion</span><div class="chips">${[['0', 'Full'], ['1', 'Reduced']].map(([k, l]) => `<button data-do="opt" data-id="calm" data-n="${k}" aria-pressed="${!!opt.calm === (k === '1')}">${l}</button>`).join('')}</div></div>`;
      h += `<section class="settings">${sec('Save')}
        <p class="hint">The game saves itself every few seconds in this browser. Copy the save code as a backup, or to move to another device.</p>
        <div class="row"><button data-do="copysave">Copy save code</button><button data-do="showload">Load a save code</button></div>
        <div id="loadbox" hidden><textarea id="savecode" rows="3" placeholder="Paste a save code"></textarea><button data-do="loadsave">Load it</button></div>
        <div class="row"><button class="danger" data-do="reset">Start over</button></div></section>`;
    }
    return h;
  }

  // the goal bar: the next big thing, always in view above the tabs
  function goalPick() {
    const nd = LQ.nextDeck(s);
    const cands = LQ.PROJ.filter((p) => LQ.projState(s, p) === 'open');
    if (LQ.projState(s, LQ.WAVE_PROJ) === 'open') cands.push(LQ.WAVE_PROJ);
    if (nd && cands.includes(nd)) return nd;
    if (!cands.length) return nd || null;
    let best = cands[0], bp = -1;
    for (const p of cands) { const pr = progress(LQ.projCost(s, p)); if (pr > bp) { bp = pr; best = p; } }
    return best;
  }
  let goalId = '';
  function updateGoalBar() {
    const gb = $('goalbar');
    const special = s.traitOffer ? 'trait' : s.event ? 'event' : (s.proj.archive && !s.path) ? 'path' : (s.sites.wreck && !s.wreck) ? 'wreck' : (s.proj.surveyLife && !s.worldName) ? 'name' : LQ.canLaunch(s) ? 'launch' : '';
    const p = special ? null : goalPick();
    const key = (special === 'event' ? 'event:' + s.event.id : special) || (p ? p.id + ':' + (s.wave || 0) + ':' + LQ.projState(s, p) : 'none');
    if (key !== goalId) {
      goalId = key;
      if (special) {
        const txt = { trait: 'Choose what shape this ark is in', event: s.event ? 'Signal: ' + LQ.EVT[s.event.id].title : '', path: 'Choose your path for this run', wreck: 'Decide what to do with the Lantern\'s wreck', name: 'Name the new world', launch: 'The seed ark is ready to launch' }[special];
        gb.innerHTML = `<div class="gtxt"><b>${txt}</b><span>Waiting for you in Goals</span></div><button class="act pri" data-tab="goals">Open</button>`;
      } else if (!p) gb.innerHTML = '<div class="gtxt"><b>Everything is done for now</b><span>Keep the colony growing</span></div>';
      else {
        const st = LQ.projState(s, p);
        const c = LQ.projCost(s, p);
        gb.innerHTML = `<div class="gtxt"><b>${esc(projTitle(p))}</b><span id="gb-eta">${st === 'open' ? '' : esc(LQ.reqText(s, p))}</span><span class="meter"><i id="gb-bar"></i></span></div>`
          + (st === 'open' ? `<button class="act pri" data-do="complete" data-id="${p.id}" data-cost='${costAttr(c)}'>${p.deck ? 'Restore' : 'Go'}</button>` : '');
        gb.dataset.cost = JSON.stringify(c); gb.dataset.open = st === 'open' ? '1' : '';
      }
    }
    if (!special && p) {
      const c = JSON.parse(gb.dataset.cost || '{}');
      const bar = $('gb-bar'); if (bar) bar.style.width = progress(c) * 100 + '%';
      const b = gb.querySelector('button[data-cost]'); if (b) b.disabled = !LQ.canAfford(s, c);
      if (gb.dataset.open) { const e = eta(c); const el = $('gb-eta'); if (el && el.textContent !== e.text) el.textContent = e.text; }
    }
  }

  const PANELS = { goals: panelGoals, build: panelBuild, crew: panelCrew, research: panelResearch, missions: panelMissions, log: panelLog };
  function tabVisible(v) {
    return v === 'goals' || v === 'log' || (v === 'build' && s.proj.bay) || (v === 'crew' && s.proj.hangar) || (v === 'research' && s.proj.archive) || (v === 'missions' && s.proj.drive);
  }
  function viewVisible(v) { return v === 'ship' || (v === 'stars' && s.proj.drive) || (v === 'colony' && s.proj.landing); }
  // the big picture folds into a one-line strip. Auto: full picture for the first few minutes, then folded.
  const picFolded = () => opt.pic === 'hide' || (opt.pic === 'auto' && !!s.proj.hangar);
  let foldState = null;
  function applyFold() {
    const f = picFolded();
    if (f === foldState) return;
    foldState = f;
    $('shipbox').hidden = f; $('strip').hidden = !f;
    $('picfold').setAttribute('aria-expanded', String(!f)); $('picopen').setAttribute('aria-expanded', String(!f));
    (f ? $('strip') : $('shipbox')).appendChild($('tap'));
    stripSig = ''; picSig = '';
  }
  let stripSig = '';
  function updateStrip() {
    if (!foldState) return;
    let segs = [], a = '', b = '';
    if (view === 'ship') {
      const next = LQ.nextDeck(s);
      segs = LQ.DECKS.map((d) => s.proj[d.id] ? 'on' : next === d ? 'next' : '');
      const nd = LQ.DECKS.filter((d) => s.proj[d.id]).length;
      a = next ? 'Next: ' + next.name : 'Every deck restored';
      b = `${nd} of ${LQ.DECKS.length} decks · ${s.drones} drone${s.drones === 1 ? '' : 's'}` + (LQ.slots(s) ? ` · modules ${(s.mods || []).length}/${LQ.slots(s)}` : '');
    } else if (view === 'stars') {
      segs = LQ.SYSTEMS.map((x) => s.star.claimed[x.id] ? 'on' : s.star.known[x.id] ? 'warm' : s.star.loc === x.id ? 'next' : '');
      a = s.star.loc && LQ.SYS[s.star.loc] ? 'At ' + LQ.sysName(s, s.star.loc) : 'At the edge of the Drift';
      b = [`${Object.keys(s.star.known).length} charted`, `${Object.keys(s.star.claimed).length} claimed`, s.star.flights.length ? s.star.flights.length + ' probe' + (s.star.flights.length > 1 ? 's' : '') + ' out' : '', s.star.missions.length ? s.star.missions.length + ' team' + (s.star.missions.length > 1 ? 's' : '') + ' away' : ''].filter(Boolean).join(' · ');
    } else {
      let woke = 0; segs = LQ.WAVES.map((n) => { woke += n; return s.pop >= woke ? 'on' : ''; });
      const i = segs.indexOf(''); if (i >= 0) segs[i] = 'next';
      a = `${s.worldName || 'The colony'} · ${s.pop.toLocaleString('en-US')} awake`;
      b = `${LQ.SEASONS[s.season].name}, ${fmtTime(LQ.SEASON_LEN - s.seasonT)} left · morale ${Math.round(info.morale * 100)}%`;
    }
    const sg = segs.join(',');
    if (sg !== stripSig) { stripSig = sg; $('strip-segs').innerHTML = segs.map((c) => `<i class="${c}"></i>`).join(''); }
    if ($('strip-a').textContent !== a) $('strip-a').textContent = a;
    if ($('strip-b').textContent !== b) $('strip-b').textContent = b;
  }
  function setPic(v) { opt.pic = v; saveOpt(); applyFold(); sig = ''; render(); }
  function setTab(v) { if (!tabVisible(v)) return; tab = v; sig = ''; render(); $('panel').scrollTop = 0; }
  function setView(v) { if (!viewVisible(v)) return; view = v; autoView = false; sig = ''; picSig = ''; render(); }

  function structure() {
    const m = tab === 'missions' ? [s.star.loc, JSON.stringify(s.star.known), JSON.stringify(s.star.claimed), s.star.flights.length, s.star.missions.length, s.star.probes, s.drones - s.away, JSON.stringify(s.sites)] : [];
    return [tab, view, Object.keys(s.proj).length, JSON.stringify(s.b), Object.keys(s.tech).length, info.caps.drone, s.path, s.path2, s.wreck, s.worldName, s.legacy.points, s.pop > 0, s.wave,
      tab === 'log' ? s.log.length : 0, tab === 'goals' ? LQ.canLaunch(s) + '' + LQ.PROJ.map((p) => LQ.projState(s, p)[0]).join('') + LQ.projState(s, LQ.WAVE_PROJ) + Object.keys(s.sites).length : '', s.drones >= 20, JSON.stringify(s.mods), LQ.slots(s), s.modSwaps, JSON.stringify(s.laws), JSON.stringify(s.legacy.chorus || {}), s.legacy.echoes, JSON.stringify(s.autoOff || {}), s.played - (s.lawT || -1e9) < LQ.LAW_COOLDOWN, (s.traitOffer || []).join(), s.event ? s.event.id : '',
      (s.buffs || []).filter((x) => x.until > s.played).length, logSec, resBr, buyN, s.challenge, s.chalDone, resMode, selTech, tab === 'research' ? Object.keys(s.tech).join() : '', opt.notation, opt.sound, opt.calm, opt.pic, tab === 'log' ? LQ.deedCount(s) : 0, tab === 'research' ? LQ.TECH.filter((t) => LQ.unlockedTech(s, t)).length : 0].concat(m).join('|');
  }

  function render() {
    for (const b of document.querySelectorAll('#tabs button')) {
      b.hidden = !tabVisible(b.dataset.tab);
      b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false');
    }
    for (const b of document.querySelectorAll('#views button')) {
      b.hidden = !viewVisible(b.dataset.view);
      b.setAttribute('aria-pressed', b.dataset.view === view ? 'true' : 'false');
    }
    $('views').hidden = !s.proj.drive;
    for (const v of ['ship', 'stars', 'colony']) $('pic-' + v).toggleAttribute('hidden', v !== view);
    const ps = view === 'stars' ? [s.star.loc, JSON.stringify(s.star.known), JSON.stringify(s.star.claimed), s.star.flights.length, s.star.missions.length, LQ.foldRange(s), JSON.stringify(s.sites), s.worldName].join('|')
      : view === 'colony' ? [JSON.stringify(s.b), Object.keys(s.proj).length, info.caps.house, s.worldName, JSON.stringify(s.flags || {}), s.biome].join('|') : '';
    applyFold();
    if (!foldState && view !== 'ship' && ps !== picSig) { picSig = ps; (view === 'stars' ? buildStars : buildColony)(); }
    const k = structure();
    if (k !== sig) {
      sig = k;
      const mb = $('panel').querySelector('.mapbox'), keep = mb ? [mb.scrollLeft, mb.scrollTop] : null;
      $('panel').innerHTML = PANELS[tab]();
      const nb = $('panel').querySelector('.mapbox');
      if (nb && keep) { nb.scrollLeft = keep[0]; nb.scrollTop = keep[1]; }
      else if (nb) { const L = techLayout(); const xs = LQ.TECH.filter((t) => techState(t) === 'open').map((t) => L.pos[t.id].x); if (xs.length) nb.scrollLeft = Math.max(0, Math.min(...xs) - 30); }
    }
    update();
  }

  // per-frame numbers, without rebuilding
  function update() {
    const cp = info.caps.res;
    const list = VIEW_RES[view];
    for (const r of LQ.RES) {
      const el = $('res-' + r);
      const vis = list.includes(r) && LQ.resVisible(s, r);
      if (el.hidden === vis) el.hidden = !vis;
      if (!vis) continue;
      el.style.order = list.indexOf(r);
      el.querySelector('b').textContent = fmt(s.r[r]);
      el.querySelector('small').textContent = '/ ' + fmt(cp[r]);
      const rt = el.querySelector('em');
      rt.textContent = s.r[r] >= cp[r] - 0.01 && info.rates[r] > 0 ? 'Full' : fmtRate(info.rates[r]);
      rt.className = info.rates[r] < -0.005 ? 'neg' : '';
      el.querySelector('i').style.width = Math.min(100, (s.r[r] / cp[r]) * 100) + '%';
    }
    $('tap').hidden = view !== 'ship';
    $('tapval').textContent = '+' + fmt(LQ.tapValue(s));
    $('tap').classList.toggle('nudge', s.taps < 8 && !s.proj.bay);
    const bo = $('brownout');
    const warn = info.pf < 0.999 ? `Brownout: power-hungry machines are running at ${Math.round(info.pf * 100)}%. Build more power, or move drones to linemen.`
      : s.starving ? 'Food is short. Colonists work at half strength until there is enough to eat. Move people to farming, or build domes and fields.' : '';
    bo.hidden = !warn; if (warn && bo.textContent !== warn) bo.textContent = warn;

    const a = LQ.act(s);
    $('actline').textContent = a === 1 ? `${LQ.DECKS.filter((d) => s.proj[d.id]).length} of ${LQ.DECKS.length} decks restored` : a === 2 ? `${Object.keys(s.star.known).length} systems charted` : `${s.pop.toLocaleString('en-US')} of ${LQ.SLEEPERS.toLocaleString('en-US')} awake`;

    for (const li of document.querySelectorAll('#panel [data-r][data-v]')) {
      const r = li.dataset.r, v = +li.dataset.v;
      const have = s.r[r];
      const cls = v > cp[r] ? 'over' : have >= v ? 'ok' : 'short';
      if (li.className !== cls) li.className = cls;
      const bar = li.querySelector('i');
      if (bar) bar.style.width = Math.min(100, (have / v) * 100) + '%';
    }
    for (const b of document.querySelectorAll('#panel button[data-cost]')) {
      const can = !b.dataset.blocked && LQ.canAfford(s, JSON.parse(b.dataset.cost));
      if (b.disabled === can) { b.disabled = !can; const it = b.closest('.item'); if (it) it.classList.toggle('can', can); }
    }
    updateGoalBar();
    for (const e of document.querySelectorAll('#panel [data-eta]')) { const r = eta(JSON.parse(e.dataset.eta)); if (e.textContent !== r.text) { e.textContent = r.text; e.className = 'eta' + (r.bad ? ' bad' : r.ok ? ' ok' : ''); } }
    for (const e of document.querySelectorAll('#panel [data-end]')) e.textContent = fmtTime(+e.dataset.end - s.played);
    if (tab === 'crew' && $('dr-count')) {
      $('dr-count').textContent = s.drones; $('dr-cap').textContent = info.caps.drone;
      const idle = LQ.idle(s);
      $('dr-idle').textContent = (idle ? idle + ' idle' : 'all working') + (s.away ? ' · ' + s.away + ' away' : '');
      $('dr-idle').className = 'idle' + (idle ? ' hot' : '');
      $('dr-boot').style.width = (s.drones >= info.caps.drone ? 0 : s.boot * 100) + '%';
      for (const j of LQ.JOBS) { const o = $('job-' + j.id); if (o) o.textContent = fmt(s.jobs[j.id] || 0); }
      if ($('pop-count')) {
        $('pop-count').textContent = fmt(s.pop);
        const ip = LQ.idlePop(s);
        $('pop-idle').textContent = ip ? fmt(ip) + ' without a job' : 'everyone working';
        $('pop-idle').className = 'idle' + (ip ? ' hot' : '');
        $('pop-line').textContent = `homes for ${fmt(info.caps.house)} · morale ${Math.round(info.morale * 100)}% · ${LQ.SEASONS[s.season].name.toLowerCase()}, ${fmtTime(LQ.SEASON_LEN - s.seasonT)} left`;
      }
    }
    const idle = LQ.idle(s), ip = LQ.idlePop(s);
    setBadge('crew', idle + ip > 0 ? fmt(idle + ip) : '');
    setBadge('research', LQ.TECH.filter((t) => LQ.unlockedTech(s, t) && !s.tech[t.id] && LQ.canAfford(s, LQ.techCost(s, t))).length || '');
    const ready = s.traitOffer || s.event || LQ.PROJ.some((p) => LQ.projState(s, p) === 'open' && LQ.canAfford(s, LQ.projCost(s, p))) || (s.proj.archive && !s.path) || (s.sites.wreck && !s.wreck) || (s.proj.surveyLife && !s.worldName);
    setBadge('goals', ready ? '!' : '');
    setBadge('missions', s.star.missions.length || s.star.flights.length ? s.star.missions.length + s.star.flights.length : '');
    if (foldState) updateStrip();
    else { if (view === 'ship') updateSchematic(); if (view === 'colony') updateColonyText(); }
  }
  function setBadge(v, txt) {
    const b = document.querySelector(`#tabs [data-tab="${v}"] .badge`);
    if (b && b.textContent !== String(txt)) b.textContent = txt;
  }

  // ---------------------------------------------------------------- events from the simulation
  function handleEvents(evs, quiet) {
    for (const e of evs) {
      if (e.kind === 'probe') { if (!quiet) toast('Probe report: ' + LQ.sysName(s, e.sys) + ' scouted'); }
      else if (e.kind === 'mission') {
        const got = Object.entries(e.got).map(([r, v]) => '+' + fmt(v) + ' ' + rn(r)).join(', ');
        if (e.log) dialog({ title: LQ.SITE[e.site].name, body: `<p>The away team is back. ${esc(got)}.</p>${logHTML(e.log)}` + (e.site === 'wreck' ? '<p>The choice about the wreck is waiting in Goals.</p>' : '') });
        else if (!quiet) toast('Away team back: ' + got);
      } else if (e.kind === 'milestone') dialog({ title: LQ.P[e.id].name, body: `<p>${esc(LQ.P[e.id].story)}</p>` });
    }
  }
  function awayReport(r) {
    const lines = LQ.RES.filter((k) => LQ.resVisible(s, k) && Math.abs(r.gain[k]) >= 1)
      .map((k) => `<li><span>${LQ.RES_INFO[k].name}</span><b>${r.gain[k] > 0 ? '+' : '−'}${fmt(Math.abs(r.gain[k]))}</b></li>`).join('');
    const dr = r.drones ? `<li><span>Drones woken</span><b>+${r.drones}</b></li>` : '';
    const ev = r.events.filter((e) => e.kind !== 'milestone').length;
    if (!lines && !dr && !ev) return;
    dialog({ title: 'While you were away', body: `<p>The ship kept working for ${fmtTime(r.seconds)}${r.seconds >= offlineMax() ? ', the most it can catch up' : ''}.</p><ul class="gains">${lines}${dr}${ev ? `<li><span>Probes and teams back</span><b>${ev}</b></li>` : ''}</ul>` });
  }

  // ---------------------------------------------------------------- actions
  async function act(btn) {
    const d = btn.dataset.do, id = btn.dataset.id;
    if (d === 'complete') {
      const r = LQ.complete(s, id);
      if (r) {
        flash(id); sfx('complete'); save(); sig = ''; picSig = ''; info = LQ.tick(s, 0.0001);
        if (id === 'drive') autoView = true;
        if (id === 'landing') { autoView = true; }
        followAct();
        render();
        const body = `<p>${esc(r.story)}</p>${LQ.P[id] && LQ.P[id].unlocks ? `<p class="unl">Unlocked: ${esc(LQ.P[id].unlocks)}</p>` : ''}${r.logs.map(logHTML).join('')}`;
        await dialog({ title: (LQ.P[id] && LQ.P[id].deck ? r.name + ' restored' : r.name), body });
        if (r.nameWorld) await askName();
      }
    } else if (d === 'build') {
      const k = buyN === 1 ? (LQ.build(s, id) ? 1 : 0) : LQ.buildMany(s, id, buyN === 0 ? LQ.maxAfford(s, LQ.B[id]) : buyN);
      if (k) { sig = ''; pop(btn, '+' + k); sfx('build'); }
    }
    else if (d === 'opt') { opt[id] = id === 'notation' || id === 'pic' ? btn.dataset.n : btn.dataset.n === '1'; if (id === 'pic') applyFold(); saveOpt(); sig = ''; if (id === 'sound' && opt.sound) sfx('research'); }
    else if (d === 'logsec') { logSec = id; sig = ''; $('panel').scrollTop = 0; }
    else if (d === 'chal') { if (LQ.chooseChallenge(s, id || null)) { sig = ''; save(); toast(id ? LQ.CHAL[id].name + ' accepted' : 'No challenge this run'); } }
    else if (d === 'zoom') { setZoom(mapZoom * +btn.dataset.n); return; }
    else if (d === 'chorus') { if (LQ.buyChorus(s, id)) { sig = ''; save(); toast(LQ.CH[id].name + ' learned'); } }
    else if (d === 'auto') { s.autoOff = s.autoOff || {}; s.autoOff[id] = !s.autoOff[id]; sig = ''; }
    else if (d === 'sing') {
      const e = LQ.echoesEarned(s);
      const r = await dialog({ title: 'Sing to the Chorus?', body: `<p>Your worlds sing, and the song carries you to a new derelict. You earn <b>${e} echoes</b>. Your legacy points, legacy upgrades and the worlds' production bonus reset. Milestones, story logs, challenge rewards and echoes stay forever.</p>`, buttons: [{ label: 'Not yet', value: false }, { label: 'Sing', value: true, primary: true }] });
      if (r.value) { const out = LQ.sing(s, Date.now()); if (out) { s = out.state; seenDrones = s.drones; view = 'ship'; tab = 'log'; logSec = 'legacy'; autoView = true; sig = ''; picSig = ''; save(); dialog({ title: 'The first song', body: `<p>${esc(s.log[s.log.length - 1].text)}</p><p>You have ${s.legacy.echoes} echoes to spend under The Chorus.</p>` }); } }
    }
    else if (d === 'resmode') { resMode = id; sig = ''; }
    else if (d === 'buyn') { buyN = +btn.dataset.n; sig = ''; }
    else if (d === 'research') { if (LQ.research(s, id)) { sig = ''; sfx('research'); toast(LQ.T[id].name + ' learned'); } }
    else if (d === 'job') LQ.assign(s, id, +btn.dataset.n);
    else if (d === 'br') { resBr = id; sig = ''; $('panel').scrollTop = 0; }
    else if (d === 'install') { if (LQ.install(s, id)) { sig = ''; toast(LQ.MOD[id].name + ' installed'); } }
    else if (d === 'uninstall') {
      const r = await dialog({ title: 'Remove ' + LQ.MOD[id].name + '?', body: '<p>The slot opens up, but the module is scrapped. Installing it again costs the full price, and every install costs more than the last.</p>', buttons: [{ label: 'Keep it', value: false }, { label: 'Remove', value: true, primary: true }] });
      if (r.value && LQ.uninstall(s, id)) sig = '';
    }
    else if (d === 'law') { if (LQ.setLaw(s, btn.dataset.cat, id || null)) { sig = ''; toast(id ? LQ.LAW[id].name + ' passed' : 'Law repealed'); } }
    else if (d === 'trait') { if (LQ.chooseTrait(s, id)) { sig = ''; save(); toast(LQ.TRAIT[id].name); } }
    else if (d === 'event') { const r = LQ.answerEvent(s, +btn.dataset.n); if (r) { sig = ''; if (r.log) dialog({ title: r.e.title, body: `<p>${esc(r.o.text)}</p>${logHTML(r.log)}` }); else toast(r.o.text); } }
    else if (d === 'path') {
      const logs = LQ.choosePath(s, id, !!btn.dataset.second);
      if (logs) { sig = ''; await dialog({ title: LQ.PATHS[id].name + ' path', body: `<p>${esc(LQ.PATHS[id].style)} ${esc(LQ.PATHS[id].perks)}</p>${logs.map(logHTML).join('')}` }); }
    } else if (d === 'wreck') {
      if (!s.wreck) {
        s.wreck = id; sig = '';
        if (id === 'strip') { s.r.metal += 1500; s.r.alloy += 3000; LQ.addLog(s, 'The Lantern was stripped for parts. Ember did not object.'); }
        else LQ.addLog(s, 'The Lantern was left whole, a memorial in the red light. Its seed vault came with you.');
        toast(id === 'strip' ? 'The wreck is stripped' : 'The Lantern rests');
      }
    } else if (d === 'name') await askName();
    else if (d === 'launch') {
      const r = await dialog({ title: 'Launch the seed ark?', body: `<p>This starts a new run. The ship, resources, machines, drones and research reset. You keep ${LQ.legacyEarned(s)} legacy from this run, your story logs, and ${esc(s.worldName || 'this world')} adds +10% to all production forever.</p>`, buttons: [{ label: 'Not yet', value: false }, { label: 'Launch', value: true, primary: true }] });
      if (r.value) {
        const out = LQ.launch(s, Date.now());
        if (out) { s = out.state; seenDrones = 0; view = 'ship'; tab = 'goals'; autoView = true; sig = ''; picSig = ''; save(); dialog({ title: 'A new derelict', body: `<p>${esc(s.log[s.log.length - 1].text)}</p><p>You have ${s.legacy.points} legacy to spend in the Log tab.</p>` }); }
      }
    } else if (d === 'perk') { if (LQ.buyPerk(s, id)) { sig = ''; save(); toast('Legacy upgrade bought'); } }
    else if (d === 'claim') { if (LQ.claim(s, s.star.loc)) { sig = ''; picSig = ''; toast('System claimed'); } }
    else if (d === 'probe') { if (LQ.makeProbe(s)) sig = ''; }
    else if (d === 'launchprobe') { if (LQ.launchProbe(s, id)) { sig = ''; picSig = ''; } }
    else if (d === 'fold') { if (LQ.fold(s, id)) { sig = ''; picSig = ''; toast('Folded to ' + LQ.sysName(s, id)); } }
    else if (d === 'send') { if (LQ.sendTeam(s, id)) { sig = ''; picSig = ''; toast('Team away'); } }
    else if (d === 'copysave') {
      const code = btoa(unescape(encodeURIComponent(JSON.stringify(s))));
      try { await navigator.clipboard.writeText(code); toast('Save code copied'); }
      catch (e) { $('loadbox').hidden = false; $('savecode').value = code; $('savecode').select(); toast('Copy the code from the box'); }
    } else if (d === 'showload') { if (!$('loadbox')) { logSec = 'settings'; sig = ''; render(); } $('loadbox').hidden = false; $('savecode').value = ''; $('savecode').focus(); }
    else if (d === 'loadsave') {
      try {
        const o = fresh(JSON.parse(decodeURIComponent(escape(atob($('savecode').value.trim())))));
        if (!o) throw new Error('bad');
        s = o; s.saved = Date.now(); seenDrones = s.drones; save(); sig = ''; picSig = ''; autoView = true; followAct(); toast('Save loaded');
      } catch (e) { toast('That code did not work'); }
    } else if (d === 'reset') {
      const r = await dialog({ title: 'Start over?', body: '<p>This wipes everything, including legacy and story logs, and starts a brand new game. There is no undo.</p>', buttons: [{ label: 'Cancel', value: false }, { label: 'Start over', value: true, primary: true }] });
      if (r.value) { s = LQ.newGame(Date.now()); seenDrones = 0; save(); sig = ''; picSig = ''; view = 'ship'; tab = 'goals'; }
    }
    info = LQ.tick(s, 0.0001); render();
  }
  async function askName() {
    while (!s.worldName) {
      const r = await dialog({ title: 'Name the world', body: '<p>What will the sleepers call their new home?</p>', input: 'Ostara', buttons: [{ label: 'Name it', value: true, primary: true }] });
      LQ.nameWorld(s, r.text || 'Ostara');
    }
    sig = ''; picSig = ''; save(); render();
  }
  function followAct() {
    if (!autoView) return;
    view = s.proj.landing ? 'colony' : s.proj.drive ? 'stars' : 'ship';
  }

  // ---------------------------------------------------------------- loop
  function frame() {
    const now = Date.now();
    let dt = (now - last) / 1000; last = now;
    if (dt > 5) { const r = LQ.catchUp(s, dt, offlineMax()); info = LQ.tick(s, 0.0001); if (r) { handleEvents(r.events, true); if (dt > 60) awayReport(r); } }
    else if (dt > 0) { info = LQ.tick(s, dt); handleEvents(info.events); }
    if (dt <= 5) {
      const ev = LQ.maybeEvent(s);
      if (ev) { sig = ''; toast('Signal: ' + ev.title); sfx('signal'); if (!opt.calm && navigator.vibrate) try { navigator.vibrate(30); } catch (e) { /* not allowed */ } }
    }
    if (dt <= 5) { intros(); if (LQ.autoStep(s).length) sig = ''; }
    for (const d of LQ.checkDeeds(s)) { sig = ''; toast('Milestone: ' + d.name + ' · all production +1%'); sfx('milestone'); }
    if (s.drones > seenDrones) { if (seenDrones && s.drones <= 6) toast('A drone wakes up in its cradle'); seenDrones = s.drones; }
    render();
    if (now - lastSave > 8000) save();
  }

  // one-time explanations the first time a new system opens up
  const INTROS = [
    { id: 'dir', when: () => LQ.TECH.some((t) => t.excl && LQ.unlockedTech(s, t)), title: 'A choice of direction', body: 'Some research comes in pairs, and you can only follow one of each pair. Look for "Choose a direction" in Research. You can switch later, but it costs double.' },
    { id: 'mods', when: () => LQ.slots(s) > 0, title: 'A module slot opens', body: 'The restored foundry can mount a hull module. Modules are big, specific boosts, and there are far more modules than slots, so your loadout shapes how this run plays. Find them at the top of Build.' },
    { id: 'signal', when: () => !!s.event, title: 'A signal', body: 'Now and then something happens out here. Signals wait in Goals for about ten minutes, and each one asks you to choose.' },
    { id: 'refine', when: () => LQ.TECH.some((t) => t.repeat && LQ.unlockedTech(s, t)), title: 'Refinement', body: 'Refinement research never runs out. Each level makes everything 4% faster and costs more than the last.' },
    { id: 'laws', when: () => LQ.has(s, 'laws'), title: 'Laws for the colony', body: 'You can now pass one law in each area: work, food, growth, learning and signals. Each law has a cost as well as a benefit, and laws can only change every five minutes. Find them in Crew.' }
  ];
  function intros() {
    s.intro = s.intro || {};
    const due = INTROS.filter((x) => !s.intro[x.id] && x.when());
    if (!due.length) return;
    for (const x of due) s.intro[x.id] = 1;
    if (due.length === 1) dialog({ title: due[0].title, body: `<p>${esc(due[0].body)}</p>` });
    else dialog({ title: 'New things to try', body: due.map((x) => `<p><b>${esc(x.title)}.</b> ${esc(x.body)}</p>`).join('') });
  }
  function start(hotData) {
    const local = readLocal();
    const hot = fresh(hotData && hotData.r ? hotData : null);
    s = hot && (!local || hot.played >= local.played) ? hot : local || LQ.newGame(Date.now());
    seenDrones = s.drones;
    saveOpt(); buildSchematic(); buildResTiles();
    info = LQ.tick(s, 0.0001);
    followAct();
    const away = (Date.now() - (s.saved || Date.now())) / 1000;
    if (away > 10) { const r = LQ.catchUp(s, away, offlineMax()); info = LQ.tick(s, 0.0001); if (r) { handleEvents(r.events, true); if (away > 60) awayReport(r); } }
    last = Date.now();
    save(); render();

    document.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b && !b.disabled && !b.closest('#dlg')) {
        if (b.dataset.tab) setTab(b.dataset.tab);
        else if (b.dataset.view) setView(b.dataset.view);
        else if (b.dataset.do) act(b);
        return;
      }
      const nm = e.target.closest('#panel .item[title] .nm');
      if (nm) { toast(nm.closest('.item').getAttribute('title')); return; }
      const tn = e.target.closest('#panel [data-tech]');
      if (tn) { selTech = tn.dataset.tech; sig = ''; render(); return; }
      const g = e.target.closest('#pic-ship [data-deck]');
      if (g) { setTab('goals'); const row = document.querySelector(`[data-row="${g.dataset.deck}"]`); if (row) { row.scrollIntoView({ behavior: 'smooth', block: 'center' }); row.classList.add('ping'); setTimeout(() => row.classList.remove('ping'), 1400); } }
      const sy = e.target.closest('#pic-stars [data-sys]');
      if (sy) { setTab('missions'); const row = document.querySelector(`[data-sysrow="${sy.dataset.sys}"]`); if (row) { row.scrollIntoView({ behavior: 'smooth', block: 'center' }); row.classList.add('ping'); setTimeout(() => row.classList.remove('ping'), 1400); } }
    });
    $('picfold').addEventListener('click', () => setPic('hide'));
    $('picopen').addEventListener('click', () => setPic('show'));
    $('tap').addEventListener('click', () => {
      LQ.tap(s); info = LQ.tick(s, 0.0001); update();
      const f = document.createElement('span'); f.className = 'float'; f.textContent = '+' + fmt(LQ.tapValue(s));
      $('tap').appendChild(f); setTimeout(() => f.remove(), 700);
    });
    $('dlg-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') { const b = $('dlg-btns').querySelector('.pri'); if (b) b.click(); } });
    document.addEventListener('visibilitychange', () => { if (document.hidden) save(); else frame(); });
    addEventListener('pagehide', save);
    setInterval(frame, 250);
    window.claude?.hot?.snapshot?.(() => s);
  }

  window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});
}
