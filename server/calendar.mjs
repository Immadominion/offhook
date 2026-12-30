// The business's own calendar, both ways: our bookings as a feed their calendar can follow, and their busy times so we never book over them.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import ICAL from 'ical.js';
import { go } from './net.mjs';
const pad = (n) => String(n).padStart(2, '0'), stamp = (d) => new Date(d).toISOString().replace(/[-:]|\.\d{3}/g, ''), text = (t) => String(t ?? '').replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
// "2026-12-30 15:00" where the business is → the moment it is everywhere
export function instant(slot, timeZone) { const t = Date.parse(slot.replace(' ', 'T') + 'Z'); let g = t; for (let i = 0; i < 2; i++) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(g).map((x) => [x.type, x.value])); g += t - Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}Z`); } return new Date(g).toISOString(); }
const fold = (l) => { const out = []; let b = Buffer.from(l); while (b.length > 74) { let n = 74; while ((b[n] & 0xc0) === 0x80) n--; out.push(b.subarray(0, n).toString()); b = Buffer.concat([Buffer.from(' '), b.subarray(n)]); } out.push(b.toString()); return out.join('\r\n'); };
export function ics(events, name) {
  const l = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Offhook//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...(name ? [`X-WR-CALNAME:${text(name)}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT15M', 'X-PUBLISHED-TTL:PT15M'] : [])];
  for (const e of events) l.push('BEGIN:VEVENT', `UID:${e.uid}@offhook`, `DTSTAMP:${stamp(Date.now())}`, `DTSTART:${stamp(e.start)}`, `DTEND:${stamp(Date.parse(e.start) + e.minutes * 6e4)}`, `SUMMARY:${text(e.title)}`, ...(e.where ? [`LOCATION:${text(e.where)}`] : []), ...(e.about ? [`DESCRIPTION:${text(e.about)}`] : []), 'END:VEVENT');
  return [...l, 'END:VCALENDAR', ''].map(fold).join('\r\n');
}
export const feed = (line) => { const b = line.business; return ics(line.bookings().map((x) => ({ uid: `booking-${x.id}`, start: instant(x.slot, b.timezone), minutes: b.length, title: x.name, where: b.theirPlace ? x.address : '', about: [x.phone, x.note].filter(Boolean).join('\n') })), `${b.name} bookings`); };
// Callers type these words, and they go to an address we haven't checked. Anything that could be a link is left out.
export const bare = (t) => { const s = String(t ?? '').normalize('NFKC').replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, ''); return /:\/\/|[.\u3002][^\s.,;)]/u.test(s) ? '' : s; };   // a dot with no space after it is how every address is written, in any alphabet
// For the customer: the same booking, seen from their side.
export const theirs = (line, x) => { const b = line.business; return ics([{ uid: `booking-${x.id}`, start: instant(x.slot, b.timezone), minutes: b.length, title: bare(b.name) || 'Your booking', where: bare(b.theirPlace ? x.address : b.area) }]); };

// → [[from, to], …] in the business's own time, for the next `days` days. A stranger wrote the file, so it only ever runs in the worker below, which is stopped if it takes too long. It is read whole or refused, never half read.
function busy(source, zone, days = 16, now = Date.now()) {
  const clock = new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), there = (d) => { const p = Object.fromEntries(clock.formatToParts(d).map((x) => [x.type, x.value])); return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`; };
  const root = new ICAL.Component(ICAL.parse(source)), end = now + days * 864e5, out = [], groups = new Map(); if (root.name !== 'vcalendar') throw new Error('Not a calendar');
  for (const z of root.getAllSubcomponents('vtimezone')) { const t = new ICAL.Timezone(z); if (!ICAL.TimezoneService.has(t.tzid)) ICAL.TimezoneService.register(t); }
  for (const v of root.getAllSubcomponents('vevent')) { const u = v.getFirstPropertyValue('uid') || String(groups.size), g = groups.get(u) || { main: null, odd: [] }; v.getFirstProperty('recurrence-id') ? g.odd.push(v) : (g.main = v); groups.set(u, g); }
  const free = (v) => /^transparent$/i.test(v.getFirstPropertyValue('transp') || '') || /^cancelled$/i.test(v.getFirstPropertyValue('status') || '');
  const local = (t, v) => { if (t.isDate) return `${t.year}-${pad(t.month)}-${pad(t.day)} 00:00`; const id = v.getFirstProperty('dtstart')?.getParameter('tzid'), floating = t.zone === ICAL.Timezone.localTimezone || t.zone?.tzid === 'floating'; let at = t.toJSDate(); if (floating) { let z = zone; if (id) try { new Intl.DateTimeFormat('en', { timeZone: id }); z = id; } catch {} at = new Date(instant(`${t.year}-${pad(t.month)}-${pad(t.day)} ${pad(t.hour)}:${pad(t.minute)}`, z)); } return there(at); };
  const add = (from, to, v) => { if (free(v)) return; const f = local(from, v), t = local(to, v); if (t > there(new Date(now)) && f < there(new Date(end))) out.push([f, t]); };
  for (const { main, odd } of groups.values()) {
    if (!main) { for (const v of odd) { const e = new ICAL.Event(v); add(e.startDate, e.endDate, v); } continue; }
    const e = new ICAL.Event(main, { exceptions: odd }); if (!e.isRecurring() || main.getAllProperties('rrule').some((r) => /SECONDLY|MINUTELY|HOURLY/.test(r.getFirstValue()?.freq))) { add(e.startDate, e.endDate, main); continue; }
    const it = e.iterator(); let t; while (out.length < 20000 && (t = it.next())) { if (t.toJSDate().getTime() > end + 864e5) break; if (t.toJSDate().getTime() < now - 32 * 864e5) continue; const d = e.getOccurrenceDetails(t); add(d.startDate, d.endDate, d.item.component); }
  }
  return out.sort().slice(0, 2000);
}
if (!isMainThread && workerData?.calendar) parentPort.postMessage(busy(workerData.calendar, workerData.zone));
// One calendar is read at a time, away from everyone's calls, and cut off if it takes too long.
let turn = Promise.resolve(), queue = 0; const slow = new Map(), READ_MS = Number(process.env.READ_MS || 4000);
const readApart = (calendar, zone) => { if (queue >= 8) return Promise.reject(new Error('busy')); queue++; return (turn = turn.catch(() => {}).then(() => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { calendar, zone }, resourceLimits: { maxOldGenerationSizeMb: 128 }, env: {} }), t = setTimeout(() => { no(new Error('too slow')); w.terminate(); }, READ_MS), end = (f) => (x) => { clearTimeout(t); f(x); w.terminate(); }; w.once('message', end(ok)); w.once('error', end(no)); w.once('exit', () => no(new Error('stopped'))); })).finally(() => queue--)); };
const last = new Map();                                                       // when each business's calendar was last read
export async function refresh(line, { old = 3e5, ms = 6000 } = {}) {
  const c = line.calendar(); if (!c.theirs || Date.now() < slow.get(c.theirs)) return null; const was = last.get(line.id); if (was && was.url === c.theirs && Date.now() - was.at < old) return null;
  try { const r = await go(c.theirs, { ms, max: 5e6, hops: 3 }); if (r.status !== 200) throw new Error(`said ${r.status}`); line.setBusy(await readApart(r.text, line.business.timezone)); last.set(line.id, { url: c.theirs, at: Date.now() }); if (c.trouble) line.calendarWent(null); return { ok: true }; }
  catch (e) { if (e.message === 'too slow') { slow.set(c.theirs, Date.now() + 36e5); if (slow.size > 500) slow.delete(slow.keys().next().value); } const why = 'We can’t read your calendar right now, so new bookings only avoid each other.'; line.calendarWent(why); return { ok: false, why }; }   // the last busy times we read are kept
}
export const forget = (id) => last.delete(id);
