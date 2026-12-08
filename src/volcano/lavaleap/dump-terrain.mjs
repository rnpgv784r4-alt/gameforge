// Dumps the volcano's rock collider grid (heights + normals, the same data the game collides against) for bypass.py.
//   node src/volcano/lavaleap/dump-terrain.mjs   -> ter.json + ter_{heights,nx,ny,nz}.bin next to this file
import * as THREE from '../test/mock-three.mjs';
import { loadGLB } from '../test/load-glb.mjs';
import { attachVolcano } from '../runtime.mjs';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = f => fileURLToPath(new URL(f, import.meta.url));
const gltf = loadGLB(THREE, here('../../../models/volcano-v2.glb'));
const v = attachVolcano(THREE, new THREE.Scene(), gltf, { manageFog: false, terrainNormals: true });
const T = v.diagnostics.terrain;
writeFileSync(here('./ter.json'), JSON.stringify({ w: T.width, h: T.height, x0: T.x0, z0: T.z0, cell: T.cell, lavaTop: v.diagnostics.lavaTop }));
for (const k of ['heights', 'nx', 'ny', 'nz']) writeFileSync(here(`./ter_${k}.bin`), Buffer.from(T[k].buffer));
console.log(`terrain ${T.width} x ${T.height} @ ${T.cell} m, lavaTop ${v.diagnostics.lavaTop.toFixed(3)}`);
