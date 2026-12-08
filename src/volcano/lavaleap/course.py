# Lava Leap v2 course: designed in world metres, checked against the engine-exact jump envelope.
# Volcano placed at (VX, VZ), ry = 0, so volcano-local = world - (VX, VZ); local y = world y + 4.11.
import os, math, json, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from envelope import reach
VX, VZ, OY = 4.0, -170.0, -4.11
COLS = ['#ffd23f', '#4dabff', '#ff6fae', '#47d16a']

def L(x, z): return (x + VX, z + VZ)          # volcano-local -> world

plats = []      # dict(x,y,z,w,d,h,kind,move,color,tag)
def P(x, y, z, w=3.6, d=3.6, kind='normal', move=None, tag=''):
    plats.append(dict(x=round(x, 2), y=round(y, 2), z=round(z, 2), w=w, d=d, h=1, kind=kind, move=move, color=COLS[len(plats) % 4], tag=tag))

# ---- Part A: over the open lava. Waypoints (world xz) with target heights; spacing per section.
#  easy start: big 4.2 m platforms, ~0.9-1.2 m gaps, rises <= 0.4
way = [(0, -7, 0.3), (-4, -26, 1.2), (-18, -40, 2.6), (-28, -56, 3.6), (-20, -71, 4.4), (-4, -79, 4.2),
       (12, -89, 3.0), (20, -104, 1.6), (12, -118, 0.2), (5, -121, -0.8)]
def gap_target(i):
    if i < 7: return 1.0 + 0.1 * (i % 3)                 # easy start: ~1 m gaps, rises <= 0.4
    if i == 13: return 2.0                               # the bounce pad: a wide pad you can't overshoot
    return [1.6, 2.0, 2.4, 1.8, 2.2][i % 5]               # then 1.6-2.4 m
def along(way, s_):
    for k in range(len(way) - 1):
        (x0, z0, y0), (x1, z1, y1) = way[k], way[k + 1]; segL = math.dist((x0, z0), (x1, z1))
        if s_ <= segL: f = s_ / segL; return (x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, z0 + (z1 - z0) * f)
        s_ -= segL
    return None
def aabbgap(x0, z0, w0, x1, z1, w1):
    return math.hypot(max(0, abs(x0 - x1) - (w0 + w1) / 2), max(0, abs(z0 - z1) - (w0 + w1) / 2))
A = []; s_ = 0; prev = (0, 0, 6.0)
for i in range(80):
    w = 4.2 if i < 7 else 4.6 if i == 13 else 3.6; tg = gap_target(i); lo, hi = s_ + 0.5, s_ + 12
    if along(way, lo) is None: break
    for _ in range(40):
        mid = (lo + hi) / 2; q = along(way, mid)
        if q is None or aabbgap(prev[0], prev[1], prev[2], q[0], q[2], w) > tg: hi = mid
        else: lo = mid
    q = along(way, lo)
    if q is None: break
    A.append(q); s_ = lo; prev = (q[0], q[2], w)
for i, (x, y, z) in enumerate(A):
    w = 4.2 if i < 7 else 4.6 if i == 13 else 3.6
    kind = 'bounce' if i == 13 else 'crumble' if i in (20, 21) else 'normal'
    mv = {'axis': 'x', 'dist': 2.0, 'speed': 0.9} if i in (10, 17, 23) else None
    if i == 14: y = A[13][1] + 3.0          # the bounce pad launches up a 3 m step
    P(x, y, z, w, w, kind, mv, 'A%d' % i)

# ---- Part B: across the volcano's lake on stones (local z from +44 to the front of rooted platform 1)
lake = [(-3.0, 44.0), (-7.5, 39.5), (-10.0, 34.0), (-7.5, 28.5), (-9.5, 23.5)]
for i, (lx, lz) in enumerate(lake):
    x, z = L(lx, lz); P(x, -2.1 + (0.2 if i % 2 else 0), z, 3.8, 3.8, 'normal', None, 'B%d' % i)

# ---- Part C: rooted platforms P1..P4 (volcano rock) and Captain Clank's ledge on the crater rim.
rooted = {'P1': (2.8, -5.3, 15.6), 'shelf': (3.35, -1.0, 17.2), 'P2': (5.0, 3.6, 13.0), 'P3': (7.5, 8.2, 6.2), 'P4': (10.0, 7.0, 0.35)}
ARENA = dict(lx=8.0, lz=-6.6, w=8.4, d=7.2, top=12.4)
ax, az = L(ARENA['lx'], ARENA['lz'])
P(ax, ARENA['top'] + OY, az, ARENA['w'], ARENA['d'], 'normal', None, 'ARENA')
plats[-1]['h'] = 7.6; plats[-1]['color'] = '#c58cff'

# stand-ins for the rooted platforms if Volcano V2 doesn't load (hidden once it attaches): boxes at the same tops
stand = [('P1', -5.0, 15.8, 4.2, 4.6), ('shelf', -1.4, 17.4, 3.0, 3.0), ('P2', 3.8, 13.0, 4.0, 4.6), ('P3', 7.8, 6.4, 4.0, 4.0), ('P4', 7.0, 0.4, 4.4, 3.8)]
standins = []
for tag, lx, lz, w, d in stand:
    x, z = L(lx, lz); standins.append(dict(x=round(x, 2), y=round(rooted[tag][0] + OY, 2), z=round(z, 2), w=w, d=d, h=1.2, kind='normal', move=None, color='#8a6a5a', tag='S' + tag, stand=True))

# ---- length: centre polyline (same metric as the old course: start -> every platform -> boss arena)
route = [(0, 0, 0)] + [(p['x'], p['y'], p['z']) for p in plats if p['tag'][0] in 'AB' and p['tag'][1:].isdigit()] + \
        [(L(r[1], r[2])[0], r[0] + OY, L(r[1], r[2])[1]) for r in rooted.values()] + [(ax, ARENA['top'] + OY, az)]
length = sum(math.dist((a[0], a[2]), (b[0], b[2])) for a, b in zip(route, route[1:]))

# ---- jump table for the box-to-box jumps (rock jumps are checked in the browser)
def boxgap(a, b, extra=0):
    dx = max(0, abs(a['x'] - b['x']) - (a['w'] + b['w']) / 2 + (extra if (a.get('move') or b.get('move')) and (a.get('move') or b.get('move'))['axis'] == 'x' else 0))
    dz = max(0, abs(a['z'] - b['z']) - (a['d'] + b['d']) / 2 + (extra if (a.get('move') or b.get('move')) and (a.get('move') or b.get('move'))['axis'] == 'z' else 0))
    return math.hypot(dx, dz)
start = dict(x=0, y=0, z=0, w=6, d=6, move=None, kind='normal', tag='start')
seq = [start] + [p for p in plats if p['tag'][0] in 'AB' and p['tag'][1:].isdigit()]
rows = []
for a, b in zip(seq, seq[1:]):
    mv = (a.get('move') or b.get('move')); ex = mv['dist'] if mv else 0
    g = boxgap(a, b, ex); rise = b['y'] - a['y']
    if a['kind'] == 'bounce':
        r = 11.0; how = 'bounce'
    else:
        r = reach(rise); how = 'single'
        if r is None: r = 0
    need = g + 0.8
    rows.append(dict(a=a['tag'], b=b['tag'], gap=round(g, 2), rise=round(rise, 2), reach=round(r, 2), margin=round(r - need, 2), how=how, mover=bool(mv)))
if __name__ == '__main__':
    ia=[i for i,p in enumerate(route)];print('part lengths: A',round(sum(math.dist((a[0],a[2]),(b[0],b[2])) for a,b in zip(route[:len(A)+1],route[1:len(A)+1])),1))
    print(f"platforms {len(plats)} (+{len(standins)} stand-ins), route length {length:.1f} m")
    for r in rows: print(f"{r['a']:>6} -> {r['b']:<6} gap {r['gap']:5.2f}  rise {r['rise']:5.2f}  reach {r['reach']:5.2f}  margin {r['margin']:5.2f}  {r['how']}{' (mover, worst case)' if r['mover'] else ''}")
    print('min margin', min(r['margin'] for r in rows), ' first 7 jumps min', min(r['margin'] for r in rows[:7]))
    json.dump(dict(plats=plats, standins=standins, rows=rows, length=length, volcano=dict(x=VX, z=VZ, ry=0), arena=[ax, ARENA['top'] + OY, az]), open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'course.json'), 'w'), indent=1)
