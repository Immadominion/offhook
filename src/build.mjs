// npm run build: puts the pages together and packs the landing page's code.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { build } from 'esbuild';
import { EXAMPLES } from '../server/business.mjs'; import { TOOLS } from '../server/mcp.mjs'; import { APPS } from '../server/reach.mjs';
const here = fileURLToPath(new URL('./', import.meta.url)), web = path.join(here, '../web'), read = (f) => fs.readFileSync(path.join(here, 'pages', f), 'utf8'), esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const tones = ['pink', 'blue', 'yellow', 'red'];
const tiles = EXAMPLES.map((x, i) => `<article class="tile ${tones[i]}"><img src="/phone-${tones[i]}.webp" alt="" width="520" height="520" loading="lazy"><div><p class="where">${esc(x.trade)}, ${esc(x.place)}</p><h3>${esc(x.b.name)}</h3><p>${esc(x.ask)}</p></div><a class="btn small" href="/line/${x.id}" data-call="${x.id}" data-name="${esc(x.b.name)}">Ring them</a></article>`).join('\n      ');
const tools = TOOLS.map((t) => `<tr><th scope="row"><code>${t.name}</code></th><td>${esc(t.description)}</td></tr>`).join('\n        ');
const apps = Object.entries(APPS).map(([k, a]) => [k, `<h3>${esc(a.name)}</h3><ol>${a.steps.map((t) => `<li>${esc(t.replace('paste it here', 'paste it in your office').replace('type the name below exactly', 'type the name we give you, exactly'))}</li>`).join('')}</ol>`]).map(([k, t]) => (['email', 'telegram'].includes(k) ? `<!--if:${k}-->${t}<!--/${k}-->` : t)).join('\n      ');
for (const f of fs.readdirSync(path.join(here, 'pages')).filter((f) => /^[^_].*\.html$/.test(f))) {
  const own = f === 'index.html' ? '<a class="btn small" href="/line/tidewell" data-call="tidewell" data-name="Tidewell Plumbing">Try it out</a>' : '<a class="btn small" href="/?try">Try it out</a>', bar = read('_bar.html').replace('<!--try-->', own).replace(`href="/${f.replace('.html', '')}"`, (m) => `${m} aria-current="page"`);
  fs.writeFileSync(path.join(web, f), read(f).replace('<!--bar-->', () => bar.trim()).replace('<!--foot-->', () => read('_foot.html').trim()).replace('<!--tiles-->', () => tiles).replace('<!--tools-->', () => tools).replace('<!--apps-->', () => apps));
}
await build({ entryPoints: [path.join(here, 'landing/main.js')], bundle: true, format: 'esm', minify: true, external: ['/live.js'], outfile: path.join(web, 'landing.js'), logLevel: 'warning' });
