# Volcano V2 in GameForge (adapter v2.1)

The spec for this pass is `REVIEW.md` (from the v2.1 package). This file records what changed to fit GameForge,
what was checked inside the game, and how Lava Leap's course now runs through the volcano's lake.

## Where things live

| What | Where |
|---|---|
| Asset | `models/volcano-v2.glb` (Volcano-V2.glb as delivered, authored metre scale) |
| Colliders | `models/volcano-v2.colliders.json`, made by `python3 src/volcano/tools/colliders.py` from the GLB |
| Adapter, served | `volcano/runtime.mjs`, `volcano/volcano-core.mjs` (copies of the ones here) |
| Adapter, source | `src/volcano/runtime.mjs`, `src/volcano/volcano-core.mjs` |
| Node suite | `node src/volcano/test/run.mjs models/volcano-v2.glb` (26 checks) |
| In-game, real three r128 | `src/volcano/test/ingame_real_three.py <repo> <out> lifecycle\|probe\|erupt\|shots` |
| Route bot (plays the hops with the keyboard) | `src/volcano/test/route_bot.py <repo> <out.json>`; last results in `test/route-bot-results.json` |
| Engine hooks | `src/forge/engine.js`, "Volcano V2" block next to `stepLava` |

Both in-game scripts expect three@0.128.0 from npm at the path at their top (they stand in for the CDN).
Edit the adapter source, then copy the two `.mjs` files to `volcano/`. Re-run `colliders.py` if the GLB changes.

## Engine hooks

- `buildLava()` → `buildVolcanoV2()`: cartoon lava games, not PvP. Placement is `spec.volcano {x, z, turn}`
  (Lava Leap) or automatic: straight on past the flag, clear of every platform. The lake sits 8 cm above the game's lava plane.
  Turns are whole quarter turns, so the colliders stay axis-aligned like every other solid.
- `attachVolcano(THREE, scene, gltf, {manageFog: false})`: the level owns fog; the adapter's shaders follow it.
- Colliders: 508 box solids for the four rooted platforms and the rock within 3 m of them and of the hops between them
  (0.5 m cells; slopes floored to 0.5 m so you can sink slightly into a slope but never stand on air; the parts of each
  deck buried in the cone are rock, not deck). A 0.5 m height grid of **all** the rock makes the camera arm and shots
  stop at the mountain; with the mountain right at Pip's back the camera lifts to look over it.
- If the model or colliders can't load, a level placed on the volcano gets plain stand-in blocks at each deck, so it stays playable.
- Eruptions: a timer in `stepLava` drives `setEruption` (first at 8 s, then every 22 s: 1.5 s up, 3 s held, 3.5 s down).
- `build()` (enter/restart) and `destroy()` (exit) → `volcanoOff()` first.
- Debug: `debug('volcano', eruption?, 'shaders'?)` status, placement, memory, fog, output settings and the compiled
  shader facts; `debug('volpl')` player position and ground for tests.

## r128 adaptations

1. **Fog varying name.** r128 declares `fogDepth`; `vFogDepth` is r136+. The adapter's fog-punch GLSL used `vFogDepth`
   and did not compile on r128 (12 shader errors) while `checkRenderer` said ok. `checkRenderer` now finds the name and the GLSL uses it.
2. **`manageFog` option** (default true, GameForge passes false): the adapter no longer swaps in its own FogExp2.
3. **Test fixture**: `test/mock-three.mjs` declares r128's `varying float fogDepth;`.

## Tone mapping and output on the post-processing path

Checked in the compiled GLSL in the game (`debug('volcano', null, 'shaders')`). In lava worlds (cartoon style) the renderer has
`toneMapping = NoToneMapping`, Linear output, and draws through the effects chain (bloom, then GRADE with `gam = 1.0`). Every
volcano shader compiles with no tone-mapping define and `linearToOutputTexel = LinearToLinear`. **Nothing is graded twice**:
the volcano reaches bloom and the grade the same way the game's own lava (`lavaMaterial`, a bare ShaderMaterial) does.

What does differ is the value range. The game's lava writes display values of about 0–1.7. The adapter writes scene-linear
HDR (magma heat × emissive strength 7, reds about 6–7), and the glTF's own Magma material on the fountain globs is white × 7.
In an untonemapped chain those clip to flat orange/yellow and white and bloom hard. The rock's linear albedo (vertex colours
about 0.07–0.21) is shown without gamma too, so the rock reads very dark. Left as is (no double grading); see the verdict.

## Lava Leap route through the lake

Jump/dash envelope from the engine's player step (Lava Leap: speed 6, jump 6, gravity 5): run 7.2 m/s, gravity 27 m/s²,
jump 11.85 m/s (2.6 m apex), double jump 0.9× (+2.1 m), dash 18 m/s for 0.2 s at 0.3× gravity (one per air time),
player radius 0.4 m, 0.45 m step-up. Volcano at (7, −27), no turn; decks at −1.31, 0.89, 3.39, 5.89 m.
The lake route replaces old platforms p0–p4 and joins at p5; their 4 coins now sit on the decks.

| Hop | Gap | Rise | Measured (envelope) | Played in game (route bot) |
|---|---|---|---|---|
| Start pad → P1 | 5.15 m | −1.31 | single jump, 60% of reach | ✅ one jump. P1's open deck is only ~3×3 m (60% is buried): a double jump overshoots into the lava |
| P1 → P2 | 3.96 m | +2.20 | single 66%, but the cone's shoulder rises 3.1 m above P1 between them | ✅ single jumps via 2–3 rock steps on the shoulder; the first step is +2.7 m (limit 3.05). Tightest move |
| P2 → P3 | 2.76 m | +2.50 | single, vertical margin 0.55 m | ✅ one jump |
| P3 → P4 | 0.46 m | +2.50 | single, vertical margin 0.55 m | ✅ one jump |
| P4 → p5 | 2.81 m | −1.49 | single 27% | ✅, but a full-speed jump overshoots p5 onto p6 (harmless: p6 is next) |

Continuous run from the spawn to p5: ✅. Asset changes that would help (**not made; needs your call**):
raise Rooted_platform_1 about 1 m or pull it out of the cone (its deck is 60% buried and the first shoulder step is at the
limit), and pull P2 and P4 out of the cone too (36% and 41% buried).

## Checked in the game (headless Chrome, SwiftShader WebGL2, real three r128)

- Compiles and renders, no shader or GL errors; 137 plates / 115 active; 7 fountain clips; 508 colliders.
- Enter, timer eruption, held eruption 1→0, restart, exit — twice: no errors; fog stays the level's (linear Fog).
- Memory after exit: identical to the run without colliders (193, then 240 geometries; 38, then 59 textures). The volcano's
  own share is a constant +16 geometries / +6 programs (cached model). The rest is an existing Lava Leap leak (issue #1).
- Regression tests: t_arenas, t_styles, t_link, t_camera all pass; `check.py --quick` all good. (t_pip already failed on main.)
- Not measured: iPad frame time and memory (needs a device).

## Look: v2.1 route against the old version (3c76103), same cameras

`captures/route-*.jpg`, `captures/route-v2.1-vs-old.jpg`. The old version still has the twilight package (green sky, stone
ledges) that de9cefd removed; only the volcano is like-for-like.

Verdict: **v2.1 now earns its place in play, but it still does not fix the look.** You start in its crust lake and climb
the caldera, the moving crust and its glowing cracks are better than anything in the old version, and the mountain has
real mass from the start pad and from the course. But the rock is a flat, very dark brown mass (dark linear albedo shown
without gamma, no ridge or edge wear: REVIEW finding 2), the rooted platforms don't read as platforms (same rock as the cone and
partly buried in it), the magma clips to flat orange and the fountain to white, and on P4 facing out the camera has to lift over
the crater rim and Pip disappears behind it. The old version was brighter and its platforms were easier to read.
The levers: an output transform for this display-referred pipeline (gamma on the rock, emissive around 1.5 instead of 7),
edge wear on the rock, and a deck material or rim colour that sets the platforms apart.
