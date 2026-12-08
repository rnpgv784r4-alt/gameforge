/**
 * Volcano v2 runtime core: renderer-independent maths used by runtime.mjs.
 * No THREE dependency, so every function here can be unit-tested in Node.
 * All coordinates are in the volcano root's local space (metres, Y up).
 */

// ---------------------------------------------------------------- hashing
export function hash01(n) {
  // Deterministic 0..1 hash of an integer cell id (stable across sessions).
  let x = (n | 0) * 0x27d4eb2d;
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

// ---------------------------------------------------------------- outlines
/**
 * Extract the ordered top outline of a plate cap.
 * positions: flat xyz array in root space. Returns [{x,z}] ordered CCW, the cap height,
 * and the bottom height of the plate.
 */
export function plateOutline(positions) {
  let top = -Infinity, bottom = Infinity;
  for (let i = 1; i < positions.length; i += 3) {
    top = Math.max(top, positions[i]);
    bottom = Math.min(bottom, positions[i]);
  }
  const pts = [];
  const seen = new Set();
  for (let i = 0; i < positions.length; i += 3) {
    if (Math.abs(positions[i + 1] - top) > 1e-3) continue;
    const key = `${positions[i].toFixed(4)},${positions[i + 2].toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    pts.push({ x: positions[i], z: positions[i + 2] });
  }
  let cx = 0, cz = 0;
  for (const p of pts) { cx += p.x; cz += p.z; }
  cx /= pts.length; cz /= pts.length;
  pts.sort((a, b) => Math.atan2(a.z - cz, a.x - cx) - Math.atan2(b.z - cz, b.x - cx));
  // area-weighted centroid of the ordered polygon (better pivot than the vertex mean)
  let area = 0, ax = 0, az = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const c = p.x * q.z - q.x * p.z;
    area += c; ax += (p.x + q.x) * c; az += (p.z + q.z) * c;
  }
  area *= 0.5;
  const centroid = Math.abs(area) > 1e-9 ? { x: ax / (6 * area), z: az / (6 * area) } : { x: cx, z: cz };
  return { outline: pts, top, bottom, centroid, area: Math.abs(area) };
}

/** True when a fan from `c` to the ordered outline has no flipped triangles. */
export function isStarShaped(outline, c) {
  let sign = 0;
  for (let i = 0; i < outline.length; i++) {
    const p = outline[i], q = outline[(i + 1) % outline.length];
    const cr = (p.x - c.x) * (q.z - c.z) - (p.z - c.z) * (q.x - c.x);
    if (Math.abs(cr) < 1e-9) return false;
    const s = Math.sign(cr);
    if (sign === 0) sign = s; else if (s !== sign) return false;
  }
  return true;
}

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0;
  const ex = ax + t * dx - px, ez = az + t * dz - pz;
  return Math.sqrt(ex * ex + ez * ez);
}

/** Minimum distance between two closed outlines (vertex-to-segment both ways). */
export function outlineGap(a, b) {
  let d = Infinity;
  for (const [P, Q] of [[a, b], [b, a]]) {
    for (const p of P) {
      for (let i = 0; i < Q.length; i++) {
        const q0 = Q[i], q1 = Q[(i + 1) % Q.length];
        d = Math.min(d, segDist(p.x, p.z, q0.x, q0.z, q1.x, q1.z));
      }
    }
  }
  return d;
}

/**
 * Neighbour graph and the clearance each plate may use.
 * A plate never moves any point further than `share * minGap`, so two neighbours
 * moving towards each other consume at most 2*share of the gap (share < 0.5 => no overlap).
 */
export function buildPlateGraph(plates, { neighbourDistance = 0.9 } = {}) {
  const n = plates.length;
  const neighbours = Array.from({ length: n }, () => []);
  const minGap = new Float64Array(n).fill(Infinity);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const reach = plates[i].radius + plates[j].radius + neighbourDistance;
      const dx = plates[i].centroid.x - plates[j].centroid.x, dz = plates[i].centroid.z - plates[j].centroid.z;
      if (dx * dx + dz * dz > reach * reach) continue;
      const g = outlineGap(plates[i].outline, plates[j].outline);
      if (g > neighbourDistance) continue;
      neighbours[i].push(j); neighbours[j].push(i);
      minGap[i] = Math.min(minGap[i], g); minGap[j] = Math.min(minGap[j], g);
    }
  }
  return { neighbours, minGap };
}

// ---------------------------------------------------------------- plate motion
/**
 * Continuous, non-looping rigid motion driven by plate id.
 * Frequencies are irrational multiples so the pattern never visibly resets.
 * Each plate's worst-case point displacement is |t| + radius*|theta| <= share*minGap.
 */
export function createPlateMotion(plates, graph, opts = {}) {
  const {
    share = 0.38,          // fraction of the smallest neighbour gap one plate may use
    maxTranslation = 0.06, // metres, before clearance limiting
    maxRotationDeg = 0.35, // degrees, before clearance limiting
    glowMin = 0.85, glowMax = 1.25, velocityForFullGlow = 0.02,
  } = opts;
  const n = plates.length;
  const ampT = new Float64Array(n), ampR = new Float64Array(n);
  const phase = new Float64Array(n * 3), freq = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    const budget = share * (Number.isFinite(graph.minGap[i]) ? graph.minGap[i] : 1);
    let t = maxTranslation, r = (maxRotationDeg * Math.PI) / 180;
    const need = t + plates[i].radius * r;
    if (need > budget) { const k = budget / need; t *= k; r *= k; }
    ampT[i] = t; ampR[i] = r;
    for (let k = 0; k < 3; k++) {
      phase[i * 3 + k] = hash01(i * 7 + k * 131 + 17) * Math.PI * 2;
      // 1/45 .. 1/20 Hz: slow, heavy movement, no high-frequency jitter
      freq[i * 3 + k] = (Math.PI * 2) * (0.022 + 0.028 * hash01(i * 13 + k * 977 + 5)) * (k === 2 ? Math.SQRT2 : 1);
    }
  }
  const state = new Float32Array(n * 4); // offsetX, offsetZ, angle, glow (GPU-facing)
  const vel = new Float64Array(n * 2);   // translation velocity
  const spin = new Float64Array(n);      // rim speed from rotation, radius*|omega|
  const prev = new Float64Array(n * 3);
  let first = true;

  function evaluate(time, out = state, dt = 0) {
    for (let i = 0; i < n; i++) {
      const s = Math.sin(freq[i * 3] * time + phase[i * 3]);
      const c = Math.sin(freq[i * 3 + 1] * time + phase[i * 3 + 1]);
      const a = Math.sin(freq[i * 3 + 2] * time + phase[i * 3 + 2]);
      // translation lies inside a disc of radius ampT (|(s,c)|/sqrt2 <= 1)
      const ox = ampT[i] * s * Math.SQRT1_2, oz = ampT[i] * c * Math.SQRT1_2;
      const ang = ampR[i] * a;
      if (!first && dt > 0) {
        vel[i * 2] = (ox - prev[i * 3]) / dt;
        vel[i * 2 + 1] = (oz - prev[i * 3 + 1]) / dt;
        spin[i] = (plates[i].radius * Math.abs(ang - prev[i * 3 + 2])) / dt;
      }
      prev[i * 3] = ox; prev[i * 3 + 1] = oz; prev[i * 3 + 2] = ang;
      out[i * 4] = ox; out[i * 4 + 1] = oz; out[i * 4 + 2] = ang;
    }
    first = false;
    // velocity-dependent edge brightness from relative neighbour velocity, restrained range
    for (let i = 0; i < n; i++) {
      const nb = graph.neighbours[i];
      let rel = 0;
      for (const j of nb) {
        const dx = vel[i * 2] - vel[j * 2], dz = vel[i * 2 + 1] - vel[j * 2 + 1];
        rel = Math.max(rel, Math.sqrt(dx * dx + dz * dz) + 0.5 * (spin[i] + spin[j]));
      }
      const k = Math.min(1, rel / velocityForFullGlow);
      out[i * 4 + 3] = glowMin + (glowMax - glowMin) * k;
    }
    return out;
  }

  /** Apply the current state to a plate-local point (relative to centroid). */
  function transformPoint(i, lx, lz, out) {
    const ang = state[i * 4 + 2];
    const cs = Math.cos(ang), sn = Math.sin(ang);
    out.x = plates[i].centroid.x + cs * lx + sn * lz + state[i * 4];
    out.z = plates[i].centroid.z - sn * lx + cs * lz + state[i * 4 + 1];
    return out;
  }

  return { state, evaluate, transformPoint, ampT, ampR };
}

// ---------------------------------------------------------------- terrain field
/**
 * Top-down max-height raster of triangles (root space) over a rectangle.
 * Returns { heights: Float32Array, width, height, x0, z0, cell }.
 */
// With { normals: true } it also keeps the unit normal of the triangle that won each cell (nx, ny, nz),
// so a caller can tell a flat top from a slope at the same height (GameForge uses it for rock colliders).
export function rasterizeHeights(triangles, rect, cell, { normals = false } = {}) {
  const width = Math.ceil((rect.x1 - rect.x0) / cell), height = Math.ceil((rect.z1 - rect.z0) / cell);
  const heights = new Float32Array(width * height).fill(-Infinity);
  const nx = normals ? new Float32Array(width * height) : null, ny = normals ? new Float32Array(width * height) : null, nz = normals ? new Float32Array(width * height) : null;
  for (let t = 0; t < triangles.length; t += 9) {
    const ax = (triangles[t] - rect.x0) / cell, az = (triangles[t + 2] - rect.z0) / cell, ay = triangles[t + 1];
    const bx = (triangles[t + 3] - rect.x0) / cell, bz = (triangles[t + 5] - rect.z0) / cell, by = triangles[t + 4];
    const cx = (triangles[t + 6] - rect.x0) / cell, cz = (triangles[t + 8] - rect.z0) / cell, cy = triangles[t + 7];
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-12) continue;
    const gx0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), gx1 = Math.min(width - 1, Math.ceil(Math.max(ax, bx, cx)));
    const gz0 = Math.max(0, Math.floor(Math.min(az, bz, cz))), gz1 = Math.min(height - 1, Math.ceil(Math.max(az, bz, cz)));
    let tnx = 0, tny = 1, tnz = 0;
    if (normals) {   // world-unit normal, oriented up
      const ux = triangles[t + 3] - triangles[t], uy = by - ay, uz = triangles[t + 5] - triangles[t + 2];
      const wx = triangles[t + 6] - triangles[t], wy = cy - ay, wz = triangles[t + 8] - triangles[t + 2];
      tnx = uy * wz - uz * wy; tny = uz * wx - ux * wz; tnz = ux * wy - uy * wx;
      const l = Math.hypot(tnx, tny, tnz) || 1, sg = tny < 0 ? -1 : 1; tnx *= sg / l; tny *= sg / l; tnz *= sg / l;
    }
    for (let gz = gz0; gz <= gz1; gz++) {
      const pz = gz + 0.5;
      for (let gx = gx0; gx <= gx1; gx++) {
        const px = gx + 0.5;
        const l1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / d;
        const l2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / d;
        const l3 = 1 - l1 - l2;
        if (l1 < 0 || l2 < 0 || l3 < 0) continue;
        const y = l1 * ay + l2 * by + l3 * cy;
        const k = gz * width + gx;
        if (y > heights[k]) { heights[k] = y; if (normals) { nx[k] = tnx; ny[k] = tny; nz[k] = tnz; } }
      }
    }
  }
  return { heights, width, height, x0: rect.x0, z0: rect.z0, cell, nx, ny, nz };
}

/**
 * Exact-ish Euclidean distance (metres) from every cell to the nearest solid cell
 * (8-point sequential EDT, two passes). solid: Uint8Array.
 */
export function distanceField(solid, width, height, cell) {
  const INF = 1e9;
  const vx = new Float64Array(width * height), vz = new Float64Array(width * height);
  for (let i = 0; i < solid.length; i++) { const s = solid[i] ? 0 : INF; vx[i] = s; vz[i] = s; }
  const len = i => vx[i] * vx[i] + vz[i] * vz[i];
  const tryN = (i, j, ox, oz) => {
    const nx = vx[j] + ox, nz = vz[j] + oz;
    if (nx * nx + nz * nz < len(i)) { vx[i] = nx; vz[i] = nz; }
  };
  for (let z = 0; z < height; z++) {
    for (let x = 0; x < width; x++) {
      const i = z * width + x;
      if (x > 0) tryN(i, i - 1, 1, 0);
      if (z > 0) { tryN(i, i - width, 0, 1); if (x > 0) tryN(i, i - width - 1, 1, 1); if (x < width - 1) tryN(i, i - width + 1, 1, 1); }
    }
    for (let x = width - 2; x >= 0; x--) tryN(z * width + x, z * width + x + 1, 1, 0);
  }
  for (let z = height - 1; z >= 0; z--) {
    for (let x = width - 1; x >= 0; x--) {
      const i = z * width + x;
      if (x < width - 1) tryN(i, i + 1, 1, 0);
      if (z < height - 1) { tryN(i, i + width, 0, 1); if (x < width - 1) tryN(i, i + width + 1, 1, 1); if (x > 0) tryN(i, i + width - 1, 1, 1); }
    }
    for (let x = 1; x < width; x++) tryN(z * width + x, z * width + x - 1, 1, 0);
  }
  const out = new Float32Array(width * height);
  for (let i = 0; i < out.length; i++) out[i] = Math.sqrt(len(i)) * cell;
  return out;
}

export function sampleGrid(grid, values, x, z) {
  const gx = Math.floor((x - grid.x0) / grid.cell), gz = Math.floor((z - grid.z0) / grid.cell);
  if (gx < 0 || gz < 0 || gx >= grid.width || gz >= grid.height) return -Infinity;
  return values[gz * grid.width + gx];
}

// ---------------------------------------------------------------- embers
/**
 * Fixed-size ember pool. Births sample the CURRENT transformed plate boundaries,
 * weighted by the same per-plate edge glow the shaders use. Points over terrain are rejected.
 */
export function createEmberPool(plates, motion, terrain, opts = {}) {
  let { birthsPerSecond = 40 } = opts;
  const {
    capacity = 192, lifeMin = 0.7, lifeMax = 1.5,
    upAcceleration = 1.6, initialUp = 0.25, drag = 0.6, lateralJitter = 0.18,
    fadeIn = 0.12, fadeOut = 0.45, lavaTop = 0.19, terrainClearance = 0.05,
    random = Math.random,
  } = opts;
  const pos = new Float32Array(capacity * 3);
  const vel = new Float32Array(capacity * 3);
  const age = new Float32Array(capacity);
  const life = new Float32Array(capacity);
  const alpha = new Float32Array(capacity);
  const alive = new Uint8Array(capacity);
  const free = Array.from({ length: capacity }, (_, i) => capacity - 1 - i);
  const weights = new Float64Array(plates.length);
  const tmp = { x: 0, z: 0 };
  let carry = 0;
  const stats = { born: 0, rejected: 0, recycled: 0 };

  function pickPlate() {
    let total = 0;
    for (let i = 0; i < plates.length; i++) {
      // edge mask: plate glow (relative velocity) * perimeter length
      weights[i] = motion.state[i * 4 + 3] * plates[i].perimeter * (plates[i].visibleFraction ?? 1);
      total += weights[i];
    }
    let r = random() * total;
    for (let i = 0; i < plates.length; i++) { r -= weights[i]; if (r <= 0) return i; }
    return plates.length - 1;
  }

  function spawn() {
    if (!free.length) return false;
    const p = pickPlate();
    const o = plates[p].outline, c = plates[p].centroid;
    const e = Math.floor(random() * o.length);
    const a = o[e], b = o[(e + 1) % o.length], t = random();
    motion.transformPoint(p, a.x + (b.x - a.x) * t - c.x, a.z + (b.z - a.z) * t - c.z, tmp);
    // reject births inside or under rock (top-down terrain occlusion)
    if (sampleGrid(terrain, terrain.heights, tmp.x, tmp.z) > lavaTop - terrainClearance) { stats.rejected++; return false; }
    const k = free.pop();
    pos[k * 3] = tmp.x; pos[k * 3 + 1] = lavaTop + 0.02; pos[k * 3 + 2] = tmp.z;
    vel[k * 3] = (random() - 0.5) * lateralJitter; vel[k * 3 + 1] = initialUp * (0.5 + random()); vel[k * 3 + 2] = (random() - 0.5) * lateralJitter;
    age[k] = 0; life[k] = lifeMin + (lifeMax - lifeMin) * random(); alive[k] = 1; alpha[k] = 0;
    stats.born++;
    return true;
  }

  function update(dt) {
    carry += birthsPerSecond * dt;
    let attempts = 0;
    while (carry >= 1 && attempts < 64) { carry -= 1; attempts++; spawn(); }
    if (carry > 4) carry = 4;
    const dragK = Math.exp(-drag * dt);
    for (let k = 0; k < capacity; k++) {
      if (!alive[k]) continue;
      age[k] += dt;
      if (age[k] >= life[k]) {
        alive[k] = 0; alpha[k] = 0; free.push(k); stats.recycled++;
        pos[k * 3 + 1] = -1000; // park far below the lake; alpha is already 0
        continue;
      }
      vel[k * 3 + 1] += upAcceleration * dt;
      vel[k * 3] *= dragK; vel[k * 3 + 2] *= dragK;
      pos[k * 3] += vel[k * 3] * dt; pos[k * 3 + 1] += vel[k * 3 + 1] * dt; pos[k * 3 + 2] += vel[k * 3 + 2] * dt;
      const a = age[k], rem = life[k] - a;
      alpha[k] = Math.min(1, a / fadeIn) * Math.min(1, rem / fadeOut); // fades to 0 before recycling
    }
  }

  function reset() {
    alive.fill(0); alpha.fill(0); free.length = 0; carry = 0;
    for (let i = capacity - 1; i >= 0; i--) { free.push(i); pos[i * 3 + 1] = -1000; }
  }
  reset();
  const setRate = r => { birthsPerSecond = Math.max(0, r); };
  return { pos, vel, age, life, alpha, alive, update, reset, setRate, stats, capacity };
}
