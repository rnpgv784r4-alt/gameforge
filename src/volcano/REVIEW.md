# Volcano V2 — blockout and lava prototype review (adapter v2.1)

Status: **blockout and lava prototype review**. Not production-accepted; the GameForge-renderer checks below are still open.

Everything was measured on the delivered `Volcano-V2.glb`. The adapter's logic runs in Node against that file through a GLTFLoader-faithful test loader. Its GLSL compiles in WebGL2 (Chrome/ANGLE/llvmpipe) with a three.js-style prefix. The previews come from a **stand-in WebGL2 renderer** (ACES tone mapping, simple sun + hemisphere lighting), **not GameForge**. No GameForge code, Three.js build, Blender or iPad was available in this pass.

## What changed in the runtime (runtime.mjs + volcano-core.mjs)

| Area | v2 adapter | v2.1 |
|---|---|---|
| Plate side walls | Shared the `Magma` glTF material, which three.js loads as **white emissive (1,1,1) × 7**, so sides render white-hot, unlike the Blender board | Dedicated side shader: deep orange at the waterline, a thin hot lip at the crust edge |
| Plates | 137 nodes × 2 primitives = 274 draw calls; baked tracks **overlap** (72 overlap events in 97 sampled frames; up to 8 cm drift + 0.46° against gaps as small as 11 cm) | Merged into **2 draw calls**. Continuous cell-ID motion; each plate's travel is capped at 38% of its smallest neighbour gap. **0 overlaps over 10 min**, min edge gap 5.9 cm, no loop reset (0.4 mm max rim step per frame). 22 plates fully buried under rock are skipped |
| Edge glow | Static bright sides | Relative-neighbour-velocity glow, clamped to 0.85–1.25 (measured 0.96–1.25). Thin incandescent border on cap rims (exact distance-to-edge per fan triangle) |
| Contact glow | None | World-space distance field (320×320 @ 0.25 m) baked at attach from all Rock meshes, footings included. Drives shoreline glow on the magma; an incandescent band at the lake line on every rock and footing face |
| Embers | 35 baked looping objects | Pooled `Points` (192). Births sample the **current** transformed plate edges, weighted by the same edge glow; births over terrain rejected (0 of 72 checked spawned over rock); upward acceleration; fades to ≤ 0.013 alpha before recycling |
| Rock channels | Not used at runtime | Baked AO (`color_2.r`) and ash blend (`color_4.g`) wired into the rock material via `onBeforeCompile` |
| Fog | Manual, radial distance, mixed before tone mapping: does not match three's scene fog | Uses three's fog uniforms and depth (Fog or FogExp2); emissive surfaces fog at 60% depth so lava punches through haze, and the far colour converges to the scene fog colour |
| Eruption | `Fountain.scale.setScalar(1)` (no-op); hiding the Fountain exposes the open crater floor | Drives fountain time scale, emissive (7→9) and ember rate; the Fountain stays visible |
| Safety | Mutated the scene before finding `Magma_underlayer`; played all 179 clips | Validates everything (incl. renderer shader chunks/hooks) before touching the scene; plays only the 7 Fountain clips; `dispose()` restores the glTF exactly |
| Draw calls | **325** | **19** (rock 8, fountain 7, magma 1, caps 1, sides 1, embers 1) |

API unchanged: `attachVolcano(THREE, scene, gltf, options?)` → `{ update(dt), setEruption(0..1), dispose(), uniforms, controls, diagnostics }`. `checkRenderer(THREE)` reports missing chunks or hooks for the pinned three revision.

## Measurements

- **Plate sizes**: equivalent diameters 2.6–8.8 m (median 6.5 m). Relative to the median: 0.40–1.36×, and 80% sit within 0.80–1.17×. All are inside the 0.4–2.5× range, but the spread is narrow (max/min 3.4 against a possible 6.25), so plates read as **near-uniform**, which the brief's "Do not" list forbids. Regenerate with a wider weighted-cell distribution.
- **Crust coverage** (target > 65%): 85% top-down at rest; **91%** at the gameplay-style camera; 92.6–93.1% across the 10 s sequence. Passes, with headroom to widen fractures if wanted.
- **Attach cost**: 88 ms on a desktop CPU in Node (distance field and plate graph). Expect several times that on iPad; precompute and ship the field if it shows up in load time.

## Asset findings (need art fixes, not code)

1. **Open crater floor**: `Terraced_caldera` has a ~1.07 m radius hole at the crater bottom (y ≈ 8–10). Only the fountain globs cover it.
2. **EdgeWear is not ridge wear**: `COLOR_3` is an exact linear function of the normal's Y (r = −1.00), range only 0.03–0.25. There is no lip or ridge highlighting yet.
3. **Channel names are lost in the GLB**: three.js sees `color_1..color_4`. Identified by exact equality with the MASKS packing: `COLOR_1` = MASKS, `COLOR_2` = AO (= MASKS.R), `COLOR_3` = EdgeWear (= MASKS.G), `COLOR_4` = MaterialBlend (R rock, G ash = MASKS.B). This order breaks silently if the export order changes; bake to textures or export with fixed custom attribute names. Also check whether Blender's export sRGB-converted the AO.
4. **Node names are sanitised by GLTFLoader**: `Fountain_glob.001` becomes `Fountain_glob001`. The four control names are safe.
5. **Platforms read as cantilevered blades** from low angles: sheer, dark undersides with no visible flare into the slope. This conflicts with "no sheer vertical faces / nothing floats".
6. **Blockout**: macro silhouette is still radially uniform; no ridged-multifractal mass, normal bake or crater correctives yet (as the package states).

## Validation checklist

| # | Item | Status |
|---|---|---|
| 1 | Compile and render in the GameForge renderer | ⚠️ **Open.** GLSL compiles in WebGL2 with a three-style prefix; the `onBeforeCompile` patches compile inside a standard-like test shader, not three's real `MeshStandardMaterial`. Run `checkRenderer(THREE)` and compile in-game |
| 2 | Blockout/shaded at gameplay cameras + side-by-side with the approved reference | ⚠️ **Partial.** Stand-in previews at an approximated camera. No approved reference image was supplied, so no reference comparison was made |
| 3 | 6–10 s capture across an eruption and a loop boundary | ⚠️ **Partial.** 10 s capture crosses the old 5.958 s loop boundary with an eruption ramp 0→1→0. Plate overlap 0; no ember pops (fade-in/out). The stand-in does not play the baked fountain tracks |
| 4 | Vertex channels, UVs, bounds, collisions, hierarchy after import | ✅ Channels/UVs/bounds/hierarchy verified (see findings 3–4). ❌ Collisions need the game's jump/dash envelope |
| 5 | Crust coverage, iPad frame time, draw calls, memory | ✅ Coverage, ✅ draw calls (325 → 19). ❌ iPad frame time and memory not measured (no device) |
| 6 | Enter/restart/exit twice; restore fog/lighting; cancel emitters; release GPU resources | ✅ In Node with mock THREE: 3 enter/exit cycles, glTF restored exactly, level fog restored, ember pool reset, all adapter-created geometries/materials/textures disposed, zero leaks. Re-verify in-game with `renderer.info.memory` |

## Still to build

Depth-aware height/volume fog with background desaturation (the runtime still uses provisional exponential fog); thin foam on the crust rims; colliders and path connectivity; iPad profiling (consider reduced-resolution fog); art items above.

## Files

- `runtime.mjs`, `volcano-core.mjs`: adapter (ES modules, inject THREE)
- `test/`: Node test suite (`node test/run.mjs Volcano-V2.glb`, 26 checks), GLTFLoader-faithful test loader, mock THREE, WebGL2 compile/preview harness
- `tools/`: Python GLB audit and plate/coverage measurement
- `captures/`: preview board, stills, crust masks, top-down crust mask, 10 s sequence, shader compile log, test results
