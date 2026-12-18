// Prova in locale la versione web con le stanze:  node build.js web && node server/dev.mjs  →  http://127.0.0.1:8643/chess2/
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createRooms } from './rooms.mjs';
const E = createRequire(import.meta.url)('../src/engine.js'), R = createRooms(() => E, { perIp: 500 }), T = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', jpg: 'image/jpeg', png: 'image/png', json: 'application/json' };
const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'"; // la stessa di luis.al
createServer(async (q, r) => {
  const p = new URL(q.url, 'http://x').pathname; if (await R.handle(q, r, p)) return;
  const f = /^\/chess2\/([a-z0-9-]+\.(html|js|jpg|png|json))?$/.exec(p); if (!f) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': T[f[2] || 'html'], 'cache-control': 'no-store', 'content-security-policy': CSP }).end(await readFile(new URL(`../dist/chess2/${f[1] || 'index.html'}`, import.meta.url)));
}).listen(8643, () => console.log('http://127.0.0.1:8643/chess2/'));
