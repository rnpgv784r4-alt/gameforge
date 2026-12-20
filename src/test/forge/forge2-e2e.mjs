// VolcanoForge: Welcome -> Story Studio -> Blueprint -> head start -> Adventure Map -> building job -> editor hint ->
// job ticks from real level data; Parent Controls setup with device verification (virtual authenticator) + PIN,
// lockout, presets applied to Rooms; content rules; kids' version snapshots.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, existsSync } from 'node:fs'; import { extname, join } from 'node:path';
const ROOT = '/home/claude/gameforge', T128 = '/tmp/three128';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const res = []; const ok = (n, c, i) => { res.push(c); console.log(c ? 'PASS' : 'FAIL', n, i ?? ''); };
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, ignoreHTTPSErrors: true });
await ctx.addInitScript(() => { if (!localStorage.getItem('gf-nm')) localStorage.setItem('gf-nm', 'Lee'); });
await ctx.route('**/*', r => { const u = new URL(r.request().url()); let f = null;
  if (u.host === 'gf.test') f = join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname.slice(1));
  else if (u.pathname.endsWith('/r128/three.min.js')) f = join(T128, 'build/three.min.js'); else if (u.pathname.startsWith('/npm/three@0.128.0/')) f = join(T128, u.pathname.replace('/npm/three@0.128.0/', ''));
  return f && existsSync(f) ? r.fulfill({ body: readFileSync(f), contentType: MIME[extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
const cdp = await ctx.newCDPSession(page); await cdp.send('WebAuthn.enable');
await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
const W = ms => page.waitForTimeout(ms);
await page.goto('https://gf.test/'); await W(1500);
// Welcome
await page.evaluate(() => { document.querySelector('#tabs [data-t=build]').click(); document.getElementById('createBtn').click(); });
await page.waitForSelector('#gfFg .fhero', { timeout: 15000 });
ok('Create a game opens the VolcanoForge welcome', await page.evaluate(() => /Start with a story/.test(document.getElementById('gfFg').textContent) && /Start building/.test(document.getElementById('gfFg').textContent) && /Continue creating/.test(document.getElementById('gfFg').textContent)));
await page.screenshot({ path: '/tmp/f2-1-welcome.png' });
// content rules
const rules = await page.evaluate(() => [GFForge.check('a dragon castle with lava').ok, GFForge.check('blood everywhere when it explodes').ok, GFForge.check('call me at 555-123-4567').ok, GFForge.check('what the fuck').ok]);
ok('content rules: fine idea allowed, gore / personal info / swearing redirected', rules.join() === 'true,false,false,false', rules.join());
// Story Studio: tap through all 13 questions (choose quick size)
await page.evaluate(() => document.querySelector('#gfFg .fhero button').click()); await W(300);
for (let i = 0; i < 12; i++) {
  const q = await page.evaluate(() => document.querySelector('#gfFg .bubble').textContent);
  if (/How big/.test(q)) { await page.evaluate(() => [...document.querySelectorAll('#gfFg .ch')].find(x => /Quick/.test(x.textContent)).click()); }
  else if (await page.evaluate(() => [...document.querySelectorAll('#gfFg .bigbtn')].some(x => /Next/.test(x.textContent)))) { await page.evaluate(() => { document.querySelector('#gfFg .ch').click(); [...document.querySelectorAll('#gfFg .bigbtn')].pop().click(); }); }
  else await page.evaluate(() => document.querySelector('#gfFg .ch').click());
  await W(150);
}
await page.screenshot({ path: '/tmp/f2-2-title.png' });
await page.evaluate(() => document.querySelector('#gfFg .ch').click()); await W(400);
const bp = await page.evaluate(() => ({ title: document.querySelector('#gfFg [data-f=title]').value, syn: document.querySelector('#gfFg [data-f=syn]').value, n: document.querySelectorAll('#gfFg [data-n]').length }));
ok('the interview makes an editable blueprint (Quick = 3 levels)', bp.n === 3 && bp.title && bp.syn.length > 40, JSON.stringify(bp));
await page.screenshot({ path: '/tmp/f2-3-blueprint.png', fullPage: true });
await page.evaluate(() => [...document.querySelectorAll('#gfFg .ch')].find(x => /head start/i.test(x.textContent)).click());
await page.waitForFunction(() => document.querySelectorAll('#gfFg .stop').length === 3, null, { timeout: 30000 });
const mp = await page.evaluate(() => [...document.querySelectorAll('#gfFg .stop')].map(x => x.textContent.replace(/\s+/g, ' ').slice(0, 300)));
ok('Adventure Map shows the 3 levels with statuses and jobs', mp.length === 3 && mp.every(t => /jobs/.test(t)), mp.join(' | '));
await page.screenshot({ path: '/tmp/f2-4-map.png', fullPage: true });
// level 1 card -> Let's build it (rocks) -> editor with the platforms hint
await page.evaluate(() => document.querySelector('#gfFg .stop').click()); await W(300);
const tk0 = await page.evaluate(() => [...document.querySelectorAll('#gfFg .task')].map(t => t.textContent.trim().slice(0, 60)));
await page.evaluate(() => [...document.querySelectorAll('#gfFg .task')].find(t => /Place 3/.test(t.textContent)).querySelector('button').click());
await page.waitForFunction(() => window.GFEditor && GFEditor.current() && GFEditor.current().catalog(), null, { timeout: 20000 }); await W(1500);
const hint = await page.evaluate(() => ({ tab: document.querySelector('#gfEd .tabs2 button.on').textContent, cat: [...document.querySelectorAll('#gfEd .tabs2')][1].querySelector('button.on').textContent, note: document.querySelector('#gfEd .enote').textContent }));
ok('the job opens the editor on the right shelf with the buddy\'s tip', /Platforms/.test(hint.cat) && /Bolt/.test(hint.note), JSON.stringify(hint));
await page.evaluate(async () => { const e = GFEditor.current(), c = e.catalog(); for (const id of ['volcanic-rock-medium', 'basalt-column-1', 'stepping-stone']) await e.placeAsset(c.assets.find(a => a.id === id)); await e.save(); });
await page.evaluate(() => GFEditor.current().close()); await W(800);
const done = await page.evaluate(() => { const a = JSON.parse(localStorage.getItem('gf-advs'))[0]; return GFForge.tasks(a, 0).map(t => (t.done ? '✓' : '·') + t.k).join(' '); });
ok('the job ticks only after the rocks are really in the level', /✓rocks/.test(done) && /·test/.test(done), done + ' | before: ' + tk0.join(','));
// Parent Controls setup with device verification + PIN
await page.evaluate(() => GFForge.parentGate()); await W(500);
await page.evaluate(() => { const c = document.querySelector('#gfFg .fcard'); c.querySelector('[data-n]').value = 'Lee'; c.querySelector('[data-p]').value = '2580'; c.querySelector('[data-p2]').value = '2580'; c.querySelector('.bigbtn').click(); }); await W(400);
const devBtn = await page.evaluate(() => !!document.querySelector('#gfFg [data-r]'));
ok('setup offers Face ID / Touch ID on a device that has it', devBtn);
await page.evaluate(() => document.querySelector('#gfFg [data-r]').click()); await W(1500);
await page.evaluate(() => document.querySelector('#gfFg .bigbtn').click()); await W(300);    // skip second parent
await page.evaluate(() => { const c = document.querySelector('#gfFg .fcard'); c.querySelector('input').value = 'Mia'; c.querySelector('[data-a]').click(); c.querySelector('.bigbtn').click(); }); await W(2500);
const dash = await page.evaluate(() => ({ t: document.getElementById('gfFg').textContent, fam: GFForge._fam() }));
ok('Parent Controls saved: PIN stored only as a hash, device key stored, dashboard with Always protected', /Always protected/.test(dash.t) && dash.fam.parents[0].hash && !JSON.stringify(dash.fam).includes('2580') && dash.fam.parents[0].cred && dash.fam.parents[0].cred.pk, JSON.stringify({ cred: !!dash.fam.parents[0].cred, iter: dash.fam.parents[0].iter }));
await page.screenshot({ path: '/tmp/f2-5-dashboard.png', fullPage: true });
// Gentle preset -> multiplayer off on the home page
await page.evaluate(() => [...document.querySelectorAll('#gfFg .pre button')][0].click()); await W(800);
const pm = await page.evaluate(() => JSON.parse(localStorage.getItem('gf-perm')));
ok('a preset applies to the child (Gentle: multiplayer off)', pm.on && pm.perm.multiplayer === 'off', JSON.stringify({ m: pm.perm.multiplayer, n: pm.name }));
// lock, then the two-step gate: device check, then PIN; wrong PINs lock out
await page.evaluate(() => [...document.querySelectorAll('#gfFg [data-k]')].find(x => x.dataset.k === 'lock').click()); await W(300);
await page.evaluate(() => GFForge.parentGate()); await W(400);
const step1 = await page.evaluate(() => /Step 1 of 2/.test(document.getElementById('gfFg').textContent));
await page.evaluate(() => document.querySelector('#gfFg .bigbtn').click()); await W(1500);
const step2 = await page.evaluate(() => /Step 2 of 2/.test(document.getElementById('gfFg').textContent));
ok('Parent Controls ask for the device check first, then the PIN', step1 && step2);
const key = async d => { for (const ch of d) await page.evaluate(c => [...document.querySelectorAll('#gfFg .keys button')].find(x => x.textContent === c).click(), ch); await W(900); };
await key('1111'); await key('2222'); await key('3333');
const lockMsg = await page.evaluate(() => document.querySelector('#gfFg [data-e]').textContent);
ok('three wrong PINs cause a wait', /wait/i.test(lockMsg), lockMsg);
await page.evaluate(async () => { const f = GFForge._fam(); f.until = 0; }); await key('2580');
ok('the right PIN after the device check opens the dashboard', await page.evaluate(() => /Always protected/.test(document.getElementById('gfFg').textContent)));
// the home page now refuses Rooms
await page.evaluate(() => [...document.querySelectorAll('#gfFg [data-k]')].find(x => x.dataset.k === 'lock').click()); await W(300);
await page.evaluate(() => { document.getElementById('gfFg').hidden = true; document.getElementById('menu').classList.remove('off'); document.querySelector('#tabs [data-t=rooms]').click(); document.getElementById('hostBtn').click(); }); await W(400);
const nt = await page.evaluate(() => ({ note: document.getElementById('note').textContent, room: !!document.querySelector('dialog[open]') }));
ok('Rooms are blocked for a Gentle profile with a friendly message', /Ask a parent/.test(nt.note) && !nt.room, JSON.stringify(nt));
// kids' version snapshots exist
const snaps = await page.evaluate(async () => (await GFStore.listProjects()).filter(x => x.id.startsWith('snap:')).length);
ok('levels keep version snapshots for the Older versions list', snaps >= 1, snaps);
ok('no page errors', errs.length === 0, errs.slice(0, 5).join(' | '));
console.log(res.filter(Boolean).length + '/' + res.length + ' passed'); await b.close();
