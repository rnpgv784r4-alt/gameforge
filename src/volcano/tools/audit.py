import sys, collections
import numpy as np
sys.path.insert(0, __import__("os").path.dirname(__file__))
from glb import load, accessor, world_matrices

js, binc = load(sys.argv[1])
nodes = js["nodes"]
print("asset", js["asset"])
print("extensionsUsed", js.get("extensionsUsed"))
print("nodes", len(nodes), "meshes", len(js["meshes"]), "materials", len(js.get("materials", [])),
      "anims", len(js.get("animations", [])), "textures", len(js.get("textures", [])), "images", len(js.get("images", [])))

# hierarchy (summarised)
def show(i, d=0):
    n = nodes[i]
    kids = n.get("children", [])
    print("  " * d + f"{n.get('name')} mesh={n.get('mesh')} kids={len(kids)}")
    if d < 2 and len(kids) <= 12:
        for c in kids: show(c, d + 1)
    elif kids:
        names = collections.Counter(nodes[c].get("name", "").rstrip("0123456789._") for c in kids)
        print("  " * (d + 1) + f"... {dict(names)}")
for s in js["scenes"][0]["nodes"]:
    show(s)

# attributes per mesh
attrsets = collections.Counter()
for m in js["meshes"]:
    for p in m["primitives"]:
        attrsets[tuple(sorted(p["attributes"].keys()))] += 1
print("attribute sets:")
for k, v in attrsets.items(): print("  ", v, k)

print("materials:")
for m in js.get("materials", []):
    pbr = m.get("pbrMetallicRoughness", {})
    print("  ", m.get("name"), "base", pbr.get("baseColorFactor"), "rough", pbr.get("roughnessFactor"),
          "metal", pbr.get("metallicFactor"), "emis", m.get("emissiveFactor"), m.get("extensions"))

# bounds in world space per top group
W = world_matrices(js)
parent = {}
for i, n in enumerate(nodes):
    for c in n.get("children", []): parent[c] = i
def group(i):
    while i in parent and nodes[parent[i]].get("name") != "Volcano_V2":
        i = parent[i]
    return nodes[i].get("name")
gb = {}
tris = collections.Counter(); verts = collections.Counter(); draws = collections.Counter()
for i, n in enumerate(nodes):
    if "mesh" not in n: continue
    g = group(i)
    for p in js["meshes"][n["mesh"]]["primitives"]:
        pos = accessor(js, binc, p["attributes"]["POSITION"]).astype(np.float64)
        wp = (W[i][:3, :3] @ pos.T).T + W[i][:3, 3]
        lo, hi = wp.min(0), wp.max(0)
        if g in gb:
            gb[g] = (np.minimum(gb[g][0], lo), np.maximum(gb[g][1], hi))
        else:
            gb[g] = (lo, hi)
        cnt = js["accessors"][p["indices"]]["count"] if "indices" in p else len(pos)
        tris[g] += cnt // 3; verts[g] += len(pos); draws[g] += 1
for g, (lo, hi) in gb.items():
    print(f"bounds {g}: min {lo.round(2)} max {hi.round(2)} size {(hi-lo).round(2)}  tris {tris[g]} verts {verts[g]} drawcalls {draws[g]}")
print("total draw calls (primitives):", sum(draws.values()), "tris", sum(tris.values()))

# check attribute ranges for named channels on rock
for i, n in enumerate(nodes):
    if "mesh" not in n or group(i) != "Rock": continue
    for p in js["meshes"][n["mesh"]]["primitives"]:
        for k, a in p["attributes"].items():
            if k in ("POSITION", "NORMAL"): continue
            arr = accessor(js, binc, a)
            print(f"  {n.get('name')} {k} {js['accessors'][a]['type']} {js['accessors'][a]['componentType']} min {arr.min(0).round(3)} max {arr.max(0).round(3)}")
    break

# animations
anims = js.get("animations", [])
targets = collections.Counter(); paths = collections.Counter(); durs = []
interp = collections.Counter(); loopmismatch = []
for a in anims:
    for ch in a["channels"]:
        t = ch["target"]; targets[group(t["node"])] += 1; paths[t["path"]] += 1
        s = a["samplers"][ch["sampler"]]
        interp[s.get("interpolation", "LINEAR")] += 1
        ti = accessor(js, binc, s["input"]).ravel(); vo = accessor(js, binc, s["output"])
        durs.append(ti[-1] - ti[0])
        d = np.abs(vo[0] - vo[-1]).max()
        if d > 1e-3: loopmismatch.append((a.get("name"), nodes[t["node"]].get("name"), t["path"], float(d)))
print("anim channels by group", dict(targets), "paths", dict(paths), "interp", dict(interp))
print("clip durations: min %.3f max %.3f unique %s" % (min(durs), max(durs), sorted(set(np.round(durs, 3)))[:10]))
print("channels whose first/last key differ (visible loop reset):", len(loopmismatch))
for x in loopmismatch[:15]: print("   ", x)
print("first clip names", [a.get("name") for a in anims[:5]])
