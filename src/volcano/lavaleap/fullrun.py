# One continuous run of the whole course in the real engine (1/60 s steps): spawn -> every platform -> Captain Clank.
# Enemies and hazards are live; the bot is invulnerable (it doesn't dodge) and never teleports.
import os, json, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from legs import legs, page, ROUTE
REPO, OUT = sys.argv[1], sys.argv[2]; SPEC = sys.argv[3] if len(sys.argv) > 3 else 'Engine.demo()'
route = json.load(open(sys.argv[4])) if len(sys.argv) > 4 else ROUTE
BLOCK = sys.argv[5] if len(sys.argv) > 5 else None
with page(REPO, block=BLOCK, size=(480, 360)) as pg:
    pg.add_script_tag(path=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bot.js')); [pg.add_script_tag(path=p) for p in [os.environ.get('OLD_DEMO_JS', '')] if p]
    pg.evaluate(f'()=>gfTest.play({SPEC})'); vol = pg.wait_vol(); pg.wait_for_timeout(300)
    pg.D('hold', True); pg.D('inv', 1e6); pg.D('sim', 30)
    t0 = pg.D('pl')['runT']; out = []; ok = True
    for a, b, o in zip(route, route[1:], [None] * 999):
        o = dict(mover=a.get('mover') or b.get('mover'), walk=(a['name'], b['name']) == ('P1', 'shelf'), bounce=b.get('bounce', False))
        if not a.get('bounce') and not a.get('crumble'): pg.evaluate('([A,B])=>botRunup(A,B,1.6,false)', [a, b])
        r = pg.evaluate('([A,B,o])=>botLeg(A,B,o)', [a, b, dict(before=0.4, quick=bool(b.get('crumble')), autoDbl=True, **o)])
        st = pg.D('pl'); out.append(dict(a=a['name'], b=b['name'], ok=r['ok'], t=round(st['runT'] - t0, 2), why=r.get('why'), gap=round(r.get('gap', 0), 2), dbl=any('dj' in x for x in r.get('log', []))))
        print(f"{a['name']:>6} -> {b['name']:<6} {'ok' if r['ok'] else 'FAIL ' + str(r.get('why')) + ' at ' + str([round(v, 2) for v in r.get('at', [])])}  t={st['runT'] - t0:6.1f}s")
        if not r['ok'] and not b.get('bounce'): ok = False; break
    boss = None
    if ok:   # Captain Clank: face him and blast
        pg.evaluate("()=>gfTest.game().debug('keys',{w:false})")
        for k in range(120):
            st = pg.D('pl'); b = st['boss']
            if not b or not b['alive']: break
            pg.D('aim', __import__('math').atan2(-(b['p'][0] - st['p'][0]), -(b['p'][2] - st['p'][2])), 0.25)
            pg.D('keys', {'f': True}); pg.D('sim', 15); pg.D('keys', {'f': False}); pg.D('sim', 3)
        st = pg.D('pl'); boss = st['boss']
        print('Captain Clank:', boss, ' mode', st['mode'], ' total game time', round(st['runT'] - t0, 1), 's, coins', st['coins'])
    res = dict(legs=out, finished=ok and (not boss or not boss['alive']), time=round(pg.D('pl')['runT'] - t0, 1), volcano=vol['st'], errors=[e for e in pg.errs if 'Failed to load' not in e][:5])
    json.dump(res, open(OUT, 'w'), indent=1); print('finished', res['finished'], 'time', res['time'], 'errors', res['errors'])
