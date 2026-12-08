import * as THREE from './mock-three.mjs';
import { loadGLB } from './load-glb.mjs';
import { attachVolcano } from '../runtime.mjs';
import { sampleGrid } from '../volcano-core.mjs';
import { writeFileSync } from 'node:fs';

const GLB = process.argv[2];
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };

function drawables(root) {
  let n = 0;
  const walk = (o, vis) => { vis = vis && o.visible; if (vis && (o.isMesh || o.isPoints)) n++; o.children.forEach(c => walk(c, vis)); };
  walk(root, true); return n;
}
function snapshot(root) {
  const s = new Map(); root.traverse(o => s.set(o, { visible: o.visible, material: o.material, parent: o.parent })); return s;
}

const gltf = loadGLB(THREE, GLB);
const scene = new THREE.Scene();
const levelFog = new THREE.FogExp2(new THREE.Color(0.5, 0.5, 0.6), 0.001);
scene.fog = levelFog;
gltf.scene.updateMatrixWorld();
const before = snapshot(gltf.scene);
const drawBefore = drawables(gltf.scene);

// ---------- failure path must not mutate the scene
{
  const broken = { scene: new THREE.Group(), animations: [] };
  let threw = false;
  try { attachVolcano(THREE, scene, broken); } catch { threw = true; }
  check('missing controls throws before touching the scene', threw && scene.children.length === 0 && scene.fog === levelFog);
}

// ---------- attach
const t0 = performance.now();
const v = attachVolcano(THREE, scene, gltf);
const attachMs = performance.now() - t0;
const d = v.diagnostics;
console.log('diagnostics', JSON.stringify({ ...d, motion: undefined, pool: undefined, graph: undefined, activePlatesRef: undefined, terrain: undefined, contactDist: undefined }, null, 0));
check('attach time (Node, desktop CPU)', attachMs < 2000, `${attachMs.toFixed(0)} ms`);
const drawAfter = drawables(gltf.scene);
check('draw calls reduced', drawAfter < drawBefore, `${drawBefore} -> ${drawAfter}`);
check('named controls preserved', ['Rock', 'Fountain', 'Ember', 'Surface'].every(n => gltf.scene.getObjectByName(n)));
check('fog replaced with volcano FogExp2', scene.fog !== levelFog && Math.abs(scene.fog.density - 0.009) < 1e-9);
check('only Fountain clips play', d.fountainActions === 7, `${d.fountainActions} actions`);
check('rock AO and ash channels found', d.rockChannels.ao === 'color_2.r' && d.rockChannels.ash === 'color_4.g');
check('every visible plate built as a fan (border distance available)', d.fanFallbacks === 0, `${d.fanFallbacks} fallbacks`);

// cap winding: every triangle faces +Y
{
  const caps = gltf.scene.getObjectByName('Surface_crust_caps').geometry.getAttribute('position').array;
  let bad = 0;
  for (let i = 0; i < caps.length; i += 9) {
    const ax = caps[i + 3] - caps[i], az = caps[i + 5] - caps[i + 2], bx = caps[i + 6] - caps[i], bz = caps[i + 8] - caps[i + 2];
    const ny = az * bx - ax * bz; if (ny <= 0) bad++;
  }
  check('merged cap triangles face +Y', bad === 0, `${bad} flipped of ${caps.length / 9}`);
}

// ---------- plate motion: no overlap, continuous, restrained glow
const plates = d.activePlatesRef, motion = d.motion, graph = d.graph;
function worldOutline(i) {
  const p = plates[i], out = [], tmp = { x: 0, z: 0 };
  for (const q of p.outline) { motion.transformPoint(i, q.x - p.centroid.x, q.z - p.centroid.z, tmp); out.push({ x: tmp.x, z: tmp.z }); }
  return out;
}
function inside(pt, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.z > pt.z) !== (b.z > pt.z) && pt.x < ((b.x - a.x) * (pt.z - a.z)) / (b.z - a.z) + a.x) c = !c;
  }
  return c;
}
function segGap(A, B) {
  let m = Infinity;
  for (const [P, Q] of [[A, B], [B, A]]) for (const p of P) for (let i = 0; i < Q.length; i++) {
    const a = Q[i], b = Q[(i + 1) % Q.length], dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l));
    m = Math.min(m, Math.hypot(a.x + t * dx - p.x, a.z + t * dz - p.z));
  }
  return m;
}
{
  let overlaps = 0, minGap = Infinity, glowLo = Infinity, glowHi = -Infinity;
  const times = []; for (let k = 0; k < 160; k++) times.push(k * 3.7 + (k % 7) * 0.31); // ~10 minutes
  let prevT = 0;
  for (const t of times) {
    motion.evaluate(t, motion.state, Math.max(1e-3, t - prevT)); prevT = t;
    const O = plates.map((_, i) => worldOutline(i));
    for (let i = 0; i < plates.length; i++) for (const j of graph.neighbours[i]) {
      if (j < i) continue;
      if (O[i].some(p => inside(p, O[j])) || O[j].some(p => inside(p, O[i]))) overlaps++;
      minGap = Math.min(minGap, segGap(O[i], O[j]));
    }
  }
  // glow with realistic frame steps
  for (let k = 0; k < 600; k++) { motion.evaluate(k / 60, motion.state, 1 / 60); for (let i = 0; i < plates.length; i++) { glowLo = Math.min(glowLo, motion.state[i * 4 + 3]); glowHi = Math.max(glowHi, motion.state[i * 4 + 3]); } }
  let restGap = Infinity;
  for (let i = 0; i < plates.length; i++) for (const j of graph.neighbours[i]) if (j > i) restGap = Math.min(restGap, segGap(plates[i].outline, plates[j].outline));
  check('no plate overlap over 10 min of continuous motion', overlaps === 0, `${overlaps} overlap events, min edge gap ${minGap.toFixed(3)} m (rest ${restGap.toFixed(3)} m)`);
  check('edge glow stays in restrained range', glowLo >= 0.85 - 1e-6 && glowHi <= 1.25 + 1e-6, `${glowLo.toFixed(3)}..${glowHi.toFixed(3)}`);
  // continuity: largest per-frame jump of any rim point at 60 fps, across a would-be loop boundary
  let jump = 0;
  for (const t of [5.958, 59.99, 600, 3600]) {
    motion.evaluate(t, motion.state, 1 / 60); const a = plates.map((_, i) => worldOutline(i)[0]);
    motion.evaluate(t + 1 / 60, motion.state, 1 / 60); const b = plates.map((_, i) => worldOutline(i)[0]);
    a.forEach((p, i) => { jump = Math.max(jump, Math.hypot(p.x - b[i].x, p.z - b[i].z)); });
  }
  check('motion is continuous (no loop reset)', jump < 0.002, `max rim step per frame ${(jump * 1000).toFixed(3)} mm`);
  const amps = plates.map((p, i) => motion.ampT[i] + p.radius * motion.ampR[i]);
  console.log(`  plate max displacement: median ${(amps.sort((a, b) => a - b)[amps.length >> 1] * 100).toFixed(1)} cm, max ${(amps[amps.length - 1] * 100).toFixed(1)} cm`);
}

// ---------- contact field
{
  const T = d.terrain, D = d.contactDist;
  let solidCells = 0, nearShore = 0;
  for (let i = 0; i < D.length; i++) { if (D[i] === 0) solidCells++; else if (D[i] < 1) nearShore++; }
  check('contact distance field built', solidCells > 0 && nearShore > 0, `${T.width}x${T.height} @ ${T.cell} m, ${solidCells} solid cells, ${nearShore} lake cells within 1 m of rock`);
  // platforms' footings are in the field too
  const plat = gltf.scene.getObjectByName('Rooted_platform_1');
  plat.geometry.computeBoundingBox();
  const bb = plat.geometry.boundingBox.clone().applyMatrix4(plat.matrixWorld);
  const lowest = bb.min.y;
  check('platform footings reach the lake (contact band applies)', lowest <= d.lavaTop + 0.6, `Rooted_platform_1 min y ${lowest.toFixed(2)} m, lava top ${d.lavaTop.toFixed(2)} m`);
}

// ---------- embers
{
  const pool = d.pool;
  for (let k = 0; k < 600; k++) v.update(1 / 60);
  const s = { ...pool.stats };
  let aliveN = 0, badAlpha = 0, overRock = 0, maxY = 0;
  for (let k = 0; k < pool.capacity; k++) {
    if (!pool.alive[k]) continue; aliveN++;
    if (pool.alpha[k] < 0 || pool.alpha[k] > 1) badAlpha++;
    maxY = Math.max(maxY, pool.pos[k * 3 + 1]);
  }
  // fade-before-recycle: alpha at the last frame before death is small
  let worstEndAlpha = 0;
  for (let k = 0; k < pool.capacity; k++) if (pool.alive[k] && pool.life[k] - pool.age[k] < 1 / 60) worstEndAlpha = Math.max(worstEndAlpha, pool.alpha[k]);
  check('ember pool births and recycles', s.born > 200 && s.recycled > 100 && aliveN <= pool.capacity, `born ${s.born}, recycled ${s.recycled}, alive ${aliveN}/${pool.capacity}, rejected over rock ${s.rejected}`);
  check('ember alpha in range and faded before recycle', badAlpha === 0 && worstEndAlpha < 0.05, `end alpha ≤ ${worstEndAlpha.toFixed(3)}`);
  check('embers rise a short distance', maxY > 0.4 && maxY < 6, `max height ${maxY.toFixed(2)} m`);
  // births land on current plate edges and never over rock
  const origUpdate = pool.update; let spawnOverRock = 0, spawnsChecked = 0;
  const T = d.terrain;
  for (let k = 0; k < 120; k++) {
    const was = new Uint8Array(pool.alive); v.update(1 / 60);
    for (let i = 0; i < pool.capacity; i++) if (pool.alive[i] && !was[i]) { spawnsChecked++; if (sampleGrid(T, T.heights, pool.pos[i * 3], pool.pos[i * 3 + 2]) > d.lavaTop) spawnOverRock++; }
  }
  check('new embers never spawn over rock', spawnOverRock === 0 && spawnsChecked > 0, `${spawnsChecked} births checked`);
  void origUpdate;
}

// ---------- eruption control
v.setEruption(1);
check('setEruption(1) boosts emission, keeps fountain visible', v.uniforms.emissiveStrength.value === 9 && v.controls.Fountain.visible);
v.setEruption(0);

// ---------- lifecycle: exit, re-enter, restart, exit twice
function restoredCheck(label) {
  const after = snapshot(gltf.scene);
  let diffs = 0;
  for (const [o, s] of before) { const a = after.get(o); if (!a || a.visible !== s.visible || a.material !== s.material || a.parent !== s.parent) diffs++; }
  const extra = [...after.keys()].filter(o => !before.has(o)).length;
  check(`${label}: glTF scene restored exactly`, diffs === 0 && extra === 0, `${diffs} changed, ${extra} extra objects`);
  check(`${label}: level fog restored, volcano removed`, scene.fog === levelFog && !scene.children.includes(gltf.scene));
}
v.dispose(); v.dispose();
restoredCheck('exit 1');
const liveAfter1 = THREE.stats.live.size;
for (let round = 2; round <= 3; round++) {
  const w = attachVolcano(THREE, scene, gltf);
  for (let k = 0; k < 120; k++) w.update(1 / 60);
  w.update(NaN); w.update(-1); w.update(10);
  w.dispose();
  restoredCheck(`exit ${round}`);
}
check('no adapter resources leak across enter/exit cycles', THREE.stats.live.size === liveAfter1, `live tracked objects ${liveAfter1} -> ${THREE.stats.live.size}`);

// ---------- GameForge options: the game owns the fog; terrain normals for rock colliders
{
  const w = attachVolcano(THREE, scene, gltf, { manageFog: false, terrainNormals: true });
  check('manageFog:false leaves the level fog in place', scene.fog === levelFog);
  const T = w.diagnostics.terrain; let rock = 0, badN = 0;
  for (let i = 0; i < T.heights.length; i++) if (T.heights[i] > 0) { rock++; if (!(Math.abs(Math.hypot(T.nx[i], T.ny[i], T.nz[i]) - 1) < 1e-3 && T.ny[i] > 0)) badN++; }
  // the four rooted platforms are standable at their centres: near their top height, slope under 0.2 (11 deg)
  const tops = [[2.8, -5.3, 15.6], [5, 3.6, 13.0], [7.5, 8.2, 6.2], [10, 7.0, 0.35]], bad = [];
  tops.forEach(([y, x, z], k) => { const i = Math.floor((z - T.z0) / T.cell) * T.width + Math.floor((x - T.x0) / T.cell);
    const sl = Math.hypot(T.nx[i], T.nz[i]) / T.ny[i]; if (!(Math.abs(T.heights[i] - y) < 0.4 && sl < 0.2)) bad.push(`P${k + 1} h ${T.heights[i].toFixed(2)} slope ${sl.toFixed(2)}`); });
  check('terrain normals: unit, pointing up, platform tops standable', badN === 0 && !bad.length, `${rock} rock cells, ${badN} bad normals ${bad.join(', ')}`);
  w.dispose();
  check('manageFog:false dispose keeps the level fog', scene.fog === levelFog && !scene.children.includes(gltf.scene));
}

const failed = results.filter(r => !r.ok).length;
writeFileSync(new URL('./results.json', import.meta.url), JSON.stringify({ results, diagnostics: { plates: d.plates, activePlates: d.activePlates, buried: d.buriedPlatesSkipped, drawBefore, drawAfter, attachMs } }, null, 2));
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
