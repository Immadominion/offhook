// Draws the still phones used on the pages, from the same shapes as the landing page. Run it, open http://127.0.0.1:5792 once, and it saves them into web/ and stops.
import http from 'node:http'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url'; import { build } from 'esbuild';
const here = fileURLToPath(new URL('./', import.meta.url)), out = await build({ stdin: { resolveDir: here + 'landing', contents: `
import { Room } from './room.js'; import { Color } from 'three';
const S = 720, c = document.querySelector('canvas'), room = new Room(c, { calm: true }); room.size(S, S, 1); room.u.uShade.value.set('#000');
for (const o of room.scene.children.slice(0, 2)) o.visible = false; room.body[0].visible = false;                       // no shadow: the tile is a flat colour
const star = room.star = room.phones[0]; for (const p of room.phones) { p.show = p.want = 0; } Object.assign(star, { show: 1, want: 1, x: 0, z: 0, keep: true });
const all = [['pink', '#ff3b1f', 'talk', .62, 5.3, 2.02], ['blue', '#ffd60a', 'idle', .3, 3.5, .9], ['yellow', '#ff9cc6', 'talk', .3, 5.3, 2.02], ['red', '#ffffff', 'idle', .75, 3.5, .9]];
for (const [name, tint, mode, az, h, y] of all) {
  star.tint.set(tint); star.to.set(tint); star.mode = mode; star.left = 1e9; star.lift = mode === 'talk' ? 1 : 0; room.look({ x: 0, y, z: 0, az, el: .5, h, sx: 0, sy: 0 }); room.aim(); room.step(.001); room.u.uLine.value = 3.4; room.draw();
  const b = await new Promise((r) => c.toBlob(r, 'image/webp', .9)); await fetch('/' + name, { method: 'POST', body: b });
}
document.title = 'done'; await fetch('/done', { method: 'POST' });` }, bundle: true, format: 'esm', write: false });
const s = http.createServer((q, r) => { if (q.method === 'GET') return r.writeHead(200, { 'content-type': q.url === '/a.js' ? 'text/javascript' : 'text/html' }).end(q.url === '/a.js' ? out.outputFiles[0].text : '<!doctype html><title>drawing</title><canvas></canvas><script type="module" src="/a.js"></script>');
  const a = []; q.on('data', (d) => a.push(d)).on('end', () => { r.end(); const n = q.url.slice(1); if (/^(pink|blue|yellow|red)$/.test(n)) fs.writeFileSync(`${here}../web/phone-${n}.webp`, Buffer.concat(a)); if (n === 'done') { console.log('saved'); s.close(); s.closeAllConnections(); } }); }).listen(5792, '127.0.0.1', () => console.log('open http://127.0.0.1:5792'));
setTimeout(() => process.exit(1), 12e4).unref();
