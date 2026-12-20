# VolcanoForge development log

Rollback points are git branches named `rollback/<date>-<what>` (tags are blocked from Claude's workspace).
To roll the live site back: reset `main` to that branch and push (ask Claude, or on GitHub: open the branch → compare → revert).

| Date | Milestone | Live build | Restore point before it |
| --- | --- | --- | --- |
| 2026-12-20 | iPhone Create game fix (invisible switch covered the world-card buttons) | 2026-12-20d | (earlier builds) |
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
