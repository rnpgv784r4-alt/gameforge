/* GameForge grown-up tools: publish levels to "Try a sample" and manage the parts library.

   Publishing writes files into the GameForge GitHub repository (one commit per publish), so it lasts for
   every player and keeps a full history. Only someone whose GitHub token can push to the repository can do
   it: GitHub checks the token on every write, so hiding buttons is not what protects it. The token stays on
   this device only (localStorage 'gf-admin-gh'); create a fine-grained token limited to this one repository
   with "Contents: Read and write".

   Files:  samples/index.json                    the list "Try a sample" shows
           samples/<slug>/v<N>.json               every published version (rollback = publish an old one again)
           samples/<slug>/thumb.jpg, <id>.glb     picture + any My Creations the level uses
           assets/catalog.json, assets/models/*, assets/thumbs/*   the parts library
*/
(function () {
  'use strict';
  const GH = { owner: 'rnpgv784r4-alt', repo: 'gameforge', branch: 'main' };
  const KEY = 'gf-admin-gh', WKEY = 'gf-admin-key';
  // Preferred: publish through the GameForge server (Cloudflare Worker in rooms.json). The GitHub token is a secret on
  // the server; this device keeps only the owner's admin password. Fallback: a GitHub token kept on this device.
  let relay = null;
  const relayUrl = async () => { if (relay !== null) return relay; try { const r = await fetch('rooms.json', { cache: 'no-cache' }); const j = await r.json(); relay = (j && j.relay) || ''; } catch (e) { relay = ''; } return relay; };
  const wkey = () => { try { return localStorage.getItem(WKEY) || ''; } catch (e) { return ''; } };
  async function wpost(op, body, key) {
    const r = await fetch((await relayUrl()) + '/publish/' + op, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ key: key || wkey() }, body || {})) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error === 'key' ? 'That admin password is wrong' : j.error === 'wait' ? 'Too many wrong passwords. Wait an hour.' : j.error === 'setup' ? 'The GameForge server isn\'t set up for publishing yet (needs ADMIN_KEY and GITHUB_TOKEN)' : j.error === 'missing' ? 'not found' : (j.detail || j.error || 'server error ' + r.status)); e.status = r.status === 404 && j.error === 'missing' ? 404 : r.status; throw e; }
    return j;
  }
  const viaWorker = () => !!wkey();
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let ctx = null, who = null;
  const tok = () => { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } };
  async function api(path, opt) {
    opt = opt || {};
    const r = await fetch('https://api.github.com/repos/' + GH.owner + '/' + GH.repo + path, {
      method: opt.method || 'GET', cache: 'no-store',
      headers: Object.assign({ Authorization: 'Bearer ' + (opt.token || tok()), Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, opt.body ? { 'Content-Type': 'application/json' } : {}),
      body: opt.body ? JSON.stringify(opt.body) : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(r.status === 401 ? 'GitHub says the token is wrong or expired' : r.status === 403 ? 'GitHub says this token can\'t write to the repository' : r.status === 404 ? 'not found' : (j.message || 'GitHub error ' + r.status)); e.status = r.status; throw e; }
    return j;
  }
  async function signIn(t) {
    const j = await api('', { token: t });
    if (!j.permissions || !j.permissions.push) throw new Error('That token can read the game but can\'t publish to it. Give it "Contents: Read and write" for ' + GH.repo + '.');
    localStorage.setItem(KEY, t);
    who = { repo: j.full_name, push: true };
    return who;
  }
  async function signInWorker(k) { const j = await wpost('check', {}, k); localStorage.setItem(WKEY, k); who = { repo: j.repo + ' (through the GameForge server)', push: true, worker: true }; return who; }
  async function check() { if (who) return who; if (wkey()) { try { return await signInWorker(wkey()); } catch (e) { if (e.status !== 401) return null; localStorage.removeItem(WKEY); } } if (!tok()) return null; try { return await signIn(tok()); } catch (e) { return null; } }
  const b64 = buf => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const b64txt = t => b64(new TextEncoder().encode(t));
  const fromB64 = s => { const b = atob(String(s).replace(/\s/g, '')); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  async function readJson(path, dflt) {
    if (viaWorker()) { try { const j = await wpost('read', { path }); return JSON.parse(new TextDecoder().decode(fromB64(j.b64))); } catch (e) { if (e.status === 404) return dflt; throw e; } }
    try { const j = await api('/contents/' + path + '?ref=' + GH.branch); return JSON.parse(new TextDecoder().decode(fromB64(j.content))); }
    catch (e) { if (e.status === 404) return dflt; throw e; }
  }
  async function readBin(path) { if (viaWorker()) return fromB64((await wpost('read', { path })).b64); const j = await api('/contents/' + path + '?ref=' + GH.branch); if (j.content) return fromB64(j.content); const r = await fetch(j.download_url); return new Uint8Array(await r.arrayBuffer()); }
  // one commit with all the files (all or nothing)
  async function commit(files, message) {
    if (viaWorker()) return (await wpost('commit', { files, message })).sha;
    const ref = await api('/git/ref/heads/' + GH.branch), head = ref.object.sha;
    const c = await api('/git/commits/' + head);
    const tree = [];
    for (const f of files) { const bl = await api('/git/blobs', { method: 'POST', body: { content: f.b64, encoding: 'base64' } }); tree.push({ path: f.path, mode: '100644', type: 'blob', sha: bl.sha }); }
    const t = await api('/git/trees', { method: 'POST', body: { base_tree: c.tree.sha, tree } });
    const nc = await api('/git/commits', { method: 'POST', body: { message, tree: t.sha, parents: [head] } });
    await api('/git/refs/heads/' + GH.branch, { method: 'PATCH', body: { sha: nc.sha } });
    return nc.sha;
  }
  const slugify = t => (String(t || 'level').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'level');

  async function publish(ed, P) {
    const res = ed.check();
    if (res.level.st === 'red') throw new Error('Fix the red problems first: ' + res.level.msg);
    if (!res.level.tested) throw new Error('Play this version all the way to the end first (that is the real test).');
    const idx = await readJson('samples/index.json', { levels: [] });
    const slug = P.sample || (slugify(P.title) + '-' + Math.random().toString(36).slice(2, 6));
    let entry = idx.levels.find(l => l.slug === slug);
    if (!entry) { entry = { slug, versions: [] }; idx.levels.push(entry); }
    const v = (entry.v || 0) + 1, files = [], copy = JSON.parse(JSON.stringify(P));
    copy.objs.forEach(o => { delete o.g; });
    for (const o of copy.objs) {
      if (o.t === 'prop' && o.u && o.u.startsWith('mc:')) {
        const id = o.u.slice(3), path = 'samples/' + slug + '/' + id + '.glb';
        if (!files.some(f => f.path === path)) { const r = await GFStore.get(id); if (!r) throw new Error('A creation used in the level is missing: ' + (o.name || id)); files.push({ path, b64: b64(r.glb) }); }
        o.u = path;
      }
    }
    copy.sample = slug; copy.id = null; copy.playOk = null;
    const spec = GFEditor.toSpec(copy), at = new Date().toISOString();
    files.push({ path: 'samples/' + slug + '/v' + v + '.json', b64: b64txt(JSON.stringify({ v, at, project: copy, spec })) });
    const shot = ed.snapshot('image/jpeg', 0.8); if (shot && shot.length > 1000) files.push({ path: 'samples/' + slug + '/thumb.jpg', b64: shot.split(',')[1] });
    Object.assign(entry, { title: P.title, world: (P.picks && P.picks.world) || 'lava', v, updated: at, thumb: 'samples/' + slug + '/thumb.jpg', hidden: false });
    entry.versions = (entry.versions || []).concat({ v, at, title: P.title });
    files.push({ path: 'samples/index.json', b64: b64txt(JSON.stringify(idx, null, 1)) });
    await commit(files, 'Publish sample level: ' + P.title + ' (v' + v + ')');
    return { slug, v };
  }
  async function rollback(slug, v) {
    const idx = await readJson('samples/index.json', { levels: [] }), entry = idx.levels.find(l => l.slug === slug);
    if (!entry) throw new Error('not published');
    const old = await readJson('samples/' + slug + '/v' + v + '.json', null); if (!old) throw new Error('version ' + v + ' not found');
    const nv = (entry.v || 0) + 1, at = new Date().toISOString();
    Object.assign(entry, { v: nv, updated: at, title: old.project.title });
    entry.versions = (entry.versions || []).concat({ v: nv, at, title: old.project.title, from: v });
    await commit([{ path: 'samples/' + slug + '/v' + nv + '.json', b64: b64txt(JSON.stringify(Object.assign({}, old, { v: nv, at, restoredFrom: v }))) }, { path: 'samples/index.json', b64: b64txt(JSON.stringify(idx, null, 1)) }], 'Roll back sample ' + slug + ' to v' + v);
    return nv;
  }
  async function setHidden(slug, hidden) {
    const idx = await readJson('samples/index.json', { levels: [] }), e = idx.levels.find(l => l.slug === slug); if (!e) return;
    e.hidden = hidden; await commit([{ path: 'samples/index.json', b64: b64txt(JSON.stringify(idx, null, 1)) }], (hidden ? 'Hide' : 'Show') + ' sample ' + slug);
  }

  // ---- whole-game releases (restore points are rollback/... branches); restore = a new commit with that release's files
  async function releases() {
    if (viaWorker()) return wpost('releases', {});
    const br = await api('/branches?per_page=100'), out = [];
    for (const b of br.filter(x => /^rollback\//.test(x.name)).slice(-30)) { const c = await api('/commits/' + b.commit.sha); out.push({ name: b.name, sha: b.commit.sha, at: c.commit.committer.date, msg: c.commit.message.split('\n')[0] }); }
    const m = await api('/commits/' + GH.branch); return { releases: out, live: { sha: m.sha, at: m.commit.committer.date, msg: m.commit.message.split('\n')[0] } };
  }
  async function compare(name) { if (viaWorker()) return wpost('compare', { name }); const c = await api('/compare/' + encodeURIComponent(name) + '...' + GH.branch); return { ahead: c.ahead_by, commits: (c.commits || []).map(x => x.commit.message.split('\n')[0]).slice(-20), files: (c.files || []).map(f => f.status + ' ' + f.filename).slice(0, 60) }; }
  async function restoreRelease(name) {
    if (viaWorker()) return wpost('restore', { name });
    const rel = await api('/commits/' + encodeURIComponent(name)), ref = await api('/git/ref/heads/' + GH.branch);
    const nc = await api('/git/commits', { method: 'POST', body: { message: 'Restore release ' + name + ' (from VolcanoForge grown-up tools)', tree: rel.commit.tree.sha, parents: [ref.object.sha] } });
    await api('/git/refs/heads/' + GH.branch, { method: 'PATCH', body: { sha: nc.sha } }); return { ok: true, sha: nc.sha };
  }
  function releasesSheet(ed) {
    ed.sheet(`<h3 class="disp">🕘 Game releases</h3><p class="elbl">Restore points saved before each update. Restoring puts that version of the whole game live (in about a minute) as a new step, so you can undo it the same way.</p><div class="eopts"><p class="elbl">Loading…</p></div><div class="det"></div><p class="elbl err"></p><button class="eghost" data-x>Close</button>`, async (b, close) => {
      $('[data-x]', b).addEventListener('click', close); const err = t => { $('.err', b).textContent = t; };
      try {
        const r = await releases(), box = $('.eopts', b); box.innerHTML = `<p class="elbl">Live now: ${esc(r.live.msg)} (${new Date(r.live.at).toLocaleString()})</p>`;
        r.releases.slice().reverse().forEach(x => { const bt = document.createElement('button'); bt.className = 'eopt'; bt.innerHTML = `<b>🕘</b><span>${esc(x.name.replace('rollback/', ''))}<small>${esc(x.msg)} · ${new Date(x.at).toLocaleDateString()}</small></span>`;
          bt.addEventListener('click', async () => { const d = $('.det', b); d.innerHTML = '<p class="elbl">Checking what changed…</p>';
            try { const c = await compare(x.name); d.innerHTML = `<p><b>${esc(x.name)}</b>: ${c.ahead} update${c.ahead === 1 ? '' : 's'} since then.</p><p class="elbl">${c.commits.map(esc).join('<br>')}</p><details><summary class="elbl">${c.files.length} files changed</summary><p class="elbl">${c.files.map(esc).join('<br>')}</p></details><button class="ebig" data-r>Restore this release</button>`;
              $('[data-r]', d).addEventListener('click', async () => { if (!confirm('Put "' + x.name + '" live for everyone? (You can restore the current version later.)')) return; err('Restoring…'); try { await restoreRelease(x.name); err('Done. The game goes back to that release in about a minute.'); } catch (e) { err('⚠️ ' + e.message); } });
            } catch (e) { d.innerHTML = ''; err('⚠️ ' + e.message); } });
          box.appendChild(bt); });
      } catch (e) { err('⚠️ ' + e.message); }
    });
  }

  // ---- parts library
  async function glbBounds(buf) {
    await GFEditor.loadLibs();
    const g = await new Promise((ok, no) => new THREE.GLTFLoader().parse(buf.slice(0), '', ok, no));
    const b = new THREE.Box3().setFromObject(g.scene);
    return [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].map(v => Math.round(v * 1000) / 1000);
  }
  async function addToLibrary(f) {
    // f: {buf, thumb(dataURL png), name, cat, lib, worlds, beh, source, creator, license}
    const cat = await readJson('assets/catalog.json', null); if (!cat) throw new Error('catalog missing');
    const id = (f.lib === 'blocks' ? 'ex-' : 'gfo-') + slugify(f.name) + '-' + Math.random().toString(36).slice(2, 5);
    const lb = await glbBounds(f.buf), info = GFEditor.glbInfo(f.buf), warn = GFEditor.budget(info, f.buf.byteLength);
    const e = { id, name: f.name, lib: f.lib, cat: f.cat, model: 'assets/models/' + id + '.glb', thumb: 'assets/thumbs/' + id + '.png', worlds: f.worlds, kinds: ['race', 'boss', 'coins'], style: 'stylized',
      dims: [lb[3] - lb[0], lb[4] - lb[1], lb[5] - lb[2]].map(v => Math.round(v * 100) / 100), lb, beh: f.beh, behs: Object.keys(GFEditor.BEH), collision: 'box', remix: info.skins === 0, ops: info.skins ? [] : ['sculpt', 'smooth', 'flatten', 'paint', 'tint', 'add-shapes', 'resize-parts', 'effects'],
      tris: info.tris, tex: info.tex, kb: Math.round(f.buf.byteLength / 102.4) / 10, source: f.source, creator: f.creator, license: f.license, version: 1, approved: new Date().toISOString().slice(0, 10) };
    if (warn.length) e.flags = warn;
    cat.assets.push(e);
    const files = [{ path: e.model, b64: b64(f.buf) }, { path: 'assets/catalog.json', b64: b64txt(JSON.stringify(cat, null, 1)) }];
    if (f.thumb) files.push({ path: e.thumb, b64: f.thumb.split(',')[1] });
    await commit(files, 'Add ' + f.name + ' to the parts library');
    return e;
  }
  async function replaceModel(id, buf, thumb) {
    if (!GFEditor.glbInfo(buf).ok) throw new Error('that file isn\'t a .glb model, so the part was left as it was');
    const cat = await readJson('assets/catalog.json', null), e = cat && cat.assets.find(a => a.id === id); if (!e) throw new Error('part not found');
    const v = (e.version || 1), oldPath = 'assets/models/' + id + '.v' + v + '.glb', old = await readBin(e.model);
    e.versions = (e.versions || []).concat({ v, file: oldPath, at: new Date().toISOString() });
    e.version = v + 1; e.lb = await glbBounds(buf); e.dims = [e.lb[3] - e.lb[0], e.lb[4] - e.lb[1], e.lb[5] - e.lb[2]].map(x => Math.round(x * 100) / 100);
    const info = GFEditor.glbInfo(buf), warn = GFEditor.budget(info, buf.byteLength); e.tris = info.tris; e.tex = info.tex; e.kb = Math.round(buf.byteLength / 102.4) / 10; if (warn.length) e.flags = warn; else delete e.flags;
    const files = [{ path: oldPath, b64: b64(old) }, { path: e.model, b64: b64(buf) }, { path: 'assets/catalog.json', b64: b64txt(JSON.stringify(cat, null, 1)) }];
    if (thumb) files.push({ path: e.thumb, b64: thumb.split(',')[1] });
    await commit(files, 'Update ' + e.name + ' (v' + e.version + ')');
    return e;
  }
  async function restoreModel(id, v) {
    const cat = await readJson('assets/catalog.json', null), e = cat && cat.assets.find(a => a.id === id); if (!e) throw new Error('part not found');
    const ver = (e.versions || []).find(x => x.v === v); if (!ver) throw new Error('version not found');
    const buf = (await readBin(ver.file)).buffer;
    return replaceModel(id, buf, null);
  }
  async function setRetired(id, on) {
    const cat = await readJson('assets/catalog.json', null), e = cat && cat.assets.find(a => a.id === id); if (!e) throw new Error('part not found');
    e.retired = !!on; await commit([{ path: 'assets/catalog.json', b64: b64txt(JSON.stringify(cat, null, 1)) }], (on ? 'Retire ' : 'Bring back ') + e.name);
  }

  // ---- the sheet inside the editor
  function sheet(ed) {
    const P = ed.P;
    ed.sheet(`<h3 class="disp">🔐 Grown-up tools</h3><div class="body"><p>Checking…</p></div><button class="eghost" data-x>Close</button>`, async (b, close) => {
      $('[data-x]', b).addEventListener('click', close);
      const body = $('.body', b);
      const me = await check();
      if (!me) {
        body.innerHTML = `<p>For the GameForge owner. Publishing changes what <b>every</b> player sees in Try a sample, so GitHub checks that you're allowed to change the game.</p>
<p class="elbl">Type the admin password you set on the GameForge server. The server holds the GitHub key, so it never sits in this browser.</p>
<div class="erow"><input type="password" data-w placeholder="Admin password" autocomplete="current-password"></div><div class="erow"><button class="ebig" data-inw>Unlock</button></div>
${/ghtoken/.test(location.hash) || tok() ? '' : '<!--'}<details><summary class="elbl">Advanced (owner's own device only): use a GitHub token</summary><div class="erow"><input type="password" data-g placeholder="github_pat_…" autocomplete="off"></div><div class="erow"><button class="eghost" data-in>Unlock with GitHub</button></div></details>${/ghtoken/.test(location.hash) || tok() ? '' : '-->'}<p class="elbl err"></p>`;
        $('[data-inw]', body).addEventListener('click', async () => { const t = $('[data-w]', body).value; $('.err', body).textContent = 'Checking with the GameForge server…'; try { await signInWorker(t); close(); sheet(ed); } catch (e) { $('.err', body).textContent = '⚠️ ' + e.message; } });
        const gi = $('[data-in]', body); if (gi) gi.addEventListener('click', async () => { const t = $('[data-g]', body).value.trim(); $('.err', body).textContent = 'Checking with GitHub…'; try { await signIn(t); close(); sheet(ed); } catch (e) { $('.err', body).textContent = '⚠️ ' + e.message; } });
        return;
      }
      const res = ed.check();
      const ready = res.level.st !== 'red' && res.level.tested;
      body.innerHTML = `<p>✅ You can publish to <b>${esc(me.repo)}</b>.</p>
<div class="erow"><button class="ebig" data-pub ${ready ? '' : 'disabled style="opacity:.5"'}>🚀 Publish to Try a Sample</button></div>
<p class="elbl">${ready ? (P.sample ? 'This updates the published level "' + esc(P.sample) + '". Players see it in about a minute.' : 'This adds it to Try a sample for everyone. Players see it in about a minute.') : '⚠️ Before publishing: ' + (res.level.st === 'red' ? 'fix the red problems (' + esc(res.level.msg) + ')' : 'play this version all the way to the end.')}</p>
<div class="vers"></div>
<h3 class="disp" style="font-size:18px">Parts library</h3>
<div class="eopts"><button class="eopt" data-k="addmine"><b>📦</b><span>Add a creation<small>One of My Creations becomes a GameForge Original</small></span></button>
<button class="eopt" data-k="addfile"><b>🌐</b><span>Import a model<small>A .glb from Kenney, Quaternius… with its licence</small></span></button>
<button class="eopt" data-k="replace"><b>🔁</b><span>Replace a part's model<small>Bring back a .glb you improved in Blender</small></span></button>
<button class="eopt" data-k="rel"><b>🕘</b><span>Game releases<small>See, compare and restore earlier versions of the whole game</small></span></button>
<button class="eopt" data-k="retire"><b>📴</b><span>Retire / restore parts<small>Old games keep working</small></span></button></div>
<p class="elbl err"></p><button class="eghost" data-out>Sign out on this device</button>`;
      const err = t => { $('.err', body).textContent = t; };
      $('[data-out]', body).addEventListener('click', () => { localStorage.removeItem(KEY); localStorage.removeItem(WKEY); who = null; close(); ed.note('Signed out.'); });
      $('[data-pub]', body).addEventListener('click', async () => {
        if (!ready) return; err('Publishing…');
        try { const r = await publish(ed, P); P.sample = r.slug; ed.changed(); await ed.save(); err('🎉 Published version ' + r.v + '! It shows in Try a sample in about a minute.'); ed.note('Published!'); }
        catch (e) { err('⚠️ ' + e.message); }
      });
      if (P.sample) {
        readJson('samples/index.json', { levels: [] }).then(idx => {
          const e = idx.levels.find(l => l.slug === P.sample); if (!e) return;
          const v = $('.vers', body); v.innerHTML = '<p class="elbl">Published versions (tap to make it the live one again):</p>';
          const row = document.createElement('div'); row.className = 'erow';
          e.versions.slice(-8).reverse().forEach(x => { const bt = document.createElement('button'); bt.className = 'eghost'; bt.textContent = 'v' + x.v + (x.v === e.v ? ' (live)' : ''); bt.disabled = x.v === e.v; bt.addEventListener('click', async () => { err('Rolling back…'); try { const nv = await rollback(P.sample, x.v); err('Done: v' + x.v + ' is live again (as v' + nv + ').'); } catch (er) { err('⚠️ ' + er.message); } }); row.appendChild(bt); });
          const hb = document.createElement('button'); hb.className = 'eghost'; hb.textContent = e.hidden ? '👁 Show in Try a sample' : '🙈 Hide from Try a sample'; hb.addEventListener('click', async () => { err('Saving…'); try { await setHidden(P.sample, !e.hidden); err('Done.'); } catch (er) { err('⚠️ ' + er.message); } }); row.appendChild(hb);
          v.appendChild(row);
        }).catch(() => {});
      }
      body.querySelectorAll('.eopt').forEach(o => o.addEventListener('click', () => { close(); if (o.dataset.k === 'rel') releasesSheet(ed); else libSheet(ed, o.dataset.k); }));
    });
  }
  function pickFile() { return new Promise(ok => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.glb,model/gltf-binary'; i.addEventListener('change', () => ok(i.files && i.files[0] || null)); i.click(); }); }
  function libSheet(ed, k) {
    const cat = ed.catalog() || { assets: [] }, mine = ed.mine();
    const cats = ['terrain', 'platforms', 'buildings', 'vegetation', 'decorations', 'obstacles', 'enemies', 'collectibles', 'interactive', 'effects', 'vehicles'];
    const form = (extra) => `<div class="erow"><span class="elbl">Name</span><input type="text" data-f="name" maxlength="40"></div>
<div class="erow"><span class="elbl">Kind</span><select data-f="cat">${cats.map(c => `<option>${c}</option>`).join('')}</select><span class="elbl">Does</span><select data-f="beh">${Object.keys(GFEditor.BEH).map(c => `<option>${c}</option>`).join('')}</select></div>${extra || ''}`;
    if (k === 'addmine' || k === 'addfile') {
      ed.sheet(`<h3 class="disp">${k === 'addmine' ? '📦 Add a creation to the library' : '🌐 Import a model'}</h3>
${k === 'addmine' ? `<div class="erow"><span class="elbl">Creation</span><select data-f="src">${mine.map(m => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')}</select></div>` : '<div class="erow"><button class="eghost" data-file>Choose .glb…</button><span class="elbl fn"></span></div>'}
${form(k === 'addfile' ? `<div class="erow"><span class="elbl">From (link)</span><input type="text" data-f="source" placeholder="https://quaternius.com/…"></div><div class="erow"><span class="elbl">Made by</span><input type="text" data-f="creator"></div><div class="erow"><span class="elbl">Licence</span><select data-f="license"><option value="CC0 1.0 (public domain)">CC0 (public domain)</option><option value="CC-BY 4.0">CC-BY 4.0 (credit the maker)</option><option value="other">Something else</option></select></div>` : '')}
<p class="elbl">It goes in <b>${k === 'addmine' ? 'GameForge Originals' : 'Building Blocks'}</b> for the <b>${esc(ed.world)}</b> world. Check how it looks next to PIP first.</p>
<button class="ebig" data-go>Approve and publish</button><p class="elbl err"></p><button class="eghost" data-x>Cancel</button>`, (b, close) => {
        $('[data-x]', b).addEventListener('click', close);
        let file = null; const err = t => { $('.err', b).textContent = t; };
        const fb = $('[data-file]', b); if (fb) fb.addEventListener('click', async () => { file = await pickFile(); if (file) { $('.fn', b).textContent = file.name; $('[data-f=name]', b).value = file.name.replace(/\.glb$/i, '').replace(/[-_]+/g, ' '); } });
        const v = n => ($(`[data-f=${n}]`, b) || {}).value;
        $('[data-go]', b).addEventListener('click', async () => {
          try {
            let buf, thumb, name = (v('name') || '').trim();
            if (k === 'addmine') { const r = await GFStore.get(v('src')); if (!r) throw new Error('pick a creation'); buf = r.glb; thumb = r.thumb; name = name || r.name; }
            else { if (!file) throw new Error('choose a .glb file'); buf = await file.arrayBuffer(); if (!GFEditor.glbInfo(buf).ok) throw new Error('that is not a .glb'); thumb = await GFEditor.snapThumb(buf); }
            if (!name) throw new Error('give it a name');
            const lic = k === 'addmine' ? 'GameForge Original (owned by the site owner)' : v('license');
            if (lic === 'other') throw new Error('Only add models whose licence lets everyone use and share them (CC0 or CC-BY). Check the maker\'s page.');
            if (k === 'addfile' && !/^https?:\/\//.test(v('source') || '')) throw new Error('add the link where you got it (for the licence record)');
            err('Publishing…');
            const e = await addToLibrary({ buf, thumb, name, cat: v('cat'), beh: v('beh'), lib: k === 'addmine' ? 'originals' : 'blocks', worlds: [ed.world], source: k === 'addmine' ? 'Made in GameForge' : v('source'), creator: k === 'addmine' ? 'GameForge' : (v('creator') || 'unknown'), license: lic });
            err('🎉 Added "' + e.name + '"' + (e.flags ? ' (⚠️ ' + e.flags.join(', ') + ')' : '') + '. It shows in the library after the site updates (about a minute).');
          } catch (e) { err('⚠️ ' + e.message); }
        });
      });
    } else if (k === 'replace' || k === 'retire') {
      const list = cat.assets.filter(a => a.model);
      ed.sheet(`<h3 class="disp">${k === 'replace' ? '🔁 Replace a part\'s model' : '📴 Retire / restore parts'}</h3>
<div class="erow"><span class="elbl">Part</span><select data-f="id">${list.map(a => `<option value="${esc(a.id)}">${esc(a.name)}${a.retired ? ' (retired)' : ''} · v${a.version || 1}</option>`).join('')}</select></div>
${k === 'replace' ? '<p class="elbl">Download it (📤 in its card), improve it in Blender, then choose the new .glb here. Placed copies keep their spot, size and what they do. The old file is kept so you can go back.</p><div class="erow"><button class="ebig" data-go>Choose new .glb…</button><button class="eghost" data-back>Go back a version</button></div>' : '<div class="erow"><button class="ebig" data-ret>Retire it</button><button class="eghost" data-un>Bring it back</button></div><p class="elbl">Retired parts leave the library but games that use them keep working.</p>'}
<p class="elbl err"></p><button class="eghost" data-x>Close</button>`, (b, close) => {
        $('[data-x]', b).addEventListener('click', close);
        const err = t => { $('.err', b).textContent = t; }, id = () => $('[data-f=id]', b).value;
        const go = $('[data-go]', b); if (go) go.addEventListener('click', async () => { const f = await pickFile(); if (!f) return; try { const buf = await f.arrayBuffer(), info = GFEditor.glbInfo(buf); if (!info.ok) throw new Error('not a .glb'); const w = GFEditor.budget(info, buf.byteLength); err('Publishing…' + (w.length ? ' (⚠️ ' + w.join(', ') + ')' : '')); const e = await replaceModel(id(), buf, await GFEditor.snapThumb(buf)); err('🎉 Updated to v' + e.version + '.' + (e.flags ? ' ⚠️ ' + e.flags.join(', ') : ' Fits the phone budget ✓')); } catch (e) { err('⚠️ ' + e.message); } });
        const bk = $('[data-back]', b); if (bk) bk.addEventListener('click', async () => { const a = list.find(x => x.id === id()); const vs = (a && a.versions) || []; if (!vs.length) { err('No older versions of this part yet.'); return; } const v = vs[vs.length - 1].v; try { err('Going back to v' + v + '…'); const e = await restoreModel(id(), v); err('Done: it\'s the v' + v + ' model again (saved as v' + e.version + ').'); } catch (e) { err('⚠️ ' + e.message); } });
        const rt = $('[data-ret]', b); if (rt) rt.addEventListener('click', async () => { try { err('Saving…'); await setRetired(id(), true); err('Retired.'); } catch (e) { err('⚠️ ' + e.message); } });
        const un = $('[data-un]', b); if (un) un.addEventListener('click', async () => { try { err('Saving…'); await setRetired(id(), false); err('It\'s back in the library.'); } catch (e) { err('⚠️ ' + e.message); } });
      });
    }
  }
  window.GFAdmin = { init(c) { ctx = c; return { on: () => !!who, sheet }; }, check, signIn, signInWorker, publish, rollback, commit, readJson, replaceModel, restoreModel, setRetired, addToLibrary, releases, compare, restoreRelease, GH };
})();
