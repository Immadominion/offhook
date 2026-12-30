// Links we send: opening the office on a new device, joining a team, confirming an email, stopping emails. Nothing happens until the button is pressed.
const $ = (i) => document.getElementById(i), [, kind, t] = location.pathname.split('/'), J = { 'content-type': 'application/json' };
const say = (h, p, button) => { $('h').textContent = h; $('p').textContent = p; document.title = `${h} | Offhook`; $('go').hidden = !button; $('go').textContent = button || ''; $('else').hidden = !!button; };
const x = await fetch(`/api/${kind}/${t}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
if (!x) say('This link has run out.', kind === 'stop' ? 'Those emails are already stopped.' : 'It works once, and only for a while. Ask for a new one.');
else if (kind === 'stop') say('Stop these emails?', `The line for ${x.business} won’t email this address any more.`, 'Stop them');
else say(...({ invite: [`Join ${x.business}.`, `${x.name ? `Hello ${x.name}. ` : ''}You’ll see its calls, messages and bookings, and pick up when a caller needs a person.`, 'Open the office'], email: ['Is this you?', `${x.business} wants to reach you here when a caller needs a person, books something or leaves a message.`, 'Yes, reach me here'] }[x.use] || ['Open your office here.', `This device will stay signed in to ${x.business}.`, 'Open the office']));
$('go').onclick = async () => {
  $('go').disabled = true; $('error').textContent = ''; const r = await fetch(kind === 'stop' ? `/api/stop/${t}` : '/api/in', { method: 'POST', headers: J, body: kind === 'stop' ? undefined : JSON.stringify({ token: t }) }).catch(() => null), o = await r?.json().catch(() => ({})); $('go').disabled = false;
  if (!r?.ok) return ($('error').textContent = o?.error || 'No connection. Try again.'); if (kind === 'stop') return say('Stopped.', 'You won’t get any more of them.'); if (o.use === 'email' && !o.office) return say('Done.', `You’ll hear from ${o.business} here when a caller needs you.`); location.href = o.line ? `/office?line=${o.line}` : '/office';
};
