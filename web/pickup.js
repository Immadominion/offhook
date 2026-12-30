// The page behind "Pick up" in Slack, Teams, Telegram, an email or anywhere else. Works on a phone, needs no sign-in, and stops working when the call is over.
import { Line } from '/line.js'; import { entry, ticket } from '/talk.js';
const $ = (i) => document.getElementById(i), t = location.pathname.split('/')[2], ws = `ws${location.protocol === 'https:' ? 's' : ''}://${location.host}/pick-line?t=${t}`; let read, talk, state = '';
const word = (who, text, more) => { $('log').append(entry(who, text, more)); $('log').scrollTo({ top: 1e6 }); };
function show(s, text) {
  state = s; document.body.dataset.state = s; const can = ['ringing', 'talking'].includes(s); $('acts').hidden = !can; $('later').hidden = s !== 'ringing'; $('write').hidden = !can; $('hang').hidden = s !== 'mine'; $('office').hidden = !['over', 'taken'].includes(s);
  $('state').textContent = text ?? { ringing: 'They’re on the line now.', talking: 'The line is talking to them. You can still pick up or write.', mine: 'You’re talking.', taken: 'Someone else picked up.', over: 'This call is over.' }[s] ?? '';
}
function hear(m) {
  if (m.type === 'state') { $('biz').textContent = m.business || ''; $('who').textContent = m.name || 'A caller'; $('note').textContent = m.note || ''; document.title = `${m.name || 'A caller'} needs a person`; $('log').replaceChildren(); m.words.forEach((w) => word(w.who, w.text)); show({ ringing: 'ringing', talking: 'talking', connecting: 'talking', person: 'taken' }[m.state] || 'over'); }
  if (m.type === 'said') word(m.who, m.text); if (m.type === 'did') { const k = ticket(m); if (k) word('did', k[0], k[1]); }
  if (m.type === 'ring') { $('note').textContent = m.note || ''; show('ringing', 'They have something for you.'); }
  if (m.type === 'answered' && state === 'ringing') show('talking'); if (m.type === 'nobody' && state === 'ringing') show('talking', 'It stopped ringing. The line is taking a message. You can still pick up or write.');
  if (m.type === 'person' && state !== 'mine') show('taken'); if (m.type === 'told') { $('say').value = ''; show('talking', 'Told them. Their answer shows up here.'); } if (m.type === 'late') show(state, m.text || 'Someone is already talking to them.');
  if (m.type === 'over' || m.type === 'problem') { if (state !== 'taken') show('over'); read?.close(); }
}
function listen() { read = new WebSocket(ws); read.onmessage = (e) => typeof e.data === 'string' && hear(JSON.parse(e.data)); read.onclose = () => { if (!['over', 'taken', 'mine'].includes(state)) show('over', state ? 'The connection dropped. Refresh to try again.' : 'This call is over.'); }; }
$('answer').onclick = async () => {
  $('answer').disabled = true; $('state').textContent = 'Allow the microphone if your browser asks.';
  const l = talk = new Line(`${ws}&talk=1`, (m) => { if (talk !== l) return; if (m.type === 'ready') l.send({ type: 'answer' }); if (m.type === 'joined') show('mine'); if (m.type === 'said') word(m.who, m.text); if (m.type === 'late') { talk = null; l.close(); show('taken'); } if (m.type === 'ended' || m.type === 'closed') { talk = null; l.close(); show('over'); } });
  try { await l.open(); } catch (e) { talk = null; l.close(); show(state, { NotAllowedError: 'The microphone is blocked here. Allow it for this page, or write back instead.', NotFoundError: 'No microphone found. Write back instead.' }[e.name] || 'That didn’t connect. Try again.'); } $('answer').disabled = false;
};
$('hang').onclick = () => { talk?.send({ type: 'bye' }); }; $('later').onclick = () => read?.readyState === 1 && read.send(JSON.stringify({ type: 'later' }));
$('write').onsubmit = (e) => { e.preventDefault(); const v = $('say').value.trim(); if (v && read?.readyState === 1) read.send(JSON.stringify({ type: 'say', text: v })); else $('say').focus(); };
const first = await fetch(`/api/pickup/${t}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
if (!first) { $('who').textContent = 'This link is too old.'; show('over', 'The call it belonged to has ended.'); } else { hear({ type: 'state', ...first }); if (first.state !== 'over') listen(); }
