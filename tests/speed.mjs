// Same spoken lines to each AI model, side by side. Measures the silence a caller hears before the reply, and Deepgram's own split of it.
import WebSocket from 'ws'; import { openStore } from '../server/store.mjs'; import { Call } from '../server/call.mjs';
const H = { Authorization: `Token ${process.env.DEEPGRAM_API_KEY}` }, FRAME = 960, SIL = Buffer.alloc(FRAME);
const lines = ['Hi, my kitchen sink is leaking.', 'How much is a visit?', 'Are you open on Sundays?', 'When is the soonest someone can come?'];
const loud = (b) => { for (let i = 0; i + 1 < b.length; i += 2) if (Math.abs(b.readInt16LE(i)) > 500) return true; return false; };
const pcm = await Promise.all(lines.map(async (text) => { const r = await fetch('https://api.deepgram.com/v1/speak?model=aura-2-thalia-en&encoding=linear16&sample_rate=24000&container=none', { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) }); if (!r.ok) throw new Error('speech ' + r.status); let b = Buffer.from(await r.arrayBuffer()); let e = b.length - (b.length % FRAME); while (e > FRAME && !loud(b.subarray(e - FRAME, e))) e -= FRAME; return b.subarray(0, e); }));
const t0 = performance.now(); await fetch('https://agent.deepgram.com/', { headers: H }).catch(() => {}); const t1 = performance.now(); await fetch('https://agent.deepgram.com/', { headers: H }).catch(() => {}); console.log('round trip from this Mac about', Math.round(performance.now() - t1), 'ms');
const models = process.argv.slice(2); if (!models.length) models.push('gpt-5.4-mini');
const run = (model) => new Promise((done) => {
  const line = openStore(':memory:').line('tidewell'), call = new Call({ line, desk: { anyone: () => false }, leg: { event() {} }, number: 'speed', connect: false }), ws = new WebSocket((process.env.VOICE_URL || 'wss://agent.deepgram.com/v1/agent/converse'), { headers: H }); const gaps = [], parts = [], replies = []; let i = -1, q = Buffer.alloc(0), ended = 0, waiting = false, tick, quietAt = 0, err = '';
  const fin = () => { clearInterval(tick); clearTimeout(cap); ws.close(); done({ model, gaps, parts, replies, err }); }; const cap = setTimeout(fin, 50e3);
  const next = () => { if (++i >= lines.length) return fin(); q = pcm[i]; };
  ws.on('open', () => { const st = call.settings(); st.agent.think.provider.model = model; ws.send(JSON.stringify(st)); });
  ws.on('message', (d, bin) => { const now = Date.now();
    if (bin) { if (waiting && loud(d)) { gaps.push((now - ended) / 1000); waiting = false; } quietAt = Math.max(quietAt, now) + d.length / 48; return; }
    const m = JSON.parse(d);
    if (m.type === 'SettingsApplied') { let n = 0; const s = now; tick = setInterval(() => { while (n * 20 < Date.now() - s) { n++; if (q.length) { ws.send(q.subarray(0, FRAME)); q = q.subarray(FRAME); if (!q.length) { ended = Date.now(); waiting = true; } } else ws.send(SIL); } if (!q.length && !waiting && quietAt && Date.now() > quietAt + 700) { quietAt = 0; next(); } }, 10); }
    if (m.type === 'LatencyReport') { if (m.ttt_text_latency) parts.push(['think', m.ttt_text_latency]); if (m.tts_latency) parts.push(['speak', m.tts_latency]); if (m.total_latency) parts.push(['theirs', m.total_latency]); }
    if (m.type === 'ConversationText' && m.role === 'assistant') replies.push(m.content);
    if (m.type === 'FunctionCallRequest') for (const f of m.functions) { parts.push(['tool:' + f.name, 0]); ws.send(JSON.stringify({ type: 'FunctionCallResponse', id: f.id, name: f.name, content: f.name === 'check_times' ? JSON.stringify({ free_times: line.freeTimes().slice(0, 12) }) : 'Done.' })); }
    if (m.type === 'Error') { err = m.description; fin(); } });
  ws.on('error', (e) => { err = e.message; fin(); });
});
const med = (a) => a.length ? [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) / 2)].toFixed(2) : '-';
for (const r of (await Promise.all(models.map(run))).sort((a, b) => med(a.gaps) - med(b.gaps))) { const g = (k) => med(r.parts.filter((p) => p[0] === k).map((p) => p[1]));
  console.log(`${r.model.padEnd(24)} heard ${med(r.gaps)}s  [${r.gaps.map((x) => x.toFixed(1)).join(' ')}]  Deepgram says ${g('theirs')} (think ${g('think')}, speak ${g('speak')})  tools: ${r.parts.filter((p) => p[0].startsWith('tool')).map((p) => p[0].slice(5)).join(',') || 'none'} ${r.err}`);
  if (process.env.SHOW) console.log('     ' + r.replies.join(' ')); }
process.exit(0);
