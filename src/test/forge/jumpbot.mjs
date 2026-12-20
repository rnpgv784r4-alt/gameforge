// Scripted PIP in the real engine: does the editor's jump colour match what PIP can really do?
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, existsSync } from 'node:fs'; import { join } from 'node:path';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }); const ctx = await b.newContext({ viewport: { width: 320, height: 240 } });
await ctx.addInitScript(() => { localStorage.setItem('gf-nm', 'Bot'); });
await ctx.route('**/*', r => { const u = new URL(r.request().url()); let f = null; if (u.host === 'gf.test') f = join('/home/claude/gameforge', u.pathname === '/' ? '/index.html' : u.pathname); else if (u.pathname.endsWith('/r128/three.min.js')) f = '/tmp/three128/build/three.min.js'; else if (u.pathname.startsWith('/npm/three@0.128.0/')) f = join('/tmp/three128', u.pathname.replace('/npm/three@0.128.0/', '')); return f && existsSync(f) ? r.fulfill({ body: readFileSync(f), contentType: f.endsWith('.js') ? 'text/javascript' : f.endsWith('.html') ? 'text/html' : 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
const p = await ctx.newPage(); await p.goto('http://gf.test/'); await p.waitForTimeout(1000); await p.addScriptTag({ url: 'http://gf.test/editor/editor.js' });
const cases0 = await p.evaluate(() => { const PH = Engine.physics({}), out = [];
  for (const dh of [0, 0.8, 1.6, 2.4]) { const R = GFEditor.reachDist(PH, dh); for (const f of [0.6, 0.9, 1.15]) out.push({ dh, gap: +(f * (R.one > 0 ? R.one : 2)).toFixed(2) }); out.push({ dh, gap: +((R.two > 0 ? R.two : 6) * 1.15).toFixed(2) }); }
  return out; });
const cases = process.env.ONE ? [cases0[0]] : cases0; const rows = [];
for (const c of cases) {
  const r = await p.evaluate(async ({ dh, gap }) => {
    const spec = { title: 'bot', theme: { sky: '#88aaff', ground: '#444', floor: 'lava', light: 'day', decor: 'none' }, style: 'cartoon', camera: 'third', platforms: [{ x: 3 + gap + 1.5, y: dh, z: 0, w: 3, d: 3, h: 1, kind: 'normal' }], coins: [], enemies: [], hazards: [], goal: { x: -40, y: 0, z: 40 }, win: 'goal' };
    const P = GFEditor.fromSpec(spec), res = GFEditor.check(P), plat = P.objs.find(o => o.t === 'plat'), st = res.items[plat.id].st;
    const run = async (mode) => {
      gfTest.play(spec); await new Promise(r => setTimeout(r, 900)); const g = gfTest.game();
      g.debug('tp', 0, 0.01, 0); g.debug('aim', -Math.PI / 2); await new Promise(r => setTimeout(r, 300)); g.debug('tp', -2.5, 0.01, 0);
      const key = (k, t) => window.dispatchEvent(new KeyboardEvent(t, { key: k }));
      g.debug('keys', { w: true }); let phase = 0, best = null; const t0 = performance.now();
      while (performance.now() - t0 < 15000) { await new Promise(r => requestAnimationFrame(r)); g.debug('aim', -Math.PI / 2); const s = g.debug('pl');
        if (phase === 0 && s.p[0] >= 2.75) { key(' ', 'keydown'); key(' ', 'keyup'); phase = 1; }
        else if (phase === 1 && mode === 'double' && s.g === null && s.p[1] > 0.3 && s.v[1] < 0.5) { key(' ', 'keydown'); key(' ', 'keyup'); phase = 2; }
        if (window.__trace) window.__trace.push([+(performance.now()-t0).toFixed(0), s.p.map(v=>+v.toFixed(2)), s.v.map(v=>+v.toFixed(2)), s.g, phase]);
        if (phase >= 1 && s.g === 0) { best = s; break; }
        if (s.p[1] < -3) break; }
      g.debug('keys', { w: false }); return !!best; };
    return { st, single: await run('single'), double: await run('double') };
  }, c);
  const agree = r.st === 'green' ? r.single : r.st === 'yellow' ? (r.single || r.double) : !(r.single || r.double);
  rows.push(Object.assign({}, c, r, { agree })); console.log(JSON.stringify(rows[rows.length - 1]));
}
console.log('agree', rows.filter(r => r.agree).length + '/' + rows.length); await b.close();
