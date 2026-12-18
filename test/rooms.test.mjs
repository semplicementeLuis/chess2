import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { createRooms } from '../server/rooms.mjs';
const E = createRequire(import.meta.url)('../src/engine.js');

async function boot(opts) {
  const R = createRooms(() => E, opts), s = createServer((q, r) => R.handle(q, r, new URL(q.url, 'http://x').pathname)); await new Promise(f => s.listen(0, '127.0.0.1', f));
  const call = async (p, b = {}) => { const r = await fetch(`http://127.0.0.1:${s.address().port}/chess2/api/${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); return { code: r.status, ...(await r.json()) }; };
  return { R, call, stop: () => { R.close(); s.closeAllConnections(); s.close(); } };
}
test('stanza: creare, guardare, entrare, terzo escluso', async () => {
  const { call, stop } = await boot(); const R = await call('rooms', { hero: 0, side: 1 }); const c = R.code;
  assert.match(c, /^[B-Z2-9]{5}$/); assert.equal((await call(`rooms/${c.toLowerCase()}/look`)).open, true);
  const j = await call(`rooms/${c}/join`, { hero: 2 }); assert.equal(j.side, 0); assert.equal((await call(`rooms/${c}/join`, { hero: 2 })).error, 'taken'); assert.equal((await call('rooms/BBBBB/join', { hero: 2 })).error, 'none');
  const p = await call(`rooms/${c}/poll`, { token: j.token, g: 0, n: 0, v: 0 }); assert.deepEqual(p.heroes, [2, 0]); assert.equal(p.g, 1); assert.ok(!JSON.stringify(p).includes(R.token)); stop();
});
test('mosse: solo legali, solo al proprio turno, ripetizioni innocue', async () => {
  const { call, stop } = await boot(); const a = await call('rooms', { hero: 0, side: 0 }), c = a.code, b = await call(`rooms/${c}/join`, { hero: 1 });
  const m = E.genMoves(E.newGame(0, 1))[0], P = (t, o) => call(`rooms/${c}/play`, { token: t, g: 1, ...o });
  assert.equal((await P(b.token, { i: 0, m })).code, 409); assert.equal((await P(a.token, { i: 0, m: 999999 })).code, 409); assert.equal((await P('x', { i: 0, m })).code, 403);
  const v = (await call(`rooms/${c}/poll`, { token: b.token, g: 0, n: 0, v: 0 })).v, waiting = call(`rooms/${c}/poll`, { token: b.token, g: 1, n: 0, v });
  assert.equal((await P(a.token, { i: 0, m })).ok, true); assert.equal((await P(a.token, { i: 0, m })).ok, true);
  const got = await waiting; assert.deepEqual(got.ev, [{ by: 0, m }]); stop();
});
test('partite intere: server e copia locale restano uguali, patch comprese, poi rivincita a colori scambiati', async () => {
  const { R, call, stop } = await boot(); let px = 0;
  for (let k = 0; k < 6; k++) {
    const a = await call('rooms', { hero: k % 4, side: 0 }), c = a.code, b = await call(`rooms/${c}/join`, { hero: (k + 1) % 4 }), tok = [a.token, b.token];
    const s0 = await call(`rooms/${c}/poll`, { token: a.token, g: 0, n: 0, v: 0 }); let S = E.newGame(...s0.heroes), i = 0, pxPly = -1, guard = 0;
    while (S[E.WIN] < 0 && guard++ < 260) {
      if (E.patchDue(S) && pxPly !== S[E.PLY]) { pxPly = S[E.PLY]; const p = s0.road[S[E.PLY] / 12 - 1]; if (p) { const w = E.patchChooser(S); assert.equal((await call(`rooms/${c}/play`, { token: tok[w], g: 1, i: i++, px: p[guard & 1] })).ok, true); S = E.applyPatch(S, p[guard & 1]); px++; } }
      const ms = E.genMoves(S); if (!ms.length) { S = E.apply(S, E.mv(E.M.PASS, 0)); continue; }
      const cap = ms.filter(m => E.mType(m) !== E.M.MOVE || S[E.mB(m)]), m = (cap.length && guard % 3 ? cap : ms)[(guard * 7919 + k) % (cap.length && guard % 3 ? cap.length : ms.length)];
      assert.equal((await call(`rooms/${c}/play`, { token: tok[S[E.TURN]], g: 1, i: i++, m })).ok, true); S = E.apply(S, m);
    }
    assert.deepEqual([...R.rooms.get(c).S], [...S]); if (S[E.WIN] < 0) await call(`rooms/${c}/quit`, { token: tok[0], g: 1 });
    await call(`rooms/${c}/again`, { token: tok[0], g: 1 }); await call(`rooms/${c}/again`, { token: tok[1], g: 1 });
    const n = await call(`rooms/${c}/poll`, { token: tok[0], g: 1, n: 3, v: 0 }); assert.equal(n.g, 2); assert.equal(n.side, 1); assert.deepEqual(n.ev, []); assert.equal(n.end, null);
  }
  assert.ok(px > 3, 'nessuna patch provata'); stop();
});
test('presenza, abbandono, seconda scheda, limiti', async () => {
  const { R, call, stop } = await boot({ hold: 300, gone: 400, perIp: 3, misses: 4 }); const a = await call('rooms', { hero: 0, side: 0 }), c = a.code, b = await call(`rooms/${c}/join`, { hero: 1 });
  let s = await call(`rooms/${c}/poll`, { token: a.token, g: 0, n: 0, v: 0 }); const t0 = Date.now(); while (s.on[1] && Date.now() - t0 < 4000) s = await call(`rooms/${c}/poll`, { token: a.token, g: 1, n: 0, v: s.v });
  assert.equal(s.on[1], false); const p1 = call(`rooms/${c}/poll`, { token: a.token, g: 1, n: 0, v: s.v }); await new Promise(r => setTimeout(r, 60)); const p2 = call(`rooms/${c}/poll`, { token: a.token, g: 1, n: 0, v: s.v }); assert.equal((await p1).moved, true); await p2;
  await call(`rooms/${c}/leave`, { token: b.token }); s = await call(`rooms/${c}/poll`, { token: a.token, g: 1, n: 0, v: 0 }); assert.deepEqual(s.end, { win: 0, why: 'quit' }); assert.equal(s.left[1], true);
  await call(`rooms/${c}/leave`, { token: a.token }); assert.equal(R.rooms.size, 0);
  await call('rooms', { hero: 0, side: 0 }); await call('rooms', { hero: 0, side: 0 }); assert.equal((await call('rooms', { hero: 0, side: 0 })).code, 429);
  let last; for (let i = 0; i < 6; i++) last = await call('rooms/BBBBB/look'); assert.equal(last.code, 429); stop();
});
