# Lava Leap through Volcano V2

Lava Leap (the sample game, `demo()` in `src/forge/engine.js`) now runs over the open lava, across the volcano's lake
on stepping stones, up Volcano V2's four rooted platforms and onto Captain Clank's ledge on the crater rim. The
volcano is at its authored metre scale (14 m tall), placed by the level (`volcano:{x:4,z:-170,ry:0}`).

## The course

| | Before (main @ de9cefd) | After |
|---|---|---|
| Route length (centre to centre, spawn → boss) | 118.9 m | 229.3 m (1.93×) |
| Stops | 23 platforms | 25 over the lava + 5 lake stones + 4 rock platforms + the rock shelf + the ledge |
| Coins | 18 | 32 |
| Scripted run, no deaths, boss included (1/60 s steps) | 58.0 s | 76.3 s |
| Jumps that need the air jump | 1 (spawn → first platform, 7.5 m) | 0 |

The bot is a perfect player that never dies; expect a kid's first clear to take roughly 2–3× its time
(about 3–4 minutes, against 2–3 for the old course).

Sections: 7 easy hops (4.2 m platforms, ~1 m gaps, rises ≤ 0.4 m) · winding climb with three sliding platforms ·
bounce pad (4.6 m wide) up a 3 m step · descent with a crumbling pair · 5 lake stones · rock platform 1 → walk
along the rock shelf in front of the cone → platform 2 → 3 → 4 (jump from its open east side; the crater rim
covers its west end) → Captain Clank's ledge (a game platform, 8.4 × 7.2 m, top 12.4 m local) next to the crater.
Checkpoints: A12, the first lake stone, rock platform 2.

### Jump envelope (read from the engine, Lava Leap's speed 6 / jump 6 / gravity 5)

Run 7.2 m/s, gravity 27 m/s², jump 11.85 m/s → **2.6 m high**, 6.4 m of centre travel on the flat
(4.3 m at +2.5 m), air jump 0.9× (≈4.7 m total height), dash 18 m/s for 0.2 s, coyote 0.12 s, step-up 0.45 m.
`envelope.py` reproduces the engine's integration frame by frame.

Box-to-box margins (`course.py`: envelope reach minus gap+0.8 m for a comfortable take-off and landing, movers at
their worst phase): **≥ 1.4 m everywhere, ≥ 3.0 m for the first seven**. The rock jumps were checked in the
browser (below).

### Adjusted while testing

- Bounce pad widened 3.6 → 4.6 m and its gap set to 2.0 m: a full-speed late jump overshot the 3.6 m pad.
- The P1 → P2 straight line runs into caldera rock 6.4 m high (above P2's top), so the route walks along the rock
  shelf in front of the cone (3.3–3.5 m) and jumps up 1.6 m to P2 from there.
- P4 → ledge starts from P4's open east side: the crater rim rock covers P4's west end (up to 12–13 m).

## Rock colliders (engine)

The adapter's 0.25 m height grid of every Rock mesh (`attachVolcano(..., {terrainNormals:true})` adds the normal of
the triangle that won each cell). The engine collides against it after the platform boxes:

- land on rock from above; sideways, step up 0.45 m like platforms, anything higher is a wall;
- **stand** where the flattest cell near the top of your footprint slopes ≤ 0.5 (27°); steeper rock **slides** you
  downhill (no jump from it except the one air jump);
- the camera's spring arm pulls in for rock too.
- `stand:true` boxes at the rock platforms' tops are the level's stand-ins: hidden once the volcano attaches; if
  it doesn't load they carry the course (scripted run completes, 75.3 s).

**Lava stays deadly.** The crust plates are not colliders: they sit at the lava's level, below the kill height, like
all lava. They now read as lava: `crustHeat` (new adapter option, default 0) gives the caps a dull red skin and a
red-hot band in from each rim; GameForge uses 1.0 (`VOL_HEAT`). Dark and raised = safe, glowing = lava.
`captures/lavaleap/crust-heat-0.75-vs-1.1.jpg`.

## Eruptions

`stepLava` drives `setEruption` from a level timer: every 38 s (26 s quiet, 2.5 s up, 5 s full, 4.5 s down). On the
last climb (within 15 m of the crater, 5.2–11.8 m up: P3, P4 and the jumps between them and to the ledge) no
eruption starts, and one already going is held at ≤ 0.25 (it falls from 1 to 0.27 within a second). On the ledge
they resume for the boss fight. Eruptions are visual only (fountain speed, emission, embers).

## Rendering

- **Fog**: `manageFog:false` (new adapter option). The adapter no longer swaps in its FogExp2 (#ad7956, 0.009); its
  shaders read the level's linear Fog (#ff9a5a, 50–170 m). With the course on the volcano the rock is 0–40 m away,
  where the level fog is 0 (the adapter fog was up to 12% at 40 m, 48% at 90 m). The rock reads dark brown against
  the sky: `captures/lavaleap/route-gameplay-cameras.jpg`, `fog-adapter-exp2-vs-level.jpg`.
- **Tone mapping / encoding**: in cartoon lava the renderer runs `NoToneMapping` + `LinearEncoding`, and the post
  chain (heat → bloom → grade) renders into linear targets. Read back from the compiled programs: the game's lava,
  every volcano program and the grade pass compile without `TONE_MAPPING` and with `LinearToLinear` output. The
  adapter's `tonemapping_fragment`/`encodings_fragment` are no-ops, so the lava is graded once, the same way the
  game's own lava material reaches the grade. Nothing to change.
  Side note: the GLB's colours are linear (glTF) and reach the grade unencoded, while the game's own colours are
  display values, so the rock and crust render darker than in a linear-workflow viewer. That's a look question,
  not a double grade; left as is.

## Open

- **Terrace bypass**: the caldera has flat terrace treads. With the stand/slide rule a skilled player can hop from
  P1 across them to the crater rim without P2–P4 (`bypass.py`: 124 rim spots reachable with single jumps; a
  stricter rule doesn't close it and breaks P2, where caldera rock pokes through its top). It's an alternative
  route, not a shortcut in distance.
- iPad frame time and memory still unmeasured (needs a device). Phones run at ~30 fps; the envelope was checked at
  60 fps steps.
- The existing Lava Leap leak (+47 geometries / +23 textures per enter + restart + exit) is unchanged with the
  volcano on or blocked: separate issue.

## Asset changes we'd like (not made)

1. Clear the crater-rim rock off rooted platform 4's west end and the caldera bump off platform 1's top (both
   poke through the walkable tops).
2. A walkable shelf or ramp the platforms are meant to connect by (today P1 → P2 only works via the rock shelf in
   front; the direct line hits a 6.4 m wall).
3. A flat landing on the rim for the boss (now a game platform set into the rim), or a ledge mesh in the GLB.
4. Either steeper terrace risers or a simple collision proxy mesh (`Collision_*`) in the GLB, so the cone isn't
   climbable off the route, instead of deriving colliders from the render mesh.

## Re-run

```
node src/volcano/test/run.mjs models/volcano-v2.glb                 # adapter suite (29 checks)
cd src/volcano/lavaleap
python3 course.py && python3 emit.py                                 # course + margin table -> demo.js (paste into engine.js demo())
THREE_DIR=<npm three@0.128.0> python3 sweep.py <repo> out.json       # every jump at early / nominal / late take-off
THREE_DIR=<npm three@0.128.0> python3 fullrun.py <repo> out.json     # one continuous scripted run, spawn -> Captain Clank
node dump-terrain.mjs && python3 bypass.py                           # rock bypass check
```
The browser scripts use the engine's test hooks `hold` / `sim` / `keys` / `aim` / `pl` / `solid` (fixed 1/60 s
steps: headless Chrome renders at a few fps).
