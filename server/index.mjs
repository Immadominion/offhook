import http from 'node:http'; import { person, wide } from './net.mjs'; import { counter } from './count.mjs'; import fs from 'node:fs'; import path from 'node:path'; import { gzipSync } from 'node:zlib'; import { createHash } from 'node:crypto'; import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { openStore } from './store.mjs';
import { Call, Setup } from './call.mjs';
import { clean, missing, EXAMPLES } from './business.mjs';
import { mcp } from './mcp.mjs'; import { tryCall, HOW } from './try.mjs'; import { slackOn } from './slack.mjs'; import { boxOn, readBox } from './box.mjs';
import { widener } from './small.mjs'; import { makeTeam } from './team.mjs'; import { APPS, mask } from './reach.mjs'; import { mail, mailOn } from './mail.mjs'; import { isEmail, secret, HEARS, FREE, MONTH, PACK } from './account.mjs';
import { feed, instant, refresh, forget, bare } from './calendar.mjs'; import { makePhone, phoneOn, nice, e164 } from './phone.mjs'; import { payOn, checkout, portal, genuine, paid, PRICE } from './pay.mjs'; import qrcode from 'qrcode-generator';

const n = (k, d) => Number(process.env[k] || d), PORT = n('PORT', 5700), HOST = process.env.HOST || '127.0.0.1', LOCAL = HOST === '127.0.0.1';
const MAX_AT_ONCE = n('MAX_AT_ONCE', 6), DAY_MINUTES = n('DAY_MINUTES', 60), PAID_AT_ONCE = n('PAID_AT_ONCE', 20), DEMO_MS = n('DEMO_MS', 4 * 60e3);   // free voice minutes a day for everyone together, so a mistake can't burn the credit. Our own demo lines have a pot of the same size, so free lines can't use up what a visitor came to hear. Lines that pay or have a code are in neither.
const SITE = process.env.SITE || `http://${HOST}:${PORT}`, OWNER_HERE = LOCAL && process.env.OWNER_HERE === '1';        // on this computer only: open any office without a key
const web = fileURLToPath(new URL('../web/', import.meta.url)), store = openStore(process.env.DB || fileURLToPath(new URL('../data/offhook.db', import.meta.url)));
const calls = new Map(), day = () => new Date().setHours(0, 0, 0, 0), running = (f = () => true) => [...calls.values()].filter(f).reduce((a, c) => a + (Date.now() - c.started) / 6e4, 0);
const room = (pool = 'free') => { const now = [...calls.values()].filter((c) => c.pool === pool).length; return pool === 'paid' ? now < PAID_AT_ONCE : now < MAX_AT_ONCE && store.spent(pool) + running((c) => c.pool === pool) < DAY_MINUTES; };
store.tidy(); setInterval(() => store.tidy(), 36e5).unref();

const { allow, all: allowAll, sweep } = counter(); setInterval(sweep, 6e4).unref();
const ip = (q) => person((process.env.TRUST_PROXY === '1' && q.headers['fly-client-ip']) || q.socket.remoteAddress);
const ours = (q) => { const h = q.headers.host || ''; return LOCAL ? h === `127.0.0.1:${PORT}` || h === `localhost:${PORT}` : h === new URL(SITE).host; };
const sameSite = (q) => { const o = q.headers.origin; if (!o) return q.method === 'GET' || !q.headers.cookie; try { return new URL(o).host === q.headers.host; } catch { return false; } };
// One browser can hold the keys to several businesses. ?line= says which one is meant, and only counts if its key is here.
const keysOf = (q) => (/(?:^|; )offhook=([\w.-]+)/.exec(q.headers.cookie || '')?.[1] || '').split('.').filter(Boolean).slice(0, 12), setKeys = (list) => `offhook=${list.join('.')}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${list.length ? 15552000 : 0}${SITE.startsWith('https') ? '; Secure' : ''}`;
const mine = (q) => keysOf(q).map((k) => ({ key: k, ...store.session(k) })).filter((x) => x.line);
function office(q, u) { const all = mine(q), want = u.searchParams.get('line'), x = want ? all.find((s) => s.line === want) : all.at(-1), l = x && store.line(x.line); if (l) return { l, who: x, all }; const h = OWNER_HERE && want && store.line(want); return h ? { l: h, who: { line: want, role: 'owner' }, all } : null; }
const giveKey = (q, line, person) => setKeys([...mine(q).filter((x) => x.line !== line).map((x) => x.key), store.key(line, 'browser', person)]);
// Every email to an address nobody has proved goes through here, bookings too: so many a day to one address, from one business, and from all of us.
// The last count is shared, so it is kept apart three ways: businesses that pay, other businesses' bookings, and other businesses' own emails. Free lines can't use up what a paying one needs.
const stranger = (l, to, more = []) => allowAll([...more, [`mail-line:${l.id}`, 150], [`mail-all:${l.plan().paid ? 'paid' : more.length ? 'asks' : 'bookings'}`, 1000], [`mail-to:${String(to).trim().toLowerCase()}`, 4]], 864e5);
const { confirm, desks, desk, pick, look, act, tell, send: sendTo, summaries, telegram, bot } = makeTeam({ store, SITE, calls, allow, stranger }); if (process.env.TELEGRAM_TOKEN) telegram();
const mayMail = (l, q, to) => mailOn() && stranger(l, to, [[`mail-asks:${l.id}`, 40], [`mail-ip:${ip(q)}`, 80]]);
// People who hide their number share one count for each line, so a busy evening on one line never shuts another. On our own lines they get 20 calls a day between them.
const phone = makePhone({ store, SITE, begin(line, caller, leg) {
  const who = caller || `hidden:${line.id}`; if (line.kind !== 'owner' && !allow(`rings:${who}`, LOCAL ? 200 : caller ? 6 : 20, 864e5)) return { why: 'busy' };
  return begin(line, { number: caller, phone: caller, key: `phone:${who}`, most: caller ? 12 : 60, leg });
}, missed(line, caller, why) {
  if (line.kind === 'example') return; const text = `${caller ? 'Called' : 'Somebody hiding their number called'} while ${why === 'resting' ? 'your line had no minutes left' : 'every line was busy'}.`;
  line.message({ kind: 'customer', phone: caller, number: caller, text }); tell(line, { event: 'message', title: `Missed call: ${caller ? nice(caller) : 'hidden number'}`, text });
} });
const refreshAll = () => { for (const id of new Set([...desks].map((d) => d.line))) refresh(store.line(id)); };

/* ---------- pages ---------- */
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8' };
const pages = { '/': 'index.html', '/setup': 'setup.html', '/office': 'office.html', '/desk': 'office.html', '/docs': 'docs.html', '/book': 'book.html', '/signin': 'signin.html', '/privacy': 'privacy.html', '/terms': 'terms.html' };
const guard = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', 'permissions-policy': 'microphone=(self), camera=(), geolocation=()', 'content-security-policy': "default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors " + (LOCAL && process.env.FRAMES === '1' ? "'self'" : "'none'") };   // FRAMES: only for looking at phone sizes side by side on this computer
const packed = new Map();
const safe = (t) => String(t || '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt()};`);
function page(q, r, name, status = 200, fill = null) {
  const file = path.join(web, name), ext = path.extname(name);
  fs.stat(file, (e, st) => { if (e || !types[ext]) return name === '404.html' ? r.writeHead(404).end('Not here') : page(q, r, '404.html', 404);
    fs.readFile(file, (e2, d) => { if (e2) return r.writeHead(500).end(); const tel = phone.shown(), has = { email: mailOn(), telegram: !!bot.name, box: boxOn(), phone: !!tel, link: !tel }, on = `${name}:${Object.values(has)}`; if (ext === '.html' || ext === '.txt') { let t = d.toString().replace(/<!--if:(\w+)-->([\s\S]*?)<!--\/\1-->/g, (_, k, x) => (has[k] ? x : '')).replaceAll('{site}', SITE).replaceAll('{phone}', nice(tel)).replaceAll('{tel}', `tel:${tel}`); for (const [k, v] of Object.entries(fill || {})) t = t.replaceAll(`{${k}}`, () => safe(v)); d = Buffer.from(t); } const zip = !/woff2|jpg|webp/.test(ext) && /gzip/.test(q.headers['accept-encoding'] || ''); if (zip) { const c = !fill && packed.get(on); if (c?.at === st.mtimeMs) d = c.d; else { d = gzipSync(d); if (!fill) packed.set(on, { at: st.mtimeMs, d }); } } const tag = `"${createHash('sha1').update(d).digest('base64url')}"`; if (!LOCAL && status === 200 && q.headers['if-none-match'] === tag) return r.writeHead(304, { etag: tag, 'cache-control': 'no-cache', ...guard }).end(); r.writeHead(status, { 'content-type': types[ext], etag: tag, 'cache-control': LOCAL ? 'no-store' : 'no-cache', ...(zip ? { 'content-encoding': 'gzip', vary: 'accept-encoding' } : {}), ...guard }); r.end(q.method === 'HEAD' ? undefined : d); }); });
}
const read = (q, max = 65536) => new Promise((ok, no) => { let s = 0; const a = []; q.on('data', (d) => { if ((s += d.length) > max) { no(Object.assign(new Error('Too long'), { status: 413 })); q.destroy(); } else a.push(d); }); q.on('end', () => ok(Buffer.concat(a).toString())); q.on('error', no); });
const send = (r, status, o, more = {}) => { r.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...guard, ...more }); r.end(o === undefined ? undefined : JSON.stringify(o)); };
const file = (r, name, type, text) => { r.writeHead(200, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', ...(name ? { 'content-disposition': `attachment; filename="${name}"` } : {}), ...guard }); r.end(text); };
const link = (id) => `${SITE}/line/${id}`;

const UP = new Date().toISOString(); let tries = 0;                                                                // written calls going on right now
async function api(q, r, u) {
  const p = u.pathname.slice(5), key = `${q.method} ${p}`; if (!sameSite(q)) return send(r, 403, { error: 'This has to come from our own page.' });
  const body = async () => { if (!/^application\/json/.test(q.headers['content-type'] || '')) throw Object.assign(new Error('Send JSON'), { status: 415 }); const o = JSON.parse(await read(q) || '{}'); if (!o || typeof o !== 'object') throw new SyntaxError(); return o; };
  if (key === 'GET status') return send(r, 200, { answering: !!process.env.DEEPGRAM_API_KEY, up_since: UP, connectors: [['Slack', slackOn(), 'our front desk rings our team'], ['Box', boxOn(), 'our front desk reads what it knows from a file, and files a note of every call']].map(([name, on, does]) => { const w = store.workedAt(name); return { name, on, does, worked: w?.times || 0, last: w ? new Date(w.at).toISOString() : null }; }).filter((c) => c.on || c.worked) });
  if (key === 'GET examples') return send(r, 200, EXAMPLES.map(({ id, trade, place, ask, b }) => ({ id, trade, place, ask, name: b.name, details: b })));
  if (key === 'GET times') return send(r, 200, { minutes: store.line('offhook').business.length, times: store.line('offhook').freeTimes().map((t) => ({ slot: t.slot, at: instant(t.slot, store.line('offhook').business.timezone) })) });
  if (key === 'POST book') {
    const b = await body(), who = String(b.contact || '').trim(); if (!allow(`book:${ip(q)}`, 5, 36e5)) return send(r, 429, { error: 'That’s a lot of bookings. Try again in an hour.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(who) && who.replace(/\D/g, '').length < 7) return send(r, 400, { error: 'Add an email or a phone number, so we can send you the link.', field: 'contact' });
    const x = store.line('offhook').book({ slot: b.slot, name: b.name, phone: who, note: [b.company, b.about].filter(Boolean).join('. ') }); if (x.ok) { tell(store.line('offhook'), { event: 'booking', title: `Session booked: ${x.day}, ${x.time}`, text: [b.name, b.company, who, b.about].filter(Boolean).join('\n').slice(0, 900), booking: x.id }); confirm(store.line('offhook'), x.id); } return x.ok ? send(r, 201, { ok: true, emailed: mailOn() && isEmail(who) }) : send(r, 409, { error: /not free/.test(x.why) ? 'Someone just took that time. Pick another.' : 'Add your name.', field: /not free/.test(x.why) ? 'slot' : 'name' });
  }
  if (key === 'POST lines') {
    const b = await body(); if (!allowAll([[`make:${ip(q)}`, 5], [`make:${wide(ip(q))}`, 20]], 864e5) || store.linesSince(day()) > n('LINES_A_DAY', 200)) return send(r, 429, { error: 'That’s all the new lines for today. Try again tomorrow.' });
    const c = store.create(b); if (c.wrong.length) return send(r, 400, { error: c.wrong.join('. ') }); const l = store.line(c.id), email = isEmail(b.email) ? b.email.trim() : null, person = l.addPerson({ role: 'owner', email }), code = b.code ? l.redeem(b.code) : null;
    const emailed = !!email && mayMail(l, q, email); if (emailed) { const id = l.addChannel({ kind: 'email', name: email, address: { email, stop: secret(18) }, ready: false }); mail(email, { title: 'Confirm your email for Offhook', text: 'Someone set up a line with this address. If that was you, open this link: calls, bookings and messages then reach you here, and you can open your office on any device. If it wasn’t, ignore this.', button: { text: 'Confirm my email', url: `${SITE}/in/${l.link('email', 7 * 864e5, { channel: id, person, to: email })}` } }); }
    return send(r, 201, { id: c.id, code, minutes: Math.round(l.plan().left), emailed }, { 'set-cookie': giveKey(q, c.id, person) });
  }
  if (p === 'try' && (q.method === 'POST' || q.method === 'GET')) {
    const b = q.method === 'POST' ? await body() : { line: u.searchParams.get('line'), say: u.searchParams.getAll('say'), team: u.searchParams.get('team') }; if (q.method === 'GET' && !b.say.length) return send(r, 200, HOW);
    const say = (Array.isArray(b.say) ? b.say : [b.say]).map((x) => String(x ?? '').trim().slice(0, 400)).filter(Boolean).slice(0, 6), l = b.business ? null : store.line(String(b.line || 'tidewell')), own = b.business && clean(b.business).b, about = own || (l && l.kind !== 'owner' && l.business);
    if (!say.length) return send(r, 400, { error: 'Add "say": a list of what the caller says.', how: HOW }); if (!about) return send(r, 404, { error: 'No line by that name to try. Use one of these, or send your own "business".', lines: HOW.lines }); const gap = missing(about); if (gap.length) return send(r, 400, { error: `The business still needs: ${gap.join(', ')}.`, how: HOW });
    if (!allow(`try:${ip(q)}`, 12, 36e5)) return send(r, 429, { error: 'That’s 12 calls this hour. Try again later.' }); if (tries >= 4 || !room('demo')) return send(r, 503, { error: 'All lines are busy. Try again in a minute.' }, { 'retry-after': '60' });
    tries++; const from = Date.now(); try { return send(r, 200, await tryCall({ business: about, say, team: String(b.team || '').trim().slice(0, 300) || undefined })); } finally { tries--; store.addSpent('demo', (Date.now() - from) / 6e4); }
  }
  if (await visitor(q, r, p, key, body)) return;
  if (q.method === 'GET' && p.startsWith('line/')) { const l = store.line(p.slice(5)); return l ? send(r, 200, { id: l.id, name: l.business.name, about: l.business.about, area: l.business.area, example: l.kind === 'example', ready: !missing(l.business).length, open: l.kind !== 'owner' || l.plan().can }) : send(r, 404, { error: 'No line here.' }); }
  if (!p.startsWith('office')) return send(r, 404, { error: 'Not here.' });
  const at = office(q, u); if (!at) return send(r, 401, { error: 'No office on this browser yet.' }); const { l, who } = at, boss = who.role === 'owner', [, what, id, extra] = p.split('/');
  if (key === 'GET office') { const pl = l.plan(); return send(r, 200, { id: l.id, kind: l.kind, role: who.role, me: who.person || null, lines: at.all.map((x) => ({ id: x.line, name: store.line(x.line)?.business.name })), link: link(l.id), phone: ((n, p) => (n || p.number ? { ours: nice(n), code: p.code, own: nice(p.number) || null } : null))(phone.shown(), l.phone()), site: SITE, details: l.business, missing: missing(l.business), now: l.now(), live: [...calls.values()].filter((c) => c.line?.id === l.id).map((c) => ({ id: c.id, started: c.started, state: c.state, name: c.name || null, last: c.transcript.findLast((t) => t.who !== 'did') })), calls: l.calls(), bookings: l.bookings(), messages: l.messages(), team: desk.anyone(l.id),
    plan: { ...pl, left: Math.ceil(Math.max(0, pl.left - running((c) => c.line?.id === l.id))), price: PRICE, pack: PACK, on: payOn() }, people: l.people(), channels: l.channels().map((c) => ({ id: c.id, kind: c.kind, app: APPS[c.kind].name, name: c.name, where: mask(c, boss), hears: c.hears, ready: c.ready, trouble: c.trouble })), calendar: ((c) => ({ out: boss && c.out ? `${SITE}/calendar/${c.out}.ics` : null, theirs: c.theirs ? new URL(c.theirs).hostname : null, trouble: c.trouble }))(l.calendar()) }); }
  if (q.method === 'GET' && what === 'call') { const c = l.call(id); return c ? send(r, 200, c) : send(r, 404, { error: 'That call is gone.' }); }
  if (key === 'GET office/apps') return send(r, 200, Object.entries(APPS).filter(([k]) => (k !== 'telegram' || bot.name) && (k !== 'email' || mailOn())).map(([kind, a]) => ({ kind, name: a.name, ask: a.ask || null, like: a.like || null, steps: a.steps, join: !!a.join, make: !!a.make })));
  if (key === 'GET office/qr') { const c = qrcode(0, 'M'); c.addData(link(l.id)); c.make(); const n = c.getModuleCount(); let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (c.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`; return file(r, u.searchParams.has('save') ? 'ring-us.svg' : null, 'image/svg+xml', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-3 -3 ${n + 6} ${n + 6}"><path fill="#fff" d="M-3-3h${n + 6}v${n + 6}h-${n + 6}z"/><path d="${d}"/></svg>`); }
  if (l.kind === 'example' && !(what === 'message' || what === 'call' || what === 'booking')) return send(r, 403, { error: 'This is a made-up company. Set up your own to change things.' });
  if (q.method === 'POST' && what === 'message' && extra === 'done') return send(r, l.done(id) ? 200 : 404, {});
  if (q.method === 'DELETE' && what === 'booking') return send(r, l.cancel(id) ? 200 : 404, {});
  if (!boss) return send(r, 403, { error: 'Only an owner can change this.' });
  if (key === 'PATCH office/details') { const c = l.change(await body()); return c.wrong.length ? send(r, 400, { error: c.wrong.join('. ') }) : send(r, 200, { details: l.business, missing: missing(l.business) }); }
  if (key === 'POST office/key') return send(r, 201, { key: store.key(l.id, 'assistant') });
  if (q.method === 'DELETE' && what === 'call') return send(r, l.forget(id) ? 200 : 404, {});

  /* where the team is reached */
  if (key === 'POST office/channels') {
    const b = await body(), app = Object.hasOwn(APPS, b.kind) && APPS[b.kind]; if (!app) return send(r, 400, { error: 'Pick one of the apps.' }); if (l.channels().length >= 20) return send(r, 400, { error: 'That’s 20 already. Remove one first.' }); if (!allow(`channel:${l.id}`, 40, 864e5)) return send(r, 429, { error: 'That’s a lot of changes for one day. Try again tomorrow.' });
    if (app.join) { if (!bot.name) return send(r, 400, { error: 'Telegram isn’t switched on yet.' }); const t = () => l.link('telegram', 36e5); return send(r, 200, { join: `https://t.me/${bot.name}?start=${t()}`, group: `https://t.me/${bot.name}?startgroup=${t()}` }); }
    const name = String(b.name || '').trim() || app.name;
    if (b.kind === 'email') {
      const email = String(b.address || '').trim(); if (!isEmail(email)) return send(r, 400, { error: 'That doesn’t look like an email address.' }); if (!mailOn()) return send(r, 400, { error: 'Email isn’t switched on yet.' }); if (!mayMail(l, q, email)) return send(r, 429, { error: 'That’s enough links for today. Try again tomorrow.' });
      const cid = l.addChannel({ kind: 'email', name: b.name || email, address: { email, stop: secret(18) }, ready: false }), m = await mail(email, { title: `${bare(l.business.name) || 'A business'} wants to reach you here`, text: 'When a caller needs a person, books something or leaves a message, you get an email. If you didn’t expect this, ignore it and nothing more is sent.', button: { text: 'Yes, reach me here', url: `${SITE}/in/${l.link('email', 7 * 864e5, { channel: cid, to: email })}` } });
      if (!m.ok) { l.removeChannel(cid); return send(r, 502, { error: m.trouble }); } return send(r, 201, { id: cid, waiting: true });
    }
    if (b.kind === 'ntfy') { const topic = `offhook-${secret(12).replace(/[^\w-]/g, '')}`; return send(r, 201, { id: l.addChannel({ kind: 'ntfy', name, address: { topic } }), topic }); }
    const a = app.check(b.address); if (!a) return send(r, 400, { error: b.kind === 'webhook' ? 'That needs to be an address on the internet that starts with https.' : `That isn’t a ${app.name} address. It should look like ${app.like}` });
    if (b.kind === 'webhook') a.key = `sign_${secret(24)}`; const cid = l.addChannel({ kind: b.kind, name, address: a }), c = l.channel(cid);
    const t = await sendTo(l, c, { event: 'test', title: `${l.business.name} is connected`, text: 'This is where you’ll hear about callers who need a person, new bookings and messages.', button: { text: 'Open your office', url: `${SITE}/office?line=${l.id}#team` } });
    if (!t.ok) { l.removeChannel(cid); return send(r, 400, { error: `${t.trouble} Nothing was saved.` }); } return send(r, 201, { id: cid, ...(a.key ? { key: a.key } : {}) });
  }
  if (what === 'channel') {
    const c = l.channel(id); if (!c) return send(r, 404, { error: 'That one is gone.' });
    if (q.method === 'PATCH') { const b = await body(); if (b.hears && !(Array.isArray(b.hears) && b.hears.every((h) => HEARS.includes(h)))) return send(r, 400, { error: 'Pick from the list.' }); l.changeChannel(id, { name: b.name, hears: b.hears }); return send(r, 200, {}); }
    if (q.method === 'DELETE') return send(r, l.removeChannel(id) ? 200 : 404, {});
    if (q.method === 'POST' && extra === 'test') { if (!allow(`test:${l.id}`, 20, 36e5)) return send(r, 429, { error: 'That’s a lot of tests. Try again in an hour.' }); if (!c.ready && c.kind === 'email') return send(r, 400, { error: 'Open the link we sent to that address first.' }); const t = await sendTo(l, c, { event: 'test', title: 'This is a test', text: `Messages from the line for ${l.business.name} arrive here.`, button: { text: 'Open your office', url: `${SITE}/office?line=${l.id}#team` } }); if (t.ok && !c.ready) l.changeChannel(id, { ready: true }); return send(r, t.ok ? 200 : 502, t.ok ? {} : { error: t.trouble }); }
  }
  /* a phone number of its own: asked for here, set up by us */
  if (key === 'POST office/number') {
    const b = await body(), us = store.line('offhook'), keep = b.keep ? e164(b.keep) : null, reach = String(b.contact || '').trim().slice(0, 80); if (!phoneOn()) return send(r, 503, { error: 'Phone numbers aren’t switched on yet.' }); if (b.keep && !keep) return send(r, 400, { error: 'Write that number with its area code.' }); if (!isEmail(reach) && !e164(reach)) return send(r, 400, { error: 'Add an email or a phone number, so we can tell you when it’s ready.' });
    if (!allow(`number:${l.id}`, 3, 864e5)) return send(r, 429, { error: 'We have your request. We’ll be in touch.' }); const text = [`Wants a phone number for ${l.business.name} (${l.id}).`, keep ? `Forwarding ${nice(keep)} to it.` : 'A new number.', b.area ? `Area code ${String(b.area).replace(/\D/g, '').slice(0, 5)}.` : '', l.plan().own ? 'On a paid plan.' : 'Still on free minutes.'].filter(Boolean).join(' ');
    us.message({ kind: 'customer', name: l.business.name, phone: reach, text }); tell(us, { event: 'message', title: `Phone number wanted: ${l.business.name}`, text: `${text}\n${reach}` }); return send(r, 201, {});
  }
  /* people */
  if (key === 'POST office/people') { const b = await body(); b.email = String(b.email || '').trim().toLowerCase(); const name = String(b.name || '').trim(); if (!name) return send(r, 400, { error: 'Add their name.' }); if (l.people().length >= 50) return send(r, 400, { error: 'That’s 50 people already.' }); if (b.email && !isEmail(b.email)) return send(r, 400, { error: 'That doesn’t look like an email address.' }); const person = l.addPerson({ name, email: b.email || null, role: b.role }), url = `${SITE}/in/${l.link('invite', 7 * 864e5, { person })}`; if (b.email && mayMail(l, q, b.email)) mail(b.email, { title: `Join ${bare(l.business.name) || 'the team'}`, text: 'You’ll see its calls, messages and bookings, and can pick up when a caller needs a person.', button: { text: 'Open the office', url: `${SITE}/in/${l.link('invite', 7 * 864e5, { person, to: b.email })}` } }); return send(r, 201, { id: person, url }); }
  if (q.method === 'DELETE' && what === 'person') return Number(id) === who.person ? send(r, 400, { error: 'You can’t remove yourself.' }) : l.removePerson(id) ? send(r, 200, {}) : send(r, 400, { error: 'There has to be one owner.' });
  if (key === 'POST office/device') { let person = who.person; if (!person) { person = l.people().find((x) => x.role === 'owner')?.id || l.addPerson({ role: 'owner' }); const k = at.all.find((x) => x.line === l.id)?.key; if (k) store.attach(k, person); } const url = `${SITE}/in/${l.link('device', 15 * 6e4, { person })}`, c = qrcode(0, 'M'); c.addData(url); c.make(); const nn = c.getModuleCount(); let d = ''; for (let y = 0; y < nn; y++) for (let x = 0; x < nn; x++) if (c.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`; return send(r, 201, { url, size: nn, path: d }); }
  if (key === 'PATCH office/me') { const b = await body(); b.email = String(b.email || '').trim().toLowerCase(); if (b.email && !isEmail(b.email)) return send(r, 400, { error: 'That doesn’t look like an email address.' }); const person = who.person || l.people().find((x) => x.role === 'owner')?.id || l.addPerson({ role: 'owner' }); l.changePerson(person, { name: b.name, email: b.email }); const me = l.person(person); if (b.email && !me.sure && mayMail(l, q, me.email)) mail(me.email, { title: 'Confirm your email for Offhook', text: 'Open this link and you can sign in to your office with this address. If you didn’t ask for it, ignore this.', button: { text: 'Confirm my email', url: `${SITE}/in/${l.link('email', 7 * 864e5, { person, to: me.email })}` } }); return send(r, 200, {}); }
  /* minutes and money */
  if (key === 'POST office/code') { if (!allow(`code:${ip(q)}`, 20, 36e5)) return send(r, 429, { error: 'Too many tries. Try again in an hour.' }); const c = l.redeem((await body()).code); return send(r, c.ok ? 200 : 400, c.ok ? { minutes: c.minutes } : { error: c.why }); }
  if (key === 'POST office/pay') { const b = await body(), w = b.what === 'pack' ? 'pack' : 'month'; if (!payOn()) return send(r, 503, { error: 'Paying by card isn’t open yet. Book a session and we’ll keep your line running.' }); try { return send(r, 200, { url: await checkout(l.id, w, `${SITE}/office?line=${l.id}&paid=1#plan`) }); } catch (e) { console.error('checkout trouble', e.message); return send(r, 502, { error: 'The payment page didn’t open. Try again in a minute.' }); } }
  if (key === 'POST office/portal') { if (!payOn()) return send(r, 503, { error: 'Paying by card isn’t open yet.' }); try { return send(r, 200, { url: await portal(l.id, `${SITE}/office?line=${l.id}#plan`) }); } catch { return send(r, 502, { error: 'That page didn’t open. Try again in a minute.' }); } }
  /* calendar */
  if (key === 'POST office/calendar') { const b = await body(); if (b.address && !(allow(`calendar:${l.id}`, 12, 36e5) && allow(`calendar-ip:${ip(q)}`, 30, 36e5))) return send(r, 429, { error: 'That’s a lot of tries. Try again in an hour.' }); l.setBusy([]); forget(l.id); if (!b.address) { l.calendarTheirs(null); return send(r, 200, {}); } const a = String(b.address).trim().replace(/^webcal:/i, 'https:'); if (!/^https:/i.test(a)) return send(r, 400, { error: 'Paste the whole address. It starts with https.' }); const was = l.calendar().theirs; l.calendarTheirs(a); const t = await refresh(l, { old: 0 }); if (!t?.ok) { l.calendarTheirs(was); return send(r, 400, { error: 'We couldn’t read a calendar there. Check that it’s the secret address ending in .ics.' }); } return send(r, 200, {}); }
  if (key === 'POST office/calendar/out') return send(r, 201, { url: `${SITE}/calendar/${l.calendarOut()}.ics` });
  /* leaving */
  if (key === 'GET office/export') return file(r, `${l.id}.json`, 'application/json', JSON.stringify({ business: l.business, made: new Date().toISOString(), ...l.everything() }, null, 1));
  if (key === 'DELETE office') { const b = await body(); if (String(b.name || '').trim().toLowerCase() !== l.business.name.toLowerCase()) return send(r, 400, { error: 'Type the business name exactly, to be sure.' }); if (l.plan().paid && l.plan().state === 'active') return send(r, 400, { error: 'Cancel the plan first, so you aren’t charged again.' }); for (const c of calls.values()) if (c.line?.id === l.id) c.finish(); l.erase(); forget(l.id); return send(r, 200, {}, { 'set-cookie': setKeys(mine(q).map((x) => x.key)) }); }
  send(r, 404, { error: 'Not here.' });
}

/* ---------- people who aren't in an office: signing in, opening a link from a message, picking up ---------- */
async function visitor(q, r, p, key, body) {
  const done = (status, o, more) => (send(r, status, o, more), true), [root, t] = p.split('/');
  if (root === 'in' && t && q.method === 'GET') { const x = store.peek(t), l = x && store.line(x.line); return l ? done(200, { use: x.use, business: l.business.name, name: x.person ? l.person(x.person)?.name : null }) : done(404, { error: 'This link has been used, or it’s too old.' }); }
  if (key === 'POST in') {                                                    // opening a page never uses the link up, pressing its button does: mail scanners open every link they see
    const token = (await body()).token, x = store.peek(token); if (!x || !['device', 'invite', 'signin', 'email'].includes(x.use)) return done(404, { error: 'This link has been used, or it’s too old.' }); store.open(token, x.use); const l = store.line(x.line);
    const old = () => done(404, { error: 'This link has been used, or it’s too old.' }), to = x.to && String(x.to).trim().toLowerCase(), still = (y) => { const p = store.line(y.line)?.person(y.person); return p && (!to || p.email === to); };   // a link we mailed opens nothing once the address on the team has changed
    if (to && x.person && !l.proved(x.person, to)) return old();
    if (x.use === 'email') { const same = x.channel && l.channel(x.channel)?.address.email === x.to; if (same) l.changeChannel(x.channel, { ready: true }); else if (!x.person) return done(404, { error: 'That address isn’t on this team any more.' }); const own = x.person && l.person(x.person); return done(200, { use: x.use, business: l.business.name, office: !!own }, own ? { 'set-cookie': giveKey(q, l.id, own.id) } : {}); }
    const all = (x.all || [{ line: x.line, person: x.person }]).filter(still); if (!all.length) return done(404, { error: 'You’re not on this team any more.' });
    const keep = mine(q).filter((y) => !all.some((z) => z.line === y.line)).map((y) => y.key); return done(200, { use: x.use, line: all.at(-1).line }, { 'set-cookie': setKeys([...keep, ...all.map((y) => store.key(y.line, 'browser', y.person))]) });
  }
  if (key === 'GET signin') return done(200, { on: mailOn() });
  if (key === 'POST signin') {
    const email = String((await body()).email || '').trim().toLowerCase(); if (!isEmail(email)) return done(400, { error: 'That doesn’t look like an email address.' }); if (!mailOn()) return done(503, { error: 'Email isn’t switched on yet. Open your office where you’re signed in, and choose Team, then Open on another device.' });
    if (!allow(`signin:${ip(q)}`, 10, 36e5)) return done(429, { error: 'Too many tries. Try again in an hour.' }); const all = store.byEmail(email).map((x) => ({ line: x.line, person: x.id }));
    if (all.length && allow(`signin:${email}`, 5, 36e5)) mail(email, { title: 'Open your office', text: 'Press the button to sign in on this device. The link works once, for 30 minutes. If you didn’t ask for it, ignore it.', button: { text: 'Open my office', url: `${SITE}/in/${store.line(all[0].line).link('signin', 30 * 6e4, { all, to: email })}` } }); return done(200, {});   // the same answer either way, so nobody can find out who has an account
  }
  if (key === 'POST signout') { for (const x of mine(q)) store.dropKey(x.key); return done(200, {}, { 'set-cookie': setKeys([]) }); }
  if (root === 'stop' && t) { const x = store.stopEmail(t, q.method === 'POST'); return x ? done(200, { business: store.line(x.line)?.business.name }) : done(404, { error: 'Those emails are already stopped.' }); }
  if (root === 'line' && q.method === 'POST' && p.endsWith('/message')) {       // when the line can't answer, a written message still gets through
    const l = store.line(t), b = await body(), text = String(b.text || '').trim(), contact = String(b.contact || '').trim(); if (!l || l.kind === 'example') return done(404, { error: 'No line here.' }); if (!text) return done(400, { error: 'Write your message first.', field: 'text' }); if (!isEmail(contact) && contact.replace(/\D/g, '').length < 7) return done(400, { error: 'Add an email or phone number, so they can reach you.', field: 'contact' });
    if (!allow(`write:${ip(q)}`, 5, 36e5) || !allow(`write:${l.id}`, 60, 864e5)) return done(429, { error: 'That’s a lot of messages. Try again in an hour.' }); const name = String(b.name || '').trim().slice(0, 80); l.message({ name, phone: contact.slice(0, 80), text }); tell(l, { event: 'message', title: `Message from ${name || 'a customer'}`, text: `${text.slice(0, 600)}\n${contact.slice(0, 80)}` }); return done(201, {});
  }
  if (root === 'pickup' && t) { if (!allow(`pickup:${ip(q)}`, 600, 36e5)) return done(429, { error: 'Too many tries.' }); if (q.method === 'GET') { const x = look(t); return x ? done(200, x) : done(404, { error: 'This link is too old.' }); } if (q.method === 'POST') { const x = act(t, await body()); return done(x.ok ? 200 : 409, x.ok ? {} : { error: x.why }); } }
  return false;
}
const server = http.createServer(async (q, r) => {
  try {
    if (!ours(q)) return r.writeHead(421).end('Wrong address');
    const u = new URL(q.url, 'http://x');
    if (u.pathname === '/mcp') {
      if (q.headers.origin && !sameSite(q)) return send(r, 403, { error: 'Not from a web page.' }); if (q.method !== 'POST') return send(r, 405, undefined, { allow: 'POST' });
      const id = store.who(/^Bearer (off_[\w-]+)$/.exec(q.headers.authorization || '')?.[1], 'assistant'); if (!id) return allow(`key:${ip(q)}`, 60, 36e5) ? send(r, 401, { error: 'Missing or wrong key. Make one in your office, under Connect.' }, { 'www-authenticate': 'Bearer' }) : send(r, 429, { error: 'Too many tries.' });
      if (!allow(`mcp:${id}`, 600, 36e5)) return send(r, 429, { error: 'Too many requests. Try again in an hour.' });
      const a = await mcp(q, await read(q), store.line(id), { link, allow, room, phone: (l) => { const n = phone.shown(), p = l.phone(); return p.number ? nice(p.number) : n ? `${nice(n)}, then key in ${p.code}` : null; }, used: (m) => store.addSpent('free', m) }); return send(r, a.status, a.body);
    }
    if (u.pathname === '/phone/hook') { if (q.method !== 'POST') return send(r, 405, undefined, { allow: 'POST' }); if (!phoneOn()) return send(r, 404, { error: 'Not here.' }); return (await phone.hook(await read(q, 1 << 18), q.headers.authorization)) ? send(r, 200, {}) : send(r, 401, { error: 'Not from the phone company.' }); }
    if (u.pathname === '/pay/hook') { if (q.method !== 'POST') return send(r, 405, undefined, { allow: 'POST' }); const raw = await read(q, 1 << 20); if (!genuine(raw, q.headers)) return send(r, 401, { error: 'Not from the payment company.' }); const x = paid(JSON.parse(raw), store); if (x) console.log('paid:', x.what); return send(r, 200, {}); }
    if (u.pathname.startsWith('/calendar/')) { const l = store.byCalendar(/^\/calendar\/([\w-]{20,40})\.ics$/.exec(u.pathname)?.[1]); return l ? file(r, null, 'text/calendar', feed(l)) : page(q, r, '404.html', 404); }
    if (u.pathname.startsWith('/api/')) return await api(q, r, u);
    if (q.method !== 'GET' && q.method !== 'HEAD') return send(r, 405, { error: 'Not here.' });
    if (/^\/line\/[\w-]+$/.test(u.pathname)) { const l = store.line(u.pathname.slice(6)); return l ? page(q, r, 'line.html', 200, { name: l.business.name || 'us', about: l.business.about || 'Ring us from your browser.', address: `${SITE}${u.pathname}` }) : page(q, r, '404.html', 404); }
    if (/^\/pickup\/[\w-]{20,60}$/.test(u.pathname)) return page(q, r, 'pickup.html'); if (/^\/(?:in|stop)\/[\w-]{20,60}$/.test(u.pathname)) return page(q, r, 'in.html');
    page(q, r, pages[u.pathname] || path.basename(u.pathname));
  } catch (e) { if (r.headersSent) return r.destroy(); const s = e.status || (e instanceof SyntaxError ? 400 : 500); if (s === 500) console.error('page trouble', e.message); send(r, s, { error: s === 500 ? 'Something broke on our side. Try again.' : s === 400 ? 'That isn’t JSON.' : e.message }); }
});

/* ---------- sound ---------- */
const wss = new WebSocketServer({ noServer: true, maxPayload: 1 << 18 }), json = (ws, o) => ws.readyState === 1 && ws.send(JSON.stringify(o));
server.on('upgrade', (q, sock, head) => {
  sock.on('error', () => {}); const o = q.headers.origin; let from = null; try { from = o && new URL(o).host; } catch {} if (!ours(q) || (o && from !== q.headers.host)) return sock.destroy();        // only our own pages may open a call
  wss.handleUpgrade(q, sock, head, (ws) => { ws.on('error', () => ws.terminate()); const u = new URL(q.url, 'http://x'); if (u.searchParams.get('mic') === 'small') ws.wide = widener(); ws.on('message', (d, bin) => { if (bin || d.length > 80) return; const m = note(d); if (m.type === 'knock') json(ws, { type: 'knock', t: Number(m.t) || 0 }); }); if (u.pathname === '/call') onCaller(ws, u, q); else if (u.pathname === '/setup-call') onSetup(ws, q); else if (u.pathname === '/desk-line') onDesk(ws, u, q); else if (u.pathname === '/pick-line') onPick(ws, u); else if (u.pathname === '/stay' && phone.stay(u.searchParams.get('k'))) return; else ws.close(); });
});
const heard = (ws, d) => (ws.wide ? ws.wide(d) : d);                         // our own pages send the voice small, anyone else may send it plain
const note = (d) => { try { const o = JSON.parse(d); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };        // one bad message must never end everyone's calls
const no = (ws, why, text) => { json(ws, { type: 'problem', why, text }); ws.close(); };
function carry(ws, pool, start) { let c; const leg = { audio: (x) => ws.readyState === 1 && ws.send(x), clear: () => json(ws, { type: 'clear' }), event: (o) => json(ws, o), hangup: () => { calls.delete(c?.id); setTimeout(() => ws.close(), 200); } }; c = start(leg); c.pool = pool; calls.set(c.id, c); ws.on('message', (d, bin) => { if (bin) return c.fromCaller(heard(ws, d)); const m = note(d); if (m.type === 'bye') c.finish(); if (m.type === 'text' && typeof m.text === 'string' && m.text.trim()) c.type(m.text.trim().slice(0, 400)); if (m.type === 'team' && c.guest) typeof m.say === 'string' && m.say.trim() ? c.relay(m.say) : c.callBack(); }); ws.on('close', () => c.finish()); return c; }

// Can this line take a call right now, and out of whose minutes? The same answer for a browser and a telephone.
function gate(line, key, most = 12) {
  if (missing(line.business).length) return { why: 'unfinished' }; const plan = line.kind === 'owner' ? line.plan() : null, pool = !plan ? 'demo' : plan.own ? 'paid' : 'free'; if (plan && !plan.can) return { why: 'resting' };
  return !room(pool) || !allow(`call:${key}`, LOCAL ? 200 : most, 36e5) ? { why: 'busy' } : { pool };
}
function ready(line) {                                                       // their calendar, and our own notes in Box, get a moment to answer. The caller isn't kept waiting for them
  const w = [line.calendar().theirs && refresh(line, { ms: 2500 }), line.kind === 'ours' && boxOn() && readBox(line.business.facts, (facts) => { if (!line.change({ facts }).wrong.length) store.worked('Box'); })].filter(Boolean);
  return w.length ? Promise.race([Promise.all(w), new Promise((ok) => setTimeout(ok, 1200))]) : null;
}
async function begin(line, { number, phone, key, most, leg }) {
  const g = gate(line, key, most); if (g.why) return g; await ready(line); let c; const out = { ...leg, hangup: () => { calls.delete(c?.id); leg.hangup(); } };
  c = new Call({ line, desk, leg: out, number, phone, ...(line.kind === 'owner' ? {} : { limit: DEMO_MS }) }); c.pool = g.pool; calls.set(c.id, c); const leave = c.leave; c.leave = () => { if (c.state !== 'over') store.addSpent(c.pool, (Date.now() - c.started) / 6e4); calls.delete(c.id); leave.call(c); }; return c;
}
const WHY = { unfinished: 'This line isn’t set up yet.', resting: 'Nobody can answer on this line right now.', busy: 'All lines are busy. Try again later.' };
function onCaller(ws, u, q) {
  const line = store.line(u.searchParams.get('line') || 'tidewell'), from = u.searchParams.get('from') || '', number = /^web-[\w-]{16,40}$/.test(from) ? from : /^\+\d{7,15}$/.test(from) && LOCAL ? from : null;
  if (!line) return no(ws, 'gone', 'There is no line here.'); const g = gate(line, ip(q)); if (g.why) return no(ws, g.why, WHY[g.why]);
  const go = () => { if (ws.readyState !== 1) return; const c = carry(ws, g.pool, (leg) => new Call({ line, desk, leg, number, phone: from.startsWith('+') ? number : null, ...(line.kind === 'owner' ? {} : { limit: DEMO_MS }) }));
    if (line.kind === 'example' && u.searchParams.get('team') === 'me') { c.guest = true; c.watch.add({ send: (o) => o.type === 'ring' && json(ws, { type: 'team', name: o.name, note: o.note }) }); } };   // nobody works at a made-up company, so whoever rings it plays the team too
  const w = ready(line); if (w) w.then(go); else go();
}
function onSetup(ws, q) {
  if (!room() || !allow(`setup:${ip(q)}`, LOCAL ? 200 : 4, 36e5)) return no(ws, 'busy', 'All lines are busy. Try again later.');
  const wait = setTimeout(() => ws.close(), 5000); ws.once('message', (d) => { clearTimeout(wait); const o = note(d); if (o.type === 'draft') { const c = carry(ws, 'free', (leg) => new Setup({ leg, draft: clean(o.details || {}).b })); c.ended = () => store.addSpent('free', (Date.now() - c.started) / 6e4); } else ws.close(); });
}
function onDesk(ws, u, q) {
  const l = office(q, u)?.l; if (!l) return no(ws, 'office', 'Open your office first.');
  const d = { line: l.id, busy: false, send: (o) => json(ws, o), audio: (x) => ws.readyState === 1 && ws.send(x), ended() { d.busy = false; d.call = null; json(ws, { type: 'ended' }); } }; desks.add(d); json(ws, { type: 'ready' });
  ws.on('message', (m, bin) => { if (bin) return d.call?.fromPerson(heard(ws, m)); const o = note(m); if (o.type === 'answer') { const c = calls.get(o.id); if (c?.line?.id === d.line && !d.busy && c.join(d)) { d.busy = true; d.call = c; d.send({ type: 'joined', id: o.id }); desk.stop(c); } } if (o.type === 'bye') d.call?.finish(); if (o.type === 'say' || o.type === 'later') { const c = calls.get(o.id); if (c?.line?.id === d.line) { const ok = o.type === 'say' ? c.relay(o.text) : c.callBack(); json(ws, { type: ok ? 'told' : 'late' }); } } });
  ws.on('close', () => { desks.delete(d); d.call?.finish(); });
}

// The page behind the link in a message. It can read the call along, write to the caller, or take over with ?talk=1.
function onPick(ws, u) {
  const p = pick(u.searchParams.get('t')), c = p?.call; if (!c) return no(ws, 'over', 'This call is over.'); const talk = u.searchParams.get('talk') === '1';
  const d = { line: p.line, send: (o) => json(ws, o), audio: (x) => ws.readyState === 1 && ws.send(x), ended() { d.call = null; json(ws, { type: 'ended' }); } }; c.hold();
  if (!talk) { c.watch.add(d); json(ws, { type: 'state', ...look(u.searchParams.get('t')) }); ws.on('message', (m) => { const o = note(m), x = o.type === 'say' ? act(u.searchParams.get('t'), { say: o.text }) : o.type === 'later' ? act(u.searchParams.get('t'), { later: true }) : null; if (x) json(ws, x.ok ? { type: 'told' } : { type: 'late', text: x.why }); }); return ws.on('close', () => c.watch.delete(d)); }
  json(ws, { type: 'ready' }); ws.on('message', (m, bin) => { if (bin) return d.call?.fromPerson(heard(ws, m)); const o = note(m); if (o.type === 'answer') { if (c.join(d, true)) { d.call = c; d.send({ type: 'joined' }); desk.stop(c); } else d.send({ type: 'late' }); } if (o.type === 'bye') d.call?.finish(); }); ws.on('close', () => d.call?.finish());
}

setInterval(refreshAll, 3e5).unref(); setTimeout(summaries, 3000).unref();
process.on('SIGUSR2', summaries);   // the machine sleeps, and a sleeping machine has no timers. A schedule outside it (tools/deploy.sh) wakes it twice an hour and knocks here
server.listen(PORT, HOST, () => console.log(`Offhook on ${SITE}`));
for (const s of ['SIGTERM', 'SIGINT']) process.once(s, () => { for (const c of calls.values()) c.finish(); store.db.close(); process.exit(0); });   // every call in progress is saved
