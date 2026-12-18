/* Chess 2 — i modelli 3D, tutti costruiti da codice.
   Vertice: posizione(3) normale(3) materiale(1).
   Materiali: 0 corpo · 1 oro · 2 scuro · 3 palo da barbiere · 4 cemento · 5 nuvola · 6 brace · 7 acciaio */
const Meshes = (() => {
  'use strict';
  const { PI, cos, sin, hypot } = Math;

  class Builder {
    constructor() { this.v = []; this.i = []; }
    get n() { return this.v.length / 7; }
    vert(p, n, m) { this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], m); return this.n - 1; }
    quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }

    /* solido di rotazione: profilo [[raggio, y], …] dal basso in alto */
    lathe(pr, m = 0, seg = 44, at = [0, 0, 0]) {
      const sn = [];
      for (let j = 0; j < pr.length - 1; j++) {
        const dx = pr[j + 1][0] - pr[j][0], dy = pr[j + 1][1] - pr[j][1], l = hypot(dx, dy) || 1;
        sn.push([dy / l, -dx / l]);
      }
      const mix = (a, b) => { if (!a || !b || a[0] * b[0] + a[1] * b[1] < .72) return null; const x = a[0] + b[0], y = a[1] + b[1], l = hypot(x, y); return [x / l, y / l]; };
      for (let j = 0; j < sn.length; j++) {
        const n0 = mix(sn[j - 1], sn[j]) || sn[j], n1 = mix(sn[j], sn[j + 1]) || sn[j], base = this.n;
        for (let k = 0; k <= seg; k++) {
          const a = k / seg * 2 * PI, c = cos(a), s = sin(a);
          this.vert([at[0] + pr[j][0] * c, at[1] + pr[j][1], at[2] + pr[j][0] * s], [n0[0] * c, n0[1], n0[0] * s], m);
          this.vert([at[0] + pr[j + 1][0] * c, at[1] + pr[j + 1][1], at[2] + pr[j + 1][0] * s], [n1[0] * c, n1[1], n1[0] * s], m);
        }
        for (let k = 0; k < seg; k++) { const b = base + k * 2; this.quad(b, b + 1, b + 3, b + 2); }
      }
      return this;
    }
    sphere(c, r, m = 0, seg = 24, sy = 1) {
      const pr = [];
      for (let j = 0; j <= seg / 2; j++) { const a = -PI / 2 + j / (seg / 2) * PI; pr.push([Math.max(0, cos(a)) * r, sin(a) * r * sy]); }
      return this.lathe(pr, m, seg, c);
    }
    /* parallelepipedo smussato, ruotabile */
    box(c, s, m = 0, bev = .02, rot = [0, 0, 0]) {
      const [hx, hy, hz] = [s[0] / 2, s[1] / 2, s[2] / 2], b = Math.min(bev, hx, hy, hz), R = rotM(rot);
      const put = (p, n) => { const q = ap(R, p); return this.vert([q[0] + c[0], q[1] + c[1], q[2] + c[2]], ap(R, n), m); };
      const h = [hx, hy, hz];
      for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) {
        const u = (ax + 1) % 3, w = (ax + 2) % 3, n = [0, 0, 0]; n[ax] = sg;
        const id = [];
        for (const [a, d] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = [0, 0, 0]; p[ax] = sg * h[ax]; p[u] = a * (h[u] - b); p[w] = d * (h[w] - b); id.push(put(p, n)); }
        sg > 0 ? this.quad(...id) : this.quad(id[3], id[2], id[1], id[0]);
      }
      if (b > 0) {
        for (let ax = 0; ax < 3; ax++) { // spigoli
          const u = (ax + 1) % 3, w = (ax + 2) % 3;
          for (const su of [-1, 1]) for (const sw of [-1, 1]) {
            const n = [0, 0, 0]; n[u] = su * .7071; n[w] = sw * .7071;
            const P = (e, side) => { const p = [0, 0, 0]; p[ax] = e * (h[ax] - b); p[u] = su * (h[u] - (side ? b : 0)); p[w] = sw * (h[w] - (side ? 0 : b)); return put(p, n); };
            const q = [P(-1, 0), P(1, 0), P(1, 1), P(-1, 1)];
            su * sw > 0 ? this.quad(q[3], q[2], q[1], q[0]) : this.quad(...q);
          }
        }
        for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) { // angoli
          const n = [x * .577, y * .577, z * .577];
          const a = put([x * hx, y * (hy - b), z * (hz - b)], n), d = put([x * (hx - b), y * hy, z * (hz - b)], n), e = put([x * (hx - b), y * (hy - b), z * hz], n);
          x * y * z > 0 ? this.i.push(a, d, e) : this.i.push(a, e, d);
        }
      }
      return this;
    }
    torus(c, R, r, m = 0, seg = 40, ts = 10) {
      const base = this.n;
      for (let a = 0; a <= seg; a++) for (let b = 0; b <= ts; b++) {
        const A = a / seg * 2 * PI, B = b / ts * 2 * PI;
        this.vert([c[0] + (R + r * cos(B)) * cos(A), c[1] + r * sin(B), c[2] + (R + r * cos(B)) * sin(A)], [cos(B) * cos(A), sin(B), cos(B) * sin(A)], m);
      }
      for (let a = 0; a < seg; a++) for (let b = 0; b < ts; b++) { const q = base + a * (ts + 1) + b; this.quad(q, q + 1, q + ts + 2, q + ts + 1); }
      return this;
    }
    /* tubo che segue una curva, con raggio variabile: corna, rebbi, manici */
    tube(pts, rad, m = 0, seg = 12) {
      const base = this.n;
      for (let j = 0; j < pts.length; j++) {
        const a = pts[Math.max(0, j - 1)], b = pts[Math.min(pts.length - 1, j + 1)];
        const t = norm(sub(b, a)), up = Math.abs(t[1]) > .9 ? [1, 0, 0] : [0, 1, 0], x = norm(cross(up, t)), y = cross(t, x);
        for (let k = 0; k <= seg; k++) {
          const A = k / seg * 2 * PI, n = [0, 1, 2].map(i => x[i] * cos(A) + y[i] * sin(A)), r = rad(j / (pts.length - 1));
          this.vert([0, 1, 2].map(i => pts[j][i] + n[i] * r), n, m);
        }
      }
      for (let j = 0; j < pts.length - 1; j++) for (let k = 0; k < seg; k++) { const q = base + j * (seg + 1) + k; this.quad(q, q + 1, q + seg + 2, q + seg + 1); }
      return this;
    }
    /* sagoma 2D estrusa lungo z, con bordo arrotondato */
    extrude(poly, depth, bev, m = 0, at = [0, 0, 0]) {
      const N = poly.length;
      if (area(poly) < 0) poly = poly.slice().reverse();
      const nrm = poly.map((p, i) => {
        const a = poly[(i + N - 1) % N], b = poly[(i + 1) % N], e1 = norm2([p[0] - a[0], p[1] - a[1]]), e2 = norm2([b[0] - p[0], b[1] - p[1]]);
        return norm2([e1[1] + e2[1], -e1[0] - e2[0]]);
      });
      const hd = depth / 2, rings = [], STEPS = 5;
      for (let s = 0; s <= STEPS; s++) { const a = s / STEPS * PI / 2; rings.push([bev * (1 - sin(a)), -hd + bev * (1 - cos(a)), -cos(a), sin(a)]); }
      for (let s = STEPS; s >= 0; s--) { const r = rings[s]; rings.push([r[0], -r[1], -r[2], r[3]]); }
      const base = this.n;
      for (const [inset, z, nz, nr] of rings) for (let i = 0; i < N; i++)
        this.vert([at[0] + poly[i][0] - nrm[i][0] * inset, at[1] + poly[i][1] - nrm[i][1] * inset, at[2] + z], [nrm[i][0] * nr, nrm[i][1] * nr, nz], m);
      for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < N; i++) { const j = (i + 1) % N, a = base + r * N; this.quad(a + i, a + j, a + N + j, a + N + i); }
      const cap = poly.map((p, i) => [p[0] - nrm[i][0] * bev, p[1] - nrm[i][1] * bev]), tris = earcut(poly); // triangolo la sagoma intera: quella ristretta può autointersecarsi sull'orecchio
      for (const [z, nz] of [[-hd, -1], [hd, 1]]) {
        const b = this.n; cap.forEach(p => this.vert([at[0] + p[0], at[1] + p[1], at[2] + z], [0, 0, nz], m));
        for (const t of tris) nz > 0 ? this.i.push(b + t[0], b + t[1], b + t[2]) : this.i.push(b + t[0], b + t[2], b + t[1]);
      }
      return this;
    }
    done() { return { v: new Float32Array(this.v), i: new Uint32Array(this.i) }; }
  }

  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => { const l = hypot(...a) || 1; return a.map(x => x / l); };
  const norm2 = a => { const l = hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; };
  const area = p => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
  function rotM([x, y, z]) {
    const cx = cos(x), sx = sin(x), cy = cos(y), sy = sin(y), cz = cos(z), sz = sin(z);
    return [cy * cz, sx * sy * cz - cx * sz, cx * sy * cz + sx * sz, cy * sz, sx * sy * sz + cx * cz, cx * sy * sz - sx * cz, -sy, sx * cy, cx * cy];
  }
  const ap = (R, p) => [R[0] * p[0] + R[1] * p[1] + R[2] * p[2], R[3] * p[0] + R[4] * p[1] + R[5] * p[2], R[6] * p[0] + R[7] * p[1] + R[8] * p[2]];
  function earcut(p) {
    const idx = p.map((_, i) => i), out = [];
    const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    let guard = 0;
    while (idx.length > 3 && guard++ < 5000) {
      let cut = false;
      for (let i = 0; i < idx.length; i++) {
        const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
        if (cr(p[a], p[b], p[c]) <= 1e-9) continue;
        if (idx.some(q => q !== a && q !== b && q !== c && cr(p[a], p[b], p[q]) >= 0 && cr(p[b], p[c], p[q]) >= 0 && cr(p[c], p[a], p[q]) >= 0)) continue;
        out.push([a, b, c]); idx.splice(i, 1); cut = true; break;
      }
      if (!cut) idx.splice(0, 1);
    }
    out.push([idx[0], idx[1], idx[2]]);
    return out;
  }
  /* Catmull-Rom; aperta di default */
  function curve(pts, n = 6, closed = false) {
    const out = [], N = pts.length, g = i => closed ? pts[(i + N) % N] : pts[Math.max(0, Math.min(N - 1, i))];
    for (let i = 0; i < (closed ? N : N - 1); i++) for (let k = 0; k < n; k++) {
      const t = k / n, a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2);
      out.push(b.map((_, x) => .5 * (2 * b[x] + (c[x] - a[x]) * t + (2 * a[x] - 5 * b[x] + 4 * c[x] - d[x]) * t * t + (3 * b[x] - a[x] - 3 * c[x] + d[x]) * t * t * t)));
    }
    if (!closed) out.push(pts[N - 1]);
    return out;
  }

  // ---------- il cavallo è un 2 ----------
  /* tratti della sagoma: ogni lista è una curva morbida, tra una lista e l'altra c'è uno spigolo */
  const TWO = [
    [[.33, 0], [.345, .07], [.33, .14]],                                            // piede destro
    [[.33, .14], [.2, .15], [.1, .165]],                                            // base del 2
    [[.1, .165], [.2, .29], [.31, .44], [.365, .62], [.31, .8], [.2, .9], [.13, .93]], // criniera
    [[.13, .93], [.1, 1.0], [.045, 1.075]],                                         // orecchio
    [[.045, 1.075], [0, .98], [-.045, .915]],
    [[-.045, .915], [-.15, .87], [-.27, .77], [-.37, .655], [-.4, .57], [-.36, .5], [-.27, .485], [-.2, .53], [-.1, .585], [.0, .59]], // fronte, muso, gola
    [[.0, .59], [.035, .53], [.0, .45], [-.11, .33], [-.24, .2], [-.31, .12], [-.33, .05], [-.32, 0]], // petto
  ];
  const twoOutline = (k = 5) => TWO.flatMap(s => curve(s, k).slice(0, -1));

  // ---------- pezzi ----------
  const foot = (r, h = 0) => [[0, 0], [r - .015, 0], [r, .02], [r, .085 + h], [r - .02, .11 + h], [r - .075, .13 + h], [r - .07, .165 + h], [r - .105, .2 + h]];
  const ball = (cy, r, from = -60, to = 90, n = 12) => Array.from({ length: n + 1 }, (_, i) => { const a = (from + (to - from) * i / n) * PI / 180; return [Math.max(0, cos(a) * r), cy + sin(a) * r]; });

  function pawn() {
    return new Builder().lathe([...foot(.31), ...curve([[.205, .2], [.135, .31], [.11, .45]], 6), [.2, .475], [.205, .5], [.19, .525], [.12, .54], ...ball(.685, .18, -55)]).done();
  }
  function rook() {
    const b = new Builder().lathe([...foot(.345, .01), ...curve([[.235, .21], [.195, .38], [.2, .58]], 6), [.275, .64], [.285, .67], [.285, .79], [.2, .79], [.2, .72], [0, .72]]);
    for (let k = 0; k < 6; k++) { const a = k / 6 * 2 * PI + PI / 6; b.box([cos(a) * .24, .84, sin(a) * .24], [.1, .13, .155], 0, .018, [0, -a, 0]); }
    return b.done();
  }
  function bishop() {
    return new Builder().lathe([...foot(.33), ...curve([[.225, .2], [.13, .36], [.105, .6]], 8), [.2, .63], [.205, .655], [.19, .68], [.11, .7],
      ...curve([[.11, .7], [.185, .8], [.19, .9], [.13, 1.02], [.05, 1.1]], 6), [.03, 1.11]]).sphere([0, 1.145, 0], .052, 1, 16).done();
  }
  function knight() {
    const b = new Builder().lathe([...foot(.345), [.2, .2], [0, .2]]);
    b.extrude(twoOutline(), .25, .055, 0, [0, .17, 0]);
    for (const z of [-.118, .118]) b.sphere([-.12, .9, z], .036, 2, 12);
    for (const z of [-.11, .11]) b.sphere([-.335, .745, z], .016, 2, 8);
    return b.done();
  }
  function queen() {
    const b = new Builder().lathe([...foot(.36, .015), ...curve([[.25, .215], [.145, .42], [.115, .78]], 9), [.215, .81], [.22, .84], [.2, .865], [.125, .89],
      ...curve([[.125, .89], [.15, .98], [.235, 1.1]], 6), [.2, 1.11], [.14, 1.06], ...ball(1.06, .13, 10, 90, 6)]);
    for (let k = 0; k < 8; k++) { const a = k / 8 * 2 * PI; b.sphere([cos(a) * .22, 1.125, sin(a) * .22], .042, 1, 12); }
    return b.sphere([0, 1.225, 0], .06, 1, 16).done();
  }
  function kingBody(b, m = 0) {
    return b.lathe([...foot(.375, .02), [.25, .222]]).lathe([...curve([[.25, .222], [.165, .42], [.14, .84]], 9)], m).lathe([[.14, .84], [.235, .87], [.24, .9], [.22, .93], [.14, .955]]);
  }
  const cross3 = (b, y, s = 1, m = 1) => b.box([0, y, 0], [.062 * s, .24 * s, .062 * s], m, .012).box([0, y + .03 * s, 0], [.19 * s, .062 * s, .062 * s], m, .012);
  const kings = [
    () => { // Barbiere: il corpo è il palo a strisce
      const b = kingBody(new Builder(), 3);
      b.lathe([[.14, .955], [.2, .98], [.205, 1.05], [.15, 1.08]], 1).lathe(ball(1.15, .165, -40), 0);
      return cross3(b, 1.39, .8).done();
    },
    () => { // Berlinese: una torretta di cemento
      const b = kingBody(new Builder());
      b.box([0, 1.1, 0], [.42, .3, .42], 4, .02).box([0, 1.265, 0], [.5, .07, .5], 4, .03);
      for (const x of [-1, 1]) for (const z of [-1, 1]) b.box([x * .19, 1.34, z * .19], [.11, .12, .11], 4, .015);
      for (const r of [0, PI / 2]) b.box([0, 1.1, 0], [.14, .16, .43], 2, .005, [0, r, 0]);
      return cross3(b, 1.43, .85).done();
    },
    () => { // Dragone: corna, creste, occhi di brace
      const b = kingBody(new Builder());
      b.lathe(ball(1.13, .2, -62), 0);
      for (const s of [-1, 1]) {
        b.tube(curve([[s * .1, 1.24, 0], [s * .24, 1.36, .03], [s * .27, 1.52, .0], [s * .2, 1.64, -.06]], 6), t => .058 * (1 - t) + .004, 1, 12);
        b.sphere([s * .085, 1.16, -.175], .034, 6, 10);
      }
      for (let k = 0; k < 4; k++) b.box([0, 1.3 - k * .2, .12 + [.06, .09, .05, .06][k]], [.035, .17 - k * .015, .17 - k * .015], 1, .006, [PI / 4, 0, 0]);
      b.box([0, 1.07, -.22], [.13, .07, .12], 0, .025);
      return b.done();
    },
    () => { // Bongcloud: ha la testa fra le nuvole, letteralmente
      const b = kingBody(new Builder());
      b.lathe([[.14, .955], [.09, .99], [.06, 1.06]], 0);
      for (const [x, y, z, r] of [[0, 1.2, 0, .2], [.19, 1.16, .03, .145], [-.19, 1.17, -.02, .15], [.07, 1.19, .16, .135], [-.08, 1.18, -.16, .14], [.1, 1.31, -.05, .13], [-.08, 1.32, .05, .12]]) b.sphere([x, y, z], r, 5, 20, .88);
      return cross3(b, 1.5, .8).done();
    },
  ];

  // ---------- oggetti di scena ----------
  function fork() { // una forchetta vera, rebbi in giù, punta a y=0
    const b = new Builder();
    for (const x of [-.27, -.09, .09, .27]) b.tube([[x, 0, 0], [x, .14, 0], [x, .74, 0]], t => .014 + .034 * Math.min(1, t * 3), 1, 12);
    b.box([0, .8, 0], [.66, .2, .1], 1, .045).box([0, .97, 0], [.42, .2, .095], 1, .045);
    b.tube(curve([[0, 1.04, 0], [0, 1.3, .02], [0, 2, 0], [0, 2.4, 0]], 6), t => .055 + .055 * t * t, 1, 16).sphere([0, 2.42, 0], .112, 1, 18);
    return b.done();
  }
  function nail() { return new Builder().lathe([[0, 0], [.05, .16], [.05, 1.1], [.17, 1.12], [.18, 1.16], [.17, 1.2], [0, 1.21]], 7, 18).done(); }
  function wall() { // segmento del Muro: lastra di cemento col tubo in cima
    const b = new Builder().box([0, .42, 0], [.97, .84, .2], 4, .02).box([0, .05, 0], [.97, .1, .5], 4, .02);
    b.tube([[-.485, .9, 0], [.485, .9, 0]], () => .13, 4, 18);
    for (const x of [-.47, .47]) b.sphere([x, .9, 0], .129, 4, 16);
    return b.done();
  }
  function ring() { return new Builder().torus([0, 0, 0], .352, .021, 1, 48, 10).done(); }
  function tile() { return new Builder().box([0, -.25, 0], [.985, .5, .985], 0, .022).done(); }
  function cube() { return new Builder().box([0, 0, 0], [1, 1, 1], 0, .12).done(); }
  function frame() {
    const b = new Builder(), w = .62, o = 4 + w / 2 + .01, L = 8 + w * 2 + .02;
    b.box([0, -.27, o], [L, .5, w], 0, .05).box([0, -.27, -o], [L, .5, w], 0, .05).box([o, -.27, 0], [w, .5, 8], 0, .05).box([-o, -.27, 0], [w, .5, 8], 0, .05);
    return b.box([0, -.62, 0], [L - .35, .34, L - .35], 1, .05).done();
  }

  return {
    build: () => ({ pawn: pawn(), knight: knight(), bishop: bishop(), rook: rook(), queen: queen(), king0: kings[0](), king1: kings[1](), king2: kings[2](), king3: kings[3](),
      fork: fork(), nail: nail(), wall: wall(), ring: ring(), tile: tile(), cube: cube(), frame: frame() }),
    /* il logo è la stessa sagoma del modello 3D */
    twoPath: (h = 100) => 'M' + twoOutline(8).map(p => `${((p[0] + .42) * h).toFixed(1)} ${((1.08 - p[1]) * h).toFixed(1)}`).join('L') + 'Z',
    HEIGHT: { pawn: .87, knight: 1.25, bishop: 1.2, rook: .91, queen: 1.28, king: 1.55 },
  };
})();
