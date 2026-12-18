/* Unisce i sorgenti in un solo index.html che si apre con un doppio clic.  Uso: node build.js
   Con "node build.js web" crea anche dist/chess2/ per luis.al/chess2/: file separati, perché lì il codice incorporato è vietato (CSP). */
const fs = require('fs'), path = require('path'), rd = f => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');
const Meshes = new Function(rd('mesh.js') + ';return Meshes')();
const app = ['mesh.js', 'gfx.js', 'audio.js', 'i18n.js', 'data.js', 'stage.js', 'net.js', 'game.js'].map(rd).join('\n');
for (const s of [app, rd('engine.js')]) { new Function(s.replace(/^/, '')); if (/<\/script/i.test(s)) throw new Error('</script> nei sorgenti'); }
const out = rd('shell.html').replace(/\/\*TWO\*\//g, () => Meshes.twoPath(100)).replace('/*CSS*/', () => rd('style.css')).replace('/*ENGINE*/', () => rd('engine.js')).replace('/*APP*/', () => app);
fs.writeFileSync(path.join(__dirname, 'index.html'), out);
console.log(`index.html: ${(out.length / 1024).toFixed(0)} KB`);

if (process.argv[2] === 'web') {
  const base = '/chess2/', dir = path.join(__dirname, 'dist', 'chess2'), hash = s => require('crypto').createHash('sha1').update(s).digest('hex').slice(0, 10);
  const run = /const run = (d => .*);/.exec(rd('game.js'))[1].replace(/\bE\./g, 'Engine.'), engine = rd('engine.js'), v = hash(app + engine + run);
  const url = f => `${base}${f}?v=${v}`, title = 'Chess 2: The Videogame', desc = 'The sequel to chess, fifteen centuries overdue.';
  const og = Object.entries({ type: 'website', url: 'https://luis.al' + base, title, description: desc, image: `https://luis.al${base}og.jpg`, 'image:width': 1200, 'image:height': 630 }).map(([k, c]) => `<meta property="og:${k}" content="${c}">`).join('\n');
  // aggiunto alla schermata Home si apre a tutto schermo, come un'app
  const home = `<link rel="canonical" href="https://luis.al${base}">\n<link rel="manifest" href="${base}manifest.json">\n<link rel="apple-touch-icon" href="${base}icon-180.png">\n<meta name="mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-title" content="Chess 2">\n<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">`;
  const manifest = { name: title, short_name: 'Chess 2', description: desc, id: base, start_url: base, scope: base, display: 'standalone', background_color: '#15134A', theme_color: '#15134A', icons: [192, 512].flatMap(n => ['any', 'maskable'].map(purpose => ({ src: `${base}icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose }))) };
  const page = rd('shell.html').replace(/\/\*TWO\*\//g, () => Meshes.twoPath(100)).replace('/*CSS*/', () => rd('style.css')).replace('</head>', () => `${og}\n<meta name="twitter:card" content="summary_large_image">\n${home}\n</head>`)
    .replace('<script id="engine-src">/*ENGINE*/</script>', () => `<script id="engine-src" src="${url('engine.js')}" data-url="${url('ai.js')}"></script>`).replace('<script>/*APP*/</script>', () => `<script src="${url('game.js')}"></script>`);
  fs.mkdirSync(dir, { recursive: true });
  const put = (f, s) => fs.writeFileSync(path.join(dir, f), s);
  put('index.html', page); put('engine.js', engine); put('game.js', app); put('ai.js', `importScripts('${url('engine.js')}');\nconst run = ${run};\nonmessage = e => postMessage({ id: e.data.id, r: run(e.data) });\n`);
  put('manifest.json', JSON.stringify(manifest, null, 1));
  for (const f of ['og.jpg', 'icon-180.png', 'icon-192.png', 'icon-512.png']) fs.copyFileSync(path.join(__dirname, 'src', f), path.join(dir, f));
  console.log('dist/chess2/ pronta per il web');
}
