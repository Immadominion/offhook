// How one screen becomes the next. The scroll drives each of these forwards and backwards.
// `cut` is the moment the picture is fully covered, so the room behind can change without being seen.
import * as T from 'three';
import { GAP, DIAL_EL, clamp, ease, hole } from './room.js';

const V = T.Vector3, Q = T.Quaternion, turn = (x, y, z) => new Q().setFromEuler(new T.Euler(x, y, z)), lerp = (a, b, t) => a + (b - a) * t;
export const seg = (t, a, b, f = ease) => f(clamp((t - a) / (b - a)));
export const out = (x) => 1 - (1 - clamp(x)) ** 4, into = (x) => clamp(x) ** 3, flat = (x) => clamp(x);
const mix = (a, b, w, o) => { o.p.lerpVectors(a.p, b.p, w); o.q.slerpQuaternions(a.q, b.q, w); o.s = a.s * (b.s / a.s) ** w; return o; };
const from = { p: new V(), q: new Q(), s: 1 }, to = { p: new V(), q: new Q(), s: 1 }, now = { p: new V(), q: new Q(), s: 1 }, v = new V(), v2 = new V(), spin = new Q(), tint = new T.Color(), Z = new V(0, 0, 1);

/* ---------- 1. Into the mouthpiece. Its hundred holes are the hundred companies. ---------- */
const FACING = turn(-Math.PI / 2, 0, 0), CAP = new V(0.78, -0.42, 0);
const out1 = (p) => 0.75 + 0.17 * Math.hypot(p.x, p.z) / 20;                             // when each phone climbs out of its hole
export const dive = {
  cut: 0.7,
  view: (t, A, B) => (t < 0.7 ? A : B),
  draw({ t, room, fly, lead, W, H, views, ink, pink, core }) {
    const m = views.missed, k1 = H / m.h, cx = W * (0.5 + m.sx), cy = H * (0.5 + m.sy), R = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)) + 24, spread = seg(t, 0.46, 0.84);
    if (t < 0.7) {
      room.onGlass(lead.hand, from); lead.away = true;
      const w = clamp(t / 0.7) ** 1.9, s = from.s * (R / 0.27 / from.s) ** w, a = seg(t, 0.02, 0.4), c = seg(t, 0.05, 0.6);
      now.q.slerpQuaternions(from.q, FACING, a); now.q.premultiply(spin.setFromAxisAngle(Z, (1 - a) * a * 5));
      v.copy(CAP).multiplyScalar(s).applyQuaternion(now.q);                              // where the mouthpiece sits, from the middle of the handset
      const x0 = from.p.x + v.x * (1 - c), y0 = from.p.y - v.y * (1 - c), x = lerp(x0, cx, c), y = lerp(y0, cy, c) - Math.sin(Math.PI * c) * H * 0.16;
      now.p.set(lerp(from.p.x, x - v.x, seg(t, 0, 0.12)), lerp(from.p.y, y + v.y, seg(t, 0, 0.12)), 0); now.s = s;
      fly.hand(now.p, now.q, s, lead.tint); room.jack(lead, v2); if (t < 0.62) fly.cord(v2, Math.min(s, from.s * 2.4), ink, 8);
    } else { now.q.copy(FACING); now.s = R / 0.27; now.p.set(cx, cy, 0); }
    const grow = seg(t, 0.05, 0.22), r = 0.27 * now.s * grow, q = spin.copy(now.q).multiply(turn(Math.PI / 2, 0, 0)), capX = (p) => { v.copy(p).multiplyScalar(now.s).applyQuaternion(now.q); return v; };
    let px = cx, py = cy; if (t < 0.7) { capX(CAP); px = now.p.x + v.x; py = now.p.y - v.y; fly.dot(px, py, r + 3 + r * 0.02, ink, q); fly.dot(px, py, r, pink, q); }
    for (const p of core) {                                                              // the holes
      v.set((p.x / GAP) / 9 * 1.24 * 0.27 * grow, 0, -(p.z / GAP) / 9 * 1.24 * 0.27 * grow).multiplyScalar(now.s).applyQuaternion(now.q);
      const X = W * (0.5 + m.sx) + (p.x - m.x) * k1, Y = H * (0.5 + m.sy) + (p.z - m.z) * Math.sin(m.el) * k1 - 0.55 * Math.cos(m.el) * k1;
      const small = 1 - seg(t, out1(p), out1(p) + 0.07), dot = lerp(0.036 * 0.27 * now.s * grow, 0.95 * k1, spread) * small; if (dot > 0.3) fly.dot(lerp(px + v.x, X, spread), lerp(py - v.y, Y, spread), dot, ink, t < 0.7 ? q : null);
    }
  },
  want: (p, t) => t > out1(p)
};

/* ---------- 2. The scoop. A giant handset clears the board and leaves the next colour behind it. ---------- */
const ACROSS = turn(0.1, 0.42, -Math.PI / 2), UPWARD = turn(0.42, 0.1, Math.PI), swift = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
export const sweep = {
  cut: 0.72,
  view: (t, A, B) => (t < 0.72 ? A : B),
  draw({ t, room, fly, star, W, H, views, ink, yellow, blue, core, words }) {
    const wide = W > 820 && W > H, S = wide ? 0.64 * H : 0.6 * W, SCOOP = wide ? ACROSS : UPWARD, start = wide ? W + 0.55 * S : H + 0.65 * S, stop = -0.6 * S; star.away = true;
    const w = seg(t, 0.22, 0.72, swift), a = lerp(start, stop, w), m = views.missed, k = H / m.h, sink = Math.sin(m.el) * k;
    if (t < 0.72) for (const p of core) {                                               // the phones are shovelled ahead of it, and on a tall screen ahead of the words too
      const r = (p.seed * 7.31) % 1, r2 = (p.seed * 3.77) % 1, edge = wide ? (a - 0.3 * S - W * (0.5 + m.sx)) / k + m.x : (Math.min(a - 0.36 * S, words - 1.3 * k) - H * (0.5 + m.sy)) / sink + m.z;
      const push = Math.max(0, (wide ? p.x : p.z) - (edge - r * 2.6 * w)); if (wide) p.ox = -push; else p.oz = -push; p.oy = Math.min(2.4, push * 0.4) * r2 * w; p.roll = push * 0.42 * (0.5 + r) * (wide ? 1 : r2 - 0.5);
    }
    if (t < 0.24) {
      const u = seg(t, 0, 0.24); room.onGlass(star.hand, from); if (wide) to.p.set(start, H / 2, 0); else to.p.set(W / 2, start, 0); to.q.copy(SCOOP); to.s = S; mix(from, to, u, now); now.p.y -= Math.sin(Math.PI * u) * H * (wide ? 0.2 : 0.06);
      now.q.premultiply(spin.setFromAxisAngle(Z, Math.sin(Math.PI * u) * 1.4)); room.jack(star, v2); fly.hand(now.p, now.q, now.s, tint.copy(star.tint).lerp(yellow, seg(t, 0, 0.08))); fly.cord(v2, Math.min(now.s, from.s * 3), ink, 8);
    } else if (t < 0.72) {
      if (wide) { now.p.set(a, H / 2, 0); fly.cover(a + 0.18 * S, -2, blue); } else { now.p.set(W / 2, a, 0); fly.cover(-2, a - 0.02 * S, blue); }
      fly.hand(now.p, SCOOP, S, yellow);
    } else {
      const u = seg(t, 0.72, 1); room.onGlass(star.hand, to); from.p.set(to.p.x - (wide ? W * 0.16 : 0), -0.75 * S, 0); from.q.copy(SCOOP); from.s = S * 0.8; mix(from, to, u, now); fly.hand(now.p, now.q, now.s, yellow); if (u > 0.5) { room.jack(star, v2); fly.cord(v2, to.s, ink, (1 - u) * 20); }
    }
  }
};

/* ---------- 3. Through a finger hole in the dial, into the dark. ---------- */
const HOLE = 4, WIND = -1.35;
export const fall = {
  cut: 0.66,
  view(t, A, B, { star, W, H }, o) {
    if (t >= 0.66) { const w = seg(t, 0.66, 1, out); for (const k in B) o[k] = B[k]; o.h = lerp(B.h * 0.5, B.h, w); return o; }
    const h1 = 0.148 / Math.hypot(W / H, 1), w = seg(t, 0.04, 0.66, (x) => x * x * (3 - 2 * x)), h = A.h * (h1 / A.h) ** w, c = clamp(1 - (h - h1) / (A.h - h1)), a = seg(t, 0, 0.4); hole(HOLE, WIND, v);
    o.x = lerp(A.x, star.x + v.x, c); o.y = lerp(A.y, v.y, c); o.z = lerp(A.z, star.z + v.z, c); o.sx = lerp(A.sx, 0, c); o.sy = lerp(A.sy, 0, c); o.az = lerp(A.az, 0, a); o.el = lerp(A.el, DIAL_EL, a); o.h = h; return o;
  },
  draw({ t, star }) { star.wind = t < 0.66 ? WIND * seg(t, 0, 0.45) : 0; },
  want: (p, t, d) => t > 0.68 + 0.24 * d
};

/* ---------- 4. The sheet of questions, hauled up on the cord. ---------- */
const HOOK = turn(0.2, 0.3, 0);
export function haul({ top, room, fly, W, H, wire, tone, time }) {
  if (top > H * 1.4 || top < -H * 0.4) return; const wide = W > 820 && W > H, s = wide ? Math.min(0.19 * W, 0.4 * H) : 0.3 * W, u = clamp((H * 1.4 - top) / (H * 0.4));
  const y = top > H ? lerp(-0.7 * s, H - 0.32 * s, ease(u)) : top - 0.32 * s, x = W * (wide ? 0.72 : 0.6);
  now.q.copy(HOOK).premultiply(spin.setFromAxisAngle(Z, top > H ? Math.sin(u * 9) * 0.12 * (1 - u) : 0)); now.p.set(x, y, 0); fly.light(room.cam.quaternion); fly.hand(now.p, now.q, s, tone); fly.cord(v2.set(x - s * 0.5, -s * 0.9, 0), s * 0.8, wire, clamp(y / H) * 12);
}

/* ---------- 5. Handed to you. ---------- */
export function offer({ low, room, fly, W, H, ink, tone, time, calm }) {
  if (low > H * 0.96) return; const wide = W > 820 && W > H, w = calm ? 1 : seg(low, H * 0.96, H * 0.12, out), s = wide ? Math.min(0.3 * H, 0.2 * W) : Math.min(0.17 * H, 0.34 * W), t = calm ? 0 : time;
  const x = lerp(W + 1.4 * s, W * (wide ? 0.75 : 0.62), w), y = Math.max(lerp(H * 0.95, H * (wide ? 0.44 : 0.2), w), low + s * 1.15) + Math.sin(t * 1.5) * s * 0.05;
  now.q.copy(turn(-1.02 + Math.sin(t * 1.1) * 0.05, -0.42, 0.5 + (1 - w) * 1.6)).premultiply(spin.setFromAxisAngle(Z, Math.sin(t * 9) * 0.035 * Math.max(0, Math.sin(t * 1.3))));
  now.p.set(x, y, 0); fly.hand(now.p, now.q, s, tone); fly.cord(v2.set(W + s * 0.6, H * (wide ? 1.02 : 0.3), 0), s * 0.8, ink, 8);
}

/* ---------- what the handset does during a call ---------- */
const base = new V(), baseQ = new Q(), P = (x, y, z) => new V(x, y, z);
const UP = P(-0.1, 4.3, 1.7), HIT = P(0, 0.48, 2.05), DOWNWARD = turn(0, 0.3, 0), OVER = P(1.55, 3.25, 0.35), LAID = P(2.15, 0.42, 1.1), BACK = turn(Math.PI, 0.45, 0);
const hold = (hp, hq) => { base.copy(hp); baseQ.copy(hq); };
export const tricks = {
  stamp(t, hp, hq) { if (t > 1.5) return; hold(hp, hq); const a = seg(t, 0, 0.36, out), b = seg(t, 0.38, 0.5, into), c = seg(t, 0.74, 1.4); hp.lerp(UP, a).lerp(HIT, b).lerp(base, c); hq.slerp(DOWNWARD, seg(t, 0, 0.3)).slerp(baseQ, c); },
  reach(t, hp, hq) { const w = seg(t, 0.25, 1.05); hp.lerp(OVER, w); hp.y += Math.sin(Math.PI * w) * 1.3; hq.premultiply(spin.setFromAxisAngle(Z, -Math.PI * 2 * w)); },
  dial(t, hp, hq, p) { p.wind = t < 0.85 ? -4.3 * seg(t, 0.05, 0.8) : -4.3 * (1 - seg(t, 0.9, 1.75, flat)); },
  drop(t, hp, hq) { const w = seg(t, 0.1, 0.7); hp.lerp(LAID, w); hp.y += Math.sin(Math.PI * w) * 0.9; hq.slerp(BACK, w); if (t > 0.7) hp.y += Math.abs(Math.sin(t * 13)) * 0.05; },
  greet(t, hp, hq) { hq.premultiply(spin.setFromAxisAngle(Z, Math.PI)); }                 // the other phone's handset turns to face the first
};
export const HITS = 0.5;
