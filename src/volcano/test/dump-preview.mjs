// Runs the adapter on the real GLB (mock THREE) and dumps geometry, shader sources and
// per-frame simulation state for the WebGL preview/compile harness.
import * as THREE from './mock-three.mjs';
import { loadGLB } from './load-glb.mjs';
import { attachVolcano, DEFAULTS } from '../runtime.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { MINI_STANDARD } from './mini-standard.mjs';

const [, , GLB, OUT] = process.argv;
mkdirSync(OUT, { recursive: true });
const gltf = loadGLB(THREE, GLB);
const scene = new THREE.Scene();
const v = attachVolcano(THREE, scene, gltf);
gltf.scene.updateMatrixWorld();

const chunks = []; let offset = 0;
const blob = arr => { const f = Float32Array.from(arr); chunks.push(Buffer.from(f.buffer)); const o = offset; offset += f.byteLength; return { offset: o, length: f.length }; };
const blobU8 = arr => { const pad = (4 - (arr.length % 4)) % 4; const b = Buffer.concat([Buffer.from(arr), Buffer.alloc(pad)]); chunks.push(b); const o = offset; offset += b.length; return { offset: o, length: arr.length, u8: true }; };

function flatten(mesh, names) {
  const g = mesh.geometry, idx = g.index, m = mesh.matrixWorld.elements;
  const count = idx ? idx.count : g.attributes.position.count;
  const out = Object.fromEntries(names.map(n => [n, []]));
  for (let k = 0; k < count; k++) {
    const i = idx ? idx.getX(k) : k;
    for (const n of names) {
      const a = g.attributes[n];
      if (!a) continue;
      if (n === 'position') {
        const x = a.getX(i), y = a.getY(i), z = a.getZ(i);
        out[n].push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]);
      } else if (n === 'normal') {
        const x = a.getX(i), y = a.getY(i), z = a.getZ(i);
        const nx = m[0] * x + m[4] * y + m[8] * z, ny = m[1] * x + m[5] * y + m[9] * z, nz = m[2] * x + m[6] * y + m[10] * z, l = Math.hypot(nx, ny, nz) || 1;
        out[n].push(nx / l, ny / l, nz / l);
      } else for (let c = 0; c < a.itemSize; c++) out[n].push(a._n(a.array[i * a.itemSize + c]));
    }
  }
  return out;
}
const packMesh = (mesh, names, sizes) => { const f = flatten(mesh, names); const r = { count: f.position.length / 3, attrs: {} }; names.forEach((n, i) => { if (f[n].length) r.attrs[n] = { ...blob(f[n]), size: sizes[i] }; }); return r; };

const rock = []; v.controls.Rock.traverse(o => o.isMesh && rock.push(packMesh(o, ['position', 'normal', 'color', 'color_2', 'color_4'], [3, 3, 3, 4, 4])));
const fountain = []; v.controls.Fountain.traverse(o => o.isMesh && fountain.push(packMesh(o, ['position', 'normal'], [3, 3])));
const magmaMesh = v.controls.Surface.getObjectByName('Magma_underlayer');
const capMesh = v.controls.Surface.getObjectByName('Surface_crust_caps');
const sideMesh = v.controls.Surface.getObjectByName('Surface_crust_sides');
const magma = packMesh(magmaMesh, ['position'], [3]);
const caps = packMesh(capMesh, ['position', 'normal', 'plate'], [3, 3, 4]);
const sides = packMesh(sideMesh, ['position', 'plate', 'sideHeight'], [3, 4, 1]);

// Run the adapter's own onBeforeCompile on a small standard-like shader with the same hooks.
function patched(material) {
  const shader = { vertexShader: MINI_STANDARD.vertex, fragmentShader: MINI_STANDARD.fragment, uniforms: {} };
  material.onBeforeCompile(shader);
  return { vertexShader: shader.vertexShader, fragmentShader: shader.fragmentShader, uniformNames: Object.keys(shader.uniforms) };
}
const rockMaterial = v.controls.Rock.children[0].material;

// Simulation: 10 s at 30 fps. Eruption ramps 0 -> 1 -> 0 (a complete cycle); crosses t = 5.958 s,
// the longest baked-loop boundary of the old tracks.
const FPS = 30, SECONDS = 10, frames = FPS * SECONDS;
const plateFrames = [], emberPos = [], emberCol = [], emissive = [];
for (let k = 0; k < 90; k++) v.update(1 / FPS); // warm the ember pool
for (let f = 0; f < frames; f++) {
  const t = f / FPS;
  v.setEruption(Math.max(0, Math.sin(Math.PI * t / SECONDS)) ** 2);
  v.update(1 / FPS);
  plateFrames.push(...v.uniforms.plateState.value);
  const ep = scene.getObjectByName('Ember_pool').geometry;
  emberPos.push(...ep.attributes.position.array); emberCol.push(...ep.attributes.color.array);
  emissive.push(v.uniforms.emissiveStrength.value);
}
const d = v.diagnostics;
const meta = {
  rock, fountain, magma, caps, sides,
  plateCount: d.activePlates, emberCapacity: d.pool.capacity,
  frames, fps: FPS,
  plateFrames: blob(plateFrames), emberPos: blob(emberPos), emberCol: blob(emberCol), emissive: blob(emissive),
  field: { ...blobU8(v.uniforms.contactField.value.image.data), width: d.terrain.width, height: d.terrain.height },
  uniforms: {
    fieldRect: v.uniforms.fieldRect.value, contactMaxDistance: v.uniforms.contactMaxDistance.value,
    contactWidth: v.uniforms.contactWidth.value, contactStrength: v.uniforms.contactStrength.value,
    emissiveFogScale: v.uniforms.emissiveFogScale.value, lavaTop: d.lavaTop,
    fogColor: scene.fog.color, fogDensity: scene.fog.density,
  },
  shaders: {
    magma: { vertexShader: magmaMesh.material.vertexShader, fragmentShader: magmaMesh.material.fragmentShader },
    sides: { vertexShader: sideMesh.material.vertexShader, fragmentShader: sideMesh.material.fragmentShader },
    caps: patched(capMesh.material),
    rock: patched(rockMaterial),
  },
  opt: DEFAULTS,
  materialParams: {
    caps: { color: capMesh.material._baseColor || [0.07, 0.049, 0.037], roughness: 0.96 },
    rockSide: { sideStrength: sideMesh.material.uniforms.sideStrength.value },
  },
};
writeFileSync(`${OUT}/preview.bin`, Buffer.concat(chunks));
writeFileSync(`${OUT}/preview.json`, JSON.stringify(meta));
console.log('frames', frames, 'bytes', offset, 'rock meshes', rock.length, 'caps tris', caps.count / 3, 'sides tris', sides.count / 3);
v.dispose();
