# Game Forge source

Site files at the repo root are BUILT from this folder.

Build:  python3 src/player/build.py   -> src/player/site/index.html + ai-setup.html
Then copy those two files to the repo root.

- forge/engine.js   3D engine (three.js r128). Spliced into forge/index.html inside <script id="engine">.
- forge/index.html  engine + engine CSS + home-screen parts that build.py copies.
- player/           site page template, AI setup guide, build.py.
- player/ai/worker.js + server/wrangler.jsonc   Cloudflare Worker "gameforge-ai" (deploy from Mac: npx wrangler deploy).
  The Claude API key is a Wrangler secret (ANTHROPIC_API_KEY). Never commit it.
- test/  headless Playwright tests with a fake three.js (mock3.js):
  python3 src/test/t_styles.py  (every world/type/style/camera)
  python3 src/test/t_shop.py    (one Shop Rush round)
- forge/gen_home2.py is an old one-off generator (needs gen_home.py, not kept).
