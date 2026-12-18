/* Chess 2 — partita, interfaccia, menu. */
(() => {
  'use strict';
  const E = Engine, M = E.M, T = DATA, L = I18N, $ = id => document.getElementById(id), body = document.body;
  const P = () => L.pack(), U = () => L.pack().ui;
  const LAND = matchMedia('(max-height:500px) and (min-aspect-ratio:5/4)'), PHONE = matchMedia('(max-width:700px),(max-height:500px) and (min-aspect-ratio:5/4)'), TOUCH = matchMedia('(hover:none)'); // le stesse soglie di style.css
  const canvas = $('gl'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches, wait = ms => new Promise(r => setTimeout(r, ms));
  const ico = p => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
  const two = fill => `<svg viewBox="0 0 78 109" aria-hidden="true"><path fill="${fill}" d="${Meshes.twoPath(100)}"/><circle cx="30.500" cy="34" r="3.800" fill="#15134A"/><circle cx="8.500" cy="50.500" r="1.800" fill="#15134A"/></svg>`;
  const plural = (n, pair) => L.plural(n, pair);

  let gfx = null; try { gfx = createGfx(canvas); } catch (e) { console.error(e); }
  const au = createAudio();
  if (!gfx) { // senza WebGL2 resta la grafica del 600 d.C.: il gioco funziona lo stesso
    const no = () => {}; gfx = { render: no, update: no, fx: new Proxy({}, { get: () => no }), tileData: new Float32Array(768), TS: 12, COL: { gold: [1, .5, 0], red: [1, 0, 0] }, ARMY: [[1, 1, 1], [1, 0, 0]], project: () => null, ray: no, heightAt: () => 0, setScale: no, scale: 1, none: true };
  }
  const stage = createStage(canvas, gfx, au, calm), st = stage.st;

  // ---------- salvataggio ----------
  const KEY = 'chess2.v1', save = { trophies: {}, wins: 0, games: 0, sfx: true, music: true, level: 1, hero: 0, lesson: 0, match: null, net: null, lang: null };
  try { Object.assign(save, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* archivio non disponibile */ }
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* archivio non disponibile */ } };
  L.set(save.lang || L.detect()); T.sync();
  au.set('sfx', save.sfx); au.set('music', save.music);

  // ---------- IA in un worker ----------
  let worker = null, jobs = new Map(), jid = 0;
  const run = d => d.type === 'think' ? E.think(d.S, d.opts) : E.choosePatch(d.S, d.pair, d.chooser, d.ms);
  function startWorker() {
    try {
      const url = $('engine-src').dataset.url; // versione per il web: file separati, niente codice incorporato
      const src = url ? '' : $('engine-src').textContent + `\nconst run=${run.toString().replace(/\bE\./g, 'Engine.')};onmessage=e=>postMessage({id:e.data.id,r:run(e.data)});`;
      worker = new Worker(url || URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      worker.onmessage = e => { const f = jobs.get(e.data.id); jobs.delete(e.data.id); if (f) f(e.data.r); };
      worker.onerror = e => { console.warn('worker non disponibile', e.message); worker = null; for (const [, f] of jobs) f(null); jobs.clear(); };
    } catch (e) { worker = null; }
  }
  const ai = async (type, data) => { const job = { type, ...data }; const r = worker ? await new Promise(res => { const id = ++jid; jobs.set(id, res); worker.postMessage({ id, ...job }); }) : null; if (r !== null) return r; await wait(30); return run(job); };
  function stopAI() { if (jobs.size && worker) { worker.terminate(); jobs.clear(); startWorker(); } }
  startWorker();

  // ---------- partita ----------
  let X = null;
  const ui = { sel: -1, type: null, seq: [], opts: new Map(), hint: null, cursor: -1 };
  const me = () => X.S[E.TURN], human = () => X && X.human[me()], live = () => X && !X.busy && human();
  const view = () => X.mode === 'duo' ? (st.flip > 1 ? 1 : 0) : X.human[1] && !X.human[0] ? 1 : 0;
  const net = createNet(), isNet = () => X && X.mode === 'net';
  const round = S => Math.floor(S[E.PLY] / 2) + 1;
  const sideName = s => P().sideName(s);

  function newMatch(o) {
    drop();
    const S = o.S || E.newGame(...o.heroes);
    X = { mode: o.mode, heroes: o.heroes, human: o.human, level: o.level ?? 1, S, road: o.road || E.roadmap(), patches: o.patches || [], pxPly: o.pxPly ?? -1, log: o.log || [], evals: o.evals || [0], last: o.last || null, busy: true, mid: !!o.mid, g: o.g, ni: o.ni || 0, anim: true, over: false, resumed: !!o.resume,
      hist: [], stats: o.stats || { loads: 0, spent: [0, 0], spec: [0, 0], took: [[], []], pins: [0, 0], gambit: [0, 0] }, lesson: o.lesson, quipAt: 0, check: [] };
    stage.build(S, o.ents); st.flip = (o.mode === 'duo' ? S[E.TURN] : view()) ? Math.PI : 0; st.userYaw = st.userPitch = 0; st.userZoom = 1; st.sel = st.hov = -1; clearSel();
    return X;
  }
  function drop() { stopAI(); stage.abort(); X = null; could = new Set(); document.querySelectorAll('.bubble').forEach(b => b.remove()); $('floats').innerHTML = ''; $('banner').innerHTML = ''; body.classList.remove('cine'); floats.length = 0; }

  async function startMatch(o) {
    const x = newMatch(o); body.className = 'in-game' + (body.classList.contains('retro') ? ' retro' : '') + (o.mode === 'net' ? ' net' : '');
    closeAll(); stage.show('board'); au.mood('game'); au.tension(.12); hud(); hint('');
    if (!o.resume) { st.ents.forEach(e => (e.y = 14)); await stage.wait(.35); await stage.intro(); if (X !== x) return; banner({ text: U().ivoryTurn, bg: 'var(--ivory)', fg: 'var(--ink)', d: 1.1 }); }
    if (x.mode === 'ai') quip(0, true);
    turn();
  }

  async function turn() {
    const x = X; if (!x) return; x.anim = false; if (netOver()) return;
    if (x.mode === 'duo' && !x.mid && st.flip !== (me() ? Math.PI : 0)) { // in due sullo stesso schermo: la scacchiera gira verso chi deve muovere
      x.busy = true; await wait(260); if (X !== x) return;
      stage.turnTo(me() ? Math.PI : 0); au.play('hover'); paint(); hud();
      for (const t0 = performance.now(); stage.turning && !gfx.none && !body.classList.contains('retro') && performance.now() - t0 < 2500;) { await wait(40); if (X !== x) return; }
    }
    if (E.patchDue(x.S) && x.pxPly !== x.S[E.PLY]) { x.pxPly = x.S[E.PLY]; await patchEvent(); if (X !== x || x.over) return; }
    x.legal = E.genMoves(x.S); findCheck(); hud(); mood();
    if (!x.legal.length) { toast(U().noMovesPass, 'plain'); return commit(E.mv(M.PASS, 0)); }
    if (human()) {
      if (!x.mid && x.mode !== 'lesson' && x.mode !== 'net') { x.hist.push(snapshot()); if (x.hist.length > 60) x.hist.shift(); save.match = x.mode === 'demo' ? null : pack(x.hist[x.hist.length - 1]); store(); }
      x.busy = false; stage.hurry(1); refresh(); hud();
      if (x.check.length && x.mode !== 'lesson') { au.play('check'); say(U().kingThreatSay); } restHint(x);
      return;
    }
    x.busy = true; refresh();
    if (x.mode === 'net') { hint(U().netWait); const e = await net.at(x.g, x.ni); if (X !== x || x.over) return; wake(); return commit(e.m); }
    const L = x.mode === 'demo' ? { ms: 160, depth: 3, noise: 45 } : T.levels[x.level].opts, t0 = performance.now();
    const r = await ai('think', { S: x.S, opts: L }); if (X !== x) return;
    const least = x.mode === 'demo' ? 750 : 520; if (performance.now() - t0 < least) { await wait(least - (performance.now() - t0)); if (X !== x) return; }
    commit(r.move);
  }

  function book(x, S, m, D) { // registro, catture, statistiche: senza animazioni
    const side = S[E.TURN], ty = E.mType(m), cost = ty === M.MOVE || ty === M.PASS ? 0 : E.costOf(S, ty, side);
    x.log.push({ r: round(S), side, t: E.notation(S, m, P().notation), cont: x.mid });
    const lost = []; for (const sd of [0, 1]) for (let t = 1; t <= 6; t++) { let n = 0; for (let s = 0; s < 64; s++) { if (S[s] === (t | sd << 3)) n++; if (D[s] === (t | sd << 3)) n--; } if (n > 0) for (let i = 0; i < n; i++) lost.push([sd, t]); }
    const promoted = ty === M.MOVE && (S[E.mA(m)] & 7) === E.P && (D[E.mB(m)] & 7) !== E.P;
    for (const [sd, t] of lost) if (!(promoted && sd === side && t === E.P)) x.stats.took[1 - sd].push(t);
    if (cost) { x.stats.spent[side] += cost; x.stats.spec[side]++; }
    if (ty === M.PIN) x.stats.pins[side]++; if (ty === M.GAMBIT) x.stats.gambit[side]++;
    x.last = ty === M.MOVE || ty === M.EP || ty === M.SKEWER || ty === M.GAMBIT || ty === M.CASTLE || ty === M.GHOST ? [E.mA(m), E.mB(m)] : ty === M.RAZOR ? [E.mA(m), E.mC(m)] : ty === M.FORK ? [E.mB(m), E.mC(m)] : [E.mB(m) || E.mA(m)];
    return { cost, lost };
  }
  async function commit(m) {
    const x = X, S = x.S, side = S[E.TURN], ty = E.mType(m); x.busy = x.anim = true; stage.release(); clearSel(); hint('');
    if (x.mode === 'net' && ty !== M.PASS) { if (x.human[side]) net.play(x.g, x.ni, { m }); x.ni++; }
    const D = E.apply(S, m), { cost, lost } = book(x, S, m, D);
    if (body.classList.contains('retro')) stage.hurry(3);
    paint(); hud(); await stage.play(S, m, D).catch(e => console.error('animazione interrotta', e)); /* poi sync rimette a posto la scena */ if (X !== x || x.over) return;
    x.S = D; stage.sync(D); x.mid = ty === M.PIN; say(`${sideName(side)}: ${x.log[x.log.length - 1].t}`);
    if (!x.mid) x.evals.push(E.evaluate(D) * (D[E.TURN] ? -1 : 1));
    tempoPops(S, D, cost, side); award(S, m, D, side, lost);
    if (x.mode === 'lesson') return lessonCheck(m, S, D);
    if (D[E.WIN] >= 0) return finish();
    if (x.mode === 'ai' && !x.human[side]) { if (lost.some(l => l[0] !== side)) quip(1); else if (E.inCheck(D, 1 - side)) quip(3); } else if (x.mode === 'ai' && lost.some(l => l[0] !== side && l[1] >= E.R)) quip(2);
    const prey = lost.filter(l => l[0] !== side).length; if (prey > (ty === M.FORK || ty === M.SKEWER ? 2 : 1)) banner({ text: prey >= 3 ? U().tripleCap : U().doubleCap, bg: 'var(--sun)', fg: 'var(--ink)', d: .95 });
    turn();
  }

  function tempoPops(S, D, cost, side) {
    hud(); if (X.mode === 'demo') return;
    for (const s of [0, 1]) { const gain = D[E.T + s] - S[E.T + s] + (s === side ? cost : 0); if (gain > 0) { au.play('tempo', gain); const pl = $(s === view() ? 'plate-bot' : 'plate-top'); pl.querySelectorAll('.pips i').forEach((p, i) => { if (i < D[E.T + s] && i >= D[E.T + s] - gain) { p.classList.add('new'); p.style.animationDelay = `${(i - D[E.T + s] + gain) * 70}ms`; setTimeout(() => { p.classList.remove('new'); p.style.animationDelay = ''; }, 420 + gain * 70); } }); } }
    const t = D[E.TURN]; if (t !== side) { const n = E.income(D, t); if (n) float(E.CENTER.find(s => D[s] && D[s] !== E.WALL && D[s] >> 3 === t) ?? 27, `+${n}`); }
  }
  function findCheck() {
    const S = X.S, side = S[E.TURN], k = S[E.KP + side]; X.check = [];
    if (k >= 0 && E.inCheck(S, side)) for (let s = 0; s < 64; s++) if (S[s] && S[s] !== E.WALL && S[s] >> 3 !== side && !S[E.PIN + s]) E.eachTarget(S, s, 1 - side, t => { if (t === k) X.check.push(s); });
  }
  function mood() {
    const S = X.S, gone = 78 - E.material(S, 0) - E.material(S, 1), k = v => E.inCheck(S, v) ? .3 : 0;
    au.tension(X.mode === 'demo' ? 0 : .14 + gone / 78 * .62 + k(0) + k(1) + Math.min(.15, S[E.PLY] / 400));
  }

  // ---------- caricare il salvataggio ----------
  const snapshot = () => ({ S: X.S.slice(), ents: stage.remember(), log: X.log.slice(), patches: X.patches.slice(), pxPly: X.pxPly, evals: X.evals.slice(), last: X.last, stats: JSON.parse(JSON.stringify(X.stats)) });
  const pack = h => ({ ...h, S: [...h.S], mode: X.mode, heroes: X.heroes, human: X.human, level: X.level, road: X.road });
  function undo() {
    if (!X || X.mode === 'lesson' || X.mode === 'demo' || X.mode === 'net') return; const x = X; if (x.busy && human()) return;
    const fresh = !x.busy && human() && !x.mid; let h = x.hist.pop(); if (fresh) h = x.hist.pop() || h; if (!h) return;
    const loads = x.stats.loads + 1; stopAI(); stage.abort();
    X = { ...x, S: h.S, log: h.log, patches: h.patches, pxPly: h.pxPly, evals: h.evals, last: h.last, stats: { ...h.stats, loads }, busy: true, mid: false }; clearSel(); stage.build(X.S, h.ents);
    au.play('warp'); st.flash = .5; st.flashCol = [.7, .8, 1]; toast(U().undoToast, 'plain'); turn();
  }
  function resume() { const m = save.match; if (!m) return; startMatch({ ...m, S: Int16Array.from(m.S), resume: true }); }

  // ---------- selezione ----------
  const paths = type => X.legal.filter(m => E.mType(m) === type).flatMap(m => E.clicks(X.S, m).map(c => ({ m, c })));
  function clearSel() { stage.putBack(); ui.sel = -1; ui.type = null; ui.seq = []; ui.hint = null; refresh(); }
  function refresh() {
    ui.opts.clear();
    if (live()) {
      const S = X.S, side = me(), add = (s, m, fin) => { let o = ui.opts.get(s); if (!o) ui.opts.set(s, o = { ms: new Set(), fin }); o.ms.add(m); };
      if (ui.type !== null) { const k = ui.seq.length; for (const p of paths(ui.type)) if (p.c.length > k && ui.seq.every((s, i) => p.c[i] === s)) add(p.c[k], p.m, p.c.length === k + 1); }
      else if (ui.sel >= 0) for (const m of X.legal) if (E.mType(m) === M.MOVE && E.mA(m) === ui.sel) add(E.mB(m), m, true);
      for (const [s, o] of ui.opts) { o.cap = !!S[s]; if (o.fin) { const m = [...o.ms][0], D = E.apply(S, m); o.risk = D[E.WIN] < 0 && (D[E.TURN] !== side ? E.inCheck(D, side) : false); } }
    }
    paint();
  }
  const C = { sun: [1, .5, .03], red: [.85, .05, .02], last: [1, .55, .12], blue: [.35, .5, 1], ivory: [1, .9, .7], green: [.1, .75, .35] };
  function paint() { // evidenzia le caselle: 1 punto, 2 cattura, 3 speciale, 4 ultima mossa, 5 pericolo, 6 anteprima
    const h = st.hl, c = st.hlCol; h.fill(0); if (!X) return paintRetro();
    if (X.last) for (const s of X.last) { h[s] = 4; c[s] = C.last; }
    if (X.check && X.check.length && human()) { for (const s of X.check) { h[s] = 6; c[s] = C.red; } h[X.S[E.KP + me()]] = 5; c[X.S[E.KP + me()]] = C.red; }
    if (ui.hint) for (const s of ui.hint) { h[s] = 6; c[s] = C.green; }
    for (const [s, o] of ui.opts) { h[s] = ui.type !== null ? 3 : o.cap ? 2 : 1; c[s] = o.risk ? C.red : ui.type !== null ? C.sun : o.cap ? C.red : C.sun; }
    if (ui.type === M.WALL && ui.seq.length) for (const s of ui.opts.keys()) { // quasi tutta la metà è valida: risaltano solo i punti che schiacciano qualcuno
      const foe = [-1, 0, 1].some(i => { const q = X.S[s + i]; return q && q !== E.WALL && q >> 3 !== me() && (q & 7) !== E.K; }); h[s] = foe ? 6 : 1; c[s] = foe ? C.red : C.sun;
    }
    for (const s of ui.seq) { h[s] = 6; c[s] = C.sun; }
    const v = st.hov;
    if (live() && v >= 0) {
      if (ui.type === M.WALL && ui.opts.has(v) && ui.seq.length) for (const i of [-1, 0, 1]) { h[v + i] = 3; c[v + i] = C.red; }
      else if (ui.type === M.FIRE && ui.opts.has(v) && ui.seq.length) { for (const m of ui.opts.get(v).ms) for (const s of E.fireLine(X.S, ui.seq[0], E.mD(m))) { h[s] = 3; c[s] = C.red; } }
      else if (ui.sel < 0 && ui.type === null && X.S[v] && X.S[v] !== E.WALL && X.S[v] >> 3 !== me() && !X.S[E.PIN + v]) E.eachTarget(X.S, v, 1 - me(), s => { h[s] = 6; c[s] = C.red; });
    }
    st.sel = ui.sel; paintRetro();
  }
  function click(s) {
    if (!X) return; if (X.busy) { if (X.mode !== 'demo') stage.hurry(3.2); return; } if (!human()) return;
    if (s < 0) { if (ui.sel >= 0 || ui.type !== null) { au.play('back'); clearSel(); hud(); hint(''); } return; }
    const o = ui.opts.get(s), S = X.S, own = S[s] && S[s] !== E.WALL && S[s] >> 3 === me();
    if (o) {
      if (!o.fin) { ui.seq.push(s); ui.sel = ui.seq[0]; au.play('pick'); refresh(); hud(); return stepHint(); }
      const ms = [...o.ms]; if (ms.length > 1) return choosePromo(ms); return commit(ms[0]);
    }
    if (own && s !== ui.sel) {
      ui.type = null; ui.seq = []; ui.sel = s; refresh(); hud(); au.play('pick');
      if (S[E.PIN + s]) { hint(U().pinnedHint, true); au.play('deny'); } else describe(s); return;
    }
    if (ui.sel >= 0 || ui.type !== null) { au.play('back'); clearSel(); hud(); hint(''); }
  }
  function describe(s) {
    const S = X.S, t = S[s] & 7, types = t === E.K ? [M.CASTLE, E.ULT_OF[X.heroes[me()]]] : [0, M.EP, M.FORK, M.PIN, M.SKEWER, M.GAMBIT].filter((_, i) => i === t);
    let anyOk = false;
    const parts = types.map(ty => { const sp = T.specials[ty], ok = paths(ty).some(p => p.c[0] === s); if (ok) anyOk = true; return ok ? TOUCH.matches ? U().availTouch(sp.name) : U().availKey(sp.name, slots().indexOf(ty) + 1) : `${sp.name}: <em>${whyNot(ty, s)}</em>`; });
    hint(parts.join('. ')); if (!ui.opts.size && !anyOk) au.play('deny');
  }
  const slots = () => [M.EP, M.FORK, M.PIN, M.SKEWER, M.GAMBIT, M.CASTLE, E.ULT_OF[X.heroes[X.mode === 'duo' ? me() : view()]]];
  function whyNot(ty, s) {
    const S = X.S, side = X.mode === 'duo' ? me() : view(), miss = E.costOf(S, ty, side) - S[E.T + side];
    if (T.specials[ty].ult && S[E.USED + side]) return U().whyUsed(plural(roundsLeft(), P().turnWord));
    if (miss > 0) return U().whyMiss(miss);
    return s === undefined || ty === M.CASTLE ? U().whyNoTargetNow : U().whyNoTargetHere;
  }
  const roundsLeft = () => Math.ceil((E.PATCH_EVERY * 2 - X.S[E.PLY] % (E.PATCH_EVERY * 2)) / 2);
  function ability(ty) {
    if (!X) return; if (!live()) { au.play('deny'); return; }
    if (ui.type === ty) { au.play('back'); clearSel(); hud(); return hint(''); }
    const ps = paths(ty), sp = T.specials[ty]; if (!ps.length) { au.play('deny'); return hint(`<b>${sp.name}</b>: ${whyNot(ty)}. <em>${sp.how}</em>`); }
    const from = new Set(ps.map(p => p.c[0])); ui.type = ty; ui.seq = []; au.play('arm');
    if (from.has(ui.sel)) ui.seq = [ui.sel]; else if (from.size === 1) ui.seq = [...from]; ui.sel = ui.seq.length ? ui.seq[0] : -1; refresh(); hud(); stepHint();
  }
  function stepHint() { const sp = T.specials[ui.type]; hint(`<b>${sp.name}.</b> ${sp.steps[ui.seq.length]}. <em>${sp.how}</em>`); }
  function choosePromo(ms) {
    const g = { [E.Q]: '♛', [E.N]: '♞', [E.R]: '♜', [E.B]: '♝' }, u = U();
    modal(`<div class="paper" role="dialog" aria-label="${u.promoAria}"><h1 class="loud">${u.promoTitle}</h1><p>${u.promoBody}</p><div class="promo">${ms.map(m => `<button data-m="${m}"><span>${g[E.mD(m)]}&#xFE0E;</span>${T.pieceName[E.mD(m)]}</button>`).join('')}</div></div>`, r => r.querySelectorAll('[data-m]').forEach(b => (b.onclick = () => { closeModal(); commit(+b.dataset.m); })), () => { closeModal(); clearSel(); });
  }
  async function askHint() {
    if (!live() || X.mode === 'lesson' || X.mode === 'net') return; const x = X, p = x.S[E.PLY]; hint(U().thinking);
    const r = await ai('think', { S: x.S, opts: { ms: 1200, depth: 14 } }); if (X !== x || x.S[E.PLY] !== p || !live()) return;
    const ty = E.mType(r.move); clearSel(); ui.hint = E.clicks(x.S, r.move)[0].slice(); paint(); hint(U().hintSuggest(E.notation(x.S, r.move, P().notation), T.specials[ty]?.name));
  }

  // ---------- HUD ----------
  const HICO = [T.specials[M.RAZOR].icon, T.specials[M.WALL].icon, T.specials[M.FIRE].icon, T.specials[M.GHOST].icon];
  const GL = ['', '♟', '♞', '♝', '♜', '♛', '♚'];
  const put = (el, html) => { if (el.was !== html) { el.was = html; el.innerHTML = html; } }; // si riscrive solo quel che cambia: un tocco a metà non va perso e le animazioni non ripartono
  let could = new Set(); // mosse speciali già disponibili al turno scorso: solo le nuove si fanno notare
  function plate(el, s) {
    const S = X.S, h = T.heroes[X.heroes[s]], t = S[E.T + s], mine = S[E.TURN] === s, cost = ui.type !== null && mine ? E.costOf(S, ui.type, s) : 0, inc = E.income(S, s);
    const who = X.mode === 'duo' ? sideName(s) : X.mode === 'net' ? netWho(s) : X.human[s] ? P().you : T.levels[X.level].name, diff = E.material(S, s) - E.material(S, 1 - s);
    el.className = `plate s${s}${mine && X.mode !== 'demo' ? ' turn' : ''}${X.mode === 'net' && net.s && (X.human[s] ? net.s.offline : !net.s.offline && !net.s.on[s]) ? ' off' : ''}`; el.style.setProperty('--c', s ? 'var(--red)' : 'var(--ivory)');
    if (!el.firstChild) el.innerHTML = `<div class="em"></div><h2></h2><div class="pips">${'<i></i>'.repeat(10)}<b></b></div><div class="took"></div>`;
    const [em, h2, pips, took] = el.children, eaten = [...X.stats.took[s]].sort((a, b) => b - a).map(q => GL[q] + '\uFE0E').join('');
    put(em, ico(HICO[X.heroes[s]])); put(h2, `${h.name}<span>${who}</span>`); pips.title = U().pipsTitle(t, inc); put(pips.lastChild, `+${inc}`);
    for (let i = 0; i < 10; i++) { const c = pips.children[i].classList; c.toggle('on', i < t - cost); c.toggle('cost', i < t && i >= t - cost); }
    put(took, eaten || diff > 0 ? eaten + (diff > 0 ? `<b>+${diff}</b>` : '') : `<small>${who}</small>`); el.title = `${h.passive[0]}: ${h.passive[1]}`;
  }
  function hud() {
    if (!X || X.mode === 'demo') return;
    const v = view(), S = X.S, side = X.mode === 'duo' ? me() : v, u = U(); plate($('plate-bot'), v); plate($('plate-top'), 1 - v);
    const bar = $('bar'), now = new Set(); if (!bar.firstChild) bar.innerHTML = slots().map((_, i) => `<button class="slot off"><span class="ky">${i + 1}</span><span class="co"></span><span class="ic"></span><span class="nm"></span></button>`).join('');
    slots().forEach((ty, i) => {
      const sp = T.specials[ty], can = !!(live() && paths(ty).length), sel = ui.type === ty, b = bar.children[i], cost = E.costOf(S, ty, side), c = b.classList; if (can) now.add(ty);
      b.dataset.ty = ty; b.setAttribute('aria-pressed', sel); b.setAttribute('aria-label', u.slotAria(sp.name, sp.piece, cost, can ? u.availReady : whyNot(ty)));
      put(b.children[1], String(cost)); put(b.children[2], ico(sp.icon)); put(b.children[3], sp.name);
      c.toggle('ult', !!sp.ult); c.toggle('sel', sel); c.toggle('ready', can && !sel); c.toggle('off', !can && !sel);
      if (can && !calm && X.mode !== 'duo' && !could.has(ty)) b.children[2].animate([{ transform: 'scale(.5) rotate(-24deg)' }, { transform: 'scale(1.28) rotate(6deg)', offset: .55 }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.3,.8,.4,1)' });
    });
    if (live()) could = now;
    const n = S[E.PLY] % 12 === 0 && X.pxPly === S[E.PLY] || S[E.PLY] < 12 ? X.patches.length : Math.floor(S[E.PLY] / 12), pair = X.road[n], left = roundsLeft(), leftTxt = plural(left, P().turnWord);
    put($('patchbox'), `<button class="more" aria-label="Patch, ${P().ariaLog}"></button>` + (pair ? `<h2>Patch 2.${n + 1}<b>${u.patchIn(leftTxt)}</b></h2><div class="cand">${pair.map(i => `<div><b>${T.patches[i].name}</b>${T.patches[i].text}</div>`).join('')}</div><p>${pickerText(S)}</p>` : `<h2>${u.eolTitle}<b>${left}</b></h2><p>${u.eolBody(leftTxt)}</p>`)
      + (X.patches.length ? `<ul class="active-px${X.patches.length > 3 ? ' many' : ''}">${X.patches.length > 3 ? `<li class="rest">+${X.patches.length - 2}</li>` : ''}${X.patches.map(i => `<li title="${T.patches[i].text}">${T.patches[i].name}</li>`).join('')}</ul>` : ''));
    const rows = []; for (const l of X.log) { if (l.px !== undefined) { rows.push({ px: l }); continue; } let r = rows[rows.length - 1]; if (!r || r.px || r.n !== l.r || (l.side === 0 && r.c[0] && !l.cont && r.c[1])) rows.push(r = { n: l.r, c: ['', ''] }); r.c[l.side] += (r.c[l.side] ? ' ' : '') + l.t; }
    const lg = $('log'), had = lg.was; put(lg, rows.map(r => r.px ? `<li class="upd">Patch ${r.px.v}: ${T.patches[r.px.px].name}</li>` : `<li><span>${r.n}</span><span>${r.c[0]}</span><span>${r.c[1]}</span></li>`).join('')); if (lg.was !== had) lg.scrollTop = 1e6;
    const ub = $('tools').querySelector('[data-a=undo]'); if (ub) ub.disabled = X.mode === 'lesson' || X.hist.length < (live() && !X.mid ? 2 : 1); body.classList.toggle('lesson', X.mode === 'lesson');
  }
  /* dove la colonna laterale non ci sta, patch e mosse si aprono toccando il riquadro delle patch */
  function info() {
    const u = U(), S = X.S, n = S[E.PLY] < 12 ? X.patches.length : Math.floor(S[E.PLY] / 12), pair = X.road[n], left = plural(roundsLeft(), P().turnWord), cards = l => `<div class="cards">${l.map(i => `<div><b>${T.patches[i].name}</b>${T.patches[i].text}</div>`).join('')}</div>`, log = $('log').innerHTML;
    sheet(`<h1 class="loud">${pair ? `Patch 2.${n + 1}` : u.eolTitle}</h1><p class="lead">${pair ? `${cap(u.patchIn(left))}. ${pickerText(S)}` : u.eolBody(left)}</p>${pair ? cards(pair) : ''}
      ${X.patches.length ? `<h2>${u.patchesOn}</h2>${cards(X.patches)}` : ''}${log ? `<h2>${P().ariaLog}</h2><ol class="mlog">${log}</ol>` : ''}<div class="foot"><button class="btn ink" data-a="close">${u.closeBtn}</button></div>`, 'info');
  }
  function pickerText(S) {
    const c = E.patchChooser(S), even = E.material(S, 0) === E.material(S, 1);
    return U().pickerText(even, X.mode === 'duo', X.human[c], c, T.heroes[X.heroes[c]].name);
  }
  function restHint(x) { // il suggerimento di inizio turno
    if (x.check.length && x.mode !== 'lesson') hint(U().kingThreat, true);
    else if (!x.mid) hint(x.mode === 'duo' ? U().duoMove(x.heroes[0] === x.heroes[1], T.heroes[x.heroes[me()]].short, sideName(me())) : round(x.S) === 1 && (x.mode === 'ai' || x.mode === 'net') ? U().firstTurnHint : '');
  }
  function hint(h, warn) { const el = $('hint'); el.classList.toggle('gone', !h); if (!h) return; el.innerHTML = h; el.classList.toggle('warn', !!warn); }
  const say = t => { $('live').textContent = t; };
  const floats = [];
  function float(sq, text, cls = '') { if (!gfx || gfx.none) return; const el = document.createElement('span'); el.textContent = text; el.className = cls; $('floats').append(el); const [x, z] = stage.pos(sq); floats.push({ el, x, z, t: 0 }); }
  function stepFloats(dt) { for (let i = floats.length - 1; i >= 0; i--) { const f = floats[i]; f.t += dt / 1.2; const p = gfx.project(f.x, 1.1 + f.t * .9, f.z); if (f.t >= 1 || !p) { f.el.remove(); floats.splice(i, 1); continue; } f.el.style.transform = `translate(${p[0]}px,${p[1]}px) translate(-50%,-50%) scale(${Math.min(1, f.t * 6)})`; f.el.style.opacity = f.t > .7 ? (1 - f.t) / .3 : 1; } }
  function banner({ text, sub, icon, bg, fg, d = 1.1 }) { if (X && X.mode === 'demo') return; $('banner').innerHTML = `<div class="bn loud" style="--d:${d}s;${bg ? `--bg:${bg};` : ''}${fg ? `--fg:${fg}` : ''}">${icon ? ico(icon) : ''}<span>${text}${sub ? `<small>${sub}</small>` : ''}</span></div>`; const el = $('banner').firstChild, fs = parseFloat(getComputedStyle(el).fontSize), w = el.lastChild.offsetWidth + (icon ? fs * 1.04 : 0), most = innerWidth * .86; if (w > most) el.style.fontSize = `${(fs * most / w).toFixed(1)}px`; setTimeout(() => { if (calm) $('banner').innerHTML = ''; }, d * 1000); }
  function toast(html, cls = '', ms = 3000) { const el = document.createElement('div'); el.className = 'toast ' + cls; el.innerHTML = html; $('toasts').append(el); setTimeout(() => leave(el), ms); }
  const leave = el => { el.classList.add('bye'); setTimeout(() => el.remove(), calm ? 0 : 220); };
  function quip(k, force) { const x = X; if (!x || x.mode !== 'ai' || (!force && (x.S[E.PLY] - x.quipAt < 7 || Math.random() < .45))) return; x.quipAt = x.S[E.PLY]; const p = $('plate-top'); p.querySelector('.bubble')?.remove(); const b = document.createElement('div'); b.className = 'bubble'; b.textContent = T.quips[x.heroes[1 - view()]][k]; p.append(b); setTimeout(() => leave(b), 3800); }
  stage.onEvent = (n, d) => { if (n === 'cine') body.classList.toggle('cine', d && X && X.mode !== 'demo'); if (!X || X.mode === 'demo') return; if (n === 'special') { const sp = T.specials[d.type]; banner({ text: sp.name, icon: sp.icon, bg: d.side ? 'var(--red)' : 'var(--ivory)', fg: d.side ? 'var(--ivory)' : 'var(--ink)', d: 1.15 }); } if (n === 'promote') banner({ text: U().promoTitle, bg: 'var(--sun)', fg: 'var(--ink)', d: 1 }); };

  // ---------- patch ----------
  async function patchEvent() {
    const x = X, n = x.S[E.PLY] / 12, pair = x.road[n - 1], v = `2.${n}`, u = U();
    if (!pair) { if (x.mode !== 'demo') toast(u.ultsReady, 'plain'); return; }
    const who = E.patchChooser(x.S); let pickd;
    const apply = i => { x.S = E.applyPatch(x.S, i); st.S = x.S; x.patches.push(i); x.log.push({ px: i, v }); gfx.fx.wave(0, 0, 1.6); stage.kick(.25); st.flash = .35; st.flashCol = [1, .75, .3]; };
    if (x.mode === 'demo') { apply(pair[0]); return; }
    au.play('patch'); au.duck(.45); hud();
    const mine = x.human[who], even = E.material(x.S, 0) === E.material(x.S, 1);
    const lead = u.patchLead(even, x.mode === 'duo', mine, who, T.heroes[x.heroes[who]].name);
    const card = (i, tag) => `<${tag} class="px" data-i="${i}"><b class="loud">${T.patches[i].name}</b><span>${T.patches[i].text}</span><em>${T.patches[i].note}</em></${tag}>`;
    const root = modal(`<div class="px-wrap" role="dialog" aria-label="Patch ${v}"><h1 class="loud">Patch ${v}</h1><p>${lead}</p><div class="px-cards">${pair.map(i => card(i, mine ? 'button' : 'div')).join('')}</div></div>`);
    if (x.mode === 'net' && !mine) { pickd = (await net.at(x.g, x.ni)).px; wake(); }
    else if (mine) pickd = await new Promise(r => root.querySelectorAll('.px').forEach(b => (b.onclick = () => r(+b.dataset.i))));
    else { const t0 = performance.now(); pickd = await ai('patch', { S: x.S, pair, chooser: who, ms: 250 }); if (performance.now() - t0 < 1500) await wait(1500 - (performance.now() - t0)); }
    if (X !== x || x.over) return; au.play('click'); if (x.mode === 'net') { if (mine) net.play(x.g, x.ni, { px: pickd }); x.ni++; }
    root.querySelectorAll('.px').forEach(b => b.classList.add(+b.dataset.i === pickd ? 'won' : 'lost'));
    if (mine) await wait(650); else await Promise.race([wait(3200), new Promise(r => { root.onclick = r; root.style.cursor = 'pointer'; })]);
    if (X !== x || x.over) return; closeModal(); au.duck(1); apply(pickd); hud();
  }

  // ---------- trofei ----------
  function trophy(id) { if (save.trophies[id]) return; save.trophies[id] = 1; store(); const t = T.trophies.find(q => q[0] === id); au.play('trophy'); toast(`${two('#15134A').replace('<svg', '<svg width="22" height="30"')}<span>${U().trophyPrefix(t[1])}<small>${t[2]}</small></span>`, '', 4200); }
  function award(S, m, D, side, lost) {
    if (X.mode !== 'ai' || !X.human[side]) return; const ty = E.mType(m), q = lost.filter(l => l[0] !== side);
    if (ty === M.FORK) { trophy('fork'); if (q.some(l => l[1] === E.Q)) trophy('forkRoyal'); } if (ty === M.SKEWER) trophy('skewer'); if (ty === M.EP && q.some(l => l[1] === E.Q)) trophy('ep');
    if (ty === M.FIRE && q.length >= 3) trophy('fire2'); if (ty === M.WALL && q.length) trophy('wall'); if (X.stats.pins[side] >= 3) trophy('pin'); if (st.ents.some(e => e.side === side && e.kills >= 4)) trophy('rings');
  }

  // ---------- fine ----------
  function finish() {
    const x = X, w = x.S[E.WIN], v = view(), duo = x.mode === 'duo', far = x.mode === 'net', quit = far && net.s?.end?.why === 'quit'; x.busy = x.over = true; if (!far) save.match = null; refresh(); hud(); hint('');
    if (x.mode === 'demo') { setTimeout(() => { if (X === x) demo(); }, 1200); return; }
    const won = w === v, t = round(x.S); if (!far || !x.resumed) save.games++; if (x.mode === 'ai') { if (won) { save.wins++; trophy('win'); if (t < 15) trophy('fast'); if (x.stats.gambit[v]) trophy('gambit'); if (x.stats.took[1 - v].includes(E.Q)) trophy('noqueen'); if (x.level === 3) trophy('hard'); } else if (w < 2) trophy('lose'); } store();
    if (w < 2) { if (duo || won) { au.play('win'); gfx.fx.confetti(200); } else au.play('lose'); } au.mood('menu'); au.tension(0);
    const u = U(), title = w === 2 ? u.drawTitle : duo ? u.duoWinTitle(w) : won ? u.winTitle : u.loseTitle, H = T.heroes[x.heroes[w === 2 ? 0 : w]];
    const sub = w === 2 ? (x.S[E.ARMY] + x.S[E.ARMY + 1] < 2 ? u.drawKings : u.drawQuiet) : quit ? (won ? u.netQuitWin : u.netQuitLose) : duo ? u.duoWinSub(H.name) : won ? u.winSub(T.heroes[x.heroes[1 - w]].name) : u.loseSub(H.name);
    const best = [...st.ents].sort((a, b) => b.kills - a.kills)[0], ev = x.evals.map(q => Math.max(-1, Math.min(1, q / 1100))); if (w < 2) ev.push(w ? -1 : 1);
    const W = 400, hgt = 92, pts = ev.map((q, i) => `${(i / Math.max(1, ev.length - 1) * W).toFixed(1)},${(hgt / 2 - q * hgt / 2).toFixed(1)}`).join(' '), sep = ` ${P().and} `;
    modal(`<div class="paper end ${w === 2 ? '' : duo || won ? 'w' : 'l'}" role="dialog" aria-label="${title}"><button class="grab" aria-expanded="true" aria-label="${u.peek}"></button><div><h1 class="loud">${title}</h1><p class="lead">${sub}</p></div>
      <div><svg class="graph" viewBox="0 0 ${W} ${hgt}" preserveAspectRatio="none" role="img" aria-label="${u.graphAria}"><polygon fill="#15134A" points="0,0 ${W},0 ${W},${hgt} 0,${hgt}" opacity=".0"/><polygon fill="#C3C9F7" points="0,${hgt} ${pts} ${W},${hgt}"/><line x1="0" x2="${W}" y1="${hgt / 2}" y2="${hgt / 2}" stroke="#15134A" stroke-width="1" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/></svg><p style="font-size:13px;margin-top:6px" class="jj">${u.graphLegend}</p></div>
      <dl class="facts"><div class="wide"><dt>${u.mvpLabel}</dt><dd>${best && best.kills ? u.mvpVal(T.pieceName[best.type], E.sqName(best.origin), plural(best.kills, P().captureWord)) : u.nobody}</dd></div><div><dt>${u.turnsLabel}</dt><dd>${t}</dd></div><div><dt>${u.specialsLabel}</dt><dd>${duo ? x.stats.spec.join(sep) : x.stats.spec[v]}</dd></div><div><dt>${u.tempoSpentLabel}</dt><dd>${duo ? x.stats.spent.join(sep) : x.stats.spent[v]}</dd></div>${x.stats.loads ? `<div><dt>${u.loadsLabel}</dt><dd>${x.stats.loads}</dd></div>` : ''}</dl>
      <div class="foot"><button class="btn ink" data-a="again">${u.rematch}</button><div class="less">${far ? '' : `<button class="btn line" data-a="pick">${u.changeKing}</button>`}${duo || w === 2 ? '' : `<button class="btn line" data-a="tell">${u.netShare}</button>`}<button class="btn line" data-a="menu">${u.menuBtn}</button></div></div>${far ? '<p class="netmsg" role="status"></p>' : ''}</div>`,
      r => { pull(r, () => low(r), true); r.querySelector('.grab').onclick = () => low(r); const tell = r.querySelector('[data-a=tell]'); if (tell) tell.onclick = () => brag(tell, U()[won ? 'bragWin' : 'bragLose'](T.heroes[x.heroes[1 - v]].name, plural(t, P().turnWord))); if (far) { r.querySelector('[data-a=again]').onclick = () => { au.play('click'); net.again().catch(() => toast(U().netErr.net, 'plain')); }; r.querySelector('[data-a=menu]').onclick = netLeave; return netAgain(); } r.querySelector('[data-a=again]').onclick = () => startMatch({ mode: x.mode, heroes: x.heroes, human: x.human, level: x.level }); r.querySelector('[data-a=pick]').onclick = () => select(x.mode); r.querySelector('[data-a=menu]').onclick = menu; r.querySelector('[data-a=again]').focus({ preventScroll: true }); });
    $('modal').classList.add('side-end');
  }

  async function brag(b, text) { // racconta la partita: col pannello di condivisione del telefono, o negli appunti
    au.play('click'); const url = 'https://luis.al/chess2/'; if (navigator.share) return navigator.share({ text, url }).catch(() => {});
    try { await navigator.clipboard.writeText(`${text} ${url}`); b.textContent = U().netCopied; } catch (e) { /* senza permesso per gli appunti resta tutto com'è */ }
  }
  function low(r) { // abbassa il resoconto per guardare la posizione finale, e lo rialza
    const p = r.querySelector('.paper'), h = p.offsetHeight, on = p.classList.toggle('low'); r.querySelector('.grab').setAttribute('aria-expanded', !on); if (on) stage.unfocus(); const d = p.offsetHeight - h; au.play(on ? 'back' : 'click');
    if (!calm && PHONE.matches) p.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.2,.85,.25,1)' });
  }

  // ---------- lezioni ----------
  function renderLessonCard(i, done = false) {
    const Ls = T.lessons[i], u = U();
    let el = $('lesson'); if (!el) { el = document.createElement('section'); el.id = 'lesson'; $('hud').append(el); }
    el.className = done ? 'ok' : ''; el.hidden = false;
    const end = i + 1 >= T.lessons.length;
    el.innerHTML = `<h2 class="loud">${Ls.title}</h2><p>${Ls.text}</p><p class="go">${done ? u.praise[i % 4] + (end ? u.praiseEnd : '') : Ls.goal}</p><div class="row">${done ? `<button class="btn ink" data-a="next">${end ? u.playMatch : u.nextLesson}</button>` : `<button class="btn alt" data-a="out">${u.exitBtn}</button><small>${u.lessonOf(i + 1, T.lessons.length)}</small>`}</div>`;
    const out = el.querySelector('[data-a=out]'); if (out) out.onclick = menu;
    const nx = el.querySelector('[data-a=next]'); if (nx) nx.onclick = () => end ? select('ai') : lesson(i + 1);
    return el;
  }
  function lesson(i) {
    const Ls = T.lessons[i], S = E.fromText(Ls.board, { h0: Ls.h0 || 0, h1: Ls.h1 ?? 3, t0: Ls.t0 || 0 }); S[E.PLY] = 2; closeAll();
    newMatch({ mode: 'lesson', heroes: [S[E.HERO], S[E.HERO + 1]], human: [true, true], S, lesson: i }); X.pxPly = 2; body.className = 'in-game lesson' + (body.classList.contains('retro') ? ' retro' : ''); stage.show('lesson'); au.mood('game'); au.tension(.1);
    renderLessonCard(i, false); turn();
  }
  function lessonCheck(m, S, D) {
    const x = X, Ls = T.lessons[x.lesson], u = U();
    if (Ls.ok(m, S, D)) {
      save.lesson = Math.max(save.lesson, x.lesson + 1); store(); au.play('promo'); gfx.fx.confetti(60); const end = x.lesson + 1 >= T.lessons.length; if (end) trophy('school');
      const el = renderLessonCard(x.lesson, true); hud(); el.querySelector('[data-a=next]')?.focus({ preventScroll: true }); return;
    }
    if (Ls.partial && Ls.partial(m, S, D)) { x.S = D; return turn(); }
    au.play('deny'); hint(u.wrongTry1, true); setTimeout(() => { if (X === x) { lesson(x.lesson); hint(U().wrongTry2); } }, 1100);
  }

  // ---------- schermate ----------
  const leaving = new Map(), isOpen = id => !$(id).hidden && !leaving.has(id);
  const show = (id, html) => { leaving.get(id)?.(); const el = $(id); el.innerHTML = html; el.hidden = false; return el; };
  function hide(id) { // chi guarda vede la finestra andarsene; per il gioco è già chiusa
    const el = $(id); if (!isOpen(id)) return; const end = () => { clearTimeout(t); leaving.delete(id); el.hidden = true; el.innerHTML = ''; el.className = 'screen'; el.removeAttribute('style'); }, t = setTimeout(end, calm ? 0 : 260);
    el.classList.add('bye'); leaving.set(id, end); el.onclick = null; el.style.cursor = '';
  }
  let openSheet = null, sheetBack = null;
  const closeSheet = () => { hide('sheet'); openSheet = sheetBack = null; };
  const dismiss = () => { const b = sheetBack; au.play('back'); if (b) b(); else closeSheet(); }; // chiude, o torna alla finestra da cui si era partiti
  let modalEsc = null;
  function closeModal() { hide('modal'); modalEsc = null; }
  function modal(html, wire, esc) { closeModal(); const r = show('modal', html); if (esc) pull(r, esc); r.onclick = e => { if (e.target === r && modalEsc) modalEsc(); }; modalEsc = esc || null; if (wire) wire(r); const f = r.querySelector('button:not(.grab)'); if (f && !calm) setTimeout(() => f.isConnected && f.focus({ preventScroll: true }), 60); return r; }
  /* sul telefono le finestre si trascinano giù col dito; keep: invece di chiudersi si abbassano */
  let pulling = false;
  function pull(root, done, keep) {
    const p = root.querySelector('.paper'); if (!p || !TOUCH.matches) return; let y0 = 0, x0 = 0, t0 = 0, dy = 0, on = null;
    p.addEventListener('touchstart', e => { const t = e.touches[0]; y0 = t.clientY; x0 = t.clientX; t0 = performance.now(); dy = 0; on = e.touches.length > 1 || LAND.matches || e.target.closest('input') ? false : null; }, { passive: true });
    p.addEventListener('touchmove', e => {
      if (on === false) return; const t = e.touches[0], y = t.clientY - y0, x = t.clientX - x0, up = keep && p.classList.contains('low');
      if (on === null) { if (Math.hypot(x, y) < 8) return; on = Math.abs(y) > Math.abs(x) && (up ? y < 0 : y > 0 && p.scrollTop <= 0); if (!on) return; y0 = t.clientY; p.style.transition = 'none'; pulling = true; }
      e.preventDefault(); dy = t.clientY - y0; const s = up ? Math.min(0, Math.max(-40, dy)) : Math.max(0, dy); p.style.transform = `translateY(${s}px)`; if (!keep) root.style.setProperty('--veil', Math.max(0, 1 - s / p.offsetHeight));
    }, { passive: false });
    const end = () => { if (on !== true) return; on = null; pulling = false; const far = Math.abs(dy) > 90 || Math.abs(dy) / Math.max(1, performance.now() - t0) > .5 && Math.abs(dy) > 24;
      p.style.transition = ''; if (far) { if (keep) p.style.transform = ''; done(); } else { p.style.transform = ''; root.style.removeProperty('--veil'); } };
    p.addEventListener('touchend', end); p.addEventListener('touchcancel', () => { dy = 0; end(); });
  }
  function closeAll() { closeSheet(); closeModal(); hide('select'); const l = $('lesson'); if (l) l.hidden = true; }

  // ---------- lingua ----------
  function applyLang() {
    const p = P();
    document.documentElement.lang = L.get();
    document.querySelector('meta[name="description"]')?.setAttribute('content', p.metaDesc);
    $('gl').setAttribute('aria-label', p.ariaBoard);
    $('tools').setAttribute('aria-label', p.ariaTools);
    $('log').setAttribute('aria-label', p.ariaLog);
    $('bar').setAttribute('aria-label', p.ariaSpecials);
    $('lang-bar').setAttribute('aria-label', p.ariaLang);
    $('tagline').textContent = p.tagline;
    renderLangBar();
  }
  function renderLangBar() {
    const cur = L.get();
    $('lang-bar').innerHTML = L.LANGS.map(q => `<button data-lang="${q.code}" aria-pressed="${q.code === cur}" title="${q.name}">${q.label}</button>`).join('');
    $('lang-bar').querySelectorAll('button').forEach(b => { b.onclick = () => { au.init(); au.play('click'); setLang(b.dataset.lang); }; b.onmouseenter = () => au.play('hover'); });
  }
  function setLang(code) {
    save.lang = L.set(code); store(); T.sync(); applyLang(); tools();
    if (body.classList.contains('in-menu')) renderMenuNav();
    if (X && X.mode !== 'demo') { hud(); paintRetro(); if (live() && ui.type === null && X.check) restHint(X); }
    if (X && X.mode === 'lesson') { const el = $('lesson'); if (el && !el.hidden) renderLessonCard(X.lesson, el.classList.contains('ok')); }
    if (openSheet === 'pause') pause(); else if (openSheet === 'notes') notes(sheetBack); else if (openSheet === 'trophies') trophies(); else if (openSheet === 'school') school(); else if (openSheet === 'friend') friend();
  }

  function renderMenuNav() {
    const u = U();
    const items = [save.net ? ['back', u.netBack, u.netRoom(save.net.code)] : null, save.match ? ['resume', u.menuResume, u.menuTurn(Math.floor(save.match.S[E.PLY] / 2) + 1)] : null, ['ai', u.menuPlay, ''], ['duo', u.menuDuo, u.menuDuoSub], ['friend', u.menuFriend, u.menuFriendSub], ['school', u.menuSchool, save.lesson >= T.lessons.length ? u.menuDone : u.ofCount(save.lesson, T.lessons.length)], ['notes', u.menuNotes, u.menuNotesSub], ['trophies', u.menuTrophies, u.ofCount(Object.keys(save.trophies).length, T.trophies.length)]].filter(Boolean);
    $('menu-nav').innerHTML = items.map(([a, t, s]) => `<button data-a="${a}">${t}${s ? `<small>${s}</small>` : ''}</button>`).join('');
    const go = { resume, friend: () => friend(), back: netBack, ai: () => select('ai'), duo: () => select('duo'), school, notes: () => notes(), trophies }; $('menu-nav').querySelectorAll('button').forEach(b => { b.onclick = () => { au.init(); au.play('click'); go[b.dataset.a](); }; b.onmouseenter = () => au.play('hover'); });
  }
  function menu() {
    net.close(); closeAll(); body.className = 'in-menu'; stage.show('menu'); au.mood('menu'); au.tension(0); au.duck(1);
    renderMenuNav(); demo();
  }
  function demo() { const r = () => Math.floor(Math.random() * 4); const x = newMatch({ mode: 'demo', heroes: [r(), r()], human: [false, false], level: 0 }); st.ents.forEach(e => (e.y = 14)); stage.intro().then(() => { if (X === x) turn(); }); }

  const pickS = { foe: -1, side: 0 };
  // il segno della scelta scivola dal vecchio pulsante al nuovo, invece di saltare
  const marks = root => new Map([...root.querySelectorAll('.seg[data-g]')].map(g => [g.dataset.g, g.querySelector('[aria-pressed=true]')?.getBoundingClientRect()]));
  function glide(root, was) {
    if (calm) return;
    root.querySelectorAll('.seg[data-g]').forEach(g => {
      const a = was.get(g.dataset.g), el = g.querySelector('[aria-pressed=true]'); if (!a || !a.width || !el) return; const b = el.getBoundingClientRect();
      if (Math.abs(a.left - b.left) + Math.abs(a.top - b.top) < 2) return;
      el.animate([{ transform: `translate(${a.left - b.left}px,${a.top - b.top}px) scaleX(${a.width / b.width})` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.3,.9,.3,1)', pseudoElement: '::before' });
    });
  }
  // sugli schermi larghi i nomi stanno ai piedi dei Re e li seguono
  function followKings() {
    if (stage.shot !== 'select' || !isOpen('select')) return; const box = $('select').querySelector('.hpick'); if (!box) return;
    const wide = innerWidth > 700 && innerHeight > 560 && !gfx.none, foot = box.parentNode.getBoundingClientRect().top; box.classList.toggle('float', wide); st.panel = box.parentNode.offsetHeight / innerHeight; // la scena si alza quando il pannello cresce
    [...box.children].forEach((b, h) => { const c = wide && gfx.project(...stage.kingSpot(h)), f = c && gfx.project(...stage.kingSpot(h, true)), p = f && [c[0], f[1]]; b.style.left = p ? p[0].toFixed(1) + 'px' : ''; b.style.top = p ? Math.min(p[1] + 10 - foot, -b.offsetHeight - 10).toFixed(1) + 'px' : ''; });
  }
  /* sul telefono: quanti pixel per lato occupa l'interfaccia; la camera inquadra quel che resta */
  function room() {
    if (!PHONE.matches || gfx.none) { st.room = null; return; }
    const W = innerWidth, H = innerHeight, land = LAND.matches, box = q => document.querySelector(q)?.getBoundingClientRect(), m = { l: 0, t: 0, r: 0, b: 0 }, end = box('#modal.side-end:not(.bye) .paper');
    if (stage.shot === 'menu') { const c = box('#logo'); if (land) { m.l = W * .46; m.t = 50; m.b = 12; } else { m.t = box('#lang-bar').bottom + 18; m.b = H - c.top + 14; $('menu').style.setProperty('--cut', `${Math.round(c.top - 46)}px`); } }
    else if (stage.shot === 'select') { const h = box('#select header'), f = box('.sel-foot'); if (!h || !f) return; m.t = h.bottom - 4; if (land) { m.r = W - f.left + 20; m.b = 18; } else m.b = H - f.top + 16; }
    else if (end) { if (land) { m.l = end.right; m.t = 56; m.b = 8; } else { m.t = 56; m.b = H - end.top; } }
    else if (stage.shot === 'lesson') { const c = box('#lesson'); if (land) { m.l = c.right; m.r = W - box('#bar').left; m.t = m.b = 6; } else { m.t = c.bottom + 6; m.b = H - box('#bar').top + 52; } }
    else { const p = box('#plate-top'); if (land) { m.l = p.right; m.r = W - box('#bar').left; m.t = m.b = 6; } else { m.t = Math.max(p.bottom, box('.active-px')?.bottom || 0) + 8; m.b = H - box('#plate-bot').top + (H < 620 ? 36 : 48); } }
    st.room = m;
  }
  function select(mode, info) { // host e join: partita a distanza; info descrive la stanza in cui si entra
    net.close(); closeAll(); drop(); body.className = 'in-select'; stage.show('select'); st.heroPick = save.hero; st.S = null; let who = 0; const heroes = [save.hero, mode === 'duo' ? (save.hero + 1) % 4 : pickS.foe];
    const up = () => { $('select').querySelector('.sel-foot').scrollTop = 0; };
    leaving.get('select')?.(); $('select').innerHTML = ''; $('select').className = 'screen in';
    const draw = () => {
      const h = mode === 'duo' ? heroes[who] : heroes[0], H = T.heroes[h], u = T.specials[E.ULT_OF[h]], uiT = U(); st.heroPick = h;
      const was = marks($('select')), again = $('select').querySelector('.sel-foot'), top = $('select').querySelector('.sel-foot')?.scrollTop || 0;
      if (again) $('select').classList.remove('in');
      show('select', `<header><h1 class="loud">${mode === 'duo' ? (who ? uiT.selDuoRed : uiT.selDuoIvory) : uiT.selChoose}</h1><button class="btn alt" data-a="back" style="margin-left:auto">${uiT.backBtn}</button></header>
      <div class="sel-foot"><div class="hpick seg" data-g="h" role="group" aria-label="${uiT.kingGroupAria}">${T.heroes.map((q, i) => `<button data-h="${i}" aria-pressed="${i === h}">${q.short}</button>`).join('')}</div><div class="hero"><h2 class="loud">${H.name}</h2><p class="bio">${H.from}. ${H.bio}</p>
        <dl><div>${ico('<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>')}<div><dt>${H.passive[0]}</dt><dd>${H.passive[1]}</dd></div></div><div>${ico(u.icon)}<div><dt>${uiT.ultCost(u.name, E.COST[E.ULT_OF[h]])}</dt><dd>${u.how}</dd></div></div></dl></div>
      <div class="opt">${mode === 'join' ? `<p style="font-size:15px">${uiT.netFoe(T.heroes[info.hero].name, sideName(info.side), sideName(1 - info.side))}</p>` : mode === 'duo' ? `<p style="font-size:15px">${who ? uiT.duoIvoryPicked(T.heroes[heroes[0]].name) : uiT.duoOrder}</p>` : `${mode === 'host' ? '' : `<fieldset><legend>${uiT.opponent}</legend><div class="seg" data-g="f">${[['-1', uiT.surprise], ...T.heroes.map((q, i) => [i, q.short])].map(([i, n]) => `<button data-f="${i}" aria-pressed="${+i === pickS.foe}">${n}</button>`).join('')}</div></fieldset>
        <fieldset><legend>${uiT.difficulty}</legend><div class="seg" data-g="l">${T.levels.map((q, i) => `<button data-l="${i}" aria-pressed="${i === save.level}">${q.name}</button>`).join('')}</div><p>${T.levels[save.level].text}</p></fieldset>`}
        <fieldset><legend>${uiT.color}</legend><div class="seg" data-g="s">${[uiT.sideIvoryDesc, uiT.sideRedDesc].map((n, i) => `<button data-s="${i}" aria-pressed="${i === pickS.side}">${n}</button>`).join('')}</div></fieldset>`}
        <div class="go"><button class="btn" data-a="go">${mode === 'duo' && !who ? uiT.redTurnBtn : mode === 'host' ? uiT.netCreate : mode === 'join' ? uiT.netEnter : uiT.startMatchBtn}</button></div></div></div>`);
      $('select').querySelector('.sel-foot').scrollTop = top; glide($('select'), was); followKings();
      const R = $('select'), on = (q, f) => R.querySelectorAll(q).forEach(b => (b.onclick = () => { au.play('click'); f(b); })), keep = k => { draw(); R.querySelector(k)?.focus({ preventScroll: true }); };
      on('[data-h]', b => { setHero(+b.dataset.h); keep(`[data-h="${b.dataset.h}"]`); }); on('[data-f]', b => { pickS.foe = +b.dataset.f; keep(`[data-f="${b.dataset.f}"]`); }); on('[data-l]', b => { save.level = +b.dataset.l; store(); keep(`[data-l="${b.dataset.l}"]`); }); on('[data-s]', b => { pickS.side = +b.dataset.s; keep(`[data-s="${b.dataset.s}"]`); });
      on('[data-a=back]', () => (who ? (who = 0, draw(), up()) : menu())); on('[data-a=go]', () => {
        if (mode === 'host' || mode === 'join') return netEnter(mode, heroes[0], info, R.querySelector('[data-a=go]'));
        if (mode === 'duo') { if (!who) { who = 1; draw(); return up(); } return startMatch({ mode, heroes, human: [true, true] }); }
        let f = pickS.foe; if (f < 0) { f = Math.floor(Math.random() * 3); if (f >= heroes[0]) f++; } const s = pickS.side; startMatch({ mode, heroes: s ? [f, heroes[0]] : [heroes[0], f], human: [!s, !!s], level: save.level });
      });
    };
    const setHero = h => { heroes[mode === 'duo' ? who : 0] = h; if (mode !== 'duo' || !who) { save.hero = h; store(); } }; selectHero = h => { au.play('pick'); setHero(h); draw(); }; draw();
  }
  let selectHero = () => {};
  const sheet = (html, name = null, back = null) => { const fresh = !isOpen('sheet'); openSheet = name; sheetBack = back; const r = show('sheet', `<div class="paper ${name || ''}${fresh ? ' rise' : ''}" role="dialog">${html}</div>`), c = r.querySelector('[data-a=close]'); if (c) { c.onclick = dismiss; c.focus({ preventScroll: true }); } r.querySelector('.paper').scrollTop = 0; r.onclick = e => { if (e.target === r) dismiss(); }; pull(r, dismiss); return r; };
  function notes(back = null) {
    const u = U();
    sheet(`<h1 class="loud">${u.notesTitle}</h1><p class="lead">${u.notesLead}</p><p style="margin-top:10px">${u.notesIntro2}</p>
    ${T.notes.slice(0, 1).map(([h, l]) => `<h2>${h}</h2><ul>${l.map(q => `<li>${q}</li>`).join('')}</ul>`).join('')}
    <h2>${u.notesSpecialsTitle}</h2><p style="margin-bottom:14px">${u.notesSpecialsDesc}</p><dl class="moves">${[M.EP, M.FORK, M.PIN, M.SKEWER, M.GAMBIT, M.CASTLE].map(k => { const s = T.specials[k]; return `<div>${ico(s.icon)}<div><dt>${s.name} (${s.piece})</dt><dd>${s.how} <i class="j">${s.joke}</i></dd></div><span class="c">${E.COST[k]}</span></div>`; }).join('')}</dl>
    <h2>${u.notesKingsTitle}</h2><p style="margin-bottom:14px">${u.notesKingsDesc}</p><dl class="moves">${T.heroes.map((h, i) => { const s = T.specials[E.ULT_OF[i]]; return `<div>${ico(s.icon)}<div><dt>${h.name}: ${s.name}</dt><dd>${s.how}<br>${h.passive[0]}. ${h.passive[1]}</dd></div><span class="c">${E.COST[E.ULT_OF[i]]}</span></div>`; }).join('')}</dl>
    ${T.notes.slice(1).map(([h, l]) => `<h2>${h}</h2><ul>${l.map(q => `<li>${q}</li>`).join('')}</ul>`).join('')}
    <h2>${u.controlsTitle}</h2><ul>${(TOUCH.matches ? u.controlsTouch : u.controls).map(q => `<li>${q}</li>`).join('')}</ul>
    <div class="foot"><button class="btn ink" data-a="close">${u.notesClose}</button></div>`, 'notes', back);
  }
  function trophies() { const u = U(), p = P(), got = T.trophies.filter(([k]) => save.trophies[k]).length; sheet(`<h1 class="loud">${u.menuTrophies}</h1><p class="lead">${save.games ? u.trophiesStats(plural(save.games, p.gamePlayedWord), plural(save.wins, p.wonWord)) : u.trophiesEmpty}</p><div class="pips tally" role="img" aria-label="${got} / ${T.trophies.length}">${T.trophies.map((_, i) => `<i class="${i < got ? 'on' : ''}"></i>`).join('')}<b>${got}/${T.trophies.length}</b></div><div class="trs">${T.trophies.map(([k, n, d, ic]) => `<div class="${save.trophies[k] ? 'got' : ''}"><span class="medal">${ico(ic)}</span><p><b>${n}</b>${d}</p></div>`).join('')}</div><div class="foot" style="margin-top:20px"><button class="btn ink" data-a="close">${u.closeBtn}</button></div>`, 'trophies'); }
  function school() { if (!save.lesson) return lesson(0); const u = U(), r = sheet(`<h1 class="loud">${u.menuSchool}</h1><p class="lead">${u.schoolLead}</p><ol class="lst">${T.lessons.map((l, i) => `<li class="${i < save.lesson ? 'got' : ''}"><button data-i="${i}"><span class="medal">${i < save.lesson ? ico('<path d="m6 12.500 4 4 8-9"/>') : i + 1}</span><span>${l.title}</span><small>${i < save.lesson ? u.lessonDone : ''}</small></button></li>`).join('')}</ol><div class="foot" style="margin-top:20px"><button class="btn ink" data-a="close">${u.closeBtn}</button></div>`, 'school'); r.querySelectorAll('[data-i]').forEach(b => (b.onclick = () => lesson(+b.dataset.i))); }
  function pause() {
    const u = U(), cur = L.get();
    const r = sheet(`<h1 class="loud">${u.pauseTitle}</h1><p class="lead">${isNet() ? u.netPauseLead : u.pauseLead}</p><div class="plist"><button data-a="close">${u.continueBtn}</button><button data-a="notes">${u.rulesBtn}</button><button data-a="quit">${u.backToMenuBtn}</button>${isNet() ? (X.over ? '' : `<button data-a="resign">${u.netResign}</button>`) : X && X.mode !== 'lesson' ? `<button data-a="restart">${u.restartBtn}</button>` : ''}</div><div class="switches">${toolList().filter(q => ['top', 'music', 'sfx'].includes(q[0])).map(([a, t, p, on]) => `<button data-sw="${a}" aria-pressed="${!!on}">${ico(p + (on || a === 'top' ? '' : '<path d="M4 4l16 16"/>'))}<span>${t.replace(/ \([^)]*\)$/, '')}</span></button>`).join('')}</div><div class="lang-row" role="group" aria-label="${P().ariaLang}"><span>${P().langTitle}</span><div class="seg">${L.LANGS.map(q => `<button data-lang="${q.code}" aria-pressed="${q.code === cur}">${q.name}</button>`).join('')}</div></div>`, 'pause');
    r.querySelector('[data-a=notes]').onclick = () => { au.play('click'); notes(pause); }; r.querySelector('[data-a=quit]').onclick = menu;
    const b = r.querySelector('[data-a=restart]'); if (b) b.onclick = () => { if (X.S[E.PLY] > 2 && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = U().restartSure; return au.play('click'); } startMatch({ mode: X.mode, heroes: X.heroes, human: X.human, level: X.level }); };
    const g = r.querySelector('[data-a=resign]'); if (g) g.onclick = () => { if (!g.dataset.sure) { g.dataset.sure = 1; g.textContent = U().netSure; return; } closeSheet(); net.quit(); };
    r.querySelectorAll('[data-sw]').forEach(b => (b.onclick = () => { act(b.dataset.sw); pause(); $('sheet').querySelector(`[data-sw=${b.dataset.sw}]`).focus({ preventScroll: true }); }));
    r.querySelectorAll('[data-lang]').forEach(lb => { lb.onclick = () => { au.play('click'); setLang(lb.dataset.lang); }; });
  }

  // ---------- a distanza ----------
  const netWho = s => { const q = net.s, u = U(); return X.human[s] ? (q && q.offline ? u.netOffline : P().you) : !q || q.offline || q.on[s] ? u.netFriend : q.left[s] ? u.netGone : u.netAway; };
  const fromCode = t => { const c = String(t).toUpperCase().split('#').pop().replace(/[^0-9A-Z]/g, ''); return c.slice(0, 5); };
  const roomLink = code => `${location.origin}${location.pathname}#${code}`;
  function keepNet(v) { save.net = v; store(); }
  function friend(msg = '', code = '') {
    if (location.protocol === 'file:') { location.href = 'https://luis.al/chess2/#friend'; return; } // aperto dal disco non c'è un server: si va al sito
    const u = U(), r = sheet(`<h1 class="loud">${u.menuFriend}</h1><p class="lead">${save.net ? u.netOpen(save.net.code) : u.netLead}</p>
      <div class="duel"><section><h2>${u.netNew}</h2><p>${u.netNewText}</p><button class="btn ink" data-a="host">${u.netCreate}</button></section>
      <form><h2><label for="code">${u.netHave}</label></h2><input id="code" class="code" value="${code}" placeholder="K7QXM" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go"><button class="btn ink">${u.netJoin}</button></form></div>
      <p class="netmsg bad" role="alert">${msg}</p><div class="foot">${save.net ? `<button class="btn" data-a="back">${u.netBack}</button>` : ''}<button class="btn line" data-a="close">${u.closeBtn}</button></div>`, 'friend');
    const inp = r.querySelector('#code'); inp.oninput = () => { inp.value = fromCode(inp.value); r.querySelector('.netmsg').textContent = ''; };
    r.querySelector('[data-a=host]').onclick = () => { au.play('click'); select('host'); }; const k = r.querySelector('[data-a=back]'); if (k) k.onclick = () => { au.play('click'); netBack(); };
    r.querySelector('form').onsubmit = e => { e.preventDefault(); au.play('click'); if (inp.value.length < 5) { r.querySelector('.netmsg').textContent = U().netErr.short; return inp.focus(); } joinRoom(inp.value); };
    if (msg || code) inp.focus(); else r.querySelector('[data-a=host]').focus({ preventScroll: true });
  }
  async function joinRoom(code) {
    if (save.net && save.net.code === code) return netBack(); const u = U();
    try { const i = await net.look(code); if (!i.open) throw { why: 'taken' }; select('join', i); } catch (e) { friend(u.netErr[e.why] || u.netErr.net, code); }
  }
  async function netEnter(how, hero, info, btn) {
    btn.disabled = true; const old = save.net;
    try { const r = how === 'host' ? await net.create(hero, pickS.side) : await net.join(info.code, hero); if (old) net.leave(old); keepNet({ code: r.code, token: r.token }); history.replaceState(history.state, '', location.pathname); net.open(save.net); }
    catch (e) { btn.disabled = false; toast(U().netErr[e.why] || U().netErr.net, 'plain', 4200); }
  }
  function netBack() { if (!save.net) return menu(); closeSheet(); history.replaceState(history.state, '', location.pathname); net.open(save.net); }
  function netLeave() { net.leave(net.s || save.net); keepNet(null); menu(); }
  function waitRoom(code) {
    const u = U(), link = roomLink(code);
    modal(`<div class="paper wait" role="dialog" aria-label="${u.netReady}"><h1 class="loud">${u.netReady}</h1><p class="lead">${u.netReadyText}</p><p class="bigcode" aria-label="${[...code].join(' ')}">${[...code].map(c => `<b>${c}</b>`).join('')}</p><p class="link">${link.replace(/^https?:\/\//, '')}</p>
      <div class="foot"><button class="btn ink" data-a="copy">${u.netCopy}</button>${navigator.share ? `<button class="btn" data-a="share">${u.netShare}</button>` : ''}<button class="btn line" data-a="drop">${u.netDrop}</button></div><p class="netmsg live" role="status">${u.netWaiting}</p></div>`, r => {
      const c = r.querySelector('[data-a=copy]'), s = r.querySelector('[data-a=share]');
      c.onclick = async () => { au.play('click'); try { await navigator.clipboard.writeText(link); c.textContent = U().netCopied; } catch (e) { getSelection().selectAllChildren(r.querySelector('.link')); } };
      if (s) s.onclick = () => navigator.share({ title: 'Chess 2', text: U().netInvite(code), url: link }).catch(() => {}); r.querySelector('[data-a=drop]').onclick = netLeave;
    });
  }
  net.onState = (s, fresh, more) => {
    if (s.offline) { if (isNet() && !X.over) hud(); return; } wake();
    if (document.hidden && more && s.g) document.title = U().netYourTurn;
    if (!s.g) { if (!isOpen('modal') || !$('modal').querySelector('.wait')) waitRoom(s.code); return; }
    if (fresh || !isNet()) return netGame(s);
    hud(); if (X.over) return netAgain(); if (s.end && s.end.why === 'quit' && !X.anim) netOver();
  };
  net.onLost = (why, old) => {
    const u = U(), moved = why === 'moved'; if (!moved) keepNet(null); if (X && X.mode === 'net') X.over = true;
    modal(`<div class="paper" role="dialog"><h1 class="loud">${moved ? u.netMovedTitle : u.netLostTitle}</h1><p class="lead">${moved ? u.netMovedText : u.netLostText}</p><div class="foot">${moved ? `<button class="btn ink" data-a="here">${u.netHere}</button>` : ''}<button class="btn ${moved ? 'line' : 'ink'}" data-a="menu">${u.menuBtn}</button></div></div>`, r => {
      r.querySelector('[data-a=menu]').onclick = menu; if (moved) r.querySelector('[data-a=here]').onclick = () => { drop(); closeModal(); net.open(old); };
    });
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) document.title = 'Chess 2: The Videogame'; });
  function netOver() { // la partita è finita, sulla scacchiera o perché uno ha abbandonato
    const x = X; if (x.mode !== 'net') return false; if (x.over) return true; const e = net.s && net.s.g === x.g && net.s.end;
    if (x.S[E.WIN] < 0) { if (!e || e.why !== 'quit') return false; x.S = x.S.slice(); x.S[E.WIN] = e.win; } finish(); return true;
  }
  function netAgain() { // stato della rivincita nella schermata finale
    const s = net.s, b = $('modal').querySelector('[data-a=again]'), p = $('modal').querySelector('.netmsg'); if (!s || !b || !p) return; const u = U(), gone = s.left[1 - s.side], mine = s.again[s.side];
    b.disabled = gone || mine; p.textContent = gone ? u.netNoAgain : mine ? u.netAgainWait : s.again[1 - s.side] ? u.netAgainAsk : u.netSwap;
  }
  function netGame(s) { // ricostruisce la partita dagli eventi: così ci si può ricollegare in qualunque momento
    const o = { mode: 'net', heroes: s.heroes, human: [s.side === 0, s.side === 1], road: s.road, g: s.g, S: E.newGame(...s.heroes), log: [], patches: [], evals: [0], last: null, pxPly: -1, mid: false, ni: 0, resume: s.ev.length > 0 || !!s.end, stats: { loads: 0, spent: [0, 0], spec: [0, 0], took: [[], []], pins: [0, 0], gambit: [0, 0] } };
    const step = m => { const D = E.apply(o.S, m); book(o, o.S, m, D); o.mid = E.mType(m) === M.PIN; o.S = D; if (!o.mid) o.evals.push(E.evaluate(D) * (D[E.TURN] ? -1 : 1)); };
    while (o.S[E.WIN] < 0) {
      const ply = o.S[E.PLY];
      if (E.patchDue(o.S) && o.pxPly !== ply) { const n = ply / 12; if (o.road[n - 1]) { const e = s.ev[o.ni]; if (!e) break; o.ni++; o.S = E.applyPatch(o.S, e.px); o.patches.push(e.px); o.log.push({ px: e.px, v: `2.${n}` }); } o.pxPly = ply; }
      if (!E.genMoves(o.S).length) { if (o.ni >= s.ev.length) break; step(E.mv(M.PASS, 0)); continue; }
      const e = s.ev[o.ni]; if (!e) break; o.ni++; step(e.m);
    }
    startMatch(o);
  }
  function fromLink() {
    const h = location.hash.slice(1); if (!h) return; if (history.state?.c2 !== 1) { history.replaceState(null, '', location.pathname); history.pushState({ c2: 1 }, '', '#' + h); guard = true; } // l'invito resta nella voce in più: ricaricando c'è ancora, tornando indietro no
    if (!body.classList.contains('in-menu')) menu(); if (h === 'friend') return friend(); if (/^[0-9A-Za-z]{5}$/.test(h)) joinRoom(h.toUpperCase()); }
  addEventListener('hashchange', () => { if (!isNet() || X.over) fromLink(); });

  // ---------- tasto indietro ----------
  /* Il gesto «indietro» del telefono chiude quel che è aperto, poi torna al menu; solo dal menu si esce dal sito.
     Basta una voce di cronologia in più, presente finché non si è nel menu. */
  let guard = history.state?.c2 === 1, ours = false;
  const deep = () => isOpen('sheet') || isOpen('modal') || !body.classList.contains('in-menu');
  function trail() { if (ours) return; if (deep() && !guard) { history.pushState({ c2: 1 }, ''); guard = true; } else if (!deep() && guard) { guard = false; ours = true; setTimeout(() => { ours = false; }, 800); history.back(); } }
  function goBack() {
    if (isOpen('sheet')) return dismiss(); if (isOpen('modal') && modalEsc) return modalEsc();
    if (body.classList.contains('in-select')) return $('select').querySelector('[data-a=back]').click(); au.play('back'); menu();
  }
  addEventListener('popstate', () => { if (ours) { ours = false; return; } guard = false; if (deep()) goBack(); });

  // ---------- schermo acceso ----------
  /* Pensare una mossa può richiedere più dei 30 secondi dopo cui il telefono si spegne. Dopo quattro minuti senza un tocco si lascia perdere. */
  let lock = null;
  async function keepLit() {
    const want = !!X && X.mode !== 'demo' && !X.over && !document.hidden && performance.now() - awake < 240e3; if (!navigator.wakeLock || lock === 'ask') return;
    if (!want) { if (lock) { lock.release().catch(() => {}); lock = null; } return; } if (lock && !lock.released) return;
    lock = 'ask'; try { lock = await navigator.wakeLock.request('screen'); } catch (e) { lock = null; } // negato, per esempio con la batteria scarica
  }
  setInterval(keepLit, 5000); ['pointerup', 'click'].forEach(n => addEventListener(n, keepLit)); // Safari concede lo schermo acceso solo durante un tocco

  // ---------- grafica originale (600 d.C.) ----------
  const cells = []; (() => { const R = $('rboard'); for (let i = 0; i < 64; i++) { const b = document.createElement('button'); b.tabIndex = -1; R.append(b); cells.push(b); b.onclick = () => click(b.sq); b.onmouseenter = () => { if (st.hov !== b.sq) { st.hov = b.sq; paint(); } }; } })();
  const LINE = ['', '♙', '♘', '♗', '♖', '♕', '♔'];
  function paintRetro() {
    if (!body.classList.contains('retro')) return; const S = X ? X.S : null, flip = st.flip > 1;
    cells.forEach((b, i) => { const r = flip ? i >> 3 : 7 - (i >> 3), f = flip ? 7 - (i & 7) : i & 7, s = r * 8 + f, c = S ? S[s] : 0; b.sq = s; const wl = c === E.WALL; b.className = `${(r + f) & 1 ? '' : 'd'} h${st.hl[s]}${wl ? ' wl' : ''}${S && S[E.PIN + s] ? ' pn' : ''}`; b.innerHTML = c ? `<span>${wl ? '' : (c >> 3 ? GL : LINE)[c & 7] + '\uFE0E'}</span>` : ''; b.setAttribute('aria-label', E.sqName(s) + (c && !wl ? ` ${T.pieceName[c & 7]} ${sideName(c >> 3)}` : wl ? ` ${P().wallWord}` : '')); });
  }
  function retro(v) { const on = body.classList.toggle('retro', v); au.play('warp'); $('retro').setAttribute('aria-hidden', String(!on)); cells.forEach(b => (b.tabIndex = on ? 0 : -1)); if (on) { trophy('retro'); toast(U().retroToast, 'plain', 1800); } paint(); tools(); }

  // ---------- strumenti e tastiera ----------
  function toolList() {
    const u = U(); return [['hint', u.toolHint, '<path d="M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0c-.8.8-1 1.500-1 2H9c0-.500-.2-1.200-1-2z"/>', '', 1], ['undo', u.toolUndo, '<path d="M4 9h10a5.500 5.500 0 0 1 0 11H8M4 9l4-4M4 9l4 4"/>'], ['retro', u.toolRetro, '<path d="M4 4h16v16H4zM12 4v16M4 12h16"/>', body.classList.contains('retro')], ['top', u.toolTop, '<path d="M12 4 21 9l-9 5-9-5zM3 14l9 5 9-5"/>', st.top, 1], ['music', u.toolMusic, '<path d="M9 18V5l11-2v13"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="17.500" cy="16" r="2.500"/>', save.music], ['sfx', u.toolSfx, '<path d="M4 9v6h4l5 4V5L8 9zM16.500 9a4 4 0 0 1 0 6"/>', save.sfx, 1], ['pause', u.toolPause, '<path d="M8 5v14M16 5v14"/>']];
  }
  function tools() {
    const tl = toolList();
    const foc = $('tools').contains(document.activeElement) && document.activeElement.dataset.a, mute = { music: !save.music, sfx: !save.sfx };
    $('tools').innerHTML = tl.map(([a, t, p, on, opt]) => `<button data-a="${a}" class="${opt ? 'opt-b' : ''}${['retro', 'music', 'pause'].includes(a) ? ' first' : ''}${mute[a] ? ' mute' : ''}" title="${t}" aria-label="${t}" ${typeof on === 'boolean' ? `aria-pressed="${on}"` : ''}>${ico(p + (mute[a] ? '<path class="cut" d="M4 4l16 16"/><path d="M4 4l16 16"/>' : ''))}</button>`).join('');
    if (foc) $('tools').querySelector(`[data-a="${foc}"]`)?.focus({ preventScroll: true });
    $('tools').querySelectorAll('button').forEach(b => (b.onclick = () => act(b.dataset.a))); if (X) hud();
  }
  function act(a) {
    au.init(); if (a === 'undo') return undo(); if (a === 'retro') return retro(); if (a === 'pause') { au.play('click'); return pause(); } if (a === 'hint') return askHint();
    if (a === 'top') { st.top = !st.top; st.userPitch = 0; au.play('click'); tools(); } if (a === 'music' || a === 'sfx') { save[a] = !save[a]; au.set(a, save[a]); store(); au.play('click'); tools(); } if (a === 'flip') { stage.turnTo(st.flip ? 0 : Math.PI); paint(); if (X && X.mode === 'duo') hud(); }
  }
  $('patchbox').addEventListener('click', e => { if (X && e.target.closest('.more')) { au.play('click'); info(); } });
  $('bar').addEventListener('click', e => { const b = e.target.closest('[data-ty]'); if (b) ability(+b.dataset.ty); });
  $('bar').addEventListener('mouseover', e => { if (TOUCH.matches) return; const b = e.target.closest('[data-ty]'); if (!b || ui.type !== null || !X) return; const s = T.specials[+b.dataset.ty]; hint(`<b>${s.name}</b> (${s.piece}). ${s.how} ${paths(+b.dataset.ty).length && live() ? '' : `<em>${cap(whyNot(+b.dataset.ty))}.</em>`}`); });
  $('bar').addEventListener('mouseleave', () => { if (ui.type === null) hint(''); });
  const cap = s => s[0].toUpperCase() + s.slice(1);
  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return; au.init(); const k = e.key.toLowerCase(), open = isOpen('sheet') || isOpen('modal');
    if (k === 'escape') { if (isOpen('modal')) { if (modalEsc) modalEsc(); return; } if (isOpen('sheet')) return dismiss(); if (body.classList.contains('in-select')) return menu(); if (body.classList.contains('in-game')) { if (ui.type !== null || ui.sel >= 0) return click(-1); return pause(); } return; }
    if (open || !body.classList.contains('in-game') || !X) return;
    if (k >= '1' && k <= '7') return ability(slots()[+k - 1]); const map = { g: 'retro', v: 'top', z: 'undo', h: 'hint', m: 'music', r: 'flip' }; if (map[k]) return act(map[k]);
    const d = { arrowup: [1, 0], arrowdown: [-1, 0], arrowleft: [0, -1], arrowright: [0, 1] }[k], foc = document.activeElement; if (foc && foc.closest && foc.closest('#bar,#tools,#lesson') && !d) return;
    if (d) { e.preventDefault(); if (foc && foc !== canvas) foc.blur(); const f = st.flip > 1 ? -1 : 1, c = ui.cursor < 0 ? (st.flip > 1 ? 51 : 12) : ui.cursor, r = Math.max(0, Math.min(7, (c >> 3) + d[0] * f)), q = Math.max(0, Math.min(7, (c & 7) + d[1] * f)); ui.cursor = st.hov = r * 8 + q; const S = X.S, o = S[ui.cursor]; say(E.sqName(ui.cursor) + (o && o !== E.WALL ? ` ${T.pieceName[o & 7]} ${sideName(o >> 3)}` : '') + (ui.opts.has(ui.cursor) ? U().legalMoveSay : '')); paint(); }
    else if ((k === 'enter' || k === ' ') && ui.cursor >= 0 && !(foc && cells.includes(foc))) { e.preventDefault(); click(ui.cursor); }
  });

  // ---------- puntatore ----------
  const ptr = new Map(); let drag = null, pinch = 0;
  const hover = e => { if (gfx.none) return; const s = stage.shot === 'menu' ? -1 : stage.pick(e.clientX, e.clientY, live() ? ui.opts : null); if (s !== st.hov) { st.hov = s; canvas.classList.toggle('act', stage.shot === 'select' ? s >= 0 : live() && s >= 0 && (ui.opts.has(s) || (X.S[s] && X.S[s] !== E.WALL && X.S[s] >> 3 === me()))); if (stage.shot !== 'select') paint(); } };
  const grip = e => { const s = stage.pick(e.clientX, e.clientY, live() ? ui.opts : null); return own(s) && !ui.opts.has(s) ? s : -1; };
  canvas.addEventListener('pointerdown', e => { au.init(); canvas.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); drag = { x: e.clientX, y: e.clientY, moved: false, piece: ptr.size === 1 && !gfx.none ? grip(e) : -1, yaw: st.userYaw, pitch: st.userPitch }; if (ptr.size === 2) { stage.putBack(); const [a, b] = [...ptr.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]) * st.userZoom; drag.moved = true; } ui.cursor = -1; });
  canvas.addEventListener('pointermove', e => {
    if (ptr.has(e.pointerId)) ptr.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptr.size === 2) { const [a, b] = [...ptr.values()]; st.userZoom = Math.max(.5, Math.min(1.5, pinch / Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])))); return; }
    if (drag && e.buttons) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!drag.moved && Math.hypot(dx, dy) > 7) { drag.moved = true; if (drag.piece >= 0) { if (!own(drag.piece)) drag.piece = -1; else if (ui.sel !== drag.piece) click(drag.piece); } } if (drag.piece >= 0) { if (drag.moved && live() && ui.sel === drag.piece) carry(e); return; } if (drag.moved && (stage.shot === 'board' || stage.shot === 'lesson')) { st.userYaw = drag.yaw - dx * .006; st.userPitch = Math.max(-.9, Math.min(.6, drag.pitch + dy * .005)); } return; }
    if (e.pointerType !== 'touch') hover(e);
  });
  const own = s => live() && s >= 0 && ui.type === null && X.S[s] && X.S[s] !== E.WALL && X.S[s] >> 3 === me() && X.legal.some(m => E.mType(m) === M.MOVE && E.mA(m) === s);
  const under = e => { const g = gfx.groundHit(gfx.ray(e.clientX, e.clientY)); return g ? [g[0], g[1], Math.abs(g[0]) < 4 && Math.abs(g[1]) < 4 ? Math.floor(4 - g[1]) * 8 + Math.floor(g[0] + 4) : -1] : null; };
  function carry(e) { // il pezzo sta un po' più avanti del dito, così si vede; la casella scelta è quella sotto il dito
    const g = under(e); if (!g) return; const k = e.pointerType === 'touch' ? .45 : 0, a = stage.cam.yaw; stage.carry(drag.piece, g[0] - Math.sin(a) * k, g[1] - Math.cos(a) * k);
    const s = ui.opts.has(g[2]) ? g[2] : -1; if (s !== st.hov) { st.hov = s; if (s >= 0) au.play('hover'); paint(); }
  }
  function straighten() { st.userYaw = st.userPitch = 0; st.userZoom = 1; hint(''); au.play('back'); }
  let tap = { t: 0 };
  const up = e => {
    ptr.delete(e.pointerId); if (!drag) return; const d = drag; if (!ptr.size) drag = null;
    if (d.piece >= 0 && d.moved) { const s = st.hov; st.hov = -1; if (e.type === 'pointerup' && s >= 0 && ui.opts.has(s)) click(s); else { stage.putBack(); paint(); } return; }
    if (d.moved && stage.shot === 'board' && live() && ui.sel < 0 && ui.type === null && !X.tipped && Math.abs(st.userYaw) + Math.abs(st.userPitch) + Math.abs(st.userZoom - 1) > .3) { X.tipped = true; hint(TOUCH.matches ? U().straightTouch : U().straightMouse); }
    if (!d.moved && e.type === 'pointerup') { const n = performance.now(), twice = n - tap.t < 340 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 34; tap = { t: twice ? 0 : n, x: e.clientX, y: e.clientY }; if (twice && (stage.shot === 'board' || stage.shot === 'lesson') && ui.sel < 0 && ui.type === null && Math.abs(st.userYaw) + Math.abs(st.userPitch) + Math.abs(st.userZoom - 1) > .02) return straighten(); }
     if (d.moved || e.type === 'pointercancel') return; hover(e); if (stage.shot === 'select') { if (st.hov >= 0) selectHero(st.hov); } else if (stage.shot !== 'menu') click(st.hov); if (e.pointerType === 'touch') { st.hov = -1; paint(); }
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('pointerleave', () => { if (!drag && st.hov >= 0) { st.hov = -1; if (X) paint(); } });
  canvas.addEventListener('wheel', e => { e.preventDefault(); st.userZoom = Math.max(.5, Math.min(1.5, st.userZoom * Math.exp(e.deltaY * .001))); }, { passive: false });
  canvas.addEventListener('contextmenu', e => { e.preventDefault(); click(-1); });
  for (const e of ['pointerup', 'click']) addEventListener(e, () => au.init(), { capture: true, passive: true }); // iOS riaccende l'audio solo alla fine di un tocco, anche dopo una telefonata

  // ---------- ciclo ----------
  // Si disegna solo quanto serve, per non scaldare il computer: 60 fotogrammi al secondo quando qualcosa si muove, 30 a riposo, nessuno in pausa o se non c'è nessuno.
  let last = 0, slowT = 0, n = 0, awake = performance.now(), nap = false;
  const wake = () => { awake = performance.now(); };
  for (const e of ['pointermove', 'pointerdown', 'pointerup', 'wheel', 'keydown', 'focus', 'resize']) addEventListener(e, wake, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { wake(); au.sleep(document.hidden); });
  function rate(t) {
    if (isOpen('sheet') && !pulling) return 0;
    const idle = t - awake;
    if (stage.shot === 'menu' || stage.shot === 'select') return idle > 30000 ? 0 : stage.shot === 'select' && idle < 900 ? 60 : 30;
    if (stage.moving || floats.length || idle < (ui.sel >= 0 ? 5000 : 1500)) return 60;
    return idle > 10000 && (live() || isOpen('modal') || isNet() && !X.anim || X && X.mode === 'lesson') ? 0 : 30;
  }
  function tick(raw) { stage.frame(raw); if (!(body.classList.contains('retro') && !body.classList.contains('cine')) || stage.st.flash > .1) stage.draw(); stepFloats(raw); followKings(); room(); }
  function loop(t) {
    requestAnimationFrame(loop); trail(); const fps = rate(t), off = !fps; if (off !== nap) { nap = off; body.classList.toggle('nap', off); }
    if (off) { n = slowT = 0; return; } if (t - last < 1000 / fps - 4) return;
    const gap = (t - last) / 1000, raw = gap > .25 ? .016 : Math.min(.05, gap || .016); last = t; // al risveglio si riparte senza salti
    if (gap < .25) { n++; slowT += gap * fps; } if (n >= 60 && !stage.moving) { if (slowT / n > 1.6 && gfx.scale > .55) gfx.setScale(gfx.scale * .82); n = slowT = 0; } // schermi lenti: meno pixel, stessa fluidità
    tick(raw);
  }
  applyLang(); tools(); menu(); room(); stage.snapCam(); gfx.fx.warm(); tick(.016); document.documentElement.classList.add('on'); fromLink(); requestAnimationFrame(loop);
  window.chess2 = { net, get X() { return X; }, E, stage, gfx, ui, click, ability, commit, startMatch, select, lesson, menu, tick, retro, save, setLang };
})();
