"""Tiny glTF-binary (.glb) reader/writer used by the GameForge asset pipeline.

No outside libraries beyond numpy. Reads a .glb into (json, bin bytes); writes one back; works out the
model's bounding box in its own metres (node transforms applied); and builds simple meshes from numpy
arrays (used for the procedural GameForge Originals).
"""
import json, struct
import numpy as np


def read(path_or_bytes):
    b = path_or_bytes if isinstance(path_or_bytes, (bytes, bytearray)) else open(path_or_bytes, 'rb').read()
    assert b[:4] == b'glTF', 'not a .glb'
    off, j, binb = 12, None, b''
    while off < len(b):
        n, t = struct.unpack('<II', b[off:off + 8])
        c = b[off + 8:off + 8 + n]
        if t == 0x4E4F534A:
            j = json.loads(c)
        elif t == 0x004E4942:
            binb = bytes(c)
        off += 8 + n
    return j, binb


def write(j, binb):
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * ((4 - len(js) % 4) % 4)
    binb = bytes(binb) + b'\0' * ((4 - len(binb) % 4) % 4)
    out = struct.pack('<II', len(js), 0x4E4F534A) + js
    if binb:
        out += struct.pack('<II', len(binb), 0x004E4942) + binb
    return b'glTF' + struct.pack('<II', 2, 12 + len(out)) + out


def embed_images(j, binb, base_dir):
    """Images stored next to the file (uri) go inside the .glb so it stands alone."""
    import os
    binb = bytearray(binb)
    for im in j.get('images', []):
        uri = im.get('uri')
        if not uri or uri.startswith('data:'):
            continue
        data = open(os.path.join(base_dir, uri), 'rb').read()
        while len(binb) % 4:
            binb.append(0)
        j.setdefault('bufferViews', []).append({'buffer': 0, 'byteOffset': len(binb), 'byteLength': len(data)})
        binb += data
        im.pop('uri')
        im['bufferView'] = len(j['bufferViews']) - 1
        im['mimeType'] = 'image/png' if uri.lower().endswith('.png') else 'image/jpeg'
    if j.get('buffers'):
        j['buffers'][0] = {'byteLength': len(binb)}
    else:
        j['buffers'] = [{'byteLength': len(binb)}]
    return j, bytes(binb)


def _qmat(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def _node_m(n):
    if 'matrix' in n:
        return np.array(n['matrix'], dtype=float).reshape(4, 4).T
    m = np.eye(4)
    s = np.array(n.get('scale', [1, 1, 1]), dtype=float)
    m[:3, :3] = _qmat(n.get('rotation', [0, 0, 0, 1])) * s
    m[:3, 3] = n.get('translation', [0, 0, 0])
    return m


def stats(j, binb):
    """Bounding box (min, max), triangle count and largest texture side."""
    lo, hi, tris = np.full(3, 1e9), np.full(3, -1e9), 0
    scene = j.get('scenes', [{}])[j.get('scene', 0)]

    def walk(i, pm):
        nonlocal lo, hi, tris
        n = j['nodes'][i]
        m = pm @ _node_m(n)
        if 'mesh' in n:
            for p in j['meshes'][n['mesh']]['primitives']:
                a = j['accessors'][p['attributes']['POSITION']]
                c = np.array([[a['min'][k] if s == 0 else a['max'][k] for k, s in enumerate(bits)]
                              for bits in [(x, y, z) for x in (0, 1) for y in (0, 1) for z in (0, 1)]], float)
                w = (m @ np.c_[c, np.ones(8)].T).T[:, :3]
                lo, hi = np.minimum(lo, w.min(0)), np.maximum(hi, w.max(0))
                if 'indices' in p:
                    tris += j['accessors'][p['indices']]['count'] // 3
                else:
                    tris += a['count'] // 3
        for c in n.get('children', []):
            walk(c, m)

    for r in scene.get('nodes', []):
        walk(r, np.eye(4))
    tex = 0
    for im in j.get('images', []):
        if 'bufferView' in im:
            bv = j['bufferViews'][im['bufferView']]
            d = binb[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
            if d[:8] == b'\x89PNG\r\n\x1a\n':
                w, h = struct.unpack('>II', d[16:24])
                tex = max(tex, w, h)
    return lo, hi, tris, tex


class MeshBuilder:
    """Collects primitives (flat-shaded triangles, one material each) and writes a .glb."""

    def __init__(self, name):
        self.name, self.mats, self.prims, self.bin = name, [], [], bytearray()
        self.views, self.accs = [], []

    def material(self, name, color, rough=0.85, metal=0.0, emissive=None, vcol=False):
        m = {'name': name, 'pbrMetallicRoughness': {'baseColorFactor': list(color) + [1.0] if len(color) == 3 else list(color),
                                                     'metallicFactor': metal, 'roughnessFactor': rough}}
        if emissive is not None:
            m['emissiveFactor'] = list(emissive)
        self.mats.append(m)
        return len(self.mats) - 1

    def _add(self, arr, comp, typ, target=None, minmax=False):
        data = np.ascontiguousarray(arr).tobytes()
        while len(self.bin) % 4:
            self.bin.append(0)
        v = {'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': len(data)}
        if target:
            v['target'] = target
        self.views.append(v)
        self.bin += data
        a = {'bufferView': len(self.views) - 1, 'componentType': comp, 'count': len(arr), 'type': typ}
        if minmax:
            a['min'] = [float(x) for x in arr.min(0)]
            a['max'] = [float(x) for x in arr.max(0)]
        self.accs.append(a)
        return len(self.accs) - 1

    def add_tris(self, tris, mat, colors=None):
        """tris: (n,3,3) float array. Flat normals. Optional per-vertex colours (n,3,3)."""
        tris = np.asarray(tris, dtype=np.float32).reshape(-1, 3, 3)
        if not len(tris):
            return
        nrm = np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0])
        nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
        pos = tris.reshape(-1, 3)
        nr = np.repeat(nrm, 3, axis=0).astype(np.float32)
        at = {'POSITION': self._add(pos, 5126, 'VEC3', 34962, True), 'NORMAL': self._add(nr, 5126, 'VEC3', 34962)}
        if colors is not None:
            at['COLOR_0'] = self._add(np.asarray(colors, np.float32).reshape(-1, 3), 5126, 'VEC3', 34962)
        self.prims.append({'attributes': at, 'material': mat})

    def glb(self, extras=None):
        j = {'asset': {'version': '2.0', 'generator': 'GameForge asset pipeline'},
             'scene': 0, 'scenes': [{'nodes': [0]}],
             'nodes': [{'name': self.name, 'mesh': 0}],
             'meshes': [{'name': self.name, 'primitives': self.prims}],
             'materials': self.mats, 'accessors': self.accs, 'bufferViews': self.views,
             'buffers': [{'byteLength': len(self.bin)}]}
        if extras:
            j['nodes'][0]['extras'] = extras
        return write(j, bytes(self.bin))
