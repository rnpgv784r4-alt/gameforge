# usage: python3 src/volcano/tools/colliders.py [model.glb] [out.json]   (defaults: models/volcano-v2.glb -> models/volcano-v2.colliders.json)
# Volcano V2 colliders: axis-aligned boxes in volcano-local space (metres), from the Rock heightfield,
# limited to the rock the lake route touches (4 rooted platforms + corridors between them). Run on the GLB.
import sys, json, math, numpy as np
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from glb import load, accessor, world_matrices
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..'))
GLB = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'models', 'volcano-v2.glb')
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(ROOT, 'models', 'volcano-v2.colliders.json')
C, Q = 0.5, 0.5        # cell size, height quantum (slopes floor to this)
LAKE_SKIP = 1.1          # local heights below this are lake level (game kill plane): no collider
BAND = 3.0               # metres around each platform top and hop corridor
js, binc = load(GLB); W = world_matrices(js)
rock = next(i for i, n in enumerate(js['nodes']) if n['name'] == 'Rock')
tris, tops = [], {}
for ci in js['nodes'][rock]['children']:
    n = js['nodes'][ci]; M = W[ci]; prim = js['meshes'][n['mesh']]['primitives'][0]
    P = accessor(js, binc, prim['attributes']['POSITION']).astype(float); P = (np.c_[P, np.ones(len(P))] @ M.T)[:, :3]
    I = accessor(js, binc, prim['indices']).reshape(-1, 3) if 'indices' in prim else np.arange(len(P)).reshape(-1, 3)
    T = P[I]; tris.append(T)
    if n['name'].startswith('Rooted_platform_'):
        nr = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); nr /= np.maximum(1e-9, np.linalg.norm(nr, axis=1))[:, None]
        up = nr[:, 1] > 0.94; y = T[up][:, :, 1].max(); V = T[up & (T[:, :, 1].min(1) > y - 0.35)].reshape(-1, 3)
        pts = np.unique(V[:, [0, 2]].round(4), axis=0); c = pts.mean(0); pts = pts[np.argsort(np.arctan2(pts[:, 1] - c[1], pts[:, 0] - c[0]))]
        tops[int(n['name'][-1])] = {'y': float(y), 'quad': pts.tolist()}
T = np.concatenate(tris)
quads = [np.array(tops[i]['quad']) for i in sorted(tops)]
def seg_d(p, a, b):
    ab = b - a; t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1); return np.linalg.norm(p - (a + t[..., None] * ab), axis=-1)
def inside(q, p):
    s = [(q[(m+1) % 4][0]-q[m][0])*(p[..., 1]-q[m][1]) - (q[(m+1) % 4][1]-q[m][1])*(p[..., 0]-q[m][0]) for m in range(4)]
    s = np.stack(s); return np.all(s >= 0, 0) | np.all(s <= 0, 0)
def dist_quad(q, p):
    d = np.min(np.stack([seg_d(p, q[m], q[(m+1) % 4]) for m in range(4)]), 0); return np.where(inside(q, p), 0, d)
lo = np.min([q.min(0) for q in quads], 0) - BAND - 1; hi = np.max([q.max(0) for q in quads], 0) + BAND + 1
nx, nz = int((hi[0] - lo[0]) / C) + 1, int((hi[1] - lo[1]) / C) + 1
gx, gz = np.meshgrid(lo[0] + (np.arange(nx) + .5) * C, lo[1] + (np.arange(nz) + .5) * C, indexing='ij'); G = np.stack([gx, gz], -1)
# band: near a platform, or near the segment joining consecutive platform centres (the hop corridors)
near = np.zeros((nx, nz), bool)
for q in quads: near |= dist_quad(q, G) <= BAND
for a, b in zip(quads[:-1], quads[1:]): near |= seg_d(G, a.mean(0), b.mean(0)) <= BAND + 2
def raster(lo, nx, nz, C):
    """exact max rock height per cell centre (barycentric), volcano-local"""
    gx, gz = np.meshgrid(lo[0] + (np.arange(nx) + .5) * C, lo[1] + (np.arange(nz) + .5) * C, indexing='ij')
    H = np.full((nx, nz), -99.0)
    for a, b, c in T:
        x0, z0 = np.minimum(np.minimum(a, b), c)[[0, 2]]; x1, z1 = np.maximum(np.maximum(a, b), c)[[0, 2]]
        i0, i1 = max(0, int((x0 - lo[0]) / C)), min(nx, int((x1 - lo[0]) / C) + 1); j0, j1 = max(0, int((z0 - lo[1]) / C)), min(nz, int((z1 - lo[1]) / C) + 1)
        if i0 >= i1 or j0 >= j1: continue
        v0, v1 = b - a, c - a; d00 = v0[0]**2 + v0[2]**2; d01 = v0[0]*v1[0] + v0[2]*v1[2]; d11 = v1[0]**2 + v1[2]**2; den = d00*d11 - d01*d01
        if abs(den) < 1e-12: continue
        px, pz = gx[i0:i1, j0:j1] - a[0], gz[i0:i1, j0:j1] - a[2]
        d20 = px*v0[0] + pz*v0[2]; d21 = px*v1[0] + pz*v1[2]; v = (d11*d20 - d01*d21) / den; w = (d00*d21 - d01*d20) / den; u = 1 - v - w
        ok = (u >= -1e-3) & (v >= -1e-3) & (w >= -1e-3); y = u*a[1] + v*b[1] + w*c[1]
        H[i0:i1, j0:j1] = np.where(ok, np.maximum(H[i0:i1, j0:j1], y), H[i0:i1, j0:j1])
    return H
H = raster(lo, nx, nz, C)
# top per cell: exact platform top inside a platform quad, else floored to Q; drop lake-level and out-of-band cells
top = np.floor(H / Q) * Q
for i, q in zip(sorted(tops), quads):   # exact deck height, but only where the cone's rock is not above the deck (decks are partly buried)
    m = inside(q, G) & (H <= tops[i]['y'] + 0.1); top[m] = tops[i]['y']
buried = {i: round(float(((inside(q, G)) & (H > tops[i]['y'] + 0.1)).sum() / max(1, inside(q, G).sum())), 2) for i, q in zip(sorted(tops), quads)}
top[(H < LAKE_SKIP) | ~near] = np.nan
# greedy merge: equal-top rectangles
used = np.isnan(top); boxes = []
for i in range(nx):
    for j in range(nz):
        if used[i, j]: continue
        t = top[i, j]; j2 = j
        while j2 + 1 < nz and not used[i, j2 + 1] and top[i, j2 + 1] == t: j2 += 1
        i2 = i
        while i2 + 1 < nx and all(not used[i2 + 1, jj] and top[i2 + 1, jj] == t for jj in range(j, j2 + 1)): i2 += 1
        used[i:i2 + 1, j:j2 + 1] = True
        boxes.append([round(lo[0] + i*C, 3), round(lo[1] + j*C, 3), round(lo[0] + (i2 + 1)*C, 3), round(lo[1] + (j2 + 1)*C, 3), round(float(t), 3)])
# camera / projectile blocker: max rock height on a 0.5 m grid over ALL rock (cone, platforms, background peaks),
# in 0.1 m steps (-1 = no rock). The game treats a point below it as inside the mountain (camera arm, shots).
RC = 0.5; rlo = T[:, :, [0, 2]].reshape(-1, 2).min(0) - 1; rhi = T[:, :, [0, 2]].reshape(-1, 2).max(0) + 1
rnx, rnz = int((rhi[0] - rlo[0]) / RC) + 1, int((rhi[1] - rlo[1]) / RC) + 1
# max over the cell's centre and its 4 neighbours' centres (a little conservative at cell edges)
RH0 = raster(rlo, rnx, rnz, RC); RH = RH0.copy()
for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)): RH = np.maximum(RH, np.roll(np.roll(RH0, di, 0), dj, 1))
RH = np.where(RH < 0.3, -1, RH)
rock = {'x0': round(float(rlo[0]), 2), 'z0': round(float(rlo[1]), 2), 'cell': RC, 'nx': rnx, 'nz': rnz,
        'h64': __import__('base64').b64encode(bytes(min(254, int(round(v * 10))) if v >= 0 else 255 for v in RH.ravel())).decode()}
# h64: base64 bytes, index i*nz + j, height in decimetres (255 = no rock)
out = {'about': 'Volcano V2 colliders, volcano-local metres: [minX, minZ, maxX, maxZ, topY]; each box runs from the lake (y 0) up to topY. '
                'Made by src/volcano/tools/colliders.py from models/volcano-v2.glb (rock the lake route touches; slopes floored to 0.25 m).',
       'cell': C, 'bottom': 0.0, 'platforms': {str(i): tops[i] for i in sorted(tops)}, 'boxes': boxes, 'rock': rock, 'buried': {str(k): v for k, v in buried.items()}}
json.dump(out, open(OUT, 'w'), separators=(',', ':'))
print('deck fraction buried in rock', buried); print('cells', int((~np.isnan(top)).sum()), 'boxes', len(boxes), 'bytes', len(json.dumps(out, separators=(",", ":"))))
