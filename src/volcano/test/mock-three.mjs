// Minimal THREE stand-in covering exactly the API surface runtime.mjs uses.
// Purpose: lifecycle/logic tests in Node. It does not render or compile GLSL.
export const REVISION = 'mock';
export const RedFormat = 1028, UnsignedByteType = 1009, LinearFilter = 1006, ClampToEdgeWrapping = 1001;
export const DynamicDrawUsage = 35048, AdditiveBlending = 2;
export const stats = { geometriesDisposed: 0, materialsDisposed: 0, texturesDisposed: 0, live: new Set() };

export class Vector2 { constructor(x = 0, y = 0) { this.x = x; this.y = y; } }
export class Vector4 { constructor(x = 0, y = 0, z = 0, w = 0) { Object.assign(this, { x, y, z, w }); } }
export class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  copy(v) { return this.set(v.x, v.y, v.z); }
  clone() { return new Vector3(this.x, this.y, this.z); }
  fromBufferAttribute(a, i) { return this.set(a.getX(i), a.getY(i), a.getZ(i)); }
  applyMatrix4(m) {
    const e = m.elements, { x, y, z } = this, w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
    return this.set((e[0] * x + e[4] * y + e[8] * z + e[12]) * w, (e[1] * x + e[5] * y + e[9] * z + e[13]) * w, (e[2] * x + e[6] * y + e[10] * z + e[14]) * w);
  }
}
export class Color {
  constructor(r = 1, g, b) {
    if (typeof r === 'string') { const n = parseInt(r.slice(1), 16); const s = c => { c /= 255; return c < 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; this.r = s(n >> 16 & 255); this.g = s(n >> 8 & 255); this.b = s(n & 255); }
    else if (g === undefined) { this.r = this.g = this.b = r; } else { this.r = r; this.g = g; this.b = b; }
  }
  multiplyScalar(s) { this.r *= s; this.g *= s; this.b *= s; return this; }
  clone() { return new Color(this.r, this.g, this.b); }
}
export class Matrix4 {
  constructor() { this.elements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }
  copy(m) { this.elements = m.elements.slice(); return this; }
  clone() { return new Matrix4().copy(this); }
  multiplyMatrices(a, b) {
    const ae = a.elements, be = b.elements, te = new Array(16);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      let s = 0; for (let k = 0; k < 4; k++) s += ae[k * 4 + r] * be[c * 4 + k]; te[c * 4 + r] = s;
    }
    this.elements = te; return this;
  }
  compose(p, q, s) {
    const { x, y, z, w } = q, x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
    this.elements = [(1 - (yy + zz)) * s.x, (xy + wz) * s.x, (xz - wy) * s.x, 0, (xy - wz) * s.y, (1 - (xx + zz)) * s.y, (yz + wx) * s.y, 0,
      (xz + wy) * s.z, (yz - wx) * s.z, (1 - (xx + yy)) * s.z, 0, p.x, p.y, p.z, 1];
    return this;
  }
  invert() {
    const m = this.elements, inv = new Array(16);
    inv[0] = m[5] * m[10] * m[15] - m[5] * m[11] * m[14] - m[9] * m[6] * m[15] + m[9] * m[7] * m[14] + m[13] * m[6] * m[11] - m[13] * m[7] * m[10];
    inv[4] = -m[4] * m[10] * m[15] + m[4] * m[11] * m[14] + m[8] * m[6] * m[15] - m[8] * m[7] * m[14] - m[12] * m[6] * m[11] + m[12] * m[7] * m[10];
    inv[8] = m[4] * m[9] * m[15] - m[4] * m[11] * m[13] - m[8] * m[5] * m[15] + m[8] * m[7] * m[13] + m[12] * m[5] * m[11] - m[12] * m[7] * m[9];
    inv[12] = -m[4] * m[9] * m[14] + m[4] * m[10] * m[13] + m[8] * m[5] * m[14] - m[8] * m[6] * m[13] - m[12] * m[5] * m[10] + m[12] * m[6] * m[9];
    inv[1] = -m[1] * m[10] * m[15] + m[1] * m[11] * m[14] + m[9] * m[2] * m[15] - m[9] * m[3] * m[14] - m[13] * m[2] * m[11] + m[13] * m[3] * m[10];
    inv[5] = m[0] * m[10] * m[15] - m[0] * m[11] * m[14] - m[8] * m[2] * m[15] + m[8] * m[3] * m[14] + m[12] * m[2] * m[11] - m[12] * m[3] * m[10];
    inv[9] = -m[0] * m[9] * m[15] + m[0] * m[11] * m[13] + m[8] * m[1] * m[15] - m[8] * m[3] * m[13] - m[12] * m[1] * m[11] + m[12] * m[3] * m[9];
    inv[13] = m[0] * m[9] * m[14] - m[0] * m[10] * m[13] - m[8] * m[1] * m[14] + m[8] * m[2] * m[13] + m[12] * m[1] * m[10] - m[12] * m[2] * m[9];
    inv[2] = m[1] * m[6] * m[15] - m[1] * m[7] * m[14] - m[5] * m[2] * m[15] + m[5] * m[3] * m[14] + m[13] * m[2] * m[7] - m[13] * m[3] * m[6];
    inv[6] = -m[0] * m[6] * m[15] + m[0] * m[7] * m[14] + m[4] * m[2] * m[15] - m[4] * m[3] * m[14] - m[12] * m[2] * m[7] + m[12] * m[3] * m[6];
    inv[10] = m[0] * m[5] * m[15] - m[0] * m[7] * m[13] - m[4] * m[1] * m[15] + m[4] * m[3] * m[13] + m[12] * m[1] * m[7] - m[12] * m[3] * m[5];
    inv[14] = -m[0] * m[5] * m[14] + m[0] * m[6] * m[13] + m[4] * m[1] * m[14] - m[4] * m[2] * m[13] - m[12] * m[1] * m[6] + m[12] * m[2] * m[5];
    inv[3] = -m[1] * m[6] * m[11] + m[1] * m[7] * m[10] + m[5] * m[2] * m[11] - m[5] * m[3] * m[10] - m[9] * m[2] * m[7] + m[9] * m[3] * m[6];
    inv[7] = m[0] * m[6] * m[11] - m[0] * m[7] * m[10] - m[4] * m[2] * m[11] + m[4] * m[3] * m[10] + m[8] * m[2] * m[7] - m[8] * m[3] * m[6];
    inv[11] = -m[0] * m[5] * m[11] + m[0] * m[7] * m[9] + m[4] * m[1] * m[11] - m[4] * m[3] * m[9] - m[8] * m[1] * m[7] + m[8] * m[3] * m[5];
    inv[15] = m[0] * m[5] * m[10] - m[0] * m[6] * m[9] - m[4] * m[1] * m[10] + m[4] * m[2] * m[9] + m[8] * m[1] * m[6] - m[8] * m[2] * m[5];
    const det = m[0] * inv[0] + m[1] * inv[4] + m[2] * inv[8] + m[3] * inv[12];
    this.elements = inv.map(x => x / det); return this;
  }
}
export class Box3 {
  constructor(min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity)) { this.min = min; this.max = max; }
  clone() { return new Box3(this.min.clone(), this.max.clone()); }
  expandByPoint(p) { this.min.set(Math.min(this.min.x, p.x), Math.min(this.min.y, p.y), Math.min(this.min.z, p.z)); this.max.set(Math.max(this.max.x, p.x), Math.max(this.max.y, p.y), Math.max(this.max.z, p.z)); return this; }
  expandByScalar(s) { this.min.set(this.min.x - s, this.min.y - s, this.min.z - s); this.max.set(this.max.x + s, this.max.y + s, this.max.z + s); return this; }
  applyMatrix4(m) {
    const pts = []; for (const x of [this.min.x, this.max.x]) for (const y of [this.min.y, this.max.y]) for (const z of [this.min.z, this.max.z]) pts.push(new Vector3(x, y, z).applyMatrix4(m));
    this.min = new Vector3(Infinity, Infinity, Infinity); this.max = new Vector3(-Infinity, -Infinity, -Infinity); pts.forEach(p => this.expandByPoint(p)); return this;
  }
}
export class Sphere { constructor(center = new Vector3(), radius = -1) { this.center = center; this.radius = radius; } }

const track = o => { stats.live.add(o); return o; };
export class BufferAttribute {
  constructor(array, itemSize, normalized = false) { this.array = array; this.itemSize = itemSize; this.normalized = normalized; this.needsUpdate = false; this.usage = 0; }
  get count() { return this.array.length / this.itemSize; }
  getX(i) { return this._n(this.array[i * this.itemSize]); }
  getY(i) { return this._n(this.array[i * this.itemSize + 1]); }
  getZ(i) { return this._n(this.array[i * this.itemSize + 2]); }
  _n(v) { if (!this.normalized) return v; if (this.array instanceof Uint16Array) return v / 65535; if (this.array instanceof Uint8Array) return v / 255; return v; }
  setUsage(u) { this.usage = u; return this; }
}
export class Float32BufferAttribute extends BufferAttribute { constructor(a, s, n) { super(new Float32Array(a), s, n); } }
export class BufferGeometry {
  constructor() { this.attributes = {}; this.index = null; this.boundingBox = null; this.boundingSphere = null; track(this); }
  setAttribute(n, a) { this.attributes[n] = a; return this; }
  getAttribute(n) { return this.attributes[n]; }
  setIndex(a) { this.index = a; return this; }
  computeBoundingBox() { const b = new Box3(), v = new Vector3(), p = this.attributes.position; for (let i = 0; i < p.count; i++) b.expandByPoint(v.fromBufferAttribute(p, i)); this.boundingBox = b; }
  computeBoundingSphere() { this.computeBoundingBox(); const b = this.boundingBox; const c = new Vector3((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2); this.boundingSphere = new Sphere(c, Math.hypot(b.max.x - c.x, b.max.y - c.y, b.max.z - c.z)); }
  dispose() { stats.geometriesDisposed++; stats.live.delete(this); }
}
class Material {
  constructor(p = {}) { this.name = ''; Object.assign(this, p); this.isMaterial = true; track(this); }
  clone() { const m = new this.constructor(); for (const k of Object.keys(this)) if (k !== 'onBeforeCompile' && k !== 'customProgramCacheKey') m[k] = this[k]; return m; }
  dispose() { stats.materialsDisposed++; stats.live.delete(this); }
}
export class MeshStandardMaterial extends Material {}
export class ShaderMaterial extends Material {}
export class PointsMaterial extends Material {}
export class DataTexture { constructor(data, w, h, f, t) { Object.assign(this, { image: { data, width: w, height: h }, format: f, type: t }); track(this); } dispose() { stats.texturesDisposed++; stats.live.delete(this); } }
export class FogExp2 { constructor(color, density) { this.color = color; this.density = density; this.isFogExp2 = true; } }

export class Object3D {
  constructor() { this.name = ''; this.children = []; this.parent = null; this.visible = true; this.position = new Vector3(); this.quaternion = { x: 0, y: 0, z: 0, w: 1 }; this.scale = new Vector3(1, 1, 1); this.matrix = new Matrix4(); this.matrixWorld = new Matrix4(); }
  add(...objs) { for (const o of objs) { if (o.parent) o.parent.remove(o); o.parent = this; this.children.push(o); } return this; }
  remove(...objs) { for (const o of objs) { const i = this.children.indexOf(o); if (i >= 0) { this.children.splice(i, 1); o.parent = null; } } return this; }
  traverse(f) { f(this); for (const c of this.children.slice()) c.traverse(f); }
  getObjectByName(n) { if (this.name === n) return this; for (const c of this.children) { const r = c.getObjectByName(n); if (r) return r; } return undefined; }
  updateMatrixWorld() { this.matrix.compose(this.position, this.quaternion, this.scale); if (this.parent) this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix); else this.matrixWorld.copy(this.matrix); for (const c of this.children) c.updateMatrixWorld(); }
}
export class Group extends Object3D {}
export class Scene extends Object3D { constructor() { super(); this.fog = null; } }
export class Mesh extends Object3D { constructor(g, m) { super(); this.geometry = g; this.material = m; this.isMesh = true; } }
export class Points extends Object3D { constructor(g, m) { super(); this.geometry = g; this.material = m; this.isPoints = true; } }

export class AnimationMixer {
  constructor(root) { this.root = root; this.actions = []; this.time = 0; }
  clipAction(clip) { const a = { clip, playing: false, timeScale: 1, play() { this.playing = true; return this; }, stop() { this.playing = false; }, setEffectiveTimeScale(s) { this.timeScale = s; return this; } }; this.actions.push(a); return a; }
  update(dt) { this.time += dt; }
  stopAllAction() { this.actions.forEach(a => a.stop()); }
  uncacheClip() {} uncacheRoot() { this.actions = []; }
}
export const MathUtils = { clamp: (v, a, b) => Math.max(a, Math.min(b, v)) };
export const ShaderChunk = { fog_pars_vertex: '', fog_vertex: '', fog_pars_fragment: '#ifdef USE_FOG\n\tuniform vec3 fogColor;\n\tvarying float fogDepth;\n#endif', tonemapping_fragment: '', colorspace_fragment: '' };
export const ShaderLib = { standard: {
  vertexShader: '#include <common>\nvoid main(){\n#include <beginnormal_vertex>\n#include <begin_vertex>\n}',
  fragmentShader: '#include <common>\nvoid main(){\n#include <color_fragment>\n#include <emissivemap_fragment>\n}' } };
export const UniformsLib = { fog: { fogDensity: { value: 0.00025 }, fogNear: { value: 1 }, fogFar: { value: 2000 }, fogColor: { value: new Color(0xffffff) } } };
export const UniformsUtils = { clone(u) { const o = {}; for (const k in u) o[k] = { value: u[k].value && u[k].value.clone ? u[k].value.clone() : u[k].value }; return o; } };
