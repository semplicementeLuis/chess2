/* Chess 2 — testi: eroi, mosse speciali, patch, lezioni, trofei */
const DATA = (() => {
  const { M, HEROES: H } = Engine;

  const heroes = [
    { name: 'Il Barbiere', short: 'Barbiere', from: 'Dal matto del barbiere', bio: 'Vuole finire in quattro mosse. Ha altri clienti.',
      passive: ['Senza appuntamento', 'Comincia con 3 tempi in più.'] },
    { name: 'La Berlinese', short: 'Berlinese', from: 'Dalla difesa berlinese, detta il Muro', bio: 'Non attacca: istruisce pratiche. E chi passa il confine lo sa.',
      passive: ['Dogana', 'Le mosse speciali nemiche costano 1 tempo in più, e lo incassa lei.'] },
    { name: 'Il Dragone', short: 'Dragone', from: 'Dalla variante del Dragone', bio: 'Apertura affilata, alito pesante. Si tiene bene le diagonali.',
      passive: ['Sangue caldo', 'Ogni cattura gli rende 1 tempo.'] },
    { name: 'Il Bongcloud', short: 'Bongcloud', from: 'Dall’attacco Bongcloud, 2. Re2', bio: 'Porta a spasso il Re alla seconda mossa. Incredibilmente, è un piano.',
      passive: ['Passeggiata', 'Il Re si muove fino a 2 caselle.'] },
  ];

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

  /* mosse speciali: p = pezzo, how = cosa fa, joke = la battuta */
  const specials = {
    [M.EP]: { name: 'En passant', piece: 'Pedone', glyph: '♟', icon: icon.ep, how: 'Avanza in diagonale e cattura il pezzo nemico che ha accanto, qualunque sia.', joke: 'Vale sempre. Fine della discussione.', steps: ['Scegli il pedone', 'Scegli dove passa'] },
    [M.FORK]: { name: 'Forchetta', piece: 'Cavallo', glyph: '♞', icon: icon.fork, how: 'Cattura insieme due pezzi sotto la minaccia del cavallo, che resta dov’è.', joke: 'Prima ne minacciavi due e ne prendevi uno. Che spreco.', steps: ['Scegli il cavallo', 'Primo boccone', 'Secondo boccone'] },
    [M.PIN]: { name: 'Inchiodatura', piece: 'Alfiere', glyph: '♝', icon: icon.pin, quick: true, how: 'Inchioda un nemico sulla diagonale: per un turno non muove e non difende.', joke: 'Con un chiodo.', steps: ['Scegli l’alfiere', 'Scegli chi inchiodare'] },
    [M.SKEWER]: { name: 'Infilata', piece: 'Torre', glyph: '♜', icon: icon.skewer, how: 'Trapassa il primo pezzo sulla linea e cattura anche quello dietro.', joke: 'Cottura media.', steps: ['Scegli la torre', 'Scegli il secondo pezzo'] },
    [M.GAMBIT]: { name: 'Gambetto di donna', piece: 'Donna', glyph: '♛', icon: icon.gambit, how: 'Sacrifica un tuo pedone: la donna compare al suo posto.', joke: 'Il pedone era d’accordo, più o meno.', steps: ['Scegli la donna', 'Scegli il pedone da sacrificare'] },
    [M.CASTLE]: { name: 'Arrocco', piece: 'Re', glyph: '♚', icon: icon.castle, how: 'Il Re si scambia di posto con una sua torre, ovunque sia.', joke: 'Tutte le vecchie condizioni sono state rimosse. Nessuno le ricordava.', steps: ['Scegli il Re', 'Scegli la torre'] },
    [M.RAZOR]: { name: 'Contropelo', ult: true, piece: 'Barbiere', glyph: '♚', icon: icon.razor, how: 'Un tuo pezzo cattura, poi muove ancora subito.', joke: 'Una passata, e un’altra.', steps: ['Scegli il pezzo', 'Prima cattura', 'Poi muove qui'] },
    [M.WALL]: { name: 'Il Muro', ult: true, piece: 'Berlinese', glyph: '♚', icon: icon.wall, how: 'Alza tre blocchi affiancati fino alla quinta traversa. Gli invasori sotto finiscono schiacciati.', joke: 'Ne esiste uno solo per volta. Per ora.', steps: ['Scegli il Re', 'Scegli il centro del Muro'] },
    [M.FIRE]: { name: 'Fiammata', ult: true, piece: 'Dragone', glyph: '♚', icon: icon.fire, how: 'Il Re sputa fuoco lungo una linea e brucia tutti i nemici. Gli alleati sono ignifughi.', joke: 'Variante del Dragone, interpretata alla lettera.', steps: ['Scegli il Re', 'Scegli la direzione'] },
    [M.GHOST]: { name: 'Testa fra le nuvole', ult: true, piece: 'Bongcloud', glyph: '♚', icon: icon.cloud, how: 'Il Re muove, e fino al tuo prossimo turno nessuno può catturarlo.', joke: 'Non è arroganza. È altitudine.', steps: ['Scegli il Re', 'Scegli dove fluttua'] },
  };

  const patches = [
    { name: 'Retromarcia', text: 'I pedoni possono arretrare di una casella.', note: 'Segnalato nel 600 d.C., risolto oggi.' },
    { name: 'Alfieri liberi', text: 'Gli alfieri possono fare anche un passo dritto, senza catturare.', note: 'Corretto il bug che li bloccava su un solo colore.' },
    { name: 'Nerf alla Donna', text: 'La donna si muove di 3 caselle al massimo.', note: 'Dominava il meta da cinque secoli.' },
    { name: 'Cavallo DLC', text: 'I cavalli saltano anche a L lunga, 3 più 1.', note: 'Contenuto prima disponibile solo a pagamento.' },
    { name: 'Torri con ascensore', text: 'Le torri possono scavalcare un alleato.', note: 'Richiesto dalle torri, stufe degli angoli.' },
    { name: 'Mondo rotondo', text: 'Le colonne a e h si toccano: si esce da un lato e si rientra dall’altro.', note: 'I terrapiattisti ci hanno scritto.' },
    { name: 'Saldi', text: 'Tutte le mosse speciali costano 1 tempo in meno.', note: 'Fino a esaurimento Re.' },
    { name: 'Overclock', text: 'Entrambi ricevono 1 tempo in più a ogni turno.', note: 'La garanzia decade.' },
    { name: 'Pedoni sportivi', text: 'I pedoni possono sempre avanzare di due caselle.', note: 'Hanno iniziato a correre.' },
    { name: 'Promozione anticipata', text: 'I pedoni si promuovono una traversa prima.', note: 'Le risorse umane hanno approvato.' },
    { name: 'Buff al Re', text: 'Tutti i Re si muovono di una casella in più.', note: 'Era il protagonista e camminava come mio nonno.' },
    { name: 'Gomitata', text: 'I pedoni catturano anche il pezzo che hanno davanti.', note: 'Guardarsi in faccia per ore era imbarazzante.' },
  ];

  /* ok(m, prima, dopo) → true se la lezione è superata; only = tipi di mossa ammessi */
  const lessons = [
    { title: 'Si vince così', board: 'Ke1 Pf2 Pg2 Ph2 Rd1 kd8 pa7 pb7 pc7', text: 'Il matto non esiste più, e nemmeno lo stallo. Il Re si cattura e basta. Quello rosso è sulla linea della tua torre.', goal: 'Cattura il Re rosso.', ok: (m, a, b) => b[Engine.WIN] === 0 },
    { title: 'Guadagnare un tempo', board: 'Ke1 Qd1 Ra1 Rh1 Pd2 Pe2 Pc2 Pf2 ke8 qd8 pd7 pe7', t0: 0, text: 'Un tempo è una moneta, e la conia il centro. A ogni turno ne ricevi 1 se occupi una delle quattro caselle col rombo, 2 se ne occupi più del nemico.', goal: 'Occupa una casella centrale.', ok: (m, a, b) => Engine.centerLead(b) > 0 },
    { title: 'En passant', board: 'Ke1 Pe5 Pf2 Pg2 ke8 qd5 pa7 pf7', t0: 1, text: 'Quando un nemico si ferma accanto a un tuo pedone, il pedone può catturarlo passando. Vale per qualunque pezzo, donna compresa.', goal: 'Usa En passant sulla donna rossa.', ok: m => Engine.mType(m) === M.EP },
    { title: 'La forchetta', board: 'Kg1 Pf2 Pg2 Ph2 Nd5 kg8 pf7 pg7 ph7 rc7 qe7', t0: 3, text: 'Il cavallo minaccia due pezzi insieme? Li prende tutti e due, senza muoversi. Scegli Forchetta nella barra in basso, poi i due bersagli.', goal: 'Cattura torre e donna con una forchetta.', ok: m => Engine.mType(m) === M.FORK },
    { title: 'L’inchiodatura', board: 'Kg1 Pf2 Pg2 Ph2 Bb5 Re1 kg8 pf7 pg7 ph7 qe5 nc6', t0: 3, text: 'La tua torre può prendere la donna, ma il cavallo la vendicherebbe. Inchiodalo: è un’azione rapida, quindi pianti il chiodo e muovi ancora nello stesso turno.', goal: 'Inchioda il cavallo, poi cattura la donna.', ok: (m, a, b) => Engine.mType(m) === M.MOVE && b[Engine.PIN + Engine.sqOf('c6')] >= 0 && Engine.typeOf(a[Engine.mB(m)]) === Engine.Q && a[Engine.PIN + Engine.sqOf('c6')] > 0, partial: m => Engine.mType(m) === M.PIN },
    { title: 'L’infilata', board: 'Kg1 Pf2 Pg2 Ph2 Ra1 kg8 pf7 pg7 ph7 na5 qa8', t0: 3, text: 'La torre non si ferma al primo ostacolo. Trapassa il pezzo davanti e prende anche quello dietro.', goal: 'Infila cavallo e donna sulla colonna a.', ok: m => Engine.mType(m) === M.SKEWER },
    { title: 'Il gambetto di donna', board: 'Kg1 Qd1 Pf2 Pg2 Ph6 Pb3 kg8 pf7 pg6 rd8 rf8', t0: 2, text: 'Sacrifica un pedone e la donna compare dove si trovava lui. Un pedone avanzato è una porta aperta in casa del nemico.', goal: 'Teletrasporta la donna accanto al Re rosso.', ok: m => Engine.mType(m) === M.GAMBIT && Engine.mB(m) === Engine.sqOf('h6') },
    { title: 'Arrocco d’emergenza', board: 'Kg1 Pf2 Pg2 Ph2 Ra5 kg8 pf7 pg7 ph7 rd1', t0: 2, text: 'La torre rossa sta per prenderti il Re. Puoi scambiarlo con una tua torre, ovunque si trovi.', goal: 'Porta il Re al sicuro con l’arrocco.', ok: m => Engine.mType(m) === M.CASTLE },
    { title: 'L’ultimate', board: 'Ke1 Pe2 Pd2 Bf1 kb8 qe5 re7 ne3 pb7 pa7 pc7', t0: 6, h0: H.DRAGON, text: 'Ogni Re ha un’ultimate. Si usa una volta sola, poi torna disponibile a ogni patch, cioè ogni 6 turni. Il tuo Dragone ha già l’acquolina.', goal: 'Brucia tutta la colonna e.', ok: m => Engine.mType(m) === M.FIRE && Engine.mD(m) === 0 },
  ];

  const trophies = [
    ['win', 'Regicida', 'Vinci una partita.'],
    ['lose', 'Esperienza formativa', 'Perdi una partita. Ce l’hanno tutti.'],
    ['fork', 'A tavola', 'Infilza due pezzi con una forchetta.'],
    ['forkRoyal', 'Forchetta d’argento', 'Infilza una donna con la forchetta.'],
    ['pin', 'Ferramenta', 'Inchioda 3 pezzi nella stessa partita.'],
    ['ep', 'Avevo ragione io', 'Cattura una donna en passant.'],
    ['skewer', 'Spiedino', 'Completa un’infilata.'],
    ['gambit', 'Come nella serie', 'Gioca il gambetto di donna e poi vinci.'],
    ['fire2', 'Grigliata mista', 'Brucia 3 pezzi con una sola fiammata.'],
    ['wall', 'Geometra', 'Schiaccia un pezzo sotto il Muro.'],
    ['rings', 'Veterano', 'Un tuo pezzo arriva a 4 catture.'],
    ['fast', 'Il prossimo, prego', 'Vinci in meno di 15 turni.'],
    ['noqueen', 'Indipendente', 'Vinci dopo aver perso la donna.'],
    ['retro', 'Purista', 'Passa alla grafica del 600 d.C.'],
    ['hard', 'Umano, dopotutto', 'Batti la Macchina.'],
    ['school', 'Diplomato', 'Completa l’addestramento.'],
  ];

  const levels = [
    { name: 'Turista', text: 'Sa come si muovono i pezzi. Quasi tutti.', opts: { ms: 400, depth: 2, noise: 130 } },
    { name: 'Da bar', text: 'Gioca in fretta e commenta le tue mosse.', opts: { ms: 900, depth: 3, noise: 40 } },
    { name: 'Maestro', text: 'Pensa prima di muovere. Dà fastidio.', opts: { ms: 1100, depth: 14, noise: 0 } },
    { name: 'Macchina', text: 'Non dorme, non sbaglia, non dice «bella partita».', opts: { ms: 3200, depth: 20, noise: 0 } },
  ];

  const notes = [
    ['Novità', [
      'Il Re ora si può catturare. Dopo quindici secoli di «scacco matto» e nessuno che lo toccasse, ci sembrava il minimo.',
      'Le aperture sono diventate personaggi: scegli il tuo Re tra quattro, ognuno con un’abilità passiva e un’ultimate.',
      'I tempi adesso si guadagnano davvero. Il centro ne dà 1 per turno a chi ne occupa almeno una casella, 2 a chi ne occupa di più. Ne tieni al massimo 10.',
      'Ogni 6 turni esce una patch, uguale per tutti. La sceglie chi ha meno pezzi; a parità, il Rosso. Le due candidate sono sempre visibili.',
    ]],
    ['Modifiche', [
      'Se perdi un pedone ricevi 1 tempo. Si chiama gambetto, e adesso conviene.',
      'Un pezzo inchiodato non muove, non difende e non minaccia.',
      'Le mosse speciali non catturano mai il Re. Per lui serve una mossa normale.',
      'Un Re rimasto senza esercito perde i suoi poteri e fa un passo alla volta.',
      'Il Nero è tornato Rosso, com’era su molte scacchiere medievali.',
    ]],
    ['Rimossi', [
      'Lo scacco matto, sostituito dalla conseguenza.',
      'Lo stallo. Se non puoi muovere, passi.',
      'L’obbligo di parare lo scacco. Se vuoi ignorarlo sei libero, e poi vediamo.',
      'Il pareggio per accordo. Resta quello per inattività: 30 turni senza catture né pedoni mossi, o due Re troppo soli per farsi male.',
    ]],
  ];

  const pieceName = ['', 'Pedone', 'Cavallo', 'Alfiere', 'Torre', 'Donna', 'Re'];
  const quips = { // battute del Re avversario: [inizio, quando cattura, quando perde un pezzo grosso, quando ti minaccia il Re]
    0: ['Si accomodi. Solo una spuntatina.', 'Le basette le lasciamo?', 'Quello era il mio pennello buono.', 'Fermo con la testa.'],
    1: ['Documenti, prego.', 'Pratica chiusa.', 'Farò rapporto.', 'Il suo visto è scaduto.'],
    2: ['Che profumino, da quella parte.', 'Croccante.', 'Questa te la cuocio lentamente.', 'Senti caldo?'],
    3: ['Esco a fare due passi.', 'Ops. Era tuo?', 'Va tutto secondo il piano. Credo.', 'Bella vista, da quassù.'],
  };
  return { heroes, specials, patches, lessons, trophies, levels, notes, pieceName, quips };
})();
