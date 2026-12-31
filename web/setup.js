import { Talk, caller } from '/talk.js';
const asked = new URLSearchParams(location.search), here = asked.get('line') ? `?line=${encodeURIComponent(asked.get('line'))}` : '';
const $ = (i) => document.getElementById(i), form = $('form'), DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], api = (p, o) => fetch(`/api/${p}`, o && { method: o.method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(o.body) });
$('days').innerHTML = [1, 2, 3, 4, 5, 6, 0].map((d) => `<label><input type="checkbox" name="days" value="${d}" ${d % 6 ? 'checked' : ''}><span>${DAYS[d].slice(0, 3)}</span></label>`).join('');
const zones = Intl.supportedValuesOf('timeZone'), mine = Intl.DateTimeFormat().resolvedOptions().timeZone; for (const z of new Set([mine, ...zones])) $('timezone').add(new Option(z.replaceAll('_', ' '), z, z === mine, z === mine));
let theirPlace = false, had = null, extra = null; const details = () => `office/details?line=${encodeURIComponent(had)}`, more = () => ({ email: $('email').value.trim() || undefined, code: asked.get('code') || undefined });
fetch('/api/signin').then((r) => r.json()).then((o) => { $('emailfield').hidden = !o.on || !!had; }).catch(() => {});

export function read() { const f = new FormData(form); return { name: f.get('name'), about: f.get('about'), area: f.get('area'), facts: f.get('facts').split('\n').map((x) => x.trim()).filter(Boolean), books: f.get('books'), theirPlace: f.get('books') === 'visit' || (f.get('books') !== 'nothing' && theirPlace), days: f.getAll('days').map(Number), open: f.get('open'), close: f.get('close'), timezone: f.get('timezone'), length: +f.get('length'), atOnce: +f.get('atOnce') || 1 }; }
function write(d, only) {
  for (const k of only || Object.keys(d)) {
    if (d[k] === undefined) continue; const el = form.querySelector(`[name="${k}"]`);
    if (k === 'theirPlace') { theirPlace = d[k]; continue; }
    if (k === 'days') for (const i of form.querySelectorAll('[name=days]')) i.checked = d.days.includes(+i.value);
    else if (k === 'books') { const r = form.querySelector(`[name=books][value="${d.books}"]`); if (r) r.checked = true; }
    else if (k === 'facts') $('facts').value = (only ? [...new Set([...read().facts, ...d.facts])] : d.facts).join('\n');
    else if (el) { if (k === 'length' && ![...el.options].some((o) => +o.value === d.length)) el.add(new Option(`${d.length} minutes`, d.length)); if (k === 'timezone' && ![...el.options].some((o) => o.value === d[k])) el.add(new Option(d[k], d[k])); el.value = d[k]; }
    if (only) { const box = (k === 'days' ? $('days') : k === 'books' ? form.querySelector('[name=books]') : el).closest('.field'); box.classList.add('lit'); setTimeout(() => box.classList.remove('lit'), 2600); }
  }
  shape();
}
const shape = () => { $('slots').hidden = new FormData(form).get('books') === 'nothing'; }; form.addEventListener('change', shape);

/* by talking */
const talk = new Talk({ log: $('log'), state: $('state'), on: (m) => {
  if (m.type === 'start') { $('how').hidden = true; $('state').hidden = $('log').hidden = $('stop').hidden = false; $('talk').hidden = true; }
  if (m.type === 'fill') write(m.details, m.changed);
  if (m.type === 'stopped') { $('stop').hidden = true; $('talk').hidden = false; $('talk').textContent = 'Talk again'; if (read().name) $('state').textContent += ' Check the form, then save.'; }
} });
$('talk').onclick = () => talk.start('/setup-call', { type: 'draft', details: read() }); $('stop').onclick = () => talk.end();

/* from an example */
const say = { tidewell: 'Plumber', marrowby: 'Hair salon', 'casa-oriel': 'Restaurant', 'kestrel-lane': 'Garage' };
fetch('/api/examples').then((r) => r.json()).then((all) => { for (const x of all) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn small plain'; b.textContent = say[x.id] || x.trade; b.onclick = () => { const { name, timezone, ...rest } = x.details; write({ ...rest, area: '' }); form.scrollIntoView({ behavior: 'smooth', block: 'start' }); $('name').focus({ preventScroll: true }); }; $('examples').append(b); } }).catch(() => {});

/* saving */
form.onsubmit = async (e) => {
  e.preventDefault(); $('error').textContent = ''; const d = read();
  for (const [k, t] of [['name', 'What’s your business called?'], ['about', 'Say what you do in a sentence.']]) if (!d[k].trim()) { $('error').textContent = t; return $(k).focus(); }
  if (!d.facts.length) { $('error').textContent = 'Add at least one thing callers ask about, like a price.'; return $('facts').focus(); }
  if (d.books !== 'nothing' && !d.days.length) { $('error').textContent = 'Pick at least one open day.'; return; }
  if (d.close <= d.open) { $('error').textContent = 'Closing time has to be after opening time.'; return $('close').focus(); }
  $('save').disabled = true; try { if ($('email').value.trim() && !$('email').checkValidity()) { $('error').textContent = 'That doesn’t look like an email address.'; return $('email').focus(); } const r = await (had ? api(details(), { method: 'PATCH', body: d }) : api('lines', { method: 'POST', body: { ...d, ...more() } })), o = await r.json(); if (!r.ok) throw new Error(o.error); if (o.id) { had = o.id; extra = o; } await ready(); } catch (x) { $('error').textContent = x instanceof TypeError ? 'No connection. Try again.' : x.message; } finally { $('save').disabled = false; }
};
$('hand').onclick = async () => { if (!$('name').value.trim()) { $('error').textContent = ''; $('name').placeholder = 'Your business name goes here first'; return $('name').focus(); } const r = await (had ? api(details(), { method: 'PATCH', body: read() }) : api('lines', { method: 'POST', body: { ...read(), ...more() } })), o = await r.json(); if (r.ok) location.href = `/office?line=${had || o.id}#connect`; else $('error').textContent = o.error; };
async function ready() {
  const o = await (await api(`office?line=${encodeURIComponent(had)}`)).json(); if (talk.line) talk.end(); $('making').hidden = true; $('ready').hidden = false; $('linename').textContent = o.details.name; $('link').value = o.link; if ($('byphone')) { $('byphone').hidden = !o.phone; $('code').textContent = o.phone?.code || ''; } for (const a of document.querySelectorAll('#ready [data-office]')) a.href = `/office?line=${o.id}#${a.dataset.office}`; $('minutes').textContent = [`You have ${o.plan.left} ${o.plan.paid ? '' : 'free '}minutes.${o.plan.paid || extra?.code?.ok ? '' : ' No card needed.'}`, extra?.code && !extra.code.ok ? extra.code.why : '', extra?.emailed ? 'Open the link we emailed you to confirm it’s you.' : ''].filter(Boolean).join(' '); scrollTo(0, 0); $('readytitle').focus({ preventScroll: true });
}
const ring = new Talk({ log: $('log2'), state: $('state2'), details: true, on: (m) => { const live = m.type !== 'stopped'; $('log2').hidden = false; $('stop2').hidden = !live; $('ring').hidden = live; if (!live) $('ring').textContent = 'Ring it again'; } });
$('ring').onclick = () => ring.start(`/call?line=${had}&from=${caller()}`); $('stop2').onclick = () => ring.end();
$('copy').onclick = async () => { await navigator.clipboard.writeText($('link').value); $('copy').textContent = 'Copied'; setTimeout(() => ($('copy').textContent = 'Copy'), 1600); };

/* this browser already has a line: change that one, never make a second and lose the first */
if (!asked.has('new') && !asked.has('code')) api(`office${here}`).then(async (r) => { if (!r.ok) return; const o = await r.json(); if (o.kind !== 'owner' || o.role !== 'owner') return; $('emailfield').hidden = true; $('email').value = ''; had = o.id; write(o.details); document.querySelector('#making h1').textContent = `Change ${o.details.name}.`; $('save').textContent = 'Save changes'; }).catch(() => {});
