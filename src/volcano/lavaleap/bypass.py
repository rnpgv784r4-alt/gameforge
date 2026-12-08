# Can a player reach the crater rim from the lake side without standing on rooted platforms P2..P4?
# Standable = footprint (r 0.4) top whose flattest near-top cell has slope <= 0.5 (the engine's rule).
# Moves: walk to a neighbour cell (rise <= 0.45, not into steep rock); jump to any standable cell within the
# single-jump envelope (rise <= 2.4 within 4.3 m .. 6.3 m on the flat), or the double jump (rise <= 4.5 within 8 m).
import os, json, numpy as np, collections, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from envelope import reach
M = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ter.json'))); W, H, C = M['w'], M['h'], M['cell']
f = lambda k: np.fromfile(os.path.join(os.path.dirname(os.path.abspath(__file__)), f'ter_{k}.bin'), np.float32).reshape(H, W)
h, nx, ny, nz = f('heights'), f('nx'), f('ny'), f('nz'); h[~np.isfinite(h)] = -9
sl = np.hypot(nx, nz) / np.maximum(0.05, ny); sl[h < -8] = 9
r = 2  # 0.4 m / 0.25 -> footprint offsets within ~0.5 m
offs = [(dz, dx) for dz in range(-r, r + 1) for dx in range(-r, r + 1) if (dz * dz + dx * dx) <= (r + 0.5) ** 2]
top = np.full_like(h, -9)
for dz, dx in offs: top = np.maximum(top, np.roll(np.roll(h, dz, 0), dx, 1))
flat = np.full_like(h, 9)
for dz, dx in offs:
    hh = np.roll(np.roll(h, dz, 0), dx, 1); ss = np.roll(np.roll(sl, dz, 0), dx, 1)
    flat = np.where(hh >= top - 0.2, np.minimum(flat, ss), flat)
LIVE = 0.91 + (M['lavaTop'] - 0.19)    # local height above killY
stand = (flat <= 0.5) & (top > LIVE)
def xz(i, j): return M['x0'] + (j + 0.5) * C, M['z0'] + (i + 0.5) * C
plat = {2: ([(0.87, 10.97), (4.91, 9.84), (6.36, 15.05), (2.31, 16.17)], 5.0), 3: ([(4.78, 6.27), (7.32, 2.93), (11.62, 6.2), (9.08, 9.54)], 7.5),
        4: ([(4.19, 2.31), (4.4, -1.88), (9.79, -1.61), (9.58, 2.58)], 10.0)}
def inpoly(x, z, P):
    c = False
    for k in range(len(P)):
        (x1, z1), (x2, z2) = P[k], P[k - 1]
        if (z1 > z) != (z2 > z) and x < (x2 - x1) * (z - z1) / (z2 - z1) + x1: c = not c
    return c
ii, jj = np.nonzero(stand); pts = np.array([xz(i, j) for i, j in zip(ii, jj)]); tops = top[ii, jj]
banned = np.array([any(inpoly(x, z, P) and abs(t - y) < 0.4 for P, y in plat.values()) for (x, z), t in zip(pts, tops)])
print('standable cells', len(ii), 'on P2..P4', banned.sum())
# sample every 2nd cell for the jump graph (0.5 m)
keep = ((ii % 2 == 0) & (jj % 2 == 0)) & ~banned
P, T = pts[keep], tops[keep]
from scipy.spatial import cKDTree
tree = cKDTree(P)
def search(double):
    env = [(rise, reach(rise) if not double else max((reach(rise, True, dj_at=k * 0.05) or 0) for k in range(1, 18))) for rise in np.arange(-6, 4.6, 0.25)]
    env = [(a, b) for a, b in env if b]
    start = np.nonzero((T < 3.4) & (np.hypot(P[:, 0] + 5.3, P[:, 1] - 15.6) < 3))[0]   # standing on P1
    seen = np.zeros(len(P), bool); q = collections.deque(start); seen[start] = True
    while q:
        a = q.popleft()
        for b in tree.query_ball_point(P[a], 9.0 if double else 6.5):
            if seen[b]: continue
            d = np.hypot(*(P[b] - P[a])); rise = T[b] - T[a]
            ok = any(abs(r_ - rise) <= 0.125 and d - 0.8 <= R_ for r_, R_ in env) or (d < 0.6 and rise <= 0.45)
            if ok: seen[b] = True; q.append(b)
    rim = seen & (T > 11.0) & (np.hypot(P[:, 0], P[:, 1]) < 6)
    return seen.sum(), T[seen].max(), rim.sum()
for dbl in (False, True):
    n, mx, rim = search(dbl)
    print(f"{'with air jump' if dbl else 'single jumps '}: reachable standable spots from P1 without P2-P4: {n}, highest {mx:.2f} m, crater-rim spots (>11 m, <6 m from centre): {rim}")
