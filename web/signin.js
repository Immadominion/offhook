const $ = (i) => document.getElementById(i);
if (!(await fetch('/api/signin').then((r) => r.json()).catch(() => ({ on: true }))).on) { $('p').textContent = 'On the device where your office is already open, go to Team and choose Open on another device. Scan the code with this one, or open the link here.'; $('f').hidden = true; }
$('f').onsubmit = async (e) => {
  e.preventDefault(); $('error').textContent = ''; const email = $('email').value.trim(); if (!email) return $('email').focus(); const b = $('f').querySelector('button'); b.disabled = true;
  try { const r = await fetch('/api/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) }), o = await r.json(); if (!r.ok) return ($('error').textContent = o.error); $('h').textContent = 'Check your email.'; $('p').textContent = `If ${email} has an office here, a link is on its way. It works for 30 minutes.`; $('f').hidden = true; $('h').focus(); } catch { $('error').textContent = 'No connection. Try again.'; } finally { b.disabled = false; }
};
