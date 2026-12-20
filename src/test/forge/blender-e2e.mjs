// Blender round trip (owner): export a part's .glb -> change it outside (a scaled copy stands in for Blender) ->
// reimport -> preview -> placed copies keep spot + behaviour and pick up the new model -> restore the previous version.
// A bad file never replaces the part. Uses a stand-in GitHub (same as publish-e2e).
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, existsSync } from 'node:fs'; import { join, extname } from 'node:path';
const ROOT = '/home/claude/gameforge', T128 = '/tmp/three128';
const res = []; const ok = (n, c, i) => { res.push(c); console.log(c ? 'PASS' : 'FAIL', n, i ?? ''); };
const repo = {}; const blobs = {}; let bn = 0;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png' };
async function gh(route) { const req = route.request(), u = new URL(req.url()), m = req.method(); const json = (s, o) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o), headers: { 'access-control-allow-origin': '*' } });
  if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  const p = u.pathname.replace('/repos/rnpgv784r4-alt/gameforge', '');
  if (p === '') return json(200, { full_name: 'rnpgv784r4-alt/gameforge', permissions: { push: true } });
  if (p.startsWith('/contents/')) { const f = decodeURIComponent(p.slice(10)).split('?')[0]; const d = repo[f] || (existsSync(join(ROOT, f)) ? readFileSync(join(ROOT, f)) : null); return d ? json(200, { content: d.toString('base64') }) : json(404, { message: 'Not Found' }); }
  if (p === '/git/ref/heads/main') return json(200, { object: { sha: 'c' } }); if (p.startsWith('/git/commits/') && m === 'GET') return json(200, { tree: { sha: 't' } });
  const body = req.postData() ? JSON.parse(req.postData()) : {};
  if (p === '/git/blobs') { const id = 'b' + (bn++); blobs[id] = Buffer.from(body.content, 'base64'); return json(201, { sha: id }); }
  if (p === '/git/trees') { const id = 'tree' + bn++; blobs[id] = body.tree; return json(201, { sha: id }); }
  if (p === '/git/commits') { for (const t of blobs[body.tree]) repo[t.path] = blobs[t.sha]; return json(201, { sha: 'n' }); }
  if (p === '/git/refs/heads/main') return json(200, {}); return json(404, {}); }
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, ignoreHTTPSErrors: true, acceptDownloads: true });
await ctx.addInitScript(() => { localStorage.setItem('gf-nm', 'Lee'); localStorage.setItem('gf-admin-gh', 'good-token'); });
await ctx.route('**/*', r => { const u = new URL(r.request().url()); if (u.host === 'api.github.com') return gh(r);
  let f = null; if (u.host === 'gf.test') { const pth = u.pathname === '/' ? 'index.html' : u.pathname.slice(1); if (repo[pth]) return r.fulfill({ body: repo[pth], contentType: MIME[extname(pth)] || 'application/octet-stream' }); f = join(ROOT, pth); }
  else if (u.pathname.endsWith('/r128/three.min.js')) f = join(T128, 'build/three.min.js'); else if (u.pathname.startsWith('/npm/three@0.128.0/')) f = join(T128, u.pathname.replace('/npm/three@0.128.0/', ''));
  return f && existsSync(f) ? r.fulfill({ body: readFileSync(f), contentType: MIME[extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto('https://gf.test/'); await page.waitForTimeout(1200);
await page.evaluate(() => { document.querySelector('#tabs [data-t=build]').click(); document.querySelector('.wcard[data-k=lava] .wgo').click(); }); await page.waitForTimeout(300);
await page.evaluate(() => document.getElementById('makeIt').click());
await page.waitForFunction(() => window.GFEditor && GFEditor.current() && GFEditor.current().catalog(), null, { timeout: 20000 }); await page.waitForTimeout(800);
// 1. select a part and place it with a behaviour; 2. export its .glb
const pl = await page.evaluate(async () => { const e = GFEditor.current(), a = e.catalog().assets.find(x => x.id === 'volcanic-rock-medium'); const o = await e.placeAsset(a); o.beh = 'bounce'; o.x += 1; e.vis(o); await e.save(); return { id: o.id, x: o.x, beh: o.beh }; });
ok('1. part selected and placed (Bounce)', !!pl.id, JSON.stringify(pl));
const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => GFEditor.current().exportGlb('assets/models/volcanic-rock-medium.glb', 'Volcanic Rock'))]);
const orig = readFileSync(await dl.path());
ok('2. exported as a .glb', orig.slice(0, 4).toString() === 'glTF' && orig.length === readFileSync(join(ROOT, 'assets/models/volcanic-rock-medium.glb')).length, dl.suggestedFilename());
// 3. "Blender": make it 1.5x bigger by adding a root scale (a real file change)
const j0 = JSON.parse(orig.slice(20, 20 + orig.readUInt32LE(12)).toString()); j0.nodes.push({ name: 'Blender', scale: [1.5, 1.5, 1.5], children: j0.scenes[0].nodes }); j0.scenes[0].nodes = [j0.nodes.length - 1];
let js = Buffer.from(JSON.stringify(j0)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 0x20)]);
const binOff = 20 + orig.readUInt32LE(12), bin = orig.slice(binOff);
const head = Buffer.alloc(12); head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + bin.length, 8);
const jh = Buffer.alloc(8); jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4E4F534A, 4);
const edited = Buffer.concat([head, jh, js, bin]);
ok('3. modified outside GameForge (bigger)', edited.length > orig.length);
// 4-5. reimport as the owner: preview thumbnail + budget check, then replace
const rep = await page.evaluate(async b64 => { const buf = Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer; const info = GFEditor.glbInfo(buf), warn = GFEditor.budget(info, buf.byteLength), thumb = await GFEditor.snapThumb(buf); return { info, warn, thumb: !!thumb && thumb.length > 1000 }; }, edited.toString('base64'));
ok('5. the new model previews and fits the phone budget', rep.info.ok && rep.thumb && rep.warn.length === 0, JSON.stringify(rep.info));
const after = await page.evaluate(async b64 => { const buf = Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer; await GFAdmin.check(); const { e } = await (async () => ({ e: await GFAdmin.replaceModel('volcanic-rock-medium', buf) }))(); return { v: e.version, lb: e.lb, versions: e.versions }; }, edited.toString('base64')).catch(e => ({ err: String(e) }));
ok('4. reimported: the part is now version 2 with its new size, old file kept', after.v === 2 && after.versions && after.versions[0].file.endsWith('.v1.glb') && repo['assets/models/volcanic-rock-medium.v1.glb'] && repo['assets/models/volcanic-rock-medium.glb'].length === edited.length, JSON.stringify(after));
// 6-8. placed copies keep their spot and behaviour, and pick up the new model (bigger box) after the library reloads
const lk = await page.evaluate(async id => { const e = GFEditor.current(); await e.save(); e.close(); return id; }, pl.id); await page.waitForTimeout(600);
await page.reload(); await page.waitForTimeout(1200);
await page.evaluate(() => document.querySelector('#shelf .cart .ed').click()); await page.waitForFunction(() => window.GFEditor && GFEditor.current() && GFEditor.current().catalog(), null, { timeout: 20000 }); await page.waitForTimeout(2500);
const inst = await page.evaluate(id => { const o = GFEditor.current().byId(id); return o && { x: o.x, beh: o.beh, a: o.a, h: o.lb[4] - o.lb[1] }; }, pl.id);
ok('6-8. the placed copy keeps its spot and Bounce, and now uses the bigger model', inst && inst.x === pl.x && inst.beh === 'bounce' && inst.a === 'volcanic-rock-medium' && inst.h > 1.6, JSON.stringify(inst));
// 9. restore the previous model version
const back = await page.evaluate(async () => { const e = await GFAdmin.restoreModel('volcanic-rock-medium', 1); return { v: e.version }; });
ok('9. the previous model version comes back', back.v === 3 && repo['assets/models/volcanic-rock-medium.glb'].length === orig.length, JSON.stringify(back));
// a broken file never replaces the part
const bad = await page.evaluate(async () => { try { await GFAdmin.replaceModel('volcanic-rock-medium', new TextEncoder().encode('not a model').buffer); return 'replaced'; } catch (e) { return 'refused: ' + e.message; } });
ok('a bad file is refused and the part stays as it was', /refused/.test(bad) && repo['assets/models/volcanic-rock-medium.glb'].length === orig.length, bad);
ok('no page errors', errs.length === 0, errs.slice(0, 4).join(' | '));
console.log(res.filter(Boolean).length + '/' + res.length + ' passed'); await b.close();
