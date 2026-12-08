# Lava Leap course legs for the bot (new course, from course.json) and the jump-window sweep.
import os, json, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import page
C = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'course.json')))
VX, VZ, OY = C['volcano']['x'], C['volcano']['z'], -4.11
ROOT = {  # local top rectangles (the shelf: a 1.8 m patch of the rock saddle between P1 and P2)
    'P1': (2.8, [(-6.45, 12.38), (-2.47, 13.74), (-4.22, 18.85), (-8.19, 17.49)]),
    'shelf': (3.4, [(-3.0, 16.9), (-1.0, 16.9), (-1.0, 18.3), (-3.0, 18.3)]),
    'P2': (5.0, [(0.87, 10.97), (4.91, 9.84), (6.36, 15.05), (2.31, 16.17)]),
    'P3': (7.5, [(4.78, 6.27), (7.32, 2.93), (11.62, 6.2), (9.08, 9.54)]),
    'P4': (10.0, [(4.19, 2.31), (4.4, -1.88), (9.79, -1.61), (9.58, 2.58)]),
}
RUNUP = {'P4': (8.2, 1.2)}   # the open (east) part of P4: the crater rim rock covers its west end
def rock(nm):
    y, pts = ROOT[nm]; r = dict(kind='poly', y=round(y + OY, 3), pts=[[x + VX, z + VZ] for x, z in pts], name=nm)
    if nm in RUNUP: r['runup'] = [RUNUP[nm][0] + VX, RUNUP[nm][1] + VZ]
    return r
idx = {p['tag']: i for i, p in enumerate(C['plats'])}
START = dict(kind='poly', y=0, pts=[[-3, -3], [3, -3], [3, 3], [-3, 3]], name='start')
def box(tag): p = C['plats'][idx[tag]]; return dict(kind='box', i=idx[tag], name=tag, mover=bool(p.get('move')), bounce=p['kind'] == 'bounce', crumble=p['kind'] == 'crumble')
ROUTE = [START] + [box(p['tag']) for p in C['plats'] if p['tag'][0] in 'AB' and p['tag'][1:].isdigit()] + \
        [rock('P1'), rock('shelf'), rock('P2'), rock('P3'), rock('P4'), box('ARENA')]
WALK = {('P1', 'shelf')}
def legs(route=ROUTE):
    for a, b in zip(route, route[1:]):
        yield a, b, dict(mover=a.get('mover') or b.get('mover'), walk=(a['name'], b['name']) in WALK, bounce=b.get('bounce', False))
