// The Long Quiet: page UI. Game rules live in core.js (window.LQ).
{
  const KEY = 'longquiet.save.v2';
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let s = null, view = 'ship', tab = 'goals', last = Date.now(), info = null, sig = '', picSig = '', lastSave = 0, seenDrones = 0, autoView = true;

  // ---------------------------------------------------------------- numbers
  function fmt(n) {
    if (!isFinite(n)) return '0';
    const a = Math.abs(n), sign = n < 0 ? '−' : '';
    if (a < 10) return sign + (Math.floor(a * 10) / 10).toFixed(1).replace(/\.0$/, '');
    if (a < 1000) return sign + Math.floor(a);
    if (a < 1e6) return sign + (Math.floor(a / 100) / 10).toFixed(1).replace(/\.0$/, '') + 'k';
    return sign + (Math.floor(a / 1e5) / 10).toFixed(1).replace(/\.0$/, '') + 'M';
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
  function toast(t) {
    const el = document.createElement('div');
    el.className = 'toast'; el.textContent = t;
    $('toasts').appendChild(el);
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
  function buildSchematic() {
    let pods = '';
    for (let row = 0; row < 3; row++) for (let col = 0; col < 9; col++) {
      pods += `<rect class="pod" x="${108 + col * 14.2}" y="${184 + row * 17}" width="9" height="12" rx="2" style="animation-delay:${((row * 9 + col) * 0.37) % 4}s"/>`;
    }
    let secs = '', labels = '';
    for (const d of LQ.DECKS) {
      const c = SEC[d.id];
      if (d.id !== 'spine') secs += `<g class="sec" id="sec-${d.id}" data-deck="${d.id}">${c.svg}</g>`;
      const tx = c.side === 'l' ? 92 : 248;
      labels += `<g class="lab" id="lab-${d.id}" data-deck="${d.id}"><line x1="${c.side === 'l' ? 95 : 245}" y1="${c.ly - 4}" x2="${c.lx}" y2="${c.lyy}"/><text x="${tx}" y="${c.ly}" text-anchor="${c.side === 'l' ? 'end' : 'start'}">${esc(d.name)}</text></g>`;
    }
    let drones = '';
    for (let i = 0; i < 16; i++) drones += `<circle class="dr" r="2.6" cx="${i % 2 ? 173 : 167}" cy="0" style="animation-duration:${7 + (i * 1.7) % 6}s;animation-delay:-${(i * 2.3) % 9}s"/>`;
    $('pic-ship').innerHTML = `
      <defs><pattern id="grid" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M10 0H0V10" fill="none" class="gridline"/></pattern></defs>
      <rect width="340" height="330" fill="url(#grid)"/>
      <ellipse id="shieldring" cx="170" cy="164" rx="112" ry="166" class="shieldring"/>
      <path class="hull" d="M170 2 L200 28 L238 60 L256 82 L256 150 L248 174 L250 278 L206 280 L200 324 L140 324 L134 280 L90 278 L92 174 L102 150 L102 62 L140 28 Z"/>
      <g id="sec-spine" class="sec spine" data-deck="spine"><line x1="170" y1="40" x2="170" y2="282"/><circle cx="170" cy="64" r="2.5"/><circle cx="170" cy="108" r="2.5"/><circle cx="170" cy="150" r="2.5"/><circle cx="170" cy="242" r="2.5"/></g>
      ${secs}<g id="pods">${pods}</g><g id="drones">${drones}</g>${labels}
      <text id="modline" class="maptxt" x="6" y="322"></text>`;
  }
  function updateSchematic() {
    const next = LQ.nextDeck(s);
    for (const d of LQ.DECKS) {
      const st = s.proj[d.id] ? 'on' : next === d ? 'next' : 'off';
      for (const el of [$('sec-' + d.id), $('lab-' + d.id)]) if (el && el.dataset.st !== st) { el.dataset.st = st; el.setAttribute('class', el.id.startsWith('sec') ? 'sec ' + (d.id === 'spine' ? 'spine ' : '') + st : 'lab ' + st); }
    }
    $('pods').setAttribute('class', s.proj.cryo ? 'on' : s.proj.life ? 'warm' : '');
    $('shieldring').setAttribute('class', 'shieldring' + (s.proj.shield ? ' on' : ''));
    const dr = $('drones').children;
    const home = Math.max(0, s.drones - s.away);
    for (let i = 0; i < dr.length; i++) dr[i].style.display = i < Math.min(16, home) ? '' : 'none';
    const mods = LQ.PROJ.filter((p) => p.act === 2 && !p.id.startsWith('survey'));
    $('modline').textContent = s.proj.drive ? `Modules ${mods.filter((p) => s.proj[p.id]).length} of ${mods.length}` : '';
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
    h += ring(142, 14, Math.min(14, (s.b.commons || 0) + (s.proj.charter ? 4 : 0) + (s.proj.city ? 4 : 0) + (s.proj.memorial ? 1 : 0)), (x, y, a, c) => `<rect class="cel ${c}" x="${x - 4}" y="${y - 4}" width="8" height="8" transform="rotate(45 ${x} ${y})"/>`, 'Town');
    h += ring(114, 20, Math.min(20, s.b.field || 0), (x, y, a, c) => `<rect class="cel ${c}" x="${x - 6}" y="${y - 3}" width="12" height="6" transform="rotate(${a * 180 / Math.PI + 90} ${x} ${y})"/>`, 'Fields');
    h += ring(86, 16, Math.min(16, svc), (x, y, a, c) => `<circle class="cel ${c}" cx="${x}" cy="${y}" r="5"/>`, 'Works');
    h += ring(56, 14, Math.min(14, Math.ceil(cp.house / 60)), (x, y, a, c) => `<rect class="cel ${c}" x="${x - 4}" y="${y - 4}" width="8" height="8" rx="1"/>`, 'Homes');
    h += `<circle class="pad ${s.proj.landing ? 'lit' : ''}" cx="${cx}" cy="${cy}" r="18"/><text class="padh" x="${cx}" y="${cy + 5}" text-anchor="middle">H</text>`;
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
  function costHTML(c, bar) {
    return '<ul class="cost">' + Object.keys(c).map((r) =>
      `<li data-r="${r}" data-v="${c[r]}">${bar ? '<i></i>' : ''}<span>${LQ.RES_INFO[r].name}</span><b>${fmt(c[r])}</b></li>`).join('') + '</ul>';
  }
  function eta(c) {
    let worst = 0;
    const cp = info.caps.res;
    for (const r in c) {
      const need = c[r] - s.r[r];
      if (need <= 0) continue;
      if (c[r] > cp[r]) return { text: 'Needs more ' + rn(r) + ' storage', bad: true };
      const rate = info.rates[r];
      if (rate <= 0.0001) return { text: 'No ' + rn(r) + ' coming in yet', bad: true };
      worst = Math.max(worst, need / rate);
    }
    return worst ? { text: 'Ready in ' + fmtTime(worst) } : { text: 'Ready', ok: true };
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
    if (def.house) bits.push('Homes for ' + def.house);
    if (def.morale) bits.push('Morale +' + Math.round(def.morale * 100) + '%');
    if (def.season) bits.push('changes with the seasons');
    return bits.join(' · ');
  }

  // ---------------------------------------------------------------- panels
  function projCard(p, big) {
    const c = LQ.projCost(s, p);
    const id = p.id;
    return `<article class="card ${big ? 'big' : ''}" data-proj="${id}">
      <p class="kicker">${p.deck ? 'Next deck' : p.act === 3 ? 'Colony' : p.act === 2 ? 'Ship and stars' : ''}</p>
      <h3>${esc(id === 'wave' ? 'Wake the next ' + LQ.nextWave(s) + ' sleepers' : p.name)}</h3>
      ${p.unlocks ? `<p class="unl">Unlocks ${esc(p.unlocks)}</p>` : ''}
      ${costHTML(c, big)}<p class="eta" data-eta='${costAttr(c)}'></p>
      <button class="act" data-do="complete" data-id="${id}" data-cost='${costAttr(c)}'>${p.deck ? 'Restore' : 'Complete'}</button></article>`;
  }

  function panelGoals() {
    const a = LQ.act(s);
    const actNames = ['', 'Act 1: the ship', 'Act 2: the stars', 'Act 3: the colony'];
    const inAct = LQ.PROJ.filter((p) => p.act === a);
    const nDone = inAct.filter((p) => s.proj[p.id]).length;
    let h = `<div class="acthead"><h2>${actNames[a]}</h2><p>${nDone} of ${inAct.length} ${a === 1 ? 'decks restored' : 'goals done'}${s.legacy.runs ? ` · run ${s.legacy.runs + 1}` : ''}</p><div class="meter"><i style="width:${(nDone / inAct.length) * 100}%"></i></div></div>`;
    if (!s.proj.bay) h += '<p class="hint">Tap Salvage to gather scrap. Ten scrap wakes the maintenance bay, and the bay lets you build machines that salvage for you.</p>';
    if (s.proj.archive && !s.path) h += pathCard(false);
    else if (s.path && s.legacy.perks.twin && !s.path2) h += pathCard(true);
    if (s.sites.wreck && !s.wreck) h += `<article class="card big"><p class="kicker">A choice</p><h3>The Lantern's wreck</h3>
      <p class="unl">Strip it for parts, which makes the shuttle hangar and lander bay 40% cheaper. Or leave it whole as a memorial, which gives the colony the Lantern's seed vault: food +25% and a little more morale.</p>
      <div class="row2"><button class="act" data-do="wreck" data-id="strip">Strip it for parts</button><button class="act" data-do="wreck" data-id="memorial">Leave it as a memorial</button></div></article>`;
    if (s.proj.surveyLife && !s.worldName) h += `<article class="card big"><p class="kicker">The new world</p><h3>Name the world</h3><p class="unl">Everyone who lands will call it by the name you choose.</p><button class="act" data-do="name">Name it</button></article>`;
    if (LQ.canLaunch(s)) h += `<article class="card big ark"><p class="kicker">Prestige</p><h3>Launch the seed ark</h3>
      <p class="unl">Start a new run with M-0 on a new derelict. You keep your legacy, story logs and this world's bonus. This run earns <b>${LQ.legacyEarned(s)}</b> legacy.</p>
      <button class="act" data-do="launch">Launch the seed ark</button></article>`;
    const nd = LQ.nextDeck(s);
    if (nd) h += LQ.projState(s, nd) === 'open' ? projCard(nd, true) : `<article class="card big"><p class="kicker">Next deck</p><h3>${esc(nd.name)}</h3><p class="warn">${esc(LQ.reqText(s, nd))}</p>${costHTML(LQ.projCost(s, nd), true)}</article>`;
    const open = LQ.PROJ.filter((p) => !p.deck && LQ.projState(s, p) === 'open');
    if (LQ.projState(s, LQ.WAVE_PROJ) === 'open') open.push(LQ.WAVE_PROJ);
    if (open.length) h += '<div class="grid">' + open.map((p) => projCard(p)).join('') + '</div>';
    const blocked = LQ.PROJ.filter((p) => !p.deck && LQ.projState(s, p) === 'blocked' && p.act <= a);
    if (LQ.done(s, 'wave1') && LQ.projState(s, LQ.WAVE_PROJ) === 'blocked') blocked.push(LQ.WAVE_PROJ);
    if (blocked.length) h += '<h4 class="sub">Waiting on something</h4><ul class="blocked">' + blocked.map((p) => `<li><b>${esc(p.id === 'wave' ? 'Wake the next ' + LQ.nextWave(s) : p.name)}</b><span>${esc(LQ.reqText(s, p))}</span></li>`).join('') + '</ul>';
    if (a === 1) {
      h += '<ol class="decklist">' + LQ.DECKS.map((d, i) => {
        const st = s.proj[d.id] ? 'on' : nd === d ? 'next' : 'off';
        return `<li class="${st}" data-row="${d.id}"><span class="n">${i + 1}</span><span class="nm">${esc(d.name)}</span><span class="st">${st === 'on' ? 'Restored' : st === 'next' ? 'Next' : 'Dark'}</span></li>`;
      }).join('') + '</ol>';
    } else {
      const doneP = LQ.PROJ.filter((p) => s.proj[p.id] && p.act >= 2);
      if (doneP.length) h += '<h4 class="sub">Done</h4><ul class="donelist">' + doneP.map((p) => `<li>${esc(p.name)}</li>`).join('') + '</ul>';
    }
    if (a < 2) h += `<article class="card locked"><p class="kicker">Act 2</p><h3>The stars</h3><p>Light the fold drive to move the ship. Then probes, away teams and outposts across the Drift, following a very old distress beacon.</p></article>`;
    if (a < 3) h += `<article class="card locked"><p class="kicker">Act 3</p><h3>The colony</h3><p>Find a world that can hold 4,096 sleepers. Wake them, land them and build a home.</p></article>`;
    return h;
  }
  function pathCard(second) {
    const opts = Object.entries(LQ.PATHS).filter(([k]) => k !== s.path);
    return `<article class="card big"><p class="kicker">${second ? 'Twin paths' : 'Ward asks'}</p><h3>${second ? 'Choose a second path' : 'What should the ship put first?'}</h3>
      <p class="unl">${second ? 'Your legacy lets you walk two paths this run.' : 'Your path shapes this run: its upgrades, how it plays and whose story you hear. A future run can choose differently.'}</p>
      <div class="paths">${opts.map(([k, p]) => `<div class="path"><h4>${esc(p.name)}</h4><p>${esc(p.style)}</p><p class="flav">${esc(p.perks)}</p><p class="flav">Story: ${esc(p.who)}</p>
      <button class="act" data-do="path" data-id="${k}" data-second="${second ? 1 : ''}">Choose ${esc(p.name)}</button></div>`).join('')}</div></article>`;
  }

  function panelBuild() {
    const groups = [['ship', 'Ship'], ['out', 'Outposts and modules'], ['colony', 'Colony']];
    const first = { ship: 'ship', stars: 'out', colony: 'colony' }[view];
    groups.sort((x, y) => (x[0] === first ? -1 : y[0] === first ? 1 : 0));
    let h = '';
    for (const [g, title] of groups) {
      const list = LQ.BUILD.filter((b) => b.group === g && LQ.unlockedBuild(s, b));
      if (!list.length) continue;
      h += `<h4 class="sub">${title}</h4><div class="grid">` + list.map((b) => {
        const c = LQ.buildCost(s, b);
        const maxed = b.max && (s.b[b.id] || 0) >= b.max;
        return `<article class="card"><header><h3>${esc(b.name)}</h3><span class="count">${s.b[b.id] || 0}</span></header>
          <p class="fx">${effectLine(b)}</p><p class="flav">${esc(b.text)}</p>${maxed ? '<p class="flav">Built as many as can help.</p>' : costHTML(c)}
          ${maxed ? '' : `<button class="act" data-do="build" data-id="${b.id}" data-cost='${costAttr(c)}'>Build</button>`}</article>`;
      }).join('') + '</div>';
    }
    return h || '<p class="empty">Restore the maintenance bay to start building.</p>';
  }

  function jobRows(kind, steps) {
    return '<div class="jobs">' + LQ.JOBS.filter((j) => j.kind === kind && LQ.unlockedJob(s, j)).map((j) => `
      <div class="job"><div class="jt"><h3>${esc(j.name)}</h3><p>${effectLine(j)}</p><p class="flav">${esc(j.text)}</p></div>
      <div class="stepper">${steps.map((n) => n < 0 ? `<button data-do="job" data-id="${j.id}" data-n="${n}" aria-label="${-n} fewer ${esc(j.name)}">${n === -1 ? '−' : '−' + -n}</button>` : '').join('')}
      <output id="job-${j.id}">${s.jobs[j.id] || 0}</output>
      ${steps.map((n) => n > 0 ? `<button data-do="job" data-id="${j.id}" data-n="${n}" aria-label="${n} more ${esc(j.name)}">${n === 1 ? '+' : '+' + n}</button>` : '').join('')}</div></div>`).join('') + '</div>';
  }
  function panelCrew() {
    let h = `<div class="dronehead"><div><b id="dr-count">${s.drones}</b> / <span id="dr-cap">${info.caps.drone}</span> drones</div>
      <div class="idle" id="dr-idle"></div><div class="boot"><span>Next drone</span><div class="meter"><i id="dr-boot"></i></div></div></div>
      <p class="hint">Each working drone draws ${LQ.DRONE_POWER} power/s. Idle drones and drones away on teams draw nothing.</p>`;
    h += jobRows('drone', s.drones >= 20 ? [-5, -1, 1, 5] : [-1, 1]);
    if (s.pop > 0) {
      h += `<h4 class="sub">Colonists</h4><div class="dronehead"><div><b id="pop-count">${fmt(s.pop)}</b> awake</div><div class="idle" id="pop-idle"></div>
        <div class="flav" id="pop-line"></div></div>
        <p class="hint">Each colonist eats ${0.08} food/s. Morale changes how hard everyone works. Winter halves what fields and farmers grow.</p>`;
      h += jobRows('pop', [-10, -1, 1, 10]);
    }
    return h;
  }

  function panelResearch() {
    const open = LQ.TECH.filter((t) => LQ.unlockedTech(s, t) && !s.tech[t.id]);
    let h = '';
    if (open.length) {
      for (const a of [3, 2, 1]) {
        const list = open.filter((t) => t.act === a);
        if (!list.length) continue;
        h += `<h4 class="sub">${['', 'Ship', 'Stars', 'Colony'][a]}</h4><div class="grid">` + list.map((t) => {
          const c = LQ.techCost(s, t);
          return `<article class="card ${t.key ? 'key' : ''} ${t.path ? 'pathc' : ''}">${t.path ? `<p class="kicker">${esc(LQ.PATHS[t.path].name)} path</p>` : t.key ? '<p class="kicker">Key research</p>' : ''}<h3>${esc(t.name)}</h3><p class="fx">${esc(t.text)}</p>${costHTML(c)}
            <button class="act" data-do="research" data-id="${t.id}" data-cost='${costAttr(c)}'>Research</button></article>`;
        }).join('') + '</div>';
      }
    } else h = '<p class="empty">Nothing to research right now. Restore more of the ship to find new ideas.</p>';
    const doneT = LQ.TECH.filter((t) => s.tech[t.id]);
    if (doneT.length) h += '<h4 class="sub">Known</h4><ul class="known">' + doneT.map((t) => `<li><b>${esc(t.name)}</b> ${esc(t.text)}</li>`).join('') + '</ul>';
    return h;
  }

  function panelMissions() {
    const loc = s.star.loc;
    const here = loc && LQ.SYS[loc];
    let h = `<article class="card big"><p class="kicker">The ship is at</p><h3>${esc(here ? LQ.sysName(s, loc) : 'the edge of the Drift')}</h3>
      <p class="unl">${esc(here ? LQ.SYS[loc].kind : 'Nothing here but the dark. Scout a system, then fold to it.')}</p>`;
    if (here && LQ.SYS[loc].type !== 'home' && LQ.SYS[loc].type !== 'white') {
      if (s.star.claimed[loc]) h += '<p class="fx">Claimed. Its outposts are in Build.</p>';
      else { const c = LQ.claimCost(s, loc); h += `<p class="flav">Claim it to build outposts here.</p>${costHTML(c)}<button class="act" data-do="claim" data-cost='${costAttr(c)}'>Claim ${esc(LQ.sysName(s, loc))}</button>`; }
    }
    h += '</article>';
    // away teams
    const sites = LQ.visibleSites(s).filter((x) => x.sys === loc);
    const out = s.star.missions;
    if (sites.length || out.length) {
      h += '<h4 class="sub">Away teams</h4><div class="grid">';
      for (const site of sites) {
        const ok = LQ.canSend(s, site.id);
        h += `<article class="card ${site.once ? 'key' : ''}">${site.once ? '<p class="kicker">Story</p>' : ''}<h3>${esc(site.name)}</h3>
          <p class="fx">${site.drones} drones · ${fmtTime(LQ.siteDur(s, site))}</p>
          <p class="flav">Brings back ${Object.entries(site.reward).map(([r, v]) => fmt(v) + ' ' + rn(r)).join(', ')}${site.log ? ', and a log' : ''}.</p>
          <button class="act" data-do="send" data-id="${site.id}" ${ok === true ? '' : 'disabled data-blocked="1"'}>${ok === true ? 'Send the team' : esc(ok)}</button></article>`;
      }
      h += '</div>';
      if (out.length) h += '<ul class="flights">' + out.map((m) => `<li><p><b>${esc(LQ.SITE[m.site].name)}</b> at ${esc(LQ.sysName(s, LQ.SITE[m.site].sys))}</p><span data-end="${m.end}"></span></li>`).join('') + '</ul>';
    }
    // probes
    if (s.proj.probebay) {
      h += `<h4 class="sub">Probes</h4><div class="probehead"><span><b>${s.star.probes}</b> ready</span>
        <button class="act small" data-do="probe" data-cost='${costAttr(LQ.PROBE_COST)}'>Build a probe · ${LQ.PROBE_COST.alloy} alloy, ${LQ.PROBE_COST.circuits} circuits</button></div>`;
      if (s.star.flights.length) h += '<ul class="flights">' + s.star.flights.map((f) => `<li><b>Probe to ${esc(LQ.sysName(s, f.sys))}</b><span data-end="${f.end}"></span></li>`).join('') + '</ul>';
    } else h += '<p class="hint">Build the probe bay to scout systems before you fold to them.</p>';
    // systems
    h += '<h4 class="sub">Systems</h4><ul class="systems">';
    for (const x of LQ.SYSTEMS) {
      if (!LQ.sysOpen(s, x.id)) continue;
      const known = s.star.known[x.id];
      const cf = LQ.canFold(s, x.id), cpb = LQ.canProbe(s, x.id);
      const fc = LQ.foldCost(s, x.id);
      h += `<li data-sysrow="${x.id}"><div><b>${esc(known ? LQ.sysName(s, x.id) : 'Unscouted system')}</b><span class="flav">Ring ${x.ring}${known ? ' · ' + esc(x.kind) : ''}${s.star.claimed[x.id] ? ' · claimed' : ''}${loc === x.id ? ' · ship is here' : ''}</span></div>
        <div class="sysbtns">${!known ? `<button class="act small" data-do="launchprobe" data-id="${x.id}" ${cpb === true ? '' : 'disabled data-blocked="1"'}>${cpb === true ? 'Send probe · ' + fmtTime(LQ.probeTime(s, x.id)) : esc(cpb)}</button>`
        : loc === x.id ? '' : `<button class="act small" data-do="fold" data-id="${x.id}" ${cf === true ? `data-cost='${costAttr(fc)}'` : 'disabled data-blocked="1"'}>${cf === true ? `Fold · ${fc.deut} deuterium, ${fmt(fc.power)} power` : esc(cf)}</button>`}</div></li>`;
    }
    return h + '</ul>';
  }

  function panelLog() {
    let h = '';
    const found = Object.keys(s.codex).filter((k) => LQ.LOGS[k]);
    h += `<h4 class="sub">Story logs · ${found.length} of ${Object.keys(LQ.LOGS).length} found</h4>`;
    h += found.length ? '<div class="codex">' + found.map((k) => { const l = LQ.LOGS[k]; return `<details><summary>${esc(l.title)}</summary>${logHTML(l)}</details>`; }).join('') + '</div>' : '<p class="empty">None yet. They turn up as you restore the ship.</p>';
    h += '<h4 class="sub">Ship log</h4><ol class="log">' + s.log.slice().reverse().slice(0, 40).map((l) => `<li><time>${fmtTime(l.t || 0)}</time><p>${esc(l.text)}</p></li>`).join('') + '</ol>';
    const lg = s.legacy;
    h += `<h4 class="sub">Legacy</h4><p class="hint"><b class="big">${lg.points}</b> legacy to spend · ${lg.runs || 0} seed arks launched · ${(lg.worlds || []).length} worlds founded${(lg.worlds || []).length ? ` (all production +${(lg.worlds.length * 5)}%)` : ''}</p>
      <p class="hint">Earn legacy by launching a seed ark once the colony has built the ark foundry. This run would earn ${LQ.legacyEarned(s)} so far.</p>
      <div class="grid">${LQ.PERKS.map((p) => { const lv = lg.perks[p.id] || 0, max = p.max || 1; return `<article class="card"><header><h3>${esc(p.name)}</h3><span class="count">${max > 1 ? lv + '/' + max : lv ? 'Owned' : ''}</span></header><p class="flav">${esc(p.text)}</p>
        ${lv < max ? `<button class="act" data-do="perk" data-id="${p.id}" ${lg.points >= p.cost ? '' : 'disabled data-blocked="1"'}>${p.cost} legacy</button>` : ''}</article>`; }).join('')}</div>`;
    if ((lg.worlds || []).length) h += '<ul class="known">' + lg.worlds.map((w) => `<li><b>${esc(w.name)}</b> · ${fmt(w.pop)} people · ${esc(LQ.PATHS[w.path] ? LQ.PATHS[w.path].name : '')} path</li>`).join('') + '</ul>';
    h += `<section class="settings"><h4 class="sub">Save</h4>
      <p class="hint">The game saves itself every few seconds in this browser. Keep a copy of the save code as a backup, or to move to another device.</p>
      <div class="row"><button data-do="copysave">Copy save code</button><button data-do="showload">Load a save code</button></div>
      <div id="loadbox" hidden><textarea id="savecode" rows="3" placeholder="Paste a save code"></textarea><button data-do="loadsave">Load it</button></div>
      <div class="row"><button class="danger" data-do="reset">Start over</button></div>
      <p class="hint">This run: ${fmtTime(s.played)} played · ${fmt(s.taps)} salvage taps${s.path ? ' · ' + esc(LQ.PATHS[s.path].name) + ' path' : ''}${s.path2 ? ' and ' + esc(LQ.PATHS[s.path2].name) : ''}</p></section>`;
    return h;
  }

  const PANELS = { goals: panelGoals, build: panelBuild, crew: panelCrew, research: panelResearch, missions: panelMissions, log: panelLog };
  function tabVisible(v) {
    return v === 'goals' || v === 'log' || (v === 'build' && s.proj.bay) || (v === 'crew' && s.proj.hangar) || (v === 'research' && s.proj.archive) || (v === 'missions' && s.proj.drive);
  }
  function viewVisible(v) { return v === 'ship' || (v === 'stars' && s.proj.drive) || (v === 'colony' && s.proj.landing); }
  function setTab(v) { if (!tabVisible(v)) return; tab = v; sig = ''; render(); }
  function setView(v) { if (!viewVisible(v)) return; view = v; autoView = false; sig = ''; picSig = ''; render(); }

  function structure() {
    const m = tab === 'missions' ? [s.star.loc, JSON.stringify(s.star.known), JSON.stringify(s.star.claimed), s.star.flights.length, s.star.missions.length, s.star.probes, s.drones - s.away, JSON.stringify(s.sites)] : [];
    return [tab, view, Object.keys(s.proj).length, JSON.stringify(s.b), Object.keys(s.tech).length, info.caps.drone, s.path, s.path2, s.wreck, s.worldName, s.legacy.points, s.pop > 0, s.wave,
      tab === 'log' ? s.log.length : 0, tab === 'goals' ? LQ.canLaunch(s) + '' + LQ.PROJ.map((p) => LQ.projState(s, p)[0]).join('') + LQ.projState(s, LQ.WAVE_PROJ) + Object.keys(s.sites).length : '', s.drones >= 20].concat(m).join('|');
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
      : view === 'colony' ? [JSON.stringify(s.b), Object.keys(s.proj).length, info.caps.house, s.worldName].join('|') : '';
    if (view !== 'ship' && ps !== picSig) { picSig = ps; (view === 'stars' ? buildStars : buildColony)(); }
    const k = structure();
    if (k !== sig) { sig = k; $('panel').innerHTML = PANELS[tab](); }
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
    $('tapval').textContent = '+' + fmt(LQ.tapValue(s)) + ' scrap';
    const bo = $('brownout');
    const warn = info.pf < 0.999 ? `Brownout: power-hungry machines are running at ${Math.round(info.pf * 100)}%. Build more power, or move drones to linemen.`
      : s.starving ? 'Food is short. Colonists work at half strength until there is enough to eat. Move people to farming, or build domes and fields.' : '';
    bo.hidden = !warn; if (warn && bo.textContent !== warn) bo.textContent = warn;

    const a = LQ.act(s);
    $('actline').textContent = a === 1 ? `Act 1 · ${LQ.DECKS.filter((d) => s.proj[d.id]).length} of ${LQ.DECKS.length} decks` : a === 2 ? 'Act 2 · the stars' : `Act 3 · ${s.pop.toLocaleString('en-US')} of ${LQ.SLEEPERS.toLocaleString('en-US')} awake`;

    for (const li of document.querySelectorAll('#panel .cost li')) {
      const r = li.dataset.r, v = +li.dataset.v;
      const have = s.r[r];
      const cls = v > cp[r] ? 'over' : have >= v ? 'ok' : 'short';
      if (li.className !== cls) li.className = cls;
      const bar = li.querySelector('i');
      if (bar) bar.style.width = Math.min(100, (have / v) * 100) + '%';
    }
    for (const b of document.querySelectorAll('#panel button[data-cost]')) b.disabled = !!b.dataset.blocked || !LQ.canAfford(s, JSON.parse(b.dataset.cost));
    for (const e of document.querySelectorAll('#panel [data-eta]')) { const r = eta(JSON.parse(e.dataset.eta)); if (e.textContent !== r.text) { e.textContent = r.text; e.className = 'eta' + (r.bad ? ' bad' : r.ok ? ' ok' : ''); } }
    for (const e of document.querySelectorAll('#panel [data-end]')) e.textContent = fmtTime(+e.dataset.end - s.played);
    if (tab === 'crew' && $('dr-count')) {
      $('dr-count').textContent = s.drones; $('dr-cap').textContent = info.caps.drone;
      const idle = LQ.idle(s);
      $('dr-idle').textContent = (idle ? idle + ' idle' : 'All working') + (s.away ? ' · ' + s.away + ' away on teams' : '');
      $('dr-idle').className = 'idle' + (idle ? ' hot' : '');
      $('dr-boot').style.width = (s.drones >= info.caps.drone ? 0 : s.boot * 100) + '%';
      for (const j of LQ.JOBS) { const o = $('job-' + j.id); if (o) o.textContent = fmt(s.jobs[j.id] || 0); }
      if ($('pop-count')) {
        $('pop-count').textContent = fmt(s.pop);
        const ip = LQ.idlePop(s);
        $('pop-idle').textContent = ip ? fmt(ip) + ' without a job' : 'Everyone has a job';
        $('pop-idle').className = 'idle' + (ip ? ' hot' : '');
        $('pop-line').textContent = `Homes for ${fmt(info.caps.house)} · morale ${Math.round(info.morale * 100)}% · ${LQ.SEASONS[s.season].name}, ${fmtTime(LQ.SEASON_LEN - s.seasonT)} left`;
      }
    }
    const idle = LQ.idle(s), ip = LQ.idlePop(s);
    setBadge('crew', idle + ip > 0 ? fmt(idle + ip) : '');
    setBadge('research', LQ.TECH.filter((t) => LQ.unlockedTech(s, t) && !s.tech[t.id] && LQ.canAfford(s, LQ.techCost(s, t))).length || '');
    const ready = LQ.PROJ.some((p) => LQ.projState(s, p) === 'open' && LQ.canAfford(s, LQ.projCost(s, p))) || (s.proj.archive && !s.path) || (s.sites.wreck && !s.wreck) || (s.proj.surveyLife && !s.worldName);
    setBadge('goals', ready ? '!' : '');
    setBadge('missions', s.star.missions.length || s.star.flights.length ? s.star.missions.length + s.star.flights.length : '');
    if (view === 'ship') updateSchematic();
    if (view === 'colony') updateColonyText();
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
        flash(id); save(); sig = ''; picSig = ''; info = LQ.tick(s, 0.0001);
        if (id === 'drive') autoView = true;
        if (id === 'landing') { autoView = true; }
        followAct();
        render();
        const body = `<p>${esc(r.story)}</p>${LQ.P[id] && LQ.P[id].unlocks ? `<p class="unl">Unlocked: ${esc(LQ.P[id].unlocks)}</p>` : ''}${r.logs.map(logHTML).join('')}`;
        await dialog({ title: (LQ.P[id] && LQ.P[id].deck ? r.name + ' restored' : r.name), body });
        if (r.nameWorld) await askName();
      }
    } else if (d === 'build') { if (LQ.build(s, id)) sig = ''; }
    else if (d === 'research') { if (LQ.research(s, id)) { sig = ''; toast(LQ.T[id].name + ' learned'); } }
    else if (d === 'job') LQ.assign(s, id, +btn.dataset.n);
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
      const r = await dialog({ title: 'Launch the seed ark?', body: `<p>This starts a new run. The ship, resources, machines, drones and research reset. You keep ${LQ.legacyEarned(s)} legacy from this run, your story logs, and ${esc(s.worldName || 'this world')} adds +5% to all production forever.</p>`, buttons: [{ label: 'Not yet', value: false }, { label: 'Launch', value: true, primary: true }] });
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
    } else if (d === 'showload') { $('loadbox').hidden = false; $('savecode').value = ''; $('savecode').focus(); }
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
    if (s.drones > seenDrones) { if (seenDrones && s.drones <= 6) toast('A drone wakes up in its cradle'); seenDrones = s.drones; }
    render();
    if (now - lastSave > 8000) save();
  }

  function start(hotData) {
    const local = readLocal();
    const hot = fresh(hotData && hotData.r ? hotData : null);
    s = hot && (!local || hot.played >= local.played) ? hot : local || LQ.newGame(Date.now());
    seenDrones = s.drones;
    buildSchematic(); buildResTiles();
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
      const g = e.target.closest('#pic-ship [data-deck]');
      if (g) { setTab('goals'); const row = document.querySelector(`[data-row="${g.dataset.deck}"]`); if (row) { row.scrollIntoView({ behavior: 'smooth', block: 'center' }); row.classList.add('ping'); setTimeout(() => row.classList.remove('ping'), 1400); } }
      const sy = e.target.closest('#pic-stars [data-sys]');
      if (sy) { setTab('missions'); const row = document.querySelector(`[data-sysrow="${sy.dataset.sys}"]`); if (row) { row.scrollIntoView({ behavior: 'smooth', block: 'center' }); row.classList.add('ping'); setTimeout(() => row.classList.remove('ping'), 1400); } }
    });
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
