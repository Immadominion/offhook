import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs'; import path from 'node:path';
import { clean, fresh, minutes, phoneFacts, EXAMPLES, OURS } from './business.mjs';
import { TABLES, lineAccount, storeAccount, hash } from './account.mjs';

const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const notAName = /^(the )?(caller|customer|unknown|user|n\/?a|none|not (given|provided)|anonymous|sir|madam)\.?$/i;
export const say = (t) => { const [h, m] = t.split(':').map(Number); return h === 12 && !m ? 'noon' : `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} in the ${h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'}`; };
const formats = new Map();
function parts(d, timeZone) {
  if (!formats.has(timeZone)) formats.set(timeZone, new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }));
  const p = Object.fromEntries(formats.get(timeZone).formatToParts(d).map((x) => [x.type, x.value])); return { ...p, date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
const nice = (date) => new Date(date + 'T12:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' });

export function openStore(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS lines(id TEXT PRIMARY KEY, kind TEXT, details TEXT, made_at INTEGER);
    CREATE TABLE IF NOT EXISTS keys(hash TEXT PRIMARY KEY, line TEXT, use TEXT, made_at INTEGER);
    CREATE TABLE IF NOT EXISTS callers(line TEXT, number TEXT, name TEXT, address TEXT, last_at INTEGER, calls INTEGER DEFAULT 0, kind TEXT, PRIMARY KEY(line,number));
    CREATE TABLE IF NOT EXISTS bookings(id INTEGER PRIMARY KEY, line TEXT, slot TEXT, number TEXT, name TEXT, address TEXT, phone TEXT, note TEXT, made_at INTEGER);
    CREATE TABLE IF NOT EXISTS tries(line TEXT, number TEXT, at INTEGER);
    CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, line TEXT, call TEXT, number TEXT, name TEXT, phone TEXT, kind TEXT, text TEXT, at INTEGER, done INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS calls(id TEXT PRIMARY KEY, line TEXT, number TEXT, name TEXT, started INTEGER, ended INTEGER, outcome TEXT, note TEXT, transcript TEXT);
    CREATE INDEX IF NOT EXISTS calls_line ON calls(line,started); CREATE INDEX IF NOT EXISTS bookings_line ON bookings(line,slot);${TABLES}`);
  const has = (t, c) => db.prepare(`PRAGMA table_info(${t})`).all().some((x) => x.name === c); for (const [t, c, type] of [['people', 'sure', 'INTEGER DEFAULT 0'], ['keys', 'person', 'INTEGER'], ['keys', 'seen', 'INTEGER'], ['bookings', 'call', 'TEXT'], ['plans', 'own', 'INTEGER DEFAULT 0']]) if (!has(t, c)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${type}`);
  const busy = new Map(), made = new Map(), q = (s) => made.get(s) || made.set(s, db.prepare(s)).get(s);
  for (const x of EXAMPLES) q("INSERT INTO lines VALUES(?,'example',?,?) ON CONFLICT(id) DO UPDATE SET details=excluded.details").run(x.id, JSON.stringify(x.b), Date.now());
  q("INSERT INTO lines VALUES(?,'ours',?,?) ON CONFLICT(id) DO NOTHING").run(OURS.id, JSON.stringify(OURS.b), Date.now());   // ours can be edited in the office, so it is only written once
  { const d = JSON.parse(q("SELECT details FROM lines WHERE id=?").get(OURS.id).details), facts = phoneFacts(d.facts || []); if (facts.join('\n') !== (d.facts || []).join('\n')) q('UPDATE lines SET details=? WHERE id=?').run(JSON.stringify({ ...d, facts }), OURS.id); }
  const row = (id) => q('SELECT * FROM lines WHERE id=?').get(String(id || ''));

  // Everything below belongs to one business. Nothing in here can read another one's callers.
  function line(id) {
    const r = row(id); if (!r) return null; let b = { ...fresh(), ...JSON.parse(r.details) };
    const taken = () => new Map(q('SELECT slot, COUNT(*) n FROM bookings WHERE line=? GROUP BY slot').all(id).map((x) => [x.slot, x.n]));
    const now = (d = new Date()) => { const p = parts(d, b.timezone); return `${p.date} ${p.time}`; };
    const clash = (slot) => { const l = busy.get(id); if (!l?.length) return false; const e = new Date(Date.parse(slot.replace(' ', 'T') + 'Z') + b.length * 6e4).toISOString().slice(0, 16).replace('T', ' '); return l.some(([f, t]) => slot < t && e > f); };   // both in the business's own time
    function freeTimes(at = new Date(), days = 14) {                           // soonest first. The slot is what the voice hands back to book.
      if (b.books === 'nothing') return []; const gone = taken(), out = [], soon = parts(new Date(at.getTime() + (b.theirPlace ? 60 : 20) * 6e4), b.timezone);
      for (let i = 0; i < days; i++) { const p = parts(new Date(at.getTime() + i * 864e5), b.timezone); if (!b.days.includes(WD.indexOf(p.weekday))) continue;
        for (let m = minutes(b.open); m + b.length <= minutes(b.close); m += b.length) { const t = `${String(m / 60 | 0).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, slot = `${p.date} ${t}`;
          if (slot <= `${soon.date} ${soon.time}` || (gone.get(slot) || 0) >= b.atOnce || clash(slot)) continue; out.push({ slot, day: i === 0 ? 'today' : i === 1 ? `tomorrow, ${p.weekday}` : nice(p.date), time: say(t) }); } }
      return out;
    }
    const open = (key) => freeTimes().find((x) => x.slot === String(key || '').replace('T', ' ').slice(0, 16));
    return {
      ...lineAccount(q, id),
      id, kind: r.kind, setBusy: (l) => busy.set(id, l), local: (d) => { const p = parts(d, b.timezone); return `${p.date} ${p.time}`; }, get business() { return b; }, freeTimes, now,
      change(input) { const c = clean(input, b); if (!c.wrong.length) { b = c.b; q('UPDATE lines SET details=? WHERE id=?').run(JSON.stringify(b), id); } return c; },
      today: () => { const p = parts(new Date(), b.timezone); return `${nice(p.date)}, ${p.year}, ${say(p.time)}`; },
      caller: (n) => (n ? q('SELECT * FROM callers WHERE line=? AND number=?').get(id, n) : undefined),
      seen: (n) => n && q('INSERT INTO callers(line,number,last_at,calls) VALUES(?,?,?,1) ON CONFLICT(line,number) DO UPDATE SET last_at=excluded.last_at, calls=calls+1').run(id, n, Date.now()),
      know: (n, { name, address, kind }) => n && q('UPDATE callers SET name=COALESCE(?,name), address=COALESCE(?,address), kind=COALESCE(?,kind) WHERE line=? AND number=?').run(name || null, address || null, kind || null, id, n),
      nextBooking: (n) => (n ? q('SELECT * FROM bookings WHERE line=? AND number=? AND slot>=? ORDER BY slot LIMIT 1').get(id, n, now()) : undefined),   // one still to come, not an old one
      // Wrong tries at opening a booking. Kept here, not in memory, because this machine sleeps between calls.
      wrongTry: (n) => q('INSERT INTO tries VALUES(?,?,?)').run(id, n, Date.now()), wrongTries: (n) => q('SELECT COUNT(*) n FROM tries WHERE line=? AND number=? AND at>?').get(id, n, Date.now() - 864e5).n,
      book({ slot, number, name, address, phone, note, call }) {
        const t = open(slot); if (!t) return { ok: false, why: 'That time is not free. Call check_times and offer another.' };
        for (const [k, v] of Object.entries({ name, ...(b.theirPlace ? { address } : {}) })) if (!String(v || '').trim()) return { ok: false, why: `Missing the ${k}. Ask for it.` };
        if (notAName.test(String(name).trim())) return { ok: false, why: 'You do not have their real name yet. Ask what name to put on it.' };
        if (!String(phone || '').trim()) return { ok: false, why: `Missing ${b.books === 'session' ? 'an email or phone number' : 'a phone number'}. Ask for it.` };
        const s = (v, n) => String(v || '').slice(0, n); return { ok: true, id: Number(q('INSERT INTO bookings(line,slot,number,name,address,phone,note,made_at,call) VALUES(?,?,?,?,?,?,?,?,?)').run(id, t.slot, number || null, s(name, 80), s(address, 160), s(phone, 80), s(note, 300), Date.now(), call || null).lastInsertRowid), day: t.day, time: t.time };
      },
      move(key, slot) { const t = open(slot); if (!t) return { ok: false, why: 'That time is not free. Offer another.' }; return q('UPDATE bookings SET slot=? WHERE id=? AND line=?').run(t.slot, key, id).changes ? { ok: true, day: t.day, time: t.time } : { ok: false, why: 'There is nothing booked to move.' }; },
      booking: (key) => q('SELECT * FROM bookings WHERE id=? AND line=?').get(Number(key), id),
      cancel: (key) => q('DELETE FROM bookings WHERE id=? AND line=?').run(Number(key), id).changes > 0,
      message(m) { const v = [m.name || null, m.phone || null, m.kind || 'customer', String(m.text || '').slice(0, 600)]; if (m.id && q('UPDATE messages SET name=COALESCE(?,name),phone=COALESCE(?,phone),kind=?,text=? WHERE id=? AND line=?').run(...v, m.id, id).changes) return m.id; return Number(q('INSERT INTO messages(name,phone,kind,text,number,call,at,line) VALUES(?,?,?,?,?,?,?,?)').run(...v, m.number || null, m.call || null, Date.now(), id).lastInsertRowid); },
      done: (key) => q('UPDATE messages SET done=1 WHERE id=? AND line=?').run(Number(key), id).changes > 0,
      saveCall: (c) => q('INSERT OR REPLACE INTO calls VALUES(?,?,?,?,?,?,?,?,?)').run(c.id, id, c.number || null, c.name || null, c.started, c.ended, c.outcome, c.note || null, JSON.stringify(c.transcript)),
      calls: (n = 50) => q("SELECT id,name,started,ended,outcome,note, CASE WHEN number LIKE '+%' THEN number END phone FROM calls WHERE line=? ORDER BY started DESC LIMIT ?").all(id, Math.min(200, Math.max(1, n | 0))),
      call(key) { const c = q('SELECT * FROM calls WHERE id=? AND line=?').get(String(key), id); return c && { ...c, transcript: JSON.parse(c.transcript) }; },
      forget: (key) => { q('DELETE FROM messages WHERE call=? AND line=?').run(String(key), id); return q('DELETE FROM calls WHERE id=? AND line=?').run(String(key), id).changes > 0; },
      bookings: () => q('SELECT id,slot,name,address,phone,note FROM bookings WHERE line=? AND slot>=? ORDER BY slot LIMIT 200').all(id, now().slice(0, 10)).map((x) => ({ ...x, day: nice(x.slot.slice(0, 10)), time: say(x.slot.slice(11)) })),
      messages: () => q('SELECT id,call,name,phone,kind,text,at FROM messages WHERE line=? AND done=0 ORDER BY at DESC LIMIT 200').all(id),
      used: (since) => q('SELECT COALESCE(SUM(ended-started),0) ms FROM calls WHERE line=? AND started>?').get(id, since).ms / 6e4
    };
  }
  return {
    db, line,
    create(input) { const c = clean(input); if (c.wrong.length) return c; const id = `${c.b.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 28) || 'line'}-${randomBytes(3).toString('hex')}`; q('INSERT INTO lines VALUES(?,?,?,?)').run(id, 'owner', JSON.stringify(c.b), Date.now()); return { ...c, id }; },
    // Keys are kept as fingerprints. A lost key can only be replaced, never read back.
    key(id, use, person = null) { const k = `off_${randomBytes(24).toString('base64url')}`; if (use === 'assistant') q('DELETE FROM keys WHERE line=? AND use=?').run(id, use); q('INSERT INTO keys(hash,line,use,made_at,person,seen) VALUES(?,?,?,?,?,?)').run(hash(k), id, use, Date.now(), person, Date.now()); return k; },
    who(k, use) { const r = q('SELECT * FROM keys WHERE hash=?').get(hash(k || '')); return r && (!use || r.use === use) ? r.line : null; },
    // Who is at the browser: which business, and whether they own it or work there.
    session(k) { const h = hash(k || ''), r = q("SELECT k.*, p.role, p.name, p.email FROM keys k LEFT JOIN people p ON p.id=k.person WHERE k.hash=? AND k.use='browser'").get(h); if (!r) return null; if (!(r.seen > Date.now() - 6e5)) q('UPDATE keys SET seen=? WHERE hash=?').run(Date.now(), h); return { line: r.line, person: r.person, role: r.person ? r.role : 'owner', name: r.name, email: r.email }; },
    dropKey: (k) => q('DELETE FROM keys WHERE hash=?').run(hash(k || '')).changes > 0,
    ...storeAccount(q, line),
    linesSince: (t) => q("SELECT COUNT(*) n FROM lines WHERE kind='owner' AND made_at>?").get(t).n,
    used: (since) => q('SELECT COALESCE(SUM(ended-started),0) ms FROM calls WHERE started>?').get(since).ms / 6e4,
    // Words of calls are not kept for ever: 30 days for a business, 1 day on the companies we made up.
    tidy(now = Date.now()) { const old = (days, k) => { const t = now - days * 864e5, w = `line IN (SELECT id FROM lines WHERE kind ${k})`; for (const s of [`DELETE FROM calls WHERE started<? AND ${w}`, `DELETE FROM messages WHERE at<? AND ${w}`]) q(s).run(t); if (days === 1) for (const s of [`DELETE FROM callers WHERE last_at<? AND ${w}`, `DELETE FROM bookings WHERE made_at<? AND ${w}`]) q(s).run(t); }; old(30, "<>'example'"); old(1, "='example'"); q('DELETE FROM links WHERE until<?').run(now); q('DELETE FROM tries WHERE at<?').run(now - 864e5); q('DELETE FROM spent WHERE day<?').run(new Date(now - 40 * 864e5).toISOString().slice(0, 10)); }
  };
}
