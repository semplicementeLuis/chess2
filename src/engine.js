/* Chess 2 — regole e IA.
   Niente DOM qui dentro: lo stesso file gira nella pagina, nel Web Worker e nei test Node.

   Lo stato è un solo Int16Array, così copiarlo durante la ricerca costa pochissimo.
   [0..63] scacchiera · [64..127] turni di inchiodatura · poi i campi qui sotto. */
const Engine = (() => {
  'use strict';

  // ---------- costanti ----------
  const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6, WALL = 7; // i rossi sono tipo|8
  const PIN = 64, T = 128, TURN = 130, HERO = 131, SHIELD = 133, WIN = 135,
        QUIET = 136, PATCH = 137, KP = 138, PLY = 140, USED = 141, ARMY = 143, SIZE = 145; // ARMY = pezzi rimasti oltre al Re
  const TEMPO_MAX = 10, QUIET_LIMIT = 60, PATCH_EVERY = 6, WALL_REACH = 5; // il Muro arriva fino alla quinta traversa

  const M = { MOVE: 0, EP: 1, FORK: 2, PIN: 3, SKEWER: 4, GAMBIT: 5, CASTLE: 6,
              RAZOR: 7, WALL: 8, FIRE: 9, GHOST: 10, PASS: 11 };

  const COST = [0, 1, 3, 3, 3, 2, 2, 4, 4, 6, 5, 0]; // indice = tipo di mossa

  const HEROES = { BARBER: 0, BERLIN: 1, DRAGON: 2, CLOUD: 3 };
  const ULT_OF = [M.RAZOR, M.WALL, M.FIRE, M.GHOST];

  const PX = { // bit delle patch
    PAWN_BACK: 1, BISHOP_FIX: 2, QUEEN_NERF: 4, KNIGHT_DLC: 8, ROOK_LIFT: 16, CYLINDER: 32,
    SALE: 64, OVERCLOCK: 128, PAWN_RUN: 256, EARLY_PROMO: 512, KING_BUFF: 1024, PAWN_PUNCH: 2048,
  };
  const PATCH_COUNT = 12;

  const CENTER = [27, 28, 35, 36]; // d4 e4 d5 e5
  const isCenter = new Uint8Array(64); CENTER.forEach(s => (isCenter[s] = 1));

  // ---------- geometria (0 = scacchiera normale, 1 = cilindro) ----------
  const DR = [1, 1, 0, -1, -1, -1, 0, 1], DF = [0, 1, 1, 1, 0, -1, -1, -1];
  const STEP = [0, 1].map(cyl => DR.map((dr, d) => {
    const a = new Int8Array(64);
    for (let s = 0; s < 64; s++) {
      const r = (s >> 3) + dr; let f = (s & 7) + DF[d];
      if (cyl) f = (f + 8) & 7;
      a[s] = r < 0 || r > 7 || f < 0 || f > 7 ? -1 : r * 8 + f;
    }
    return a;
  }));
  const jumps = (long, short) => [0, 1].map(cyl => {
    const all = [];
    for (let s = 0; s < 64; s++) {
      const l = new Set();
      for (const [a, b] of [[long, short], [short, long]])
        for (const i of [-1, 1]) for (const j of [-1, 1]) {
          const r = (s >> 3) + a * i; let f = (s & 7) + b * j;
          if (cyl) f = (f + 8) & 7;
          if (r >= 0 && r < 8 && f >= 0 && f < 8) l.add(r * 8 + f);
        }
      all.push([...l]);
    }
    return all;
  });
  const KNIGHT = jumps(2, 1), CAMEL = jumps(3, 1);

  // ---------- mosse come interi ----------
  const mv = (type, a, b = 0, c = 0, d = 0) => type | (a << 4) | (b << 10) | (c << 16) | (d << 22);
  const mType = m => m & 15, mA = m => (m >> 4) & 63, mB = m => (m >> 10) & 63,
        mC = m => (m >> 16) & 63, mD = m => (m >> 22) & 15;

  // ---------- stato ----------
  function emptyState(h0 = 0, h1 = 0) {
    const S = new Int16Array(SIZE);
    S[HERO] = h0; S[HERO + 1] = h1; S[WIN] = -1; S[KP] = -1; S[KP + 1] = -1;
    return S;
  }
  const BACK = [R, N, B, Q, K, B, N, R];
  function newGame(h0, h1) {
    const S = emptyState(h0, h1);
    for (let f = 0; f < 8; f++) {
      S[f] = BACK[f]; S[8 + f] = P; S[48 + f] = P | 8; S[56 + f] = BACK[f] | 8;
    }
    S[KP] = 4; S[KP + 1] = 60; S[ARMY] = S[ARMY + 1] = 15;
    S[T] = 1 + (h0 === HEROES.BARBER ? 3 : 0);
    S[T + 1] = 2 + (h1 === HEROES.BARBER ? 3 : 0); // chi muove per secondo parte con un tempo in più
    return S;
  }
  /* 'Ke1 Pd4 ke8 #c5' → maiuscole Avorio, minuscole Rosso, # muro */
  function fromText(text, { h0 = 0, h1 = 0, t0 = 0, t1 = 0, turn = 0, patches = 0 } = {}) {
    const S = emptyState(h0, h1);
    for (const tok of text.trim().split(/\s+/)) {
      const s = sqOf(tok.slice(1)), ch = tok[0];
      if (ch === '#') { S[s] = WALL; continue; }
      const type = ' PNBRQK'.indexOf(ch.toUpperCase()), red = ch !== ch.toUpperCase();
      S[s] = type | (red ? 8 : 0);
      if (type === K) S[KP + (red ? 1 : 0)] = s; else S[ARMY + (red ? 1 : 0)]++;
    }
    S[T] = t0; S[T + 1] = t1; S[TURN] = turn; S[PATCH] = patches;
    return S;
  }
  const sqOf = n => (n.charCodeAt(1) - 49) * 8 + n.charCodeAt(0) - 97;
  const sqName = s => String.fromCharCode(97 + (s & 7)) + ((s >> 3) + 1);
  const clone = S => S.slice();
  const typeOf = c => c & 7, sideOf = c => c >> 3;
  const isEnemy = (c, side) => c !== 0 && c !== WALL && (c >> 3) !== side;
  const isOwn = (c, side) => c !== 0 && c !== WALL && (c >> 3) === side;

  function costOf(S, type, side) {
    const c = COST[type] + (S[HERO + 1 - side] === HEROES.BERLIN && type !== M.MOVE && type !== M.PASS ? 1 : 0); // burocrazia
    return c > 1 && S[PATCH] & PX.SALE ? c - 1 : c;
  }
  /* un Re rimasto solo perde i suoi poteri: un passo alla volta */
  const kingRange = (S, side) => !S[ARMY + side] ? 1 : 1 + (S[HERO + side] === HEROES.CLOUD ? 1 : 0) + (S[PATCH] & PX.KING_BUFF ? 1 : 0);
  const promoRank = (S, side) => side === 0 ? (S[PATCH] & PX.EARLY_PROMO ? 6 : 7) : (S[PATCH] & PX.EARLY_PROMO ? 1 : 0);
  const isPromo = (S, side, s) => side === 0 ? (s >> 3) >= promoRank(S, 0) : (s >> 3) <= promoRank(S, 1);

  // ---------- spostamenti di un pezzo: chiama emit(casella, eCattura) ----------
  function eachTarget(S, s, side, emit) {
    const px = S[PATCH], cyl = px & PX.CYLINDER ? 1 : 0, step = STEP[cyl];
    const can = c => c === WALL || ((c >> 3) !== side && ((c & 7) !== K || !S[SHIELD + (1 - side)]));
    switch (S[s] & 7) {
      case P: {
        const fwd = side ? 4 : 0, back = side ? 0 : 4, home = side ? 6 : 1;
        const a = step[fwd][s];
        if (a >= 0) {
          if (!S[a]) {
            emit(a, false);
            const b = step[fwd][a];
            if (b >= 0 && !S[b] && ((s >> 3) === home || px & PX.PAWN_RUN)) emit(b, false);
          } else if (px & PX.PAWN_PUNCH && can(S[a])) emit(a, true);
        }
        const l = step[side ? 5 : 7][s], r = step[side ? 3 : 1][s];
        if (l >= 0 && S[l] && can(S[l])) emit(l, true);
        if (r >= 0 && S[r] && can(S[r])) emit(r, true);
        if (px & PX.PAWN_BACK) { const c = step[back][s]; if (c >= 0 && !S[c]) emit(c, false); }
        return;
      }
      case N: {
        for (const t of KNIGHT[cyl][s]) if (!S[t]) emit(t, false); else if (can(S[t])) emit(t, true);
        if (px & PX.KNIGHT_DLC) for (const t of CAMEL[cyl][s]) if (!S[t]) emit(t, false); else if (can(S[t])) emit(t, true);
        return;
      }
      case B:
        slide(S, s, side, 1, 2, 8, 0, step, can, emit);
        if (px & PX.BISHOP_FIX) for (let d = 0; d < 8; d += 2) { const t = step[d][s]; if (t >= 0 && !S[t]) emit(t, false); }
        return;
      case R: slide(S, s, side, 0, 2, 8, px & PX.ROOK_LIFT ? 1 : 0, step, can, emit); return;
      case Q: slide(S, s, side, 0, 1, px & PX.QUEEN_NERF ? 3 : 8, 0, step, can, emit); return;
      case K: slide(S, s, side, 0, 1, kingRange(S, side), 0, step, can, emit); return;
    }
  }
  function slide(S, s, side, d0, dd, range, lifts, step, can, emit) {
    for (let d = d0; d < 8; d += dd) {
      let t = s, left = lifts;
      for (let i = 0; i < range; i++) {
        t = step[d][t];
        if (t < 0 || t === s) break;
        const c = S[t];
        if (!c) { emit(t, false); continue; }
        if (can(c)) { emit(t, true); break; }
        if (left > 0 && c !== WALL && (c >> 3) === side) { left--; continue; }
        break;
      }
    }
  }

  /* il lato `by` può catturare in `sq` con una mossa normale? (i pezzi inchiodati non minacciano) */
  function attacked(S, sq, by) {
    const px = S[PATCH], cyl = px & PX.CYLINDER ? 1 : 0, step = STEP[cyl];
    const kn = N | (by << 3);
    for (const t of KNIGHT[cyl][sq]) if (S[t] === kn && !S[PIN + t]) return true;
    if (px & PX.KNIGHT_DLC) for (const t of CAMEL[cyl][sq]) if (S[t] === kn && !S[PIN + t]) return true;
    const qr = px & PX.QUEEN_NERF ? 3 : 8, kr = kingRange(S, by);
    for (let d = 0; d < 8; d++) {
      let t = sq, lifted = false;
      for (let i = 1; i <= 8; i++) {
        t = step[d][t];
        if (t < 0 || t === sq) break;
        const c = S[t];
        if (!c) continue;
        if (c === WALL || (c >> 3) !== by) break;
        const ty = c & 7;
        if (!S[PIN + t]) {
          if (ty === R && !(d & 1)) return true;
          if (!lifted) {
            if (ty === B && d & 1) return true;
            if (ty === Q && i <= qr) return true;
            if (ty === K && i <= kr) return true;
            if (ty === P && i === 1) {
              // d va da sq verso il pedone: il pedone cattura nella direzione opposta
              const capL = by ? 5 : 7, capR = by ? 3 : 1, fwd = by ? 4 : 0, o = (d + 4) & 7;
              if (o === capL || o === capR || (px & PX.PAWN_PUNCH && o === fwd)) return true;
            }
          }
        }
        if (px & PX.ROOK_LIFT && !(d & 1) && !lifted) { lifted = true; continue; }
        break;
      }
    }
    return false;
  }
  const inCheck = (S, side) => S[KP + side] >= 0 && !S[SHIELD + side] && attacked(S, S[KP + side], 1 - side);

  // ---------- generazione ----------
  const PROMOS = [Q, N, R, B];
  function genMoves(S, out = [], opt = 0) { // opt: 1 = solo catture, 2 = elenco ridotto per l'IA
    const side = S[TURN], caps = opt & 1;
    for (let s = 0; s < 64; s++) {
      const c = S[s];
      if (!c || c === WALL || (c >> 3) !== side || S[PIN + s]) continue;
      const pawn = (c & 7) === P;
      eachTarget(S, s, side, (t, cap) => {
        if (pawn && isPromo(S, side, t)) {
          if (opt) { out.push(mv(M.MOVE, s, t, 0, Q)); if (!caps) out.push(mv(M.MOVE, s, t, 0, N)); }
          else for (const p of PROMOS) out.push(mv(M.MOVE, s, t, 0, p));
        } else if (cap || !caps) out.push(mv(M.MOVE, s, t));
      });
    }
    genSpecials(S, out, opt);
    return out;
  }

  function genSpecials(S, out, opt = 0) {
    const side = S[TURN], foe = 1 - side, t = S[T + side], caps = opt & 1;
    const px = S[PATCH], cyl = px & PX.CYLINDER ? 1 : 0, step = STEP[cyl];
    const hero = S[HERO + side], k = S[KP + side];
    const can = ty => t >= costOf(S, ty, side);
    const prey = c => isEnemy(c, side) && (c & 7) !== K;
    const ep = can(M.EP), fork = can(M.FORK), pin = can(M.PIN) && !caps, skew = can(M.SKEWER),
          gamb = can(M.GAMBIT) && !caps;
    let pawns = null;

    for (let s = 0; s < 64; s++) {
      const c = S[s];
      if (!c || c === WALL || (c >> 3) !== side || S[PIN + s]) continue;
      switch (c & 7) {
        case P:
          if (ep) for (const [sd, dg] of side ? [[6, 5], [2, 3]] : [[6, 7], [2, 1]]) {
            const v = step[sd][s], to = step[dg][s];
            if (v >= 0 && to >= 0 && !S[to] && prey(S[v])) out.push(mv(M.EP, s, to, v));
          }
          break;
        case N:
          if (fork) {
            const l = KNIGHT[cyl][s].filter(x => prey(S[x]));
            if (px & PX.KNIGHT_DLC) for (const x of CAMEL[cyl][s]) if (prey(S[x])) l.push(x);
            for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) out.push(mv(M.FORK, s, l[i], l[j]));
          }
          break;
        case B:
          if (pin) for (let d = 1; d < 8; d += 2) {
            let x = step[d][s];
            while (x >= 0 && !S[x]) x = step[d][x];
            if (x >= 0 && prey(S[x]) && !S[PIN + x]) out.push(mv(M.PIN, s, x));
          }
          break;
        case R:
          if (skew) for (let d = 0; d < 8; d += 2) {
            let x = step[d][s], n = 0;
            while (x >= 0 && !S[x] && n++ < 8) x = step[d][x];
            if (x < 0 || x === s || !(prey(S[x]) || S[x] === WALL)) continue;
            let y = step[d][x]; n = 0;
            while (y >= 0 && !S[y] && n++ < 8) y = step[d][y];
            if (y >= 0 && y !== s && y !== x && prey(S[y])) out.push(mv(M.SKEWER, s, y, x));
          }
          break;
        case Q:
          if (gamb) {
            if (!pawns) { pawns = []; for (let x = 0; x < 64; x++) if (S[x] === (P | (side << 3))) pawns.push(x); }
            for (const x of pawns) out.push(mv(M.GAMBIT, s, x));
          }
          break;
        case K:
          if (!caps && can(M.CASTLE)) for (let x = 0; x < 64; x++)
            if (S[x] === (R | (side << 3)) && !S[PIN + x]) out.push(mv(M.CASTLE, s, x));
          break;
      }
    }
    if (k < 0) return out;
    const ult = ULT_OF[hero];
    if (S[USED + side] || !can(ult)) return out;

    if (ult === M.RAZOR) {
      for (let s = 0; s < 64; s++) {
        const c = S[s];
        if (!isOwn(c, side) || S[PIN + s]) continue;
        const first = [];
        eachTarget(S, s, side, (x, cap) => { if (cap && prey(S[x])) first.push(x); });
        for (const x of first) {
          const old = S[x];
          S[s] = 0; S[x] = c; // prova sul posto, poi rimetto tutto com'era
          eachTarget(S, x, side, (y, cap) => {
            if (cap ? (S[y] !== WALL && (S[y] & 7) !== K) : !caps) out.push(mv(M.RAZOR, s, x, y));
          });
          S[s] = c; S[x] = old;
        }
      }
    } else if (ult === M.WALL) {
      // vicino a casa: riempie le caselle vuote e schiaccia gli invasori
      for (let r = side ? 8 - WALL_REACH : 0; r < (side ? 8 : WALL_REACH); r++) for (let f = 1; f < 7; f++) {
        const s = r * 8 + f;
        let room = 0, hit = 0;
        for (let i = -1; i < 2; i++) { const q = S[s + i]; if (!q) room++; else if (prey(q)) hit++; }
        if (room + hit < 2 || (caps && !hit)) continue;
        if (opt & 2 && !hit && !(Math.abs((k & 7) - f) <= 1 && Math.abs((k >> 3) - r) === 1)) continue; // l'IA: colpire o riparare il Re
        out.push(mv(M.WALL, k, s));
      }
    } else if (ult === M.FIRE) {
      for (let d = 0; d < 8; d++) {
        if (fireLine(S, k, d).some(x => prey(S[x]))) out.push(mv(M.FIRE, k, 0, 0, d));
      }
    } else if (ult === M.GHOST) {
      eachTarget(S, k, side, (x, cap) => {
        if (cap ? ((S[x] === WALL || (S[x] & 7) !== K)) : !caps) out.push(mv(M.GHOST, k, x));
      });
    }
    return out;
  }

  /* la fiammata corre lungo tutta la linea; gli alleati sono ignifughi, un muro la ferma */
  function fireLine(S, k, d) {
    const step = STEP[S[PATCH] & PX.CYLINDER ? 1 : 0], l = [];
    let x = k;
    for (let i = 0; i < 7; i++) { x = step[d][x]; if (x < 0 || x === k) break; l.push(x); if (S[x] === WALL) break; }
    return l;
  }

  // ---------- esecuzione ----------
  const addTempo = (S, side, n) => { const v = S[T + side] + n; S[T + side] = v > TEMPO_MAX ? TEMPO_MAX : v; };

  function kill(S, sq, side) { // `side` è chi cattura
    const c = S[sq];
    S[sq] = 0; S[PIN + sq] = 0;
    if (!c || c === WALL) return;
    const ty = c & 7, owner = c >> 3;
    if (ty === K) { S[WIN] = side; S[KP + owner] = -1; return; }
    S[ARMY + owner]--;
    if (owner !== side) {
      if (ty === P) addTempo(S, owner, 1);                            // gambetto
      if (S[HERO + side] === HEROES.DRAGON) addTempo(S, side, 1);     // sangue caldo
    }
  }
  function shift(S, a, b, side) {
    S[b] = S[a]; S[a] = 0; S[PIN + b] = S[PIN + a]; S[PIN + a] = 0;
    if ((S[b] & 7) === K) S[KP + side] = b;
  }
  function autoPromote(S, sq, side, to = Q) {
    if ((S[sq] & 7) === P && isPromo(S, side, sq)) S[sq] = to | (side << 3);
  }

  function centerLead(S) { // >0 comanda l'Avorio, <0 il Rosso
    let n = 0;
    for (let i = 0; i < 4; i++) { const c = S[CENTER[i]]; if (c && c !== WALL) n += c >> 3 ? -1 : 1; }
    return n;
  }
  /* il centro è l'unica rendita: +1 se ne occupi almeno una casella, +1 se ne occupi più del nemico */
  function income(S, side) {
    let mine = 0, his = 0;
    for (let i = 0; i < 4; i++) { const c = S[CENTER[i]]; if (c && c !== WALL) { if (c >> 3 === side) mine++; else his++; } }
    return (mine ? 1 : 0) + (mine > his ? 1 : 0) + (S[PATCH] & PX.OVERCLOCK ? 1 : 0);
  }

  function apply(S, m, D = new Int16Array(SIZE)) {
    D.set(S);
    const side = S[TURN], ty = m & 15, a = mA(m), b = mB(m), c = mC(m), d = mD(m);
    let progress = (S[a] & 7) === P;
    if (ty !== M.MOVE && ty !== M.PASS) {
      D[T + side] -= costOf(S, ty, side);
      if (S[HERO + 1 - side] === HEROES.BERLIN) addTempo(D, 1 - side, 1); // dogana
    }
    if (ty >= M.RAZOR && ty <= M.GHOST) D[USED + side] = 1;
    switch (ty) {
      case M.MOVE:
        if (S[b]) { progress = true; kill(D, b, side); }
        shift(D, a, b, side); autoPromote(D, b, side, d || Q);
        break;
      case M.EP: kill(D, c, side); shift(D, a, b, side); autoPromote(D, b, side); break;
      case M.FORK: kill(D, b, side); kill(D, c, side); progress = true; break;
      case M.PIN: D[PIN + b] = 1; return D; // azione rapida: il turno non finisce
      case M.SKEWER: kill(D, c, side); kill(D, b, side); shift(D, a, b, side); progress = true; break;
      case M.GAMBIT: D[ARMY + side]--; D[b] = 0; D[PIN + b] = 0; shift(D, a, b, side); progress = true; break;
      case M.CASTLE: D[a] = S[b]; D[b] = S[a]; D[KP + side] = b; break;
      case M.RAZOR:
        kill(D, b, side); shift(D, a, b, side);
        if (D[c] && c !== b) kill(D, c, side);
        shift(D, b, c, side); autoPromote(D, c, side); progress = true; break;
      case M.WALL:
        for (let x = 0; x < 64; x++) if (D[x] === WALL) D[x] = 0; // esiste un solo Muro per volta
        for (let i = -1; i < 2; i++) {
          const q = D[b + i];
          if (!q) D[b + i] = WALL;
          else if (isEnemy(q, side) && (q & 7) !== K) { kill(D, b + i, side); D[b + i] = WALL; progress = true; }
        }
        break;
      case M.FIRE:
        for (const x of fireLine(S, a, d)) { const q = S[x]; if (q === WALL || (isEnemy(q, side) && (q & 7) !== K)) kill(D, x, side); }
        progress = true; break;
      case M.GHOST: if (S[b]) { progress = true; kill(D, b, side); } shift(D, a, b, side); D[SHIELD + side] = 1; break;
    }
    D[PLY]++;
    D[QUIET] = progress ? 0 : S[QUIET] + 1;
    if (D[WIN] >= 0) return D;
    endTurn(D, side);
    if (D[QUIET] >= QUIET_LIMIT || (D[QUIET] === 0 && tooFew(D))) D[WIN] = 2;
    return D;
  }
  function tooFew(S) { // due Re, o un solo pezzo leggero: nessuno può più vincere
    const n = S[ARMY] + S[ARMY + 1];
    if (n > 1) return false;
    for (let s = 0; s < 64; s++) { const t = S[s] & 7; if (S[s] && t !== K && t !== N && t !== B && S[s] !== WALL) return false; }
    return true;
  }
  function endTurn(D, side) {
    for (let s = 0; s < 64; s++) if (D[PIN + s] && D[s] >> 3 === side) D[PIN + s]--;
    const foe = 1 - side;
    D[TURN] = foe; D[SHIELD + foe] = 0;
    if (D[PLY] % (PATCH_EVERY * 2) === 0) D[USED] = D[USED + 1] = 0; // ogni ciclo di patch ricarica le ultimate
    addTempo(D, foe, income(D, foe));
  }

  // ---------- patch ----------
  const VAL = [0, 1, 3, 3, 5, 9, 0, 0];
  function material(S, side) { let v = 0; for (let s = 0; s < 64; s++) if (isOwn(S[s], side)) v += VAL[S[s] & 7]; return v; }
  const patchChooser = S => material(S, 0) < material(S, 1) ? 0 : 1; // parità: sceglie il Rosso
  const patchDue = S => S[WIN] < 0 && S[PLY] > 0 && S[PLY] % (PATCH_EVERY * 2) === 0;
  function applyPatch(S, i) { const D = S.slice(); D[PATCH] |= 1 << i; return D; }
  /* tutte le coppie della partita, decise all'inizio: la roadmap è pubblica */
  function roadmap(rnd = Math.random) {
    const l = [...Array(PATCH_COUNT).keys()];
    for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
    const out = []; for (let i = 0; i < l.length; i += 2) out.push([l[i], l[i + 1]]);
    return out;
  }

  // ---------- valutazione (centesimi di pedone, dal punto di vista di chi muove) ----------
  const CP = [0, 100, 325, 335, 490, 930, 0, 0];
  const TVAL = [0, 22, 46, 72, 92, 110, 126, 138, 148, 155, 160];
  const centr = new Int8Array(64);
  for (let s = 0; s < 64; s++) centr[s] = Math.round(7 - Math.abs((s >> 3) - 3.5) - Math.abs((s & 7) - 3.5)); // 0..6
  const PAWN_PST = [
    0, 0, 0, 0, 0, 0, 0, 0,
    6, 8, 4, -12, -12, 8, 8, 6,
    4, 2, 8, 6, 6, 0, 2, 4,
    0, 0, 12, 26, 26, 4, -6, -4,
    8, 8, 18, 34, 34, 12, 2, 4,
    28, 30, 36, 46, 46, 36, 30, 28,
    70, 74, 80, 86, 86, 80, 74, 70,
    0, 0, 0, 0, 0, 0, 0, 0];
  function rays(S, s, d0) { // caselle libere lungo le linee: mobilità a buon mercato
    const step = STEP[0]; let n = 0;
    for (let d = d0; d < 8; d += 2) for (let x = step[d][s]; x >= 0; x = step[d][x]) { n++; if (S[x]) break; }
    return n;
  }
  function evaluate(S) {
    let v = 0, heavy = 0;
    const px = S[PATCH], k0 = S[KP], k1 = S[KP + 1];
    let danger0 = 0, danger1 = 0;
    for (let s = 0; s < 64; s++) {
      const c = S[s];
      if (!c || c === WALL) continue;
      const ty = c & 7, red = c >> 3, r = s >> 3, f = s & 7, adv = red ? 7 - r : r;
      let x = CP[ty];
      const ek = red ? k0 : k1;
      const dist = Math.max(Math.abs((ek >> 3) - r), Math.abs((ek & 7) - f));
      switch (ty) {
        case P: {
          x += PAWN_PST[adv * 8 + f];
          if (px & PX.EARLY_PROMO) x += adv * adv * 2;
          if (px & (PX.PAWN_BACK | PX.PAWN_PUNCH | PX.PAWN_RUN)) x += 8;
          let free = true; // pedone passato
          for (let q = s + (red ? -8 : 8); q >= 0 && q < 64; q += red ? -8 : 8) if (S[q]) { free = false; break; }
          if (free && adv > 3) x += adv * 12;
          break;
        }
        case N: x += centr[s] * 7 - (adv ? 0 : 14) + (px & PX.KNIGHT_DLC ? 70 : 0); heavy += 3; break;
        case B: x += rays(S, s, 1) * 4 + (adv ? 12 : 0) + (px & PX.BISHOP_FIX ? 35 : 0); heavy += 3; break;
        case R: {
          x += rays(S, s, 0) * 3 + (px & PX.ROOK_LIFT ? 50 : 0); heavy += 5; break;
        }
        case Q: x += (rays(S, s, 0) + rays(S, s, 1)) - (px & PX.QUEEN_NERF ? 170 : 0); heavy += 9; break;
      }
      if (ty !== K && ty !== P && dist <= 3) { if (red) danger0 += (4 - dist) * (ty === Q ? 3 : 2); else danger1 += (4 - dist) * (ty === Q ? 3 : 2); }
      if (isCenter[s]) x += 8;
      if (S[PIN + s]) x -= 25 + (CP[ty] >> 4);
      v += red ? -x : x;
    }
    // Re: al sicuro finché ci sono pezzi pesanti, al centro nel finale
    const endg = heavy < 18;
    for (let side = 0; side < 2; side++) {
      const k = side ? k1 : k0; if (k < 0) continue;
      const adv = side ? 7 - (k >> 3) : k >> 3;
      let x = endg ? centr[k] * 9 : -adv * 16 - centr[k] * 5;
      const fw = side ? -8 : 8;
      if (!endg) for (let i = -1; i < 2; i++) {
        const f = (k & 7) + i, q = k + fw + i;
        if (f >= 0 && f < 8 && q >= 0 && q < 64) { const c = S[q]; if (isOwn(c, side)) x += 11; else if (c === WALL) x += 6; }
      }
      const dg = side ? danger1 : danger0;
      x -= endg ? dg * 2 : dg * dg >> 1 > 220 ? 220 : dg * dg >> 1;
      v += side ? -x : x;
    }
    // finale vinto: spingo il Re nemico al bordo e avvicino il mio
    if (heavy <= 14 && k0 >= 0 && k1 >= 0 && Math.abs(v) > 300) {
      const loser = v > 0 ? k1 : k0;
      const d = Math.abs((k0 >> 3) - (k1 >> 3)) + Math.abs((k0 & 7) - (k1 & 7));
      const bare = !S[ARMY + (v > 0 ? 1 : 0)];
      const push = bare ? (6 - centr[loser]) * 48 + (14 - d) * 18 : (6 - centr[loser]) * 14 + (14 - d) * 7;
      v += v > 0 ? push : -push;
    }
    v += TVAL[S[T]] - TVAL[S[T + 1]];
    v += (income(S, 0) - income(S, 1)) * 14 + (S[USED + 1] - S[USED]) * 30;
    return S[TURN] ? -v : v;
  }

  // ---------- ricerca ----------
  const INF = 30000, MATE = 29000;
  const zr = (() => { let x = 0x9e3779b9; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return x | 0; }; })();
  const Z1 = new Int32Array(64 * 16), Z2 = new Int32Array(64 * 16), ZX1 = new Int32Array(4096), ZX2 = new Int32Array(4096);
  for (let i = 0; i < Z1.length; i++) { Z1[i] = zr(); Z2[i] = zr(); }
  for (let i = 0; i < 4096; i++) { ZX1[i] = zr(); ZX2[i] = zr(); }
  const TTN = 1 << 18;
  const ttK = new Int32Array(TTN), ttM = new Int32Array(TTN), ttS = new Int16Array(TTN), ttD = new Int8Array(TTN), ttF = new Int8Array(TTN);
  let pool = null, hist = null, killers = null, nodes = 0, deadline = 0, stopped = false;
  let h1 = 0, h2 = 0;
  function hash(S) {
    let a = 0, b = 0;
    for (let s = 0; s < 64; s++) {
      const c = S[s];
      if (c) { a ^= Z1[s * 16 + c]; b ^= Z2[s * 16 + c]; }
      if (S[PIN + s]) { const i = s * 4 + S[PIN + s]; a ^= ZX1[i]; b ^= ZX2[i]; }
    }
    const x = 300 + S[T] * 11 + S[T + 1]; a ^= ZX1[x]; b ^= ZX2[x];
    const y = 600 + S[TURN] * 4 + S[SHIELD] * 2 + S[SHIELD + 1] + (S[USED] * 2 + S[USED + 1]) * 8; a ^= ZX1[y]; b ^= ZX2[y];
    h1 = a; h2 = b;
  }
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  function gain(S, m) { // stima di quanto materiale muove una mossa, per l'ordinamento
    const ty = m & 15, g = s => S[s] === WALL ? 15 : CP[S[s] & 7];
    switch (ty) {
      case M.MOVE: return g(mB(m)) + (mD(m) ? CP[mD(m)] - 100 : 0);
      case M.EP: return g(mC(m));
      case M.FORK: case M.SKEWER: return g(mB(m)) + g(mC(m));
      case M.RAZOR: return g(mB(m)) + (mC(m) === mA(m) ? 0 : g(mC(m)));
      case M.GHOST: return g(mB(m));
      case M.WALL: { let v = 0; for (let i = -1; i < 2; i++) { const x = mB(m) + i; if (isEnemy(S[x], S[TURN])) v += g(x); } return v; }
      case M.FIRE: { let v = 0; for (const x of fireLine(S, mA(m), mD(m))) if (isEnemy(S[x], S[TURN]) && (S[x] & 7) !== K) v += g(x); return v; }
    }
    return 0;
  }
  function order(S, ms, tt, ply) {
    const sc = new Array(ms.length);
    for (let i = 0; i < ms.length; i++) {
      const m = ms[i];
      let v;
      if (m === tt) v = 1e7;
      else {
        const g = gain(S, m);
        if (g) v = 1e5 + g * 10 - ((m & 15) === M.MOVE ? CP[S[mA(m)] & 7] : COST[m & 15] * 60);
        else if (m === killers[ply * 2] || m === killers[ply * 2 + 1]) v = 9e4;
        else v = hist[(m & 15) * 4096 + mA(m) * 64 + mB(m)];
      }
      sc[i] = v;
    }
    return sc;
  }
  function pick(ms, sc, i) {
    let b = i;
    for (let j = i + 1; j < ms.length; j++) if (sc[j] > sc[b]) b = j;
    if (b !== i) { const m = ms[b], s = sc[b]; ms[b] = ms[i]; sc[b] = sc[i]; ms[i] = m; sc[i] = s; }
    return ms[i];
  }

  const same = (D, side) => D[WIN] < 0 && D[TURN] === side; // la mossa non ha chiuso il turno

  function quiesce(ply, alpha, beta, qd) {
    const S = pool[ply];
    if ((++nodes & 1023) === 0 && now() > deadline) stopped = true;
    if (stopped) return 0;
    const side = S[TURN], foe = 1 - side;
    if (S[WIN] >= 0) return S[WIN] === 2 ? 0 : -INF + ply; // ha vinto chi ha appena mosso
    if (!S[SHIELD + foe] && attacked(S, S[KP + foe], side)) return INF - ply - 1;
    const chk = qd < 3 && attacked(S, S[KP + side], foe);
    let best = -INF + ply;
    if (!chk) {
      best = evaluate(S);
      if (best >= beta || ply > 40 || qd > 7) return best;
      if (best > alpha) alpha = best;
    }
    const stand = best, ms = genMoves(S, [], chk ? 2 : 3), sc = order(S, ms, 0, ply);
    for (let i = 0; i < ms.length; i++) {
      const m = pick(ms, sc, i);
      if (!chk && stand + gain(S, m) + 180 < alpha) continue;
      const D = apply(S, m, pool[ply + 1]);
      const v = same(D, side) ? quiesce(ply + 1, alpha, beta, qd + 1) : -quiesce(ply + 1, -beta, -alpha, qd + 1);
      if (stopped) return 0;
      if (v > best) { best = v; if (v > alpha) { alpha = v; if (v >= beta) break; } }
    }
    return best;
  }

  function search(ply, depth, alpha, beta, nullOk) {
    const S = pool[ply], side = S[TURN], foe = 1 - side;
    if (S[WIN] >= 0) return S[WIN] === 2 ? 0 : -INF + ply; // ha vinto chi ha appena mosso
    if (!S[SHIELD + foe] && attacked(S, S[KP + foe], side)) return INF - ply - 1;
    const chk = attacked(S, S[KP + side], foe);
    if (chk && ply < 24) depth++;
    if (depth <= 0) return quiesce(ply, alpha, beta, 0);
    if ((++nodes & 1023) === 0 && now() > deadline) stopped = true;
    if (stopped) return 0;

    hash(S);
    const idx = h2 & (TTN - 1), key = h1;
    let tt = 0;
    if (ttK[idx] === key) {
      tt = ttM[idx];
      if (ttD[idx] >= depth && beta - alpha === 1) {
        const v = ttS[idx], f = ttF[idx];
        if (Math.abs(v) < MATE && (f === 0 || (f === 1 && v >= beta) || (f === 2 && v <= alpha))) return v;
      }
    }
    if (nullOk && !chk && depth >= 3 && beta - alpha === 1 && evaluate(S) >= beta) {
      const D = pool[ply + 1]; D.set(S); D[PLY]++; endTurn(D, side);
      const v = -search(ply + 1, depth - 3, -beta, -beta + 1, false);
      if (stopped) return 0;
      if (v >= beta && v < MATE) return v;
    }
    const ms = genMoves(S, [], 2);
    if (!ms.length) ms.push(mv(M.PASS, 0));
    const sc = order(S, ms, tt, ply), a0 = alpha;
    let best = -INF, bm = 0;
    for (let i = 0; i < ms.length; i++) {
      const m = pick(ms, sc, i), loud = sc[i] >= 9e4;
      const D = apply(S, m, pool[ply + 1]);
      let v;
      if (same(D, side)) v = search(ply + 1, depth - (i > 3 ? 2 : 1), alpha, beta, true);
      else if (i === 0) v = -search(ply + 1, depth - 1, -beta, -alpha, true);
      else {
        let red = 0;
        if (!loud && !chk && depth >= 3 && i > 4) red = i > 18 ? 2 : 1;
        v = -search(ply + 1, depth - 1 - red, -alpha - 1, -alpha, true);
        if (red && v > alpha) v = -search(ply + 1, depth - 1, -alpha - 1, -alpha, true);
        if (v > alpha && v < beta) v = -search(ply + 1, depth - 1, -beta, -alpha, true);
      }
      if (stopped) return 0;
      if (v > best) {
        best = v; bm = m;
        if (v > alpha) {
          alpha = v;
          if (v >= beta) {
            if (!loud) {
              if (killers[ply * 2] !== m) { killers[ply * 2 + 1] = killers[ply * 2]; killers[ply * 2] = m; }
              const h = (m & 15) * 4096 + mA(m) * 64 + mB(m);
              hist[h] = Math.min(8e4, hist[h] + depth * depth * 8);
            }
            break;
          }
        }
      }
    }
    ttK[idx] = key; ttM[idx] = bm; ttS[idx] = best; ttD[idx] = depth;
    ttF[idx] = best >= beta ? 1 : best > a0 ? 0 : 2;
    return best;
  }

  /* opts: {ms, depth, noise, rnd}. noise = centesimi di pedone di distrazione */
  function think(S0, opts = {}) {
    const { ms: budget = 800, depth: maxD = 12, noise = 0, rnd = Math.random } = opts;
    if (!pool) pool = Array.from({ length: 64 }, () => new Int16Array(SIZE));
    hist = new Int32Array(12 * 4096 + 4096); killers = new Int32Array(160); nodes = 0; stopped = false;
    ttK.fill(0); ttD.fill(0);
    deadline = now() + budget;
    pool[0].set(S0);
    const root = genMoves(S0, [], 2).map(m => ({ m, v: 0, j: noise ? (rnd() + rnd() - 1) * noise : 0 }));
    if (!root.length) return { move: mv(M.PASS, 0), score: 0, depth: 0, nodes: 0 };
    const sc = order(S0, root.map(r => r.m), 0, 0);
    root.forEach((r, i) => (r.v = sc[i] + rnd() * 40)); // ordine un po' casuale: partite sempre diverse
    root.sort((a, b) => b.v - a.v);
    let best = root[0], score = 0, done = 0;
    for (let d = 1; d <= maxD; d++) {
      let alpha = -INF, cur = null, curV = -INF;
      for (let i = 0; i < root.length; i++) {
        const r = root[i];
        const D = apply(S0, r.m, pool[1]);
        let v;
        if (same(D, S0[TURN])) v = search(1, Math.max(1, d - 1), noise ? -INF : alpha, INF, true);
        else if (noise || i === 0) v = -search(1, d - 1, -INF, noise ? INF : -alpha, true);
        else {
          v = -search(1, d - 1, -alpha - 1, -alpha, true);
          if (v > alpha && !stopped) v = -search(1, d - 1, -INF, -alpha, true);
        }
        if (stopped) break;
        r.v = v;
        const adj = Math.abs(v) > MATE ? v : v + r.j;
        if (adj > curV) { curV = adj; cur = r; }
        if (v > alpha) alpha = v;
      }
      if (cur && (!stopped || cur !== best)) { if (!stopped || curV > score) { best = cur; score = curV; } }
      if (stopped) break;
      done = d;
      const bi = root.indexOf(best); root.splice(bi, 1); root.unshift(best);
      if (Math.abs(score) > MATE) break;
    }
    return { move: best.m, score: Math.round(score), depth: done, nodes };
  }

  /* quale delle due patch conviene a chi sceglie */
  function choosePatch(S, pair, chooser, ms = 200) {
    const val = i => { const D = applyPatch(S, i), r = think(D, { ms, depth: 4 }); return D[TURN] === chooser ? r.score : -r.score; };
    const a = val(pair[0]), b = val(pair[1]);
    return a >= b ? pair[0] : pair[1];
  }

  // ---------- supporto interfaccia ----------
  /* sequenze di clic che portano a una mossa: [[da, a], …] */
  function clicks(S, m) {
    const a = mA(m), b = mB(m), c = mC(m);
    switch (m & 15) {
      case M.FORK: return [[a, b, c], [a, c, b]];
      case M.RAZOR: return [[a, b, c]];
      case M.FIRE: return fireLine(S, a, mD(m)).map(x => [a, x]);
      default: return [[a, b]];
    }
  }
  const NAMES_IT = ['', '', 'C', 'A', 'T', 'D', 'R'];
  function notation(S, m, names = NAMES_IT) {
    const a = mA(m), b = mB(m), c = mC(m), n = sqName, L = names[S[a] & 7], x = S[b] ? 'x' : '';
    switch (m & 15) {
      case M.MOVE: {
        const p = (S[a] & 7) === P;
        return (p ? (x ? n(a)[0] : '') : L) + x + n(b) + (mD(m) ? '=' + names[mD(m)] : '');
      }
      case M.EP: return `${n(a)[0]}x${n(c)} e.p.`;
      case M.FORK: return `${names[N]}⋔${n(b)}+${n(c)}`;
      case M.PIN: return `${names[B]}⊥${n(b)}`;
      case M.SKEWER: return `${names[R]}»${n(c)}»${n(b)}`;
      case M.GAMBIT: return `${names[Q]}⇝${n(b)}`;
      case M.CASTLE: return '0-0 ' + n(b);
      case M.RAZOR: return `${L || n(a)[0]}x${n(b)}»${n(c)}`;
      case M.WALL: return `▦${n(b)}`;
      case M.FIRE: return `${names[K]}♨${n(a)}`;
      case M.GHOST: return `${names[K]}☁${x}${n(b)}`;
    }
    return '—';
  }

  return { P, N, B, R, Q, K, WALL, PIN, T, TURN, HERO, SHIELD, WIN, QUIET, PATCH, KP, PLY, USED, ARMY, SIZE,
    TEMPO_MAX, PATCH_EVERY, PATCH_COUNT, QUIET_LIMIT, M, COST, HEROES, ULT_OF, PX, CENTER, isCenter, STEP, KNIGHT, CAMEL,
    mv, mType, mA, mB, mC, mD, newGame, emptyState, fromText, sqOf, sqName, clone, typeOf, sideOf,
    costOf, kingRange, eachTarget, attacked, inCheck, genMoves, genSpecials, fireLine, apply, centerLead, income,
    material, patchChooser, patchDue, applyPatch, roadmap, evaluate, think, choosePatch, clicks, notation, MATE };
})();
if (typeof module !== 'undefined') module.exports = Engine;
