// Builds a scene graph from a GLB the way three's GLTFLoader does (the parts runtime.mjs depends on):
// sanitized node names, multi-primitive meshes -> Group of Mesh, one Material per glTF material index,
// COLOR_n (n>0) kept as lowercase 'color_n' attributes, clips with "<node>.<property>" track names.
import { readFileSync } from 'node:fs';

const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const ATTR = { POSITION: 'position', NORMAL: 'normal', TANGENT: 'tangent', TEXCOORD_0: 'uv', TEXCOORD_1: 'uv1', COLOR_0: 'color' };
const PATH = { translation: 'position', rotation: 'quaternion', scale: 'scale' };
export const sanitize = n => (n || '').replace(/\s/g, '_').replace(/[[\]\.:\/]/g, '');

export function loadGLB(THREE, path) {
  const buf = readFileSync(path);
  let off = 12, json, bin;
  while (off < buf.length) {
    const len = buf.readUInt32LE(off), type = buf.readUInt32LE(off + 4);
    const chunk = buf.subarray(off + 8, off + 8 + len);
    if (type === 0x4E4F534A) json = JSON.parse(chunk.toString('utf8')); else bin = chunk;
    off += 8 + len;
  }
  const ab = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength);
  const acc = i => {
    const a = json.accessors[i], bv = json.bufferViews[a.bufferView], T = COMP[a.componentType], n = N[a.type];
    const start = (bv.byteOffset || 0) + (a.byteOffset || 0);
    if (bv.byteStride && bv.byteStride !== T.BYTES_PER_ELEMENT * n) throw new Error('strided accessor unsupported in test loader');
    return { array: new T(ab.slice(start, start + a.count * n * T.BYTES_PER_ELEMENT)), itemSize: n, normalized: !!a.normalized };
  };
  const materials = (json.materials || []).map(m => {
    const mat = new THREE.MeshStandardMaterial({ name: m.name });
    const ef = m.emissiveFactor || [0, 0, 0], es = m.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1;
    mat.emissive = new THREE.Color(ef[0], ef[1], ef[2]); mat.emissiveIntensity = es;
    return mat;
  });
  const meshCache = json.meshes.map(md => md.primitives.map(p => {
    const g = new THREE.BufferGeometry();
    for (const [k, i] of Object.entries(p.attributes)) {
      const a = acc(i); g.setAttribute(ATTR[k] || k.toLowerCase(), new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
    }
    if (p.indices !== undefined) { const a = acc(p.indices); g.setIndex(new THREE.BufferAttribute(a.array, 1)); }
    let mat = materials[p.material];
    if ('COLOR_0' in p.attributes) { mat = mat.clone(); mat.vertexColors = true; }
    return { g, mat };
  }));
  const nodes = json.nodes.map(nd => {
    let o;
    if (nd.mesh !== undefined) {
      const prims = meshCache[nd.mesh];
      if (prims.length === 1) o = new THREE.Mesh(prims[0].g, prims[0].mat);
      else { o = new THREE.Group(); prims.forEach((p, i) => { const m = new THREE.Mesh(p.g, p.mat); m.name = `${sanitize(json.meshes[nd.mesh].name)}_${i}`; o.add(m); }); }
    } else o = new THREE.Group();
    o.name = sanitize(nd.name);
    if (nd.translation) o.position.set(...nd.translation);
    if (nd.rotation) { const [x, y, z, w] = nd.rotation; o.quaternion = { x, y, z, w }; }
    if (nd.scale) o.scale.set(...nd.scale);
    return o;
  });
  json.nodes.forEach((nd, i) => (nd.children || []).forEach(c => nodes[i].add(nodes[c])));
  const scene = new THREE.Group();
  for (const i of json.scenes[json.scene || 0].nodes) scene.add(nodes[i]);
  const animations = (json.animations || []).map(a => ({
    name: a.name,
    tracks: a.channels.map(ch => ({ name: `${nodes[ch.target.node].name}.${PATH[ch.target.path] || ch.target.path}` })),
  }));
  return { scene, animations, json };
}
