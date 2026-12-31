// The room: rows of phones that ring, pick themselves up, talk, and hang up.
// Every shape is a flat cut-out with thickness and a black edge, drawn here. No model files.
import * as T from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const N = 14, CORE = 10, GAP = 3.1;                          // the middle 10 by 10 is also the chart: one phone, one company in a hundred
const MAX = N * N, V = T.Vector3, Q = T.Quaternion, E = T.Euler;
const INK = 1, WHITE = 2, PINK = 3, MAIN = 0;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ease = (x) => { x = clamp(x); return x < 0.5 ? 8 * x ** 4 : 1 - (-2 * x + 2) ** 4 / 2; };

/* ---------- shapes ---------- */
export function rounded(pts, r) {                                            // a polygon with its corners rounded off
  const s = new T.Shape(), n = pts.length;
  pts.forEach((p, i) => {
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], rr = p[2] ?? r;
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), k = Math.min(rr, la / 2, lb / 2);
    const x1 = p[0] + (a[0] - p[0]) / la * k, y1 = p[1] + (a[1] - p[1]) / la * k, x2 = p[0] + (b[0] - p[0]) / lb * k, y2 = p[1] + (b[1] - p[1]) / lb * k;
    i ? s.lineTo(x1, y1) : s.moveTo(x1, y1); s.quadraticCurveTo(p[0], p[1], x2, y2);
  });
  s.closePath(); return s;
}
const disc = (r) => new T.Shape().absarc(0, 0, r, 0, Math.PI * 2);
export function slab(shape, depth, tone, { edge = 0.022, curve = 6, side = tone } = {}) {   // thickness, plus a black line where the face turns
  const g = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: edge > 0, bevelSize: edge, bevelThickness: edge, bevelOffset: -edge, bevelSegments: 1, curveSegments: curve }).toNonIndexed();
  g.deleteAttribute('uv'); g.computeVertexNormals();
  const nz = g.attributes.normal, tones = new Float32Array(nz.count);
  for (let i = 0; i < nz.count; i++) { const z = Math.abs(nz.getZ(i)); tones[i] = z > 0.97 ? tone : z < 0.12 ? side : INK; }
  g.setAttribute('tone', new T.BufferAttribute(tones, 1)); g.translate(0, 0, -depth / 2);
  return g;
}
export const put = (g, p, q) => g.applyMatrix4(new T.Matrix4().compose(new V(...p), q ?? new Q(), new V(1, 1, 1)));
const turn = (x, y, z) => new Q().setFromEuler(new E(x, y, z));

const LEAN = Math.atan2(0.9, 0.72), FACE = turn(-(Math.PI / 2 - LEAN), 0, 0), DIAL = new V(0, 0.655, 0.475);   // the dial lies on the sloping front
export const DIAL_EL = LEAN;
function dial(n = 9) {                                                // n: how smooth the circles are
  const parts = [put(slab(disc(0.54), 0.1, WHITE, { curve: n * 2 }), [0, 0, 0.06])];
  for (let i = 0; i < 10; i++) { const a = -0.55 + i * 0.533; parts.push(put(slab(disc(0.083), 0.05, INK, { edge: 0, curve: Math.round(n * 1.4) }), [Math.cos(a) * 0.375, Math.sin(a) * 0.375, 0.13])); }
  parts.push(put(slab(disc(0.2), 0.06, PINK, { curve: Math.round(n * 1.2), edge: 0.018 }), [0, 0, 0.14])); return parts;
}
export function hole(i, spin, out = new V()) { const a = -0.55 + i * 0.533 + spin; return out.set(Math.cos(a) * 0.375, Math.sin(a) * 0.375, 0.18).applyQuaternion(FACE).add(DIAL); }   // where a finger hole is, from the foot of its phone
export function phoneBase(n = 9) {
  const side = [[-0.78, 0, 0.12], [0.92, 0, 0.1], [0.92, 0.3, 0.16], [0.02, 1.02, 0.3], [-0.78, 1.02, 0.2]];
  const body = put(slab(rounded(side, 0.1), 1.62, MAIN, { edge: 0.028 }), [0, 0, 0], turn(0, -Math.PI / 2, 0));
  const parts = [body, ...dial(n).map((g) => put(g, DIAL.toArray(), FACE))];
  for (const x of [-0.4, 0.4]) parts.push(put(slab(rounded([[-0.13, 0], [0.13, 0], [0.13, 0.42], [-0.13, 0.42]], 0.05), 0.3, MAIN, { edge: 0.02, curve: 3 }), [x, 0.98, -0.36]));
  return parts;
}
export function phoneHandset(n = 6, edge = 0.028) {                    // n: how smooth the corners are
  const s = rounded([[-1.06, -0.3, 0.06], [-1.06, 0.2, 0.34], [-0.62, 0.4, 0.3], [0.62, 0.4, 0.3], [1.06, 0.2, 0.34], [1.06, -0.3, 0.06], [0.5, -0.3, 0.06], [0.46, 0.06, 0.16], [-0.46, 0.06, 0.16], [-0.5, -0.3, 0.06]], 0.1);
  const cap = (x) => put(slab(disc(0.3), 0.1, WHITE, { curve: n * 2, edge: edge * 0.67 }), [x, -0.36, 0], turn(Math.PI / 2, 0, 0));
  return [slab(s, 0.46, MAIN, { edge, curve: n }), cap(-0.78), cap(0.78)];
}
export function hull(parts) {                                                 // the same shape with soft normals, pushed out to make the outline
  return mergeGeometries(parts.map((p) => { const g = p.clone(); g.deleteAttribute('normal'); g.deleteAttribute('tone'); const m = mergeVertices(g, 1e-3); m.computeVertexNormals(); return m.toNonIndexed(); }));
}
export function marks() {                                                     // the three short lines each side that say "ringing"
  const list = [];
  for (const [fat, tone] of [[0.13, 0], [0.09, 1]]) for (const s of [-1, 1]) for (const [a, r, l] of [[0.3, 1.32, 0.4], [0.72, 1.36, 0.56], [1.14, 1.32, 0.4]]) {
    const g = new T.ShapeGeometry(rounded([[r - fat, -fat], [r + l + fat, -fat], [r + l + fat, fat], [r - fat, fat]], fat), 5).toNonIndexed(); g.deleteAttribute('uv'); g.rotateZ(a); if (s < 0) g.scale(-1, 1, 1);
    g.setAttribute('tone', new T.BufferAttribute(new Float32Array(g.attributes.position.count).fill(tone), 1)); list.push(g);
  }
  return mergeGeometries(list);
}
export function coil(L = 120) {
  const R = 4, t = [], idx = [];
  for (let i = 0; i <= L; i++) for (let j = 0; j < R; j++) t.push(i / L, j / R * Math.PI * 2, 0);
  for (let i = 0; i < L; i++) for (let j = 0; j < R; j++) { const a = i * R + j, b = i * R + (j + 1) % R; idx.push(a, b, a + R, b, b + R, a + R); }
  const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(t, 3)); g.setIndex(idx); return g;
}

/* ---------- drawing ---------- */
export const LIGHT = new V(-0.45, 1, 0.42).normalize();
export const paint = (u) => new T.ShaderMaterial({ uniforms: u, side: T.DoubleSide, vertexShader: `
  attribute float tone; attribute vec3 tint; varying vec3 vN; varying float vT; varying vec3 vC;
  void main(){ vT=tone; vC=tint; vN=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.); }`, fragmentShader: `
  uniform vec3 uPink,uLight; varying vec3 vN; varying float vT; varying vec3 vC;
  void main(){ vec3 c = vT<.5 ? vC : vT<1.5 ? vec3(0.) : vT<2.5 ? vec3(1.) : uPink; float d=dot(normalize(vN),uLight);
    float k = d>.62 ? 1. : d>.12 ? .72 : 0.; if(vT>1.5) k = mix(1.,k,.6); vec3 deep = c*mix(vec3(1.),c,.62)*.8; gl_FragColor=vec4(mix(deep,c,k),1.);
    #include <colorspace_fragment>
  }` });
export const outline = (u) => new T.ShaderMaterial({ uniforms: u, side: T.BackSide, vertexShader: `
  uniform vec2 uPx; uniform float uLine; void main(){ vec4 p=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.); vec3 n=normalize((viewMatrix*vec4(mat3(instanceMatrix)*normal,0.)).xyz);
    p.xy+=normalize(n.xy+1e-5)*uPx*uLine*p.w; gl_Position=p; }`, fragmentShader: `void main(){ gl_FragColor=vec4(0.,0.,0.,1.); }` });
const shade = (u) => new T.ShaderMaterial({ uniforms: u, side: T.DoubleSide, depthWrite: false, vertexShader: `
  uniform vec3 uLight; void main(){ vec4 p=instanceMatrix*vec4(position,1.); p.xyz-=uLight*(p.y/uLight.y); p.y=0.; gl_Position=projectionMatrix*viewMatrix*p; }`, fragmentShader: `
  uniform vec3 uShade; void main(){ gl_FragColor=vec4(uShade,1.);
    #include <colorspace_fragment>
  }` });
export const wire = (u) => new T.ShaderMaterial({ uniforms: u, side: T.DoubleSide, vertexShader: `
  attribute vec3 a; attribute vec3 b; attribute vec2 k; const float P=6.2831853;
  vec3 bez(float t){ vec3 d=b-a; float s=k.x; vec3 c1=a+vec3(-.75,-.12,.25)*s, c2=b+vec3(-.35,-.95,.1)*s; float m=1.-t; return m*m*m*a+3.*m*m*t*c1+3.*m*t*t*c2+t*t*t*b; }
  void main(){ float t=position.x, e=smoothstep(0.,.1,t)*smoothstep(1.,.9,t); vec3 c=bez(t), g=normalize(bez(min(t+.01,1.))-bez(max(t-.01,0.))+1e-5);
    vec3 n=normalize(cross(g,vec3(.31,.2,.93))), m=cross(g,n); float h=t*P*(15.+k.y); vec3 r=cos(h)*n+sin(h)*m; float s=k.x;
    vec3 p=c+r*.085*e*s+(cos(position.y)*r+sin(position.y)*g)*.034*s; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`, fragmentShader: `
  uniform vec3 uWire; void main(){ gl_FragColor=vec4(uWire,1.);
    #include <colorspace_fragment>
  }` });

/* ---------- where the handset can be ---------- */
const REST = { p: new V(0, 1.44, -0.36), q: turn(0, 0, 0) };
const TALK = { p: new V(0, 3.05, 0), q: new Q() };
const DROP = { p: new V(-0.1, 0.27, 1.5), q: turn(-Math.PI / 2, 0, 0.35) };
const GONE = 9e3;                                                       // out of sight
export const JACK = new V(-0.86, 0.22, 0.2), MOUTH = new V(-0.98, 0.05, 0);

class Phone {
  constructor(i) {
    this.i = i; this.col = i % N; this.row = Math.floor(i / N);
    this.x = (this.col - (N - 1) / 2) * GAP; this.z = (this.row - (N - 1) / 2) * GAP;
    const m = (N - CORE) / 2; this.core = this.col >= m && this.col < N - m && this.row >= m && this.row < N - m;
    this.show = 0; this.want = 1; this.lift = 0; this.drop = 0; this.ring = 0; this.big = 1; this.yaw = 0;
    this.mode = 'idle'; this.left = Math.random() * 6; this.seed = Math.random() * 99; this.tint = new T.Color('#fff'); this.to = new T.Color('#fff'); this.voice = 0;
    this.hp = REST.p.clone(); this.hq = new Q(); this.hand = new T.Matrix4(); this.foot = new T.Matrix4();
    this.ox = this.oy = this.oz = this.roll = this.tip = this.wind = 0; this.away = this.keep = false; this.trick = null; this.born = 0; this.due = null;   // pushed, lifted, rolled, toppled; dial turned; handset flown off
  }
  start(ring = 1.3, talk = 3.4) { if (this.mode !== 'idle') return; this.mode = 'ring'; this.left = ring; this.talkFor = talk; return true; }
  soon(mode, wait) { this.due = { mode, wait }; }
  play(trick, now) { this.trick = trick; this.born = now; }
  set(mode, left = Infinity) { this.due = null; if (this.mode !== mode || left !== Infinity) { this.mode = mode; this.left = left; } }
}

export class Room {
  constructor(canvas, { calm = false } = {}) {
    this.calm = calm;
    this.gl = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.gl.setClearColor(0, 0); this.scene = new T.Scene(); this.cam = new T.OrthographicCamera(-1, 1, 1, -1, -120, 160);
    this.u = { uPx: { value: new T.Vector2() }, uLine: { value: 2.6 }, uLight: { value: LIGHT }, uPink: { value: new T.Color('#ff9cc6') }, uShade: { value: new T.Color('#e6b800') }, uWire: { value: new T.Color('#000') } };
    this.phones = Array.from({ length: MAX }, (_, i) => new Phone(i));
    const base = phoneBase(), hand = phoneHandset(), inst = (n) => new T.InstancedBufferAttribute(new Float32Array(MAX * n), n).setUsage(T.DynamicDrawUsage);
    this.tints = inst(3); this.iBase = inst(16); this.iHand = inst(16); this.iMark = inst(16);
    const mesh = (geo, mat, m, order) => { const o = new T.InstancedMesh(geo, mat, MAX); o.instanceMatrix = m; o.frustumCulled = false; o.renderOrder = order; this.scene.add(o); return o; };
    const pb = mergeGeometries(base), ph = mergeGeometries(hand); pb.setAttribute('tint', this.tints); ph.setAttribute('tint', this.tints);
    const plain = (g) => { const m = g.clone(); m.deleteAttribute('normal'); m.deleteAttribute('tone'); return m; };
    const P = paint(this.u), O = outline(this.u), S = shade(this.u);
    this.meshes = [mesh(plain(base[0]), S, this.iBase, -2), mesh(plain(hand[0]), S, this.iHand, -2), mesh(pb, P, this.iBase, 0), mesh(ph, P, this.iHand, 0), mesh(hull([base[0], base[1], ...base.slice(-2)]), O, this.iBase, 1), mesh(hull(hand), O, this.iHand, 1)];
    this.marks = mesh(marks(), new T.ShaderMaterial({ uniforms: this.u, side: T.DoubleSide, depthTest: false, depthWrite: false, vertexShader: 'attribute float tone; varying float vT; void main(){vT=tone;gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);}', fragmentShader: 'varying float vT; void main(){gl_FragColor=vec4(vec3(step(.5,vT)),1.);}' }), this.iMark, 9);
    // the phone the story follows is its own model: finer, and its dial can turn
    const fine = dial(36), solid = [base[0], ...base.slice(-2)], tint = this.starTint = new T.InstancedBufferAttribute(new Float32Array(3), 3), own = (g, mat, order) => { g.setAttribute('tint', tint); const o = new T.InstancedMesh(g, mat, 1); o.frustumCulled = false; o.renderOrder = order; o.count = 0; this.scene.add(o); return o; };
    this.body = [own(plain(base[0]), S, -2), own(mergeGeometries(solid), P, 0), own(hull(solid), O, 1)]; this.dial = [own(mergeGeometries(fine), P, 0), own(hull([fine[0]]), O, 1)]; this.face = new T.Matrix4().compose(DIAL, FACE, new V(1, 1, 1));
    this.wa = inst(3); this.wb = inst(3); this.wk = inst(2); const cg = coil(); cg.setAttribute('a', this.wa); cg.setAttribute('b', this.wb); cg.setAttribute('k', this.wk);
    this.wires = new T.Mesh(cg, wire(this.u)); this.wires.frustumCulled = false; this.scene.add(this.wires);
    this.view = { x: 0, y: 0, z: 0, az: 0.6, el: 0.6, h: 12, sx: 0, sy: 0 }; this.time = 0; this.hung = () => {};
  }
  size(w, h, dpr) { this.w = w; this.h = h; this.gl.setPixelRatio(dpr); this.gl.setSize(w, h, false); this.u.uPx.value.set(2 / w, 2 / h); }
  look(v) { Object.assign(this.view, v); }
  aim() {
    const v = this.view, c = this.cam, a = this.w / this.h, hh = v.h / 2, hw = hh * a;
    c.left = -hw - v.sx * hw * 2; c.right = hw - v.sx * hw * 2; c.top = hh + v.sy * hh * 2; c.bottom = -hh + v.sy * hh * 2;
    c.position.set(v.x + Math.sin(v.az) * Math.cos(v.el) * 40, v.y + Math.sin(v.el) * 40, v.z + Math.cos(v.az) * Math.cos(v.el) * 40);
    c.up.set(0, 1, 0); c.lookAt(v.x, v.y, v.z); c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
  project(p, y = 1.2, out = this._o ??= new V()) { out.set(p.x, y * p.big, p.z).project(this.cam); out.x = (out.x + 1) / 2 * this.w; out.y = (1 - out.y) / 2 * this.h; return out; }
  // The same handset, measured on the glass: pixels from the top left, turned the way the camera sees it.
  onGlass(m, out = { p: new V(), q: new Q(), s: 1 }) { const c = this.cam, k = this.pxPerUnit(), z = this._gs ??= new V(); m.decompose(out.p, out.q, z); out.p.applyMatrix4(c.matrixWorldInverse); out.p.set((out.p.x - c.left) * k, (c.top - out.p.y) * k, 0); out.q.premultiply((this._gq ??= new Q()).copy(c.quaternion).invert()); out.s = z.x * k; return out; }
  jack(p, out = new V()) { const c = this.cam, k = this.pxPerUnit(); out.copy(JACK).applyMatrix4(p.foot).applyMatrix4(c.matrixWorldInverse); return out.set((out.x - c.left) * k, (c.top - out.y) * k, 0); }
  pxPerUnit() { return this.h / this.view.h; }
  seen(p) { const o = this.project(p), k = this.pxPerUnit() * p.big; return o.x > -2.6 * k && o.x < this.w + 2.6 * k && o.y > -2.4 * k && o.y < this.h + 4.6 * k; }
  at(x, y) { let best, d = this.pxPerUnit() * 1.25; for (const p of this.phones) { if (p.show < 0.6) continue; const o = this.project(p, 0.9), k = Math.hypot(o.x - x, o.y - y); if (k < d) { d = k; best = p; } } return best; }

  step(dt) {
    const t = this.time += dt, near = (v, to, k) => v + (to - v) * (1 - Math.exp(-k * dt));
    let n = 0, m = 0; for (const o of [...this.body, ...this.dial]) o.count = 0; const M = this._m ??= new T.Matrix4(), A = this._a ??= new T.Matrix4(), pos = this._p ??= new V(), sc = this._s ??= new V(), q = this._q ??= new Q(), e = this._e ??= new E(), one = this._1 ??= new V(1, 1, 1);
    this.u.uLine.value = clamp(0.7 + this.pxPerUnit() * 0.013, 0.95, 2.6);
    TALK.q.setFromEuler(e.set(-this.view.el * 0.75, this.view.az, 1.22, 'YXZ')); e.order = 'XYZ';
    for (const p of this.phones) {
      if (p.due && (p.due.wait -= dt) <= 0) p.set(p.due.mode); p.left -= dt;
      if (p.left <= 0) { if (p.mode === 'ring') p.set('talk', p.talkFor); else if (p.mode === 'talk') { p.set('idle', 2 + Math.random() * 7); this.hung(p); } else p.left = Infinity; }
      const ringing = p.mode === 'ring', talking = p.mode === 'talk', dead = p.mode === 'dead';
      p.show = near(p.show, p.want, p.want ? 9 : 14); p.lift = near(p.lift, talking ? 1 : 0, talking ? 10 : 15); p.drop = near(p.drop, dead ? 1 : 0, 9); p.ring = near(p.ring, ringing ? 1 : 0, 30); p.tip = near(p.tip, dead ? 1 : 0, dead ? 7 + p.tip * 14 : 12); p.tint.lerp(p.to, 1 - Math.exp(-18 * dt));
      if (!p.keep && (p.show < 0.012 || !this.seen(p))) continue;
      const s = p.show * p.big, calm = this.calm, shake = calm ? 0 : p.ring * (Math.sin(t * 6.4 + p.seed) > -0.35 ? 1 : 0.15);
      pos.set(p.x + Math.sin(t * 71 + p.seed) * 0.035 * shake, Math.abs(Math.sin(t * 53 + p.seed)) * 0.07 * shake, p.z);
      const fall = p.tip * 1.5, edge = 0.8 * s; pos.x += p.ox; pos.y += p.oy; pos.z += p.oz;
      e.set(0, p.yaw, Math.sin(t * 64 + p.seed) * 0.05 * shake + p.roll); q.setFromEuler(e); sc.setScalar(s); M.compose(pos, q, sc); p.foot.copy(M);
      if (fall > 0.004) { e.z = -fall; q.setFromEuler(e); pos.x += edge - edge * Math.cos(fall); pos.y += edge * Math.sin(fall); A.compose(pos, q, sc); A.toArray(this.iBase.array, n * 16); } else M.toArray(this.iBase.array, n * 16);
      const talkWave = calm ? 0 : p.lift * (p.live ? p.voice : Math.max(0, Math.sin(t * 1.7 + p.seed)) * 0.9 + 0.1);
      p.hp.copy(REST.p).lerp(TALK.p, p.lift).lerp(DROP.p, p.drop); p.hq.copy(REST.q).slerp(TALK.q, p.lift).slerp(DROP.q, p.drop);
      p.hp.y += Math.sin(t * 2.1 + p.seed) * 0.07 * p.lift * (calm ? 0 : 1) + Math.abs(Math.sin(t * 49 + p.seed)) * 0.16 * shake; p.hp.x += Math.sin(p.lift * Math.PI) * 0.15;
      e.set(0, Math.sin(t * 1.3 + p.seed) * 0.12 * p.lift, Math.sin(t * 12.5 + p.seed) * 0.13 * talkWave + Math.sin(t * 58 + p.seed) * 0.09 * shake); p.hq.multiply(q.setFromEuler(e)); p.trick?.(t - p.born, p.hp, p.hq, p);
      A.compose(p.hp, p.hq, one).premultiply(M); p.hand.copy(A); if (p.away) A.makeTranslation(GONE, 0, 0); A.toArray(this.iHand.array, n * 16); p.tint.toArray(this.tints.array, n * 3);
      (p.away ? pos.set(GONE, 0, 0) : pos.copy(JACK).applyMatrix4(M)).toArray(this.wa.array, n * 3); pos.copy(MOUTH).applyMatrix4(A).toArray(this.wb.array, n * 3); this.wk.array[n * 2] = s;
      if (p === this.star) {
        const b = this._b ??= new T.Matrix4(); b.fromArray(this.iBase.array, n * 16); A.makeTranslation(GONE, 0, 0).toArray(this.iBase.array, n * 16); p.tint.toArray(this.starTint.array); this.starTint.needsUpdate = true;
        for (const o of this.body) { o.setMatrixAt(0, b); o.instanceMatrix.needsUpdate = true; o.count = 1; }
        b.multiply(this.face).multiply(A.makeRotationZ(p.wind)); for (const o of this.dial) { o.setMatrixAt(0, b); o.instanceMatrix.needsUpdate = true; o.count = 1; }
      }
      n++;
      if (p.ring > 0.4 && !calm && Math.sin(t * 34 + p.seed) > -0.2) { pos.set(p.x, 1.05 * s, p.z); sc.setScalar(s * (0.96 + 0.08 * Math.sin(t * 34))); M.compose(pos, this.cam.quaternion, sc); M.toArray(this.iMark.array, m * 16); m++; }
    }
    for (const o of this.meshes) o.count = n; this.marks.count = m; this.wires.geometry.instanceCount = n;
    for (const a of [this.iBase, this.iHand, this.iMark, this.tints, this.wa, this.wb, this.wk]) a.needsUpdate = true;
  }
  draw() { this.gl.render(this.scene, this.cam); }
}
