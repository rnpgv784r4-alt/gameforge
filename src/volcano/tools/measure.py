"""Plate size distribution and top-down crust coverage for Volcano-V2.glb (rest pose)."""
import sys, json
import numpy as np
sys.path.insert(0, __import__("os").path.dirname(__file__))
from glb import load, accessor, world_matrices
from PIL import Image

js, binc = load(sys.argv[1])
out_png = sys.argv[2]
nodes = js["nodes"]
W = world_matrices(js)
RES = 0.1  # metres per pixel
X0, X1, Z0, Z1 = -40.0, 40.0, -40.0, 40.0
nx, nz = int((X1 - X0) / RES), int((Z1 - Z0) / RES)


def world_tris(i, prim):
    pos = accessor(js, binc, prim["attributes"]["POSITION"]).astype(np.float64)
    wp = (W[i][:3, :3] @ pos.T).T + W[i][:3, 3]
    idx = accessor(js, binc, prim["indices"]).ravel() if "indices" in prim else np.arange(len(pos))
    return wp[idx.reshape(-1, 3)]


def raster_max_height(tris, grid, value=None):
    """Top-down rasterise triangles into grid keeping the max y (or writing value)."""
    for t in tris:
        xs, zs = (t[:, 0] - X0) / RES, (t[:, 2] - Z0) / RES
        x0, x1 = int(max(0, np.floor(xs.min()))), int(min(nx - 1, np.ceil(xs.max())))
        z0, z1 = int(max(0, np.floor(zs.min()))), int(min(nz - 1, np.ceil(zs.max())))
        if x1 < x0 or z1 < z0:
            continue
        gx, gz = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(z0, z1 + 1) + 0.5)
        (ax, az), (bx, bz), (cx, cz) = zip(xs, zs)
        d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
        if abs(d) < 1e-12:
            continue
        l1 = ((bz - cz) * (gx - cx) + (cx - bx) * (gz - cz)) / d
        l2 = ((cz - az) * (gx - cx) + (ax - cx) * (gz - cz)) / d
        l3 = 1 - l1 - l2
        inside = (l1 >= 0) & (l2 >= 0) & (l3 >= 0)
        y = l1 * t[0, 1] + l2 * t[1, 1] + l3 * t[2, 1]
        sub = grid[z0:z1 + 1, x0:x1 + 1]
        if value is None:
            np.maximum(sub, np.where(inside, y, -np.inf), out=sub)
        else:
            sub[inside] = value


# Plate areas (top primitive footprint, shoelace on triangles)
areas, plate_ids = [], []
crust = np.full((nz, nx), -1, np.int32)
for i, n in enumerate(nodes):
    if not (n.get("name") or "").startswith("Crust_"):
        continue
    top = [p for p in js["meshes"][n["mesh"]]["primitives"] if js["materials"][p["material"]]["name"] == "Cooling plates"][0]
    tris = world_tris(i, top)
    up = tris[np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0])[:, 1] != 0]
    a = 0.5 * np.abs(np.cross(up[:, 1] - up[:, 0], up[:, 2] - up[:, 0])[:, 1]).sum()
    # top faces only: keep triangles at the max height of the plate
    flat = tris[np.all(np.abs(tris[:, :, 1] - tris[:, :, 1].max()) < 1e-3, axis=1)]
    a_top = 0.5 * np.abs(np.cross(flat[:, 1] - flat[:, 0], flat[:, 2] - flat[:, 0])[:, 1]).sum()
    areas.append(a_top)
    plate_ids.append(n["name"])
    raster_max_height(flat, crust, value=len(areas) - 1)

areas = np.array(areas)
eq_d = 2 * np.sqrt(areas / np.pi)  # equivalent-circle diameter
rel = eq_d / np.median(eq_d)

# Rock footprint above the lava surface (y > 0.19) inside the lake square
rock_h = np.full((nz, nx), -np.inf)
for i, n in enumerate(nodes):
    nm = n.get("name") or ""
    if nm.startswith(("Terraced", "Rooted", "Background")):
        for p in js["meshes"][n["mesh"]]["primitives"]:
            raster_max_height(world_tris(i, p), rock_h)
solid = rock_h > 0.19
lake = ~solid
crust_mask = (crust >= 0) & lake
coverage = crust_mask.sum() / lake.sum()

res = {
    "plates": int(len(areas)),
    "plate_area_m2": {"min": float(areas.min()), "median": float(np.median(areas)), "max": float(areas.max())},
    "equiv_diameter_m": {"min": float(eq_d.min()), "p10": float(np.percentile(eq_d, 10)), "median": float(np.median(eq_d)),
                         "p90": float(np.percentile(eq_d, 90)), "max": float(eq_d.max())},
    "relative_to_median": {"min": float(rel.min()), "p10": float(np.percentile(rel, 10)), "p90": float(np.percentile(rel, 90)), "max": float(rel.max())},
    "plates_outside_0.4_2.5x": int(((rel < 0.4) | (rel > 2.5)).sum()),
    "max_over_min_ratio": float(eq_d.max() / eq_d.min()),
    "lake_area_m2_exposed": float(lake.sum() * RES * RES),
    "crust_coverage_topdown_rest_pose": float(coverage),
    "rock_footprint_m2_in_lake_square": float(solid.sum() * RES * RES),
}
print(json.dumps(res, indent=2))
np.save("rock_height.npy", np.where(np.isfinite(rock_h), rock_h, -10).astype(np.float32))

# Crust mask image: dark crust, orange gaps, grey rock
img = np.zeros((nz, nx, 3), np.uint8)
img[lake] = (255, 120, 20)
img[crust_mask] = (40, 32, 28)
img[solid] = (150, 140, 128)
Image.fromarray(img[::-1]).save(out_png)  # flip so +z is down? keep north-up: z grows downward in image
hist, edges = np.histogram(rel, bins=[0, 0.4, 0.6, 0.8, 1.0, 1.25, 1.5, 2.0, 2.5, 10])
print("relative-size histogram:", list(zip([f"{a:.2f}-{b:.2f}" for a, b in zip(edges[:-1], edges[1:])], hist.tolist())))
