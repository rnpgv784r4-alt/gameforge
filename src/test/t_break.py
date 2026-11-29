# Mini rockets break drifting/falling asteroids; Sprocket robots break into parts; Sentry X-9 explodes then
# its parts bounce; new retro escape rocket: sputter/struggle, ignite (fire, smoke, pad rocks), slow climb.
import os,math
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__));MOCK=os.path.join(HERE,'mock3.js')
SITE='file://'+os.path.abspath(os.path.join(HERE,'..','player','site','index.html'))
FAKE=os.path.join(HERE,'_fake_brk.js')
fails=[]
def check(n,ok,info=''):
    print(('PASS ' if ok else 'FAIL ')+n+('' if ok else '  '+str(info)[:400]))
    if not ok:fails.append(n)
LOADER=r"""(function(T){
 class N extends T.Group{constructor(n){super();this.name=n;}}
 function mesh(n){const o=new T.Mesh(new T.BoxGeometry(0.2,0.2,0.2),new T.MeshBasicMaterial({}));o.name=n;o.isMesh=true;return o;}
 function rig(parts){const f=()=>{const sc=new N('Scene'),r=new N('Root');sc.add(r);for(const p of parts)r.add(mesh(p));sc.__make=f;return sc;};return f;}
 const spr=rig(['Helmet','Key','PortArm','StarboardArm','Torso','Wheel']),sen=rig(['Torso','Helmet','PortArm','PortLeg','StarboardArm','StarboardLeg']),oth=rig(['Body']);
 T.GLTFLoader=class{load(url,ok){const k=/sprocket/.test(url)?spr:/sentry/.test(url)?sen:oth;setTimeout(()=>ok({scene:k(),animations:['Idle','Run','Jump','Aim','Fire'].map(n=>({name:n,tracks:[]}))}),10);}};
 T.SkeletonUtils={clone(o){return o.__make?o.__make():o;}};T.LoopOnce=2200;
 T.AnimationMixer=class{clipAction(c){const a={timeScale:1,reset(){return a;},setEffectiveWeight(){return a;},fadeIn(){return a;},fadeOut(){return a;},play(){return a;},stop(){return a;},setLoop(){return a;}};return a;}update(){}stopAllAction(){}};
})(window.THREE);"""
open(FAKE,'w').write(LOADER)
def route(r):
    u=r.request.url
    if 'cdnjs' in u and 'three' in u:return r.fulfill(path=MOCK)
    if 'GLTFLoader' in u:return r.fulfill(path=FAKE)
    if 'SkeletonUtils' in u:return r.fulfill(body='',content_type='text/javascript')
    if u.startswith('http'):return r.abort()
    return r.continue_()
with sync_playwright() as p:
    b=p.chromium.launch();ctx=b.new_context(viewport={'width':1180,'height':820});ctx.route('**/*',route);ctx.add_init_script("localStorage.setItem('gf-nm','Tester');")
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('console',lambda m:errs.append(m.text) if 'game step' in m.text else None)
    pg.goto(SITE);pg.wait_for_timeout(400)
    D=lambda *a:pg.evaluate('a=>gfTest.game().debug(...a)',list(a))
    sp=lambda n:pg.evaluate(f"()=>Engine.normalize(Engine.adventure({n},'normal'))")
    # ---- asteroids (Level 2 drift zone) ----
    pg.evaluate('()=>gfTest.openAdv(2,"normal")');pg.wait_for_timeout(800);s=sp(2);D('inv',99)
    dz=[d for d in s['adv']['debris'] if d['kind']=='drift'][0];D('tp',dz['x'],dz['y']+0.05,dz['z']);pg.wait_for_timeout(200)
    D('brkcfg',{'spawn':1});pg.wait_for_timeout(1100);B=D('brk');live=[r for g in B['rocks'] for r in g]
    check('a drifting asteroid is out',any(r['k']=='drift' for r in live),B['rocks'])
    n0=len(live);D('brkcfg',{'rock':0});B=D('brk')
    check('hit asteroid breaks into tumbling chunks',len([r for g in B['rocks'] for r in g])==n0-1 and B['pieces']>=8 and B['fx']>0,B)
    pg.wait_for_timeout(2800);check('chunks clear away',D('brk')['pieces']==0,D('brk')['pieces'])
    # a real mini rocket aimed at a rock
    D('brkcfg',{'spawn':1});pg.wait_for_timeout(1300);B=D('brk');R=[r for g in B['rocks'] for r in g if r['k']=='drift' and r['warn']<=0]
    if R:
        r=R[0]['p'];D('tp',r[0]+4,dz['y']+0.05,r[2]);ry=math.atan2(r[0]-(r[0]+4),0);D('brkcfg',{'fire':1,'ry':-math.pi/2})
        check('the blaster fires a mini rocket in the space adventure',D('brk')['shots'][-1:]==[True],D('brk')['shots'])
        pg.wait_for_timeout(400);B2=D('brk');check('mini rocket breaks the asteroid',B2['pieces']>=6,B2)
    else:check('the blaster fires a mini rocket in the space adventure',False,B)
    # ---- big floating asteroids: 10 hits, visibly breaking every 2 ----
    pg.wait_for_timeout(2600);D('tp',dz['x'],dz['y']+0.05,dz['z']);pg.wait_for_timeout(200);R0=D('bgrocks')
    check('floating asteroids near the path are targets',len(R0)>0,R0)
    if R0:
        c0=R0[0]['c'];r0=R0[0]['r'];D('bgrocks',{'hit':0});pg.wait_for_timeout(50);R1=D('bgrocks')
        same=lambda R:[x for x in R if x['c']==c0]
        check('1 hit: no change yet',same(R1) and abs(same(R1)[0]['r']-r0)<1e-6,(r0,same(R1)))
        idx=[i for i,x in enumerate(R1) if x['c']==c0][0];D('bgrocks',{'hit':idx});R2=D('bgrocks')
        check('2 hits: it cracks (shrinks, chips fly)',same(R2) and same(R2)[0]['r']<r0*0.95 and D('brk')['pieces']>0,(r0,same(R2)))
        for k in range(8):
            R=D('bgrocks');ii=[i for i,x in enumerate(R) if x['c']==c0]
            if ii:D('bgrocks',{'hit':ii[0]})
        check('10 hits: it breaks apart and is gone',not same(D('bgrocks')),D('bgrocks'))
    for n in(1,2,3,4):
        sn=sp(n);g=sn['goal'];near=[c for c in sn['coins'] if math.hypot(c[0]-g['x'],c[2]-g['z'])<3.4 and abs(c[1]-g['y'])<7]
        check(f'L{n}: no coins under or around the rocket',not near,near)
    # ---- Sprocket robots break apart ----
    pg.wait_for_timeout(2600);pg.evaluate('()=>gfTest.openAdv(1)');pg.wait_for_timeout(900);B=D('brk')
    rb=[i for i,e in enumerate(B['enemies']) if e['spr'] and e['alive']]
    check('Level 1 has a Sprocket robot',rb,B['enemies'])
    if rb:
        D('brkcfg',{'pop':rb[0]});B=D('brk');check('Sprocket breaks into its parts (no confetti robot left)',B['pieces']>=6 and not B['enemies'][rb[0]]['alive'],B)
        pg.wait_for_timeout(3000);check('parts disappear',D('brk')['pieces']==0,D('brk')['pieces'])
    # ---- Sentry X-9 explodes ----
    pg.evaluate('()=>gfTest.openAdv(3)');pg.wait_for_timeout(1000);B=D('brk');sb=[i for i,e in enumerate(B['enemies']) if e['boss'] and e['sentry']]
    check('Sentry X-9 model on the Level 3 boss',sb,B['enemies'])
    if sb:
        D('brkcfg',{'pop':sb[0]});B=D('brk');check('Sentry explodes: flash, fire and smoke, then parts fly',B['flash']==1 and B['fx']>=30 and B['pieces']>=6,B)
        pg.wait_for_timeout(3800);check('Sentry parts disappear',D('brk')['pieces']==0,D('brk')['pieces'])
    # ---- rocket launch ----
    pg.evaluate('()=>gfTest.openAdv(1)');pg.wait_for_timeout(900);s=sp(1);g=s['goal'];pg.evaluate("()=>gfTest.game().debug('clearguards')");D('tp',g['x'],g['y']+0.05,g['z'])
    ys=[];lit=[]
    for k in range(26):pg.wait_for_timeout(180);B=D('brk');ys.append(B['rocket']['y']-B['rocket']['base']);lit.append(B['rocket']['lit']);fx=B['fx']
    first=lit.index(True) if True in lit else -1
    check('launch struggles first (no lift, little hops)',first>=5 and max(ys[:first])<0.15,(first,ys[:8]))
    check('then ignites and climbs slowly',first>0 and ys[-1]>3 and ys[first+3]<ys[-1] and ys[first+2]<2.5,ys)
    pg.wait_for_timeout(900);check('level complete after the climb',D('info')['mode']=='win',D('info')['mode'])
    check('no errors',not errs,errs[:3])
    b.close()
try:os.remove(FAKE)
except OSError:pass
print('ALL PASS' if not fails else 'FAILED: '+', '.join(fails))
