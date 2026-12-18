/* Chess 2 — stanze per giocare a distanza. Nessuna dipendenza, tutto in memoria: un riavvio chiude le stanze.
   Il server tiene la partita vera e accetta solo mosse legali; i due browser ricevono gli eventi con una richiesta
   che resta aperta finché non succede qualcosa.
   ev = elenco degli eventi della partita in corso: { by, m } una mossa, { by, px } una patch scelta. */
import { randomBytes, randomInt } from 'node:crypto';

const ABC = 'BCDFGHJKLMNPQRSTVWXZ23456789'; // senza vocali né segni che si confondono: il codice si può dettare
const DAY = 864e5;

export function createRooms(engine, { base = '/chess2/api/', hold = 25e3, gone = 9e3, ttl = DAY, max = 400, perIp = 20, misses = 40 } = {}) {
  const rooms = new Map(), hits = new Map();
  const is = (v, n) => Number.isInteger(v) && v >= 0 && v < n;
  class Bad extends Error { constructor(code, why) { super(why); this.code = code; } }

  // ---------- limiti ----------
  function limit(key, n, ms) { const t = Date.now(), h = hits.get(key); if (!h || h.until < t) hits.set(key, { n: 1, until: t + ms }); else if (++h.n > n) throw new Bad(429, 'slow'); }

  // ---------- partita ----------
  function begin(r) {
    const E = r.E; r.g++; r.ev = []; r.end = null; r.again = [false, false]; r.pxPly = -1; r.n = 0;
    r.heroes = [0, 1].map(s => r.seats.find(q => q.side === s).hero); r.road = E.roadmap(() => randomInt(1 << 30) / (1 << 30));
    r.S = E.newGame(...r.heroes); settle(r);
  }
  function settle(r) { // porta la partita fino alla prossima decisione di un giocatore
    const E = r.E; r.need = null;
    for (let i = 0; i < 8; i++) {
      if (r.S[E.WIN] >= 0) { r.end = { win: r.S[E.WIN], why: 'board' }; return; }
      if (E.patchDue(r.S) && r.pxPly !== r.S[E.PLY]) { r.pxPly = r.S[E.PLY]; r.pair = r.road[r.S[E.PLY] / 12 - 1]; if (r.pair) { r.need = { px: true, side: E.patchChooser(r.S) }; return; } }
      if (E.genMoves(r.S).length) { r.need = { side: r.S[E.TURN] }; return; }
      r.S = E.apply(r.S, E.mv(E.M.PASS, 0));
    }
  }
  function play(r, seat, b) {
    if (b.g !== r.g || !r.S) throw new Bad(409, 'sync');
    const past = r.ev[b.i]; // la stessa mossa rimandata dopo una caduta di rete: già fatta
    if (past && past.by === seat.side && past.m === b.m && past.px === b.px) return;
    if (r.end || b.i !== r.ev.length || !r.need || r.need.side !== seat.side) throw new Bad(409, 'sync');
    const E = r.E;
    if (r.need.px) { if (!r.pair.includes(b.px)) throw new Bad(409, 'sync'); r.S = E.applyPatch(r.S, b.px); r.ev.push({ by: seat.side, px: b.px }); }
    else { if (!Number.isInteger(b.m) || !E.genMoves(r.S).includes(b.m)) throw new Bad(409, 'sync'); r.S = E.apply(r.S, b.m); r.ev.push({ by: seat.side, m: b.m }); }
    settle(r); poke(r);
  }

  // ---------- stanze ----------
  const view = (r, seat, n) => ({ code: r.code, side: seat.side, g: r.g, v: r.v, on: bySide(r, q => q.on), left: bySide(r, q => q.left), again: r.again, end: r.end, heroes: r.heroes, road: r.road, n, ev: r.ev.slice(n) });
  const bySide = (r, f) => [0, 1].map(s => { const q = r.seats.find(z => z.side === s); return !!q && !!f(q); });
  function poke(r) { r.v++; r.t = Date.now(); for (const s of r.seats) s.wake?.(); }
  const sit = (side, hero) => ({ side, hero, token: randomBytes(16).toString('hex'), on: true, left: false, seen: Date.now(), wake: null });
  function find(code, ip) { const r = rooms.get(String(code).toUpperCase()); if (!r) { limit('miss ' + ip, misses, 6e4); throw new Bad(404, 'none'); } return r; }
  function who(r, b) { const s = r.seats.find(q => q.token === b.token); if (!s) throw new Bad(403, 'token'); return s; }

  async function poll(r, seat, b, res) {
    seat.wake?.('moved'); // la stessa poltrona aperta in un'altra scheda: resta l'ultima
    seat.seen = Date.now(); if (!seat.on) { seat.on = true; poke(r); }
    const news = () => r.v !== b.v || r.g !== b.g;
    let why = '';
    if (!news()) await new Promise(done => {
      const fin = w => { clearTimeout(t); if (seat.wake === fin) seat.wake = null; why = w || ''; done(); }, t = setTimeout(fin, hold);
      seat.wake = fin; res.on('close', () => { if (seat.wake === fin) { why = 'closed'; fin('closed'); } });
    });
    seat.seen = Date.now(); if (why === 'closed') return null; if (why === 'moved') return { moved: true };
    if (!rooms.has(r.code)) throw new Bad(404, 'none');
    return view(r, seat, b.g === r.g && is(b.n, r.ev.length + 1) ? b.n : 0);
  }

  const sweep = setInterval(() => {
    const t = Date.now();
    for (const r of rooms.values()) {
      if (t - r.t > ttl || r.seats.every(s => s.left)) { rooms.delete(r.code); for (const s of r.seats) s.wake?.(); continue; }
      let ch = false; for (const s of r.seats) if (s.on && !s.wake && t - s.seen > gone) { s.on = false; ch = true; } if (ch) { const k = r.t; poke(r); r.t = k; }
    }
    for (const [k, h] of hits) if (h.until < t) hits.delete(k);
  }, Math.min(3000, gone / 2)); sweep.unref();

  async function route(path, b, ip, res) {
    if (path === 'rooms') {
      if (!is(b.hero, 4) || !is(b.side, 2)) throw new Bad(400, 'bad');
      limit('new ' + ip, perIp, 6e5); if (rooms.size >= max) throw new Bad(503, 'full');
      let code; do code = Array.from({ length: 5 }, () => ABC[randomInt(ABC.length)]).join(''); while (rooms.has(code));
      const s = sit(b.side, b.hero), r = { code, E: engine(), seats: [s], g: 0, v: 1, t: Date.now(), ev: [], again: [false, false], end: null, heroes: null, road: null, S: null, need: null };
      rooms.set(code, r); return { code, token: s.token, side: s.side };
    }
    const [, code, act] = /^rooms\/([A-Za-z0-9]{5})\/(look|join|poll|play|quit|again|leave)$/.exec(path) || []; if (!act) throw new Bad(404, 'path');
    const r = find(code, ip);
    if (act === 'look') return { code: r.code, open: r.seats.length < 2 && !r.seats[0].left, hero: r.seats[0].hero, side: r.seats[0].side };
    if (act === 'join') {
      if (!is(b.hero, 4)) throw new Bad(400, 'bad'); if (r.seats.length > 1 || r.seats[0].left) throw new Bad(409, 'taken');
      const s = sit(1 - r.seats[0].side, b.hero); r.seats.push(s); begin(r); poke(r); return { code: r.code, token: s.token, side: s.side };
    }
    const seat = who(r, b);
    if (act === 'poll') return poll(r, seat, b, res);
    if (act === 'play') { play(r, seat, b); return { ok: true }; }
    if (act === 'quit') { if (r.S && !r.end && b.g === r.g) { r.end = { win: 1 - seat.side, why: 'quit' }; poke(r); } return { ok: true }; }
    if (act === 'again') { if (r.end && b.g === r.g) { r.again[seat.side] = true; if (r.again[0] && r.again[1]) { for (const s of r.seats) s.side = 1 - s.side; begin(r); } poke(r); } return { ok: true }; }
    seat.left = true; seat.on = false; if (r.S && !r.end) r.end = { win: 1 - seat.side, why: 'quit' }; // leave
    if (r.seats.every(s => s.left)) rooms.delete(r.code); poke(r); return { ok: true };
  }

  async function body(req) {
    if (!/^application\/json\b/.test(req.headers['content-type'] || '')) throw new Bad(415, 'json');
    let s = ''; for await (const c of req) { s += c; if (s.length > 2000) throw new Bad(413, 'big'); }
    try { const b = JSON.parse(s); if (b && typeof b === 'object') return b; } catch { /* sotto */ } throw new Bad(400, 'bad');
  }
  /* true se la richiesta era per le stanze */
  async function handle(req, res, pathname, headers = {}) {
    if (!pathname.startsWith(base)) return false;
    let code = 200, out;
    try {
      if (req.method !== 'POST') throw new Bad(405, 'post');
      out = await route(pathname.slice(base.length), await body(req), String(req.headers['cf-connecting-ip'] || req.socket.remoteAddress), res);
    } catch (e) { if (!(e instanceof Bad)) console.error('[rooms]', e); code = e.code >= 400 ? e.code : 500; out = { error: e instanceof Bad ? e.message : 'server' }; }
    if (res.destroyed || out === null) return true;
    const buf = Buffer.from(JSON.stringify(out)); res.writeHead(code, { ...headers, 'content-type': 'application/json', 'content-length': buf.length, 'cache-control': 'no-store' }); res.end(buf); return true;
  }
  return { handle, rooms, close: () => clearInterval(sweep) };
}
