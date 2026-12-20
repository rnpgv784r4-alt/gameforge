"""GameForge Originals: procedural lava-world models (flat-shaded, low-poly, vertex-coloured).

Each maker returns a MeshBuilder; build_assets.py writes them to assets/models/<id>.glb.
Everything sits on the ground at y=0 with its middle at x=z=0, sized in metres next to PIP (1.6 m tall).
"""
import numpy as np
from glb import MeshBuilder

# ---------- small helpers ----------

def _hash(ix, iy, iz, seed):
    h = (ix * 374761393 + iy * 668265263 + iz * 2147483647 + seed * 144665) & 0xffffffff
    h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
    return ((h ^ (h >> 16)) & 0xffff) / 65535.0


def noise3(p, seed=1):
    """Smooth value noise, p: (n,3) -> (n,) in 0..1."""
    p = np.asarray(p, float)
    i = np.floor(p).astype(np.int64)
    f = p - i
    f = f * f * (3 - 2 * f)
    out = np.zeros(len(p))
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                h = np.array([_hash(a, b, c, seed) for a, b, c in i + [dx, dy, dz]])
                out += w * h
    return out


def fbm(p, seed=1, oct=3):
    s, a, t = 0, 0.5, 0
    for o in range(oct):
        s += a * noise3(np.asarray(p) * (2 ** o), seed + o * 17)
        t += a
        a *= 0.5
    return s / t


def icosphere(sub=2):
    t = (1 + 5 ** 0.5) / 2
    v = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
         (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    v = [np.array(x, float) / np.linalg.norm(x) for x in v]
    for _ in range(sub):
        cache, nf = {}, []

        def mid(a, b):
            k = (min(a, b), max(a, b))
            if k not in cache:
                m = v[a] + v[b]
                v.append(m / np.linalg.norm(m))
                cache[k] = len(v) - 1
            return cache[k]
        for a, b, c in f:
            ab, bc, ca = mid(a, b), mid(b, c), mid(c, a)
            nf += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
        f = nf
    return np.array(v), np.array(f)


def tris_of(v, f):
    return v[f]


def face_cols(tris, fn):
    """fn(centre (n,3), normal (n,3)) -> colours (n,3); expanded to the 3 corners."""
    c = tris.mean(1)
    n = np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0])
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    return np.repeat(fn(c, n)[:, None, :], 3, axis=1)


def mix(a, b, t):
    a, b = np.array(a, float), np.array(b, float)
    return a + (b - a) * np.clip(t, 0, 1)[:, None]


def srgb(h):
    h = h.lstrip('#')
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)  # vertex colours are linear in glTF


ROCK_D, ROCK_L, ASH = srgb('#3b2a26'), srgb('#7a5a4c'), srgb('#9a8f88')
GLOW = (1.0, 0.27, 0.03)


def rock_shape(size, seed, top=None, sub=3, rough=0.28, flat_bottom=True):
    """A lumpy boulder (sx, sy, sz) sitting on y=0. top: flatten everything above this fraction of the height."""
    v, f = icosphere(sub)
    n = fbm(v * 1.7 + seed * 3.1, seed, 3)
    v = v * (1 + (n - 0.5) * 2 * rough)[:, None]
    v = v * np.array(size) / 2
    v[:, 1] += size[1] / 2
    if flat_bottom:
        v[:, 1] = np.maximum(v[:, 1], 0)
    if top is not None:
        cap = size[1] * top
        v[:, 1] = np.minimum(v[:, 1], cap + (fbm(v * 3, seed + 5, 2) - 0.5) * 0.04)
    return tris_of(v, f)


def rock_cols(tris, seed, base=ROCK_D, light=ROCK_L, top_col=None):
    def fn(c, n):
        t = fbm(c * 1.3, seed + 9, 2)
        col = mix(base, light, t * 0.9)
        if top_col is not None:
            col = np.where((n[:, 1] > 0.75)[:, None], mix(col, top_col, np.full(len(c), 0.55)), col)
        return col
    return face_cols(tris, fn)


def split_glow(tris, seed, amount=0.18, scale=1.6):
    """Pick faces in noise 'valleys' to become glowing lava veins."""
    c = tris.mean(1)
    t = fbm(c * scale, seed + 33, 3)
    lim = np.quantile(t, amount)
    return t <= lim


def prism(n, r, h, y0=0.0, jitter=0.0, seed=1, top_tilt=0.0):
    a = np.linspace(0, 2 * np.pi, n, endpoint=False) + seed * 0.3
    rr = r * (1 + (np.array([_hash(i, seed, 3, 7) for i in range(n)]) - 0.5) * jitter)
    ring = np.c_[np.cos(a) * rr, np.zeros(n), np.sin(a) * rr]
    bot = ring + [0, y0, 0]
    top = ring + [0, y0 + h, 0]
    top[:, 1] += ring[:, 0] * top_tilt
    out = []
    for i in range(n):
        j = (i + 1) % n
        out += [[bot[i], top[j], top[i]], [bot[i], bot[j], top[j]]]
        out += [[top[i], top[j], [0, y0 + h, 0]], [bot[i], [0, y0, 0], bot[j]]]
    return np.array(out, float)


def box(cx, cy, cz, sx, sy, sz):
    x0, x1, y0, y1, z0, z1 = cx - sx / 2, cx + sx / 2, cy, cy + sy, cz - sz / 2, cz + sz / 2
    p = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]
    q = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 4, 7, 3), (1, 2, 6, 5), (3, 7, 6, 2), (0, 1, 5, 4)]
    out = []
    for a, b, c, d in q:
        out += [[p[a], p[b], p[c]], [p[a], p[c], p[d]]]
    return np.array(out, float)


def cone(r0, r1, h, n=10, y0=0.0):
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    b = np.c_[np.cos(a) * r0, np.full(n, y0), np.sin(a) * r0]
    t = np.c_[np.cos(a) * r1, np.full(n, y0 + h), np.sin(a) * r1]
    out = []
    for i in range(n):
        j = (i + 1) % n
        out += [[b[i], t[j], t[i]], [b[i], b[j], t[j]], [t[i], t[j], [0, y0 + h, 0]], [b[i], [0, y0, 0], b[j]]]
    return np.array(out, float)


def disc(r, y, n=20, jitter=0.0, seed=1):
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    rr = r * (1 + (np.array([_hash(i, seed, 1, 2) for i in range(n)]) - 0.5) * jitter)
    p = np.c_[np.cos(a) * rr, np.full(n, y), np.sin(a) * rr]
    return np.array([[p[i], [0, y, 0], p[(i + 1) % n]] for i in range(n)], float)


def rot_y(t, ang):
    c, s = np.cos(ang), np.sin(ang)
    m = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    return t @ m.T


def tilt(t, ax, az):
    cx, sx, cz, sz = np.cos(ax), np.sin(ax), np.cos(az), np.sin(az)
    mx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    mz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return t @ (mz @ mx).T


def flat(col, n):
    return np.repeat(np.repeat(np.array(col, float)[None, None, :], 3, axis=1), n, axis=0)


# ---------- the models ----------

def _rockmesh(name, size, seed, top=None, glow=0.0, top_col=None):
    m = MeshBuilder(name)
    rock = m.material('Rock', (1, 1, 1), 0.92, vcol=True)
    t = rock_shape(size, seed, top=top)
    if glow > 0:
        g = split_glow(t, seed, glow)
        lava = m.material('Lava', (0.5, 0.08, 0.02), 0.5, emissive=GLOW)
        m.add_tris(t[~g], rock, rock_cols(t[~g], seed, top_col=top_col))
        m.add_tris(t[g], lava)
    else:
        m.add_tris(t, rock, rock_cols(t, seed, top_col=top_col))
    return m


def volcanic_rock_s():
    return _rockmesh('volcanic-rock-small', (1.1, 0.8, 1.0), 3)


def volcanic_rock_m():
    return _rockmesh('volcanic-rock-medium', (2.6, 1.4, 2.3), 5, top=0.85, top_col=ASH)


def volcanic_rock_l():
    return _rockmesh('volcanic-rock-large', (4.6, 2.2, 4.2), 8, top=0.82, top_col=ASH)


def lava_rock():
    return _rockmesh('lava-rock', (1.6, 1.2, 1.5), 12, glow=0.28)


def ember_boulder():
    return _rockmesh('ember-boulder', (3.2, 1.6, 3.0), 14, top=0.8, glow=0.12, top_col=ASH)


def stepping_stone():
    return _rockmesh('stepping-stone', (2.6, 0.6, 2.2), 21, top=0.7, top_col=ASH)


def basalt(h, name, seed):
    m = MeshBuilder(name)
    rock = m.material('Basalt', (1, 1, 1), 0.88, vcol=True)
    t = prism(6, 1.15, h, jitter=0.12, seed=seed)
    m.add_tris(t, rock, face_cols(t, lambda c, n: np.where((n[:, 1] > 0.7)[:, None], mix(srgb('#4a3c3a'), ASH, np.full(len(c), 0.5)),
                                                               mix(srgb('#2a2224'), srgb('#4a3c3a'), fbm(c * 2, seed, 2)))))
    return m


def basalt_cluster():
    m = MeshBuilder('basalt-cluster')
    rock = m.material('Basalt', (1, 1, 1), 0.88, vcol=True)
    parts = []
    for (x, z, h, r) in [(0, 0, 1.6, 1.15), (1.9, 0.5, 1.2, 1.0), (-1.3, 1.6, 1.0, 1.0), (0.4, -1.9, 1.4, 1.05), (-1.8, -1.0, 0.8, 0.95)]:
        parts.append(prism(6, r, h, jitter=0.1, seed=int(h * 10)) + [x, 0, z])
    t = np.concatenate(parts)
    m.add_tris(t, rock, face_cols(t, lambda c, n: np.where((n[:, 1] > 0.7)[:, None], mix(srgb('#4a3c3a'), ASH, np.full(len(c), 0.5)),
                                                               mix(srgb('#2a2224'), srgb('#4a3c3a'), fbm(c * 2, 4, 2)))))
    return m


def crumbling_slab():
    m = MeshBuilder('crumbling-slab')
    rock = m.material('Rock', (1, 1, 1), 0.92, vcol=True)
    lava = m.material('Lava', (0.5, 0.08, 0.02), 0.5, emissive=GLOW)
    parts = []
    for i, (x, z) in enumerate([(-0.66, -0.66), (0.66, -0.66), (-0.66, 0.66), (0.66, 0.66)]):
        parts.append(rock_shape((1.25, 0.55, 1.25), 40 + i, top=0.75, sub=2, rough=0.18) + [x, 0, z])
    t = np.concatenate(parts)
    m.add_tris(t, rock, rock_cols(t, 41, top_col=ASH))
    m.add_tris(box(0, 0.02, 0, 2.6, 0.06, 0.08), lava)
    m.add_tris(box(0, 0.02, 0, 0.08, 0.06, 2.6), lava)
    return m


def crater():
    m = MeshBuilder('lava-crater')
    rock = m.material('Rock', (1, 1, 1), 0.92, vcol=True)
    lava = m.material('Lava', (0.5, 0.08, 0.02), 0.5, emissive=GLOW)
    parts = []
    for i in range(9):
        a = i / 9 * 2 * np.pi
        parts.append(rot_y(rock_shape((1.9, 1.0 + 0.4 * _hash(i, 2, 3, 4), 1.3), 50 + i, sub=2), -a) + [np.cos(a) * 2.2, 0, np.sin(a) * 2.2])
    t = np.concatenate(parts)
    m.add_tris(t, rock, rock_cols(t, 51))
    m.add_tris(disc(2.0, 0.35, 18, 0.15, 3), lava)
    return m


def geyser():
    m = MeshBuilder('lava-geyser')
    rock = m.material('Rock', (1, 1, 1), 0.92, vcol=True)
    lava = m.material('Lava', (0.5, 0.1, 0.02), 0.5, emissive=GLOW)
    t = cone(1.4, 0.55, 0.9, 12)
    t = t + (fbm(t.reshape(-1, 3) * 2, 61, 2).reshape(t.shape[0], 3, 1) - 0.5) * 0.25 * np.array([1, 0, 1])
    m.add_tris(t, rock, rock_cols(t, 61))
    m.add_tris(disc(0.5, 0.92, 12), lava)
    return m


def lava_pool():
    m = MeshBuilder('lava-pool')
    lava = m.material('Lava', (0.5, 0.08, 0.02), 0.45, emissive=GLOW)
    rim = m.material('Rock', (1, 1, 1), 0.92, vcol=True)
    t = disc(1.8, 0.06, 22, 0.2, 5)
    m.add_tris(t, lava)
    ring = []
    for i in range(12):
        a = i / 12 * 2 * np.pi
        ring.append(rock_shape((0.7, 0.3, 0.6), 70 + i, sub=1) + [np.cos(a) * 1.85, 0, np.sin(a) * 1.85])
    r = np.concatenate(ring)
    m.add_tris(r, rim, rock_cols(r, 71))
    return m


def lava_river():
    m = MeshBuilder('lava-river')
    lava = m.material('Lava', (0.5, 0.08, 0.02), 0.45, emissive=GLOW)
    crust = m.material('Crust', (1, 1, 1), 0.9, vcol=True)
    xs = np.linspace(-5, 5, 21)
    w = 1.25 + 0.2 * np.sin(xs * 1.3)
    out = []
    for i in range(len(xs) - 1):
        a, b = xs[i], xs[i + 1]
        out += [[[a, 0.05, -w[i]], [b, 0.05, w[i + 1]], [b, 0.05, -w[i + 1]]], [[a, 0.05, -w[i]], [a, 0.05, w[i]], [b, 0.05, w[i + 1]]]]
    m.add_tris(np.array(out), lava)
    bits = []
    for i in range(7):
        x = -4.2 + i * 1.4
        bits.append(rock_shape((0.6, 0.12, 0.4), 80 + i, sub=1, rough=0.3) + [x, 0.03, (_hash(i, 1, 1, 9) - 0.5) * 1.2])
    c = np.concatenate(bits)
    m.add_tris(c, crust, rock_cols(c, 81))
    return m


def obsidian_spikes():
    m = MeshBuilder('obsidian-spikes')
    obs = m.material('Obsidian', (0.08, 0.06, 0.12), 0.2, 0.3)
    lava = m.material('Lava', (0.5, 0.08, 0.02), 0.5, emissive=GLOW)
    parts = []
    for i, (x, z, h, ax, az) in enumerate([(0, 0, 1.6, 0, 0), (0.5, 0.2, 1.1, 0.2, -0.3), (-0.45, 0.3, 1.2, 0.25, 0.3), (0.1, -0.5, 0.9, -0.35, 0.1), (-0.3, -0.35, 0.8, -0.2, 0.35)]):
        parts.append(tilt(cone(0.32, 0.02, h, 5), ax, az) + [x, 0, z])
    m.add_tris(np.concatenate(parts), obs)
    m.add_tris(disc(0.75, 0.02, 10, 0.2, 2), lava)
    return m


def magma_crystals():
    m = MeshBuilder('magma-crystals')
    cry = m.material('Crystal', (1.0, 0.45, 0.15), 0.3, emissive=(0.9, 0.25, 0.05))
    rock = m.material('Rock', (1, 1, 1), 0.92, vcol=True)
    base = rock_shape((1.4, 0.4, 1.2), 91, sub=2)
    m.add_tris(base, rock, rock_cols(base, 91))
    parts = []
    for (x, z, h, ax, az) in [(0, 0, 1.3, 0, 0), (0.35, 0.1, 0.9, 0.1, -0.4), (-0.3, 0.2, 0.8, 0.3, 0.35), (0.05, -0.35, 0.7, -0.4, 0)]:
        c = prism(6, 0.16, h * 0.8, jitter=0)
        tip = cone(0.16, 0.0, h * 0.25, 6, h * 0.8)
        parts.append(tilt(np.concatenate([c, tip]), ax, az) + [x, 0.2, z])
    m.add_tris(np.concatenate(parts), cry)
    return m


def charred_tree():
    m = MeshBuilder('charred-tree')
    wood = m.material('Charred wood', (0.09, 0.07, 0.07), 0.95)
    ember = m.material('Embers', (1.0, 0.4, 0.1), 0.5, emissive=(0.7, 0.2, 0.03))
    parts = [cone(0.32, 0.18, 2.6, 7)]
    for (h, ang, ln, up) in [(1.4, 0.4, 1.1, 0.7), (1.9, 2.6, 0.9, 0.6), (2.3, 4.4, 0.7, 0.9), (1.1, 5.4, 0.8, 0.5)]:
        br = tilt(cone(0.12, 0.03, ln, 5), 0, -(1.5708 - up))
        parts.append(rot_y(br, ang) + [0, h, 0])
    m.add_tris(np.concatenate(parts), wood)
    m.add_tris(box(0.0, 1.0, 0.29, 0.1, 0.5, 0.06), ember)
    return m


def ember_torch():
    m = MeshBuilder('ember-torch')
    post = m.material('Stone', (1, 1, 1), 0.9, vcol=True)
    fire = m.material('Fire', (1.0, 0.55, 0.15), 0.5, emissive=(1.0, 0.45, 0.08))
    t = np.concatenate([prism(5, 0.22, 1.5, seed=3), cone(0.42, 0.5, 0.3, 6, 1.5)])
    m.add_tris(t, post, rock_cols(t, 101))
    m.add_tris(tilt(cone(0.3, 0.0, 0.7, 6, 1.75), 0.05, 0.08), fire)
    return m


def rock_arch():
    m = MeshBuilder('rock-bridge')
    rock = m.material('Rock', (1, 1, 1), 0.92, vcol=True)
    parts = []
    n = 9
    for i in range(n):
        a = np.pi * i / (n - 1)
        x, y = -np.cos(a) * 3.2, np.sin(a) * 1.8
        parts.append(rock_shape((1.4, 0.9, 1.8), 110 + i, sub=2, rough=0.2, flat_bottom=False) + [x, y, 0])
    t = np.concatenate(parts)
    t[:, :, 1] = np.maximum(t[:, :, 1], 0)
    m.add_tris(t, rock, rock_cols(t, 111, top_col=ASH))
    return m


def lava_mushroom():
    m = MeshBuilder('lava-mushroom')
    stem = m.material('Stem', (0.95, 0.85, 0.7), 0.8)
    cap = m.material('Cap', (0.85, 0.12, 0.05), 0.5, emissive=(0.25, 0.03, 0.0))
    dots = m.material('Spots', (1.0, 0.9, 0.5), 0.5, emissive=(0.5, 0.4, 0.1))
    m.add_tris(cone(0.35, 0.28, 0.9, 8), stem)
    v, f = icosphere(2)
    v = v[f] * [1.2, 0.55, 1.2]
    v = v[v[:, :, 1].min(1) >= -0.05] + [0, 0.85, 0]
    m.add_tris(v, cap)
    for i in range(6):
        a = i / 6 * 2 * np.pi
        m.add_tris(disc(0.14, 0, 6) @ np.array([[1, 0, 0], [0, 1, 0], [0, 0, 1]]) * 1 + [np.cos(a) * 0.75, 1.22, np.sin(a) * 0.75], dots)
    return m


def treasure_chest():
    m = MeshBuilder('treasure-chest')
    wood = m.material('Wood', (0.55, 0.3, 0.12), 0.8)
    gold = m.material('Gold', (1.0, 0.78, 0.2), 0.35, 0.8, emissive=(0.15, 0.1, 0.0))
    m.add_tris(box(0, 0, 0, 1.0, 0.55, 0.7), wood)
    m.add_tris(prism(8, 0.36, 1.0, jitter=0) @ np.array([[0, 1, 0], [1, 0, 0], [0, 0, 1]]).T * [1, 1, 1] + [-0.5, 0.55, 0], wood)
    for x in (-0.38, 0.38):
        m.add_tris(box(x, 0, 0, 0.08, 0.95, 0.74), gold)
    m.add_tris(box(0, 0.4, 0.36, 0.18, 0.2, 0.06), gold)
    return m


def smoke_plume():
    m = MeshBuilder('smoke-plume')
    sm = m.material('Smoke', (0.35, 0.33, 0.33, 1.0), 1.0)
    v, f = icosphere(1)
    parts = []
    for i, (x, y, z, r) in enumerate([(0, 0.6, 0, 0.7), (0.3, 1.5, 0.1, 0.85), (-0.2, 2.5, -0.1, 1.0), (0.25, 3.6, 0.2, 1.15)]):
        parts.append(v[f] * r + [x, y, z])
    m.add_tris(np.concatenate(parts), sm)
    return m


ORIGINALS = [
    # id, maker, name, category, default behaviour, other behaviours, worlds
    ('volcanic-rock-small', volcanic_rock_s, 'Volcanic Rock (small)', 'terrain', 'solid', ['deco', 'platform', 'danger', 'crumble'], ['lava']),
    ('volcanic-rock-medium', volcanic_rock_m, 'Volcanic Rock', 'terrain', 'platform', ['solid', 'deco', 'move', 'bounce', 'crumble', 'danger'], ['lava']),
    ('volcanic-rock-large', volcanic_rock_l, 'Big Volcanic Rock', 'terrain', 'platform', ['solid', 'deco', 'move', 'crumble'], ['lava']),
    ('lava-rock', lava_rock, 'Glowing Lava Rock', 'obstacles', 'danger', ['deco', 'solid', 'platform'], ['lava']),
    ('ember-boulder', ember_boulder, 'Ember Boulder', 'platforms', 'platform', ['solid', 'deco', 'move', 'bounce', 'crumble', 'danger'], ['lava']),
    ('stepping-stone', stepping_stone, 'Stepping Stone', 'platforms', 'platform', ['move', 'bounce', 'crumble', 'deco'], ['lava', 'jungle', 'haunted']),
    ('basalt-column-1', lambda: basalt(1.0, 'basalt-column-1', 1), 'Basalt Column (short)', 'platforms', 'platform', ['solid', 'move', 'bounce', 'crumble', 'deco'], ['lava']),
    ('basalt-column-2', lambda: basalt(2.2, 'basalt-column-2', 2), 'Basalt Column', 'platforms', 'platform', ['solid', 'move', 'crumble', 'deco'], ['lava']),
    ('basalt-column-3', lambda: basalt(3.6, 'basalt-column-3', 3), 'Basalt Column (tall)', 'platforms', 'platform', ['solid', 'crumble', 'deco'], ['lava']),
    ('basalt-cluster', basalt_cluster, 'Basalt Cluster', 'terrain', 'platform', ['solid', 'deco'], ['lava']),
    ('crumbling-slab', crumbling_slab, 'Crumbling Slab', 'platforms', 'crumble', ['platform', 'move', 'deco'], ['lava']),
    ('rock-bridge', rock_arch, 'Rock Bridge', 'platforms', 'platform', ['solid', 'deco'], ['lava', 'jungle']),
    ('lava-crater', crater, 'Lava Crater', 'terrain', 'solid', ['deco', 'platform'], ['lava']),
    ('lava-geyser', geyser, 'Lava Geyser', 'interactive', 'bounce', ['platform', 'danger', 'deco'], ['lava']),
    ('lava-mushroom', lava_mushroom, 'Lava Mushroom', 'interactive', 'bounce', ['platform', 'deco', 'danger'], ['lava', 'haunted', 'jungle']),
    ('lava-pool', lava_pool, 'Lava Pool', 'obstacles', 'danger', ['deco'], ['lava']),
    ('lava-river', lava_river, 'Lava River', 'obstacles', 'danger', ['deco'], ['lava']),
    ('obsidian-spikes', obsidian_spikes, 'Obsidian Spikes', 'obstacles', 'danger', ['solid', 'deco'], ['lava', 'haunted']),
    ('magma-crystals', magma_crystals, 'Magma Crystals', 'decorations', 'deco', ['solid', 'danger'], ['lava', 'space']),
    ('charred-tree', charred_tree, 'Charred Tree', 'vegetation', 'deco', ['solid'], ['lava', 'haunted']),
    ('ember-torch', ember_torch, 'Ember Torch', 'decorations', 'deco', ['solid'], ['lava', 'haunted', 'jungle']),
    ('smoke-plume', smoke_plume, 'Smoke Plume', 'effects', 'deco', [], ['lava']),
    ('treasure-chest', treasure_chest, 'Treasure Chest', 'collectibles', 'coin', ['deco', 'goal', 'solid'], ['lava', 'jungle', 'haunted', 'candy', 'snow', 'city', 'space']),
]
