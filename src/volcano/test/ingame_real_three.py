# Run a GameForge checkout in headless Chrome with the REAL three.js r128 (local npm copy standing in for the CDN).
# usage: python3 ingame.py <repo dir> <out prefix> <mode: shots|lifecycle> [cams json]
import json, sys, os, math, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright
REPO, OUT, MODE = sys.argv[1], sys.argv[2], sys.argv[3]
THREE = '/home/claude/scratch/node_modules/three'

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
    if u.startswith('http://127.0.0.1'): return r.continue_()
    return r.abort()

out = {'console': [], 'pageerrors': []}
with sync_playwright() as p:
    br = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = br.new_context(viewport={'width': 1180, 'height': 820}); ctx.route('**/*', route)
    ctx.add_init_script("localStorage.setItem('gf-nm','Tester');")
    pg = ctx.new_page()
    pg.on('console', lambda m: out['console'].append(f'{m.type}: {m.text[:400]}') if m.type in ('error', 'warning') else None)
    pg.on('response', lambda r: out['console'].append(f'HTTP {r.status} {r.url}') if r.status>=400 else None)
    pg.on('requestfailed', lambda r: out['console'].append(f'FAILED {r.url}') if '127.0.0.1' in r.url or 'three' in r.url else None)
    pg.on('pageerror', lambda e: out['pageerrors'].append(str(e)[:400]))
    pg.goto(f'http://127.0.0.1:{port}/index.html', wait_until='load', timeout=90000); pg.wait_for_timeout(1500)
    D = lambda *a: pg.evaluate('a=>gfTest.game().debug(...a)', list(a))
    has_vol = lambda: pg.evaluate("()=>{try{return gfTest.game().debug('volcano')}catch(e){return null}}")
    def play(spec_js):
        pg.evaluate(f'()=>gfTest.play({spec_js})')
    def wait_vol(tmax=60000):
        t = 0
        while t < tmax:
            v = has_vol()
            if not v or v.get('st') != 'loading': return v
            pg.wait_for_timeout(500); t += 500
        return has_vol()
    spec = pg.evaluate('()=>Engine.normalize(Engine.demo())')
    out['style'] = spec.get('style'); out['landmark'] = spec.get('landmark')
    if MODE == 'shots':
        play('Engine.demo()'); pg.wait_for_timeout(3000); out['vol'] = wait_vol()
        pg.wait_for_timeout(2000)
        cams = json.loads(sys.argv[4])
        for c in cams:
            pos, look = c['pos'], c['look']; a = math.atan2(look[0] - pos[0], look[1] - pos[2])
            D('inv', 99)
            # hold Pip at the camera spot every frame (the old version has no platform there), camera behind him
            pg.evaluate("""(c)=>{const G=gfTest.game();window.__hold=true;const f=()=>{if(!window.__hold)return;G.debug('tp',c.p[0],c.p[1],c.p[2]);G.debug('face',c.a);G.debug('setcam',c.a+Math.PI,c.pitch);requestAnimationFrame(f);};f();}""",
                        {'p': pos, 'a': a, 'pitch': c['pitch']})
            pg.wait_for_timeout(c.get('settle', 3500))
            pg.locator('canvas').first.screenshot(path=f"{OUT}-{c['name']}.png")
            pg.evaluate("()=>{window.__hold=false}")
            out.setdefault('cams', []).append({'name': c['name'], 'cam': D('cam')})
    elif MODE == 'erupt':
        play('Engine.demo()'); pg.wait_for_timeout(3000); wait_vol(); out['erupt'] = []
        for _ in range(80):
            v = has_vol(); out['erupt'].append((v['t'], v['erupt']))
            if v['t'] > 33: break
            pg.wait_for_timeout(700)
    elif MODE == 'probe':
        play('Engine.demo()'); pg.wait_for_timeout(3000); wait_vol(); pg.wait_for_timeout(4000)
        out['probe'] = pg.evaluate("()=>gfTest.game().debug('volcano',null,'shaders')")
        out['probe_fx_later'] = []
        for _ in range(6):
            pg.wait_for_timeout(1500); out['probe_fx_later'].append(pg.evaluate("()=>gfTest.game().debug('volcano').out"))
    else:  # lifecycle: enter / restart / exit, twice
        grass = "{title:'Exit test',theme:{floor:'grass',sky:'#9fd3ff',ground:'#5aa04a',light:'day'},player:{},platforms:[{x:0,y:0,z:0,w:6,d:6}],goal:{x:0,y:0,z:-8},win:'goal'}"
        steps = []
        play(grass); pg.wait_for_timeout(2500); base = has_vol(); steps.append(('baseline (grass level)', base))
        for k in range(2):
            play('Engine.demo()'); pg.wait_for_timeout(2500); v = wait_vol(); pg.wait_for_timeout(1500); steps.append((f'enter Lava Leap #{k+1}', has_vol()))
            pg.wait_for_timeout(10000); steps.append((f'timer eruption #{k+1}', has_vol())); D('volcano', 1); pg.wait_for_timeout(1200); D('volcano', 0); steps.append((f'eruption 1->0 #{k+1}', has_vol()))
            play('Engine.demo()'); pg.wait_for_timeout(2500); v = wait_vol(); pg.wait_for_timeout(1500); steps.append((f'restart Lava Leap #{k+1}', has_vol()))
            play(grass); pg.wait_for_timeout(2500); steps.append((f'exit to grass #{k+1}', has_vol()))
        out['steps'] = steps
    br.close()
srv.shutdown()
json.dump(out, open(f'{OUT}.json', 'w'), indent=1)
print(json.dumps({k: out[k] for k in out if k not in ('console',)}, indent=None)[:8000])
print('console errors/warnings:', len(out['console'])); [print('  ', c[:300]) for c in out['console'][:15]]
