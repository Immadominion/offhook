// The page: one room of phones behind everything. Scrolling moves the camera and changes what the phones are doing.
import * as T from 'three';
import { Room, N, GAP, ease } from './room.js';
import { live, print } from '/live.js';
import { Flight } from './flight.js';
import { dive, sweep, fall, haul, offer, tricks, HITS } from './acts.js';

const $ = (i) => document.getElementById(i), still = matchMedia('(prefers-reduced-motion: reduce)'), body = document.body;
const C = (x) => new T.Color(x);
const YELLOW = '#ffd60a', RED = '#ff3b1f', PINK = '#ff9cc6', BLUE = '#4a7dff';
const LOOKS = {                                                            // floor, and a phone when it is quiet, ringing, talking or given up on
  top:    { floor: YELLOW, idle: '#ffdd33', ring: RED, talk: PINK, dead: '#000', wire: '#000' },
  missed: { floor: PINK, idle: '#fff', ring: RED, talk: '#fff', dead: '#3a3a3a', wire: '#000' },
  calls:  { floor: BLUE, idle: YELLOW, ring: RED, talk: YELLOW, dead: '#000', wire: '#000' },
  night:  { floor: '#000', idle: '#26235c', ring: RED, talk: YELLOW, dead: '#000', wire: '#ff9cc6' },
  last:   { floor: YELLOW, idle: '#ffdd33', ring: RED, talk: PINK, dead: '#000', wire: '#000' },
  live:   { floor: PINK, idle: YELLOW, ring: RED, talk: YELLOW, dead: '#000', wire: '#000' }
};
for (const l of Object.values(LOOKS)) for (const k in l) l[k] = C(l[k]);
LOOKS.night.shade = C('#14122f');

let room; try { room = new Room($('room'), { calm: still.matches }); } catch { $('room').remove(); }   // no 3D here: the words and the call still work
const floor = LOOKS.top.floor.clone(), shade = C('#000'), dark = C('#000');
const mid = N / 2, star = room?.phones[mid * N + mid - 1], team = room?.phones[mid * N + mid], core = room?.phones.filter((p) => p.core) || [];
let fly = null; if (room) room.star = star; if (room && !still.matches) try { fly = new Flight($('flight')); body.classList.add('fly'); } catch {}
if (!fly) $('flight').remove();

/* ---------- the hundred companies ---------- */
if (room) { let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  core.map((p) => [rnd(), p]).sort((a, b) => a[0] - b[0]).forEach(([, p], i) => { p.rank = i; }); const last = core.find((p) => p.rank === 99); last.rank = star.rank; star.rank = 99; }   // the phone that takes the call is one that never missed one

/* ---------- one call, five ways ---------- */
const STEPS = [
  { say: 'Tidewell Plumbing, this is the automated assistant. How can I help?', crowd: true },
  { say: 'You’re booked for tomorrow, eight to ten in the morning.', trick: 'stamp', ticket: ['Visit booked', 'Tomorrow, 8 to 10 in the morning. Mark Ellis, 14 Grove Street. Kitchen sink leaking.'] },
  { say: 'I’m getting someone for you now.', trick: 'reach', team: ['Rita Gomez', 'Her bathroom flooded after yesterday’s visit. She’s upset and wants to speak to a person.'] },
  { say: 'Hi again, Nora. How can I help?', trick: 'dial', ticket: ['Nora Pike', 'Has called before. Visit on Friday, 10 to noon, for a blocked drain at 3 Bay Lane.'] },
  { say: 'Is the owner around? I have a great loan offer for you.', trick: 'drop', ticket: ['Sales message', 'Brad from Apex Funding wants to offer you a business loan.'] }
];
const bubble = $('bubble'), slots = { star: $('slot'), team: $('slot2'), live: $('slot3') };
let step = -1, timers = [];
const later = (f, ms) => timers.push(setTimeout(f, still.matches ? 0 : ms));
function setStep(i, landed) {                                               // landed: the handset has just flown in, so nothing needs to ring
  if (i === step) return; const before = step; step = i; timers.forEach(clearTimeout); timers = [];
  bubble.classList.remove('on'); slots.star.classList.remove('on'); slots.team.classList.remove('on'); slots.star.classList.remove('hit');
  if (!room) return; for (const p of room.phones) if (p.mode !== 'idle') p.set('idle', Infinity);
  star.trick = team.trick = null; star.wind = 0; if (i < 0) return; const s = STEPS[i], up = landed || before >= 0;
  if (up) star.set('talk'); else { star.mode = 'ring'; star.left = still.matches ? 0 : 0.85; star.talkFor = Infinity; }
  if (s.trick && !still.matches) star.play(tricks[s.trick], room.time);
  later(() => { bubble.textContent = s.say; bubble.classList.add('on'); }, s.trick === 'stamp' ? 1500 : up ? 900 : 1050);
  if (s.crowd) room.phones.forEach((p) => { if (p !== star) later(() => { p.mode = 'ring'; p.left = 0.8; p.talkFor = Infinity; }, 500 + Math.hypot(p.x - star.x, p.z - star.z) * 110); });
  if (s.ticket) later(() => { if (s.trick === 'stamp' && fly) { slots.star.classList.add('hit'); room.thump = 1; } print(slots.star, s.ticket); }, s.trick === 'stamp' ? HITS * 1000 : 1500);
  if (s.team) { team.play(tricks.greet, room.time); later(() => { team.mode = 'ring'; team.left = 3.4; team.talkFor = Infinity; }, 900); later(() => print(slots.team, s.team), 1700); later(() => bubble.classList.remove('on'), 4200); }
}

let told = -1;                                                              // the words of a step stay put while it scrolls away
function tell(i) { if (i !== told) { told = i; document.querySelectorAll('.step').forEach((e, k) => e.classList.toggle('now', k === i)); } }

/* ---------- where the camera goes ---------- */
let W = 0, H = 0, wide = true, stops = [], scene = 'top', fact = -1;
const VIEW = () => {
  const a = W / H, c = (GAP * 10);
  const chart = wide ? Math.max(c / (0.57 * a), 34) : Math.max(c / (0.94 * a), 58);
  return {
    top: { x: 0, y: 1, z: 0, az: 0.62, el: 0.62, h: wide ? 12.5 : 17, sx: 0, sy: 0 },
    missed: { x: 0, y: 0, z: 0, az: 0, el: 0.98, h: chart, sx: wide ? 0.195 : 0, sy: wide ? 0.02 : -0.16 },
    calls: { x: star?.x ?? 0, y: 1.3, z: (star?.z ?? 0) + 0.4, az: 0.34, el: 0.72, h: wide ? 6.9 : 10.5, sx: wide ? 0.17 : -0.18, sy: wide ? 0.02 : -0.16 },
    crowd: { x: star?.x ?? 0, y: 1.3, z: (star?.z ?? 0) + 0.4, az: 0.34, el: 0.72, h: wide ? 10.5 : 14, sx: wide ? 0.17 : -0.13, sy: wide ? 0.02 : -0.16 },
    pair: { x: (star?.x ?? 0) + GAP / 2, y: 1.3, z: (star?.z ?? 0) + 0.4, az: 0.34, el: 0.72, h: wide ? 8.4 : 13.5, sx: wide ? 0.22 : 0, sy: wide ? 0 : -0.17 },
    night: { x: 0, y: 1, z: 0, az: -0.5, el: 0.6, h: wide ? 15 : 17, sx: 0, sy: 0 },
    last: { x: 0, y: 1, z: 0, az: 0.62, el: 0.62, h: wide ? 10 : 12, sx: 0, sy: 0 },
    live: { x: star?.x ?? 0, y: 1.3, z: (star?.z ?? 0) + 0.4, az: 0.34, el: 0.72, h: wide ? 6.9 : H < 720 ? 16.5 : 14, sx: wide ? 0.2 : 0, sy: wide ? 0 : H < 720 ? -0.31 : -0.29 }
  };
};
let views, now, clears = [], lead = null;
function measure() {
  W = innerWidth; H = innerHeight; wide = W > 820 && W / H > 1; views = VIEW();
  const top = (i) => $(i).offsetTop, end = (i) => $(i).offsetTop + $(i).offsetHeight - H, m = top('missed'), c0 = top('calls'), c1 = end('calls'), n = (c1 - c0) / STEPS.length;
  stops = [ { a: 0, b: H * 0.15, v: 'top', s: 'top' }, { a: m - H * 0.1, b: end('missed'), v: 'missed', s: 'missed', act: dive },
    ...STEPS.map((s, i) => ({ a: c0 + n * i + (i ? n * 0.3 : 0), b: c0 + n * (i + 1) - n * 0.02, v: s.crowd ? 'crowd' : s.team ? 'pair' : 'calls', s: 'calls', step: i, act: i ? null : sweep })),
    { a: top('night') - H * 0.05, b: end('night') - H * 0.2, v: 'night', s: 'night', act: fall }, { a: top('last') - H * 0.3, b: 1e9, v: 'last', s: 'last' } ];
  clears = [...document.querySelectorAll('.clear')];
  if (fly) { fly.size($('flight').clientWidth, $('flight').clientHeight, Math.min(devicePixelRatio || 1, sharp)); }
  if (room) { room.size($('room').clientWidth, $('room').clientHeight, Math.min(devicePixelRatio || 1, sharp)); now ??= { ...views.top }; room.look(views.top); room.aim(); const tx = W * (wide ? 0.86 : 0.7), ty = H * (wide ? 0.6 : 0.97); let d = 1e9; for (const p of room.phones) { const o = room.project(p, 0.8), e = Math.hypot(o.x - tx, o.y - ty); if (e < d) { d = e; lead = p; } } room.look(now); room.aim(); }
}
const KEYS = ['x', 'y', 'z', 'az', 'el', 'h', 'sx', 'sy'];
function read(y) {
  if (live.on) return { v: views.live, s: 'live', step: -1 };
  let i = stops.findIndex((s) => y <= s.b); if (i < 0) i = stops.length - 1; const s = stops[i];
  if (y >= s.a || !i) return { v: views[s.v], s: s.s, step: s.step ?? -1, y, i };
  const p = stops[i - 1], t = (y - p.b) / (s.a - p.b), k = ease(t), v = {}, A = views[p.v], B = views[s.v]; for (const q of KEYS) v[q] = A[q] + (B[q] - A[q]) * k;
  const near = t < 0.5 ? p : s; return { v, s: near.s, step: near.step ?? -1, y, i: t < 0.5 ? i - 1 : i, moving: true, to: i, t };
}

/* ---------- which change of screen is playing, and how far through ---------- */
let act = null, at = 0; const eye = {};
function play(r, dt) {                                                     // the scroll sets the goal; the picture follows it and always finishes
  if (!fly || live.on) { if (act) drop(); return null; }
  const moving = r.moving && stops[r.to].act; if (moving && act?.to !== r.to) { if (act) drop(); act = { ...stops[r.to].act, to: r.to }; at = r.t < 0.5 ? 0 : 1; }
  if (!act) return null; const goal = moving ? r.t : r.i >= act.to ? 1 : 0, was = at; at += (goal - at) * (1 - Math.exp(-13 * dt)); if (Math.abs(goal - at) < 0.003) at = goal; if (!moving && at === goal) { drop(); return null; }
  act.crossed = act.fresh === undefined || (was < act.cut) !== (at < act.cut); act.fresh = false; if (act.crossed) for (const p of room.phones) p.ox = p.oy = p.oz = p.roll = 0; const A = stops[act.to - 1], B = stops[act.to], side = at < act.cut ? A : B;
  return { s: side.s, step: side.step ?? -1, y: side === A ? Math.min(r.y, A.b) : Math.max(r.y, B.a), v: act.view(at, views[A.v], views[B.v], { star, W, H }, eye), act: act.cut, moving: true };
}
function drop() { for (const p of room.phones) { p.away = p.keep = false; p.ox = p.oy = p.oz = p.roll = 0; } star.wind = 0; act = null; }

/* ---------- phones step aside for words ---------- */
function makeRoom() {
  const list = []; for (const e of clears) { if (fly && e.closest('section').id !== scene) continue; const r = e.getBoundingClientRect(); if (r.bottom > -40 && r.top < H + 40) list.push(r); }
  const k = room.pxPerUnit(), calm = scene === 'top' || scene === 'last', words = calm ? Math.min(H, ...list.map((q) => q.top)) : 0;   // the first and last screens keep a clear side for the words
  for (const p of room.phones) {
    const o = room.project(p, 0.8), l = o.x - 1.25 * k, r = o.x + 1.2 * k, t = o.y - 1.3 * k, b = o.y + 1.1 * k; p.want = 1; p.low = o.y < 90 + 2.6 * k && o.x > W * 0.8;
    for (const q of list) { if (b + 0.4 * k > q.top && t - 0.4 * k < q.bottom && r + 1.1 * k > q.left && l - 1.1 * k < q.right) p.low = true; if (r > q.left && l < q.right) { if (b > q.top && t < q.bottom) p.want = 0; else if (t >= q.bottom && t - 2.5 * k < q.bottom) p.low = true; } }
    if (scene === 'last' && fly) p.want = 0;                                   // the page ends on one big handset, held out to you
    if (calm && (wide ? l < W * 0.53 : b > words - 8)) p.want = 0;
    if (p.mode === 'idle') p.asked = false; else if (p.low && !p.asked && p.mode === 'talk') p.set('idle', Infinity);   // words arrived: put the handset down
  }
}
let wait = 0.4;
function traffic(dt, rate) {
  wait -= dt; if (wait > 0) return; wait = rate * (0.5 + Math.random());
  const free = room.phones.filter((p) => p.mode === 'idle' && p.want && !p.low && p.show > 0.9 && room.seen(p)); free[Math.random() * free.length | 0]?.start(0.7 + Math.random() * 0.8, 1.8 + Math.random() * 3.4);
}

/* ---------- paper and speech sit on the 3D ---------- */
const o1 = new T.Vector3(), o2 = new T.Vector3(), o3 = new T.Vector3();
function lay(slot, p) {                                                    // a ticket lies on the floor in front of its phone
  const w = slot.offsetWidth * (wide ? 0.95 : 0.9) / room.pxPerUnit(), x = wide ? p.x - w / 2 : Math.max(p.x - w / 2, p.x - 0.8 - (p === team ? 1 : 0)), z = p.z + 0.98, at = (o, a, b) => room.project({ x: a, z: b, big: 1 }, 0, o), css = slot.offsetWidth;
  at(o1, x, z); at(o2, x + w, z); at(o3, x, z + w); const f = (n) => (n / css).toFixed(5);
  slot.style.transformOrigin = '0 0'; slot.style.transform = `matrix(${f(o2.x - o1.x)},${f(o2.y - o1.y)},${f(o3.x - o1.x)},${f(o3.y - o1.y)},${o1.x.toFixed(1)},${o1.y.toFixed(1)})`;
}
function speak() {
  if (!bubble.classList.contains('on')) return; const k = room.pxPerUnit(), g = room.onGlass(star.hand).p, left = !wide && step === 2;   // on a narrow screen the caller's side is the free one
  bubble.classList.toggle('left', left); bubble.style.maxWidth = left ? `${Math.max(110, g.x - 0.62 * k - 14)}px` : '';
  const w = bubble.offsetWidth, h = bubble.offsetHeight, x = left ? g.x - 0.62 * k - w : Math.min(g.x + 0.72 * k, W - w - 14), y = Math.max(76, step === 4 ? g.y - 0.75 * k - h : g.y - 0.35 * k - h * 0.75);
  bubble.style.transform = `translate(${Math.max(14, x).toFixed(1)}px,${y.toFixed(1)}px)`;
}

/* ---------- the layer in front of the words ---------- */
const facts = document.querySelectorAll('.fact'), INK = C('#000'), tones = { pink: C(PINK), yellow: C(YELLOW), blue: C(BLUE) };
function front(r, a, L) {
  bubble.style.visibility = act ? 'hidden' : '';                              // nobody speaks before the handset has landed
  fly.begin(); fly.light(room.cam.quaternion);
  if (act?.draw) act.draw({ words: facts[fact] ? facts[fact].getBoundingClientRect().top : H, t: at, room, fly, lead, star, W, H, views, core, ink: INK, ...tones });
  else if (r.s === 'calls' && step === 1 && room.time - star.born < 1.4) { star.away = true; const g = room.onGlass(star.hand); fly.hand(g.p, g.q, g.s, star.tint); fly.cord(room.jack(star), g.s, INK); }   // in front of the ticket while it stamps
  else if (star.away) star.away = false;
  if (!live.on && !act) { if (r.s === 'night' || (a.top < H && a.top > -H * 0.5)) haul({ top: a.top, room, fly, W, H, wire: L.wire, tone: tones.yellow, time: room.time }); if (a.bottom < H) offer({ low: a.bottom, room, fly, W, H, ink: INK, tone: tones.pink, time: room.time }); }
  fly.end();
}

/* ---------- every frame ---------- */
let last = 0, frames = 0, spent = 0, slow = 0, sharp = 2;
function frame(t) {
  requestAnimationFrame(frame); const real = (t - last) / 1000, dt = Math.min(0.05, real); last = t;
  const y = scrollY; let r = read(y); r = play(r, dt) || r; const L = LOOKS[r.s];
  if (r.s !== scene) { scene = r.s; body.dataset.scene = r.s; if (r.s !== 'missed') fact = -1; if (r.s !== 'calls') setStep(-1); if (room) for (const p of room.phones) if (!(live.on && p === star)) { p.set('idle', Infinity); if (act?.crossed) { p.show = p.tip = 0; p.tint.copy(L.idle); } } wait = 0.25; }
  if (r.s === 'calls') { setStep(r.step, !!act); if (act) star.show = 1; } if (!live.on) tell(r.s === 'calls' ? r.step : r.s === 'top' || r.s === 'missed' ? 0 : STEPS.length - 1);
  const second = r.s === 'missed' && r.y > $('missed').offsetTop + H * 1.15 ? 1 : 0;
  document.querySelectorAll('.fact').forEach((e, i) => e.classList.toggle('now', i === second));
  if (!room) { body.style.backgroundColor = '#' + L.floor.getHexString(); return; }
  if (r.s === 'missed' && fact !== second) { fact = second; for (const p of core) { const mode = p.rank < (second ? 79 : 91) ? (second ? 'dead' : 'ring') : 'idle'; second ? p.soon(mode, still.matches ? 0 : (p.x / GAP + 5) * 0.075 + Math.random() * 0.05) : p.set(mode, Infinity); } }

  const k = still.matches ? 1 : 1 - Math.exp(-11 * dt); for (const q of KEYS) now[q] = act ? r.v[q] : now[q] + (r.v[q] - now[q]) * k;
  floor.lerp(L.floor, still.matches || act ? 1 : 1 - Math.exp(-12 * dt)); const hex = '#' + floor.getHexString(); if (body.dataset.floor !== hex) { body.dataset.floor = hex; body.style.backgroundColor = hex; }
  shade.copy(floor).lerp(L.shade || dark, L.shade ? 0.9 : 0.2); room.u.uShade.value.copy(shade); room.u.uWire.value.lerp(L.wire, act ? 1 : k);
  room.look(now); room.aim();
  if (act) { if (lead) lead.keep = r.s === 'top'; star.keep = r.s === 'calls' || r.s === 'missed'; if (r.s === 'top' && lead.mode !== 'talk') lead.set('talk'); }
  if (r.s === 'missed') { if (r.moving && !act) makeRoom(); for (const p of room.phones) p.want = p.core && (!r.moving || (act ? (act.want?.(p, at) ?? true) : p.want)) ? 1 : 0; }
  else if (r.s === 'calls') { const s = STEPS[r.step]; for (const p of room.phones) p.want = p === star || (s?.team && p === team) || (s?.crowd && (p.col + p.row) % 2 === 1 && (wide ? room.project(p, 0.8).x > W * 0.5 : room.project(p, 0.8).y < H * 0.52)) ? 1 : 0; }
  else if (r.s === 'live') for (const p of room.phones) p.want = p === star || (p === team && live.team) ? 1 : 0;
  else { makeRoom(); if (act?.want && r.s === 'night') for (const p of room.phones) { if (!act.want(p, at, Math.hypot(p.x, p.z) / 24)) p.want = 0; } if (!still.matches && !(act && r.s === 'night')) traffic(dt, r.s === 'last' ? 0.16 : r.s === 'night' ? 0.3 : 0.26); }
  if (live.on) { star.live = true; star.voice += (live.level() - star.voice) * Math.min(1, 14 * dt); if (star.mode !== live.phone) star.set(live.phone); const w = live.team || 'idle'; if (team.mode !== w) team.set(w); } else star.live = false;
  for (const p of room.phones) p.to.copy(L[p.mode]);
  room.thump = (room.thump || 0) * Math.exp(-9 * dt); if (room.thump > 0.01) { now.y += room.thump * 0.16; room.look(now); room.aim(); now.y -= room.thump * 0.16; }
  room.step(dt); const a = $('more').getBoundingClientRect(); if (fly) front(r, a, L); if (live.on || a.top > 0 || a.bottom < H) room.draw();
  if (r.s === 'calls') { speak(); lay(slots.star, star); lay(slots.team, team); } if (live.on) lay(slots.live, star);
  if (real < 0.2 && t > 4000) { spent += real; if (++frames === 120) { slow = spent / 120 > 1 / 40 ? slow + 1 : 0; if (slow > 2 && sharp > 1) { sharp = sharp > 1.5 ? 1.5 : 1; slow = 0; measure(); } frames = spent = 0; } }   // a slow machine gets a softer picture, not a jerky one
}
document.querySelector('.menu nav').addEventListener('click', (e) => { e.currentTarget.parentElement.open = false; });
/* the setup picture plays once when it comes into view: a question, an answer, and the form filling in */
if (!still.matches && 'IntersectionObserver' in window) { const d = $('demo-setup'), it = [...d.querySelectorAll('li'), ...d.querySelectorAll('.new')], order = [0, 1, 4, 2, 3, 5]; order.forEach((k, i) => { it[k].style.transitionDelay = `${0.15 + i * 0.55}s`; }); d.classList.add('wait'); new IntersectionObserver((e, o) => { if (e[0].isIntersecting) { d.classList.remove('wait'); o.disconnect(); } }, { threshold: 0.6 }).observe(d); }
measure(); addEventListener('resize', measure); document.fonts?.ready.then(measure); addEventListener('load', measure);
if (room) {
  const cv = $('room'), open = () => !live.on && ['top', 'night', 'last'].includes(scene);
  cv.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; const p = open() && room.at(e.clientX, e.clientY); cv.style.cursor = p ? 'pointer' : ''; if (p && !p.low) p.start(0.6, 1.8 + Math.random() * 1.5); });
  cv.addEventListener('click', (e) => { const p = open() && room.at(e.clientX, e.clientY); if (p) { p.start(0.6, 2.4); p.asked = true; } });
}
requestAnimationFrame((t) => { last = t; frame(t); });
if (location.hostname === '127.0.0.1') window.off = { room, fly, get act() { return act && [act.to, at]; }, stops: () => stops, read, live, get now() { return now; }, get scene() { return scene; }, fps: () => spent ? frames / spent : 0 };
