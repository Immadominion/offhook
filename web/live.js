// Loads before the 3D and works without it. The buttons: a call to the working thing, with its words and tickets on the page as they happen.
import { Talk, ticket, caller, playTeam } from './talk.js';

const $ = (i) => document.getElementById(i), rest = document.querySelectorAll('main,.bar,.foot');
export const live = { on: false, phone: 'idle', team: null, level: () => talk.level() };
export function print(slot, words) { const t = slot.firstElementChild, b = document.createElement('b'); slot.classList.remove('on'); b.textContent = words[0]; t.replaceChildren(b, words[1] || ''); void t.offsetWidth; slot.classList.add('on'); }
let from = null, line = 'tidewell', typing = false;
const talk = new Talk({ log: $('log'), state: $('state'), on: hear });
const team = playTeam(talk, $('yourteam'));
function hear(m) {
  team(m); if (m.type === 'connected') { $('write').hidden = false; if (typing) $('say').focus({ preventScroll: true }); } if (m.type === 'start' || m.type === 'stopped') $('write').hidden = true;
  if (m.type === 'start') { live.phone = 'ring'; live.team = null; $('slot3').classList.remove('on'); buttons(false); }
  if (m.type === 'connected') live.phone = 'talk';
  if (m.type === 'did' && m.what !== 'checked the calendar') { const t = ticket(m); if (t) print($('slot3'), t); }
  if (m.type === 'ringing') live.team = 'ring'; if (m.type === 'person') live.team = 'talk'; if (m.type === 'nobody') live.team = null;
  if (m.type === 'stopped') { live.phone = 'idle'; live.team = null; buttons(true); }
}
function buttons(over) { $('end').hidden = over; $('again').hidden = $('typed').hidden = $('back').hidden = !over; (over ? $('again') : $('end')).focus({ preventScroll: true }); }
const call = (type) => { typing = type === true; $('again').textContent = 'Call again'; talk.start(`/call?line=${line}&from=${caller()}&team=me`, null, { mic: !typing }); };
function open(b, now = true) { from = b; line = b.dataset.call; $('who').textContent = b.dataset.name; live.on = true; $('live').hidden = false; document.body.classList.add('on-call'); for (const e of rest) e.inert = true; if (now) return call(); $('log').replaceChildren(); $('state').textContent = 'Ready when you are.'; $('again').textContent = 'Call'; buttons(true); }
function back() { if (talk.line) return; live.on = false; $('live').hidden = true; $('slot3').classList.remove('on'); document.body.classList.remove('on-call'); for (const e of rest) e.inert = false; from?.focus({ preventScroll: true }); }
for (const b of document.querySelectorAll('[data-call]')) b.addEventListener('click', (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); open(b); });   // each is also a plain link to that line's own page, for the second before this file arrives
$('end').onclick = () => talk.end(); $('again').onclick = () => call(); $('typed').onclick = () => call(true);
$('write').onsubmit = (e) => { e.preventDefault(); const v = $('say').value.trim(); if (v) { talk.type(v); $('say').value = ''; } $('say').focus({ preventScroll: true }); };
 $('back').onclick = back;
addEventListener('keydown', (e) => { if (e.key === 'Escape' && live.on) talk.line ? talk.end() : back(); });
if (new URLSearchParams(location.search).has('try')) { history.replaceState(null, '', '/'); addEventListener('load', async () => { const c = new AudioContext(), ok = await Promise.race([c.resume().then(() => true), new Promise((r) => setTimeout(r, 500))]); c.close(); open(document.querySelector('.top [data-call]'), !!ok); }); }   // "Try it out" on the other pages. Some browsers want a press on this page before they allow sound
