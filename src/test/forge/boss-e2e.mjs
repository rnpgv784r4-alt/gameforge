// Boss Creator + Hero Creator: guided boss lands in the real game with its choices; hero jump power changes the jump check.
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
// Boss Creator: Monster, Giant, charges, paces side to side, 25 hits, quick, named
await page.evaluate(() => GFEditor.current().bossCreator());
const pick = async t => { await page.evaluate(t => [...document.querySelectorAll('#gfEd .sheet .eopt')].find(x => x.textContent.includes(t)).click(), t); await page.evaluate(() => document.querySelector('#gfEd .sheet [data-next]').click()); await page.waitForTimeout(150); };
await pick('Monster'); await pick('Giant'); await pick('charges'); await pick('side to side'); await pick('25 hits'); await pick('Quick');
await page.evaluate(() => { const i = document.querySelector('#gfEd .sheet input'); i.value = 'Magma Mech'; i.dispatchEvent(new Event('input')); document.querySelector('#gfEd .sheet [data-next]').click(); }); await page.waitForTimeout(500);
const spec = await page.evaluate(() => GFEditor.current().toSpec());
ok('Boss Creator makes the boss from the answers', spec.boss && spec.boss.type === 'monster' && spec.boss.size === 4 && !spec.boss.shoots && spec.boss.hp === 25 && spec.boss.speed === 5 && spec.boss.patrol && spec.boss.patrol.axis === 'x' && spec.boss.name === 'Magma Mech' && spec.win === 'boss', JSON.stringify(spec.boss));
const tip = await page.evaluate(() => document.querySelector('#gfEd .enote').textContent);
ok('the buddy explains fair-fight design', /Magma Mech is ready/.test(tip), tip);
// bad name is redirected
await page.evaluate(() => GFEditor.current().bossCreator()); for (let k = 0; k < 6; k++) await page.evaluate(() => document.querySelector('#gfEd .sheet [data-next]').click());
await page.evaluate(() => { const i = document.querySelector('#gfEd .sheet input'); i.value = 'Bloody Gore Beast with guts'; i.dispatchEvent(new Event('input')); document.querySelector('#gfEd .sheet [data-next]').click(); }); await page.waitForTimeout(300);
const kept = await page.evaluate(() => GFEditor.current().toSpec().boss.name);
ok('a restricted boss name is refused with a redirect', kept === 'Magma Mech', kept);
await page.evaluate(() => document.querySelector('#gfEd .sheet [data-back]') && document.querySelector('#gfEd .sheet').remove());
// play: the real engine has the boss
await page.evaluate(() => GFEditor.current().play()); await page.waitForTimeout(3500);
const g = await page.evaluate(() => { const s = gfTest.game().spec; return { boss: s.boss && { name: s.boss.name, hp: s.boss.hp, size: s.boss.size, patrol: s.boss.patrol }, win: s.win }; });
ok('the real game plays the custom boss', g.boss && g.boss.name === 'Magma Mech' && g.boss.hp === 25 && g.boss.size === 4 && g.boss.patrol && g.win === 'boss', JSON.stringify(g));
await page.evaluate(() => document.getElementById('menuBtn').click()); await page.waitForFunction(() => window.GFEditor && GFEditor.current() && GFEditor.current().catalog(), null, { timeout: 20000 }); await page.waitForTimeout(800);
// Hero Creator: jump power 1 makes far jumps red; the game uses the same numbers
const r = await page.evaluate(() => { const e = GFEditor.current(), sp = e.objs().find(o => o.t === 'spawn');
  // a ledge 2 m up, right next to the start: normal PIP (2.6 m jump) makes it, jump power 1 (1.1 m) can't
  e.objs().push({ id: 'ledge', t: 'plat', x: sp.x - 6, y: sp.y + 2.4, z: sp.z + 6, w: 3, d: 3, h: 1, color: '#ffd23f', kind: 'normal', move: null, ry: 0 });
  const a = e.check().items.ledge.st; e.P.base.player = Object.assign({}, e.P.base.player, { jump: 1 }); const c = e.check(); return { before: a, after: c.items.ledge.st, h: c.PH.jumpH }; });
ok('lower jump power changes the jump check (same numbers as the game)', r.before !== 'red' && r.after === 'red' && Math.abs(r.h - 1.1) < 0.01, JSON.stringify(r));
ok('no page errors', errs.length === 0, errs.slice(0, 4).join(' | '));
console.log(res.filter(Boolean).length + '/' + res.length + ' passed'); await b.close();
