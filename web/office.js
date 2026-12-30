import { Line } from '/line.js'; import { entry, ticket } from '/talk.js';
const $ = (i) => document.getElementById(i), q = new URLSearchParams(location.search).get('line'), at = q ? `?line=${encodeURIComponent(q)}` : '', tabs = ['calls', 'messages', 'bookings', 'knows', 'team', 'connect', 'plan'];
const api = async (p, method = 'GET', body) => { const r = await fetch(`/api/office${p}${at}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }), o = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(o.error || 'That didn’t work. Try again.'), { status: r.status }); return o; };
const el = (t, text, cls) => { const e = document.createElement(t); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; }, btn = (text, f, cls = 'btn small plain') => { const b = el('button', text, cls); b.type = 'button'; b.onclick = f; return b; };
const hour = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }), date = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const when = (t) => { const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? hour.format(d) : `${date.format(d)}, ${hour.format(d)}`; }, long = (ms) => { const s = Math.max(1, Math.round(ms / 1000)); return s < 60 ? `${s} seconds` : `${Math.floor(s / 60)} min ${s % 60} s`; };
const ends = { booked: 'Booked', moved: 'Moved the booking', cancelled: 'Cancelled the booking', message: 'Left a message', sales: 'Sales message', person: 'Talked to a person', 'nobody free': 'Wanted a person, nobody was free', answered: 'Got an answer', silent: 'Nobody spoke', 'wrote back': 'Your team wrote back', 'calling back': 'You promised to call back' };
let data, chosen, shown = '';

/* ---------- what is on screen, refreshed quietly ---------- */
async function load() {
  let o; try { o = await api(''); } catch (e) { if (e.status === 401) { $('none').hidden = false; $('office').hidden = true; } return; } const first = !data; data = o; $('office').hidden = false; $('none').hidden = true;
  const sig = JSON.stringify([o.live, o.calls, o.messages, o.bookings, o.details, o.plan, o.people, o.channels, o.calendar]); if (sig === shown) return; shown = sig;
  $('name').textContent = o.details.name || 'Your line'; document.title = `${o.details.name || 'Office'} | Offhook`; $('sub').textContent = o.missing.length ? `Not answering yet. Still missing: ${o.missing.join(', ')}.` : o.kind === 'example' ? 'A made-up company, so nothing here can be changed.' : o.kind !== 'owner' ? '' : !o.plan.can ? 'Your line has stopped answering, because the minutes are used up.' : o.plan.left <= 10 ? `Only ${o.plan.left} minutes left.` : ''; $('link').value = o.link; $('ringit').href = o.link;
  $('count').hidden = !o.messages.length; $('count').textContent = o.messages.length; if (first || document.activeElement !== $('f') && !$('f').dataset.dirty) $('f').value = o.details.facts.join('\n');
  const li = (c, live) => { const l = el('li'), b = btn('', () => open(live ? null : c.id), live ? 'livecall' : ''); b.append(el('b', c.name || 'Someone'), el('time', live ? 'Now' : when(c.started)), el('span', live ? c.last?.text || 'On the line' : ends[c.outcome] || c.outcome)); if (!live) b.setAttribute('aria-current', c.id === chosen); l.append(b); return l; };
  $('nocalls').hidden = o.calls.length + o.live.length > 0; $('callsview').hidden = !$('nocalls').hidden; $('calllist').replaceChildren(...o.live.map((c) => li(c, true)), ...o.calls.map((c) => li(c)));
  if (!chosen && o.calls[0] && innerWidth > 980) open(o.calls[0].id); if (first) { for (const t of ['knows', 'team', 'connect', 'plan']) $(`t-${t}`).hidden = o.role !== 'owner' || (o.kind !== 'owner' && t === 'plan') || (o.kind === 'example' && t !== 'connect'); fromHash(); } if (o.role === 'owner') settings(o, first);
  $('switch').hidden = o.lines.length < 2; if (first) { $('which').replaceChildren(...o.lines.map((x) => new Option(x.name, x.id, x.id === o.id, x.id === o.id))); }
  rows('messagelist', o.messages, 'No messages waiting.', (m) => [[m.name || 'Someone', m.phone, m.kind === 'sales' ? 'Salesperson' : '', when(m.at)], m.text, btn('Done', () => act(`/message/${m.id}/done`, 'POST'))]);
  rows('bookinglist', o.bookings, 'Nothing booked.', (b) => [[`${b.day}`, b.time], [b.name, b.address, b.phone, b.note].filter(Boolean).join('\n'), confirmed('Cancel', 'Cancel it for good', () => act(`/booking/${b.id}`, 'DELETE'))]);
}
function rows(id, list, none, f) { $(id).replaceChildren(...(list.length ? list.map((x) => { const [head, text, button] = f(x), li = el('li'), a = el('div'), t = el('div'); const [h, ...rest] = head.filter(Boolean); a.append(el('b', h), ...rest.map((r) => el('span', r))); for (const p of text.split('\n')) t.append(el('div', p)); li.append(a, t, button); return li; }) : [el('li', none)])); }
const act = async (p, m) => { await api(p, m).catch(() => {}); shown = ''; load(); };
function confirmed(text, sure, f) { const b = btn(text, () => { if (b.dataset.sure) return f(); b.dataset.sure = 1; b.textContent = sure; setTimeout(() => { delete b.dataset.sure; b.textContent = text; }, 4000); }); return b; }     // two clicks for anything that can't be undone

async function open(id) {
  if (!id) return; chosen = id; for (const b of $('calllist').querySelectorAll('button')) b.setAttribute('aria-current', 'false'); let c; try { c = await api(`/call/${id}`); } catch { return; } if (chosen !== id) return;
  const w = $('words'), h = el('header'), log = el('ol', undefined, 'talklog'); w.hidden = false; h.append(el('h2', c.name || 'Someone'), el('p', `${when(c.started)}, ${long(c.ended - c.started)}`));
  for (const t of c.transcript) { if (t.who !== 'did') log.append(entry(t.who, t.text)); else { const k = ticket(t); if (k) log.append(entry('did', k[0], k[1])); } }
  w.replaceChildren(h, log); if (data.kind === 'owner') {
    const f = el('form', undefined, 'teachbox'), l = el('label', 'What should it have known?', 'label'), i = el('input'), r = el('p', '', 'saved'); i.id = 'teach'; l.htmlFor = 'teach'; i.maxLength = 300; i.placeholder = 'We don’t charge extra on Saturdays.'; const b = el('button', 'Teach it', 'btn small'); r.setAttribute('role', 'status'); f.append(l, i, b, r);
    f.onsubmit = async (e) => { e.preventDefault(); if (!i.value.trim()) return i.focus(); try { await api('/details', 'PATCH', { facts: [...data.details.facts, i.value.trim()] }); i.value = ''; r.textContent = 'Saved. It knows from the next call on.'; shown = ''; load(); } catch (x) { r.textContent = x.message; } }; w.append(f); }
  w.append(confirmed('Delete this call', 'Delete it for good', async () => { await api(`/call/${id}`, 'DELETE').catch(() => {}); chosen = null; w.hidden = true; shown = ''; load(); }));
  for (const b of $('calllist').querySelectorAll('button')) b.removeAttribute('aria-current'); const k = data.calls.findIndex((x) => x.id === id); $('calllist').querySelectorAll('button')[k + data.live.length]?.setAttribute('aria-current', 'true'); if (innerWidth <= 980) w.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

/* ---------- tabs ---------- */
function show(t) { for (const x of tabs) { $(x).hidden = x !== t; $(`t-${x}`).setAttribute('aria-selected', x === t); $(`t-${x}`).tabIndex = x === t ? 0 : -1; } const b = $(`t-${t}`), row = b.parentElement; row.scrollLeft = b.offsetLeft - row.offsetLeft - (row.clientWidth - b.offsetWidth) / 2; }
tabs.forEach((t, i) => { $(`t-${t}`).onclick = () => { show(t); history.replaceState(null, '', `${location.pathname}${location.search}#${t}`); }; $(`t-${t}`).onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { const n = $(`t-${tabs[(i + d + tabs.length) % tabs.length]}`); n.click(); n.focus(); } }; });
const fromHash = () => { const t = location.hash.slice(1); show(tabs.includes(t) && !$(`t-${t}`).hidden ? t : 'calls'); }; addEventListener('hashchange', fromHash);

/* ---------- what it knows, and connecting ---------- */
$('f').oninput = () => { $('f').dataset.dirty = 1; $('fsaved').textContent = ''; };
$('facts').onsubmit = async (e) => { e.preventDefault(); $('ferror').textContent = ''; try { await api('/details', 'PATCH', { facts: $('f').value.split('\n') }); delete $('f').dataset.dirty; $('fsaved').textContent = 'Saved'; shown = ''; load(); } catch (x) { $('ferror').textContent = x.message; } };
$('makekey').onclick = async () => { try { const { key } = await api('/key', 'POST', {}), url = `${data.site}/mcp`; $('keyline').value = `claude mcp add --transport http offhook ${url} --header "Authorization: Bearer ${key}"`; $('keyjson').value = JSON.stringify({ mcpServers: { offhook: { url, headers: { Authorization: `Bearer ${key}` } } } }); $('keybox').hidden = false; $('makekey').textContent = 'Make a new key'; } catch (x) { alertLine(x.message); } };
const alertLine = (t) => { $('sub').textContent = t; };
for (const b of document.querySelectorAll('[data-copy]')) b.onclick = async () => { await navigator.clipboard.writeText($(b.dataset.copy).value); b.textContent = 'Copied'; setTimeout(() => (b.textContent = 'Copy'), 1600); };

/* ---------- the team phone ---------- */
let desk = null, call = null;
const phone = (on, text) => { $('phonebar').classList.toggle('on', on); $('phonesay').textContent = text || (on ? 'Team phone is on' : 'Team phone is off'); $('phone').textContent = on ? 'Switch it off' : 'Switch it on'; };
const ringing = (o) => { call = o; $('ringing').hidden = !o; if (!o) return desk?.stopRing(); $('ringwho').textContent = o.name || 'A customer needs a person'; $('ringnote').textContent = o.note || ''; $('answer').hidden = $('later').hidden = $('write').hidden = false; $('hang').hidden = true; };
$('phone').onclick = async () => {
  if (desk) { const d = desk; desk = null; d.close(); ringing(null); return phone(false); } phone(false, 'Allow the microphone if your browser asks');
  const d = desk = new Line(`ws${location.protocol === 'https:' ? 's' : ''}://${location.host}/desk-line${at}`, (m) => { if (desk !== d) return;
    if (m.type === 'ready') phone(true); if (m.type === 'ring') { ringing(m); d.ring(); } if (m.type === 'stop' && call?.id === m.id && $('hang').hidden) ringing(null);
    if (m.type === 'joined') { d.stopRing(); d.muted = false; $('answer').hidden = $('later').hidden = $('write').hidden = true; $('hang').hidden = false; } if (m.type === 'told') { $('say').value = ''; ringing(null); } if (m.type === 'ended') { d.muted = true; ringing(null); load(); }
    if (m.type === 'closed' || m.type === 'problem') { desk = null; ringing(null); phone(false, 'The team phone lost its connection'); } });
  d.muted = true; try { await d.open(); } catch (e) { if (desk === d) { desk = null; phone(false, { NotAllowedError: 'The microphone is blocked for this page', NotFoundError: 'No microphone found' }[e.name] || 'That didn’t connect. Try again'); } d.close(); }
};
$('answer').onclick = () => desk?.send({ type: 'answer', id: call.id }); $('hang').onclick = () => desk?.send({ type: 'bye' }); $('later').onclick = () => desk?.send({ type: 'later', id: call.id }); $('write').onsubmit = (e) => { e.preventDefault(); const text = $('say').value.trim(); text ? desk?.send({ type: 'say', id: call.id, text }) : $('say').focus(); };

/* ---------- where the team is reached ---------- */
const HEARS = [['person', 'Needs a person'], ['booking', 'Bookings'], ['message', 'Messages'], ['sales', 'Sales calls'], ['summary', 'End of day']];
const tryIt = async (el, f) => { el.textContent = ''; try { return (await f()) ?? true; } catch (e) { el.textContent = e.message; return false; } }, again = () => { shown = ''; return load(); };
let apps = null, app = null, drawn = {};
async function settings(o, first) {
  if (o.kind === 'example') return; const fresh = (k, v) => { const j = JSON.stringify(v); return drawn[k] !== j && ((drawn[k] = j), true); };
  if (first) { $('edit').href = `/setup?line=${o.id}`; $('qr').src = `/api/office/qr${at}`; $('qrsave').href = `/api/office/qr${at || '?'}${at ? '&' : ''}save`; $('snippet').value = `<script src="${o.site}/ring.js" data-line="${o.id}"></script>`; $('export').href = `/api/office/export${at}`; const me = o.people.find((p) => p.id === o.me); $('myname').value = me?.name || ''; if ($('myemail')) $('myemail').value = me?.email || ''; apps = await api('/apps').catch(() => []); $('apps').replaceChildren(...apps.map((a) => { const b = btn(a.name, () => add(a)); b.dataset.app = a.kind; return b; })); }
  if (document.activeElement !== $('when')) $('when').value = o.details.ring || 'always';
  if (fresh('reach', o.channels)) $('reach').replaceChildren(...o.channels.map(place));
  if (fresh('people', [o.people, o.me])) $('people').replaceChildren(...o.people.map((p) => { const li = el('li'), a = el('div'), said = el('div', [p.email, p.id === o.me ? 'You' : p.devices ? null : 'Hasn’t opened their link yet'].filter(Boolean).join('\n')); a.append(el('b', p.name || (p.role === 'owner' ? 'Owner' : 'Someone')), el('span', p.role === 'owner' ? 'Owner' : 'Team')); said.style.whiteSpace = 'pre-line'; li.append(a, said, p.id === o.me ? el('span') : confirmed('Remove', 'Remove them', async () => { if (await tryIt($('perror'), () => api(`/person/${p.id}`, 'DELETE'))) again(); })); return li; }));
  const c = o.calendar; $('calsaid').textContent = c.theirs && !c.trouble ? `Connected to ${c.theirs}.` : ''; $('calerror').textContent = c.theirs && c.trouble ? c.trouble : ''; $('cal').querySelector('button').textContent = c.theirs ? 'Change' : 'Connect'; if (c.out) { $('calout').value = c.out; $('caloutrow').hidden = false; $('calmake').textContent = 'Make a new link, and stop this one'; }
  const p = o.plan, day = p.until && new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long' }).format(p.until); $('left').textContent = `${p.left} minutes left`;
  $('leftnote').textContent = p.paid ? { active: `You get ${p.included} more every month. Minutes you add yourself don’t run out.`, 'past due': `The last payment didn’t go through. Your line keeps answering until ${day}.`, ending: `Your plan ends on ${day}. After that, only minutes you add yourself are left.` }[p.state] || '' : p.can ? 'These are free, and they don’t run out by date. When they’re used up, your line stops answering until you pay.' : 'Callers now see that nobody can answer, and can leave a written message.';
  $('paymonth').textContent = `Pay $${p.price.month} a month for ${p.included} minutes`; $('paymonth').hidden = p.paid && p.state === 'active'; $('addhead').textContent = o.channels.length ? 'Add another' : 'Connect your first'; $('paypack').textContent = `Add ${p.pack} minutes for $${p.price.pack}`; $('manage').hidden = !(p.on && p.state);
}
function place(c) {
  const li = el('li'), top = el('div', undefined, 'top'), who = el('div'), picks = el('div', undefined, 'picks'), say = el('p', c.trouble || '', 'error'), acts = el('div', undefined, 'pair'); who.append(el('b', c.app), el('span', [c.name !== c.app && c.name !== c.where ? c.name : null, c.where].filter(Boolean).join(', '))); top.append(who, acts);
  if (!c.ready && c.kind === 'email') { picks.append(el('p', 'Waiting for them to open the link we sent.', 'note')); } else for (const [k, t] of HEARS) { const l = el('label'), i = el('input'); i.type = 'checkbox'; i.checked = c.hears.includes(k); i.onchange = async () => { const hears = [...picks.querySelectorAll('input')].flatMap((x, n) => (x.checked ? [HEARS[n][0]] : [])); if (!await tryIt(say, () => api(`/channel/${c.id}`, 'PATCH', { hears }))) i.checked = !i.checked; }; l.append(i, el('span', t)); picks.append(l); }
  const test = btn('Send a test', async () => { test.disabled = true; test.textContent = 'Sending'; const ok = await tryIt(say, () => api(`/channel/${c.id}/test`, 'POST', {})); test.disabled = false; test.textContent = ok ? 'Sent' : 'Try again'; setTimeout(() => (test.textContent = 'Send a test'), 2500); }); if (c.ready || c.kind !== 'email') acts.append(test);
  acts.append(confirmed('Remove', 'Remove it', async () => { await api(`/channel/${c.id}`, 'DELETE').catch(() => {}); again(); })); li.append(top, picks, say); return li;
}
function add(a) {
  app = a; for (const b of $('apps').children) b.setAttribute('aria-pressed', b.dataset.app === a.kind); $('adding').hidden = false; $('addname').textContent = a.name; $('addsteps').replaceChildren(...a.steps.map((s) => el('li', s))); $('addfield').hidden = !a.ask; $('addask').textContent = a.ask || ''; $('addto').value = ''; $('addto').placeholder = a.like || ''; $('addto').type = a.kind === 'email' ? 'email' : 'text'; $('adderror').textContent = ''; $('addmade').hidden = true; $('addgo').hidden = false; $('addgo').textContent = a.join ? 'Get the link' : a.make ? 'Make the name' : 'Connect'; if (a.ask) $('addto').focus();
}
const made = (...nodes) => { $('addmade').replaceChildren(...nodes); $('addmade').hidden = false; }, copyRow = (id, value, label) => { const d = el('div', undefined, 'copy'), i = el('input'), b = el('button', 'Copy', 'btn small'); i.id = id; i.readOnly = true; i.value = value; i.setAttribute('aria-label', label); b.type = 'button'; b.onclick = async () => { await navigator.clipboard.writeText(value); b.textContent = 'Copied'; setTimeout(() => (b.textContent = 'Copy'), 1600); }; d.append(i, b); return d; };
$('addno').onclick = () => { $('adding').hidden = true; for (const b of $('apps').children) b.setAttribute('aria-pressed', false); };
$('adding').onsubmit = async (e) => {
  e.preventDefault(); if (app.ask && !$('addto').value.trim()) return $('addto').focus(); $('addgo').disabled = true; const r = await tryIt($('adderror'), () => api('/channels', 'POST', { kind: app.kind, address: $('addto').value })); $('addgo').disabled = false; if (!r) return;
  if (r.join) { const a = el('a', 'Open Telegram', 'btn small'), g = el('a', 'Add it to a group', 'btn small plain'); a.href = r.join; g.href = r.group; for (const x of [a, g]) { x.target = '_blank'; x.rel = 'noopener'; } const d = el('div', undefined, 'pair'); d.append(a, g); $('addgo').hidden = true; return made(d, el('p', 'For another phone, copy this link to it. It works once, for an hour.', 'note'), copyRow('tglink', r.join, 'Telegram link')); }
  again(); if (r.topic) { $('addgo').hidden = true; return made(copyRow('topic', r.topic, 'Name to type into the app'), el('p', 'Then choose “Send a test” above.', 'note')); }
  if (r.key) { $('addgo').hidden = true; return made(el('p', 'Connected. This key proves a message came from us. Copy it now, we can’t show it again.'), copyRow('signkey', r.key, 'Signing key')); } if (r.waiting) { $('addgo').hidden = true; return made(el('p', 'We sent a link to that address. It starts working once it’s opened.')); }
  $('addno').onclick();
};
$('when').onchange = () => api('/details', 'PATCH', { ring: $('when').value }).then(again, () => {});
$('addperson').onsubmit = async (e) => { e.preventDefault(); if (!$('pname').value.trim()) return $('pname').focus(); const r = await tryIt($('perror'), () => api('/people', 'POST', { name: $('pname').value, email: $('pemail')?.value.trim() || '', role: $('prole').value })); if (!r) return; $('plink').value = r.url; $('pmade').hidden = false; $('pname').value = ''; if ($('pemail')) $('pemail').value = ''; again(); };
$('device').onclick = async () => { const r = await tryIt($('meerror'), () => api('/device', 'POST', {})); if (!r) return; const s = $('devqr'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', `-2 -2 ${r.size + 4} ${r.size + 4}`); p.setAttribute('d', r.path); s.replaceChildren(p); $('devlink').value = r.url; $('devmade').hidden = false; };
$('me').onsubmit = async (e) => { e.preventDefault(); if (await tryIt($('meerror'), () => api('/me', 'PATCH', { name: $('myname').value.trim(), ...($('myemail') ? { email: $('myemail').value.trim() } : {}) }))) { $('mesaved').textContent = 'Saved'; again(); } };
$('signout').onclick = async () => { await fetch('/api/signout', { method: 'POST' }); location.href = '/'; }; $('which').onchange = () => { location.href = `/office?line=${$('which').value}${location.hash}`; };

/* ---------- calendar, minutes, leaving ---------- */
$('cal').onsubmit = async (e) => { e.preventDefault(); const b = $('cal').querySelector('button'); b.disabled = true; $('calsaid').textContent = 'Reading it'; const ok = await tryIt($('calerror'), () => api('/calendar', 'POST', { address: $('calin').value.trim() })); b.disabled = false; $('calsaid').textContent = ''; if (ok) { $('calin').value = ''; again(); } };
$('calmake').onclick = async () => { const r = await tryIt($('calerror'), () => api('/calendar/out', 'POST', {})); if (r) again(); };
for (const [id, path, body] of [['paymonth', '/pay', { what: 'month' }], ['paypack', '/pay', { what: 'pack' }], ['manage', '/portal', {}]]) $(id).onclick = async () => { $(id).disabled = true; const r = await tryIt($('payerror'), () => api(path, 'POST', body)); $(id).disabled = false; if (r?.url) location.href = r.url; };
$('code').onsubmit = async (e) => { e.preventDefault(); if (!$('codein').value.trim()) return $('codein').focus(); const r = await tryIt($('codesaid'), () => api('/code', 'POST', { code: $('codein').value })); if (r) { $('codesaid').textContent = `${r.minutes} minutes added.`; $('codein').value = ''; again(); } };
$('erase').onsubmit = async (e) => { e.preventDefault(); if (await tryIt($('eraseerror'), () => api('', 'DELETE', { name: $('erasename').value }))) location.href = '/'; };

await load(); addEventListener('focus', load); document.addEventListener('visibilitychange', () => document.hidden || load()); setInterval(() => document.hidden || (data && load()), 3000);
