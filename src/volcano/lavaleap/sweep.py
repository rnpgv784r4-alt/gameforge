# Every jump on the new Lava Leap at three take-off points, in the real engine (1/60 s steps).
#   early: jump with the centre 1.0 m before A's edge; nominal: 0.4 m before; late: 0.3 m PAST the edge (coyote)
import os, json, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from legs import legs, page
REPO = sys.argv[1]; OUT = sys.argv[2]; BLOCK = sys.argv[3] if len(sys.argv) > 3 else None
res = []
with page(REPO, block=BLOCK, size=(480, 360)) as pg:
    pg.add_script_tag(path=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bot.js'))
    pg.evaluate('()=>gfTest.play(Engine.demo())'); vol = pg.wait_vol(); pg.wait_for_timeout(500)
    pg.D('hold', True); pg.D('inv', 1e6)
    print('volcano', vol['st'], 'colliders', vol.get('ter'))
    for a, b, o in legs():
        row = dict(a=a['name'], b=b['name'], walk=o['walk'], mover=bool(o['mover']))
        for nm, before in (('early', 1.0), ('nominal', 0.4), ('late', -0.3)):
            if o['walk'] and nm != 'nominal': continue
            if a.get('bounce'): continue_from = None
            pg.evaluate('([A,B])=>botRunup(A,B,1.6,true)', [a, b])
            r = pg.evaluate('([A,B,o])=>botLeg(A,B,o)', [a, b, dict(before=before, mover=o['mover'], walk=o['walk'], bounce=o['bounce'])])
            row[nm] = r['ok']; row['gap'] = round(r.get('gap', -1), 2)
            if not r['ok']: row[nm + '_why'] = r.get('why') or ('landed at %s on %s' % (r.get('at'), r.get('g')))
        res.append(row)
        flag = '' if all(row.get(k, True) for k in ('early', 'nominal', 'late')) else '   <-- ' + '; '.join(f"{k}: {row.get(k + '_why')}" for k in ('early', 'nominal', 'late') if row.get(k) is False)
        print(f"{row['a']:>6} -> {row['b']:<6} gap {row['gap']:5.2f}  early {row.get('early', '-')!s:5} nominal {row['nominal']!s:5} late {row.get('late', '-')!s:5}{' walk' if o['walk'] else ''}{' mover' if o['mover'] else ''}{flag}")
    print('page errors:', [e for e in pg.errs if 'Failed to load resource' not in e][:5])
json.dump(res, open(OUT, 'w'), indent=1)
bad = [r for r in res if not all(r.get(k, True) for k in ('early', 'nominal', 'late'))]
print(f"\n{len(res)} jumps, {len(res) - len(bad)} clear at all take-off points, {len(bad)} with a failure")
