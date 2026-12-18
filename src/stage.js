/* Chess 2 — il palcoscenico: tempo, camera, pezzi in scena e la regia di ogni mossa. */
const createStage = (canvas, gfx, au, calm) => {
  'use strict';
  const E = Engine, M = E.M, { sin, cos, PI, min, max, abs, hypot } = Math;
  const MESH = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
  const pos = s => [(s & 7) - 3.5, 3.5 - (s >> 3)];
  const lerp = (a, b, k) => a + (b - a) * k;

  // ---------- tempo ----------
  const ease = { lin: k => k, io: k => k * k * (3 - 2 * k), in: k => k * k, in3: k => k * k * k, out: k => 1 - (1 - k) * (1 - k), out3: k => 1 - Math.pow(1 - k, 3), back: k => 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2), spring: k => 1 - Math.exp(-6 * k) * cos(13 * k) };
  const tweens = new Set();
  let now = 0, slow = 1, hurry = 1;
  /* le promesse dei tween annullati non si risolvono mai: la regia di una partita abbandonata si ferma lì */
  const tween = (dur, fn, ez = ease.io, raw = false) => new Promise(res => tweens.add({ t: 0, dur: max(.001, dur), fn, ez, res, raw }));
  const wait = (d, raw) => tween(d, () => {}, ease.lin, raw);
  function stepTweens(dt, rdt) { for (const w of [...tweens]) { w.t += w.raw ? rdt : dt; const k = min(1, w.t / w.dur); w.fn(w.ez(k)); if (k >= 1) { tweens.delete(w); w.res(); } } }

  // ---------- stato scenico ----------
  const st = {
    ents: [], props: [], walls: new Map(), burn: new Float32Array(64), hl: new Uint8Array(64), hlCol: Array(64).fill(null), hov: -1, sel: -1,
    S: null, mode: 'board', heroPick: 0, night: 0, nightGoal: 0, pulse: [0, 0, 0, 0], cyl: 0, flash: 0, flashCol: [1, 1, 1], ab: 0, sat: 1, shake: 0, userYaw: 0, userPitch: 0, userZoom: 1, flip: 0, top: false,
  };
  const cam = { yaw: .5, pitch: .2, dist: 30, x: 0, y: 1, z: 0, sx: 0, sy: 0 };
  let goal = { ...cam }, cine = null, shot = 'menu', spin = null;

  const aspect = () => canvas.clientWidth / max(1, canvas.clientHeight);
  const FOV = .5, TF = Math.tan(FOV / 2);
  /* sul telefono la scena sta nello spazio che l'interfaccia lascia libero: st.room sono i margini occupati, in pixel */
  const roomAt = () => { const r = st.room, w = canvas.clientWidth, h = canvas.clientHeight; return { x: (r.l + w - r.r) / w - 1, y: 1 - (r.t + h - r.b) / h, w: max(.2, (w - r.l - r.r) / w), h: max(.2, (h - r.t - r.b) / h) }; };
  function fit(yaw, pitch, y, [X, Y0, Y1, Z0, Z1]) { // distanza e spostamento che fanno entrare una scatola (±X, Y0…Y1, Z0…Z1) nello spazio libero
    const a = aspect(), q = roomAt(), sy = sin(yaw), cy = cos(yaw), sp = sin(pitch), cp = cos(pitch); let lo = 4, hi = 160, b;
    const box = d => { let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const x of [-X, X]) for (const h of [Y0 - y, Y1 - y]) for (const z of [Z0, Z1]) { const w = max(.1, d - (x * sy * cp + h * sp + z * cy * cp)) * TF, u = (x * cy - z * sy) / (w * a), v = (h * cp - x * sy * sp - z * cy * sp) / w; x0 = min(x0, u); x1 = max(x1, u); y0 = min(y0, v); y1 = max(y1, v); } return [x0, x1, y0, y1]; };
    for (let i = 0; i < 22; i++) { const d = (lo + hi) / 2; b = box(d); if (b[1] - b[0] > q.w * 2 || b[3] - b[2] > q.h * 2) lo = d; else hi = d; }
    b = box(hi); return { yaw, pitch, dist: hi, x: 0, y, z: 0, sx: (b[0] + b[1]) / 2 - q.x, sy: (b[2] + b[3]) / 2 - q.y };
  }
  const kingGap = () => min(2.3, 1.6 * max(1, aspect()));
  function aim() { // inquadratura di riposo per la schermata corrente
    const a = aspect();
    if (st.room) {
      if (shot === 'menu') return { ...fit(-.22, a < 1 ? .13 : .16, .9, a < 1 ? [3.5, 0, 1.5, -4, 4.6] : [4.6, -.3, 1.3, -4.6, 4.6]), yaw: -.22 + sin(now * .06) * .1 };
      if (shot === 'select') return { ...fit(0, .035, .9, [1.5 * kingGap() + .75, 0, 2.75, 0, 1.4]), yaw: sin(now * .25) * .025 };
      const q = roomAt(), f = fit(0, st.top ? 1.42 : max(.62, min(1.08, q.h / (q.w * a) * 1.25)), 0, [4.62, 0, .5, -4.75, 4.75]);
      /* più lo spazio è basso, più la scacchiera si stende */ return { ...f, yaw: st.flip + st.userYaw, pitch: max(.16, min(1.5, f.pitch + st.userPitch)), dist: f.dist * st.userZoom * (abs(cos(st.userYaw)) + abs(sin(st.userYaw))) /* di sbieco la scacchiera è più larga: la camera arretra quanto basta */ };
    }
    if (shot === 'menu') return a < 1.2 ? { yaw: -.22 + sin(now * .06) * .12, pitch: .15, dist: a < .8 ? 23 : 25, x: 0, y: .9, z: 0, sx: 0, sy: a < .8 ? -.3 : -.36 } : { yaw: -.25 + sin(now * .06) * .13, pitch: .14, dist: 16.5, x: .6, y: 1.5, z: 0, sx: a < 1.5 ? -.62 : -.4, sy: .02 };
    if (shot === 'select') return { yaw: sin(now * .25) * .05, pitch: .07, dist: a < 1 ? 5 / (TF * a) + 1 : max(10.5, 5.4 / (TF * a)) * (1 + max(0, st.panel - .4)), x: 0, y: .9, z: 0, sx: 0, sy: a < 1 ? -.42 : -.36 - max(0, min(.2, (st.panel - .36) * 1.3)) };
    const d = max(21, (a < .8 ? 5 : a < 1.1 ? 5.15 : 5.5) / (TF * a) + 3.2) * (st.top && a > 1.1 ? 1.1 : 1) * st.userZoom;
    return { yaw: st.flip + st.userYaw, pitch: max(.16, min(1.5, (st.top ? 1.42 : a < .8 ? 1.08 : .86) + st.userPitch)), dist: d, x: 0, y: 0, z: 0, sx: shot === 'lesson' && a >= 1.1 && a < 1.5 ? -.27 : 0, sy: shot === 'lesson' ? (a < .8 ? -.03 : a < 1.1 ? .1 : -.07) : a > .8 && a < 1.1 ? -.15 : -.12 };
  }
  function stepCamera(dt) {
    goal = { ...aim(), ...(cine || {}) }; if (cine && st.room) { const q = roomAt(); goal.sx = -q.x; goal.sy = -q.y; }
    const k = 1 - Math.exp(-dt * (cine ? cine.speed || 5 : shot === 'board' ? 4.2 : 2.6));
    let dy = goal.yaw - cam.yaw; if (shot !== 'menu' && !cine) { dy = ((dy + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI; cam.yaw = goal.yaw - dy; }
    let turn = dy * k;
    if (spin !== null && !cine) { // giro di turno: parte piano, gira a velocità costante, si posa
      if (calm) turn = dy; else { spin = min(4.4, spin + dt * 12); turn = max(-spin * dt, min(spin * dt, turn)); }
      if (abs(dy) < .12) spin = null; // da qui si può già muovere
    }
    cam.yaw += turn;
    for (const q of ['pitch', 'dist', 'x', 'y', 'z', 'sx', 'sy']) cam[q] += (goal[q] - cam[q]) * k;
  }
  const focusOn = (sq, o = {}) => { // una casella, o più caselle che devono stare tutte nell'inquadratura
    if (calm) return; const l = [].concat(sq).map(pos), xs = l.map(p => p[0]), zs = l.map(p => p[1]), k = l.length > 1 ? .9 : .75, x = (min(...xs) + max(...xs)) / 2, z = (min(...zs) + max(...zs)) / 2;
    cine = { x: x * k, y: .3, z: z * k, dist: max((o.dist || 13.5) * max(1, 1.1 / aspect()), l.length > 1 ? (max(...xs) - min(...xs) + 2.6) / (2 * TF * aspect()) : 0), pitch: o.pitch ?? .62, yaw: st.flip + st.userYaw + (o.yaw ?? (x > 0 ? .22 : -.22)), sx: 0, sy: 0, speed: o.speed || 5 };
  };
  const unfocus = () => { cine = null; };
  const kick = (p) => { if (!calm) { st.shake = max(st.shake, p); st.ab = max(st.ab, p * 1.6); } };

  // ---------- pezzi ----------
  let uid = 0;
  function mkEnt(sq, c, hero) {
    const type = c & 7, side = c >> 3, [x, z] = pos(sq);
    return { id: ++uid, type, side, hero, sq, origin: sq, kills: 0, x, z, y: 0, ry: side ? PI : 0, rx: 0, rz: 0, sx: 1, sy: 1, s: 1, ghost: 0, burn: 0, diss: 0, nail: 0, glow: 0, mesh: type === E.K ? 'king' + hero : MESH[type], lift: 0 };
  }
  function build(S, memory) {
    st.S = S; st.ents = []; st.props = []; st.walls.clear(); st.burn.fill(0); uid = 0;
    for (let s = 0; s < 64; s++) {
      const c = S[s]; if (!c) continue;
      if (c === E.WALL) { st.walls.set(s, { h: 1 }); continue; }
      const e = mkEnt(s, c, S[E.HERO + (c >> 3)]), m = memory && memory.find(q => q.sq === s);
      if (m) { e.kills = m.kills; e.origin = m.origin; }
      e.nail = S[E.PIN + s] ? 1 : 0; e.ghost = e.type === E.K && S[E.SHIELD + e.side] ? 1 : 0;
      st.ents.push(e);
    }
  }
  const at = sq => st.ents.find(e => e.sq === sq);
  const remember = () => st.ents.map(e => ({ sq: e.sq, kills: e.kills, origin: e.origin }));
  /* rete di sicurezza: se scena e regole non coincidono, vincono le regole */
  function sync(S) {
    let ok = true, n = 0;
    for (let s = 0; s < 64; s++) {
      const c = S[s], e = c && c !== E.WALL ? at(s) : null;
      if (c && c !== E.WALL) { n++; if (!e || e.type !== (c & 7) || e.side !== c >> 3) ok = false; }
      if ((c === E.WALL) !== st.walls.has(s)) ok = false;
    }
    if (n !== st.ents.length) ok = false;
    if (!ok) { api.desync++; console.warn('scena riallineata alle regole'); build(S, remember()); }
    st.S = S;
    for (const e of st.ents) { const p = S[E.PIN + e.sq]; if (!p && e.nail) { const q = e; tween(.25, k => (q.nail = 1 - k)); } if (e.type === E.K) { const g = S[E.SHIELD + e.side] ? 1 : 0; if (g !== e.ghost) { const a = e.ghost, q = e; tween(.5, k => (q.ghost = lerp(a, g, k))); } } }
  }

  // ---------- gesti elementari ----------
  const tint = side => gfx.ARMY[side];
  function land(e, heavy = 1) {
    au.play('drop'); gfx.fx.wave(e.x, e.z, .22 * heavy); gfx.fx.smoke(e.x, .05, e.z, [.5, .52, .85], 5, .9, .12, .35);
    tween(.42, k => { const q = (1 - k) * .24 * heavy; e.sy = 1 - q * cos(k * 11); e.sx = 1 + q * .6 * cos(k * 11); }, ease.lin).then(() => { e.sx = e.sy = 1; });
  }
  async function hop(e, sq, { dur, h, onHit, quiet } = {}) {
    const [x1, z1] = pos(sq), x0 = e.x, z0 = e.z, y0 = e.y, d = hypot(x1 - x0, z1 - z0); let T = dur || .2 + min(.3, d * .052);
    h = h ?? (e.type === E.N ? .95 : .26 + d * .05);
    if (e.held) { e.held = false; T = .13; h = 0; } // arriva dalla mano: resta solo da posarlo
    let hit = !onHit; const ax = (z1 - z0) / (d || 1), az = -(x1 - x0) / (d || 1);
    e.sq = sq;
    await tween(T, k => {
      e.x = lerp(x0, x1, k); e.z = lerp(z0, z1, k); e.y = lerp(y0, 0, k) + h * 4 * k * (1 - k);
      const t = sin(k * PI * 2) * .16; e.rx = ax * t; e.rz = az * t; e.sy = 1 + .1 * sin(k * PI);
      if (!hit && k > .7) { hit = true; onHit(); }
    });
    e.rx = e.rz = 0; e.y = 0; if (!quiet) land(e);
  }
  function destroy(e, from, power = 1) {
    if (!e) return;
    const i = st.ents.indexOf(e); if (i >= 0) st.ents.splice(i, 1);
    e.sq = -1;
    const big = e.type === E.Q || e.type === E.R, dx = from ? e.x - from.x : 0, dz = from ? e.z - from.z : 0, l = hypot(dx, dz) || 1;
    gfx.fx.shatter(e.x, e.y, e.z, Meshes.HEIGHT[MESH[e.type]], tint(e.side), power * (big ? 1.15 : .9), e.type === E.P ? 34 : big ? 74 : 52, [dx / l, dz / l]);
    gfx.fx.sparks(e.x, .5, e.z, gfx.COL.gold, big ? 34 : 16, 3.6);
    gfx.fx.wave(e.x, e.z, big ? 1.25 : .75); kick(big ? .5 : .26);
    au.play('hit', big);
  }
  function crumble(sq, quiet) {
    const w = st.walls.get(sq); if (!w) return; st.walls.delete(sq);
    const [x, z] = pos(sq); gfx.fx.shatter(x, 0, z, .9, [.2, .2, .23], .8, 40); gfx.fx.smoke(x, .2, z, [.5, .5, .55], 10, 1.4, .3); if (!quiet) { gfx.fx.wave(x, z, .8); kick(.22); au.play('hit', true); }
  }
  const credit = (e, n = 1) => { if (e) e.kills += n; };
  const clearSquare = (sq, by, power) => { const v = st.ents.find(q => q.sq === sq && q !== by); if (v) { destroy(v, by, power); credit(by); } else if (st.walls.has(sq)) crumble(sq); };

  /* col Mondo rotondo una mossa può uscire da un lato e rientrare dall'altro */
  function wraps(S, a, b) {
    if (!(S[E.PATCH] & E.PX.CYLINDER)) return false;
    const T = S.slice(); T[E.PATCH] &= ~E.PX.CYLINDER; let flat = false;
    E.eachTarget(T, a, S[a] >> 3, t => { if (t === b) flat = true; });
    return !flat;
  }
  async function travel(S, e, b, opt = {}) {
    if (e.held || !wraps(S, e.sq, b)) return hop(e, b, opt);
    const dir = (b & 7) < (e.sq & 7) ? 1 : -1, x0 = e.x, [x1, z1] = pos(b), z0 = e.z;
    au.play('warp'); await tween(.24, k => { e.x = lerp(x0, dir * 4.6, k); e.z = lerp(z0, (z0 + z1) / 2, k); e.y = .3 * k; e.s = 1 - k * .9; }, ease.in);
    gfx.fx.sparks(e.x, .5, e.z, [.1, .8, 1], 16, 2); e.x = -dir * 4.6; gfx.fx.sparks(e.x, .5, e.z, [.1, .8, 1], 16, 2);
    const z2 = e.z; let hit = false; e.sq = b;
    await tween(.28, k => { e.x = lerp(-dir * 4.6, x1, k); e.z = lerp(z2, z1, k); e.y = .3 * (1 - k); e.s = .1 + .9 * k; if (!hit && k > .7 && opt.onHit) { hit = true; opt.onHit(); } }, ease.out);
    e.s = 1; e.y = 0; land(e);
  }
  /* trascinare: il pezzo segue il dito sollevato dalla scacchiera, oscilla un poco e torna a casa se la mossa non vale */
  function carry(sq, x, z) { const e = at(sq); if (!e) return; if (!st.drag) st.drag = { e, x, z }; st.drag.x = max(-4.6, min(4.6, x)); st.drag.z = max(-4.8, min(4.8, z)); }
  function release() { if (st.drag) { st.drag.e.held = true; st.drag = null; } }
  function putBack() {
    if (!st.drag) return; const e = st.drag.e, [x1, z1] = pos(e.sq), x0 = e.x, z0 = e.z, y0 = e.y, a = e.rx, b = e.rz; st.drag = null; if (!st.ents.includes(e)) return;
    tween(.2, k => { e.x = lerp(x0, x1, k); e.z = lerp(z0, z1, k); e.y = lerp(y0, 0, k * k); e.rx = a * (1 - k); e.rz = b * (1 - k); }, ease.out);
  }
  function stepDrag(dt) {
    if (!st.drag) return; const { e, x, z } = st.drag, k = 1 - Math.exp(-dt * 24), vx = (x - e.x) * k, vz = (z - e.z) * k;
    e.x += vx; e.z += vz; e.y += (.5 - e.y) * (1 - Math.exp(-dt * 14)); const q = 1 - Math.exp(-dt * 10); e.rz += (max(-.35, min(.35, -vx * 1.6)) - e.rz) * q; e.rx += (max(-.35, min(.35, vz * 1.6)) - e.rx) * q;
  }
  async function promote(e, type) {
    au.play('promo'); api.onEvent('promote', { e, type });
    await tween(.3, k => { e.y = k * .7; e.ry += .35; e.sy = 1 + k * .3; }, ease.out);
    gfx.fx.glitter(e.x, .5, e.z, gfx.COL.gold, 60, 2.4); e.type = type; e.mesh = MESH[type]; const r = e.side ? PI : 0, a = e.ry % (2 * PI);
    await tween(.3, k => { e.y = .7 * (1 - k); e.ry = lerp(a, r, k); e.sy = 1.3 - .3 * k; }, ease.in); e.ry = r; land(e, 1.4);
  }
  const prop = p => { st.props.push(p); return p; }, unprop = p => { const i = st.props.indexOf(p); if (i >= 0) st.props.splice(i, 1); };

  // ---------- la regia di ogni mossa ----------
  async function play(S, m, D) {
    const ty = E.mType(m), a = E.mA(m), b = E.mB(m), c = E.mC(m), side = S[E.TURN], e = at(a), kingFalls = D[E.WIN] === side;
    st.sel = -1;
    if (ty === M.PASS) return wait(.3);
    if (kingFalls) return regicide(S, e, b, m);
    if (ty !== M.MOVE) { api.onEvent('special', { type: ty, side, sq: a }); au.play('special'); }
    switch (ty) {
      case M.MOVE: {
        await travel(S, e, b, S[b] ? { onHit: () => clearSquare(b, e) } : {});
        if ((S[a] & 7) === E.P && (D[b] & 7) !== E.P) await promote(e, D[b] & 7);
        break;
      }
      case M.EP: {
        focusOn(c); await wait(.5);
        const v = at(c); au.play('slash');
        await hop(e, b, { dur: .3, h: .18 }); const [vx, vz] = pos(c);
        for (let i = 0; i < 12; i++) gfx.fx.trail(vx + (i / 11 - .5) * 1.1, .5 + (i / 11 - .5) * .7, vz, gfx.COL.gold, .13);
        destroy(v, e); credit(e); if ((D[b] & 7) !== E.P) await promote(e, D[b] & 7); await wait(.28); break;
      }
      case M.FORK: {
        focusOn(b); await wait(.55);
        for (const s of [b, c]) {
          focusOn(s, { speed: 7 }); const [x, z] = pos(s), f = prop({ mesh: 'fork', x, y: 6, z, ry: cam.yaw + .3, rx: 0, s: 1.15, blob: .4 });
          await tween(.2, k => { f.y = lerp(6, .02, k); }, ease.in3); destroy(at(s), null, 1.15); credit(e); au.play('fork'); kick(.5);
          tween(.6, k => { f.rz = sin(k * 34) * .09 * (1 - k); }, ease.lin).then(() => tween(.3, k => { f.y = k * 7; }, ease.in)).then(() => unprop(f)); await wait(.36);
        }
        break;
      }
      case M.PIN: {
        const v = at(b), H = Meshes.HEIGHT[MESH[v.type]]; focusOn(b, { dist: 12 }); await wait(.45);
        const [x, z] = pos(b), n = prop({ mesh: 'nail', x, y: 6, z, s: 1.1, sx: 1.25 });
        await tween(.2, k => { n.y = lerp(6, H - .1, k); }, ease.in3); au.play('nail'); gfx.fx.sparks(x, H, z, [1, .9, .6], 26, 4); gfx.fx.wave(x, z, .8); kick(.3); v.sy = .78;
        tween(.4, k => { v.sy = lerp(.78, 1, k); v.sx = lerp(1.14, 1, k); }, ease.spring);
        await tween(.1, k => { n.y = lerp(H - .1, H - .74, k); }); unprop(n); v.nail = 1; await wait(.25); break;
      }
      case M.SKEWER: {
        focusOn([a, c, b], { dist: 14 });
        if ((c - a) * (b - a) < 0 || abs(c - a) > abs(b - a)) { // passa dal bordo del Mondo rotondo
          await wait(.4); await travel(S, e, c, { onHit: () => clearSquare(c, e, 1.2) }); au.play('slash'); const T = S.slice(); T[c] = S[a]; T[a] = 0; await travel(T, e, b, { onHit: () => clearSquare(b, e, 1.2) }); await wait(.2); break;
        }
        const x0 = e.x, z0 = e.z, [x1, z1] = pos(b), [cx, cz] = pos(c), d = hypot(x1 - x0, z1 - z0), dm = hypot(cx - x0, cz - z0), ux = (x1 - x0) / d, uz = (z1 - z0) / d;
        au.play('arm'); await tween(.42, k => { e.x = x0 - ux * .3 * k; e.z = z0 - uz * .3 * k; e.rx = -uz * -.3 * k; e.rz = ux * .3 * k; }, ease.out);
        let one = false, two = false; e.sq = b; au.play('slash');
        await tween(.3, k => { const q = lerp(-.3, d, k); e.x = x0 + ux * q; e.z = z0 + uz * q; e.rx = uz * .4 * (1 - k); e.rz = -ux * .4 * (1 - k); gfx.fx.trail(e.x, .4, e.z, tint(side), .24); if (!one && q > dm - .3) { one = true; clearSquare(c, e, 1.2); } if (!two && k > .9) { two = true; clearSquare(b, e, 1.2); } }, ease.in);
        e.rx = e.rz = 0; land(e, 1.5); await wait(.25); break;
      }
      case M.GAMBIT: {
        const p = at(b); focusOn([a, b]); await wait(.35); au.play('warp');
        tween(.45, k => { e.diss = k; e.y = k * .6; }, ease.in); await tween(.45, k => { p.diss = k; p.y = k * .8; p.ry += .2; }, ease.in);
        st.ents.splice(st.ents.indexOf(p), 1); gfx.fx.glitter(p.x, .3, p.z, gfx.COL.gold, 46, 2); gfx.fx.sparks(e.x, .5, e.z, gfx.COL.gold, 24, 2.5);
        e.x = p.x; e.z = p.z; e.sq = b; await tween(.4, k => { e.diss = 1 - k; e.y = (1 - k) * 1.4; e.ry = (side ? PI : 0) + (1 - k) * 5; }, ease.out); e.diss = 0; e.ry = side ? PI : 0; land(e, 1.6); await wait(.15); break;
      }
      case M.CASTLE: {
        const r = at(b); focusOn([a, b], { dist: 15 }); await wait(.3); au.play('swap'); const x0 = e.x, z0 = e.z, x1 = r.x, z1 = r.z, L = hypot(x1 - x0, z1 - z0) || 1, px = -(z1 - z0) / L, pz = (x1 - x0) / L, w = min(1.1, L * .3); e.sq = b; r.sq = a;
        await tween(.55, k => { const q = sin(k * PI); e.x = lerp(x0, x1, k) + px * w * q; e.z = lerp(z0, z1, k) + pz * w * q; r.x = lerp(x1, x0, k) - px * w * q; r.z = lerp(z1, z0, k) - pz * w * q; e.y = r.y = q * 1.1; e.ry = (side ? PI : 0) + k * 2 * PI; });
        e.ry = side ? PI : 0; e.y = r.y = 0; land(e); land(r); break;
      }
      case M.RAZOR: {
        focusOn(b); await wait(.5); au.play('slash');
        await hop(e, b, { dur: .22, quiet: true, onHit: () => clearSquare(b, e, 1.1) }); focusOn(c, { speed: 8 }); await wait(.16); au.play('slash');
        for (let i = 0; i < 8; i++) gfx.fx.trail(e.x, .2 + i * .12, e.z, [.6, .8, 1], .12);
        await travel(D, e, c, { dur: .24, onHit: S[c] && c !== a ? () => clearSquare(c, e, 1.1) : undefined }); if ((S[a] & 7) === E.P && (D[c] & 7) !== E.P) await promote(e, D[c] & 7); await wait(.15); break;
      }
      case M.WALL: {
        focusOn(b, { dist: 15 }); await wait(.45); for (const s of [...st.walls.keys()]) crumble(s, true);
        au.play('wall'); kick(.3); const up = [];
        for (const i of [0, -1, 1]) { const s = b + i; if (D[s] !== E.WALL) continue; const v = at(s); if (v) { destroy(v, null, 1.4); credit(e); } const w = { h: 0 }; st.walls.set(s, w); const [x, z] = pos(s); gfx.fx.smoke(x, 0, z, [.5, .5, .55], 12, 1.5, .26); up.push(tween(.5, k => { w.h = k; }, ease.back)); await wait(.1); }
        await Promise.all(up); kick(.35); gfx.fx.wave(pos(b)[0], pos(b)[1], 1.2); await wait(.2); break;
      }
      case M.FIRE: {
        const line = E.fireLine(S, a, E.mD(m)), [x1, z1] = pos(line[min(1, line.length - 1)]), [lx, lz] = pos(line[0]); let dx = lx - e.x, dz = lz - e.z; if (abs(dx) > 1.5) dx = -Math.sign(dx); const f = Math.atan2(-dx, -dz), r0 = e.ry;
        focusOn(line[min(2, line.length - 1)], { dist: 15.5, pitch: .5 }); st.nightGoal = 1; await tween(.5, k => { e.ry = lerp(r0, f, k); e.rx = -dz * .0; e.sy = 1 + .18 * k; }, ease.out); au.play('fire');
        tween(1.15, k => { for (let i = 0; i < 3; i++) gfx.fx.flame(e.x + dx * .3, 1.0, e.z + dz * .3, dx * 9, dz * 9, 1); e.sy = 1.18 - .1 * k; }, ease.lin);
        for (const s of line) { await wait(.085); const [x, z] = pos(s); st.burn[s] = 1.2; st.pulse = [x, .9, z, 5]; gfx.fx.flame(x, .1, z, dx * 2, dz * 2, 12); const v = at(s); if (v && v.side !== side && v.type !== E.K) { v.burn = 1; destroy(v, e, 1.1); credit(e); } else if (st.walls.has(s)) crumble(s); }
        await wait(.7); st.nightGoal = 0; const f1 = e.ry; await tween(.25, k => { e.ry = lerp(f1, r0, k); e.sy = lerp(1.08, 1, k); }); break;
      }
      case M.GHOST: {
        focusOn(b); await wait(.4); au.play('cloud'); gfx.fx.smoke(e.x, .6, e.z, [.9, .92, 1], 26, 1.2, .3, .6); tween(.4, k => (e.ghost = k));
        await hop(e, b, { dur: .7, h: 1.3, onHit: S[b] ? () => clearSquare(b, e) : undefined, quiet: true }); gfx.fx.smoke(e.x, .3, e.z, [.9, .92, 1], 22, 1.4, .3, .6); break;
      }
    }
    unfocus();
  }

  /* il Re cade: rallentatore, inquadratura bassa, e poi polvere */
  async function regicide(S, e, b, m) {
    if (e.held) { e.held = false; st.drag = { e }; putBack(); } // trascinato fin sul Re: torna indietro e prende la rincorsa
    const k = at(b); api.onEvent('cine', true); au.duck(.15); au.play('arm');
    const hides = y => { let n = 0; const dx = sin(y), dz = cos(y); for (const o of st.ents) if (o !== k && o !== e) { const px = o.x - k.x, pz = o.z - k.z, near = px * dx + pz * dz, off = abs(px * dz - pz * dx); if (near > .1 && near < 5.5 && off < 1.1) n += 1.1 - off; } return n; };
    const side = k.x > 0 ? 1 : -1; let yaw0 = 0, dir = 1, low = Infinity;
    for (const y of [.7, -.7, .2, -.2, 1.3, -1.3]) for (const d of [1, -1]) { const c = [0, .5, 1, 1.5].reduce((n, q) => n + hides(st.flip + y * side + d * q), 0) + abs(y - .7) * .2 + (d < 0 ? .1 : 0); if (c < low) { low = c; yaw0 = st.flip + y * side; dir = d; } }
    cine = { x: k.x, y: .75, z: k.z, dist: 6.4 * max(1, 1 / aspect()), pitch: .2, yaw: yaw0, sx: 0, sy: 0, speed: 3.2 }; await wait(.95, true);
    const spin = tween(3.6, q => { if (cine) cine.yaw = yaw0 + dir * q * 1.5; }, ease.lin, true);
    slow = calm ? 1 : .3;
    await travel(S, e, b, { dur: .55, h: .5, quiet: true, onHit: () => {
      slow = calm ? 1 : .12; au.play('king'); const i = st.ents.indexOf(k); if (i >= 0) st.ents.splice(i, 1); k.sq = -1; credit(e);
      for (const p of [.7, 1.2, 1.7]) gfx.fx.shatter(k.x, 0, k.z, 1.5, tint(k.side), p, 70, [0, 0]);
      gfx.fx.shatter(k.x, .9, k.z, .5, gfx.COL.gold, 1.2, 24); gfx.fx.sparks(k.x, .9, k.z, gfx.COL.gold, 80, 7); gfx.fx.wave(k.x, k.z, 2.4); st.flash = 1; st.flashCol = [1, .95, .85]; kick(1);
    } });
    if ((S[E.mA(m)] & 7) === E.P && E.mD(m)) { e.type = E.mD(m); e.mesh = MESH[e.type]; }
    tween(1.4, q => { slow = lerp(.12, 1, q); }, ease.in, true); await spin; slow = 1; api.onEvent('cine', false); au.duck(1, 1);
    cine = { x: e.x * .5, y: .6, z: e.z * .5, dist: 14 * max(1, .9 / aspect()), pitch: .3, yaw: yaw0 + dir * 1.5, sx: aspect() > 1.2 ? -.3 : 0, sy: aspect() > 1.2 ? 0 : -.4, speed: 1.6 };
  }
  async function intro() { // i pezzi piovono sulla scacchiera
    const es = [...st.ents].sort((p, q) => (p.side - q.side) || (p.sq - q.sq)); es.forEach(e => { e.y = 14; });
    let last; es.forEach((e, i) => { const d = .25 + (i % 16) * .045 + (e.type === E.P ? 0 : .12); last = wait(d).then(() => tween(.34, k => { e.y = 14 * (1 - k); }, ease.in)).then(() => { e.y = 0; if (i % 2 === 0) au.play('drum', i); gfx.fx.wave(e.x, e.z, .16); tween(.3, k => { e.sy = lerp(.8, 1, k); }, ease.spring); }); });
    await wait(1.55); await last;
  }

  // ---------- ogni fotogramma ----------
  const RING_Y = [.05, .115, .2, .27, .34], RING_R = [1.03, 1, .74, .64, .56], FOOT = { pawn: .31, knight: .345, bishop: .33, rook: .345, queen: .36, king: .375 };
  const NEUTRAL = [1, 1, 1];
  function items() {
    const L = [];
    if (shot === 'select') {
      for (let h = 0; h < 4; h++) { const on = st.heroPick === h, e = st.podium[h]; e.k += ((on ? 1 : 0) - e.k) * .14; const gap = kingGap(); L.push({ mesh: 'king' + h, side: 0, x: (h - 1.5) * gap, y: gfx.heightAt((h - 1.5) * gap, 0) + e.k * .12 + (on ? abs(sin(now * 2)) * .05 : 0), z: .4 + e.k * .9, ry: on ? now * .9 : .25, s: 1.12 + e.k * .3, blob: .6, glow: [1, .7, .2, e.k * .25 + (st.hov === h ? .3 : 0)] }); }
      return L;
    }
    for (const e of st.ents) {
      const base = MESH[e.type], sel = st.sel === e.sq, hv = st.hov === e.sq; e.lift += ((sel ? .2 : 0) - e.lift) * .25; e.glow += ((sel ? .8 : hv ? .35 : 0) - e.glow) * .25;
      const y = e.y + e.lift + (sel ? sin(now * 5) * .03 : 0) + gfx.heightAt(e.x, e.z) + (e.ghost ? (.14 + sin(now * 2) * .05) * e.ghost : 0);
      const pn = e.nail ? sin(now * 31 + e.id) * .012 : 0, ry = e.ry + (e.type === E.N ? .22 : 0) + (e.hero === 3 && e.type === E.K ? sin(now * .7) * .15 : 0);
      L.push({ mesh: e.mesh, side: e.side, x: e.x + pn, y, z: e.z, ry, rx: e.rx, rz: e.rz, sx: e.sx, sy: e.sy, s: e.s, blob: .56 * e.s, glow: [1, .68, .16, e.glow], ghost: e.ghost, burn: e.burn, diss: e.diss });
      for (let i = 0; i < min(5, e.kills); i++) L.push({ mesh: 'ring', x: e.x + pn, y: y + RING_Y[i] * e.sy, z: e.z, s: FOOT[base] / .352 * RING_R[i] * e.s, sx: e.sx, sy: 1, ghost: e.ghost, diss: e.diss, noShadow: true });
      if (e.nail) L.push({ mesh: 'nail', x: e.x + pn, y: y + Meshes.HEIGHT[base] - .74 + (1 - e.nail) * 3, z: e.z, s: 1.1, sx: 1.25, noShadow: e.nail < 1 });
    }
    for (const [s, w] of st.walls) { const [x, z] = pos(s); L.push({ mesh: 'wall', x, y: (w.h - 1) * 1.1 + gfx.heightAt(x, z), z, col: NEUTRAL, blob: .7 * w.h }); }
    return L.concat(st.props);
  }
  const SUNC = [1, .5, .03];
  function tiles() {
    const D = gfx.tileData, n = gfx.TS, sel = shot === 'select';
    for (let s = 0; s < 64; s++) {
      const r = s >> 3, f = s & 7, x = f - 3.5, z = 3.5 - r, o = s * n, c = st.S && !sel ? st.S[s] : 0, col = st.hlCol[s] || SUNC;
      st.burn[s] = max(0, st.burn[s] - dtLast * .45);
      D[o] = x; D[o + 1] = gfx.heightAt(x, z) + (st.hl[s] && st.hl[s] !== 4 && st.hl[s] !== 6 ? .035 : 0); D[o + 2] = z;
      D[o + 3] = (r + f) & 1; D[o + 4] = sel ? 0 : st.hl[s]; D[o + 5] = st.hov === s && st.hl[s] === 1 ? 1.7 : 1; D[o + 6] = st.burn[s];
      D[o + 7] = col[0]; D[o + 8] = col[1]; D[o + 9] = col[2]; D[o + 10] = E.isCenter[s] && !sel ? (c && c !== E.WALL ? (c >> 3 ? 2 : 1) : 0) : -1; D[o + 11] = !sel && st.hov === s ? 1 : 0;
    }
  }
  let dtLast = 0;
  function frame(raw) {
    const dt = raw * slow * hurry; dtLast = dt; now += raw;
    stepDrag(raw); stepTweens(dt, raw); gfx.update(dt); stepCamera(raw);
    st.night += (st.nightGoal - st.night) * min(1, raw * 5); st.pulse[3] *= Math.exp(-raw * 2.2); st.flash *= Math.exp(-raw * 3.2); st.ab *= Math.exp(-raw * 5); st.shake *= Math.exp(-raw * 6);
    st.cyl += ((st.S && st.S[E.PATCH] & E.PX.CYLINDER && shot !== 'select' ? 1 : 0) - st.cyl) * min(1, raw * 3);
  }
  function draw() {
    const j = st.shake * .22, q = now * 60, c = cam, cp = cos(c.pitch), eye = [c.x + sin(c.yaw) * cp * c.dist + sin(q * 1.1) * j, c.y + sin(c.pitch) * c.dist + sin(q * 1.7 + 1) * j, c.z + cos(c.yaw) * cp * c.dist];
    const set = !!st.room && shot === 'select', low = shot === 'select' ? -eye[1] / hypot(eye[1], cp * c.dist + 4.7) : 0; // dietro i Re il sole tramonta sul bordo della scacchiera
    tiles();
    gfx.render({ t: now, side: max(0, min(1, .5 + 2 * cos(c.yaw))), low, flat: st.room && (shot === 'board' || shot === 'lesson') ? 1 : 0, items: items(), cam: { eye, at: [c.x + sin(q * .9) * j * .5, c.y, c.z], fov: FOV, shift: [c.sx, c.sy] }, night: st.night, pulse: st.pulse, cyl: st.cyl, statues: !(st.room && shot === 'select'),
      sun: set ? [0, low, -1, .062] : st.room && shot === 'menu' ? [0, 0, -1, 0] : null, // su uno schermo stretto il sole grande si vedrebbe solo a spicchi
      post: { ab: st.ab, flash: min(.85, st.flash), flashCol: st.flashCol, sat: slow < 1 ? lerp(.55, 1, slow) : 1, vig: cine ? .5 : .3, dof: shot === 'board' && !cine ? .35 : .85, focus: shot === 'menu' ? .42 : shot === 'select' ? .62 : .5 } });
  }

  // ---------- puntamento ----------
  function pick(px, py, opts) {
    const r = gfx.ray(px, py);
    if (shot === 'select') { let b = -1, bd = Infinity; const gap = kingGap(); for (let h = 0; h < 4; h++) { const d = gfx.cylinderHit(r, (h - 1.5) * gap, .4 + (st.heroPick === h ? .9 : 0), .6, 2.3); if (d < bd) { bd = d; b = h; } } return b; }
    let best = -1, bd = Infinity, thin = -1, td = Infinity;
    for (const e of st.ents) { const H = Meshes.HEIGHT[MESH[e.type]] * .95; const d = gfx.cylinderHit(r, e.x, e.z, .31, H); if (d < bd) { bd = d; best = e.sq; } const t = gfx.cylinderHit(r, e.x, e.z, .18, H); if (t < td) { td = t; thin = e.sq; } }
    for (const s of st.walls.keys()) { const [x, z] = pos(s), d = gfx.cylinderHit(r, x, z, .42, 1); if (d < bd) { bd = d; best = s; } }
    const g = gfx.groundHit(r), gs = g && abs(g[0]) < 4 && abs(g[1]) < 4 ? Math.floor(4 - g[1]) * 8 + Math.floor(g[0] + 4) : -1;
    if (opts) { if (best >= 0 && opts.has(best)) return best; if (gs >= 0 && opts.has(gs) && (thin < 0 || thin === gs)) return gs; }
    return best >= 0 ? best : gs;
  }
  st.panel = 0; st.room = null; st.podium = [0, 1, 2, 3].map(() => ({ k: 0 }));

  const api = {
    st, carry, release, putBack, play, build, sync, intro, remember, at, pos, tween, wait, ease, frame, draw, pick, focusOn, unfocus, kick, desync: 0, onEvent: () => {},
    kingSpot(h, front) { const gap = kingGap(); return [(h - 1.5) * gap, 0, .4 + st.podium[h].k * .9 + (front ? .6 * (1.12 + st.podium[h].k * .3) : 0)]; },
    turnTo(yaw) { if (st.flip === yaw) return false; st.flip = yaw; spin = 0; return true; }, get moving() { return tweens.size > 0 || !!st.drag || !!cine || spin !== null || st.flash > .02 || st.shake > .02 || gfx.busy; }, get turning() { return spin !== null; }, // gira la scacchiera verso chi muove
    show(s) { shot = s; cine = null; spin = null; }, get shot() { return shot; }, get slow() { return slow; }, hurry(v) { hurry = v; },
    abort() { tweens.clear(); slow = 1; hurry = 1; cine = null; st.nightGoal = 0; st.props = []; st.drag = null; gfx.fx.clear(); },
    snapCam() { Object.assign(cam, aim()); }, cam,
  };
  return api;
};
