# VolcanoForge development log

Rollback points are git branches named `rollback/<date>-<what>` (tags are blocked from Claude's workspace).
To roll the live site back: reset `main` to that branch and push (ask Claude, or on GitHub: open the branch → compare → revert).

| Date | Milestone | Live build | Restore point before it |
| --- | --- | --- | --- |
| 2026-12-20 | iPhone Create game fix (invisible switch covered the world-card buttons) | 2026-12-20d | (earlier builds) |
| 2026-12-20 | Milestone 5: kid-loop polish and verification (Start building starter, hints on demand, Try this jump, Playtested follows shared models, Saved vs Backed up, no GitHub key on family iPads) | 2026-12-20i | `rollback/2026-12-20-milestone4` |
| 2026-12-20 | Milestone 4: Gameplay Zones (free 3D, side-scrolling 2.5D, vertical, curved 2.5D on a path, boss arena, fixed camera) in the engine + Zones tool, path points, templates | 2026-12-20h | `rollback/2026-12-20-milestone3` |
| 2026-12-20 | Milestone 3: Boss Creator, Hero Creator, Blender round trip checks, game releases screen (view / compare / restore), releases through the Worker | 2026-12-20g | `rollback/2026-12-20-milestone2` |
| 2026-12-20 | Milestone 2: VolcanoForge welcome, Parent Controls (device check + PIN), profiles, permissions, time limits, Story Studio + companion, blueprint, Adventure Map + building jobs, kids' version history, Worker publishing | 2026-12-20f | `rollback/2026-12-20-milestone1` |
| 2026-12-20 | Milestone 1: level editor, Lava parts library, Remix through Volcano sculpt, jump check, backups, owner publishing | 2026-12-20e | `rollback/2026-12-20-before-forge` |

## Milestone 1 (2026-12-20e)

Done and tested (automated, headless Chrome with the real three.js r128 game and r160 sculpt):
- Make it! (every kind except Shop Rush) opens the new 3D level editor with the generated level; Play is one tap.
- Editor: tap to select, Move / Turn / Size handles (camera only moves on empty space), Drop onto surface, Copy, Delete,
  Lock, Group (Full Editor), Undo/Redo, colour, "What does it do?" behaviours, numbers (Full Editor), grid snap.
- Parts library: GameForge Originals (23 procedural lava models + 14 game pieces), Building Blocks (40 Kenney CC0
  models from Kenney's official GitHub starter kits), My Creations, Favorites, All worlds filter, search,
  drag a tile into the level, PLACE / REMIX / FAVORITE card with a spinning preview next to PIP.
  Catalog: `assets/catalog.json` with source, creator, licence, bounds, behaviours. Build: `tools/assets/`.
- Engine: placed models (props) with collision boxes; danger props hurt; movable start; models only load from this
  site or the device; `Engine.physics()` is the one source of PIP's movement numbers.
- Jump check: green / yellow / red / gray per object and for the level, jump arc and landing rings while moving,
  "Show me how to fix it" with a preview. Calibrated: 420 generated levels, 0 false reds; 16/16 scripted jumps in the
  real engine agree with the colour (`test/jumpbot.mjs`).
- Play from the editor runs the real game; Menu returns to the editor; beating the level marks that exact version tested.
- Remix / Create: opens Volcano sculpt (hosted copy) on a copy, Save sheet (name, behaviour, update vs save as new,
  place / replace / keep editing), back in the level. Library originals are never changed. Last 6 versions kept.
- Saving: My games (localStorage) + IndexedDB mirror, "Saved" only after read-back. Continue editing button.
  Backup everything / restore a backup (games + creations in one file), tested on a fresh browser.
- Owner publishing (GitHub token, one commit per publish, version files, rollback, hide), parts library management.
  Tested against a stand-in GitHub API. NOTE: the approval brief asks to move the GitHub credential into the
  Cloudflare Worker; that is planned next and needs a Worker deploy from the Mac.

Tests: `forge-e2e.mjs` 17/17, `publish-e2e.mjs` 10/10, `jumpbot.mjs` 16/16, `calib.mjs` 0 reds / 420.
Existing suites: t_tabs, t_adv, t_link, t_diff, t_break, t_bonus, t_styles pass. t_pip fails and t_arenas is flaky
on the untouched live version too (not caused by this work). Sculpt: starter 23/23; play-inspect 8-9/10 with the
same two failures as the original sculpt app.

Needs a real iPad/iPhone: handles vs camera on touch, drag a tile into the level, sculpt bar placement, Face ID later.

## Milestone 2 (2026-12-20f)

Done and tested (`forge2-e2e.mjs` 15/15, `worker-publish.mjs` 9/9, plus milestone 1 tests again: 17/17, 10/10):
- Create a game opens the VolcanoForge welcome: Start with a story (biggest), Start building (the existing builder),
  Continue creating (adventures, levels, an unfinished story). World cards still go straight to the builder.
- Companion robot "Bolt": name, colour, accessory, quiet mode. Runs the interview, gives map advice, tips in the editor
  when the level's colour changes, and job hints. Rule-based, no AI.
- Story Studio: 13 questions, one at a time, big picture cards, Surprise me, Back, progress dots, auto-save, optional
  typing and speech-to-text (only if a parent allows), choices filtered by the profile (morality, combat, scary).
- Permanent content rules on every typed word (sexual, hate, gore/torture, swearing, self-harm, real-life personal
  info) with a friendly redirect. Limitation: a word list can't catch everything, so typed text stays on the device.
- Blueprint (editable title, story, level names) and two kinds of help: head start (real generated levels) or build it
  myself (start + goal). Multiple worlds per adventure, mini-bosses and a final boss, twists in the middle level.
- Adventure Map: one stop per level; statuses from the level itself (waiting, under construction, ready to test,
  playtested = this exact version was beaten). Building jobs tick only from real level contents. "Let's build it"
  opens the editor on the right shelf with Grab one / Remix one / Make my own.
- Parent Controls (🛡️): setup with name, 4-digit PIN (PBKDF2-SHA256, 210,000 rounds, salted), Face ID / Touch ID via
  WebAuthn platform authenticator (user verification required; signature checked with the stored public key; no
  camera, no biometric data), optional second parent, child profiles. Access = device check, then PIN; 3 wrong PINs
  -> growing waits; locks after 3 minutes or when the app is hidden. Recovery: second parent's PIN, or reset parent
  settings (keeps creations) after the device check + typing RESET + 60 seconds. PIN-only if the device can't.
- Presets Gentle / Classic (default) / Epic / Custom with every requested setting; live today: multiplayer and PvP,
  voice chat, AI building, imports, exporting, Full Editor, typing, mic, guidance, building help, story themes and
  morality. The rest are stored and marked "applies when that feature arrives".
- Daily time limits (playing / creating / multiplayer), 2-minute warning, work saved before the stop; testing your own
  level counts as creating.
- Parent dashboard: per child games, levels beaten, creations with thumbnails, today's minutes, play button, private
  reactions (Love it, Awesome idea, Clever solution, Let's play together, message) shown on the child's welcome screen.
- Kids' version history: a snapshot of each level at most every 2 minutes (newest 10), "Older versions" in ⚙︎.
- Publishing through the Cloudflare Worker (GitHub key stays a server secret): needs the setup in docs/PUBLISHING.md.

Needs a real device: Face ID / Touch ID registration and unlock on the iPad, speech-to-text, the layout of the story
cards and map on iPhone and iPad.

## Milestone 3 (2026-12-20g)

- Boss Creator (✨ Create → 👹): guided 7 steps over what the engine's bosses really support: look (robot, slime,
  drone, monster, ghost) and colour, size, shoots or charges, guards or paces, hits to beat, speed, name (checked by the
  permanent rules). The buddy teaches fair fights (warnings, checkpoints, room to dodge). Saved for later: original boss
  geometry from VolcanoSculpt, attack sequences, phases, weak points (the level format keeps room for them).
- Hero Creator (✨ Create → 🦸): colour, run speed, jump power, hearts. The jump check uses the same numbers.
- Blender round trip, tested end to end (`blender-e2e.mjs` 9/9): export → outside change → reimport with preview and
  phone budget → placed copies keep spot and behaviour and use the new model → previous version restored → a bad file
  never replaces the part.
- Grown-up tools → 🕘 Game releases: lists the rollback/ restore points and what's live, shows the changes since each,
  and restores one as a new commit (so a restore can itself be undone). Works through the Worker or a GitHub token.
  Worker routes tested (`worker-publish.mjs` 13/13).
Tests this round: forge-e2e 17/17, forge2-e2e 15/15, publish-e2e 10/10, boss-e2e 6/6, blender-e2e 9/9; t_tabs, t_link,
t_adv, t_diff, t_break, t_bonus pass.

## Milestone 4 (2026-12-20h): Gameplay Zones (foundation of the world-building brief)

- Engine: zones (`gz`) and paths in the level format. Side-scrolling 2.5D locks depth to a plane and maps left/right to
  the zone's direction; vertical tracks up and down; curved 2.5D follows a Catmull-Rom path inside a corridor, with the
  camera turning along it; boss arena / free roam use the normal 3D camera; fixed camera from a saved view. Smooth,
  instant, fade or cinematic switches with blending, 0.6 m hysteresis (no flicker at edges), instant switch after a
  teleport/respawn, the stick's push carries over while the camera turns. `zones-engine.mjs` 10/10 (3D → 2.5D → curve
  → boss arena → and back, depth lock, side camera, no flicker).
- Editor: 🧭 Zones shelf, coloured see-through boxes with labels, Show/Hide zones, Zone settings (mode, direction,
  flip, camera distance/height, look-ahead and priority in Full Editor, switch type/time, "use this view as the
  camera"), path points with ➕ Add point, templates (settings only / complete section). `zones-editor.mjs` 7/7.
- Not yet from that brief: terrain brushes, layers/parallax, atmosphere per zone, section manager, the 10-section
  Lava Volcano rebuild, rotated/polygon zones, mesh collision for sculpted terrain. Paused by the owner's newer request
  (verify one complete kid loop first).

## Milestone 5 (2026-12-20i): one complete kid loop, verified (see docs/KID-TEST.md)
- Start building (VolcanoForge welcome) opens a short Lava starter: safe start, one lava gap too wide to jump, flag.
  "Pick a different world" keeps the full builder. Story Studio unchanged.
- 🤖 hint button in the editor and on the Adventure Map replays Bolt's advice on demand, also in quiet mode (quiet still
  stops unasked tips). Map shows one "👉 Next:" action. Tapping the level status goes to the worst jump.
- Wording: sure problems say what to do ("PIP can't jump that far! Move this rock a little closer."); uncertain ones
  say "Try this jump!".
- ▶ Try this jump: plays from a short run-up before that jump (surface reached earlier on the path), real controller;
  doesn't count as beating the level; Menu returns to the editor with everything kept.
- Playtested now covers the exact version of every custom model the level uses: updating a shared rock removes the
  badge on every level using it; beating the new version restores it.
- "Saved on this iPad" (after read-back) vs "Backed up" (only after the share sheet reports success); a plain download
  is reported as a download. My games cards show which.
- The GitHub-token option no longer appears on family iPads (owner's own device: add #ghtoken to the address).
