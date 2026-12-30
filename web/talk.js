// A live call on any page: the words as they are said, what gets done, and how it ends.
import { Line } from './line.js';
export const caller = () => { try { return (localStorage.offhookCaller ??= `web-${crypto.randomUUID()}`); } catch { return ''; } };     // so it knows you when you ring again
export const tidy = (t = '') => { t = String(t).trim().replace(/(^|[.!?]\s+)([a-z])/g, (_, a, b) => a + b.toUpperCase()); return t && !/[.!?]$/.test(t) ? t + '.' : t; };
export function ticket({ what = '', text = what, detail = '' }) {
  const m = /^(booked|moved|cancelled) the (\w+)$/.exec(text); if (m) return [`${m[2][0].toUpperCase()}${m[2].slice(1)} ${m[1]}`, tidy(detail)];
  return { 'rang the team': ['Your team’s phone is ringing', tidy(detail)], 'nobody could pick up': ['Nobody could pick up', `Your team has this note. ${tidy(detail)}`], 'took a message': ['Message saved', tidy(detail)], 'took a sales message': ['Sales message saved', tidy(detail)], 'a person joined': ['A person picked up', ''], 'the team wrote back': ['Your team wrote back', tidy(detail)], 'the team will call back': ['Your team will call back', tidy(detail)], 'checked the calendar': ['Checked the calendar', ''] }[text] || null;
}
export const entry = (who, text, more) => { const li = document.createElement('li'); li.className = who; li.textContent = text; if (more) { const s = document.createElement('small'); s.textContent = more; li.append(s); } return li; };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
export class Talk {
  constructor({ log, state, on = () => {}, details = false, scroll = log }) { Object.assign(this, { log, stateEl: state, on, details, scroll, line: null }); }
  say(t) { this.stateEl.textContent = t; }
  add(...a) { this.log.append(entry(...a)); this.scroll.scrollTo({ top: 1e6, behavior: calm.matches ? 'auto' : 'smooth' }); }
  level() { return this.line?.level?.() ?? 0; }
  async start(path, hello, o = {}) {
    this.log.replaceChildren(); this.typed = []; this.say(o.mic === false ? 'Calling.' : 'Calling. Allow the microphone if your browser asks.'); const l = this.line = new Line(`ws${location.protocol === 'https:' ? 's' : ''}://${location.host}${path}`, (m) => this.line === l && this.hear(m), hello, o); this.on({ type: 'start' });
    try { await l.open(); } catch (e) { if (this.line !== l) return; this.stop({ NotAllowedError: 'The microphone is blocked. Allow it for this page, then call again.', NotFoundError: 'No microphone found. Plug one in, then call again.' }[e.name] || 'The call didn’t go through. Try again.'); l.close(); }
  }
  stop(text, m = {}) { if (!this.line) return; this.line = null; this.say(text); this.on({ ...m, type: 'stopped' }); }
  type(text) { if (!this.line) return; this.typed.push(text); this.add('caller', text); this.line.send({ type: 'text', text }); }   // shown at once. The voice finishes its sentence before it reads it, and then it comes back to us as said
  end() { const l = this.line; if (!l) return; if (l.ws?.readyState === 1) return l.send({ type: 'bye' }); this.stop('Call cancelled.'); l.close(); }
  hear(m) {
    if (m.type === 'connected') this.say('On the line');
    if (m.type === 'said') { const mine = m.who === 'caller' ? this.typed.indexOf(m.text) : -1; if (m.who === 'caller') this.say('On the line'); if (mine >= 0) this.typed.splice(mine, 1); else this.add(m.who, m.text); }
    if (m.type === 'did') { const t = ticket(m); if (t) this.add('did', t[0], this.details ? t[1] : ''); }
    if (m.type === 'quiet' && !m.heard) this.say('We can’t hear you. Check your microphone.');
    if (m.type === 'ringing') { this.say('Ringing the team'); this.line?.ring(); }
    if (m.type === 'answered') { this.say('On the line'); this.line?.stopRing(); }
    if (m.type === 'nobody') { this.say('On the line'); this.line?.stopRing(); }
    if (m.type === 'person') { this.say('Talking to a person'); this.line?.stopRing(); }
    this.on(m);
    if (m.type === 'problem') { const l = this.line; this.stop({ busy: 'All lines are busy. Try again in a few minutes.', unfinished: 'This line isn’t set up yet.', resting: 'Nobody can answer on this line right now.' }[m.why] || 'The call dropped. Call again.'); l?.close(); }
    if (m.type === 'over') this.stop(m.seconds < 60 ? `Call ended after ${m.seconds} seconds.` : `Call ended after ${Math.floor(m.seconds / 60)} min ${m.seconds % 60} s.`, m);
    if (m.type === 'closed') this.stop('The call dropped. Call again.');
  }
}

// Nobody works at a made-up company, so whoever rings one can play its team as well.
export function playTeam(talk, box) {
  const say = box.querySelector('input'), answer = (o) => { talk.line?.send({ type: 'team', ...o }); box.hidden = true; };
  box.querySelector('form').onsubmit = (e) => { e.preventDefault(); const v = say.value.trim(); if (v) answer({ say: v }); else say.focus(); }; box.querySelector('[data-later]').onclick = () => answer({});
  return (m) => { if (m.type === 'team') { box.querySelector('[data-note]').textContent = tidy(m.note); say.value = ''; box.hidden = false; say.focus({ preventScroll: true }); } else if (['start', 'answered', 'nobody', 'person', 'stopped'].includes(m.type)) box.hidden = true; };
}
