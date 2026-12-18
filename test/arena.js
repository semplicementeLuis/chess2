/* Torneo IA contro IA, per misurare il bilanciamento.
   node test/arena.js [partite per accoppiamento] [ms per mossa] */
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const E = require('../src/engine.js');
const NAMES = ['Barbiere', 'Berlinese', 'Dragone', 'Bongcloud'];
function play(h0, h1, ms, strong) {
  let S = E.newGame(h0, h1); const road = E.roadmap(), used = new Array(12).fill(0), usedBy = [new Array(12).fill(0), new Array(12).fill(0)], patches = [], trace = [];
  while (S[E.WIN] < 0 && S[E.PLY] < 180) {
    if (E.patchDue(S)) { const p = road[S[E.PLY] / 12 - 1]; if (p) { const i = E.choosePatch(S, p, E.patchChooser(S), 20); patches.push(i); S = E.applyPatch(S, i); } }
    const side = S[E.TURN];
    if (S[E.PLY] % 30 === 0) trace.push(E.material(S, 0) + '/' + E.material(S, 1));
    const r = E.think(S, { ms: strong && side !== strong.side ? strong.ms : ms, noise: S[E.PLY] < 6 ? 40 : 0 });
    used[E.mType(r.move)]++; usedBy[side][E.mType(r.move)]++;
    S = E.apply(S, r.move);
  }
  const left = []; for (let i = 0; i < 64; i++) if (S[i]) left.push((S[i] === 7 ? '#' : S[i] >> 3 ? ' pnbrqk'[S[i] & 7] : ' PNBRQK'[S[i]])); return { trace, left: left.sort().join(''), h0, h1, win: S[E.WIN], ply: S[E.PLY], used, usedBy, patches };
}
if (isMainThread) {
  const n = +process.argv[2] || 4, ms = +process.argv[3] || 30;
  const jobs = []; for (let i = 0; i < n; i++) for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) if (!process.env.HERO || (a === +process.env.HERO) !== (b === +process.env.HERO)) jobs.push([a, b]);
  const res = []; let live = 0;
  const cpus = Math.max(2, require('os').cpus().length - 2);
  for (let c = 0; c < cpus; c++) {
    const w = new Worker(__filename, { workerData: { ms } }); live++;
    const next = () => { const j = jobs.pop(); w.postMessage(j || null); if (!j) { live--; if (!live) report(res); } };
    w.on('message', r => { res.push(r); next(); }); next();
  }
} else {
  parentPort.on('message', j => { if (!j) process.exit(0); parentPort.postMessage(play(j[0], j[1], workerData.ms)); });
}
function report(res) {
  const pc = (a, b) => (b ? Math.round(100 * a / b) + '%' : '—');
  const w = res.filter(r => r.win === 0).length, r = res.filter(r => r.win === 1).length;
  console.log(`partite ${res.length} · Avorio ${pc(w, res.length)} · Rosso ${pc(r, res.length)} · patte ${pc(res.length - w - r, res.length)}`);
  const pl = res.map(r => r.ply).sort((a, b) => a - b);
  console.log(`durata in turni: mediana ${pl[pl.length >> 1] / 2}, 10° ${pl[Math.floor(pl.length * .1)] / 2}, 90° ${pl[Math.floor(pl.length * .9)] / 2}`);
  if (process.env.V) res.filter(r => r.ply >= 150).slice(0, 16).forEach(r => console.log(`${NAMES[r.h0]}-${NAMES[r.h1]} ${r.win} t${r.ply / 2}  ${r.trace.join('  ')}  ${r.left} patch ${r.patches}`));
  if (process.env.V) console.log('patte: ' + res.filter(r => r.win === 2).map(r => r.left).slice(0, 14).join(' '));
  for (let h = 0; h < 4; h++) {
    const g = res.filter(x => (x.h0 === h) !== (x.h1 === h)); let s = 0, u = 0;
    for (const x of g) { const side = x.h0 === h ? 0 : 1; s += x.win === side ? 1 : x.win === 2 ? .5 : 0; u += x.usedBy[side][E.ULT_OF[h]]; }
    console.log(`${NAMES[h].padEnd(10)} punti ${pc(s, g.length)}  (${g.length} partite, ultimate ${(u / g.length).toFixed(1)} a partita)`);
  }
  const tot = new Array(12).fill(0); res.forEach(r => r.used.forEach((v, i) => (tot[i] += v)));
  const nm = Object.keys(E.M); console.log('uso a partita: ' + nm.map((k, i) => `${k} ${(tot[i] / res.length).toFixed(1)}`).join(' · '));
}

