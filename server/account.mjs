// Who can open an office, where its team is reached, how many minutes it has, and its calendar. Everything here belongs to one business.
import { createHash, randomBytes, randomInt } from 'node:crypto';
export const hash = (s) => createHash('sha256').update(String(s)).digest('hex'), secret = (n = 24) => randomBytes(n).toString('base64url');
export const FREE = 30, MONTH = 300, PACK = 100, GRACE = 60;                   // minutes: to start with, in a month, in a top-up, and how far a paying line may run over
export const HEARS = ['person', 'message', 'booking', 'sales', 'summary'];
export const TABLES = `
  CREATE TABLE IF NOT EXISTS people(id INTEGER PRIMARY KEY, line TEXT, name TEXT, email TEXT, role TEXT, made_at INTEGER);
  CREATE TABLE IF NOT EXISTS links(hash TEXT PRIMARY KEY, line TEXT, use TEXT, data TEXT, until INTEGER);
  CREATE TABLE IF NOT EXISTS channels(id INTEGER PRIMARY KEY, line TEXT, kind TEXT, name TEXT, address TEXT, hears TEXT, ready INTEGER, trouble TEXT, fails INTEGER DEFAULT 0, made_at INTEGER, told TEXT);
  CREATE TABLE IF NOT EXISTS plans(line TEXT PRIMARY KEY, monthly REAL DEFAULT 0, until INTEGER DEFAULT 0, extra REAL DEFAULT ${FREE}, warned INTEGER DEFAULT 0, state TEXT, own INTEGER DEFAULT 0);
  CREATE TABLE IF NOT EXISTS spent(day TEXT, pool TEXT, minutes REAL, PRIMARY KEY(day,pool));
  CREATE TABLE IF NOT EXISTS passes(hash TEXT PRIMARY KEY, note TEXT, minutes INTEGER, uses INTEGER, until INTEGER);
  CREATE TABLE IF NOT EXISTS worked(name TEXT PRIMARY KEY, times INTEGER, at INTEGER);
  CREATE TABLE IF NOT EXISTS once(id TEXT PRIMARY KEY, at INTEGER);
  CREATE TABLE IF NOT EXISTS phones(line TEXT PRIMARY KEY, code TEXT UNIQUE, number TEXT UNIQUE);
  CREATE TABLE IF NOT EXISTS calendars(line TEXT PRIMARY KEY, out TEXT, theirs TEXT, trouble TEXT);
  CREATE INDEX IF NOT EXISTS channels_line ON channels(line);`;
const day = () => new Date().toISOString().slice(0, 10), short = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n);
const newId = () => randomInt(1, 2 ** 47);                                      // never the number of something deleted, so an old link can't open a new thing
export const isEmail = (v) => /^[^\s@<>",;:\\()[\]]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(String(v || '').trim()) && String(v).length < 200;

export const lineAccount = (q, id) => {
  const plan = () => q('SELECT * FROM plans WHERE line=?').get(id) || (q('INSERT INTO plans(line) VALUES(?)').run(id), q('SELECT * FROM plans WHERE line=?').get(id)), view = (c) => c && { ...c, address: JSON.parse(c.address), hears: JSON.parse(c.hears), ready: !!c.ready };
  return {
    /* people */
    people: () => q('SELECT p.id, p.name, p.email, p.role, p.sure, MAX(k.seen) seen, COUNT(k.hash) devices FROM people p LEFT JOIN keys k ON k.person=p.id WHERE p.line=? GROUP BY p.id ORDER BY p.role=\'owner\' DESC, p.made_at').all(id),
    person: (key) => q('SELECT * FROM people WHERE id=? AND line=?').get(Number(key), id),
    addPerson: ({ name, email, role = 'team' }) => Number(q('INSERT INTO people(id,line,name,email,role,made_at) VALUES(?,?,?,?,?,?)').run(newId(), id, short(name, 60) || null, email ? short(email, 200).toLowerCase() : null, role === 'owner' ? 'owner' : 'team', Date.now()).lastInsertRowid),
    changePerson(key, { name, email }) { const p = q('SELECT * FROM people WHERE id=? AND line=?').get(Number(key), id), to = email ? short(email, 200).toLowerCase() : null; return !!p && q('UPDATE people SET name=?, email=?, sure=? WHERE id=?').run(name ? short(name, 60) : p.name, to || p.email, to && to !== p.email ? 0 : p.sure, p.id).changes > 0; },   // a new address has to be proved again
    proved: (key, email) => q('UPDATE people SET sure=1 WHERE id=? AND line=? AND email=?').run(Number(key), id, String(email || '').trim().toLowerCase()).changes > 0,   // they opened a link we mailed to it
    removePerson(key) { const p = q('SELECT * FROM people WHERE id=? AND line=?').get(Number(key), id); if (!p) return false; if (p.role === 'owner' && q("SELECT COUNT(*) n FROM people WHERE line=? AND role='owner'").get(id).n < 2) return false; q('DELETE FROM keys WHERE person=? AND line=?').run(p.id, id); return q('DELETE FROM people WHERE id=?').run(p.id).changes > 0; },
    /* one-time links: a new device, a teammate, a sign-in by email, joining Telegram */
    link(use, ms, data = {}) { const t = secret(); q('INSERT INTO links VALUES(?,?,?,?,?)').run(hash(t), id, use, JSON.stringify(data), Date.now() + ms); return t; },
    /* where the team is reached */
    channels: () => q('SELECT * FROM channels WHERE line=? ORDER BY made_at, rowid').all(id).map(view),
    channel: (key) => view(q('SELECT * FROM channels WHERE id=? AND line=?').get(Number(key), id)),
    addChannel: ({ kind, name, address, hears = ['person', 'message', 'booking'], ready = true }) => Number(q('INSERT INTO channels(id,line,kind,name,address,hears,ready,made_at) VALUES(?,?,?,?,?,?,?,?)').run(newId(), id, kind, short(name, 60), JSON.stringify(address), JSON.stringify(hears.filter((h) => HEARS.includes(h))), ready ? 1 : 0, Date.now()).lastInsertRowid),
    changeChannel(key, { name, hears, ready, address }) { const c = q('SELECT * FROM channels WHERE id=? AND line=?').get(Number(key), id); if (!c) return false; q('UPDATE channels SET name=?, hears=?, ready=?, address=? WHERE id=?').run(name === undefined ? c.name : short(name, 60) || c.name, Array.isArray(hears) ? JSON.stringify(HEARS.filter((h) => hears.includes(h))) : c.hears, ready === undefined ? c.ready : ready ? 1 : 0, address ? JSON.stringify(address) : c.address, c.id); return true; },
    removeChannel: (key) => q('DELETE FROM channels WHERE id=? AND line=?').run(Number(key), id).changes > 0,
    channelWent(key, trouble) { q(trouble ? 'UPDATE channels SET trouble=?, fails=fails+1 WHERE id=?' : 'UPDATE channels SET trouble=?, fails=0 WHERE id=?').run(trouble || null, key); },
    summaryTold: (key, d) => q('UPDATE channels SET told=? WHERE id=? AND line=? AND COALESCE(told,\'\')<>?').run(d, key, id, d).changes > 0,
    /* minutes. The month's are used first, then the ones that don't run out. */
    plan() { const p = plan(), paid = p.until > Date.now(), left = (paid ? p.monthly : 0) + p.extra; return { paid, own: paid || !!p.own, left, extra: p.extra, until: p.until || null, state: p.state || null, included: MONTH, can: left > (paid ? -GRACE : 0) }; },
    spend(minutes) { const p = plan(), m = p.until > Date.now() ? Math.min(Math.max(0, p.monthly), minutes) : 0; q('UPDATE plans SET monthly=monthly-?, extra=MAX(-?,extra-?) WHERE line=?').run(m, GRACE, minutes - m, id); },
    warn() { const p = plan(), x = this.plan(), n = x.left <= 0 ? 2 : x.left <= (x.paid ? 60 : 10) ? 1 : 0; if (n > p.warned) { q('UPDATE plans SET warned=? WHERE line=?').run(n, id); return { ...x, out: n === 2 }; } return null; },
    paidMonth: (until, state = 'active') => { plan(); q('UPDATE plans SET monthly=?, until=?, extra=MAX(0,extra), warned=0, state=? WHERE line=? AND until<?').run(MONTH, until, state, id, until - 864e5); },   // the same month told twice counts once
    paidState: (state, until) => { plan(); q('UPDATE plans SET state=?, until=COALESCE(?,until) WHERE line=?').run(state, until ?? null, id); },
    addMinutes: (n) => { plan(); q('UPDATE plans SET extra=MAX(0,extra)+?, warned=0, own=1 WHERE line=?').run(n, id); },
    redeem(code) {
      const h = hash(String(code || '').trim().toLowerCase()), p = q('SELECT * FROM passes WHERE hash=?').get(h); if (!p || p.until < Date.now()) return { ok: false, why: 'That code doesn’t work. Check it and try again.' };
      if (q('SELECT 1 FROM once WHERE id=?').get(`pass:${h}:${id}`)) return { ok: false, why: 'That code is already used here.' }; if (q('UPDATE passes SET uses=uses-1 WHERE hash=? AND uses>0').run(h).changes < 1) return { ok: false, why: 'That code is used up.' };
      q('INSERT INTO once VALUES(?,?)').run(`pass:${h}:${id}`, Date.now()); this.addMinutes(p.minutes); return { ok: true, minutes: p.minutes };
    },
    /* calendar */
    calendar: () => q('SELECT * FROM calendars WHERE line=?').get(id) || { line: id, out: null, theirs: null, trouble: null },
    calendarOut() { const s = secret(18); q('INSERT INTO calendars(line,out) VALUES(?,?) ON CONFLICT(line) DO UPDATE SET out=excluded.out').run(id, s); return s; },
    calendarTheirs: (address) => q('INSERT INTO calendars(line,theirs) VALUES(?,?) ON CONFLICT(line) DO UPDATE SET theirs=excluded.theirs, trouble=NULL').run(id, address || null),
    calendarWent: (trouble) => q('UPDATE calendars SET trouble=? WHERE line=?').run(trouble || null, id),
    /* phone: four digits to key in on our number, and a number of its own once it has one */
    phone() { let r = q('SELECT code, number FROM phones WHERE line=?').get(id); for (let i = 0; !r && i < 60; i++) { q('INSERT OR IGNORE INTO phones(line,code) VALUES(?,?)').run(id, String(randomInt(2000, 10000))); r = q('SELECT code, number FROM phones WHERE line=?').get(id); } return r || { code: null, number: null }; },
    ownNumber(n) { this.phone(); if (n) q('UPDATE phones SET number=NULL WHERE number=?').run(n); return q('UPDATE phones SET number=? WHERE line=?').run(n || null, id).changes > 0; },
    /* leaving */
    everything: () => Object.fromEntries(['callers', 'bookings', 'messages', 'calls'].map((t) => [t, q(`SELECT * FROM ${t} WHERE line=?`).all(id).map(({ line, ...x }) => (x.transcript ? { ...x, transcript: JSON.parse(x.transcript) } : x))])),
    erase() { for (const t of ['keys', 'people', 'links', 'channels', 'plans', 'calendars', 'phones', 'callers', 'tries', 'bookings', 'messages', 'calls']) q(`DELETE FROM ${t} WHERE line=?`).run(id); q('DELETE FROM lines WHERE id=?').run(id); }
  };
};

export const storeAccount = (q, line) => ({
  open(token, use) { const r = q('SELECT * FROM links WHERE hash=?').get(hash(token)); if (!r || r.use !== use || r.until < Date.now()) return null; q('DELETE FROM links WHERE hash=?').run(r.hash); return { line: r.line, ...JSON.parse(r.data) }; },
  peek(token) { const r = q('SELECT * FROM links WHERE hash=?').get(hash(token)); return r && r.until > Date.now() ? { line: r.line, use: r.use, ...JSON.parse(r.data) } : null; },
  byEmail: (email) => q('SELECT p.* FROM people p JOIN lines l ON l.id=p.line WHERE p.email=? AND p.sure=1 ORDER BY p.made_at DESC LIMIT 20').all(String(email).trim().toLowerCase()),
  byCalendar: (s) => { const r = q('SELECT line FROM calendars WHERE out=?').get(String(s)); return r ? line(r.line) : null; },
  byNumber: (n) => { const r = n && q('SELECT line FROM phones WHERE number=?').get(n); return r ? line(r.line) : null; },
  byCode: (c) => { const r = q('SELECT line FROM phones WHERE code=?').get(String(c)); return r ? line(r.line) : null; },
  telegram: (chat) => q("SELECT line, id FROM channels WHERE kind='telegram' AND json_extract(address,'$.chat')=?").all(String(chat)),
  attach: (k, person) => q('UPDATE keys SET person=? WHERE hash=?').run(person, hash(k)),
  stopEmail(t, really) { const r = q("SELECT id, line FROM channels WHERE kind='email' AND json_extract(address,'$.stop')=?").get(String(t)); if (r && really) q('DELETE FROM channels WHERE id=?').run(r.id); return r || null; },
  once: (id) => q('INSERT OR IGNORE INTO once VALUES(?,?)').run(id, Date.now()).changes > 0,
  notOnce: (id) => q('DELETE FROM once WHERE id=?').run(id),
  makePass({ note = '', minutes = 300, uses = 1, days = 30 } = {}) { const word = () => Array.from({ length: 4 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[randomInt(31)]).join(''), code = `${word()}-${word()}-${word()}`; q('INSERT INTO passes VALUES(?,?,?,?,?)').run(hash(code), note, minutes, uses, Date.now() + days * 864e5); return code; },
  spent: (pool) => q('SELECT minutes FROM spent WHERE day=? AND pool=?').get(day(), pool)?.minutes || 0,
  spentMonth: (pool) => q('SELECT COALESCE(SUM(minutes),0) m FROM spent WHERE pool=? AND day>=?').get(pool, day().slice(0, 8)).m,
  worked: (name) => q('INSERT INTO worked VALUES(?,1,?) ON CONFLICT(name) DO UPDATE SET times=times+1, at=excluded.at').run(name, Date.now()),
  workedAt: (name) => q('SELECT times, at FROM worked WHERE name=?').get(name),
  addSpent: (pool, minutes) => q('INSERT INTO spent VALUES(?,?,?) ON CONFLICT(day,pool) DO UPDATE SET minutes=minutes+excluded.minutes').run(day(), pool, minutes),
  withSummary: () => q("SELECT DISTINCT line FROM channels WHERE ready=1 AND hears LIKE '%summary%'").all().map((r) => r.line)
});
