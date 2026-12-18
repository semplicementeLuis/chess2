/* Chess 2 — dati di gioco (icone, lezioni, livelli, trofei) collegati a I18N */
const DATA = (() => {
  const { M, HEROES: H } = Engine;

  const icon = {
    ep: '<path d="M5 19 18 6M18 6h-7M18 6v7"/><path d="m4 6 5 5M9 6l-5 5"/>',
    fork: '<path d="M12 21v-8M7 3v5a5 5 0 0 0 10 0V3M12 3v10"/>',
    pin: '<path d="M8 4h8M12 4v12l-1.2 3h2.4L12 16M5 21h14"/>',
    skewer: '<path d="M2 12h3M9.6 12h3.2M17.4 12H22m0 0-3-3m3 3-3 3"/><circle cx="7.3" cy="12" r="2.4"/><circle cx="15.1" cy="12" r="2.4"/>',
    gambit: '<path d="M4 8l3 7h10l3-7-4.5 3L12 5l-3.5 6zM7 19h10"/>',
    castle: '<path d="M4 9h13m0 0-3.5-3.5M17 9l-3.500 3.500M20 16H7m0 0 3.500-3.500M7 16l3.500 3.500"/>',
    razor: '<path d="M3 8c5-3 11-3 18 1-6 3-12 3.500-18 2zM3 11l3 9 3-1-1.500-7.500"/>',
    wall: '<path d="M3 6h18v13H3zM3 10.500h18M3 15h18M9 6v4.500M15.500 6v4.500M6.500 10.500V15M12.500 10.500V15M18 10.500V15M9 15v4M15.500 15v4"/>',
    fire: '<path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2.500 1.500-4 2.500-5 .3 1.500 1 2.500 2 3C10.500 9 10.500 6 12 3z"/>',
    cloud: '<path d="M7 18a4 4 0 0 1-.5-8A5.500 5.500 0 0 1 17 9.500a4.300 4.300 0 0 1 0 8.500z"/>',
  };

  const specialMeta = {
    [M.EP]: { key: 'ep', glyph: '♟', icon: icon.ep },
    [M.FORK]: { key: 'fork', glyph: '♞', icon: icon.fork },
    [M.PIN]: { key: 'pin', glyph: '♝', icon: icon.pin, quick: true },
    [M.SKEWER]: { key: 'skewer', glyph: '♜', icon: icon.skewer },
    [M.GAMBIT]: { key: 'gambit', glyph: '♛', icon: icon.gambit },
    [M.CASTLE]: { key: 'castle', glyph: '♚', icon: icon.castle },
    [M.RAZOR]: { key: 'razor', ult: true, glyph: '♚', icon: icon.razor },
    [M.WALL]: { key: 'wall', ult: true, glyph: '♚', icon: icon.wall },
    [M.FIRE]: { key: 'fire', ult: true, glyph: '♚', icon: icon.fire },
    [M.GHOST]: { key: 'ghost', ult: true, glyph: '♚', icon: icon.cloud },
  };

  const lessonMeta = [
    { board: 'Ke1 Pf2 Pg2 Ph2 Rd1 kd8 pa7 pb7 pc7', ok: (m, a, b) => b[Engine.WIN] === 0 },
    { board: 'Ke1 Qd1 Ra1 Rh1 Pd2 Pe2 Pc2 Pf2 ke8 qd8 pd7 pe7', t0: 0, ok: (m, a, b) => Engine.centerLead(b) > 0 },
    { board: 'Ke1 Pe5 Pf2 Pg2 ke8 qd5 pa7 pf7', t0: 1, ok: m => Engine.mType(m) === M.EP },
    { board: 'Kg1 Pf2 Pg2 Ph2 Nd5 kg8 pf7 pg7 ph7 rc7 qe7', t0: 3, ok: m => Engine.mType(m) === M.FORK },
    { board: 'Kg1 Pf2 Pg2 Ph2 Bb5 Re1 kg8 pf7 pg7 ph7 qe5 nc6', t0: 3, ok: (m, a, b) => Engine.mType(m) === M.MOVE && b[Engine.PIN + Engine.sqOf('c6')] >= 0 && Engine.typeOf(a[Engine.mB(m)]) === Engine.Q && a[Engine.PIN + Engine.sqOf('c6')] > 0, partial: m => Engine.mType(m) === M.PIN },
    { board: 'Kg1 Pf2 Pg2 Ph2 Ra1 kg8 pf7 pg7 ph7 na5 qa8', t0: 3, ok: m => Engine.mType(m) === M.SKEWER },
    { board: 'Kg1 Qd1 Pf2 Pg2 Ph6 Pb3 kg8 pf7 pg6 rd8 rf8', t0: 2, ok: m => Engine.mType(m) === M.GAMBIT && Engine.mB(m) === Engine.sqOf('h6') },
    { board: 'Kg1 Pf2 Pg2 Ph2 Ra5 kg8 pf7 pg7 ph7 rd1', t0: 2, ok: m => Engine.mType(m) === M.CASTLE },
    { board: 'Ke1 Pe2 Pd2 Bf1 kb8 qe5 re7 ne3 pb7 pa7 pc7', t0: 6, h0: H.DRAGON, ok: m => Engine.mType(m) === M.FIRE && Engine.mD(m) === 0 },
  ];

  const trophyIcon = {
    win: '<path d="M12 3v6M9.500 5.500h5M7.500 20h9M8 17 5.500 11.500C7.500 9 10 9.500 12 12c2-2.500 4.500-3 6.500-.5L16 17z"/>',
    lose: '<path d="M12 20.500 4 12.500a4.700 4.700 0 0 1 8-5 4.700 4.700 0 0 1 8 5zM12 7.500l-2 4 4 2-2 3.500"/>',
    fork: icon.fork, forkRoyal: '<path d="M9 21v-8M5 5v4a4 4 0 0 0 8 0V5M9 5v8M18.500 3v6M15.500 6h6"/>',
    pin: icon.pin, ep: icon.ep, skewer: icon.skewer, gambit: icon.gambit, fire2: icon.fire, wall: icon.wall,
    rings: '<circle cx="12" cy="9" r="5.500"/><path d="m8.500 13.500-1.500 7 5-3 5 3-1.500-7"/>',
    fast: '<path d="M13 3 5.500 13.500H11L10 21l8-11h-5.500z"/>',
    noqueen: '<path d="M4 8l3 7h10l3-7-4.500 3L12 5l-3.500 6zM5 21 19 3"/>',
    retro: '<path d="M4 4h16v16H4zM12 4v16M4 12h16"/>',
    hard: '<path d="M7 7h10v10H7zM10 3.500V7M14 3.500V7M10 17v3.500M14 17v3.500M3.500 10H7M3.500 14H7M17 10h3.500M17 14h3.500"/>',
    school: '<path d="M12 5 2.500 9.500 12 14l9.500-4.500zM6.500 12v4.500c3 2.500 8 2.500 11 0V12M21.500 9.500V15"/>',
  };
  const trophyIds = ['win', 'lose', 'fork', 'forkRoyal', 'pin', 'ep', 'skewer', 'gambit', 'fire2', 'wall', 'rings', 'fast', 'noqueen', 'retro', 'hard', 'school'];

  const levelOpts = [
    { ms: 400, depth: 2, noise: 130 },
    { ms: 900, depth: 3, noise: 40 },
    { ms: 1100, depth: 14, noise: 0 },
    { ms: 3200, depth: 20, noise: 0 },
  ];

  const api = {
    heroes: [],
    specials: {},
    patches: [],
    lessons: [],
    trophies: [],
    levels: [],
    notes: [],
    pieceName: [],
    quips: {},
    sync() {
      const P = I18N.pack();
      api.heroes = P.heroes;
      api.specials = {};
      for (const [k, meta] of Object.entries(specialMeta)) api.specials[k] = { ...meta, ...P.specials[meta.key] };
      api.patches = P.patches;
      api.lessons = lessonMeta.map((m, i) => ({ ...m, ...P.lessons[i] }));
      api.trophies = trophyIds.map(id => [id, P.trophies[id][0], P.trophies[id][1], trophyIcon[id]]);
      api.levels = levelOpts.map((opts, i) => ({ ...P.levels[i], opts }));
      api.notes = P.notes;
      api.pieceName = P.pieceName;
      api.quips = P.quips;
    },
  };
  api.sync();
  return api;
})();
