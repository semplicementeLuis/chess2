/* Chess 2 — collegamento con la stanza (server/rooms.mjs). Una richiesta resta aperta finché non c'è una novità, poi se ne apre un'altra.
   Se la rete cade si riprova da soli: il server conserva la partita e le mosse sono numerate, quindi niente va perso o giocato due volte. */
const createNet = () => {
  const API = '/chess2/api/', sleep = ms => new Promise(r => setTimeout(r, ms));
  let s = null, waits = [];
  async function call(path, body, signal) {
    let r, d; try { r = await fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}), signal }); d = await r.json(); } catch (e) { throw { why: 'net' }; }
    if (!r.ok) throw { why: r.status >= 500 || r.status === 405 ? 'net' : d.error || 'net' }; return d;
  }
  const room = (act, body) => call(`rooms/${s.code}/${act}`, { token: s.token, ...body });
  const net = {
    onState: null, onLost: null, get s() { return s; },
    create: (hero, side) => call('rooms', { hero, side }), look: code => call(`rooms/${code}/look`), join: (code, hero) => call(`rooms/${code}/join`, { hero }),
    open({ code, token }) { net.close(); s = { code, token, g: 0, v: 0, ev: [], offline: false }; loop(s); },
    close() { if (!s) return; const a = s.abort; s = null; waits = []; if (a) a.abort(); },
    leave(o = s) { if (o) call(`rooms/${o.code}/leave`, { token: o.token }).catch(() => {}); if (o && s && o.code === s.code) net.close(); },
    at(g, i) { return new Promise(f => { waits.push({ g, i, f }); flush(); }); }, // l'evento numero i della partita g, quando arriva
    async play(g, i, what) { const me = s; for (let k = 0; s === me && me; k++) { try { return await room('play', { g, i, ...what }); } catch (e) { if (s !== me) return; if (e.why === 'sync') return net.resync(); if (e.why === 'none' || e.why === 'token') return; off(true); await sleep(Math.min(4000, 500 * (k + 1))); } } },
    resync() { if (s) { s.g = s.v = 0; s.ev = []; s.abort?.abort(); } },
    quit: () => room('quit', { g: s.g }).catch(() => {}), again: () => room('again', { g: s.g }),
  };
  const flush = () => { waits = waits.filter(w => { const e = s && s.g === w.g && s.ev[w.i]; if (e) w.f(e); return !e; }); };
  const off = v => { if (s && s.offline !== v) { s.offline = v; if (s.heroes !== undefined) net.onState(s, false); } };
  async function loop(me) {
    for (let k = 0; s === me;) {
      const g = me.g, n = me.ev.length, a = me.abort = new AbortController(), late = setTimeout(() => a.abort(), 35e3);
      try {
        const d = await call(`rooms/${me.code}/poll`, { token: me.token, g, n, v: me.v }, a.signal); if (s !== me) return; k = 0;
        if (d.moved) { net.close(); return net.onLost('moved', me); }
        if (me.g !== g) continue; // nel frattempo è stato chiesto di ricominciare
        const fresh = d.g !== g, more = fresh || d.ev.length > 0; me.ev = fresh ? d.ev : me.ev.concat(d.ev);
        for (const q of ['g', 'v', 'side', 'on', 'left', 'again', 'end', 'heroes', 'road']) me[q] = d[q]; me.offline = false;
        net.onState(me, fresh, more); flush();
      } catch (e) {
        if (s !== me) return; if (!e || !e.why) { console.error(e); await sleep(1000); continue; }
        if (e.why === 'none' || e.why === 'token') { net.close(); return net.onLost('none', me); }
        if (a.signal.aborted && !k) { k = 1; continue; } off(true); await sleep(Math.min(5000, 600 * ++k));
      } finally { clearTimeout(late); }
    }
  }
  const back = () => { if (s && !document.hidden) s.abort?.abort(); }; // al ritorno della rete o della pagina si ricontrolla subito
  addEventListener('online', back); document.addEventListener('visibilitychange', back);
  return net;
};
