# gameforge
- `src/test/t_alerts.py` — join alerts in the app: alert button / how to allow them, Leave closes the room at once, an alert tap takes the same room back, a friend who joins while the host is away is told to hang on.
- `node src/test/t_worker_rooms.mjs` — the room server's side: room held while the host is away (90 s, or 10 min with alerts), signed Web Push on join, host returns and gets the friends back, wrong key can't take it, it closes after the wait.
- `src/test/t_camera.py` — follow camera: re-centers behind Pip when he moves (also after free look), steady controls while a direction is held, no spin when running at the screen, R / double-tap reset, spring arm pulls in behind walls.
- `src/test/t_weapons.py` — PvP special weapons: Laser (warning beam, dodge, lethal hit, 3 shots), homing Rocket (lock-on, warning, jetpack/dash breaks lock), Flash grenade (slow + glitch, thrower safe), Shield blocks one hit, perch respawn times.
- `src/test/t_deep.py` — Level 3 "The Deep": float drop off the deck onto the lower tier, normal fall outside it, jump while floating, anti-gravity lift back up (10–15 s), hover at the top, camera pull-back.
