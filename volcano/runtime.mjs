/**
 * Volcano v2 runtime adapter (v2.1 integration pass).
 *
 *   const volcano = attachVolcano(THREE, scene, gltf, options?)
 *   volcano.update(deltaSeconds)   // every frame, in the level update loop
 *   volcano.setEruption(0..1)
 *   volcano.dispose()              // level exit / restart; idempotent
 *
 * Inject the game's own THREE and the GLTFLoader result for Volcano-V2.glb.
 * The caller owns the glTF cache: dispose() restores gltf.scene to its loaded state
 * (visibility, materials) and releases only what this adapter created, so the same
 * cached gltf can be attached again on restart.
 *
 * STATUS: logic is unit-tested in Node against the real GLB with a mock THREE.
 * The GLSL has NOT been compiled by a GPU. Compile it in the GameForge renderer first.
 */
import {
  plateOutline, isStarShaped, buildPlateGraph, createPlateMotion,
  rasterizeHeights, distanceField, sampleGrid, createEmberPool,
} from './volcano-core.mjs';

export const CONTROL_NAMES = ['Rock', 'Fountain', 'Ember', 'Surface'];

export const DEFAULTS = {
  fogColor: '#ad7956', fogDensity: 0.009,
  emissiveStrength: 7, eruptionEmissiveBoost: 2,
  primaryScroll: [0.010, -0.004], secondaryScroll: [-0.004, 0.002], worldUVPerMetre: 0.22,
  emissiveFogScale: 0.6,          // lava/rims fog at 60% depth: emission punches through haze
  contactWidth: 0.9, contactStrength: 0.6, contactMaxDistance: 4.0, fieldCell: 0.25,
  rockContactBand: 0.3, rockContactStrength: 0.9,
  rockAOStrength: 0.65, rockAshAmount: 0.25,
  borderWidth: 0.07, borderStrength: 1.6,
  sideStrength: 2.5,
  plateMotion: { share: 0.38, maxTranslation: 0.06, maxRotationDeg: 0.35 },
  embers: { capacity: 192, birthsPerSecond: 40, size: 0.11, intensity: 3.0 },
  skipBuriedPlates: true,
  manageFog: true,                // false: leave scene.fog to the game; the shaders read whatever fog the scene has
  terrainNormals: false,          // true: diagnostics.terrain also carries per-cell normals (for colliders)
  crustHeat: 0,                   // 0..1: dull red-hot glow over the crust caps, brightest near their edges (reads as 'hot, don't stand')
  crustHeatWidth: 0.9,            // metres the edge heat reaches in from a plate's rim
};

const REQUIRED_CHUNKS = ['fog_pars_vertex', 'fog_vertex', 'fog_pars_fragment', 'tonemapping_fragment'];
const STANDARD_HOOKS = {
  vertex: ['#include <common>', '#include <beginnormal_vertex>', '#include <begin_vertex>'],
  fragment: ['#include <common>', '#include <color_fragment>', '#include <emissivemap_fragment>'],
};

/** Check the pinned renderer exposes everything this adapter's shaders rely on. */
export function checkRenderer(THREE) {
  const problems = [];
  const chunks = THREE.ShaderChunk || {};
  for (const c of REQUIRED_CHUNKS) if (!(c in chunks)) problems.push(`missing ShaderChunk.${c}`);
  if (!('colorspace_fragment' in chunks) && !('encodings_fragment' in chunks)) problems.push('missing colorspace_fragment/encodings_fragment');
  const std = THREE.ShaderLib && THREE.ShaderLib.standard;
  if (!std) problems.push('missing ShaderLib.standard');
  else {
    for (const h of STANDARD_HOOKS.vertex) if (!std.vertexShader.includes(h)) problems.push(`standard vertex lacks ${h}`);
    for (const h of STANDARD_HOOKS.fragment) if (!std.fragmentShader.includes(h)) problems.push(`standard fragment lacks ${h}`);
  }
  if (!THREE.UniformsLib || !THREE.UniformsLib.fog) problems.push('missing UniformsLib.fog');
  // GameForge adaptation (three r128): the fog varying is `fogDepth` up to r135 and `vFogDepth` from r136.
  // FOG_PUNCH reads it directly, so detect the name the pinned build declares instead of assuming r136+.
  const fogPars = String(chunks.fog_pars_fragment || '');
  const fogDepthVarying = /\bvFogDepth\b/.test(fogPars) ? 'vFogDepth' : /\bfogDepth\b/.test(fogPars) ? 'fogDepth' : null;
  if (!fogDepthVarying) problems.push('fog_pars_fragment declares neither vFogDepth nor fogDepth');
  return { ok: problems.length === 0, problems, colorspaceChunk: 'colorspace_fragment' in chunks ? 'colorspace_fragment' : 'encodings_fragment', fogDepthVarying, revision: THREE.REVISION };
}

// Shared GLSL: fog that matches three's Fog/FogExp2 but lets emission punch through.
// Built per attach with the fog varying name checkRenderer found (fogDepth in r128, vFogDepth in r136+).
const fogPunch = fogDepthVarying => /* glsl */`
  #ifdef USE_FOG
    float punchDepth = ${fogDepthVarying} * emissiveFogScale;
    #ifdef FOG_EXP2
      float punchFog = 1.0 - exp(-fogDensity * fogDensity * punchDepth * punchDepth);
    #else
      float punchFog = smoothstep(fogNear, fogFar, punchDepth);
    #endif
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, punchFog);
  #endif
`;
const PLATE_TRANSFORM = /* glsl */`
  vec4 plateNow = plateState[int(plate.z + 0.5)];
  float plateCos = cos(plateNow.z), plateSin = sin(plateNow.z);
`;
const PLATE_POSITION = /* glsl */`
  vec3 platePos = vec3(
    plate.x + plateCos * position.x + plateSin * position.z + plateNow.x,
    position.y,
    plate.y - plateSin * position.x + plateCos * position.z + plateNow.y);
`;

export function attachVolcano(THREE, scene, gltf, userOptions = {}) {
  const opt = { ...DEFAULTS, ...userOptions,
    plateMotion: { ...DEFAULTS.plateMotion, ...(userOptions.plateMotion || {}) },
    embers: { ...DEFAULTS.embers, ...(userOptions.embers || {}) } };

  // ------------------------------------------------ validate before touching the scene
  const renderer = checkRenderer(THREE);
  if (!renderer.ok) throw new Error(`Volcano adapter: renderer check failed: ${renderer.problems.join('; ')}`);
  const root = gltf.scene;
  const controls = {};
  for (const name of CONTROL_NAMES) {
    controls[name] = root.getObjectByName(name);
    if (!controls[name]) throw new Error(`Volcano adapter: missing control ${name}`);
  }
  const magma = controls.Surface.getObjectByName('Magma_underlayer');
  if (!magma || !magma.isMesh) throw new Error('Volcano adapter: missing mesh Magma_underlayer');
  const crustNodes = controls.Surface.children.filter(o => /^Crust_\d+$/.test(o.name));
  if (!crustNodes.length) throw new Error('Volcano adapter: no Crust_### plates under Surface');
  const rockMeshes = [];
  controls.Rock.traverse(o => { if (o.isMesh) rockMeshes.push(o); });
  if (!rockMeshes.length) throw new Error('Volcano adapter: no rock meshes under Rock');

  // ------------------------------------------------ bookkeeping for a clean dispose
  const created = [];             // geometries, materials, textures to dispose
  const restores = [];            // closures that undo scene/glTF mutations
  const track = r => (created.push(r), r);
  let disposed = false;

  scene.add(root);
  restores.push(() => scene.remove(root));
  root.updateMatrixWorld(true);
  const rootInverse = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const toRoot = o => new THREE.Matrix4().multiplyMatrices(rootInverse, o.matrixWorld);
  const surfaceFromRoot = new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().copy(controls.Surface.matrixWorld).invert(), root.matrixWorld);
  const v = new THREE.Vector3();

  // ------------------------------------------------ fog
  if (opt.manageFog) {
    const previousFog = scene.fog;
    scene.fog = new THREE.FogExp2(new THREE.Color(opt.fogColor), opt.fogDensity);
    restores.push(() => { scene.fog = previousFog; });
  }

  // ------------------------------------------------ terrain height field + contact distance field (root space)
  magma.geometry.computeBoundingBox();
  const mb = magma.geometry.boundingBox.clone().applyMatrix4(toRoot(magma));
  const rect = { x0: mb.min.x, x1: mb.max.x, z0: mb.min.z, z1: mb.max.z };
  const rockTris = [];
  for (const mesh of rockMeshes) {
    const m = toRoot(mesh), pos = mesh.geometry.getAttribute('position'), idx = mesh.geometry.index;
    const count = idx ? idx.count : pos.count;
    for (let i = 0; i < count; i++) {
      v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(m);
      rockTris.push(v.x, v.y, v.z);
    }
  }
  const terrain = rasterizeHeights(rockTris, rect, opt.fieldCell, { normals: !!opt.terrainNormals });

  // ------------------------------------------------ plates: outline, pivot, graph
  const crustTopMaterialName = 'Cooling plates';
  const plates = [];
  for (const node of crustNodes) {
    const meshes = node.isMesh ? [node] : node.children.filter(c => c.isMesh);
    const topMesh = meshes.find(mm => mm.material && mm.material.name === crustTopMaterialName);
    const sideMesh = meshes.find(mm => mm !== topMesh);
    if (!topMesh || !sideMesh) throw new Error(`Volcano adapter: plate ${node.name} lacks cap/side primitives`);
    const toSurface = new THREE.Matrix4().multiplyMatrices(surfaceFromRoot, toRoot(topMesh));
    const capPos = topMesh.geometry.getAttribute('position');
    const flat = new Float32Array(capPos.count * 3);
    for (let i = 0; i < capPos.count; i++) { v.fromBufferAttribute(capPos, i).applyMatrix4(toSurface); flat[i * 3] = v.x; flat[i * 3 + 1] = v.y; flat[i * 3 + 2] = v.z; }
    const info = plateOutline(flat);
    let radius = 0, perimeter = 0;
    for (let i = 0; i < info.outline.length; i++) {
      const p = info.outline[i], q = info.outline[(i + 1) % info.outline.length];
      radius = Math.max(radius, Math.hypot(p.x - info.centroid.x, p.z - info.centroid.z));
      perimeter += Math.hypot(q.x - p.x, q.z - p.z);
    }
    plates.push({ node, topMesh, sideMesh, toSurface, ...info, radius, perimeter });
  }
  // Visibility vs rock: plates fully under the mountain are never seen.
  // (Surface and root share axes in the delivered file; convert anyway for safety.)
  const surfaceToRoot = new THREE.Matrix4().copy(surfaceFromRoot).invert();
  for (const p of plates) {
    let open = 0;
    const probes = [...p.outline, p.centroid];
    for (const q of probes) {
      v.set(q.x, p.top, q.z).applyMatrix4(surfaceToRoot);
      if (sampleGrid(terrain, terrain.heights, v.x, v.z) <= p.top + 0.05) open++;
    }
    p.visibleFraction = open / probes.length;
  }
  const activePlates = opt.skipBuriedPlates ? plates.filter(p => p.visibleFraction > 0) : plates;
  const graph = buildPlateGraph(activePlates);
  const motion = createPlateMotion(activePlates, graph, opt.plateMotion);
  motion.evaluate(0);
  const lavaTop = Math.max(...activePlates.map(p => p.top));

  const solid = new Uint8Array(terrain.heights.length);
  for (let i = 0; i < solid.length; i++) solid[i] = terrain.heights[i] > lavaTop ? 1 : 0;
  const contactDist = distanceField(solid, terrain.width, terrain.height, terrain.cell);
  const fieldBytes = new Uint8Array(contactDist.length);
  for (let i = 0; i < fieldBytes.length; i++) fieldBytes[i] = Math.round(255 * Math.min(1, contactDist[i] / opt.contactMaxDistance));
  const contactTexture = track(new THREE.DataTexture(fieldBytes, terrain.width, terrain.height, THREE.RedFormat, THREE.UnsignedByteType));
  contactTexture.magFilter = THREE.LinearFilter; contactTexture.minFilter = THREE.LinearFilter;
  contactTexture.wrapS = contactTexture.wrapT = THREE.ClampToEdgeWrapping;
  contactTexture.needsUpdate = true;

  // ------------------------------------------------ shared uniforms
  const shared = {
    time: { value: 0 },
    emissiveStrength: { value: opt.emissiveStrength },
    crustHeat: { value: opt.crustHeat },
    emissiveFogScale: { value: opt.emissiveFogScale },
    rootInverse: { value: new THREE.Matrix4().copy(rootInverse) },
    contactField: { value: contactTexture },
    fieldRect: { value: new THREE.Vector4(rect.x0, rect.z0, 1 / (terrain.width * terrain.cell), 1 / (terrain.height * terrain.cell)) },
    contactMaxDistance: { value: opt.contactMaxDistance },
    contactWidth: { value: opt.contactWidth },
    contactStrength: { value: opt.contactStrength },
    plateState: { value: motion.state },
  };
  const fogUniforms = () => THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
  const csChunk = `#include <${renderer.colorspaceChunk}>`;
  const FOG_PUNCH = fogPunch(renderer.fogDepthVarying);
  const PLATE_COUNT = activePlates.length;

  // ------------------------------------------------ magma underlayer (two advected FBM layers + contact glow)
  const oldMagmaMaterial = magma.material;
  const magmaMaterial = track(new THREE.ShaderMaterial({
    name: 'Volcano magma v2.1',
    fog: true,
    uniforms: {
      ...fogUniforms(),
      time: shared.time, emissiveStrength: shared.emissiveStrength, emissiveFogScale: shared.emissiveFogScale,
      rootInverse: shared.rootInverse, contactField: shared.contactField, fieldRect: shared.fieldRect,
      contactMaxDistance: shared.contactMaxDistance, contactWidth: shared.contactWidth, contactStrength: shared.contactStrength,
      primaryScroll: { value: new THREE.Vector2(...opt.primaryScroll) },
      secondaryScroll: { value: new THREE.Vector2(...opt.secondaryScroll) },
      worldUV: { value: opt.worldUVPerMetre },
    },
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      uniform mat4 rootInverse;
      varying vec3 vWorld;
      varying vec3 vRoot;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vRoot = (rootInverse * world).xyz;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <fog_pars_fragment>
      uniform float time, emissiveStrength, emissiveFogScale, worldUV;
      uniform vec2 primaryScroll, secondaryScroll;
      uniform sampler2D contactField;
      uniform vec4 fieldRect;
      uniform float contactMaxDistance, contactWidth, contactStrength;
      varying vec3 vWorld;
      varying vec3 vRoot;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 c = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(c), hash(c + vec2(1.0, 0.0)), u.x), mix(hash(c + vec2(0.0, 1.0)), hash(c + vec2(1.0, 1.0)), u.x), u.y);
      }
      float fbm(vec2 p) {
        float value = 0.0, weight = 0.5;
        for (int o = 0; o < 4; o++) { value += noise(p) * weight; p = mat2(0.8, -0.6, 0.6, 0.8) * p * 2.02 + 3.7; weight *= 0.5; }
        return value;
      }
      void main() {
        vec2 p = vRoot.xz * worldUV;   // root space: stable if the level moves the volcano
        vec2 warp = vec2(fbm(p * 0.35), fbm(p * 0.35 + 13.0));
        float lower = fbm(p + warp + primaryScroll * time);
        float upper = fbm(p * 1.7 - warp + secondaryScroll * time);
        float heightBlend = smoothstep(0.24, 0.69, lower + 0.22 * upper);
        vec3 heat = mix(vec3(0.85, 0.065, 0.002), vec3(1.0, 0.49, 0.045), heightBlend);
        vec2 fuv = (vRoot.xz - fieldRect.xy) * fieldRect.zw;
        float shore = texture2D(contactField, fuv).r * contactMaxDistance;
        float contact = contactStrength * exp(-shore / contactWidth);
        vec3 radiance = heat * emissiveStrength * (1.0 + contact) + vec3(0.6, 0.3, 0.05) * contact * emissiveStrength * 0.25;
        gl_FragColor = vec4(radiance, 1.0);
        #include <tonemapping_fragment>
        ${csChunk}
        ${FOG_PUNCH}
      }`,
  }));
  magma.material = magmaMaterial;
  restores.push(() => { magma.material = oldMagmaMaterial; });

  // ------------------------------------------------ merged plates: 2 draw calls instead of 2 per plate
  const capPositions = [], capNormals = [], capPlate = [];
  const sidePositions = [], sidePlate = [], sideHeight = [];
  let fanFallbacks = 0;
  activePlates.forEach((p, id) => {
    const c = p.centroid;
    const star = isStarShaped(p.outline, c);
    if (star) {
      // Fan with a per-triangle centre so rimDist interpolates to the exact distance to that edge.
      for (let i = 0; i < p.outline.length; i++) {
        const a = p.outline[i], b = p.outline[(i + 1) % p.outline.length];
        const ex = b.x - a.x, ez = b.z - a.z, len = Math.hypot(ex, ez) || 1;
        const inset = Math.abs((c.x - a.x) * ez - (c.z - a.z) * ex) / len;
        // winding: CCW in xz seen from +y needs (c, b, a)
        for (const [q, rim] of [[c, inset], [b, 0], [a, 0]]) {
          capPositions.push(q.x - c.x, p.top, q.z - c.z); capNormals.push(0, 1, 0);
          capPlate.push(c.x, c.z, id, rim);
        }
      }
    } else {
      fanFallbacks++;
      const pos = p.topMesh.geometry.getAttribute('position'), idx = p.topMesh.geometry.index;
      const count = idx ? idx.count : pos.count;
      for (let i = 0; i < count; i++) {
        v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(p.toSurface);
        capPositions.push(v.x - c.x, v.y, v.z - c.z); capNormals.push(0, 1, 0);
        capPlate.push(c.x, c.z, id, 0.5); // no border on fallback plates
      }
    }
    const sm = new THREE.Matrix4().multiplyMatrices(surfaceFromRoot, toRoot(p.sideMesh));
    const pos = p.sideMesh.geometry.getAttribute('position'), idx = p.sideMesh.geometry.index;
    const count = idx ? idx.count : pos.count;
    const h = Math.max(1e-4, p.top - p.bottom);
    for (let i = 0; i < count; i++) {
      v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(sm);
      sidePositions.push(v.x - c.x, v.y, v.z - c.z);
      sidePlate.push(c.x, c.z, id, 0);
      sideHeight.push((v.y - p.bottom) / h);
    }
  });
  const capGeometry = track(new THREE.BufferGeometry());
  capGeometry.setAttribute('position', new THREE.Float32BufferAttribute(capPositions, 3));
  capGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(capNormals, 3));
  capGeometry.setAttribute('plate', new THREE.Float32BufferAttribute(capPlate, 4));
  const sideGeometry = track(new THREE.BufferGeometry());
  sideGeometry.setAttribute('position', new THREE.Float32BufferAttribute(sidePositions, 3));
  sideGeometry.setAttribute('plate', new THREE.Float32BufferAttribute(sidePlate, 4));
  sideGeometry.setAttribute('sideHeight', new THREE.Float32BufferAttribute(sideHeight, 1));
  // Plates move by at most a few cm; pad bounds so frustum culling never clips them.
  for (const g of [capGeometry, sideGeometry]) {
    g.computeBoundingBox(); g.boundingBox.expandByScalar(0.25);
    g.computeBoundingSphere(); g.boundingSphere.radius += 0.25;
  }

  const crustSource = activePlates[0].topMesh.material;
  const capMaterial = track(crustSource.clone());
  capMaterial.name = 'Volcano crust caps v2.1';
  capMaterial.emissive = new THREE.Color(0, 0, 0);
  const capUniforms = {
    plateState: shared.plateState,
    borderColor: { value: new THREE.Color(1.0, 0.30, 0.03) },
    borderWidth: { value: opt.borderWidth },
    borderStrength: { value: opt.borderStrength },
    emissiveStrength: shared.emissiveStrength,
    crustHeat: shared.crustHeat,
    crustHeatWidth: { value: opt.crustHeatWidth },
  };
  capMaterial.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, capUniforms);
    shader.vertexShader = replaceOnce(shader.vertexShader, '#include <common>', `#include <common>
      #define PLATE_COUNT ${PLATE_COUNT}
      attribute vec4 plate;
      uniform vec4 plateState[PLATE_COUNT];
      varying float vRimDist;
      varying float vPlateGlow;`);
    shader.vertexShader = replaceOnce(shader.vertexShader, '#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      ${PLATE_TRANSFORM}
      objectNormal = vec3(plateCos * objectNormal.x + plateSin * objectNormal.z, objectNormal.y, -plateSin * objectNormal.x + plateCos * objectNormal.z);`);
    shader.vertexShader = replaceOnce(shader.vertexShader, '#include <begin_vertex>', `#include <begin_vertex>
      ${PLATE_POSITION}
      transformed = platePos;
      vRimDist = plate.w;
      vPlateGlow = plateNow.w;`);
    shader.fragmentShader = replaceOnce(shader.fragmentShader, '#include <common>', `#include <common>
      uniform vec3 borderColor;
      uniform float borderWidth, borderStrength, emissiveStrength, crustHeat, crustHeatWidth;
      varying float vRimDist;
      varying float vPlateGlow;`);
    shader.fragmentShader = replaceOnce(shader.fragmentShader, '#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      // thin incandescent border on the crust lip, brightened by relative plate velocity
      float rim = 1.0 - smoothstep(0.0, borderWidth, vRimDist);
      totalEmissiveRadiance += borderColor * borderStrength * vPlateGlow * rim * (emissiveStrength / 7.0);
      // optional heat: a dull red skin with a wide red-hot band in from the rim
      float heatBand = 1.0 - smoothstep(0.0, crustHeatWidth, vRimDist);
      totalEmissiveRadiance += borderColor * crustHeat * (0.22 + 0.78 * heatBand * heatBand) * (emissiveStrength / 7.0);`);
  };
  capMaterial.customProgramCacheKey = () => `volcano-caps-${PLATE_COUNT}`;
  capMaterial.needsUpdate = true;

  const sideMaterial = track(new THREE.ShaderMaterial({
    name: 'Volcano crust sides v2.1',
    fog: true,
    uniforms: {
      ...fogUniforms(),
      plateState: shared.plateState, emissiveStrength: shared.emissiveStrength, emissiveFogScale: shared.emissiveFogScale,
      sideStrength: { value: opt.sideStrength / opt.emissiveStrength },
    },
    vertexShader: /* glsl */`
      #define PLATE_COUNT ${PLATE_COUNT}
      #include <fog_pars_vertex>
      attribute vec4 plate;
      attribute float sideHeight;
      uniform vec4 plateState[PLATE_COUNT];
      varying float vSide;
      varying float vGlow;
      void main() {
        ${PLATE_TRANSFORM}
        ${PLATE_POSITION}
        vSide = sideHeight;
        vGlow = plateNow.w;
        vec4 mvPosition = modelViewMatrix * vec4(platePos, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <fog_pars_fragment>
      uniform float emissiveStrength, sideStrength, emissiveFogScale;
      varying float vSide;
      varying float vGlow;
      void main() {
        // deep orange at the waterline, a thin hot lip at the crust edge
        vec3 deep = vec3(0.9, 0.09, 0.0);
        vec3 lip = vec3(1.0, 0.36, 0.04);
        vec3 c = mix(deep, lip, smoothstep(0.7, 1.0, vSide));
        gl_FragColor = vec4(c * emissiveStrength * sideStrength * vGlow, 1.0);
        #include <tonemapping_fragment>
        ${csChunk}
        ${FOG_PUNCH}
      }`,
  }));

  const capMesh = new THREE.Mesh(capGeometry, capMaterial);
  capMesh.name = 'Surface_crust_caps';
  const sideMesh = new THREE.Mesh(sideGeometry, sideMaterial);
  sideMesh.name = 'Surface_crust_sides';
  controls.Surface.add(capMesh, sideMesh);
  restores.push(() => controls.Surface.remove(capMesh, sideMesh));
  for (const p of plates) {
    const was = p.node.visible;
    p.node.visible = false;
    restores.push(() => { p.node.visible = was; });
  }

  // ------------------------------------------------ rock: wire baked AO, ash blend and lava contact band
  const rockAttr = rockMeshes[0].geometry.attributes;
  const hasAO = 'color_2' in rockAttr, hasBlend = 'color_4' in rockAttr;
  const patchedRock = new Map();
  const rockUniforms = {
    rootInverse: shared.rootInverse,
    lavaTop: { value: lavaTop },
    rockContactBand: { value: opt.rockContactBand },
    rockContactStrength: { value: opt.rockContactStrength },
    rockAOStrength: { value: opt.rockAOStrength },
    rockAshAmount: { value: opt.rockAshAmount },
    emissiveStrength: shared.emissiveStrength,
  };
  for (const mesh of rockMeshes) {
    const original = mesh.material;
    if (!patchedRock.has(original)) {
      const m = track(original.clone());
      m.name = `${original.name || 'Rock'} (volcano v2.1)`;
      m.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, rockUniforms);
        shader.vertexShader = replaceOnce(shader.vertexShader, '#include <common>', `#include <common>
          ${hasAO ? 'attribute vec4 color_2; varying float vBakedAO;' : ''}
          ${hasBlend ? 'attribute vec4 color_4; varying float vAsh;' : ''}
          uniform mat4 rootInverse;
          varying float vRootY;`);
        shader.vertexShader = replaceOnce(shader.vertexShader, '#include <begin_vertex>', `#include <begin_vertex>
          ${hasAO ? 'vBakedAO = color_2.r;' : ''}
          ${hasBlend ? 'vAsh = color_4.g;' : ''}
          vRootY = (rootInverse * modelMatrix * vec4(transformed, 1.0)).y;`);
        shader.fragmentShader = replaceOnce(shader.fragmentShader, '#include <common>', `#include <common>
          ${hasAO ? 'varying float vBakedAO;' : ''}
          ${hasBlend ? 'varying float vAsh;' : ''}
          uniform float lavaTop, rockContactBand, rockContactStrength, rockAOStrength, rockAshAmount, emissiveStrength;
          varying float vRootY;`);
        shader.fragmentShader = replaceOnce(shader.fragmentShader, '#include <color_fragment>', `#include <color_fragment>
          ${hasAO ? 'diffuseColor.rgb *= mix(1.0, vBakedAO, rockAOStrength);' : ''}
          ${hasBlend ? 'float ashLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(ashLuma) * vec3(1.08, 1.0, 0.94) * 1.35, vAsh * rockAshAmount);' : ''}`);
        shader.fragmentShader = replaceOnce(shader.fragmentShader, '#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          // lava contact: incandescent band on every rock / footing face at the lake line
          float aboveLava = vRootY - lavaTop;
          float band = exp(-max(aboveLava, 0.0) / rockContactBand) * step(-0.6, aboveLava);
          totalEmissiveRadiance += vec3(1.0, 0.22, 0.02) * band * rockContactStrength * (emissiveStrength / 7.0);`);
      };
      m.customProgramCacheKey = () => `volcano-rock-${hasAO}-${hasBlend}`;
      patchedRock.set(original, m);
    }
    mesh.material = patchedRock.get(original);
    restores.push(() => { mesh.material = original; });
  }

  // ------------------------------------------------ embers: pooled, edge-mask births, replaces baked tracks
  const emberWas = controls.Ember.visible;
  controls.Ember.visible = false;
  restores.push(() => { controls.Ember.visible = emberWas; });
  // ember positions are in Surface space for sampling; convert terrain lookups accordingly
  const emberTerrain = { ...terrain };
  const plateSpaceIsRoot = isIdentity(surfaceFromRoot);
  if (!plateSpaceIsRoot) console.warn('Volcano adapter: Surface is transformed relative to root; ember terrain rejection assumes axis-aligned Surface.');
  const pool = createEmberPool(activePlates, motion, emberTerrain, {
    capacity: opt.embers.capacity, birthsPerSecond: opt.embers.birthsPerSecond, lavaTop,
  });
  const emberGeometry = track(new THREE.BufferGeometry());
  const emberPosAttr = new THREE.BufferAttribute(pool.pos, 3);
  const emberColor = new Float32Array(pool.capacity * 3);
  const emberColorAttr = new THREE.BufferAttribute(emberColor, 3);
  emberPosAttr.setUsage(THREE.DynamicDrawUsage); emberColorAttr.setUsage(THREE.DynamicDrawUsage);
  emberGeometry.setAttribute('position', emberPosAttr);
  emberGeometry.setAttribute('color', emberColorAttr);
  emberGeometry.boundingSphere = new THREE.Sphere(new THREE.Vector3((rect.x0 + rect.x1) / 2, 2, (rect.z0 + rect.z1) / 2), Math.hypot(rect.x1 - rect.x0, rect.z1 - rect.z0) / 2 + 6);
  const emberMaterial = track(new THREE.PointsMaterial({
    name: 'Volcano embers v2.1', size: opt.embers.size, sizeAttenuation: true, vertexColors: true,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: true,
  }));
  const embers = new THREE.Points(emberGeometry, emberMaterial);
  embers.name = 'Ember_pool';
  embers.frustumCulled = true;
  controls.Surface.add(embers);
  restores.push(() => controls.Surface.remove(embers));

  // ------------------------------------------------ animation: only the Fountain keeps baked tracks
  const fountainNames = new Set();
  controls.Fountain.traverse(o => fountainNames.add(o.name));
  const mixer = new THREE.AnimationMixer(root);
  const fountainActions = [];
  for (const clip of gltf.animations) {
    const targets = clip.tracks.map(t => t.name.slice(0, t.name.lastIndexOf('.')));
    if (targets.length && targets.every(n => fountainNames.has(n))) {
      const action = mixer.clipAction(clip);
      action.play();
      fountainActions.push(action);
    }
  }
  restores.push(() => { mixer.stopAllAction(); for (const clip of gltf.animations) mixer.uncacheClip(clip); mixer.uncacheRoot(root); });

  // ------------------------------------------------ per-frame
  let elapsed = 0;
  let eruption = 0;
  const emberBase = new THREE.Color(1.0, 0.42, 0.08).multiplyScalar(opt.embers.intensity);

  function update(deltaSeconds) {
    if (disposed) return;
    const dt = Math.min(0.1, Math.max(0, Number.isFinite(deltaSeconds) ? deltaSeconds : 0));
    elapsed += dt;
    shared.time.value = elapsed;
    root.updateMatrixWorld();
    shared.rootInverse.value.copy(root.matrixWorld).invert();
    motion.evaluate(elapsed, motion.state, dt);
    pool.update(dt);
    for (let k = 0; k < pool.capacity; k++) {
      const a = pool.alpha[k];
      emberColor[k * 3] = emberBase.r * a; emberColor[k * 3 + 1] = emberBase.g * a; emberColor[k * 3 + 2] = emberBase.b * a;
    }
    emberPosAttr.needsUpdate = true; emberColorAttr.needsUpdate = true;
    mixer.update(dt);
  }

  function setEruption(amount) {
    eruption = THREE.MathUtils.clamp(Number(amount) || 0, 0, 1);
    // Fountain stays visible: it plugs the open crater floor of Terraced_caldera (see review notes).
    for (const a of fountainActions) a.setEffectiveTimeScale(0.35 + 0.65 * eruption);
    shared.emissiveStrength.value = opt.emissiveStrength + eruption * opt.eruptionEmissiveBoost;
    pool.setRate(opt.embers.birthsPerSecond * (1 + 1.5 * eruption));
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    pool.reset();
    for (let i = restores.length - 1; i >= 0; i--) restores[i]();
    for (const r of created) r.dispose();
    created.length = 0; restores.length = 0;
  }

  setEruption(0);
  return {
    root, controls, uniforms: shared, setEruption, update, dispose,
    get disposed() { return disposed; },
    diagnostics: {
      renderer, plates: plates.length, activePlates: activePlates.length, buriedPlatesSkipped: plates.length - activePlates.length,
      fanFallbacks, lavaTop, field: { width: terrain.width, height: terrain.height, cell: terrain.cell },
      drawCallsReplaced: plates.length * 2 + controls.Ember.children.length, drawCallsAdded: 3,
      rockChannels: { ao: hasAO ? 'color_2.r' : 'missing', ash: hasBlend ? 'color_4.g' : 'missing' },
      fountainActions: fountainActions.length,
      motion, pool, graph, activePlatesRef: activePlates, terrain, contactDist,
    },
  };
}

function replaceOnce(source, needle, replacement) {
  if (!source.includes(needle)) throw new Error(`Volcano adapter: shader hook ${needle} not found; renderer version mismatch`);
  return source.replace(needle, replacement);
}

function isIdentity(m) {
  const e = m.elements;
  for (let i = 0; i < 16; i++) if (Math.abs(e[i] - (i % 5 === 0 ? 1 : 0)) > 1e-6) return false;
  return true;
}
