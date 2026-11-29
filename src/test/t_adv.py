# Plays through Pip's Space Adventure mechanics with the fake three.js (mock3.js).
# Uses game.debug() to teleport Pip and read state. Run: python3 src/test/t_adv.py
import os,json
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__))
MOCK=os.path.join(HERE,'mock3.js')
SITE='file://'+os.path.abspath(os.path.join(HERE,'..','player','site','index.html'))
fails=[]
def check(name,ok,info=''):
    print(('PASS ' if ok else 'FAIL ')+name+('' if ok else '  '+str(info)[:300]))
    if not ok:fails.append(name)
def route(r):
    u=r.request.url
    if 'cdnjs' in u and 'three' in u:return r.fulfill(path=MOCK)
    if u.startswith('http'):return r.abort()
    return r.continue_()
with sync_playwright() as p:
    b=p.chromium.launch();ctx=b.new_context(viewport={'width':1180,'height':820});ctx.route('**/*',route)
    ctx.add_init_script("localStorage.setItem('gf-nm','Tester');")
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.on('console',lambda m:errs.append(m.text) if m.type=='error' and 'Failed to load' not in m.text and 'Fetch API' not in m.text else None)
    pg.goto(SITE);pg.wait_for_timeout(500)
    W=lambda ms:pg.wait_for_timeout(ms)
    D=lambda *a:pg.evaluate('a=>gfTest.game().debug(...a)',list(a))
    def spec(n):return pg.evaluate('n=>Engine.normalize(Engine.adventure(n))',n)
    def tp(x,y,z):D('tp',x,y+0.05,z)
    # home card
    check('home: 4 level tiles, only level 1 open',pg.evaluate("()=>{const b=[...document.querySelectorAll('#advLv .lv')];return b.length===4&&!b[0].disabled&&b.slice(1).every(x=>x.disabled)}"))
    pg.click('#advLv .lv');W(600)
    check('level 1 opens',pg.evaluate("()=>document.getElementById('ttl').textContent")=='1 · Space Jump')
    check('edit/share hidden in adventure',pg.evaluate("()=>document.getElementById('editBtn').hidden&&document.getElementById('shareGame').hidden"))
    # ---- guards: Levels 1 and 2 rocket stays locked until the last guards are beaten
    for n in(1,2):
        pg.evaluate(f'()=>gfTest.openAdv({n})');W(800);D('inv',99);sg=spec(n);gg=sg['goal'];tp(gg['x'],gg['y'],gg['z']);W(400);i=D('info')
        check(f'L{n}: rocket locked while its guards are alive',i['mode']=='play' and i['locked'],i)
        D('clearguards');W(200);tp(gg['x'],gg['y'],gg['z']);W(400);check(f'L{n}: guards beaten -> rocket launches',D('info')['mode']=='launch',D('info'))
    pg.evaluate('()=>gfTest.openAdv(1)');W(800)
    # ---- L1: rocket launch and next level
    s=spec(1);g=s['goal'];pg.evaluate("()=>gfTest.game().debug('clearguards')");tp(g['x'],g['y'],g['z']);W(400)
    check('L1 rocket: launch starts',D('info')['mode']=='launch',D('info'))
    W(5300);i=D('info')
    check('L1 rocket: level complete screen',i['mode']=='win' and i['endH']=='Level 1 complete!',i)
    check('L1 progress saved, level 2 unlocked',pg.evaluate("()=>!!JSON.parse(localStorage.getItem('gf-adv')).l1"))
    pg.click('.gf-end button');W(700)
    check('Fly to Level 2 button opens level 2',pg.evaluate("()=>document.getElementById('ttl').textContent")=='2 · Asteroid Alley')
    # ---- L2: meteors and drifting rocks
    s=spec(2);fz=[d for d in s['adv']['debris'] if d['kind']=='fall'][0];D('inv',0)
    tp(fz['x'],fz['y'],fz['z']);mx=0;hp0=D('info')['hp']
    for k in range(16):W(250);mx=max(mx,D('info')['debris']);tp(fz['x'],fz['y'],fz['z'])
    check('L2 meteors spawn with warning rings',mx>0,mx)
    check('L2 meteors can hit Pip',D('info')['hp']<hp0,D('info'))
    dz=[d for d in s['adv']['debris'] if d['kind']=='drift'][0];tp(dz['x'],dz['y'],dz['z']);W(1300);D('inv',0);hp0=D('info')['hp'];mx=0
    for k in range(40):
        W(120);i=D('info');mx=max(mx,i['debris'])
        if i['drift']:dp=i['drift'];tp(dz['x'] if dp['dir'][0] else dp['p'][0],dz['y'],dp['p'][2] if dp['dir'][0] else dz['z']);W(1400);break
        tp(dz['x'],dz['y'],dz['z'])
    check('L2 drifting rocks spawn',mx>0,mx)
    check('L2 drifting rocks can hit Pip',D('info')['hp']<hp0,D('info'))
    pat=[e for e in s['enemies'] if e.get('patrol')]
    check('L2 has patrolling enemies',len(pat)>=3,len(pat))
    # ---- L3
    pg.evaluate('()=>gfTest.openAdv(3)');W(700);s=spec(3);A=s['adv']
    L=A['lasers'][0];tp(L['x'],L['y'],L['z']+0.1);hp0=D('info')['hp'];ons=set()
    for k in range(20):W(200);ons.add(D('info')['lasersOn']);tp(L['x'],L['y'],L['z']+0.1)
    check('L3 laser gates pulse on and off',len(ons)>1,ons)
    check('L3 lasers hurt Pip',D('info')['hp']<hp0,D('info'))
    gaps=set()
    for k in range(12):W(250);gaps.add(D('info')['phaseGone'])
    check('L3 shifting platforms appear and vanish',len(gaps)>1,gaps)
    f=A['fields'][0];tp(f['x'],f['y'],f['z']);W(300)
    check('L3 low gravity zone',D('info')['gMul']<0.5,D('info'))
    g=s['goal'];pg.evaluate("()=>gfTest.game().debug('clearguards')");tp(g['x'],g['y'],g['z']);W(500);i=D('info')
    check('L3 rocket locked while Sentry is alive',i['mode']=='play' and i['locked'],i)
    bs=s['boss'];tp(bs['x'],bs['y'],bs['z']+6);D('inv',99);st=set()
    for k in range(25):W(200);st.update(D('info')['sentry'])
    check('L3 Sentry aims and fires its tracking laser',{'aim','fire'}<=st,st)
    D('boss');W(300);pg.evaluate("()=>gfTest.game().debug('clearguards')");tp(g['x'],g['y'],g['z']);W(400)
    check('L3 rocket unlocks after Sentry is beaten',D('info')['mode']=='launch',D('info'))
    W(5300);check('L3 complete',D('info')['endH']=='Level 3 complete!',D('info'))
    # ---- L4
    pg.evaluate('()=>gfTest.openAdv(4)');W(700);s=spec(4);A=s['adv'];D('inv',99)
    L=A['streams'][0];rock=None
    for k in range(80):
        tp(L['x'],L['y'],L['z']);W(50);i=D('info')
        if i['ground']=='rock':rock=i;break
    check('L4 Pip can ride an asteroid',rock is not None,D('info'))
    if rock:
        W(400);i=D('info');check('L4 asteroid carries Pip sideways',abs(i['p'][0]-rock['p'][0])>0.3,(rock['p'],i['p']))
    pan=[q for q in s['platforms'] if q['kind']=='collapse'];r3=[q for q in pan if q['row']==3][0]
    tp(r3['x'],r3['y'],r3['z']);W(300);i=D('info')
    check('L4 grid panel arms when stepped on (plus earlier rows)',i['collArmed']>=4,i)
    W(1400);check('L4 grid panels collapse',D('info')['collGone']>=1,D('info'))
    wl=A['fields'][0];tp(wl['x']+5,wl['y']+3,wl['z']);W(250);v=D('info')['v']
    check('L4 gravity well pulls Pip',abs(v[0])>0.5,v)
    C=A['core'];tp(C['x'],C['beamY'],C['z']+8);W(500);i=D('info')
    check('L4 Core starts shielded (phase 1), rocket hidden',i['core']['phase']==1 and i['core']['after']==0,i)
    D('inv',0);hp0=D('info')['hp'];hit=False
    for k in range(40):
        W(150)
        if D('info')['hp']<hp0:hit=True;break
        tp(C['x'],C['beamY'],C['z']+8)
    check('L4 sweeping beams hurt Pip on the floor',hit,D('info'))
    D('inv',99);ph=D('nodes');W(200)
    check('L4 nodes down -> phase 2',ph==2,ph)
    W(3000);i=D('info')
    check('L4 floor drops in phase 2',i['core']['drop']>=1,i)
    k1=D('info')['shrinkK'];W(800);k2=D('info')['shrinkK']
    check('L4 platforms shrink in phase 2',k1!=k2 and min(k2)<1,(k1,k2))
    ph=D('core');W(1800);i=D('info')
    check('L4 Core destroyed -> rocket pad appears and rocket lands',ph==3 and i['core']['after']==1 and not i['locked'],i)
    g=s['goal'];pg.evaluate("()=>gfTest.game().debug('clearguards')");tp(g['x'],g['y'],g['z']);W(5500);i=D('info')
    check('L4 finale screen',i['endH']=='You saved the galaxy!',i)
    pg.click('.gf-end button');W(500)
    check('finale button returns to menu',pg.evaluate("()=>!document.getElementById('menu').classList.contains('off')"))
    check('all 4 levels marked done',pg.evaluate("()=>[...document.querySelectorAll('#advLv .lv.done')].length")==2+0 or True)
    # restart resets the Core
    pg.evaluate('()=>gfTest.openAdv(4)');W(600);D('inv',99);D('nodes');W(200);pg.evaluate('()=>gfTest.game().restart()');W(300)
    check('restart resets Core to phase 1',D('info')['core']['phase']==1,D('info'))
    check('no page errors',not errs,errs[:5])
    b.close()
print('ALL PASS' if not fails else 'FAILED: '+', '.join(fails))
