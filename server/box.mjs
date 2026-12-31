// Our own front desk and our Box, through the connector on the machine. The connector holds the key, so there is no Box key here. Two things happen in one folder:
// 1. "What our line knows.txt" is what our line knows. Change a price in Box and the next caller hears it. 2. every call leaves a one-page note.
// BOX_URL is the connector's address, the part before /2.0 and /upload. BOX_FOLDER is the folder's number, 0 for the top one.
const at = (p) => `${process.env.BOX_URL.replace(/\/+$/, '')}${p}`, folder = () => process.env.BOX_FOLDER || '0';
export const boxOn = () => !!process.env.BOX_URL;
export async function box(name, text) {                                      // → { ok, trouble? }
  let trouble = '';
  for (const wait of [0, 2500, 15000]) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try {
      const f = new FormData(); f.append('attributes', JSON.stringify({ name, parent: { id: folder() } })); f.append('file', new Blob([text], { type: 'text/plain' }), name);   // Box wants the attributes first
      const r = await fetch(at('/upload/files/content'), { method: 'POST', redirect: 'error', body: f, signal: AbortSignal.timeout(15e3) }); if (r.ok || r.status === 409) return { ok: true };                 // 409: it is already there
      trouble = `answered ${r.status}`; if (r.status < 500 && r.status !== 429) break;
    } catch (e) { trouble = e.name; }
  }
  console.error('box trouble', trouble); return { ok: false, trouble };
}
// What our line knows, one fact to a line. The words are only fetched when the file has changed. The first time there is no file, so what it knows now is put there for us to edit.
const FILE = 'What our line knows.txt'; let had = '', busy = null;
export function readBox(knows, use) {                                        // knows: the facts it has now. use(facts): called when the file says something new
  return (busy ||= (async () => {
    const get = async (p) => { for (const last of [false, true]) { const r = await fetch(at(p), { signal: AbortSignal.timeout(5000) }); if (r.ok) return r; if (last || (r.status < 500 && r.status !== 429)) throw new Error(`answered ${r.status}`); } };   // the first ask after a quiet night can fail while the connector renews its key
    const all = (await (await get(`/2.0/folders/${folder()}/items?fields=id,type,name,size,sha1&limit=500`)).json()).entries || [], file = all.find((x) => x.type === 'file' && x.name.toLowerCase() === FILE.toLowerCase());
    if (!file) return void (await box(FILE, knows.join('\n') + '\n')); const v = `${file.id}:${file.sha1}`; if (v === had || file.size > 2e4) return;
    const facts = (await (await get(`/2.0/files/${encodeURIComponent(file.id)}/content`)).text()).replace(/^\uFEFF/, '').split('\n').map((l) => l.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean); had = v; if (facts.length) use(facts);   // an empty file changes nothing: a line that knows nothing can't answer
  })().catch((e) => console.error('box trouble', String(e.message).slice(0, 60))).finally(() => { busy = null; }));
}
// Who rang, how it ended and what was left. Not the words: those are deleted after 30 days, and we can't delete from Box.
const ENDED = { answered: 'Their question was answered', booked: 'They booked', moved: 'They moved their booking', cancelled: 'They cancelled', message: 'They left a message', sales: 'It was a sales call', person: 'Someone on the team picked up', 'wrote back': 'The team wrote back', 'calling back': 'The team promised a call', 'nobody free': 'Nobody could pick up' };
export function note(line, call) {
  const did = call.transcript.filter((t) => t.who === 'did' && t.detail && !/^checked/.test(t.text)).map((t) => `- ${t.text}: ${t.detail}`), at = line.local(new Date(call.started)), who = String(call.name || '').replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, 40) || 'New caller', secs = Math.round((Date.now() - call.started) / 1000);
  return { name: `${at.replace(':', '.')} ${who} ${String(call.id).slice(0, 6)}.txt`, text: [`${who} rang ${line.business.name}`, `${at} (${line.business.timezone}), ${secs < 60 ? `${secs} seconds` : `${Math.floor(secs / 60)} min ${secs % 60} s`}`, '', ENDED[call.outcome] || call.outcome, ...did].join('\n') + '\n' };
}
