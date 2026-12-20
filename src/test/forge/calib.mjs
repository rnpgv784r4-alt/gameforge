import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, existsSync } from 'node:fs'; import { join } from 'node:path';
const b = await chromium.launch(); const ctx = await b.newContext();
await ctx.route('**/*', r => { const u = new URL(r.request().url()); const f = u.host === 'gf.test' ? join('/home/claude/gameforge', u.pathname === '/' ? '/index.html' : u.pathname) : u.pathname.endsWith('three.min.js') ? '/tmp/three128/build/three.min.js' : null; return f && existsSync(f) ? r.fulfill({ body: readFileSync(f), contentType: f.endsWith('.js') ? 'text/javascript' : 'text/html' }) : r.fulfill({ status: 404 }); });
const p = await ctx.newPage(); await p.goto('http://gf.test/'); await p.waitForTimeout(1000);
await p.addScriptTag({ url: 'http://gf.test/editor/editor.js' });
const out = await p.evaluate(() => {
  const W = ['lava', 'space', 'candy', 'jungle', 'snow', 'city', 'haunted'], K = ['race', 'boss', 'coins'], L = ['easy', 'medium', 'hard'];
  const st = { green: 0, yellow: 0, red: 0 }, reds = {}, ex = [];
  let n = 0;
  for (let i = 0; i < 420; i++) { const o = { world: W[i % 7], kind: K[i % 3], level: L[(i / 3 | 0) % 3], foe: 'robot', style: 'cartoon', cam: 'third', seed: 1000 + i };
    const s = gfTest.generate(o), P = GFEditor.fromSpec(s, o), r = GFEditor.check(P); st[r.level.st]++; n++;
    for (const ob of P.objs) { const it = r.items[ob.id]; if (it && it.st === 'yellow') { reds['Y: ' + it.msg] = (reds['Y: ' + it.msg] || 0) + 1; } if (it && it.st === 'red') { reds[it.msg] = (reds[it.msg] || 0) + 1; if (ex.length < 3) { const a = GFEditor.aabb(ob); ex.push({ seed: o.seed, lv: o.level, t: ob.t, kind: ob.kind, move: ob.move, b: a, msg: it.msg }); } } } }
  return { n, st, reds, ex };
});
console.log(JSON.stringify(out, null, 1)); await b.close();
