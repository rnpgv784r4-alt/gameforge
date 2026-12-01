# Level 3 "The Deep": float drop off the deck, the lower tier, the anti-gravity lift back up.
# Run: python3 src/test/t_deep.py   (fake three.js; waits on game state, the headless clock can run slow)
import os,time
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
    pg.goto(SITE);pg.wait_for_timeout(500)
    D=lambda *a:pg.evaluate('a=>gfTest.game().debug(...a)',list(a))
    I=lambda:D('info')
    def until(fn,ms):
        end=time.time()+ms/1000
        while time.time()<end:
            try:
                if fn():return True
            except Exception:pass
            pg.wait_for_timeout(60)
        return False
    s=pg.evaluate('()=>Engine.normalize(Engine.adventure(3))');A=s['adv'];dp=A['deep']
    check('level 3 has a Deep tier 34 m under the deck',dp and dp['y']==-34 and dp['top']==0,dp)
    low=[q for q in s['platforms'] if q['y']<-30]
    check('lower tier: 6 platforms kept at their depth',len(low)==6,[(q['x'],q['y'],q['z']) for q in low])
    lc=[c for c in s['coins'] if c[1]<-20];lift=[c for c in s['coins'] if -20<=c[1]<0]
    check('lower tier coin rings (40+) and a coin spiral up the lift',len(lc)>=40 and len(lift)>=6,(len(lc),len(lift)))
    le=[e for e in s['enemies'] if e['y']<-30]
    check('lower tier enemy packs (7+) incl. a small Sentry',len(le)>=7 and any(e['attack']=='laser' for e in le),len(le))
    check('the low-gravity column reaches down to the lower tier',A['fields'][0]['down']==34,A['fields'])
    pg.evaluate('()=>gfTest.openAdv(3)');pg.wait_for_timeout(900);D('inv',9999)
    L=dp['lift'];fx,fz=L['x'],L['z']
    # ---- float drop: step off the side of the deck over the Deep
    D('tp',-1.5,0.05,-103.5);until(lambda:I()['ground'],5000);pg.wait_for_timeout(500)
    D('pos',3.6,0.05,-100);ok=until(lambda:I()['deep']['float'],8000);i=I()
    check('stepping off the deck edge starts a float',ok,i)
    until(lambda:I()['p'][1]<-10,8000);i=I()
    check('float is slow and steady (about 4 m/s down)',-5<i['v'][1]<-3,i['v'])
    pg.keyboard.press(' ');pg.wait_for_timeout(80);i=I()
    check('jump still works while floating',i['v'][1]>0 or i['p'][1]>-10,i['v'])
    ok=until(lambda:I()['ground'] is not None and I()['p'][1]<-30,30000);i=I()
    check('lands safely on the lower tier, no respawn',ok and i['p'][1]>-35,i['p'])
    # ---- falling outside the Deep box is still a fall
    D('tp',-1.5,0.05,-103.5);until(lambda:I()['ground'],5000);pg.wait_for_timeout(600)
    D('pos',22,0.05,-100);ok=until(lambda:I()['p'][1]>-1 and I()['ground'] is not None and abs(I()['p'][0]+1.5)<1,15000);i=I()
    check('a fall off to the far side is a normal fall (back on the deck)',ok,i['p'])
    # ---- the lift: from the lower tier back up, 10-15 s
    D('tp',fx,-33.95,fz);until(lambda:I()['deep']['lift'],5000);t0=I()['deep']['t']
    ok=until(lambda:I()['p'][1]>L['top']-1.2,120000);t1=I()['deep']['t'];i=I()
    check('lift carries Pip up to the deck level',ok,i['p'])
    check(f'the ride takes 10-15 s (took {t1-t0:.1f} s)',10<=t1-t0<=15.5,t1-t0)
    check('camera pulls back for the view',i['deep']['camK']>1.3,i['deep'])
    pg.wait_for_timeout(1500);i=I()
    check('hovers at the top of the lift',abs(i['v'][1])<1 and abs(i['p'][1]-L['top'])<1.5,(i['p'],i['v']))
    D('pos',-1.5,i['p'][1],-123.5);ok=until(lambda:I()['ground'] is not None and abs(I()['p'][1]-6)<0.3,15000)
    check('steer off the top onto the upper platform',ok,I()['p'])
    check('camera back to normal',until(lambda:I()['deep']['camK']<1.1,20000),I()['deep'])
    check('no page errors',not errs,errs[:3])
    b.close()
print('ALL PASS' if not fails else f'{len(fails)} FAILED: '+', '.join(fails))
