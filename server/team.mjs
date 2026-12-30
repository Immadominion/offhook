// The people behind the line: whoever has the team phone open, and whoever is in the apps the owner connected.
import { APPS, deliver } from './reach.mjs';
import { mail, mailOn } from './mail.mjs';
import { slack, slackOn } from './slack.mjs'; import { box, boxOn, note } from './box.mjs';
import { feed, theirs, instant, ics, bare } from './calendar.mjs';
import { secret, isEmail } from './account.mjs';
import { go } from './net.mjs';
import { minutes } from './business.mjs';
const APP_RING_MS = Number(process.env.APP_RING_MS || 45e3), HOUR = 36e5;

export function makeTeam({ store, SITE, calls, allow }) {
  const desks = new Set(), picks = new Map(), told = new Map();               // picks: one private link for each place we rang. told: Telegram message → that link
  setInterval(() => { const t = Date.now(); for (const m of [picks, told]) for (const [k, v] of m) if (v.until < t) m.delete(k); }, 6e4).unref();
  const openNow = (b, line) => { const [d, t] = line.now().split(' '); return b.days.includes(new Date(d + 'T12:00Z').getUTCDay()) && t >= b.open && t < b.close; };
  const places = (line) => [...line.channels(), ...(line.kind === 'ours' && slackOn() ? [{ id: 0, kind: 'connector', ready: true, hears: ['person', 'booking', 'message', 'sales'] }] : [])];
  const reachable = (line) => (line.kind === 'example' || (line.business.ring === 'open' && !openNow(line.business, line)) ? [] : places(line).filter((c) => c.ready && c.hears.includes('person') && (c.kind !== 'email' || mailOn()) && (c.kind !== 'telegram' || process.env.TELEGRAM_TOKEN)));
  const free = (id) => [...desks].filter((d) => d.line === id && !d.busy);

  // `m` is what happened. Email gets a line on how to stop it, because nobody should have to ask.
  async function send(line, c, m) {
    if (c.kind === 'connector') { const sent = await slack(m); if (sent.ok) store.worked('Slack'); return sent; }
    const sent = await deliver(c, { business: line.business.name, ...m }, (to, x) => mail(to, { ...x, foot: `Sent by the line for ${line.business.name}. Stop these emails: ${SITE}/stop/${c.address.stop}` }));
    if (sent.moved) { line.changeChannel(c.id, { address: { ...c.address, chat: sent.moved } }); return send(line, { ...c, address: { ...c.address, chat: sent.moved } }, m); }
    line.channelWent(c.id, sent.ok ? null : sent.trouble); if (sent.gone && c.fails >= 2) line.changeChannel(c.id, { ready: false });                       // a dead address is not tried for ever
    return sent;
  }
  const button = (line, tab, text = 'Open your office') => ({ text, url: `${SITE}/office?line=${line.id}#${tab}` });
  function tell(line, m) {
    if (line.kind === 'example') return []; const tab = { booking: 'bookings', message: 'messages', sales: 'messages' }[m.event] || 'calls';
    return places(line).filter((c) => c.ready && (m.event === 'minutes' || c.hears.includes(m.event))).map((c) => send(line, c, { button: button(line, tab), ...m, ...(c.kind === 'email' && m.booking ? { files: [{ name: 'booking.ics', type: 'text/calendar', text: oneBooking(line, m.booking) }] } : {}) }));
  }
  const oneBooking = (line, id) => { const x = line.booking(id), b = line.business; return ics([{ uid: `booking-${x.id}`, start: instant(x.slot, b.timezone), minutes: b.length, title: x.name, where: b.theirPlace ? x.address : '', about: [x.phone, x.note].filter(Boolean).join('\n') }]); };

  // The customer's own copy, when they gave an email.
  function confirm(line, id) {
    const x = id && line.booking(id), to = x && String(x.phone || '').trim(); if (!to || !isEmail(to) || !mailOn() || !allow(`customer:${to.toLowerCase()}`, 4, 864e5)) return; const b = line.business, name = bare(b.name) || 'us', when = new Intl.DateTimeFormat('en-US', { timeZone: b.timezone, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(instant(x.slot, b.timezone)));
    mail(to, { title: `You’re booked with ${name}`, text: [when, b.theirPlace ? bare(x.address) : b.area].filter(Boolean).join('\n'), button: { text: 'Change it', url: `${SITE}/line/${line.id}` }, foot: `Ring ${name} any time to move or cancel it.`, files: [{ name: 'booking.ics', type: 'text/calendar', text: theirs(line, x) }], id: `customer-${line.id}-${id}-${x.slot.replace(/\D/g, '')}` });
  }

  const desk = {
    anyone: (id) => free(id).length > 0 || reachable(store.line(id)).length > 0,
    ring(call, info) {                                                        // → how long to let it ring
      const line = call.line; if (call.watch.size) { for (const w of call.watch) w.send({ type: 'ring', ...info }); return APP_RING_MS; }                 // someone is already reading this call
      const here = free(line.id), apps = allow(`ring:${line.id}`, 60, HOUR) ? reachable(line) : []; for (const d of here) d.send({ type: 'ring', ...info }); if (!apps.length) return;
      Promise.all(apps.map(async (c) => {
        const t = secret(), until = Date.now() + 2 * HOUR; picks.set(t, { call: call.id, line: line.id, name: info.name, note: info.note, until });
        const sent = await send(line, c, { event: 'person', title: `${info.name} needs a person`, text: `${info.note}\nThey’re on the line now.`, button: { text: 'Pick up', url: `${SITE}/pickup/${t}` }, reply: `${SITE}/api/pickup/${t}`, data: { call: call.id } });
        if (sent.id && c.kind === 'telegram') told.set(`${c.address.chat}:${sent.id}`, { pick: t, until }); return sent.ok;
      })).then((went) => { if (!went.some(Boolean) && !here.length && !call.watch.size) call.missed(); });                                                 // nothing got through, so don't keep them waiting
      return APP_RING_MS;
    },
    stop(call) { for (const d of desks) if (d.line === call.line.id) d.send({ type: 'stop', id: call.id }); },
    over(call, ms, news) {
      const line = call.line, used = ms / 6e4; store.addSpent(call.pool || 'free', used); if (line.kind === 'example') return; if (news) { tell(line, news); confirm(line, news.booking); }
      if (line.kind === 'ours' && boxOn() && call.outcome !== 'silent') { const n = note(line, call); box(n.name, n.text).then((x) => x.ok && store.worked('Box')); }
      if (line.kind !== 'owner') return; line.spend(used); const w = line.warn(); if (!w) return;
      const m = { event: 'minutes', title: w.out ? (w.paid ? 'Your minutes for this month are used up' : 'Your line has stopped answering') : `${Math.max(1, Math.round(w.left))} minutes left`, text: w.out ? (w.paid ? 'It keeps answering for another hour of calls. Add minutes to stay open.' : 'The free minutes are used up. Callers now see that nobody can answer.') : 'Your line stops answering when they run out.', button: button(line, 'plan', 'Keep it running') }; tell(line, m);
      const had = new Set(line.channels().filter((c) => c.kind === 'email' && c.ready).map((c) => c.address.email)); if (mailOn()) for (const p of line.people()) if (p.role === 'owner' && p.email && p.sure && p.devices && !had.has(p.email)) mail(p.email, m);
    }
  };

  /* ---------- the link in the message ---------- */
  const pick = (t) => { const p = picks.get(String(t)); if (!p) return null; const call = calls.get(p.call); return { ...p, call: call && call.state !== 'over' ? call : null }; };
  function look(t) { const p = pick(t); if (!p) return null; const l = store.line(p.line); return { business: l?.business.name, name: p.name, note: p.call?.note || p.note, state: p.call?.state || 'over', words: p.call ? p.call.transcript.filter((x) => x.who !== 'did').slice(-12).map(({ who, text }) => ({ who, text })) : [] }; }
  function act(t, o) { const p = pick(t); if (!p?.call) return { ok: false, why: 'This call is over.' }; if (o.later) return { ok: p.call.callBack(), why: 'Someone is already talking to them.' }; if (typeof o.say === 'string' && o.say.trim()) return { ok: p.call.relay(o.say), why: 'Someone is already talking to them.' }; return { ok: false, why: 'Send {"say": "…"} or {"later": true}.' }; }

  /* ---------- the end of the day ---------- */
  function summaries() {
    for (const id of store.withSummary()) { const l = store.line(id); if (!l) continue; const [today, t] = l.now().split(' '), past = t >= (minutes(l.business.close) > 1430 ? '23:50' : l.business.close), yesterday = new Date(Date.parse(today + 'T12:00Z') - 864e5).toISOString().slice(0, 10);
      for (const c of l.channels()) if (c.ready && c.hears.includes('summary')) for (const d of [c.told && c.told < yesterday ? yesterday : null, past ? today : null]) { if (!d || !l.summaryTold(c.id, d)) continue; const m = dayOf(l, d); if (m) send(l, c, { event: 'summary', button: button(l, 'calls'), ...m }); } }
  }
  function dayOf(l, d) {
    const list = l.calls(200).filter((c) => l.local(new Date(c.started)).slice(0, 10) === d); if (!list.length) return null; const n = (...o) => list.filter((c) => o.includes(c.outcome)).length, some = (k, one, many) => (k ? `${k} ${k === 1 ? one : many}` : null);
    return { title: `${list.length} call${list.length === 1 ? '' : 's'} ${d === l.now().slice(0, 10) ? 'today' : 'yesterday'}`, text: [some(n('booked'), 'booked something', 'booked something'), some(n('moved', 'cancelled'), 'changed a booking', 'changed a booking'), some(n('person', 'wrote back'), 'reached your team', 'reached your team'), some(n('message', 'nobody free', 'calling back'), 'left a message', 'left a message'), some(n('answered'), 'just had a question', 'just had a question'), some(n('sales'), 'sales call kept away from you', 'sales calls kept away from you')].filter(Boolean).join('\n') || 'Nobody left anything for you.' };
  }
  setInterval(summaries, 6e4).unref();

  /* ---------- Telegram: one bot for every business. A person or a group joins through a one-time link. ---------- */
  const bot = { name: null }, tg = async (method, body = {}, ms = 9000) => JSON.parse((await go(`https://api.telegram.org/bot${process.env.TELEGRAM_TOKEN}/${method}`, { method: 'POST', body, ms, max: 1e6 })).text);
  async function telegram() {
    if (!process.env.TELEGRAM_TOKEN) return; let from = 0, wait = 1000;
    for (;;) try {
      if (!bot.name) { const me = await tg('getMe'); if (!me.ok) throw Object.assign(new Error('the Telegram key was refused'), { stop: true }); bot.name = me.result.username; }
      const r = await tg('getUpdates', { offset: from, timeout: 50, allowed_updates: ['message', 'my_chat_member'] }, 6e4); if (!r.ok) throw new Error(r.description); wait = 1000; for (const u of r.result) { from = u.update_id + 1; try { await heard(u); } catch (e) { console.error('telegram trouble', e.message); } }
    } catch (e) { if (e.stop) return console.error(e.message); console.error('telegram trouble', e.code || e.name); await new Promise((r) => setTimeout(r, wait)); wait = Math.min(wait * 2, 6e4); }
  }
  async function heard(u) {
    if (['kicked', 'left'].includes(u.my_chat_member?.new_chat_member?.status)) { for (const x of store.telegram(u.my_chat_member.chat.id)) store.line(x.line)?.removeChannel(x.id); return; }
    const m = u.message; if (!m?.text || m.from?.is_bot) return; const chat = m.chat, answer = (text) => tg('sendMessage', { chat_id: chat.id, text, reply_parameters: { message_id: m.message_id, allow_sending_without_reply: true } }), start = /^\/start(?:@\w+)?(?:\s+([\w-]{16,64}))?$/.exec(m.text.trim());
    if (start) { const x = start[1] && store.open(start[1], 'telegram'), l = x && store.line(x.line); if (!l) return answer('Open Team in your Offhook office and choose Telegram. The link there connects this chat.'); if (!store.telegram(chat.id).some((c) => c.line === l.id)) l.addChannel({ kind: 'telegram', name: chat.title || chat.first_name || 'Telegram', address: { chat: String(chat.id) } }); return answer(`Connected. Calls for ${l.business.name} that need a person will reach you here.`); }
    if (/^\/stop(?:@\w+)?$/.test(m.text.trim())) { for (const x of store.telegram(chat.id)) store.line(x.line)?.removeChannel(x.id); return answer('Stopped. You can connect again from your office.'); }
    const about = m.reply_to_message && told.get(`${chat.id}:${m.reply_to_message.message_id}`); if (!about) return; const r = act(about.pick, { say: m.text }); return answer(r.ok ? 'Told them.' : r.why);
  }
  return { confirm, desks, desk, picks, pick, look, act, tell, send, summaries, telegram, bot, reachable };
}
