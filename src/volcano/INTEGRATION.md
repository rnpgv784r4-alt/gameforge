# Volcano V2 in GameForge (adapter v2.1)

> **Update (build 2026-12-08d):** Lava Leap now runs through the volcano: lake stones, the four rooted platforms, a
> boss ledge on the crater rim, rock colliders, an eruption timer, the level's own fog (`manageFog:false`) and hot
> crust (`crustHeat`). See `LAVA-LEAP.md`. The notes below are the first integration pass.

The spec for this pass is `REVIEW.md` (from the v2.1 package). This file records what changed to fit
GameForge and what was checked inside the game.

## Where things live

| What | Where |
|---|---|
| Asset | `models/volcano-v2.glb` (Volcano-V2.glb as delivered, 0.95 MB) |
| Adapter, served | `volcano/runtime.mjs`, `volcano/volcano-core.mjs` (copies of the ones here) |
| Adapter, source | `src/volcano/runtime.mjs`, `src/volcano/volcano-core.mjs` |
| Node suite | `node src/volcano/test/run.mjs models/volcano-v2.glb` (26 checks) |
| In-game run, real three r128 | `python3 src/volcano/test/ingame_real_three.py <repo> <out> lifecycle` (expects three@0.128.0 from npm; path at the top) |
| Engine hooks | `src/forge/engine.js`, "Volcano V2" block next to `stepLava` |

Edit the source copies, then copy the two `.mjs` files to `volcano/`.

## Engine hooks

- `buildLava()` → `buildVolcanoV2()`: cartoon lava games with platforms (not PvP). Loads the GLB through the shared
  `loadGLB` cache and the adapter with `import()`, then `attachVolcano(THREE, scene, gltf)`. It's placed straight on
  past the flag, at the first distance where the rock clears every platform by 8 m, its lake 8 cm above the game's
  lava plane, turned so the rooted platforms face the course. The old distant cone volcano is hidden while it's shown.
- `stepLava(dt)` → `update(dt)`.
- `build()` (enter / restart) and `destroy()` (exit) → `volcanoOff()` first, before the old level's geometry is freed.
  This puts back the level's fog if the level changed fog while the volcano was on.
- `debug('volcano', eruption?)`: status, placement, diagnostics, renderer memory; optional `setEruption`.
- ~~Scenery only: no colliders. No eruption events drive it yet.~~ Done in the Lava Leap pass (`LAVA-LEAP.md`).

## r128 adaptations

1. **Fog varying name.** r128's fog chunks declare `fogDepth`; `vFogDepth` only exists from r136. The adapter's
   fog-punch GLSL (magma, crust sides) read `vFogDepth`, so it did **not compile** on r128 (12 shader errors), while
   `checkRenderer` still said ok. Now `checkRenderer` finds the name in `fog_pars_fragment` (and fails if neither is
   there), and the fog-punch GLSL is built with it.
2. **Test fixture.** `test/mock-three.mjs` now declares r128's `varying float fogDepth;` in `fog_pars_fragment`,
   because the stricter check needs it.

Nothing else needed changing: every `onBeforeCompile` hook (`common`, `beginnormal_vertex`, `begin_vertex`,
`color_fragment`, `emissivemap_fragment`) exists in r128's MeshStandardMaterial, the colour-space chunk is
`encodings_fragment`, and r128's GLTFLoader names the extra vertex colours `color_1..color_4` as assumed.
Note: the contact field is a `RedFormat` texture, which needs WebGL2 (fine on current iPads).

## Checked in the game (headless Chrome, SwiftShader WebGL2, three r128, Lava Leap)

- Compiles and renders: no shader or GL errors, status `ok`, 137 plates / 115 active, 7 fountain clips.
- Enter, eruption 1→0, restart, exit — twice: attach and dispose each time, fog FogExp2 while on, level Fog back on exit.
- GPU memory: the volcano adds a **constant** +16 geometries / +6 programs after exit (the cached model, kept on
  purpose so restart is instant); no growth from cycle to cycle, and its textures are all freed. The game itself
  leaks +47 geometries / +21 textures per Lava Leap enter/exit, **with or without** the volcano (same numbers on
  `main`); that is an existing issue, not this change.
- Draw calls can't be read in lava worlds (the post-processing chain resets the counter); the Node suite's 325 → 19 stands.
- Still not measured: iPad frame time and memory (needs a device).

## Look: v2.1 against the old version (3c76103), same gameplay cameras

`captures/compare-*.jpg`, `captures/v2.1-vs-old-gameplay.jpg`. The old captures include the whole twilight package
(green sky, stone-ledge platforms) that de9cefd also removed, so only the volcano itself is a like-for-like comparison.

Verdict: **at gameplay cameras v2.1 changes the look; it does not fix it.** The old landmark was a 170 m wall that
dominated every frame. v2.1 at its authored scale is 14 m tall and reads as a few low brown humps on the horizon. Its
real improvements (moving crust plates, edge and contact glow, embers, fountain) only show near the lake and are
invisible from the course. The scale and placement are the problem, and so is the haze washing out the rock.
