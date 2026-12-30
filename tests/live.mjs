// node tests/live.mjs https://the-address: a business is set up on the real site, a customer rings it, its team answers from the office, then all of it is deleted.
// Uses about a minute of real voice. Nothing is left behind.
import assert from 'node:assert/strict'; import WebSocket from 'ws';
const B = process.argv[2] || 'http://127.0.0.1:5700', W = B.replace(/^http/, 'ws'), t0 = Date.now(), at = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`; let cookie = '', done = null;
const nap = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f, what, ms = 25e3) => { for (const t = Date.now(); Date.now() - t < ms;) { const x = await f(); if (x) return x; await nap(40); } throw new Error(`waited too long for ${what}`); };
const api = async (method, p, body) => { const r = await fetch(`${B}/api/${p}`, { method, headers: { 'content-type': 'application/json', origin: B, cookie }, body: body && JSON.stringify(body) }), c = r.headers.get('set-cookie'); if (c && method === 'POST') cookie = c.split(';')[0]; return { status: r.status, body: await r.json().catch(() => null) }; };
const dial = (p) => new Promise((ok, no) => { const ws = new WebSocket(W + p, { headers: { origin: B, cookie } }), got = []; let sound = 0; ws.on('message', (d, bin) => { if (bin) sound += d.length; else got.push({ ...JSON.parse(d), ms: Date.now() }); }); ws.on('open', () => ok({ got, sound: () => sound, send: (o) => ws.send(JSON.stringify(o)), close: () => ws.close() })); ws.on('error', no); });
const pass = (t) => console.log('PASS', at(), t);
try {
  const r = await api('POST', 'lines', { name: 'Bramble Bikes', about: 'Bike shop. Repairs and servicing.', facts: ['A service is 45 pounds.'], timezone: 'Europe/London', books: 'appointment' }); assert.equal(r.status, 201); const id = r.body.id; done = true; pass('a business set up its line');
  const phone = await dial('/desk-line'); await until(() => phone.got.some((m) => m.type === 'ready'), 'the team phone'); pass('its team phone is on');
  const c = await dial(`/call?line=${id}&from=web-live${Date.now().toString(36).padStart(16, '0')}`); await until(() => c.got.some((m) => m.type === 'said'), 'the greeting'); await nap(4000);
  const said = async (text, want) => { const n = c.got.length, t = Date.now(); c.send({ type: 'text', text }); const m = await until(() => c.got.slice(n).find((x) => x.type === 'said' && x.who !== 'caller' && want.test(x.text)), String(want)); return m.ms - t; };
  const ms = await said('How much is a service?', /forty|45/i); pass(`a customer asked the price and got it, first words back in ${(ms / 1000).toFixed(1)} s, ${Math.round(c.sound() / 1000)} KB of voice`); await nap(3500);
  const k = c.got.length; c.send({ type: 'text', text: 'My brakes failed after your repair. I want to speak to a person.' }); const ring = await until(() => phone.got.find((m) => m.type === 'ring'), 'the team phone to ring'); pass(`the team phone rang with a note: ${ring.note}`);
  phone.send({ type: 'say', id: ring.id, text: 'Bring it in now, we will fix it free.' }); await until(() => c.got.slice(k).some((x) => x.type === 'said' && /fix it free/.test(x.text)), 'the caller to hear it'); pass('the team typed one line and the caller heard it'); await nap(4000);
  c.send({ type: 'text', text: 'Thank you, bye.' }); const over = await until(() => c.got.find((x) => x.type === 'over'), 'it to hang up'); pass(`it hung up by itself after ${over.seconds} s`);
  const o = await until(async () => { const x = (await api('GET', 'office')).body; return x.calls?.length && x; }, 'the office'); assert.equal(o.calls[0].outcome, 'wrote back'); const w = await api('GET', `office/call/${o.calls[0].id}`); assert(w.body.transcript.some((x) => /fix it free/.test(x.text))); pass('the call and its words are in the office'); phone.close();
} catch (e) { console.log('FAIL', at(), e.message); process.exitCode = 1; }
if (done) { const r = await api('DELETE', 'office', { name: 'Bramble Bikes' }); console.log(r.status === 200 && (await api('GET', 'office')).status === 401 ? 'PASS' : 'FAIL', at(), 'everything was deleted'); }
process.exit();
