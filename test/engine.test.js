const test = require('node:test'), assert = require('node:assert');
const E = require('../src/engine.js');
const { M, PX, HEROES: H } = E, sq = E.sqOf;
const has = (S, m) => E.genMoves(S).includes(m);
const ofType = (S, t) => E.genMoves(S).filter(m => E.mType(m) === t);
const at = (S, n) => S[sq(n)];

test('posizione iniziale: 20 mosse, come negli scacchi', () => {
  const S = E.newGame(H.BERLIN, H.DRAGON);
  assert.equal(E.genMoves(S).filter(m => E.mType(m) === M.MOVE).length, 20);
});

test('perft classico a 3 semimosse = 8902 (senza speciali)', () => {
  const perft = (S, d) => {
    if (!d) return 1;
    let n = 0;
    for (const m of E.genMoves(S)) {
      if (E.mType(m) !== M.MOVE) continue;
      const D = E.apply(S, m), us = S[E.TURN];
      if (E.attacked(D, D[E.KP + us], 1 - us)) continue; // qui conto solo le mosse legali in Chess 1
      n += perft(D, d - 1);
    }
    return n;
  };
  assert.equal(perft(E.newGame(H.DRAGON, H.DRAGON), 3), 8902);
});

test('catturare il Re vince, ignorare lo scacco è permesso', () => {
  let S = E.fromText('Ke1 Ra8 ke8 ph7');
  S = E.apply(S, E.mv(M.MOVE, sq('a8'), sq('a7')));
  assert.equal(S[E.WIN], -1);
  S = E.fromText('Ke1 Ra8 ke8');
  assert.ok(E.inCheck(S, 1));
  S = E.apply(S, E.mv(M.MOVE, sq('a8'), sq('e8')));
  assert.equal(S[E.WIN], 0);
});

test('tempi: li dà solo il centro, tetto a 10, +1 a chi perde un pedone', () => {
  let S = E.newGame(H.CLOUD, H.CLOUD);
  assert.deepEqual([S[E.T], S[E.T + 1]], [1, 2]);
  S = E.apply(S, E.mv(M.MOVE, sq('e2'), sq('e4')));
  assert.equal(S[E.T + 1], 2);                         // il Rosso non ha caselle centrali: niente
  S = E.apply(S, E.mv(M.MOVE, sq('a7'), sq('a6')));
  assert.equal(S[E.T], 3);                             // Avorio: +1 presenza, +1 maggioranza
  S = E.apply(S, E.mv(M.MOVE, sq('a2'), sq('a3')));
  S = E.apply(S, E.mv(M.MOVE, sq('d7'), sq('d5')));
  assert.equal(S[E.T], 4);                             // centro conteso: solo +1
  S = E.fromText('Ke1 Pe4 ke8 pd5 pa7', { t0: 10, t1: 0, h0: 3, h1: 3 });
  S = E.apply(S, E.mv(M.MOVE, sq('e4'), sq('d5')));
  assert.equal(S[E.T + 1], 1);                         // gambetto
  assert.equal(S[E.T], 10);
});

test('la Berlinese: le speciali nemiche costano 1 in più e lei incassa la differenza', () => {
  const S = E.fromText('Ke1 Rh7 ke8 pa7', { t0: 3, h1: H.BERLIN });
  assert.equal(E.costOf(S, M.CASTLE, 0), 3);
  const D = E.apply(S, E.mv(M.CASTLE, sq('e1'), sq('h7')));
  assert.equal(D[E.T], 0); assert.equal(D[E.T + 1], 1);
});

test('le ultimate si usano una volta e tornano con il ciclo di patch', () => {
  let S = E.fromText('Ke1 Pa2 ke8 pa7', { t0: 10, h0: H.CLOUD });
  S[E.PLY] = 8;
  S = E.apply(S, E.mv(M.GHOST, sq('e1'), sq('f1')));
  assert.equal(S[E.USED], 1);
  S = E.apply(S, E.mv(M.MOVE, sq('e8'), sq('e7')));
  assert.equal(ofType(S, M.GHOST).length, 0);
  S = E.apply(S, E.mv(M.MOVE, sq('a2'), sq('a3')));
  S = E.apply(S, E.mv(M.MOVE, sq('e7'), sq('e8')));
  assert.equal(S[E.PLY], 12);
  assert.ok(ofType(S, M.GHOST).length > 0);
});

test('en passant: cattura qualunque pezzo accanto', () => {
  const S = E.fromText('Ke1 Pd4 ke8 qe4', { t0: 1 });
  const m = E.mv(M.EP, sq('d4'), sq('e5'), sq('e4'));
  assert.ok(has(S, m));
  const D = E.apply(S, m);
  assert.equal(at(D, 'e4'), 0); assert.equal(at(D, 'e5'), E.P); assert.equal(D[E.T], 0);
  assert.equal(ofType(E.fromText('Ke1 Pd4 ke8 qe4', { t0: 0 }), M.EP).length, 0);
});

test('forchetta: due catture, il cavallo non si muove', () => {
  const S = E.fromText('Ke1 Nd5 ka8 rc7 qe7', { t0: 3 });
  const [m] = ofType(S, M.FORK);
  const D = E.apply(S, m);
  assert.equal(at(D, 'c7') + at(D, 'e7'), 0); assert.equal(at(D, 'd5'), E.N); assert.equal(D[E.T], 0);
});

test('le mosse speciali non toccano mai il Re', () => {
  const S = E.fromText('Ke1 Nd5 kc7 qe7 Ba5 Rc1 pc5', { t0: 10, h0: H.DRAGON });
  for (const m of E.genMoves(S)) if (E.mType(m) !== M.MOVE) assert.equal(E.apply(S, m)[E.WIN], -1, E.notation(S, m));
});

test('inchiodatura: azione rapida, il pezzo resta fermo un turno e non difende', () => {
  let S = E.fromText('Ke1 Bb5 ke8 qd7 Pa2 ph7', { t0: 3 });
  S = E.apply(S, E.mv(M.PIN, sq('b5'), sq('d7')));
  assert.equal(S[E.TURN], 0, 'tocca ancora a me');
  assert.equal(E.attacked(S, sq('d1'), 1), false);
  S = E.apply(S, E.mv(M.MOVE, sq('a2'), sq('a3')));
  assert.equal(E.genMoves(S).filter(m => E.mA(m) === sq('d7')).length, 0);
  S = E.apply(S, E.mv(M.MOVE, sq('h7'), sq('h6')));
  assert.equal(S[E.PIN + sq('d7')], 0);
});

test('infilata: la torre trapassa due pezzi', () => {
  const S = E.fromText('Ke1 Ra1 kh8 pa4 ra7', { t0: 3 });
  const D = E.apply(S, E.mv(M.SKEWER, sq('a1'), sq('a7'), sq('a4')));
  assert.ok(has(S, E.mv(M.SKEWER, sq('a1'), sq('a7'), sq('a4'))));
  assert.equal(at(D, 'a4'), 0); assert.equal(at(D, 'a7'), E.R);
});

test('gambetto di donna: la regina va dove c’era il pedone', () => {
  const S = E.fromText('Ke1 Qd1 Ph6 ke8', { t0: 2 });
  const D = E.apply(S, E.mv(M.GAMBIT, sq('d1'), sq('h6')));
  assert.equal(at(D, 'h6'), E.Q); assert.equal(at(D, 'd1'), 0);
});

test('arrocco: scambio a distanza con una torre', () => {
  const S = E.fromText('Ke1 Rh7 ke8', { t0: 2 });
  const D = E.apply(S, E.mv(M.CASTLE, sq('e1'), sq('h7')));
  assert.equal(at(D, 'h7'), E.K); assert.equal(at(D, 'e1'), E.R); assert.equal(D[E.KP], sq('h7')); assert.equal(D[E.T], 0);
});

test('contropelo: cattura e poi muove ancora', () => {
  const S = E.fromText('Ke1 Nc3 kh8 pd5 rf6', { t0: 4, h0: H.BARBER });
  const D = E.apply(S, E.mv(M.RAZOR, sq('c3'), sq('d5'), sq('f6')));
  assert.ok(has(S, E.mv(M.RAZOR, sq('c3'), sq('d5'), sq('f6'))));
  assert.equal(at(D, 'f6'), E.N); assert.equal(at(D, 'd5'), 0); assert.equal(at(D, 'c3'), 0);
});

test('muro: schiaccia gli invasori, blocca le linee, si può sfondare', () => {
  let S = E.fromText('Ke1 ke8 re7 ph7 pd3', { t0: 5, h0: H.BERLIN });
  assert.ok(E.inCheck(S, 0));
  S = E.apply(S, E.mv(M.WALL, sq('e1'), sq('e3')));
  assert.equal(E.inCheck(S, 0), false);
  assert.equal(at(S, 'd3'), E.WALL); assert.equal(at(S, 'f3'), E.WALL);
  S = E.apply(S, E.mv(M.MOVE, sq('e7'), sq('e3')));
  assert.equal(at(S, 'e3'), E.R | 8);
});

test('fiammata: brucia i nemici lungo la linea, gli alleati no, un muro la ferma', () => {
  const S = E.fromText('Ke1 Pe2 qe3 re5 #e6 pe7 kh8', { t0: 6, h0: H.DRAGON });
  const D = E.apply(S, E.mv(M.FIRE, sq('e1'), 0, 0, 0));
  assert.equal(at(D, 'e2'), E.P); assert.equal(at(D, 'e3'), 0); assert.equal(at(D, 'e5'), 0); assert.equal(at(D, 'e6'), 0);
  assert.equal(at(D, 'e7'), E.P | 8);
  assert.equal(D[E.T], 2);                             // sangue caldo: +1 per cattura
});

test('testa fra le nuvole: il Re non si cattura per un turno', () => {
  let S = E.fromText('Ke1 rf8 ra2 ka8 pa7', { t0: 5, h0: H.CLOUD });
  S = E.apply(S, E.mv(M.GHOST, sq('e1'), sq('f1')));
  assert.equal(E.genMoves(S).some(m => E.mType(m) === M.MOVE && E.mB(m) === sq('f1')), false);
  S = E.apply(S, E.mv(M.MOVE, sq('a7'), sq('a6')));
  assert.equal(S[E.SHIELD], 0);
  assert.ok(E.inCheck(S, 0));
});

test('patch: cilindro, pedoni, regina accorciata', () => {
  let S = E.fromText('Ra1 Ke5 ke8', { patches: PX.CYLINDER });
  assert.ok(has(S, E.mv(M.MOVE, sq('a1'), sq('h1'))));
  S = E.fromText('Qa1 Ke1 kh8', { patches: PX.QUEEN_NERF });
  assert.ok(has(S, E.mv(M.MOVE, sq('a1'), sq('a4')))); assert.ok(!has(S, E.mv(M.MOVE, sq('a1'), sq('a5'))));
  S = E.fromText('Pe4 Ke1 kh8 pe5', { patches: PX.PAWN_PUNCH | PX.PAWN_BACK });
  assert.ok(has(S, E.mv(M.MOVE, sq('e4'), sq('e5')))); assert.ok(has(S, E.mv(M.MOVE, sq('e4'), sq('e3'))));
});

test('60 semimosse senza progressi: partita chiusa per inattività', () => {
  let S = E.fromText('Ke1 ke8');
  const go = (a, b) => (S = E.apply(S, E.mv(M.MOVE, sq(a), sq(b))));
  for (let i = 0; i < 15; i++) { go('e1', 'e2'); go('e8', 'e7'); go('e2', 'e1'); go('e7', 'e8'); }
  assert.equal(S[E.WIN], 2);
});

test('un Re senza esercito perde i poteri e il finale si vince', () => {
  let S = E.fromText('Ke1 ke8 pa7', { h1: H.CLOUD });
  assert.equal(E.kingRange(S, 1), 2);
  S = E.fromText('Kc3 Qd4 kg6', { h1: H.CLOUD, patches: PX.KING_BUFF });
  assert.equal(E.kingRange(S, 1), 1);
  for (const start of ['Kc3 Qd4 kg6', 'Kc3 Rd4 kf6', 'Ka1 Rh1 ke5']) {
    S = E.fromText(start);
    for (let i = 0; i < 100 && S[E.WIN] < 0; i++) S = E.apply(S, E.think(S, { ms: 60 }).move);
    assert.equal(S[E.WIN], 0, start);
  }
});

test('proprietà su partite casuali: attacked coincide con la generazione, stati sempre coerenti', () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let positions = 0;
  for (let g = 0; g < 250; g++) {
    let S = E.newGame(Math.floor(rnd() * 4), Math.floor(rnd() * 4));
    const road = E.roadmap(rnd);
    for (let i = 0; i < 140 && S[E.WIN] < 0; i++) {
      if (E.patchDue(S)) { const p = road[S[E.PLY] / 12 - 1]; if (p) S = E.applyPatch(S, p[rnd() < .5 ? 0 : 1]); }
      const ms = E.genMoves(S), us = S[E.TURN], before = S.slice();
      const takesKing = ms.some(m => E.mType(m) === M.MOVE && E.mB(m) === S[E.KP + 1 - us]);
      assert.equal(takesKing, !S[E.SHIELD + 1 - us] && E.attacked(S, S[E.KP + 1 - us], us));
      if (!ms.length) break;
      const quiet = ms.filter(m => E.mType(m) !== M.MOVE || E.mB(m) !== S[E.KP + 1 - us]);
      const spec = quiet.filter(m => E.mType(m) !== M.MOVE);
      const from = spec.length && rnd() < .5 ? spec : quiet.length ? quiet : ms;
      const m = from[Math.floor(rnd() * from.length)];
      const D = E.apply(S, m);
      assert.deepEqual(S, before, 'apply non deve toccare lo stato di partenza');
      for (let s = 0; s < 2; s++) {
        assert.ok(D[E.T + s] >= 0 && D[E.T + s] <= 10, 'tempi fuori scala');
        if (D[E.WIN] < 0) assert.equal(D[D[E.KP + s]], E.K | (s << 3), 'posizione del Re');
      }
      let army = [0, 0]; for (let s = 0; s < 64; s++) if (D[s] && D[s] !== E.WALL && (D[s] & 7) !== E.K) army[D[s] >> 3]++;
      assert.deepEqual(army, [D[E.ARMY], D[E.ARMY + 1]], 'conteggio esercito');
      for (let s = 0; s < 64; s++) if (D[E.PIN + s]) assert.ok(D[s] && D[s] !== E.WALL, 'inchiodatura su casella vuota');
      S = D; positions++;
    }
  }
  assert.ok(positions > 10000);
});

test('IA: prende il Re quando può, evita di perderlo, trova la forchetta', () => {
  let S = E.fromText('Ke1 Ra1 ka8 qe7');
  assert.equal(E.apply(S, E.think(S, { ms: 200 }).move)[E.WIN], 0);
  S = E.fromText('Ke1 Ph2 Pa2 re8 kb8');
  assert.equal(E.inCheck(E.apply(S, E.think(S, { ms: 200 }).move), 0), false);
  S = E.fromText('Kh2 Pg2 Ph3 Nd5 kh8 ph7 pg7 rc7 qe7', { t0: 3, h0: H.CLOUD });
  const r = E.think(S, { ms: 400 });
  assert.equal(E.mType(r.move), M.FORK);
});
