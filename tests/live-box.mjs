// node tests/live-box.mjs https://the-address "a question" /pattern/ : rings our own front desk on the real site, asks one thing in writing, and says what came back. Used before and after a change to the file in Box.
import WebSocket from 'ws';
const [B, ask, want] = process.argv.slice(2), nap = (ms) => new Promise((r) => setTimeout(r, ms)), got = []; const re = new RegExp(want || '.', 'i');
const until = async (f, ms = 25e3) => { for (const t = Date.now(); Date.now() - t < ms;) { const x = f(); if (x) return x; await nap(40); } return null; };
const ws = new WebSocket(`${B.replace(/^http/, 'ws')}/call?line=offhook&from=web-boxcheck${Date.now().toString(36).padStart(16, '0')}`, { headers: { origin: B } });
ws.on('message', (d, bin) => { if (!bin) got.push(JSON.parse(d)); }); ws.on('error', (e) => { console.log('FAIL', e.message); process.exit(1); });
const say = (text) => ws.send(JSON.stringify({ type: 'text', text })), us = (n) => got.slice(n).filter((m) => m.type === 'said' && m.who !== 'caller').map((m) => m.text).join(' ');
if (!await until(() => us(0))) { console.log('FAIL no greeting'); process.exit(1); } await nap(3000); const n = got.length; say(ask); const ok = await until(() => re.test(us(n)), 15e3); await nap(2500);
console.log(ok ? 'PASS' : 'FAIL', JSON.stringify(ask), '→', us(n)); say('Thanks, bye.'); await until(() => got.some((m) => m.type === 'over'), 15e3); ws.close(); process.exit(ok ? 0 : 1);
