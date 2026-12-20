# Kid test: one Lava Volcano creation loop (build 2026-12-20i)

## Before you hand over the iPad (2 minutes, grown-up only)
1. Open GameForge from the **Home Screen icon** (not a Safari tab). Tap the logo 5 times and check the box says
   **build 2026-12-20i**. If it doesn't, close the app fully and open it again.
2. Tap the logo 5 times again to close the box. Leave the app on the **Play** tab.

## Observation script (don't coach)
Say exactly: **"Make me a game where PIP jumps over lava."** Then stay quiet. Write down:
- the first place he pauses for more than ~10 seconds, or asks for help (what screen, what he was looking for)
- whether he finds Start building without the story questions
- whether he makes a rock (✨ Create → Create New Element → Make a rock) or grabs one from the shelf
- whether he gets the rock over the lava (the colour dots and the status bar turn green/yellow)
- whether he plays and reaches the flag, and how many tries
- whether he can show it to you from **My games** afterwards
Stop the clock when he hands you the iPad and says it's ready. Five minutes is a target, not a rule.

The intended path: Build tab → + Create a game → 🌋 Start building → (Bolt says to put a rock over the lava) →
✨ Create → Create New Element → Make a rock → Pull/Push a bit → 💾 Save → ➕ Save & place in my game → Move the rock
between the two platforms → ▶ Play → reach the flag → ← back → My games.
If he gets stuck, the 🤖 button (top left of the level) and tapping the status bar both point at the problem jump.

## Real-iPad checklist (things the browser tests can't prove)
- [ ] Face/Touch ID is NOT needed for any of this (Parent Controls are separate).
- [ ] In the level editor, one finger on empty space turns the camera; dragging the coloured arrows moves the rock;
      the two never fight. Two fingers zoom and slide.
- [ ] Dragging a part tile up from the shelf into the level drops it where the finger lifts.
- [ ] In VolcanoSculpt the GameForge bar (← My level · 🧍 PIP · 💾 Save) is visible and covers nothing important.
- [ ] Sculpting the rock with a finger and with Apple Pencil both work.
- [ ] ▶ Try this jump starts PIP just before the jump; Menu brings you back with the rock where you left it.
- [ ] The touch Jump button lands PIP on the rock (not just the scripted test).
- [ ] After beating it, close the app completely (swipe it away), reopen: My games shows "💾 Saved on this iPad",
      the game plays from there, and PIP still lands on the rock.
- [ ] My games → 📦 Back up everything → the share sheet → Save to Files. The card then says "☁︎ Backed up".
      (If you cancel, it must not say Backed up.)
- [ ] Parent Controls set to Gentle still block Rooms after closing and reopening the app.

## Already verified in the browser (headless Chrome, simulated touch, real game + real VolcanoSculpt)
`src/test/forge/kidloop-e2e.mjs` 22/22: Start building skips the interview; starter is red until a rock is placed; 🤖
hint works in quiet mode; rock made in VolcanoSculpt arrives as a solid; over the gap the check turns reachable; Try this
jump lands the real PIP controller on the rock and doesn't count as a win; edits kept; full play reaches the flag and
marks Playtested; reopen and replay from My games lands on the rock again; bounds, colour, size, turn, spot and
behaviour identical; updating the shared rock drops Playtested on every level using it and beating it restores it;
download is reported as a download, not "Backed up"; restore into a clean browser profile brings the level, rock and
settings and PIP lands there; Gentle restriction survives a reload; grown-up tools show no GitHub key field; PIP's model
files unchanged.

## Still needs the Mac (not needed for this test)
Server publishing (docs/PUBLISHING.md): two Worker secrets and a deploy. Nothing was published or changed for this test.
