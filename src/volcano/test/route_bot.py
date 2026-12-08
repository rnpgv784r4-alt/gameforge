# Play the Volcano V2 lake route in the real game (real three r128 in headless Chrome) with keyboard input only:
# hold W toward the next target, press Space at the edge (and again at the apex for a double jump when asked).
import json, sys, math, os, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright
REPO = sys.argv[1]; OUT = sys.argv[2]
THREE = '/home/claude/scratch/node_modules/three'
C = json.load(open(os.path.join(REPO, 'models/volcano-v2.colliders.json')))
VX, VZ, VY = 7.0, -27.0, -4 - 0.19 + 0.08
plat = {f'P{k}': {'poly': [[VX + x, VZ + z] for x, z in v['quad']], 'top': VY + v['y']} for k, v in C['platforms'].items()}
OPEN = {'P1': [0.67, -10.17], 'P2': [9.46, -15.81], 'P3': [14.06, -21.07], 'P4': [13.4, -26.34]}   # middle of each deck's open part
plat['pad'] = {'poly': [[-3, -3], [3, -3], [3, 3], [-3, 3]], 'top': 0.0}
p5 = [21.3, 4.4, -24.7]; plat['p5'] = {'poly': [[p5[0]-1.8, p5[2]-1.8], [p5[0]+1.8, p5[2]-1.8], [p5[0]+1.8, p5[2]+1.8], [p5[0]-1.8, p5[2]+1.8]], 'top': p5[1]}
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = socketserver.TCPServer(('127.0.0.1', 0), functools.partial(Q, directory=REPO)); port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
def route(r):
    u = r.request.url
    if 'three' in u and 'three.min.js' in u: return r.fulfill(path=f'{THREE}/build/three.min.js', content_type='text/javascript')
    if '/examples/js/' in u and 'three' in u:
        f = f'{THREE}/examples/js/' + u.split('/examples/js/')[1].split('?')[0]
        return r.fulfill(path=f, content_type='text/javascript') if os.path.exists(f) else r.fulfill(status=404, body='')
    return r.continue_() if u.startswith('http://127.0.0.1') else r.abort()

BOT = r"""
async ({from, to, mode, start, maxT}) => {
  const G = gfTest.game(), D = (...a) => G.debug(...a);
  const key = (k, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', {key: k}));
  const inPoly = (P, x, z, pad) => { // point in convex polygon, grown by pad
    let cx = 0, cz = 0; for (const p of P) { cx += p[0] / P.length; cz += p[1] / P.length; }
    const g = P.map(p => { const dx = p[0] - cx, dz = p[1] - cz, l = Math.hypot(dx, dz) || 1; return [p[0] + dx / l * pad, p[1] + dz / l * pad]; });
    let s = 0; for (let i = 0; i < g.length; i++) { const a = g[i], b = g[(i + 1) % g.length], c = (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]); if (c > 0) s |= 1; else if (c < 0) s |= 2; } return s !== 3; };
  const cen = P => P.reduce((a, p) => [a[0] + p[0] / P.length, a[1] + p[1] / P.length], [0, 0]);
  const tc = to.open || cen(to.poly);
  D('inv', 99); D('tp', start[0], start[1] + 0.05, start[2]);
  const frame = () => new Promise(r => requestAnimationFrame(r));
  for (let i = 0; i < 20; i++) await frame();
  let wasGrounded = true, jumps = 0, dj = 0, lastY = null, rising = false, t0 = performance.now(), log = [], stuck = 0, lastXZ = null, onTo = 0, minY = 1e9, groundedFrames = 0;
  key('w', true);
  while (performance.now() - t0 < maxT) {
    const s = D('volpl'); const [x, y, z, gy, gv, aj, md] = s; minY = Math.min(minY, y);
    const dx = tc[0] - x, dz = tc[1] - z; D('setcam', Math.atan2(-dx, -dz), 0.35); D('face', Math.atan2(dx, dz));
    const grounded = gy !== null && Math.abs(gy - y) < 0.02;
    const onTarget = grounded && inPoly(to.poly, x, z, 0.0) && Math.abs(y - to.top) < 0.05;
    if (grounded && !wasGrounded) log.push(['land', +x.toFixed(2), +y.toFixed(2), +z.toFixed(2), onTarget ? 'TARGET' : gv ? 'volcano rock/platform' : 'other']);
    wasGrounded = grounded;
    if (onTarget) { key('w', false); if (++onTo > 6) return {ok: true, jumps, dj, log, minY}; lastY = y; await frame(); continue; } else onTo = 0;
    if (grounded) { groundedFrames++;
      const onFrom = inPoly(from.poly, x, z, 0.0) && Math.abs(y - from.top) < 0.05;
      // edge distance: step a little ahead along the heading; jump when the next 0.5 m leaves the ground we are on
      const l = Math.hypot(dx, dz) || 1, ax = x + dx / l * 0.55, az = z + dz / l * 0.55;
      const leaving = onFrom ? !inPoly(from.poly, ax, az, 0.0) : false;
      const moved = lastXZ ? Math.hypot(x - lastXZ[0], z - lastXZ[1]) : 1; stuck = moved < 0.01 ? stuck + 1 : 0;
      if ((leaving || stuck > 4 || (!onFrom && groundedFrames > 3)) && jumps < 6 && groundedFrames > 2) { key(' ', true); await frame(); key(' ', false); jumps++; groundedFrames = 0; log.push(['jump', +x.toFixed(2), +y.toFixed(2), +z.toFixed(2), gv ? 'rock/volcano' : 'other']); rising = true; }
    } else groundedFrames = 0;
    if (!grounded && rising && lastY !== null && y < lastY) { rising = false;
      if (mode === 'double' || (mode === 'auto' && y < to.top + 0.2)) { if (aj < 1) { key(' ', true); await frame(); key(' ', false); dj++; log.push(['double', +x.toFixed(2), +y.toFixed(2), +z.toFixed(2)]); } } }
    if (y < -3.0 || md !== 'play') { key('w', false); return {ok: false, why: y < -3 ? 'fell into the lava' : 'mode ' + md, jumps, dj, log, minY}; }
    lastY = y; lastXZ = [x, z]; await frame();
  }
  key('w', false); return {ok: false, why: 'timeout', jumps, dj, log, minY, at: D('volpl')};
}
"""
def start_on(name, toward, back=2.2):
    P = plat[name]['poly']; cx, cz = OPEN.get(name, [sum(p[0] for p in P) / len(P), sum(p[1] for p in P) / len(P)])
    T = plat[toward]['poly']; tx = sum(p[0] for p in T) / len(T); tz = sum(p[1] for p in T) / len(T)
    l = math.hypot(tx - cx, tz - cz); ux, uz = (tx - cx) / l, (tz - cz) / l
    # start back from the middle, away from the target, so there is a run-up
    return [cx - ux * 0.5, plat[name]['top'], cz - uz * 0.5]
for k_, v_ in OPEN.items(): plat[k_]['open'] = v_
hops = [('pad', 'P1'), ('P1', 'P2'), ('P2', 'P3'), ('P3', 'P4'), ('P4', 'p5')]
res = {'hops': [], 'chain': None}
with sync_playwright() as p:
    br = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = br.new_context(viewport={'width': 900, 'height': 640}); ctx.route('**/*', route); ctx.add_init_script("localStorage.setItem('gf-nm','Tester');")
    pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
    pg.goto(f'http://127.0.0.1:{port}/index.html', wait_until='load', timeout=90000); pg.wait_for_timeout(1200)
    pg.evaluate('()=>gfTest.play(Engine.demo())')
    for _ in range(120):
        st = pg.evaluate("()=>gfTest.game().debug('volcano')")
        if st and st['st'] != 'loading': break
        pg.wait_for_timeout(500)
    res['volcano'] = {k: st.get(k) for k in ('st', 'boxes', 'stand', 'spot', 'fog', 'out')}
    pg.wait_for_timeout(1000)
    for a, b in hops:
        for mode in ('single', 'double'):
            r = pg.evaluate(BOT, {'from': plat[a], 'to': plat[b], 'mode': mode, 'start': start_on(a, b), 'maxT': 25000})
            r['hop'] = f'{a}->{b}'; r['mode'] = mode; res['hops'].append(r)
            print(r['hop'], mode, 'OK' if r['ok'] else 'FAIL ' + r.get('why', ''), 'jumps', r['jumps'], 'doubles', r['dj'], [l for l in r['log'] if l[0]!='jump']); sys.stdout.flush()
    # one continuous run from the spawn point to p5, playing like a careful kid (double jump only when short)
    pg.evaluate('()=>gfTest.play(Engine.demo())'); pg.wait_for_timeout(2500)
    for _ in range(120):
        st = pg.evaluate("()=>gfTest.game().debug('volcano')")
        if st and st['st'] != 'loading': break
        pg.wait_for_timeout(500)
    chain, pos = [], None
    seq = ['pad', 'P1', 'P2', 'P3', 'P4', 'p5']
    for a, b in zip(seq[:-1], seq[1:]):
        s0 = pg.evaluate("()=>gfTest.game().debug('volpl')")
        r = pg.evaluate(BOT.replace("D('tp', start[0], start[1] + 0.05, start[2]);", "if (start) D('tp', start[0], start[1] + 0.05, start[2]);"),
                        {'from': plat[a], 'to': plat[b], 'mode': 'auto', 'start': [0, 0, 0] if a == 'pad' else None, 'maxT': 30000})
        chain.append({'hop': f'{a}->{b}', **r}); print('chain', a, '->', b, 'OK' if r['ok'] else 'FAIL ' + r.get('why', ''), 'jumps', r['jumps'], 'doubles', r['dj'], [l for l in r['log'] if l[0]=='land']); sys.stdout.flush()
        if not r['ok']: break
    res['chain'] = chain; res['errors'] = errs
    br.close()
srv.shutdown()
json.dump(res, open(OUT, 'w'), indent=1)
print('volcano', res['volcano']); print('page errors', errs[:3])
