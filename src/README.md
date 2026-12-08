# Game Forge source

Site files at the repo root are BUILT from this folder.

Build:
  python3 src/forge/sync_engine.py   (copies forge/engine.js into forge/index.html)
  python3 src/player/build.py        -> src/player/site/index.html + ai-setup.html
Then copy those two files to the repo root.

- forge/engine.js   3D engine (three.js r128). Spliced into forge/index.html inside <script id="engine">.
- forge/index.html  engine + engine CSS + home-screen parts that build.py copies.
- volcano/          Volcano V2 adapter source (v2.1), its Node suite, audit tools, REVIEW.md / INTEGRATION.md / LAVA-LEAP.md,
                    and lavaleap/ (Lava Leap course tools and the course bot).
                    Copy runtime.mjs + volcano-core.mjs to /volcano/ after editing. Asset: /models/volcano-v2.glb.
- player/           site page template, AI setup guide, build.py.
- player/ai/worker.js + server/wrangler.jsonc   Cloudflare Worker "gameforge-ai" (deploy from Mac: npx wrangler deploy).
  The Claude API key is a Wrangler secret (ANTHROPIC_API_KEY). Never commit it.
- test/  headless Playwright tests with a fake three.js (mock3.js):
  python3 src/test/t_styles.py  (every world/type/style/camera)
  python3 src/test/t_shop.py    (one Shop Rush round)
  python3 src/test/t_pip.py     (Pip model code path, fake loader)
  python3 src/test/t_adv.py     (Pip's Space Adventure: every level mechanic, rocket, Core, finale)
  python3 src/test/t_pad.py     (Xbox / game controller with a fake pad)
  python3 src/test/t_board.py   (Galaxy Top 10: real worker code run locally in Node)
  python3 src/test/t_tesla.py [out.png]  (Level 4 Tesla orbs + stand-still shock; writes a player-camera preview)
  python3 src/test/t_pvp.py  (PvP arena: 3 iPads through a fake room relay; countdown, hits, first to 3, rematch, power-ups, falls, late joiner, 3-seat rebuild, portal bad guys, invite link)
  python3 src/test/t_arenas.py  (Lava Forge + Asteroid Drift: picker, same arena on both iPads, eruptions, Tesla gates, low gravity, sudden-death crumbling)
  python3 src/test/t_voice.py  (voice chat: 2 iPads with fake mics; mic starts off, link connects, sound flows, mute, hang up)
  python3 src/test/t_cool.py  (phones run cool mode: ~30 fps, no SSAO; iPads keep full speed)
  python3 src/test/t_tabs.py  (launcher tabs, world cards open the builder, big Play button)
  python3 src/test/t_diff.py    (Easy / Normal / Hard for the adventure)
  python3 src/test/t_sprocket.py (Sprocket-S4 replaces the minor orange robots)
  python3 src/test/t_boss.py     (Level 4 finale: Dread-Eye boss lightning + Orbital drone laser rings)
  python3 src/test/t_fence.py    (Level 3 Tesla fence: timing, damage, real-shader WebGL preview)
  python3 src/test/t_link.py     (home page order + #play=space direct link)
  python3 src/test/t_title.py    (yellow arcade level title, placement above Pip)
  python3 src/test/t_orb.py      (tin OrbDrone: charge, 3-pulse burst, cover, shock ring, debris, fallback)
  python3 src/test/t_slug.py     (Brain Slug: tracking, slime slick traction, 3 zaps -> melt, fallback)
  python3 src/test/t_jet.py      (double jump: jet-pack flames)
  python3 src/test/t_break.py    (mini rockets break asteroids, robots break apart, Sentry explodes, rocket launch)
  python3 src/test/t_bonus.py    (all-coins bonus: Bubble Shield / Mega Laser)
  python3 src/test/t_ship.py     (Pip-Retro-Rocket.glb: first-frame pose, one Launch per boarding, reset)
- Leaderboard: worker route /scores, stored in the LIMITS KV under board:adventure:v1. Redeploy the worker after changing it.
- Adventure levels are defined in engine.js: function adventure(n). Mechanics: '// ===== Adventure mechanics' block.
- Add ?debug=1 to the site URL for an on-screen error box.
- forge/gen_home2.py is an old one-off generator (needs gen_home.py, not kept).
