# gameforge

**Health check:** `python3 check.py` (or `--quick` to skip the browser). Runs on GitHub on every upload to main/staging; the report is on the run's Summary page in the Actions tab. It also checks for out-of-date pieces (GitHub job steps, Node/Python, Playwright, PeerJS, three.js, the Cloudflare compatibility date): a warning on uploads, a failure on the Monday run. `python3 check.py --only outdated` runs just that part.

- `src/test/t_alerts.py` — join alerts in the app: alert button / how to allow them, Leave closes the room at once, an alert tap takes the same room back, a friend who joins while the host is away is told to hang on.
- `node src/test/t_worker_rooms.mjs` — the room server's side: room held while the host is away (90 s, or 10 min with alerts), signed Web Push on join, host returns and gets the friends back, wrong key can't take it, it closes after the wait.
- `src/test/t_camera.py` — follow camera: re-centers behind Pip when he moves (also after free look), steady controls while a direction is held, no spin when running at the screen, R / double-tap reset, swings behind Pip after standing still a moment, spring arm pulls in behind walls.
- `src/test/t_weapons.py` — PvP special weapons: Laser (warning beam, dodge, lethal hit, 3 shots), homing Rocket (lock-on, warning, jetpack/dash breaks lock), Flash grenade (slow + glitch, thrower safe), Shield blocks one hit, perch respawn times.
- `src/test/t_deep.py` — Level 3 "The Deep": float drop off the deck onto the lower tier, normal fall outside it, jump while floating, anti-gravity lift back up (10–15 s), hover at the top, camera pull-back.
- `src/test/t_bgsound.py` — sound stops when the app goes to the background (home screen / another app) and picks up again on return, on the menu and in a level.
- `src/test/t_stick.py` — the touch stick never stays stuck: a new left touch takes it over, finger-up anywhere / no fingers left / leaving the app / losing the finger all let go.
- `src/test/t_deps.py` — the out-of-date check with the internet faked: all current, things stale (upload = warning, Monday = fail), end-of-life soon, offline, one lookup not answering.
- `node src/volcano/test/run.mjs models/volcano-v2.glb` — Volcano V2 adapter on the real asset: plates never overlap, draw calls 325 → 19, attach/dispose restores the model exactly, game-owned fog, collider normals (see `src/volcano/INTEGRATION.md`).
- `src/volcano/lavaleap/` — Lava Leap through the volcano: course generator and jump-margin table, a scripted bot that plays every jump at early/nominal/late take-off and runs the whole course spawn → Captain Clank in the real engine (three r128), rock-bypass check (see `src/volcano/LAVA-LEAP.md`).

## Volcano sculpt (editor)

`sculpt/` is the Volcano sculpt editor (three.js r160, separate from the game's r128), served at
https://rnpgv784r4-alt.github.io/gameforge/sculpt/ — Starter Studio for kids and the Full Editor. It shares the
game's site, so designs saved on a device can be placed in that device's GameForge builder worlds. The source of truth
is the editor's own page; copy `index.html`, `kit/` and `volcano-v2.glb.b64.txt` here when it changes.
