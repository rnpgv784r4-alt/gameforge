// Zones tool in the editor: side + curved zones with path points go into the level format, survive save/reopen, play
// in the real engine, and a zone template (complete section) inserts as an independent copy.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, existsSync } from 'node:fs'; import { extname, join } from 'node:path';
const ROOT = '/home/claude/gameforge', T128 = '/tmp/three128';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png' };
const res = []; const ok = (n, c, i) => { res.push(c); console.log(c ? 'PASS' : 'FAIL', n, i ?? ''); };
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, ignoreHTTPSErrors: true });
await ctx.addInitScript(() => { localStorage.setItem('gf-nm', 'Lee'); });
await ctx.route('**/*', r => { const u = new URL(r.request().url()); let f = null; if (u.host === 'gf.test') f = join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname.slice(1)); else if (u.pathname.endsWith('/r128/three.min.js')) f = join(T128, 'build/three.min.js'); else if (u.pathname.startsWith('/npm/three@0.128.0/')) f = join(T128, u.pathname.replace('/npm/three@0.128.0/', '')); return f && existsSync(f) ? r.fulfill({ body: readFileSync(f), contentType: MIME[extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto('https://gf.test/'); await page.waitForTimeout(1200);
await page.evaluate(() => { document.querySelector('#tabs [data-t=build]').click(); document.querySelector('.wcard[data-k=lava] .wgo').click(); }); await page.waitForTimeout(300);
await page.evaluate(() => document.getElementById('makeIt').click());
await page.waitForFunction(() => window.GFEditor && GFEditor.current() && GFEditor.current().catalog(), null, { timeout: 20000 }); await page.waitForTimeout(800);
await page.evaluate(() => { const t = [...document.querySelectorAll('#gfEd .tabs2 button')].find(x => /Zones/.test(x.textContent)); t.click(); });
const tiles = await page.evaluate(() => [...document.querySelectorAll('#gfEd .tile')].map(x => x.textContent));
ok('Zones shelf offers the gameplay modes', tiles.length >= 6 && tiles.some(t => /Side Scroller/.test(t)) && tiles.some(t => /Curved/.test(t)), tiles.join(','));
const z = await page.evaluate(async () => { const e = GFEditor.current(), sp = e.objs().find(o => o.t === 'spawn'); const s = e.addZone('side', { x: sp.x + 20, y: sp.y, z: sp.z }); const c = e.addZone('curve', { x: sp.x - 30, y: sp.y, z: sp.z }); s.name = 'Lava tunnel'; s.tr = { type: 'fade', dur: 0.5 }; e.changed(); await e.save(); return e.toSpec(); });
ok('zones and the path go into the level', z.gz.length === 2 && z.gz.some(q => q.mode === 'side' && q.name === 'Lava tunnel' && q.tr.type === 'fade') && z.paths.length === 1 && z.paths[0].pts.length === 4 && z.gz.find(q => q.mode === 'curve').path === z.paths[0].id, JSON.stringify(z.gz.map(q => q.mode)));
const n1 = await page.evaluate(() => { const e = GFEditor.current(), pt = e.objs().find(o => o.t === 'pt' && o.i === 1); e.addPoint(pt); return e.toSpec().paths[0].pts.length; });
ok('a path point can be added', n1 === 5, n1);
await page.evaluate(() => GFEditor.current().save()); await page.evaluate(() => GFEditor.current().close()); await page.waitForTimeout(500);
await page.reload(); await page.waitForTimeout(1500);
await page.evaluate(() => document.querySelector('#shelf .cart .ed').click()); await page.waitForFunction(() => window.GFEditor && GFEditor.current() && GFEditor.current().catalog(), null, { timeout: 20000 }); await page.waitForTimeout(800);
const back = await page.evaluate(() => { const s = GFEditor.current().toSpec(); return { gz: s.gz.map(q => q.mode + ':' + (q.name || '')), pts: s.paths[0] && s.paths[0].pts.length }; });
ok('zones, names and path points survive closing and reopening', back.gz.includes('side:Lava tunnel') && back.pts === 5, JSON.stringify(back));
// template: save the side zone with what's inside, insert it as a complete section, it's an independent copy
await page.evaluate(async () => { const e = GFEditor.current(), zz = e.objs().find(o => o.t === 'zone' && o.mode === 'side'); window.prompt = () => 'Tunnel kit'; await e.saveTemplate(zz); });
const tp = await page.evaluate(async () => (await GFStore.kv('zoneTpl'))[0]);
await page.evaluate(() => { const e = GFEditor.current(); e.select([]); e.templateSheet(arguments[0]); }, tp).catch(() => {});
await page.evaluate(async () => { const e = GFEditor.current(); e.select([]); e.templateSheet((await GFStore.kv('zoneTpl'))[0]); }); await page.waitForTimeout(300);
await page.evaluate(() => document.querySelector('#gfEd .sheet [data-k=all]').click()); await page.waitForTimeout(300);
const after = await page.evaluate(() => { const e = GFEditor.current(), zs = e.objs().filter(o => o.t === 'zone' && o.mode === 'side'); return { n: zs.length, ids: zs.map(z => z.id) }; });
ok('a saved template inserts as a separate, editable copy', tp && tp.name === 'Tunnel kit' && after.n === 2 && after.ids[0] !== after.ids[1], JSON.stringify(after));
// play: the engine receives the zones
await page.evaluate(() => GFEditor.current().play()); await page.waitForTimeout(3000);
const eng = await page.evaluate(() => { const s = gfTest.game().spec; return { gz: s.gz.length, paths: s.paths.length }; });
ok('the real game receives the zones and path', eng.gz === 3 && eng.paths === 1, JSON.stringify(eng));
ok('no page errors', errs.length === 0, errs.slice(0, 4).join(' | '));
console.log(res.filter(Boolean).length + '/' + res.length + ' passed'); await b.close();
