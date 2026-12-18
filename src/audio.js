/* Chess 2 — audio interamente sintetizzato: effetti e una colonna sonora che segue la tensione della partita. */
const createAudio = () => {
  'use strict';
  let ac = null, master, sfxBus, musBus, comp, verb, noiseBuf, on = { sfx: true, music: true };
  let tension = 0, mood = 'menu', next = 0, step = 0, timer = null;
  const T = () => ac.currentTime;
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  function init() {
    if (ac) { if (ac.state !== 'running') ac.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ac = new AC();
    comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.connect(ac.destination);
    master = ac.createGain(); master.gain.value = .9; master.connect(comp);
    sfxBus = ac.createGain(); sfxBus.gain.value = on.sfx ? .85 : 0; sfxBus.connect(master);
    musBus = ac.createGain(); musBus.gain.value = on.music ? .34 : 0; musBus.connect(master);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const ir = ac.createBuffer(2, ac.sampleRate * 1.9, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const b = ir.getChannelData(c); for (let i = 0; i < b.length; i++) b[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / b.length, 3.2); }
    verb = ac.createConvolver(); verb.buffer = ir; const vg = ac.createGain(); vg.gain.value = .5; verb.connect(vg); vg.connect(master);
    next = T() + .1; timer = setInterval(schedule, 60);
  }
  function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  function tone({ f = 440, f2, type = 'sine', t = 0, a = .003, d = .2, v = .3, wet = 0, bus = sfxBus, cut }) {
    const s = T() + t, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, s); if (f2) o.frequency.exponentialRampToValueAtTime(f2, s + d);
    env(g, s, a, v, d); let n = o;
    if (cut) { const l = ac.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = cut; o.connect(l); n = l; }
    n.connect(g); g.connect(bus); if (wet) { const w = ac.createGain(); w.gain.value = wet; g.connect(w); w.connect(verb); }
    o.start(s); o.stop(s + a + d + .05);
  }
  function noise({ t = 0, a = .002, d = .2, v = .3, type = 'bandpass', f = 1200, f2, q = 1, wet = 0, bus = sfxBus }) {
    const s = T() + t, n = ac.createBufferSource(), g = ac.createGain(), l = ac.createBiquadFilter(); n.buffer = noiseBuf; n.loop = true;
    l.type = type; l.frequency.setValueAtTime(f, s); if (f2) l.frequency.exponentialRampToValueAtTime(f2, s + a + d); l.Q.value = q;
    env(g, s, a, v, d); n.connect(l); l.connect(g); g.connect(bus); if (wet) { const w = ac.createGain(); w.gain.value = wet; g.connect(w); w.connect(verb); }
    n.start(s, Math.random()); n.stop(s + a + d + .05);
  }
  const wood = (p = 1, v = .5, t = 0) => { tone({ f: 330 * p, f2: 190 * p, type: 'triangle', d: .075, v, t }); tone({ f: 880 * p, f2: 620 * p, d: .035, v: v * .45, t }); noise({ f: 2600 * p, d: .028, v: v * .5, t, q: .8 }); };
  const boom = (v = .8, t = 0) => { tone({ f: 130, f2: 34, d: .5, v, t }); noise({ type: 'lowpass', f: 900, f2: 90, d: .34, v: v * .7, t, wet: .3 }); };
  const shards = (n = 9, t = 0) => { for (let i = 0; i < n; i++) { const p = 1200 + Math.random() * 3200; tone({ f: p, f2: p * .8, type: 'triangle', d: .05 + Math.random() * .09, v: .07, t: t + .02 + Math.random() * .3, wet: .3 }); } };
  const chord = (ns, o = {}) => ns.forEach((n, i) => tone({ f: mtof(n), type: 'sawtooth', cut: 1900, d: 1, v: .09, wet: .6, t: i * (o.gap || 0), ...o }));

  const S = {
    hover: () => tone({ f: 1500, d: .02, v: .03 }),
    pick: () => { wood(1.5, .22); },
    click: () => { tone({ f: 620, f2: 900, d: .05, v: .12, type: 'triangle' }); },
    back: () => { tone({ f: 700, f2: 430, d: .07, v: .12, type: 'triangle' }); },
    drop: () => wood(.9 + Math.random() * .2, .6),
    deny: () => { tone({ f: 170, d: .12, v: .2, type: 'square', cut: 700 }); tone({ f: 130, d: .16, v: .2, type: 'square', cut: 700, t: .09 }); },
    hit: (big) => { boom(big ? 1 : .62); wood(.6, .6); shards(big ? 16 : 8); },
    arm: () => { tone({ f: 260, f2: 780, d: .2, v: .14, type: 'sawtooth', cut: 2200 }); },
    tempo: (i = 0) => tone({ f: mtof(79 + i * 2), d: .18, v: .12, type: 'triangle', wet: .3, t: i * .07 }),
    special: () => { noise({ f: 300, f2: 5000, d: .32, v: .2, q: 1.4 }); chord([45, 57, 64, 69], { d: .7 }); },
    fork: () => { tone({ f: 2100, d: .9, v: .16, wet: .5 }); tone({ f: 3170, d: .7, v: .09, wet: .5 }); boom(.7); },
    nail: () => { for (const t of [0]) { tone({ f: 1850, d: .34, v: .2, type: 'square', cut: 5200, wet: .3, t }); boom(.5, t); wood(.7, .6, t); } },
    slash: () => { noise({ f: 5200, f2: 900, d: .16, v: .4, q: 2.4 }); tone({ f: 3600, f2: 1900, d: .22, v: .09, wet: .4 }); },
    warp: () => { tone({ f: 190, f2: 1500, d: .4, v: .16, type: 'sawtooth', cut: 2400, wet: .5 }); tone({ f: 1500, f2: 380, d: .4, v: .12, t: .3, wet: .5 }); },
    swap: () => { tone({ f: 420, f2: 840, d: .16, v: .16, type: 'triangle' }); tone({ f: 840, f2: 420, d: .16, v: .16, type: 'triangle', t: .12 }); },
    wall: () => { noise({ type: 'lowpass', f: 260, f2: 110, a: .05, d: .8, v: .9, wet: .3 }); boom(.8, .42); },
    fire: () => { noise({ type: 'lowpass', f: 400, f2: 2400, a: .12, d: 1.2, v: .8, wet: .3 }); tone({ f: 70, f2: 48, d: 1.1, v: .5, type: 'sawtooth', cut: 260 }); },
    cloud: () => chord([72, 76, 79, 83, 86], { type: 'sine', gap: .06, d: 1.2, v: .07 }),
    check: () => { for (const t of [0, .15]) { tone({ f: mtof(69), d: .13, v: .2, type: 'square', cut: 1800, t }); tone({ f: mtof(75), d: .13, v: .15, type: 'square', cut: 1800, t }); } },
    patch: () => { [60, 64, 67, 72, 76].forEach((n, i) => tone({ f: mtof(n), type: 'square', cut: 2600, d: .16, v: .13, t: i * .085, wet: .3 })); },
    promo: () => { [67, 71, 74, 79, 83].forEach((n, i) => tone({ f: mtof(n), type: 'triangle', d: .4, v: .16, t: i * .06, wet: .5 })); },
    trophy: () => { [76, 83, 88].forEach((n, i) => tone({ f: mtof(n), type: 'triangle', d: .5, v: .13, t: i * .09, wet: .6 })); },
    king: () => { boom(1.1); boom(.8, .16); shards(26); tone({ f: 60, f2: 26, d: 2.4, v: .7 }); noise({ type: 'lowpass', f: 2000, f2: 60, d: 2.1, v: .5, wet: .7 }); },
    win: () => { [[57, 64, 69, 73], [62, 66, 69, 74], [64, 68, 71, 76], [69, 73, 76, 81]].forEach((c, i) => c.forEach(n => tone({ f: mtof(n), type: 'sawtooth', cut: 2400, d: i === 3 ? 2 : .32, v: .1, t: i * .26, wet: .5 }))); },
    lose: () => { [[57, 60, 64], [55, 58, 62], [53, 56, 60], [45, 52, 57]].forEach((c, i) => c.forEach(n => tone({ f: mtof(n), type: 'sawtooth', cut: 1100, d: i === 3 ? 2.2 : .5, v: .1, t: i * .42, wet: .6 }))); },
    drum: i => { tone({ f: 160 + i * 4, f2: 70, d: .1, v: .28 }); wood(.8 + i * .012, .16); },
  };

  // ---------- musica: 16 passi, quattro accordi, strati che entrano con la tensione ----------
  const CH = [[45, 57, 60, 64, 69], [41, 53, 57, 60, 65], [38, 50, 53, 57, 62], [40, 52, 56, 59, 64]], ARP = [0, 2, 3, 4, 2, 3, 1, 3, 4, 2, 3, 1, 2, 4, 3, 2];
  function schedule() {
    if (!ac || ac.state !== 'running') return;
    if (next < T() - .5) next = T() + .05;
    while (next < T() + .22) {
      const bpm = mood === 'menu' ? 92 : 100 + tension * 26, s16 = 60 / bpm / 4, bar = Math.floor(step / 16) % 8, s = step % 16, c = CH[(bar >> (mood === 'menu' ? 1 : 0)) % 4], t = next - T(), k = mood === 'menu' ? .25 : tension, b = musBus;
      if (on.music && mood !== 'off') {
        if (s === 0) for (const n of [c[1], c[2], c[3]]) tone({ f: mtof(n), type: 'sawtooth', cut: 480 + k * 900, a: .25, d: s16 * 17, v: .07, bus: b, t, wet: .5 });
        if ([0, 3, 6, 8, 11, 14].includes(s) && (k > .12 || s % 8 === 0)) tone({ f: mtof(c[0] - (s === 14 ? 5 : 0)), type: 'sawtooth', cut: 320 + k * 700, d: s16 * 1.9, v: .34, bus: b, t });
        // clavicembalo: il suono «scacchi» della colonna sonora
        if ((s % 2 === 0 || k > .45) && (bar % 4 !== 3 || s < 12)) { const n = c[ARP[(s + bar * 3) % 16]] + 12 + (s % 8 === 6 ? 12 : 0); tone({ f: mtof(n), type: 'sawtooth', cut: 3400, d: .2, v: .07, bus: b, t, wet: .35 }); tone({ f: mtof(n + 12), type: 'square', cut: 5200, d: .09, v: .028, bus: b, t }); }
        if (mood !== 'menu' || bar >= 4) {
          if (s === 0 || s === 8 || (k > .5 && s % 4 === 0) || (k > .3 && s === 11)) tone({ f: 140, f2: 42, d: .2, v: .62, bus: b, t });
          if (k > .2 && (s === 4 || s === 12)) { noise({ f: 1900, d: .13, v: .3, bus: b, t, q: .7, wet: .15 }); tone({ f: 210, f2: 150, d: .08, v: .2, bus: b, t }); }
          if (k > .35 ? s % 2 === 0 : s % 4 === 2) noise({ type: 'highpass', f: 8200, d: .035, v: s % 4 === 2 ? .12 : .06, bus: b, t });
          if (k > .72 && s % 4 === 2) tone({ f: mtof(c[4] + 12), type: 'square', cut: 1700, d: .1, v: .07, bus: b, t, wet: .3 });
        }
      }
      next += s16; step++;
    }
  }
  const recent = []; // al massimo 24 effetti ogni quarto di secondo, così l'audio non si ingolfa
  const room = () => { const t = T(); while (recent.length && recent[0] < t - .25) recent.shift(); return recent.length < 24 && recent.push(t); };
  return {
    init, play: (n, ...a) => { if (ac && on.sfx && ac.state === 'running' && S[n] && room()) try { S[n](...a); } catch (e) { /* un suono perso non deve fermare la partita */ } },
    tension: v => { tension += (Math.max(0, Math.min(1, v)) - tension) * .6; }, mood: m => { mood = m; },
    duck: (v, d = .3) => { if (ac) { musBus.gain.cancelScheduledValues(T()); musBus.gain.linearRampToValueAtTime(on.music ? .34 * v : 0, T() + d); } },
    toggle: k => { on[k] = !on[k]; if (ac) (k === 'sfx' ? sfxBus : musBus).gain.value = on[k] ? (k === 'sfx' ? .85 : .34) : 0; return on[k]; },
    set: (k, v) => { on[k] = v; if (ac) (k === 'sfx' ? sfxBus : musBus).gain.value = v ? (k === 'sfx' ? .85 : .34) : 0; }, get on() { return on; }, sleep: h => { if (ac) (h ? ac.suspend() : ac.resume()).catch(() => {}); },
  };
};
