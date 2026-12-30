// The layer in front of the words: one handset that has left its phone, its cord, and what it carries across the screen.
// Everything here is in pixels, measured from the top left.
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { phoneHandset, hull, coil, paint, outline, wire, LIGHT, MOUTH, clamp } from './room.js';

const V = T.Vector3, Q = T.Quaternion;
export class Flight {
  constructor(canvas) {
    this.gl = new T.WebGLRenderer({ canvas, antialias: true, alpha: true }); this.gl.setClearColor(0, 0);
    this.scene = new T.Scene(); this.cam = new T.OrthographicCamera(0, 1, 1, 0, -9000, 9000);
    this.u = { uPx: { value: new T.Vector2() }, uLine: { value: 3 }, uLight: { value: LIGHT.clone() }, uPink: { value: new T.Color('#ff9cc6') }, uWire: { value: new T.Color('#000') } };
    const parts = phoneHandset(20, 0.012), g = mergeGeometries(parts), one = (geo, mat, order) => { const o = new T.InstancedMesh(geo, mat, 1); o.frustumCulled = false; o.renderOrder = order; this.scene.add(o); return o; };
    this.tint = new T.InstancedBufferAttribute(new Float32Array(3), 3); g.setAttribute('tint', this.tint);
    this.hands = [one(g, paint(this.u), 2), one(hull(parts), outline(this.u), 3)];
    const c = coil(420), at = (n) => new T.InstancedBufferAttribute(new Float32Array(n), n); this.a = at(3); this.b = at(3); this.k = at(2); c.setAttribute('a', this.a); c.setAttribute('b', this.b); c.setAttribute('k', this.k); c.instanceCount = 1;
    this.line = new T.Mesh(c, wire(this.u)); Object.assign(this.line.material, { depthTest: false, depthWrite: false }); this.line.frustumCulled = false; this.line.renderOrder = 1; this.scene.add(this.line);
    this.dots = new T.InstancedMesh(new T.CircleGeometry(1, 56), new T.MeshBasicMaterial({ depthTest: false, depthWrite: false, side: T.DoubleSide }), 104); this.dots.frustumCulled = false; this.dots.renderOrder = 6; this.scene.add(this.dots);
    this.sheet = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ depthTest: false, depthWrite: false })); this.sheet.renderOrder = -5; this.sheet.frustumCulled = false; this.scene.add(this.sheet);
    this.busy = false; this.begin();
  }
  size(w, h, dpr) { this.w = w; this.h = h; this.gl.setPixelRatio(dpr); this.gl.setSize(w, h, false); Object.assign(this.cam, { right: w, top: h }); this.cam.updateProjectionMatrix(); this.u.uPx.value.set(2 / w, 2 / h); }
  begin() { for (const o of this.hands) o.visible = false; this.line.visible = this.sheet.visible = false; this.n = 0; this.any = false; }
  light(q) { this.u.uLight.value.copy(LIGHT).applyQuaternion((this._q ??= new Q()).copy(q).invert()); }
  hand(p, q, s, color) {
    const m = this._m ??= new T.Matrix4(), v = this._v ??= new V(), z = this._z ??= new V(); m.compose(v.set(p.x, this.h - p.y, 0), q, z.setScalar(s)); this.at = (this.at ??= new T.Matrix4()).copy(m);
    for (const o of this.hands) { o.setMatrixAt(0, m); o.instanceMatrix.needsUpdate = true; o.visible = true; }
    color.toArray(this.tint.array); this.tint.needsUpdate = true; this.u.uLine.value = clamp(0.7 + s * 0.013, 0.95, 2.6) + clamp((s - 150) * 0.005, 0, 2); this.any = true;
  }
  cord(from, s, color, turns = 0) { const v = this._v; v.set(from.x, this.h - from.y, 0).toArray(this.a.array); v.copy(MOUTH).applyMatrix4(this.at).toArray(this.b.array); this.k.array[0] = s; this.k.array[1] = turns; for (const a of [this.a, this.b, this.k]) a.needsUpdate = true; this.u.uWire.value.copy(color); this.line.visible = this.any = true; }
  dot(x, y, r, color, q) { const m = this._m ??= new T.Matrix4(); m.compose((this._v ??= new V()).set(x, this.h - y, 0), q || (this._0 ??= new Q()), (this._z ??= new V()).setScalar(r)); this.dots.setMatrixAt(this.n, m); this.dots.setColorAt(this.n, color); this.n++; this.any = true; }
  cover(x0, y0, color) { const w = Math.max(1, this.w + 4 - x0), h = Math.max(1, this.h + 4 - y0); this.sheet.scale.set(w, h, 1); this.sheet.position.set(x0 + w / 2, this.h - y0 - h / 2, 0); this.sheet.material.color.copy(color); this.sheet.visible = this.any = true; }
  end() { if (!this.any && !this.busy) return; this.busy = this.any; this.dots.count = this.n; this.dots.instanceMatrix.needsUpdate = true; if (this.dots.instanceColor) this.dots.instanceColor.needsUpdate = true; this.gl.render(this.scene, this.cam); }
}
