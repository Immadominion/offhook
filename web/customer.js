import { Talk, caller, playTeam } from '/talk.js';
const $ = (i) => document.getElementById(i), id = location.pathname.split('/')[2]; let typing = false, live = false;
const talk = new Talk({ log: $('log'), state: $('state'), on: (m) => {
  team(m);
  live = m.type !== 'stopped'; document.body.toggleAttribute('data-live', live); $('stop').hidden = !live; $('ring').hidden = $('type').hidden = live; if (m.type === 'connected') $('write').hidden = !typing; if (!live || m.type === 'start') $('write').hidden = true;
  if (m.type === 'start') { $('log').hidden = false; $('about').hidden = $('note').hidden = $('cal').hidden = $('leave').hidden = true; }
  if (m.type === 'connected' && typing) $('say').focus();
  if (m.type === 'calendar') { URL.revokeObjectURL($('cal').href); $('cal').href = URL.createObjectURL(new Blob([m.text], { type: 'text/calendar' })); $('cal').hidden = false; }
  if (m.type === 'did' && /^(?:moved|cancelled)/.test(m.what)) $('cal').hidden = true;
  if (m.type === 'problem' && ['resting', 'busy'].includes(m.why) && !o.example) $('leave').hidden = false;
  if (!live) $('ring').textContent = 'Ring again';
} });
const team = playTeam(talk, $('yourteam'));
const start = (type) => { typing = type; talk.start(`/call?line=${id}&from=${caller()}&team=me`, null, { mic: !type }); };
$('ring').onclick = () => start(false); $('type').onclick = () => start(true); $('stop').onclick = () => talk.end();
$('write').onsubmit = (e) => { e.preventDefault(); const v = $('say').value.trim(); if (v) { talk.type(v); $('say').value = ''; } $('say').focus(); };
$('leave').onsubmit = async (e) => {
  e.preventDefault(); $('lerror').textContent = ''; const b = $('leave').querySelector('button'); b.disabled = true;
  try { const r = await fetch(`/api/line/${id}/message`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: $('ltext').value, name: $('lname').value, contact: $('lcontact').value }) }), x = await r.json(); if (!r.ok) { $('lerror').textContent = x.error; return $(x.field === 'contact' ? 'lcontact' : 'ltext').focus(); } $('leave').hidden = true; $('state').textContent = 'Sent. They have your message.'; } catch { $('lerror').textContent = 'No connection. Try again.'; } finally { b.disabled = false; }
};
const o = await (await fetch(`/api/line/${id}`)).json(); $('name').textContent = o.name; $('about').textContent = o.about; document.title = `Ring ${o.name}`; $('ring').textContent = `Ring ${o.name}`.length > 26 ? 'Ring us' : `Ring ${o.name}`;
if (o.example) $('kept').textContent = 'This company is made up. The words of your call are kept for a day.';
if (!o.ready) { $('ring').disabled = $('type').disabled = true; $('note').textContent = 'This line isn’t set up yet.'; } else if (!o.open) { $('ring').hidden = $('type').hidden = $('note').hidden = true; $('state').textContent = 'Nobody can answer on this line right now.'; $('leave').hidden = false; }
