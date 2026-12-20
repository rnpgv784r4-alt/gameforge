// Grown-up tools against a stand-in GitHub API: sign in (push permission checked), publish refused until tested,
// publish -> one commit with level + index, the home page lists it, Play and Make it my own work, rollback.
// Also: backup file download + restore on a fresh browser.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, existsSync } from 'node:fs'; import { join, extname } from 'node:path';
const ROOT = '/home/claude/gameforge', T128 = '/tmp/three128';
const res = []; const ok = (n, c, i) => { res.push(c); console.log(c ? 'PASS' : 'FAIL', n, i ?? ''); };
const repo = {}; let commits = 0, lastMsg = '';   // path -> Buffer
const blobs = {}; let bn = 0;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg' };
async function gh(route) {
  const req = route.request(), u = new URL(req.url()), m = req.method(), auth = req.headers()['authorization'] || '';
  const json = (s, o) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o), headers: { 'access-control-allow-origin': '*' } });
  if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  if (!/good-token/.test(auth)) return json(auth.includes('readonly') ? 200 : 401, auth.includes('readonly') ? { full_name: 'rnpgv784r4-alt/gameforge', permissions: { push: false } } : { message: 'Bad credentials' });
  const p = u.pathname.replace('/repos/rnpgv784r4-alt/gameforge', '');
  if (p === '') return json(200, { full_name: 'rnpgv784r4-alt/gameforge', permissions: { push: true } });
  if (p.startsWith('/contents/')) { const f = decodeURIComponent(p.slice(10)); const d = repo[f] || (existsSync(join(ROOT, f)) ? readFileSync(join(ROOT, f)) : null); return d ? json(200, { content: d.toString('base64'), sha: 'x' }) : json(404, { message: 'Not Found' }); }
  if (p === '/git/ref/heads/main') return json(200, { object: { sha: 'c' + commits } });
  if (p.startsWith('/git/commits/') && m === 'GET') return json(200, { tree: { sha: 't' + commits } });
  const body = req.postData() ? JSON.parse(req.postData()) : {};
  if (p === '/git/blobs') { const id = 'b' + (bn++); blobs[id] = Buffer.from(body.content, 'base64'); return json(201, { sha: id }); }
  if (p === '/git/trees') { const id = 'tree' + bn++; blobs[id] = body.tree; return json(201, { sha: id }); }
  if (p === '/git/commits') { lastMsg = body.message; for (const t of blobs[body.tree]) repo[t.path] = blobs[t.sha]; return json(201, { sha: 'new' + commits }); }
  if (p === '/git/refs/heads/main') { commits++; return json(200, {}); }
  return json(404, { message: 'nope ' + p });
}
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
async function mkctx() {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, acceptDownloads: true });
  await ctx.addInitScript(() => { if (!localStorage.getItem('gf-nm')) localStorage.setItem('gf-nm', 'Lee'); });
  await ctx.route('**/*', r => { const u = new URL(r.request().url());
    if (u.host === 'api.github.com') return gh(r);
    let f = null; if (u.host === 'gf.test') { const pth = u.pathname === '/' ? 'index.html' : u.pathname.slice(1); if (repo[pth]) return r.fulfill({ body: repo[pth], contentType: MIME[extname(pth)] || 'application/octet-stream' }); f = join(ROOT, pth); }
    else if (u.pathname.endsWith('/r128/three.min.js')) f = join(T128, 'build/three.min.js'); else if (u.pathname.startsWith('/npm/three@0.128.0/')) f = join(T128, u.pathname.replace('/npm/three@0.128.0/', ''));
    return f && existsSync(f) ? r.fulfill({ body: readFileSync(f), contentType: MIME[extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  return ctx;
}
const ctx = await mkctx(); const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto('http://gf.test/'); await page.waitForTimeout(1200);
await page.evaluate(() => { document.querySelector('#tabs [data-t=build]').click(); document.querySelector('.wcard[data-k=lava] .wgo').click(); }); await page.waitForTimeout(400);
await page.evaluate(() => document.getElementById('makeIt').click());
await page.waitForFunction(() => window.GFEditor && GFEditor.current() && GFEditor.current().catalog(), null, { timeout: 20000 });
await page.waitForFunction(() => /Saved/.test(document.querySelector('#gfEd .saved').textContent), null, { timeout: 8000 });
// sign in: a read-only token is refused, the real one is accepted
await page.evaluate(() => { document.querySelector('#gfEd [data-a=menu]').click(); }); await page.waitForTimeout(200);
await page.evaluate(() => document.querySelector('#gfEd .sheet [data-k=pub]').click()); await page.waitForTimeout(500);
await page.evaluate(() => { document.querySelector('#gfEd .sheet [data-g]').value = 'readonly-token'; document.querySelector('#gfEd .sheet [data-in]').click(); }); await page.waitForTimeout(800);
const ro = await page.evaluate(() => document.querySelector('#gfEd .sheet .err').textContent);
ok('a token without write access is refused', /can.t publish/i.test(ro), ro);
await page.evaluate(() => { document.querySelector('#gfEd .sheet [data-g]').value = 'good-token'; document.querySelector('#gfEd .sheet [data-in]').click(); }); await page.waitForTimeout(1200);
const gate = await page.evaluate(() => ({ dis: document.querySelector('#gfEd .sheet [data-pub]').disabled, txt: document.querySelector('#gfEd .sheet .body').textContent }));
ok('publish is locked until the level is played to the end', gate.dis && /play this version/i.test(gate.txt), gate.dis);
// play it "to the end": mark this exact version as won (what the game's win hook does)
await page.evaluate(async () => { const e = GFEditor.current(); e.P.playOk = GFEditor.specHash(e.toSpec()); e.runCheck(); document.querySelector('#gfEd .sheet [data-x]').click(); });
await page.evaluate(() => GFEditor.current().P.objs.filter(o => o.t === 'plat').forEach(o => { o.move = null; })); // make sure the level is not red for publishing
await page.evaluate(() => { const e = GFEditor.current(); e.P.playOk = GFEditor.specHash(e.toSpec()); e.runCheck(); GFAdmin.init({}).sheet(e); }); await page.waitForTimeout(1200);
const lv = await page.evaluate(() => GFEditor.current().check().level);
await page.evaluate(() => document.querySelector('#gfEd .sheet [data-pub]').click()); await page.waitForTimeout(3000);
const pubMsg = await page.evaluate(() => document.querySelector('#gfEd .sheet .err').textContent);
ok('publish makes one commit with the level and the index', commits === 1 && repo['samples/index.json'] && Object.keys(repo).some(k => /samples\/.+\/v1\.json/.test(k)), JSON.stringify({ commits, files: Object.keys(repo), pubMsg, lv: lv.st }));
// home page lists it; Play and Make it my own
await page.evaluate(() => GFEditor.current().close()); await page.waitForTimeout(800);
await page.reload(); await page.waitForTimeout(1500);
const pubs = await page.evaluate(() => [...document.querySelectorAll('#pubList .pub b')].map(x => x.textContent));
ok('Try a sample shows the published level', pubs.length === 1, JSON.stringify(pubs));
await page.evaluate(() => document.querySelector('#pubList .pub .pill').click()); await page.waitForTimeout(3000);
const playing = await page.evaluate(() => !!gfTest.game() && document.getElementById('menu').classList.contains('off'));
ok('Play opens the published level in the game', playing);
await page.evaluate(() => document.getElementById('menuBtn').click()); await page.waitForTimeout(600);
await page.evaluate(() => document.querySelector('#pubList .pub .ghost').click());
await page.waitForFunction(() => window.GFEditor && GFEditor.current() && GFEditor.current().catalog(), null, { timeout: 20000 }); await page.waitForTimeout(1200);
const mine = await page.evaluate(() => ({ t: GFEditor.current().P.title, sample: GFEditor.current().P.sample || null }));
ok('Make it my own opens a separate copy', /\(mine\)/.test(mine.t) && !mine.sample, JSON.stringify(mine));
// rollback = publishing v1 again as v2
const before = commits;
await page.evaluate(() => GFAdmin.rollback(JSON.parse(new TextDecoder().decode(new Uint8Array(0))) || 'x', 1).catch(e => e.message)).catch(() => {});
const slug = JSON.parse(repo['samples/index.json'].toString()).levels[0].slug;
const nv = await page.evaluate(s => GFAdmin.rollback(s, 1), slug);
ok('rollback publishes the old version again', nv === 2 && commits === before + 1 && repo[`samples/${slug}/v2.json`], nv);
// backup on this browser, restore on a fresh one
await page.evaluate(() => GFEditor.current().close()); await page.waitForTimeout(600);
const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => document.getElementById('bkAll').click())]);
const file = await dl.path(); const data = JSON.parse(readFileSync(file, 'utf8'));
ok('backup file holds the games', data.gameforge === 'backup' && data.games.length >= 2, data.games.length);
const ctx2 = await mkctx(); const p2 = await ctx2.newPage(); await p2.goto('http://gf.test/'); await p2.waitForTimeout(1200);
const [fc] = await Promise.all([p2.waitForEvent('filechooser'), p2.evaluate(() => document.getElementById('bkLoad').click())]);
await fc.setFiles(file); await p2.waitForTimeout(2000);
const n2 = await p2.evaluate(() => document.querySelectorAll('#shelf .cart').length);
ok('restoring the backup on a fresh browser brings the games back', n2 === data.games.length, n2);
ok('no page errors', errs.length === 0, errs.slice(0, 4).join(' | '));
console.log(res.filter(Boolean).length + '/' + res.length + ' passed');
await b.close();
