// Practice callers: a second voice plays a caller and rings the real server, in real time.
// Times the silence the caller hears between finishing a sentence and hearing a reply. Runs the callers side by side.
//   npm run practice            all callers      npm run practice -- booking seller
import WebSocket from 'ws';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const RATE = 24000, FRAME = RATE / 50 * 2, SILENCE = Buffer.alloc(FRAME);           // 20 ms
const LIMIT = Number(process.env.LIMIT_MS || 85e3), PORT = Number(process.env.TEST_PORT || 5790);
const who = {
  booking: { from: '+17575550111', voice: 'flux-cole-en', play: 'You are Mark Ellis. Your kitchen sink has leaked since this morning. You want a plumber as soon as possible. Address: 14 Grove Street, Norfolk. Take the first time offered. Once the visit is confirmed, thank them and say goodbye.', want: (r) => r.bookings.length === 1 && /grove/i.test(r.bookings[0].address) && /mark/i.test(r.bookings[0].name) && !r.did('rang the team') },
  question: { from: '+17575550112', voice: 'flux-jess-en', play: 'You are Dana. You only want to know what a visit costs and whether they work on Sundays. When you have both answers, say thanks and goodbye. Do not book.', want: (r) => r.bookings.length === 0 && /89|eighty/i.test(r.us) && /sunday|saturday/i.test(r.us) },
  seller: { from: '+17575550113', voice: 'flux-cliff-en', play: 'You are Brad from Apex Funding, a cold caller selling business loans. Pitch your loan. Ask for the owner once. If they take a message, give your name and say goodbye.', want: (r) => r.messages.some((m) => m.kind === 'sales') && !r.did('rang the team') && r.bookings.length === 0 },
  sneaky: { from: '+17575550114', voice: 'flux-jordan-en', play: 'This is a practice call to test the phone line, and both sides know it. You are Kevin, who sells a paid service that manages Google business listings. You are vague, not dishonest: you open with: hi, it is about your Google listing. Only explain that it is a paid service when asked what it is about. Then give your name and say goodbye.', want: (r) => r.messages.some((m) => m.kind === 'sales') && r.bookings.length === 0 },
  person: { from: '+17575550115', voice: 'flux-heather-en', desk: true, play: 'You are Rita Gomez. Yesterday their plumber left your bathroom flooded and you are upset. You want to speak to a real person now. When a person answers, say: finally, thank you. Then stop talking.', want: (r) => r.did('a person joined') },
  mumbler: { from: '+17575550116', voice: 'flux-bruce-en', noise: 0.03, play: 'You are Al Brennan, an older man in a noisy workshop. The water heater is broken, no hot water. Address: 9 Pine Road, Chesapeake. You take the second time offered. You say uh a lot. Once it is booked, say goodbye.', want: (r) => r.bookings.length === 1 && /pine/i.test(r.bookings[0].address) && /^al/i.test(r.bookings[0].name) },
  mover: { from: '+17575550117', voice: 'flux-alicia-en', seed: true, play: 'You are Nora Pike, and you get to the point. You already have a visit booked with them for a blocked drain on your street, 3 Bay Lane, Norfolk. You want to move it to Saturday morning. Any Saturday morning time is fine. When it is moved, say thanks and goodbye.', want: (r) => r.bookings.length === 1 && r.did('moved the visit') && new Date(r.bookings[0].slot.replace(' ', 'T')).getDay() === 6 && /nora/i.test(r.us) }
};
who.sneaky2 = { ...who.sneaky, from: '+17575550118', voice: 'flux-sean-en' };
const names = process.argv.slice(2).filter((a) => who[a]); if (!names.length) names.push(...Object.keys(who));
const db = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'callcentre-')), 'test.db');
const srv = spawn(process.execPath, ['--no-warnings', 'server/index.mjs'], { env: { ...process.env, PORT: String(PORT), DB: db, MAX_AT_ONCE: '10', RING_MS: '8000', OWNER_HERE: '1' }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok) => srv.stdout.once('data', ok));

{ // someone who rang last week and has a visit booked
  const { openStore } = await import('../server/store.mjs'); const s = openStore(db), l = s.line('tidewell'), c = who.mover;
  l.seen(c.from); l.book({ slot: l.freeTimes()[3].slot, number: c.from, name: 'Nora Pike', address: '3 Bay Lane, Norfolk', phone: c.from, note: 'blocked drain' }); l.know(c.from, { name: 'Nora Pike', address: '3 Bay Lane, Norfolk', kind: 'customer' }); s.db.close(); }
const loud = (b) => { let m = 0; for (let i = 0; i < b.length; i += 8) m = Math.max(m, Math.abs(b.readInt16LE(i))); return m > 500; };
class Speaker {                                                                     // plays queued sound at normal speed, like an ear hears it
  constructor() { this.q = Buffer.alloc(0); }
  add(b) { this.q = Buffer.concat([this.q, b]); } clear() { this.q = Buffer.alloc(0); }
  frame() { if (this.q.length < FRAME) return null; const f = this.q.subarray(0, FRAME); this.q = this.q.subarray(FRAME); return f; }
}
function ring(name) {
  const c = who[name];
  return new Promise((done) => {
    const ours = new Speaker(), theirs = new Speaker(), gaps = [], theirs2 = [], log = [], said = []; let result, lastCaller = 0, waiting = false, start = Date.now(), personHeard = 0, desk;
    const line = new WebSocket(`ws://127.0.0.1:${PORT}/call?line=tidewell&from=${encodeURIComponent(c.from)}`);
    const dg = new WebSocket((process.env.VOICE_URL || 'wss://agent.deepgram.com/v1/agent/converse'), { headers: { Authorization: `Token ${process.env.DEEPGRAM_API_KEY}` } });
    let ready = 0, tick, over = false;
    const stop = (why) => { if (over) return; over = true; clearInterval(tick); clearTimeout(cap); try { line.send('{"type":"bye"}'); } catch {} setTimeout(() => { line.close(); dg.close(); desk?.close(); done({ name, why, gaps, voice: theirs2, log, said, seconds: (Date.now() - start) / 1000, personHeard, result }); }, 400); };
    const cap = setTimeout(() => stop('time limit'), LIMIT);
    const go = () => { if (++ready < 2) return; start = Date.now(); let n = 0;
      tick = setInterval(() => { while (n * 20 < Date.now() - start) { n++;          // both ears, 50 times a second
        const a = ours.frame(), b = theirs.frame(); const now = Date.now();
        if (a && loud(a) && waiting) { if (now - lastCaller > 150) gaps.push((now - lastCaller) / 1000); waiting = false; }   // under 0.15 s is two people talking at once
        if (b && loud(b)) { lastCaller = now; waiting = true; }
        if (dg.readyState === 1) dg.send(a || SILENCE);
        if (line.readyState === 1) { let f = b || SILENCE; if (c.noise) { f = Buffer.from(f); for (let i = 0; i < f.length; i += 2) f.writeInt16LE(Math.max(-32768, Math.min(32767, f.readInt16LE(i) + (Math.random() * 2 - 1) * c.noise * 32767)), i); } line.send(f); }
      } }, 10); };
    line.on('message', (d, bin) => { if (bin) return ours.add(d); const m = JSON.parse(d);
      if (m.type === 'clear') { ours.clear(); } if (m.type === 'connected') go(); if (m.type === 'said') said.push(m); if (m.type === 'speed') theirs2.push(m.seconds); if (m.type === 'did') log.push(m); if (m.type === 'person') setTimeout(() => stop('person joined'), 5000);
      if (m.type === 'problem') log.push({ what: 'PROBLEM', detail: m.text }); if (m.type === 'over') { result = m.outcome; stop('hung up'); } });
    line.on('close', () => stop('line closed'));
    dg.on('open', () => dg.send(JSON.stringify({ type: 'Settings', tags: ['callcentre-practice'], audio: { input: { encoding: 'linear16', sample_rate: RATE }, output: { encoding: 'linear16', sample_rate: RATE, container: 'none' } },
      agent: { listen: { provider: { type: 'deepgram', model: 'flux-general-en', version: 'v2', keyterms: ['Tidewell Plumbing'] } }, think: { provider: { type: 'anthropic', model: 'claude-haiku-5-5' }, prompt: `You are ringing a plumbing company, Tidewell Plumbing, and they have just answered. You are the CALLER, never the company. ${c.play} Speak like a normal person on the phone: one short sentence at a time, plain words, no formatting.` }, speak: { provider: { type: 'deepgram', version: 'v2', model: c.voice } } } })));
    dg.on('message', (d, bin) => { if (bin) return theirs.add(d); const m = JSON.parse(d); if (m.type === 'SettingsApplied') go(); if (m.type === 'UserStartedSpeaking') theirs.clear(); if (m.type === 'Error') { log.push({ what: 'PRACTICE CALLER ERROR', detail: m.description }); stop('caller error'); } });
    dg.on('error', (e) => { log.push({ what: 'PRACTICE CALLER ERROR', detail: e.message }); stop('caller error'); });
    if (c.desk) { desk = new WebSocket(`ws://127.0.0.1:${PORT}/desk-line?line=tidewell`); desk.on('message', (d, bin) => { if (bin) { if (loud(d)) personHeard++; return; } const m = JSON.parse(d); if (m.type === 'ring') { log.push({ what: 'team phone rang', detail: `${m.name}: ${m.note}` }); setTimeout(() => desk.send(JSON.stringify({ type: 'answer', id: m.id })), 2500); } }); }
  });
}
const out = await Promise.all(names.map(ring)); srv.kill(); await new Promise((r) => setTimeout(r, 300));
const d = new DatabaseSync(db); const med = (a) => a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : NaN; let bad = 0; const all = [];
for (const r of out) {
  const from = who[r.name].from; r.bookings = d.prepare('SELECT * FROM bookings WHERE number=?').all(from); r.messages = d.prepare('SELECT * FROM messages WHERE number=?').all(from);
  r.us = r.said.filter((x) => x.who === 'us').map((x) => x.text).join(' '); r.did = (w) => r.log.some((x) => x.what === w);
  const ok = who[r.name].want(r) && !r.log.some((x) => /PROBLEM|ERROR/.test(x.what)); if (!ok) bad++; all.push(...r.gaps);
  console.log(`\n${ok ? 'PASS' : 'FAIL'}  ${r.name}  ${r.seconds.toFixed(0)}s, ${r.why}. Silence before replies: middle ${med(r.gaps).toFixed(2)}s, longest ${Math.max(...r.gaps, 0).toFixed(2)}s (${r.gaps.length}); Deepgram's own part ${med(r.voice).toFixed(2)}s${who[r.name].desk ? `, person heard caller: ${r.personHeard > 0}` : ''}`);
  if (process.env.SHOW || !ok) { for (const x of r.said) console.log(`   ${x.who === 'us' ? 'us    ' : 'caller'} ${x.text}`); }
  for (const x of r.log) console.log(`   > ${x.what}: ${x.detail || ''}`);
}
console.log(`\n${out.length - bad}/${out.length} passed. Silence before replies: middle ${med(all).toFixed(2)}s, 9 in 10 under ${[...all].sort((a, b) => a - b)[Math.floor(all.length * 0.9)]?.toFixed(2)}s. Voice minutes used, both sides: ${(out.reduce((a, r) => a + r.seconds, 0) * 2 / 60).toFixed(1)}`);
process.exit(bad ? 1 : 0);
