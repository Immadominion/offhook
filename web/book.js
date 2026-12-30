const $ = (i) => document.getElementById(i), mine = Intl.DateTimeFormat().resolvedOptions().timeZone, f = (o) => new Intl.DateTimeFormat(undefined, o); let all = [], day, slot;
const key = (d) => d.toLocaleDateString('en-CA'), hour = f({ hour: 'numeric', minute: '2-digit' }), short = f({ weekday: 'short', day: 'numeric', month: 'short' }), long = f({ weekday: 'long', day: 'numeric', month: 'long' });
$('zone').textContent = `Times are in your time zone, ${mine.replaceAll('_', ' ')}.`;
async function load() { all = (await (await fetch('/api/times')).json()).times.map((t) => ({ ...t, d: new Date(t.at) })); const days = [...new Set(all.map((t) => key(t.d)))]; if (!days.includes(day)) day = days[0]; draw(days); }
function draw(days = [...new Set(all.map((t) => key(t.d)))]) {
  $('days').replaceChildren(...days.map((k) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = short.format(all.find((t) => key(t.d) === k).d); b.setAttribute('aria-pressed', k === day); b.onclick = () => { day = k; slot = null; draw(); }; return b; }));
  $('times').replaceChildren(...all.filter((t) => key(t.d) === day).map((t) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = hour.format(t.d); b.setAttribute('aria-pressed', t.slot === slot); b.onclick = () => { slot = t.slot; for (const x of $('times').children) x.setAttribute('aria-pressed', x === b); }; return b; }));
  if (!all.length) $('times').textContent = 'Every time in the next two weeks is taken.';
}
$('form').onsubmit = async (e) => {
  e.preventDefault(); const v = (i) => $(i).value.trim(), stop = (t, el) => { $('error').textContent = t; el?.focus(); }; $('error').textContent = '';
  if (!slot) return stop('Pick a time.', $('times').firstElementChild); if (!v('who')) return stop('Add your name.', $('who')); if (!v('contact')) return stop('Add an email or a phone number, so we can send you the link.', $('contact'));
  $('save').disabled = true; try { const r = await fetch('/api/book', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slot, name: v('who'), company: v('company'), contact: v('contact'), about: v('about') }) }), o = await r.json(); if (!r.ok) { if (o.field === 'slot') { slot = null; await load(); } return stop(o.error, o.field === 'contact' ? $('contact') : null); }
    const t = all.find((x) => x.slot === slot).d; $('making').hidden = $('lead').hidden = true; $('done').hidden = false; $('h').textContent = 'You’re booked.'; $('when').textContent = `${long.format(t)}, ${hour.format(t)}`; $('sent').textContent = o.emailed ? `We’ve emailed ${v('contact')} the time, with a file for your calendar. The video link comes before the session.` : `We’ll send the video link to ${v('contact')} before the session.`; scrollTo(0, 0); $('h').focus({ preventScroll: true });
  } catch { stop('No connection. Try again.'); } finally { $('save').disabled = false; }
};
load().catch(() => ($('times').textContent = 'The calendar didn’t load. Refresh the page.'));
