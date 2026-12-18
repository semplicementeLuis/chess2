/* Unisce i sorgenti in un solo index.html che si apre con un doppio clic.  Uso: node build.js */
const fs = require('fs'), path = require('path'), rd = f => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');
const Meshes = new Function(rd('mesh.js') + ';return Meshes')();
const app = ['mesh.js', 'gfx.js', 'audio.js', 'i18n.js', 'data.js', 'stage.js', 'game.js'].map(rd).join('\n');
for (const s of [app, rd('engine.js')]) { new Function(s.replace(/^/, '')); if (/<\/script/i.test(s)) throw new Error('</script> nei sorgenti'); }
const out = rd('shell.html').replace('/*TWO*/', () => Meshes.twoPath(100)).replace('/*CSS*/', () => rd('style.css')).replace('/*ENGINE*/', () => rd('engine.js')).replace('/*APP*/', () => app);
fs.writeFileSync(path.join(__dirname, 'index.html'), out);
console.log(`index.html: ${(out.length / 1024).toFixed(0)} KB`);
