// Gameplay Zones in the real engine: free 3D -> side-scrolling 2.5D (depth locked, side camera) -> curved 2.5D along a
// path (stays in the corridor, camera turns with it) -> 3D boss arena (free again) and back the other way.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, existsSync } from 'node:fs'; import { join } from 'node:path';
const res = []; const ok = (n, c, i) => { res.push(c); console.log(c ? 'PASS' : 'FAIL', n, i ?? ''); };
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }); const ctx = await b.newContext({ viewport: { width: 320, height: 240 } });
await ctx.addInitScript(() => { localStorage.setItem('gf-nm', 'Bot'); });
await ctx.route('**/*', r => { const u = new URL(r.request().url()); let f = null; if (u.host === 'gf.test') f = join('/home/claude/gameforge', u.pathname === '/' ? '/index.html' : u.pathname); else if (u.pathname.endsWith('/r128/three.min.js')) f = '/tmp/three128/build/three.min.js'; else if (u.pathname.startsWith('/npm/three@0.128.0/')) f = join('/tmp/three128', u.pathname.replace('/npm/three@0.128.0/', '')); return f && existsSync(f) ? r.fulfill({ body: readFileSync(f), contentType: f.endsWith('.js') ? 'text/javascript' : 'text/html' }) : r.fulfill({ status: 404 }); });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 300)); }); await p.goto('http://gf.test/'); await p.waitForTimeout(1000);
await p.evaluate(() => { gfTest.play({ title: 'zones', theme: { sky: '#88aaff', ground: '#444', floor: 'lava', light: 'day', decor: 'none' }, style: 'cartoon', camera: 'third',
  platforms: [{ x: 20, y: 0, z: 0, w: 40, d: 8, h: 1 }, { x: 50, y: 0, z: 0, w: 20, d: 8, h: 1 }, { x: 64, y: 0, z: 10, w: 20, d: 30, h: 1 }, { x: 80, y: 0, z: 30, w: 16, d: 16, h: 1 }], coins: [], enemies: [], hazards: [], goal: { x: -50, y: 0, z: 50 }, win: 'goal',
  paths: [{ id: 'p1', pts: [[50, 0, 0], [62, 0, 2], [70, 0, 12], [74, 0, 22]], w: 2 }],
  gz: [{ id: 'side', name: 'Lava tunnel', mode: 'side', b: [18, -3, -6, 48, 10, 6], axis: 'x', plane: 0, cam: { dist: 12, h: 2 }, tr: { type: 'smooth', dur: 0.6 } },
       { id: 'curve', name: 'Crystal path', mode: 'curve', path: 'p1', b: [48, -3, -6, 76, 10, 24], cam: { dist: 11, h: 2 }, tr: { type: 'smooth', dur: 0.6 } },
       { id: 'boss', name: 'Arena', mode: 'boss', b: [72, -3, 22, 88, 12, 38] }] }); });
await p.waitForTimeout(1200);
const st = () => p.evaluate(() => { const g = gfTest.game(); return { pl: g.debug('pl'), z: g.debug('zone') }; });
const key = (k, down) => p.evaluate(([k, down]) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key: k })), [k, down]);
// free 3D at the start
await p.evaluate(() => { const g = gfTest.game(); g.debug('tp', 4, 0.01, 0); g.debug('aim', -Math.PI / 2); });
await p.waitForTimeout(400); let s = await st();
ok('starts in free 3D (no zone)', s.z.cur === null, JSON.stringify(s));
// walk forward (camera-forward = +x) into the side-scrolling tunnel: keeps moving thanks to the carry-over push
await p.evaluate(() => gfTest.game().debug('keys', { w: true }));
for (let i = 0; i < 80; i++) { await p.waitForTimeout(100); await p.evaluate(() => { const g = gfTest.game(); if (!g.debug('zone').cur) g.debug('aim', -Math.PI / 2); }); s = await st(); if (s.pl.p[0] > 24) break; }
await p.evaluate(() => gfTest.game().debug('keys', { w: false }));
ok('walking into the tunnel switches to side-scrolling 2.5D', s.z.cur && s.z.cur.mode === 'side', JSON.stringify({ z: s.z.cur, x: s.pl.p[0] }));
// in 2.5D: right moves +x, depth stays on the plane even when pushing "up" too, camera sits to the side
await p.evaluate(() => { gfTest.game().debug('tp', 26, 0.01, 2.5); gfTest.game().debug('keys', { w: true }); }); await p.waitForTimeout(300);
await p.evaluate(() => gfTest.game().debug('keys', { arrowright: true }));
for (let i = 0; i < 30; i++) { await p.waitForTimeout(100); } s = await st();
await p.evaluate(() => gfTest.game().debug('keys', { arrowright: false }));
ok('2.5D: right moves along the tunnel and depth is locked to the plane', s.pl.p[0] > 30 && Math.abs(s.pl.p[2]) < 0.3, JSON.stringify(s.pl.p.map(v => +v.toFixed(2))));
ok('2.5D camera looks from the side', Math.abs(s.z.cam[2] - s.pl.p[2]) > 9 && Math.abs(s.z.cam[0] - s.pl.p[0]) < 4, JSON.stringify(s.z.cam.map(v => +v.toFixed(1))));
// hysteresis: standing right on the edge doesn't flip back and forth
const flips = await p.evaluate(async () => { const g = gfTest.game(); let n = 0, last = null; for (let i = 0; i < 30; i++) { g.debug('pos', 18 - (i % 2) * 0.3, 0.01, 0); await new Promise(r => setTimeout(r, 60)); const c = g.debug('zone').cur; const id = c && c.id; if (last !== null && id !== last) n++; last = id; } return n; });
ok('no flicker at the zone edge', flips <= 1, flips);
// curved path: right follows the curve, stays inside the corridor, camera turns with it
await p.evaluate(() => { const g = gfTest.game(); g.debug('reset'); g.debug('tp', 52, 0.01, 0); }); await p.waitForTimeout(700); console.log('AT52', JSON.stringify(await st()));
await p.evaluate(() => gfTest.game().debug('keys', { arrowright: true }));
let mid = null; for (let i = 0; i < 60; i++) { await p.waitForTimeout(100); s = await st(); if (!mid && s.pl.p[0] > 66) mid = s; if (s.z.cur && s.z.cur.mode === 'boss') break; }
await p.evaluate(() => gfTest.game().debug('keys', { arrowright: false }));
ok('curved 2.5D follows the path (turns toward +z)', mid && mid.z.cur && mid.z.cur.mode === 'curve' && mid.pl.p[2] > 3, JSON.stringify(mid && mid.pl.p.map(v => +v.toFixed(1))));
ok('...and reaches the 3D boss arena at the end of the path', s.z.cur && s.z.cur.mode === 'boss', JSON.stringify({ z: s.z.cur, p: s.pl.p.map(v => +v.toFixed(1)) }));
// boss arena is free 3D: forward moves freely in depth
await p.evaluate(() => { const g = gfTest.game(); g.debug('tp', 80, 0.01, 32); g.debug('aim', 0); g.debug('keys', { w: true }); }); await p.waitForTimeout(900);
s = await st(); await p.evaluate(() => gfTest.game().debug('keys', { w: false }));
ok('boss arena moves in full 3D again (forward changes depth)', s.z.cur && s.z.cur.mode === 'boss' && s.pl.p[2] < 31, JSON.stringify(s.pl.p.map(v => +v.toFixed(1))));
// reverse: back along the curve and into the tunnel, then out to free 3D
await p.evaluate(() => { const g = gfTest.game(); g.debug('reset'); g.debug('tp', 70, 0.01, 12); }); await p.waitForTimeout(600);
await p.evaluate(() => gfTest.game().debug('keys', { arrowleft: true }));
let seen = new Set(); for (let i = 0; i < 160; i++) { await p.waitForTimeout(100); s = await st(); seen.add(s.z.cur ? s.z.cur.mode : 'free'); if (s.pl.p[0] < 16) break; }
await p.evaluate(() => gfTest.game().debug('keys', { arrowleft: false }));
ok('reverse trip works: curve -> side -> free 3D', seen.has('curve') && seen.has('side') && seen.has('free') && s.pl.p[0] < 18, [...seen].join(',') + ' x=' + s.pl.p[0].toFixed(1));
ok('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
console.log(res.filter(Boolean).length + '/' + res.length + ' passed'); await b.close();
