# Turning on owner publishing through the GameForge server

"Publish to Try a sample" and the parts-library tools write files into this GitHub repository. With this setup the
GitHub key is a secret on your Cloudflare Worker (`gameforge-ai`), and your iPad only needs an admin password.

One-time setup on your Mac (about 10 minutes):

1. **Make a GitHub key that can only change this game.** On github.com: your picture → Settings → Developer settings →
   Personal access tokens → Fine-grained tokens → Generate new token.
   - Repository access: Only select repositories → `rnpgv784r4-alt/gameforge`
   - Permissions → Repository permissions → Contents: **Read and write** (leave everything else as it is)
   - Copy the token (it starts with `github_pat_`).
2. **Open Terminal in the server folder** and put the Worker code next to its settings:
   ```
   cd path/to/gameforge/src/server
   cp ../player/ai/worker.js .
   ```
3. **Store the two secrets on the Worker** (each command asks you to paste the value):
   ```
   npx wrangler secret put GITHUB_TOKEN
   npx wrangler secret put ADMIN_KEY
   ```
   For ADMIN_KEY, type a password only you know (at least 12 characters). This is what you'll type in Grown-up tools.
4. **Deploy:** `npx wrangler deploy`
5. On the iPad: open a level → ⚙︎ → Grown-up tools → type the admin password → Unlock.

How it's protected:
- The Worker only accepts publishing from the GameForge website address, checks the password on every call, and
  allows 8 wrong passwords per hour per connection.
- It can only write `samples/…`, `assets/models/…`, `assets/thumbs/…` and `assets/catalog.json`, never the game's code.
- The password stays on the iPad you unlocked (Sign out removes it). Change it any time with step 3 and redeploy.

Fallback (no server setup): Grown-up tools → "Advanced: use a GitHub token on this device instead". That keeps the
GitHub token in that browser, so only use it on your own device.
