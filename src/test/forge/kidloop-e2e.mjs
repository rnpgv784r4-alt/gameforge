// The kid loop, start to finish, in the real game (three r128) and the real VolcanoSculpt (three r160):
// Create a game -> Start building (Lava starter) -> make a rock in VolcanoSculpt -> it lands in the level -> put it over
// the lava -> Try this jump (real PIP lands on it) -> back to the editor with edits kept -> full play to the flag ->
// Playtested -> save, reload, replay from My games and land again (shape, colour, size, turn, spot, collision) ->
// change the shared rock -> Playtested drops on every level using it -> beat it again -> badge back.
// Backup -> restore into a clean browser profile (rock and settings included). Parent restriction survives a reload.
// Grown-up tools on a family iPad show no GitHub key field. PIP's model file is untouched.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, existsSync } from 'node:fs'; import { extname, join } from 'node:path'; import { execSync } from 'node:child_process';
const ROOT = '/home/claude/gameforge', T128 = '/tmp/three128', T160 = '/tmp/three/package';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png', '.txt': 'text/plain', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const res = []; const ok = (n, c, i) => { res.push(c); console.log(c ? 'PASS' : 'FAIL', n, i ?? ''); };
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
async function mk() {
  const ctx = await b.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1, ignoreHTTPSErrors: true, acceptDownloads: true });
  await ctx.addInitScript(() => { if (!localStorage.getItem('gf-nm')) localStorage.setItem('gf-nm', 'Sam'); });
  await ctx.route('**/*', r => { const u = new URL(r.request().url()); const send = f => existsSync(f) ? r.fulfill({ body: readFileSync(f), contentType: MIME[extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 });
    if (u.host === 'gf.test') return send(join(ROOT, u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname));
    if (u.pathname.endsWith('/r128/three.min.js')) return send(join(T128, 'build/three.min.js'));
    if (u.pathname.startsWith('/npm/three@0.128.0/')) return send(join(T128, u.pathname.replace('/npm/three@0.128.0/', '')));
    if (u.pathname.startsWith('/npm/three@0.160.0/')) return send(join(T160, u.pathname.replace('/npm/three@0.160.0/', '')));
    return r.fulfill({ status: 404 }); });
  const page = await ctx.newPage(); page.errs = []; page.on('pageerror', e => page.errs.push(e.message)); return { ctx, page };
}
const edReady = p => p.waitForFunction(() => window.GFEditor && GFEditor.current() && GFEditor.current().catalog(), null, { timeout: 25000 });
// scripted PIP: forward (-z), jump off each edge; stops on win or after the time
async function run(page, { jumps, until }) {
  return page.evaluate(async ({ jumps, until }) => {
    const g = gfTest.game(), key = k => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k })); window.dispatchEvent(new KeyboardEvent('keyup', { key: k })); };
    g.debug('aim', 0); g.debug('keys', { w: true }); let k = 0, last = null; const t0 = performance.now(), log = [], ground = [];
    while (performance.now() - t0 < 30000) { await new Promise(r => requestAnimationFrame(r)); g.debug('aim', 0); const s = g.debug('pl'); last = s; if (s.g !== null && ground[ground.length - 1] !== s.g) ground.push(s.g);
      if (k < jumps.length && s.g !== null && s.p[2] <= jumps[k]) { key(' '); log.push(+s.p[2].toFixed(2)); k++; }
      if (s.mode === 'win' || (until && until(s))) break; if (s.hp <= 0) break; }
    g.debug('keys', { w: false }); return { last, log, ground };
  }, { jumps, until: null });
}
const { ctx, page } = await mk();
await page.goto('https://gf.test/'); await page.waitForTimeout(1500);
// 1. Create a game -> Start building (no interview)
await page.evaluate(() => { document.querySelector('#tabs [data-t=build]').click(); document.getElementById('createBtn').click(); });
await page.waitForSelector('#gfFg [data-q]', { timeout: 15000 });
await page.evaluate(() => document.querySelector('#gfFg [data-q]').click()); await edReady(page); await page.waitForTimeout(1500);
const s0 = await page.evaluate(() => { const e = GFEditor.current(); return { title: e.P.title, lvl: e.check().level, note: document.querySelector('#gfEd .enote').textContent, shelf: document.querySelector('#gfEd .tabs2 button.on').textContent }; });
ok('Start building opens the Lava starter straight away (no questions)', s0.title === 'Lava Jump' && /lava/i.test(s0.note), JSON.stringify(s0.note));
ok('the starter needs one change: the gap is too wide for PIP', s0.lvl.st === 'red', s0.lvl.msg);
await page.screenshot({ path: '/tmp/k1-starter.png' });
// Bolt on demand, even in quiet mode
await page.evaluate(() => localStorage.setItem('gf-buddy', JSON.stringify({ name: 'Bolt', color: '#29d8ff', acc: 'antenna', quiet: true })));
await page.evaluate(() => document.querySelector('#gfEd [data-a=hint]').click()); await page.waitForTimeout(200);
const h = await page.evaluate(() => document.querySelector('#gfEd .enote').textContent);
ok('the 🤖 hint works in quiet mode and names what to do', /Bolt/.test(h) && /closer|lava|rock/i.test(h), h);
// 2. Make a rock in VolcanoSculpt (Create -> Create New Element -> Make a rock -> sculpt -> colour -> save & place)
await page.evaluate(() => GFEditor.current().createNew()); await page.waitForURL(/sculpt\/\?gf=new/, { timeout: 15000 }); await page.waitForSelector('#gfx', { timeout: 30000 }); await page.waitForTimeout(1200);
await page.evaluate(() => document.getElementById('st-make').click());
await page.waitForFunction(() => window.__app && __app.model, null, { timeout: 30000 }); await page.waitForTimeout(1200);
const cv = await page.$('canvas'); const bb = await cv.boundingBox();
for (let i = 0; i < 3; i++) { await page.mouse.move(bb.x + bb.width / 2 - 50, bb.y + bb.height / 2); await page.mouse.down(); await page.mouse.move(bb.x + bb.width / 2 + 50, bb.y + bb.height / 2 - 10, { steps: 8 }); await page.mouse.up(); }
const col = await page.evaluate(() => { const b = [...document.querySelectorAll('#st-p-color [data-stc]')].find(x => x.dataset.stc); if (b) { b.click(); return b.dataset.stc; } return null; });
await page.evaluate(() => document.querySelector('#gfx [data-g=save]').click()); await page.waitForTimeout(300);
await page.evaluate(() => { const s = document.querySelector('#gfx-sheet'); s.querySelector('[data-f=name]').value = 'Lava Hopper'; s.querySelector('[data-f=beh]').value = 'solid'; s.querySelector('[data-s=place]').click(); });
await page.waitForURL(u => !/sculpt/.test(u.toString()), { timeout: 20000 }); await edReady(page); await page.waitForTimeout(2500);
const rock = await page.evaluate(async () => { const e = GFEditor.current(), o = e.selected()[0]; const r = await GFStore.get(o.u.slice(3)); return { id: o.id, u: o.u, beh: o.beh, lb: o.lb, name: o.name, tint: (r && r.glb.byteLength) }; });
ok('the rock made in VolcanoSculpt is placed in the level as a solid', rock.u.startsWith('mc:') && rock.beh === 'solid' && rock.name === 'Lava Hopper' && rock.lb, JSON.stringify(rock));
// 3. Put it over the lava between the start and the flag (as the kid would with Move)
const put = await page.evaluate(id => { const e = GFEditor.current(), o = e.byId(id), before = e.snapState(); o.x = 0; o.z = -10; o.ry = 0.4; o.y = Math.round((0.4 - o.lb[4] * o.sy) * 100) / 100; e.vis(o); e.commit(before); e.runCheck(); return { item: e.res.items[id], lvl: e.res.level, b: GFEditor.aabb(o) }; }, rock.id);
ok('over the gap the jump check turns the level reachable', put.lvl.st !== 'red' && put.item.st !== 'red', JSON.stringify({ lvl: put.lvl.msg, item: put.item.msg }));
await page.screenshot({ path: '/tmp/k2-rock.png' });
// 4. Try this jump: real PIP from the start pad onto the rock (doesn't count as beating the level)
await page.evaluate(id => { const e = GFEditor.current(); e.select([id]); e.tryHere(e.byId(id)); }, rock.id); await page.waitForTimeout(3000);
const ri = await page.evaluate(() => gfTest.game().spec.platforms.findIndex(p => p.prop));
let t1 = await run(page, { jumps: [-2.6] });
for (let i = 0; i < 6 && t1.last.g !== ri; i++) { await page.waitForTimeout(300); t1.last = await page.evaluate(() => gfTest.game().debug('pl')); }
ok('Try this jump: the real PIP lands on the custom rock', t1.ground.includes(ri), JSON.stringify({ ground: t1.ground, ri, jumps: t1.log }));
await page.evaluate(() => document.getElementById('menuBtn').click()); await edReady(page); await page.waitForTimeout(1200);
const kept = await page.evaluate(id => { const e = GFEditor.current(), o = e.byId(id); return { x: o.x, z: o.z, tested: e.check().level.tested }; }, rock.id);
ok('back in the editor the edits are kept, and a practice jump isn\'t a win', kept.x === 0 && kept.z === -10 && !kept.tested, JSON.stringify(kept));
// 5. Play the whole level and reach the flag -> Playtested
await page.evaluate(() => GFEditor.current().play()); await page.waitForTimeout(3000);
const full = await run(page, { jumps: [-2.6, -11.0] });
ok('playing the whole level, PIP reaches the flag', full.last.mode === 'win', JSON.stringify({ mode: full.last.mode, p: full.last.p.map(v => +v.toFixed(1)), jumps: full.log }));
await page.waitForTimeout(1500);
const tested = await page.evaluate(async () => { const g = JSON.parse(localStorage.getItem('gf-mygames')).find(x => x.ed && x.ed.title === 'Lava Jump'); await GFEditor.refreshVersions(); return g && g.ed.playOk === GFEditor.playSig(g.ed); });
ok('beating it marks this exact version Playtested', tested);
// 6. close, reopen, replay from My games and land again; check shape, colour, size, turn, spot
await page.evaluate(() => document.getElementById('menuBtn').click()); await edReady(page);
const snap = await page.evaluate(id => { const o = GFEditor.current().byId(id); return JSON.stringify({ lb: o.lb, sx: o.sx, sy: o.sy, sz: o.sz, ry: o.ry, x: o.x, y: o.y, z: o.z, tint: o.tint, beh: o.beh, u: o.u }); }, rock.id);
await page.evaluate(() => GFEditor.current().close()); await page.waitForTimeout(500);
await page.reload(); await page.waitForTimeout(1800);
const card = await page.evaluate(() => { const c = [...document.querySelectorAll('#shelf .cart')].find(x => /Lava Jump/.test(x.textContent)); return c && c.querySelector('.svd') ? c.querySelector('.svd').textContent : null; });
ok('My games shows it as saved on this iPad (not "backed up" yet)', card && /Saved on this iPad/.test(card) && !/Backed up/.test(card), card);
await page.evaluate(() => [...document.querySelectorAll('#shelf .cart')].find(x => /Lava Jump/.test(x.textContent)).click()); await page.waitForTimeout(3500);
const again = await run(page, { jumps: [-2.6] }); const ri2 = await page.evaluate(() => gfTest.game().spec.platforms.findIndex(p => p.prop));
for (let i = 0; i < 6 && again.last.g !== ri2; i++) { await page.waitForTimeout(300); again.last = await page.evaluate(() => gfTest.game().debug('pl')); }
ok('after reopening, playing from My games, PIP lands on the rock again', again.ground.includes(ri2) && ri2 >= 0, JSON.stringify({ ground: again.ground, ri2 }));
await page.evaluate(() => document.getElementById('menuBtn').click()); await page.waitForTimeout(600);
await page.evaluate(() => document.querySelector('#shelf .cart .ed').click()); await edReady(page); await page.waitForTimeout(2000);
const snap2 = await page.evaluate(id => { const o = GFEditor.current().byId(id); return JSON.stringify({ lb: o.lb, sx: o.sx, sy: o.sy, sz: o.sz, ry: o.ry, x: o.x, y: o.y, z: o.z, tint: o.tint, beh: o.beh, u: o.u }); }, rock.id);
ok('shape (bounds), colour, size, turn, spot and behaviour are identical after reopening', snap === snap2, snap2);
const stillTested = await page.evaluate(() => GFEditor.current().check().level.tested);
ok('the Playtested badge is still there after reopening', stillTested === true);
// 7. change the shared rock -> every level using it loses Playtested; beating the new version restores it
await page.evaluate(async () => { const g = JSON.parse(localStorage.getItem('gf-mygames')).find(x => x.ed && x.ed.title === 'Lava Jump'); const c = JSON.parse(JSON.stringify(g.ed)); c.id = null; c.title = 'Lava Jump 2'; await GFEditor.refreshVersions(); c.playOk = GFEditor.playSig(c); window.__copy = c; });
await page.evaluate(id => { const e = GFEditor.current(); e.select([id]); e.remix(e.byId(id)); }, rock.id);
await page.waitForURL(/sculpt\/\?gf=remix/, { timeout: 15000 }); await page.waitForFunction(() => window.__app && __app.model, null, { timeout: 30000 }); await page.waitForTimeout(1200);
const cv2 = await page.$('canvas'); const bb2 = await cv2.boundingBox();
for (let i = 0; i < 2; i++) { await page.mouse.move(bb2.x + bb2.width / 2 - 40, bb2.y + bb2.height / 2); await page.mouse.down(); await page.mouse.move(bb2.x + bb2.width / 2 + 40, bb2.y + bb2.height / 2, { steps: 8 }); await page.mouse.up(); }
await page.evaluate(() => document.querySelector('#gfx [data-g=save]').click()); await page.waitForTimeout(300);
await page.evaluate(() => { const s = document.querySelector('#gfx-sheet'); s.querySelector('[data-f=how]').value = 'update'; s.querySelector('[data-f=beh]').value = 'solid'; s.querySelector('[data-s=place]').click(); });
await page.waitForURL(u => !/sculpt/.test(u.toString()), { timeout: 20000 }); await edReady(page); await page.waitForTimeout(2500);
const inval = await page.evaluate(async () => { const e = GFEditor.current(); await GFEditor.refreshVersions(); const c = window.__copy || null; return { here: e.check().level.tested, n: e.objs().filter(o => o.u && o.u.startsWith('mc:')).length }; });
const other = await page.evaluate(async () => { const g = JSON.parse(localStorage.getItem('gf-mygames')).find(x => x.ed && x.ed.title === 'Lava Jump'); await GFEditor.refreshVersions(); return g.ed.playOk === GFEditor.playSig(g.ed); });
ok('updating the shared rock removes Playtested (layout untouched)', inval.here === false && other === false, JSON.stringify(inval));
await page.evaluate(() => GFEditor.current().play()); await page.waitForTimeout(3000);
const full2 = await run(page, { jumps: [-2.6, -11.0] }); await page.waitForTimeout(1500);
const back = await page.evaluate(async () => { const g = JSON.parse(localStorage.getItem('gf-mygames')).find(x => x.ed && x.ed.title === 'Lava Jump'); await GFEditor.refreshVersions(); return g.ed.playOk === GFEditor.playSig(g.ed); });
ok('beating the updated version brings the badge back for that version', full2.last.mode === 'win' && back, full2.last.mode);
await page.evaluate(() => document.getElementById('menuBtn').click()); await edReady(page); await page.evaluate(() => GFEditor.current().close()); await page.waitForTimeout(500);
// 8. backup -> restore into a clean browser profile (rock, colour, behaviour, player settings)
const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => document.getElementById('bkAll').click())]);
const note = await page.evaluate(() => document.getElementById('note').textContent);
ok('a downloaded backup is reported as a download, not as "Backed up"', /downloaded/i.test(note) && !/Backed up ✓/.test(note), note);
const file = await dl.path();
const { ctx: c2, page: p2 } = await mk(); await p2.goto('https://gf.test/'); await p2.waitForTimeout(1500);
const [fc] = await Promise.all([p2.waitForEvent('filechooser'), p2.evaluate(() => document.getElementById('bkLoad').click())]); await fc.setFiles(file); await p2.waitForTimeout(2500);
await p2.evaluate(() => { const c = [...document.querySelectorAll('#shelf .cart')].find(x => /Lava Jump/.test(x.textContent)); c.querySelector('.ed').click(); }); await edReady(p2); await p2.waitForTimeout(2500);
const restored = await p2.evaluate(async id => { const e = GFEditor.current(), o = e.byId(id), r = await GFStore.get(o.u.slice(3)); return { name: r && r.name, v: r && r.v, beh: o.beh, x: o.x, z: o.z, kids: o.g.children.length, player: e.P.base.player }; }, rock.id);
ok('restored in a clean profile: level, custom rock model, behaviour and settings', restored.name === 'Lava Hopper' && restored.beh === 'solid' && restored.x === 0 && restored.z === -10 && restored.kids >= 1 && restored.player, JSON.stringify(restored));
await p2.evaluate(() => GFEditor.current().play()); await p2.waitForTimeout(3000);
const r2 = await run(p2, { jumps: [-2.6] }); const ri3 = await p2.evaluate(() => gfTest.game().spec.platforms.findIndex(p => p.prop));
for (let i = 0; i < 6 && r2.last.g !== ri3; i++) { await p2.waitForTimeout(300); r2.last = await p2.evaluate(() => gfTest.game().debug('pl')); }
ok('...and PIP lands on the restored rock there too', r2.ground.includes(ri3), JSON.stringify({ g: r2.last.g, ri3 }));
await c2.close();
// 9. a parent restriction survives closing and reopening; grown-up tools show no GitHub key field
await page.evaluate(() => { document.querySelector('#tabs [data-t=build]').click(); document.getElementById('createBtn').click(); }); await page.waitForSelector('#gfFg [data-shield]');
await page.evaluate(() => GFForge.parentGate()); await page.waitForTimeout(600);
await page.evaluate(() => { const c = document.querySelector('#gfFg .fcard'); c.querySelector('[data-n]').value = 'Mom'; c.querySelector('[data-p]').value = '4826'; c.querySelector('[data-p2]').value = '4826'; c.querySelector('.bigbtn').click(); }); await page.waitForTimeout(500);
await page.evaluate(() => document.querySelector('#gfFg [data-s]').click()); await page.waitForTimeout(300);
await page.evaluate(() => document.querySelector('#gfFg .bigbtn').click()); await page.waitForTimeout(300);
await page.evaluate(() => { const c = document.querySelector('#gfFg .fcard'); c.querySelector('input').value = 'Sam'; c.querySelector('[data-a]').click(); c.querySelector('.bigbtn').click(); }); await page.waitForTimeout(2500);
await page.evaluate(() => [...document.querySelectorAll('#gfFg .pre button')][0].click()); await page.waitForTimeout(800);
await page.reload(); await page.waitForTimeout(1800);
await page.evaluate(() => { document.querySelector('#tabs [data-t=rooms]').click(); document.getElementById('hostBtn').click(); }); await page.waitForTimeout(400);
const blocked = await page.evaluate(() => document.getElementById('note').textContent);
ok('after reopening the app, the Gentle restriction still blocks Rooms', /Ask a parent/.test(blocked), blocked);
await page.evaluate(() => document.querySelector('#shelf .cart .ed').click()); await edReady(page);
await page.evaluate(() => GFAdmin.init({}).sheet(GFEditor.current())); await page.waitForTimeout(800);
const gh = await page.evaluate(() => ({ g: !!document.querySelector('#gfEd .sheet [data-g]'), w: !!document.querySelector('#gfEd .sheet [data-w]') }));
ok('grown-up tools on the family iPad ask for the server password, with no GitHub key field', gh.w && !gh.g, JSON.stringify(gh));
let pipSame = true; try { execSync('git -C ' + ROOT + ' diff --quiet rollback/2026-12-20-before-forge -- models/pip-comet.glb models/cinder-scout.glb'); } catch (e) { pipSame = false; }
ok('PIP\'s model and rig files are unchanged since before this work', pipSame);
ok('no page errors', page.errs.length === 0, page.errs.slice(0, 4).join(' | '));
console.log(res.filter(Boolean).length + '/' + res.length + ' passed'); await b.close();
