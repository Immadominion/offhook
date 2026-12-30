// A practice call in writing: the same prompt, tools and rules as a phone call, against an empty copy of the business. Nothing is booked for real.
import { openStore } from './store.mjs';
import { Call } from './call.mjs';

export async function practice(details, lines, { settle = 1800, limit = 90e3, from = 'practice', before, make, team } = {}) {
  const store = openStore(':memory:'), id = store.create(details).id, line = store.line(id), log = [], rang = []; before?.(line); let last = Date.now(), over = false, up = false, spoke = false;
  const leg = { audio() {}, clear() {}, hangup() {}, event(m) { if (m.type === 'connected') up = true; if (['said', 'did', 'problem', 'nobody'].includes(m.type)) { last = Date.now(); log.push(m.type === 'said' ? { who: m.who, text: m.text } : m.type === 'did' ? { who: 'did', text: m.what, detail: m.detail } : { who: m.type, text: m.text }); if (m.who === 'us') spoke = true; } if (m.type === 'spoke') last = Date.now(); if (m.type === 'over') over = true; } };
  const call = make ? make(leg) : new Call({ line, desk: team ? { anyone: () => true, ring(c, info) { rang.push({ name: info.name, note: info.note }); setTimeout(() => c.relay(team), 1200); return 15e3; }, stop() {} } : { anyone: () => false, ring() {}, stop() {} }, leg, number: from, limit }); call.fromVoice = () => {};
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  const quiet = async (max = 20e3) => { const t = Date.now(); while (!over && Date.now() - t < max && !(spoke && Date.now() - last > settle)) await nap(60); };
  const t = Date.now(); while (!up && !over && Date.now() - t < 12e3) await nap(50); await quiet(6000);
  for (const text of lines) { if (over) break; spoke = false; last = Date.now(); call.type(String(text).slice(0, 400)); await quiet(); }
  const left = Date.now(); while (!over && Date.now() - Math.max(left, last) < 6500 && Date.now() - left < 16e3) await nap(60);                 // time to hang up by itself
  const hungUp = over; call.finish(); const out = { call, log, hungUp, outcome: call.outcome, rang, bookings: line.bookings(), messages: line.messages(), seconds: (Date.now() - t) / 1000 }; store.db.close(); return out;
}

// One whole call in one request, for anyone who can't use a microphone: a developer, a script, an AI. No account and no key.
// { line } rings one of the companies we made up. { business } rings a business you describe. { team } is what a teammate writes back if the caller needs a person.
export const HOW = {
  what: 'Runs one real call in writing: the same voice service, prompt, tools and rules as a spoken call, on a copy of the business. Nothing is kept.',
  post: { url: '/api/try', body: { line: 'tidewell', say: ['Hi, my kitchen sink is leaking. How much is a visit?', 'Can someone come tomorrow morning?'], team: 'optional: what a teammate writes back if the caller asks for a person' } },
  get: '/api/try?line=tidewell&say=How+much+is+a+visit%3F&say=Thanks%2C+bye',
  lines: ['tidewell', 'marrowby', 'casa-oriel', 'kestrel-lane', 'offhook'], own: 'Send "business": { "name", "about", "facts": ["…"] } in place of "line".', limits: 'Up to 6 things to say. 12 calls an hour each, and a shared daily limit.'
};
export async function tryCall({ business, say, team }) {
  const r = await practice(business, say, { limit: 80e3, team }), names = { us: 'line', caller: 'caller', did: 'action' };
  return { business: business.name, words: r.log.map((x) => ({ who: names[x.who] || 'notice', text: x.text, ...(x.detail ? { detail: x.detail } : {}) })), outcome: r.outcome, booked: r.bookings.map((x) => ({ when: x.slot, name: x.name, address: x.address || undefined, note: x.note || undefined })), messages: r.messages.map((x) => ({ kind: x.kind, name: x.name, text: x.text })), team: { rang: r.rang.length > 0, ...(r.rang[0] ? { note: r.rang[0].note, wroteBack: team } : {}) }, hungUpByItself: r.hungUp, seconds: Math.round(r.seconds) };
}
