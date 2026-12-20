// Game Forge AI server (Cloudflare Worker).
// Turns a kid's typed idea into a game for the Game Forge web app, using your Claude API key.
// Setup steps are in AI-SETUP.md.
// Also runs the rooms for playing together (the Room class at the bottom), when deployed with wrangler.

import { DurableObject } from 'cloudflare:workers';

const RULES = "You design small 3D games (platform, battle or shop games) for kids aged 8-11 from their own words. Reply with ONLY one JSON object, no other text, in exactly this shape:\n{\"title\":string (max 40 chars, fun),\n \"note\":string (one short cheerful sentence to the kid about what you made; if you changed anything for safety, say what you did instead),\n \"theme\":{\"sky\":\"#rrggbb\",\"ground\":\"#rrggbb\",\"floor\":\"grass|lava|water|void\",\"light\":\"day|sunset|night\",\"decor\":\"trees|rocks|crystals|clouds|candy|city|none\"},\n \"player\":{\"speed\":1-10,\"jump\":1-10,\"gravity\":1-10,\"hp\":3-10,\"color\":\"#rrggbb\"},\n \"blaster\":{\"kind\":\"paintball|foam|laser|snowball|bubbles\",\"color\":\"#rrggbb\",\"rate\":1-10},\n \"platforms\":[{\"x\":n,\"y\":n,\"z\":n,\"w\":n,\"d\":n,\"h\":n,\"color\":\"#rrggbb\",\"kind\":\"normal|bounce|crumble\",\"move\":null or {\"axis\":\"x|y|z\",\"dist\":1-6,\"speed\":0.3-2}}],\n \"hazards\":[{\"type\":\"lava|spikes|spinner\",\"x\":n,\"y\":n,\"z\":n,\"w\":n,\"d\":n,\"speed\":0.5-2}],\n \"coins\":[[x,y,z]],\n \"enemies\":[{\"type\":\"robot|slime|drone|monster|ghost\",\"x\":n,\"y\":n,\"z\":n,\"hp\":1-5,\"speed\":1-10,\"shoots\":true|false,\"color\":\"#rrggbb\",\"size\":0.6-2}],\n \"boss\":null or {\"type\":\"robot|slime|drone|monster|ghost\",\"name\":string,\"x\":n,\"y\":n,\"z\":n,\"hp\":8-40,\"speed\":1-8,\"shoots\":true|false,\"color\":\"#rrggbb\",\"size\":2-5},\n \"goal\":{\"x\":n,\"y\":n,\"z\":n},\n \"win\":\"goal|boss|coins\",\n \"checkpoints\":[[x,y,z]],\n \"timeLimit\":0 or 30-300,\n \"music\":\"chiptune|synthwave|spooky|orchestral|none\",\n \"zones\":[{\"x\":n,\"y\":n,\"z\":n,\"r\":3-15,\"sound\":\"wind|waves|birds|bubbles|lava|spooky|machine\"}],\n \"sounds\":{} or {\"<event>\":{\"sound\":\"<name>\",\"repeat\":\"always|half|once\",\"wobble\":true|false,\"volume\":0-1}}}\nWorld rules:\n- Units are meters. A platform's y is its TOP surface height; h is its thickness (default 1). The player starts at x=0,z=0 on a 6x6 start pad whose top is y=0 (added for you; do not overlap it). Defaults speed 6, jump 6, gravity 5: the player can jump about 2.5 m up and about 5 m across.\n- Keep x and z within -70..70 and y within -5..40.\n- Every platform must be reachable from the previous one: edge-to-edge horizontal gap at most 3.5 and rise at most 2. Platforms are usually 3-6 wide; arenas 12-20.\n- floor \"grass\": walkable ground at y=0 (good for battle arenas). \"lava\": falling costs a heart. \"water\"/\"void\": falling respawns. Obstacle courses use lava, water or void with a winding path of 18-40 platforms that climbs, curves and includes a few moving platforms.\n- Coins float about 1 above a surface; give 10-30 along the path.\n- Enemies and the boss stand on a platform or the ground: their y is that surface's top, and the platform must be big enough (at least 4x4, boss arena at least 12x12). Use 3-12 enemies. Hazards sit on a surface (y = its top); spinners are rotating bars (w = bar length 3-7) on a platform at least as wide.\n- The goal (a flag) stands on the last platform (goal y = its top). win: \"goal\" = reach the flag, \"boss\" = pop the boss, \"coins\" = collect every coin. Use \"boss\" when a boss is the point.\n- Bright, saturated cartoon colors that fit the idea.\n- Platform kinds: \"bounce\" pads launch the player about 6 m up (great for reaching high places); \"crumble\" blocks break half a second after you land and come back after 4 s (never moving). Use a few of each in courses; most platforms stay \"normal\".\n- Put 1-3 checkpoints on platforms along long courses (checkpoint y = that surface's top). Set timeLimit only if the kid asks for a race or timer, else 0.\n- Pick music that fits the mood: chiptune for bright and fun, synthwave for space or neon, spooky for ghosts and night, orchestral for big boss battles. Add 0-3 sound spots (zones) where they fit, like lava near lava or birds in a jungle.\n- \"sounds\" is optional; only fill it if the kid asks for certain sounds. Events: jump, land, dash, step, coin, lava, bounce, break, start, checkpoint, timerlow, win, lose, shoot, pop, hurt. Sounds: boing, hop, blip, coin, chime, zap, laser, pop, splash, sizzle, crash, whoosh, step, thud, ding, fanfare, buzzer, tick, ouch, none.\nGame type: set \"kind\". Use \"adventure\" (the default) for running, jumping, racing, blasting, boss and coin games. Use \"shop\" when the idea is about making, cooking, mixing or selling things to customers (smoothies, pizza, ice cream, burgers, potions, a lemonade stand). For a shop game add \"shop\":{\"place\":string (shop name, max 30 chars),\"item\":string (what you sell, singular),\"verb\":\"Blend|Bake|Mix|Stir|Grill|Scoop|Brew|Freeze\",\"counter\":\"#rrggbb\",\"ingredients\":[{\"name\":string (max 14 chars),\"color\":\"#rrggbb\"}] (4-6 that fit the idea),\"time\":seconds 45-180,\"goal\":points to win 60-400}, and leave platforms, hazards, coins and enemies empty. Each correct order earns 10-20 points. The theme still dresses the scene around the shop.\nArt style: set \"style\" to \"cartoon\" (round and bright, the default), \"blocky\" (everything made of chunky cubes, like a block-building game), \"neon\" (dark world with glowing outlines; great for space, arcade or a night city) or \"retro\" (90s console 3D look with chunky shapes and blurry textures; great for spy or secret-agent missions). Use the style the kid asks for, otherwise the one that fits best.\nCamera: set \"camera\" to \"first\" when the kid asks for first person, FPS or seeing through the hero's eyes; otherwise \"third\".\nFor games set in outer space, set theme.env \"space\", floor \"void\", light \"night\" and keep style \"cartoon\": that gives the realistic space look (asteroid field, nebula, metal decks with glowing edges, astronaut hero).\ntheme.decor \"city\" puts tall buildings around the level; use floor \"grass\" with a gray ground for streets.\nNever turn a non-fighting idea into a fighting game: if the kid describes a shop, cooking or selling game, make a shop game.\nAlways kid-safe and cartoony: no blood, gore, dying words, real guns, real people, brands, copyrighted characters, horror, or mean content. Turn those into cartoon versions instead (blasters shoot paintballs, foam darts, lasers, snowballs or bubbles; enemies pop into confetti; invent original characters with fun names). Never refuse: always make a fun, safe game.";

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = String(env.ALLOWED_ORIGIN || '').split(',').map(s => s.trim()).filter(Boolean);
    const okOrigin = allowed.includes(origin);
    const cors = {
      'Access-Control-Allow-Origin': okOrigin ? origin : (allowed[0] || ''),
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Vary': 'Origin'
    };
    const reply = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    // Owner publishing (VolcanoForge "Publish to Try a sample" and the parts library). The GitHub write token stays
    // here as a secret (GITHUB_TOKEN); the browser only sends the owner's admin password (secret ADMIN_KEY), checked
    // on every call, with at most 8 wrong tries per hour per address. Only these paths can be written.
    if (request.method === 'POST' && new URL(request.url).pathname.startsWith('/publish/')) {
      if (!okOrigin) return reply({ error: 'origin' }, 403);
      if (!env.ADMIN_KEY || !env.GITHUB_TOKEN) return reply({ error: 'setup' }, 501);
      const ip = request.headers.get('CF-Connecting-IP') || 'x', kBad = 'pubbad:' + ip + ':' + new Date().toISOString().slice(0, 13);
      if (env.LIMITS && Number(await env.LIMITS.get(kBad) || 0) >= 8) return reply({ error: 'wait' }, 429);
      let body; try { body = await request.json(); } catch (e) { return reply({ error: 'bad' }, 400); }
      const enc = new TextEncoder(), h = async t => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(String(t || ''))));
      const [x, y] = await Promise.all([h(body.key), h(env.ADMIN_KEY)]); let diff = 0; for (let i = 0; i < 32; i++) diff |= x[i] ^ y[i];
      if (diff) { if (env.LIMITS) await env.LIMITS.put(kBad, String(Number(await env.LIMITS.get(kBad) || 0) + 1), { expirationTtl: 7200 }); return reply({ error: 'key' }, 401); }
      const repo = env.GITHUB_REPO || 'rnpgv784r4-alt/gameforge', branch = env.GITHUB_BRANCH || 'main';
      const gh = async (path, opt = {}) => { const r = await fetch('https://api.github.com/repos/' + repo + path, { method: opt.method || 'GET', headers: { 'Authorization': 'Bearer ' + env.GITHUB_TOKEN, 'Accept': 'application/vnd.github+json', 'User-Agent': 'gameforge-publish', 'X-GitHub-Api-Version': '2022-11-28', ...(opt.body ? { 'Content-Type': 'application/json' } : {}) }, body: opt.body ? JSON.stringify(opt.body) : undefined }); const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(j.message || 'github ' + r.status); e.status = r.status; throw e; } return j; };
      const okPath = p => typeof p === 'string' && !p.includes('..') && /^(samples\/[\w\-\/.]+|assets\/(models|thumbs)\/[\w\-.]+|assets\/catalog\.json)$/.test(p);
      const op = new URL(request.url).pathname.slice(9);
      try {
        if (op === 'check') return reply({ ok: true, repo });
        if (op === 'read') { if (!okPath(body.path)) return reply({ error: 'path' }, 400); try { const j = await gh('/contents/' + body.path + '?ref=' + branch); if (j.content) return reply({ b64: j.content.replace(/\s/g, '') }); const b = await (await fetch(j.download_url)).arrayBuffer(); let s2 = ''; const u = new Uint8Array(b); for (let i = 0; i < u.length; i += 32768) s2 += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return reply({ b64: btoa(s2) }); } catch (e) { if (e.status === 404) return reply({ error: 'missing' }, 404); throw e; } }
        // whole-game releases: the restore points are branches named rollback/...; restoring makes a NEW commit on main
        // with that release's files, so the restore itself can be undone the same way
        if (op === 'releases') { const br = await gh('/branches?per_page=100'); const out = []; for (const b of br.filter(x => /^rollback\//.test(x.name)).slice(-30)) { const c = await gh('/commits/' + b.commit.sha); out.push({ name: b.name, sha: b.commit.sha, at: c.commit.committer.date, msg: c.commit.message.split('\n')[0] }); } const m = await gh('/commits/' + branch); return reply({ releases: out, live: { sha: m.sha, at: m.commit.committer.date, msg: m.commit.message.split('\n')[0] } }); }
        if (op === 'compare') { if (!/^rollback\/[\w\-.]+$/.test(String(body.name || ''))) return reply({ error: 'name' }, 400); const c = await gh('/compare/' + encodeURIComponent(body.name) + '...' + branch); return reply({ ahead: c.ahead_by, commits: (c.commits || []).map(x => x.commit.message.split('\n')[0]).slice(-20), files: (c.files || []).map(f => f.status + ' ' + f.filename).slice(0, 60) }); }
        if (op === 'restore') { if (!/^rollback\/[\w\-.]+$/.test(String(body.name || ''))) return reply({ error: 'name' }, 400); const rel = await gh('/commits/' + encodeURIComponent(body.name)); const ref = await gh('/git/ref/heads/' + branch); const nc = await gh('/git/commits', { method: 'POST', body: { message: 'Restore release ' + body.name + ' (from VolcanoForge grown-up tools)', tree: rel.commit.tree.sha, parents: [ref.object.sha] } }); await gh('/git/refs/heads/' + branch, { method: 'PATCH', body: { sha: nc.sha } }); return reply({ ok: true, sha: nc.sha }); }
        if (op === 'commit') {
          const files = Array.isArray(body.files) ? body.files : [];
          if (!files.length || files.length > 60 || files.some(f => !okPath(f.path) || typeof f.b64 !== 'string') || files.reduce((n, f) => n + f.b64.length, 0) > 25e6) return reply({ error: 'files' }, 400);
          const ref = await gh('/git/ref/heads/' + branch), head = ref.object.sha, c = await gh('/git/commits/' + head), tree = [];
          for (const f of files) { const bl = await gh('/git/blobs', { method: 'POST', body: { content: f.b64, encoding: 'base64' } }); tree.push({ path: f.path, mode: '100644', type: 'blob', sha: bl.sha }); }
          const t = await gh('/git/trees', { method: 'POST', body: { base_tree: c.tree.sha, tree } });
          const nc = await gh('/git/commits', { method: 'POST', body: { message: String(body.message || 'Publish from VolcanoForge').slice(0, 200), tree: t.sha, parents: [head] } });
          await gh('/git/refs/heads/' + branch, { method: 'PATCH', body: { sha: nc.sha } });
          return reply({ ok: true, sha: nc.sha });
        }
        return reply({ error: 'op' }, 404);
      } catch (e) { return reply({ error: 'github', detail: String(e.message || e).slice(0, 200) }, 502); }
    }

    // Playing together: hands out short-lived relay (TURN) details so two iPads can link up
    // even when the Wi-Fi blocks a direct connection. Needs TURN_KEY_ID and TURN_KEY_API_TOKEN.
    if (request.method === 'GET' && new URL(request.url).pathname === '/ice') {
      if (!okOrigin) return reply({ error: 'origin' }, 403);
      if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return reply({ iceServers: null, error: 'noturn' });
      if (env.LIMITS) { // stop anyone from grabbing relay details over and over
        const k = 'ice:' + new Date().toISOString().slice(0, 10) + ':' + (request.headers.get('CF-Connecting-IP') || 'unknown');
        const n = Number(await env.LIMITS.get(k) || 0);
        if (n >= Number(env.DAILY_ROOMS_PER_DEVICE || 60)) return reply({ iceServers: null, error: 'limit' }, 429);
        await env.LIMITS.put(k, String(n + 1), { expirationTtl: 172800 });
      }
      try {
        const r = await fetch('https://rtc.live.cloudflare.com/v1/turn/keys/' + env.TURN_KEY_ID + '/credentials/generate-ice-servers', {
          method: 'POST',
          headers: { 'Authorization': 'Bearer ' + env.TURN_KEY_API_TOKEN, 'Content-Type': 'application/json' },
          body: JSON.stringify({ ttl: 14400 })
        });
        if (!r.ok) return reply({ iceServers: null, error: 'turn' });
        const j = await r.json();
        const list = Array.isArray(j.iceServers) ? j.iceServers : (j.iceServers ? [j.iceServers] : []);
        const ice = list.map(x => {
          const urls = (Array.isArray(x.urls) ? x.urls : [x.urls]).filter(u => typeof u === 'string' && !/:53(\?|$)/.test(u));
          return urls.length ? { ...x, urls } : null;
        }).filter(Boolean);
        return reply({ iceServers: ice });
      } catch (e) { return reply({ iceServers: null, error: 'turn' }); }
    }
    // Playing together: each room code gets its own little relay that passes messages between the iPads.
    const path = new URL(request.url).pathname;
    // Join alerts: the public half of this server's push key (made and kept by the server itself, see Room).
    if (request.method === 'GET' && path === '/vapid') {
      if (!okOrigin) return reply({ error: 'origin' }, 403);
      if (!env.ROOMS) return reply({ error: 'setup' }, 501);
      try { const r = await env.ROOMS.get(env.ROOMS.idFromName('__vapid')).fetch('https://room/__vapid'); return reply(await r.json()); }
      catch (e) { return reply({ error: 'vapid' }, 500); }
    }
    if (request.method === 'GET' && path.startsWith('/room/')) {
      if (!okOrigin) return new Response('origin', { status: 403 });
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
      if (!env.ROOMS) return new Response('rooms are not set up', { status: 501 });
      const code = path.slice(6).toUpperCase();
      if (!/^[A-Z]{4}$/.test(code)) return new Response('bad code', { status: 400 });
      if (env.LIMITS) {
        const k = 'room:' + new Date().toISOString().slice(0, 10) + ':' + (request.headers.get('CF-Connecting-IP') || 'unknown');
        const n = Number(await env.LIMITS.get(k) || 0);
        if (n >= Number(env.DAILY_ROOMS_PER_DEVICE || 200)) return new Response('limit', { status: 429 });
        await env.LIMITS.put(k, String(n + 1), { expirationTtl: 172800 });
      }
      return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
    }

    // Pip's Space Adventure: global top 10 (stored in the LIMITS KV namespace under one key).
    if (path === '/scores') {
      if (!okOrigin) return reply({ error: 'origin' }, 403);
      if (!env.LIMITS) return reply({ error: 'setup' }, 501);
      const DIFF = ['easy', 'normal', 'hard'];
      const urlDiff = new URL(request.url).searchParams.get('diff');
      let body = null;
      if (request.method === 'POST') { try { body = await request.json(); } catch (e) { return reply({ error: 'bad' }, 400); } }
      const diff = DIFF.includes(body && body.diff) ? body.diff : DIFF.includes(urlDiff) ? urlDiff : 'normal';
      const KEY = 'board:adventure:v1' + (diff === 'normal' ? '' : ':' + diff);
      let list = [];
      try { list = JSON.parse(await env.LIMITS.get(KEY) || '[]'); } catch (e) { list = []; }
      if (!Array.isArray(list)) list = [];
      const top = () => list.slice(0, 10).map((r, i) => ({ rank: i + 1, name: r.name, t: r.t, c: r.c }));
      if (request.method === 'GET') return reply({ top: top(), count: list.length, diff });
      if (request.method !== 'POST') return reply({ error: 'method' }, 405);
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
      const kIp = 'score:' + new Date().toISOString().slice(0, 10) + ':' + ip;
      const used = Number(await env.LIMITS.get(kIp) || 0);
      if (used >= Number(env.DAILY_SCORES_PER_DEVICE || 30)) return reply({ error: 'limit' }, 429);
      await env.LIMITS.put(kIp, String(used + 1), { expirationTtl: 172800 });
      // times per level (seconds); reject anything faster than a perfect run could be
      const lv = Array.isArray(body && body.levels) ? body.levels.slice(0, 4).map(Number) : [];
      const floor = [8, 12, 15, 20];
      if (lv.length !== 4 || lv.some((v, i) => !isFinite(v) || v < floor[i] || v > 3600)) return reply({ error: 'times' }, 400);
      const t = Math.round(lv.reduce((a, b) => a + b, 0) * 10) / 10;
      const c = Math.max(0, Math.min(400, Math.round(Number(body.coins) || 0)));
      const name = cleanName(body.name);
      const id = String((body && body.id) || '').replace(/[^a-z0-9]/gi, '').slice(0, 24) || ip;
      const old = list.find(r => r.id === id);
      let mine;
      if (old) { if (t < old.t || (t === old.t && c > old.c)) { old.t = t; old.c = c; } old.name = name; mine = old; }
      else { mine = { id, name, t, c, d: Date.now() }; list.push(mine); }
      list.sort((a, b) => a.t - b.t || b.c - a.c || a.d - b.d);
      list = list.slice(0, 100);
      await env.LIMITS.put(KEY, JSON.stringify(list));
      const rank = list.indexOf(mine) + 1;
      return reply({ top: top(), rank: rank || null, you: { name: mine.name, t: mine.t, c: mine.c }, diff });
    }

    if (request.method !== 'POST') return reply({ error: 'method' }, 405);
    if (!okOrigin) return reply({ error: 'origin' }, 403);
    if (!env.ANTHROPIC_API_KEY) return reply({ error: 'setup' }, 500);

    let body;
    try { body = await request.json(); } catch (e) { return reply({ error: 'bad' }, 400); }
    const idea = String((body && body.idea) || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 500);
    if (!idea) return reply({ error: 'empty' }, 400);

    // Daily limits, so one device (or everyone together) can't run up your bill.
    const day = new Date().toISOString().slice(0, 10);
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const perDevice = Number(env.DAILY_LIMIT_PER_DEVICE || 5);
    const total = Number(env.DAILY_LIMIT_TOTAL || 50);
    if (env.LIMITS) {
      const kIp = 'ip:' + day + ':' + ip, kAll = 'all:' + day;
      const [a, b] = await Promise.all([env.LIMITS.get(kIp), env.LIMITS.get(kAll)]);
      if (Number(a || 0) >= perDevice || Number(b || 0) >= total) return reply({ error: 'limit' }, 429);
      await Promise.all([
        env.LIMITS.put(kIp, String(Number(a || 0) + 1), { expirationTtl: 172800 }),
        env.LIMITS.put(kAll, String(Number(b || 0) + 1), { expirationTtl: 172800 })
      ]);
    }

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: env.MODEL || 'claude-sonnet-5-5',
        max_tokens: 8000,
        messages: [{ role: 'user', content: RULES + '\n\nThe kid\'s idea: """' + idea + '"""' }]
      })
    });
    if (!res.ok) return reply({ error: 'upstream' }, 502);
    const data = await res.json();
    const text = (data.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
    const i = text.indexOf('{'), j = text.lastIndexOf('}');
    if (i < 0 || j <= i) return reply({ error: 'nojson' }, 502);
    let spec;
    try { spec = JSON.parse(text.slice(i, j + 1)); } catch (e) { return reply({ error: 'nojson' }, 502); }
    return reply({ spec });
  }
};

// One Room per 4-letter code. The host's iPad and up to 7 others connect by WebSocket;
// the Room just passes their messages along.
// Join alerts: if the host leaves the app (or iOS pauses it), the room waits for them instead of closing:
// 90 seconds, or 10 minutes if they turned on alerts. Friends can still join, and each join sends the host
// a push notification ("Someone joined room ABCD!") so they can come back and start. The only things kept
// are the host's room key, their push address and when they left; they are deleted when the room ends.
// The push signing key is made by the server the first time it's needed and kept in its own Room
// ("__vapid"), so there is nothing to set up and no secret to paste anywhere.
// Leaderboard names are 3-letter initials, arcade style: A-Z only, rude combos swapped for a fun one.
const BAD3 = ['ASS','FUK','FUC','FCK','FUQ','FKU','SEX','KKK','FAG','DIK','DIC','DCK','COK','CUM','KUM','JIZ','TIT','POO','PEE','PIS','WTF','NIG','NGR','GAY','XXX','HOE','KYS','SUK','VAG','NAZ','SHT','STD','POS','SOB','BUM','FAT','UGH','DIE','KIL','GUN'];
const OK3 = ['ACE','PIP','ZAP','JET','SKY','STAR'.slice(0, 3),'ORB','UFO'];
function cleanName(v) {
  const n = String(v || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
  if (n.length !== 3 || BAD3.includes(n)) return OK3[Math.floor(Math.random() * OK3.length)];
  return n;
}

const GRACE = 90 * 1000, GRACE_ALERTS = 10 * 60 * 1000;
const PUSH_HOSTS = /^(web\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uText = str => b64u(new TextEncoder().encode(str));
function cleanSub(x) {
  try {
    const u = new URL(String(x && x.endpoint || ''));
    if (u.protocol !== 'https:' || !PUSH_HOSTS.test(u.hostname)) return null;
    return { endpoint: u.href.slice(0, 1000) };
  } catch (e) { return null; }
}

export class Room extends DurableObject {
  async vapid(withPrivate) {   // only reached from inside this worker (the public /vapid route gets the public half)
    let k = await this.ctx.storage.get('vapid');
    if (!k) {
      const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
      const priv = await crypto.subtle.exportKey('jwk', pair.privateKey);
      const pub = b64u(await crypto.subtle.exportKey('raw', pair.publicKey));
      k = { priv, pub };
      await this.ctx.storage.put('vapid', k);
    }
    return withPrivate ? k : { pub: k.pub };
  }
  async push(hs) {   // a no-payload Web Push (the app's service worker writes the message), signed with VAPID
    if (!hs || !hs.sub) return;
    const now = Date.now();
    if (hs.lastPush && now - hs.lastPush < 15000) return;   // one buzz per 15 s at most
    hs.lastPush = now; await this.ctx.storage.put('hs', hs);
    try {
      const r = await this.env.ROOMS.get(this.env.ROOMS.idFromName('__vapid')).fetch('https://room/__vapid?priv=1');
      const k = await r.json();
      const key = await crypto.subtle.importKey('jwk', k.priv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
      const site = String(this.env.ALLOWED_ORIGIN || '').split(',')[0].trim() || 'https://example.com';
      const head = b64uText(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
      const body = b64uText(JSON.stringify({ aud: new URL(hs.sub.endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: site }));
      const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(head + '.' + body));
      const res = await fetch(hs.sub.endpoint, { method: 'POST', headers: { TTL: '600', Urgency: 'high', Topic: 'gfjoin', Authorization: 'vapid t=' + head + '.' + body + '.' + b64u(sig) + ', k=' + k.pub, 'Content-Length': '0' } });
      if (res.status === 404 || res.status === 410) { hs.sub = null; await this.ctx.storage.put('hs', hs); }
    } catch (e) {}
  }
  async alarm() {   // the host never came back: close the room
    const hs = await this.ctx.storage.get('hs');
    if (hs && hs.away && Date.now() - hs.away < (hs.sub ? GRACE_ALERTS : GRACE) - 2000) {
      await this.ctx.storage.setAlarm(hs.away + (hs.sub ? GRACE_ALERTS : GRACE)); return;
    }
    const att = w => { try { return w.deserializeAttachment() || {}; } catch (e) { return {}; } };
    if (this.ctx.getWebSockets().some(w => w.readyState === 1 && att(w).role === 'host')) return;
    this.ctx.getWebSockets().forEach(w => { try { w.close(4006, 'host left'); } catch (e) {} });
    await this.ctx.storage.delete('hs');
  }
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/__vapid') return new Response(JSON.stringify(await this.vapid(url.searchParams.get('priv') === '1')));
    const role = url.searchParams.get('role');
    const key = String(url.searchParams.get('key') || '').slice(0, 40);
    const pair = new WebSocketPair();
    const client = pair[0], server = pair[1];
    const live = this.ctx.getWebSockets().filter(w => w.readyState !== 3);
    const att = w => { try { return w.deserializeAttachment() || {}; } catch (e) { return {}; } };
    const host = live.find(w => att(w).role === 'host');
    let hs = await this.ctx.storage.get('hs');
    const now = Date.now();
    const waiting = hs && hs.away && now - hs.away < (hs.sub ? GRACE_ALERTS : GRACE);   // host stepped away, room still held
    this.ctx.acceptWebSocket(server);
    const say = obj => { try { server.send(JSON.stringify(obj)); } catch (e) {} };
    if (role === 'host') {
      if ((host && att(host).key !== key) || (!host && waiting && hs.key !== key)) { say({ t: '_taken' }); server.close(4001, 'taken'); }
      else {
        if (host) { try { host.serializeAttachment({ role: 'old' }); host.close(4002, 'replaced'); } catch (e) {} }
        server.serializeAttachment({ role: 'host', key });
        const back = !!(hs && hs.key === key);
        hs = { key, sub: back ? hs.sub : null, away: 0 };
        await this.ctx.storage.put('hs', hs);
        await this.ctx.storage.deleteAlarm();
        say({ t: '_ok' });
        // friends who joined (or stayed) while the host was away: hand them over again
        live.filter(w => w.readyState === 1 && att(w).role === 'join').forEach(w => {
          say({ t: '_joined', from: att(w).id });
          try { w.send(JSON.stringify({ t: '_back' })); } catch (e) {}
        });
      }
    } else {
      const joiners = live.filter(w => att(w).role === 'join');
      if (!host && !waiting) { say({ t: '_nohost' }); server.close(4004, 'no room'); }
      else if (joiners.length >= 7) { say({ t: '_full' }); server.close(4003, 'full'); }
      else {
        const id = crypto.randomUUID().replace(/-/g, '').slice(0, 10);
        server.serializeAttachment({ role: 'join', id });
        say({ t: '_ok', id });
        if (host) { try { host.send(JSON.stringify({ t: '_joined', from: id })); } catch (e) {} }
        else { say({ t: '_away', alerts: !!hs.sub }); this.ctx.waitUntil(this.push(hs)); }
      }
    }
    return new Response(null, { status: 101, webSocket: client });
  }
  webSocketMessage(ws, msg) {
    if (typeof msg !== 'string' || msg.length > 500000) return;
    let m; try { m = JSON.parse(msg); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    const att = w => { try { return w.deserializeAttachment() || {}; } catch (e) { return {}; } };
    const me = att(ws);
    const live = this.ctx.getWebSockets().filter(w => w !== ws && w.readyState === 1);
    if (me.role === 'host') {
      if (m.t === '_bye') {   // the host closed the room on purpose: no waiting, close it now
        try { ws.serializeAttachment({ role: 'gone' }); } catch (e) {}
        live.filter(w => att(w).role === 'join').forEach(w => { try { w.close(4006, 'host left'); } catch (e) {} });
        this.ctx.waitUntil((async () => { await this.ctx.storage.delete('hs'); await this.ctx.storage.deleteAlarm(); })());
        return;
      }
      if (m.t === '_push') {   // the host turned on join alerts: remember where to send them
        const sub = cleanSub(m.sub);
        this.ctx.waitUntil((async () => { const hs = (await this.ctx.storage.get('hs')) || { key: me.key, away: 0 }; if (hs.key !== me.key) return; hs.sub = sub; await this.ctx.storage.put('hs', hs); })());
        try { ws.send(JSON.stringify({ t: '_pushok', on: !!sub })); } catch (e) {}
        return;
      }
      if (m.t === '_kick') { live.filter(w => att(w).role === 'join' && att(w).id === m.to).forEach(w => { try { w.close(4005, 'bye'); } catch (e) {} }); return; }
      const out = JSON.stringify(m.d);
      live.filter(w => att(w).role === 'join' && (m.to === '*' || att(w).id === m.to)).forEach(w => { try { w.send(out); } catch (e) {} });
    } else if (me.role === 'join') {
      const host = live.find(w => att(w).role === 'host');
      if (host) { try { host.send(JSON.stringify({ from: me.id, d: m.d })); } catch (e) {} }
    }
  }
  gone(ws) {
    const att = w => { try { return w.deserializeAttachment() || {}; } catch (e) { return {}; } };
    const me = att(ws);
    try { ws.serializeAttachment({ role: 'gone' }); } catch (e) {}
    const live = this.ctx.getWebSockets().filter(w => w !== ws && w.readyState === 1);
    if (me.role === 'host') {   // keep the room for a while (see GRACE); friends are told the host will be back
      this.ctx.waitUntil((async () => {
        const hs = (await this.ctx.storage.get('hs')) || { key: me.key, sub: null };
        if (hs.key !== me.key || live.some(w => att(w).role === 'host')) return;
        hs.away = Date.now(); await this.ctx.storage.put('hs', hs);
        await this.ctx.storage.setAlarm(hs.away + (hs.sub ? GRACE_ALERTS : GRACE));
        live.filter(w => att(w).role === 'join').forEach(w => { try { w.send(JSON.stringify({ t: '_away', alerts: !!hs.sub })); } catch (e) {} });
      })());
    } else if (me.role === 'join') {
      const host = live.find(w => att(w).role === 'host');
      if (host) { try { host.send(JSON.stringify({ t: '_left', from: me.id })); } catch (e) {} }
    }
    try { ws.close(1000, 'bye'); } catch (e) {}
  }
  webSocketClose(ws) { this.gone(ws); }
  webSocketError(ws) { this.gone(ws); }
}
