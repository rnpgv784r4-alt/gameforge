// End-to-end: Make it! -> level editor -> library place -> jump check + fix -> Play (real engine, real three r128)
// -> back to editor -> reload -> Edit from My games -> Remix in Volcano sculpt -> save & place -> back in the level.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, existsSync } from 'node:fs'; import { extname, join } from 'node:path';
const ROOT = process.env.ROOT || '/home/claude/gameforge', T128 = '/tmp/three128', T160 = '/tmp/three/package';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.webmanifest': 'application/json', '.glb': 'model/gltf-binary', '.txt': 'text/plain', '.svg': 'image/svg+xml' };
const res = []; const ok = (name, cond, info) => { res.push([cond ? 'PASS' : 'FAIL', name, info ?? '']); console.log(cond ? 'PASS' : 'FAIL', name, info ?? ''); };
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
await ctx.addInitScript(() => { try { if (!localStorage.getItem('gf-nm')) { localStorage.setItem('gf-nm', 'Lee'); localStorage.setItem('gf-col', '#f4a23a'); } } catch (e) {} });
await ctx.route('**/*', r => {
  const u = new URL(r.request().url()); const send = f => existsSync(f) ? r.fulfill({ body: readFileSync(f), contentType: MIME[extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 });
  if (u.host === 'gf.test') return send(join(ROOT, u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname));
  if (u.host === 'cdnjs.cloudflare.com' && u.pathname.endsWith('/r128/three.min.js')) return send(join(T128, 'build/three.min.js'));
  if (u.host === 'cdn.jsdelivr.net' && u.pathname.startsWith('/npm/three@0.128.0/')) return send(join(T128, u.pathname.replace('/npm/three@0.128.0/', '')));
  if (u.host === 'cdn.jsdelivr.net' && u.pathname.startsWith('/npm/three@0.160.0/')) return send(join(T160, u.pathname.replace('/npm/three@0.160.0/', '')));
  if (u.host.includes('fonts.')) return r.fulfill({ body: '', contentType: 'text/css' });
  return r.fulfill({ status: 404 });
});
const page = await ctx.newPage(); const errs = [];
page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/404|Failed to load|peerjs|ERR_/.test(m.text())) errs.push('console: ' + m.text()); });
const wait = ms => page.waitForTimeout(ms);
await page.goto('http://gf.test/'); await wait(1500);
// 1. Make it! on a Lava obstacle race opens the editor
await page.evaluate(() => { document.querySelector('#tabs [data-t=build]').click(); });
await page.evaluate(() => { const c = document.querySelector('.wcard[data-k=lava] .wgo'); c.click(); }); await wait(500);
await page.evaluate(() => document.getElementById('makeIt').click());
await page.waitForSelector('#gfEd', { timeout: 15000 }); await page.waitForFunction(() => window.GFEditor && GFEditor.current() && GFEditor.current().catalog(), null, { timeout: 20000 });
await page.waitForFunction(() => /Saved/.test(document.querySelector('#gfEd .saved').textContent), null, { timeout: 8000 }).catch(() => {});
const st0 = await page.evaluate(() => { const e = GFEditor.current(); const r = e.check(); return { n: e.objs().length, plats: e.objs().filter(o => o.t === 'plat').length, lvl: r.level.st, msg: r.level.msg, saved: document.querySelector('#gfEd .saved').textContent, id: e.P.id, tiles: document.querySelectorAll('#gfEd .tile').length }; });
console.log('TOPBAR', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('#gfEd .top > *')].map(e => [e.className, Math.round(e.getBoundingClientRect().left), Math.round(e.getBoundingClientRect().width)]).concat([[innerWidth, document.documentElement.clientWidth, document.getElementById('gfEd').getBoundingClientRect().width]]))));
ok('Make it! opens the editor with the generated level', st0.plats >= 10, JSON.stringify(st0));
ok('generated level checks out (not red)', st0.lvl !== 'red', st0.msg);
ok('library shows Lava parts', st0.tiles >= 20, st0.tiles);
ok('new level saved with an id', !!st0.id && /Saved/.test(st0.saved), st0.saved);
await page.screenshot({ path: '/tmp/e2e-1-editor.png' });
// 2. place a volcanic rock from the library (tap tile -> sheet -> PLACE)
await page.evaluate(() => document.querySelector('#gfEd .tile[data-id="volcanic-rock-medium"]').click()); await wait(800);
await page.screenshot({ path: '/tmp/e2e-2-sheet.png' });
await page.evaluate(() => document.querySelector('#gfEd .sheet [data-p]').click()); await wait(2500);
const rock = await page.evaluate(() => { const e = GFEditor.current(), o = e.selected()[0]; return o && { t: o.t, a: o.a, lb: o.lb, beh: o.beh, id: o.id, kids: o.g.children.length }; });
ok('rock placed and selected, model loaded', rock && rock.t === 'prop' && rock.lb && rock.kids >= 1, JSON.stringify(rock));
await page.screenshot({ path: '/tmp/e2e-3-placed.png' });
// 3. put it where PIP can't reach: red, then Show me how to fix it -> not red
const far = await page.evaluate(id => { const e = GFEditor.current(), o = e.byId(id), s = e.objs().find(x => x.t === 'spawn'); const before = e.snapState(); let bx = 0, bz = 0; for (const q of e.objs()) { bx = Math.max(bx, Math.abs(q.x)); bz = Math.max(bz, Math.abs(q.z)); } o.x = bx + 25; o.z = bz + 25; o.y = s.y + 0.2; e.vis(o); e.commit(before); e.runCheck(); return e.res.items[id]; }, rock.id);
ok('far rock is red with a kid message', far && far.st === 'red', far && far.msg);
const fixed = await page.evaluate(id => { const e = GFEditor.current(), o = e.byId(id); e.select([id]); e.showFix(o); e.applyFix(); e.runCheck(); return { it: e.res.items[id], x: o.x }; }, rock.id);
ok('Show me how to fix it makes it reachable', fixed.it && fixed.it.st !== 'red', JSON.stringify(fixed));
// 4. undo/redo
const ur = await page.evaluate(() => { const e = GFEditor.current(), n = e.objs().length; let k = 0; while (e.objs().length === n && k < 6) { document.querySelector('#gfEd [data-a=undo]').click(); k++; } const a = e.objs().length; for (let i = 0; i < k; i++) document.querySelector('#gfEd [data-a=redo]').click(); return [n, a, e.objs().length]; });
ok('undo removes and redo brings back the rock', ur[0] === ur[2] && ur[1] === ur[0] - 1, ur.join(','));
// 5. Play: the real engine, the rock is a solid PIP can stand on
await page.evaluate(() => GFEditor.current().save()); await wait(500);
await page.evaluate(() => document.querySelector('#gfEd [data-a=play]').click()); await wait(4000);
const play = await page.evaluate(id => { const g = gfTest.game(); if (!g) return null; const s = g.spec; const i = s.platforms.findIndex(p => p.prop); const p = s.platforms[i]; g.debug('tp', p.x, p.y + 3, p.z); return { i, p: { x: p.x, y: p.y, z: p.z, mdl: !!p.mdl }, ed: !!document.getElementById('gfEd') }; }, rock.id);
let land = null; for (let k = 0; k < 12; k++) { await wait(250); land = await page.evaluate(() => gfTest.game().debug('pl')); if (land && land.g === play.i) break; }
ok('Play runs the real game with the rock as a platform', play && play.i >= 0 && play.p.mdl && !play.ed, JSON.stringify(play));
ok('PIP lands on the rock in the game', land && land.g === play.i && Math.abs(land.p[1] - play.p.y) < 0.05, JSON.stringify({ g: land && land.g, y: land && land.p[1] }));
await page.screenshot({ path: '/tmp/e2e-4-play.png' });
// 6. Menu goes back to the editor
await page.evaluate(() => document.getElementById('menuBtn').click()); await page.waitForSelector('#gfEd', { timeout: 15000 }); await wait(2000);
const back = await page.evaluate(id => !!GFEditor.current().byId(id), rock.id);
ok('Menu returns to the editor with the rock', back);
// 7. reload the app: game + rock still there, Edit from My games
await page.reload(); await wait(2000);
const shelf = await page.evaluate(() => ({ cards: document.querySelectorAll('#shelf .cart').length, edit: document.querySelectorAll('#shelf .cart .ed').length, resume: !document.getElementById('edResume').hidden }));
ok('after reload the game is in My games with an Edit button', shelf.cards >= 1 && shelf.edit >= 1, JSON.stringify(shelf));
await page.evaluate(() => document.querySelector('#shelf .cart .ed').click()); await page.waitForFunction(() => window.GFEditor && GFEditor.current() && GFEditor.current().catalog(), null, { timeout: 20000 }); await wait(1500);
const kept = await page.evaluate(id => { const o = GFEditor.current().byId(id); return o && { x: o.x, a: o.a }; }, rock.id);
ok('the rock is still there after reopening', kept && kept.a === 'volcanic-rock-medium', JSON.stringify(kept));
// 8. Remix: opens Volcano sculpt with a copy
await page.evaluate(id => { const e = GFEditor.current(); e.select([id]); e.remix(e.byId(id)); }, rock.id);
await page.waitForURL(/sculpt\/\?gf=remix/, { timeout: 15000 }); await page.waitForSelector('#gfx', { timeout: 30000 });
await page.waitForFunction(() => window.__app && __app.model && /Volcanic/.test(__app.model.name || ''), null, { timeout: 30000 }).catch(() => {});
await wait(1500);
const sc = await page.evaluate(() => ({ name: __app.model && __app.model.name, rocks: __app.model && __app.model.rocks && __app.model.rocks.length, ws: document.body.classList.contains('starter') }));
ok('Remix opens the rock in Volcano sculpt (Starter Studio)', sc.rocks >= 1 && /Volcanic/.test(sc.name || ''), JSON.stringify(sc));
await page.screenshot({ path: '/tmp/e2e-5-sculpt.png' });
// sculpt it a bit: a few brush strokes on the rock with the real tool
const canvas = await page.$('canvas'); const bb = await canvas.boundingBox();
for (let i = 0; i < 3; i++) { await page.mouse.move(bb.x + bb.width / 2 - 40, bb.y + bb.height / 2); await page.mouse.down(); await page.mouse.move(bb.x + bb.width / 2 + 40, bb.y + bb.height / 2 - 10, { steps: 8 }); await page.mouse.up(); }
await page.evaluate(() => document.querySelector('#gfx [data-g=save]').click()); await wait(500);
await page.screenshot({ path: '/tmp/e2e-6-save.png' });
await page.evaluate(() => { const s = document.querySelector('#gfx-sheet [data-f=beh]'); s.value = 'bounce'; document.querySelector('#gfx-sheet [data-s=place]').click(); });
await page.waitForURL(u => !/sculpt/.test(u.toString()), { timeout: 20000 });
await page.waitForFunction(() => window.GFEditor && GFEditor.current() && GFEditor.current().catalog(), null, { timeout: 20000 }); await wait(2500);
const placed = await page.evaluate(async () => { const e = GFEditor.current(), o = e.selected()[0]; const m = o && o.u && o.u.startsWith('mc:') ? await GFStore.get(o.u.slice(3)) : null; return o && { u: o.u, beh: o.beh, name: o.name, rec: m && { name: m.name, beh: m.beh, kb: m.glb.byteLength >> 10, thumb: !!m.thumb, v: m.v }, kids: o.g.children.length }; });
ok('back in the level with the remix placed as a Bounce part', placed && placed.u.startsWith('mc:') && placed.beh === 'bounce' && placed.rec, JSON.stringify(placed));
const orig = await page.evaluate(async () => { const r = await fetch('assets/models/volcanic-rock-medium.glb'); return (await r.arrayBuffer()).byteLength; });
ok('the original library rock file is unchanged', orig === readFileSync(join(ROOT, 'assets/models/volcanic-rock-medium.glb')).length, orig);
await page.screenshot({ path: '/tmp/e2e-7-back.png' });
ok('no page errors', errs.length === 0, errs.slice(0, 6).join(' | '));
console.log(res.filter(r => r[0] === 'PASS').length + '/' + res.length + ' passed');
await b.close();
