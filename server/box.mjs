// A one-page note of every call to our own front desk, filed in our Box folder through the connector on the machine. The connector holds the key, so there is no Box key here.
// BOX_UPLOAD is the connector's address for new files. BOX_FOLDER is the folder's number, 0 for the top one.
export const boxOn = () => !!process.env.BOX_UPLOAD;
export async function box(name, text) {                                      // → { ok, trouble? }
  let trouble = '';
  for (const wait of [0, 2500, 15000]) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try {
      const f = new FormData(); f.append('attributes', JSON.stringify({ name, parent: { id: process.env.BOX_FOLDER || '0' } })); f.append('file', new Blob([text], { type: 'text/plain' }), name);   // Box wants the attributes first
      const r = await fetch(process.env.BOX_UPLOAD, { method: 'POST', redirect: 'error', body: f, signal: AbortSignal.timeout(15e3) }); if (r.ok || r.status === 409) return { ok: true };                 // 409: it is already there
      trouble = `answered ${r.status}`; if (r.status < 500 && r.status !== 429) break;
    } catch (e) { trouble = e.name; }
  }
  console.error('box trouble', trouble); return { ok: false, trouble };
}
// Who rang, how it ended and what was left. Not the words: those are deleted after 30 days, and we can't delete from Box.
const ENDED = { answered: 'Their question was answered', booked: 'They booked', moved: 'They moved their booking', cancelled: 'They cancelled', message: 'They left a message', sales: 'It was a sales call', person: 'Someone on the team picked up', 'wrote back': 'The team wrote back', 'calling back': 'The team promised a call', 'nobody free': 'Nobody could pick up' };
export function note(line, call) {
  const did = call.transcript.filter((t) => t.who === 'did' && t.detail && !/^checked/.test(t.text)).map((t) => `- ${t.text}: ${t.detail}`), at = line.local(new Date(call.started)), who = String(call.name || '').replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, 40) || 'New caller', secs = Math.round((Date.now() - call.started) / 1000);
  return { name: `${at.replace(':', '.')} ${who} ${String(call.id).slice(0, 6)}.txt`, text: [`${who} rang ${line.business.name}`, `${at} (${line.business.timezone}), ${secs < 60 ? `${secs} seconds` : `${Math.floor(secs / 60)} min ${secs % 60} s`}`, '', ENDED[call.outcome] || call.outcome, ...did].join('\n') + '\n' };
}
