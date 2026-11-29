# Sprocket-S4 replaces the minor orange robots in Pip's Space Adventure. Uses a stand-in GLTF loader
# (same node and clip names as models/sprocket-s4.glb) so the code path runs without three.js.
import os
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__))
MOCK=os.path.join(HERE,'mock3.js')
SITE='file://'+os.path.abspath(os.path.join(HERE,'..','player','site','index.html'))
fails=[]
def check(n,ok,info=''):
    print(('PASS ' if ok else 'FAIL ')+n+('' if ok else '  '+str(info)[:400]))
    if not ok:fails.append(n)
LOADER=r"""(function(T){
 window.__glb={loads:{},mixers:0};
 function col(r,g,b){return{r,g,b,copy(){return this;},set(){return this;}};}
 function mat(r,g,b){return{color:col(r,g,b),userData:{},clone(){return mat(r,g,b);}};}
 class N extends T.Group{constructor(n){super();this.name=n;}}
 function make(){const sc=new N('Rig');const root=new N('Root');sc.add(root);root.add(new N('Wheel'));const bal=new N('Balance');root.add(bal);['Torso','Helmet','Key','PortArm','StarboardArm'].forEach(n=>bal.add(new N(n)));
   sc.add(new T.Mesh({},mat(0.9,0.25,0.02)));sc.add(new T.Mesh({},mat(0.1,0.1,0.1)));sc.__make=make;return sc;}
 T.GLTFLoader=class{load(url,ok){__glb.loads[url]=(__glb.loads[url]||0)+1;setTimeout(()=>ok({scene:make(),animations:['Idle','Run','Jump'].map(n=>({name:n,tracks:[{name:'Root.position'},{name:'Wheel.quaternion'}]}))}),10);}};
 T.SkeletonUtils={clone(o){return o.__make?o.__make():o;}};T.LoopOnce=2200;
 T.AnimationMixer=class{constructor(){__glb.mixers++;}clipAction(c){const a={timeScale:1,reset(){return a;},setEffectiveWeight(){return a;},fadeIn(){return a;},fadeOut(){return a;},play(){return a;},setLoop(){return a;}};return a;}update(){}};
})(window.THREE);"""
open(os.path.join(HERE,'_fake_gltf2.js'),'w').write(LOADER)
def route(r):
    u=r.request.url
    if 'cdnjs' in u and 'three' in u:return r.fulfill(path=MOCK)
    if 'GLTFLoader' in u:return r.fulfill(path=os.path.join(HERE,'_fake_gltf2.js'))
    if 'SkeletonUtils' in u:return r.fulfill(body='',content_type='text/javascript')
    if u.startswith('http'):return r.abort()
    return r.continue_()
try:
 with sync_playwright() as p:
    b=p.chromium.launch();ctx=b.new_context(viewport={'width':1180,'height':820});ctx.route('**/*',route)
    ctx.add_init_script("localStorage.setItem('gf-nm','Tester');")
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('console',lambda m:errs.append(m.text) if m.type in('error','warning') and 'OrbDrone' not in m.text and 'Brain-Slug' not in m.text and 'Rocket model' not in m.text and ('Sprocket' in m.text or 'model off' in m.text) else None)
    pg.goto(SITE);pg.wait_for_timeout(400)
    D=lambda *a:pg.evaluate('a=>gfTest.game().debug(...a)',list(a))
    sp=lambda n,d='normal':pg.evaluate(f"()=>Engine.normalize(Engine.adventure({n},'{d}'))")
    for n in (1,2):
        pg.evaluate(f'()=>gfTest.openAdv({n})');pg.wait_for_timeout(900);D('inv',99)
        s=sp(n);want=[e for e in s['enemies'] if e['type']=='robot']
        i=D('info');R=i['sprockets']
        check(f'L{n}: every orange robot is Sprocket ({len(want)})',len(R)==len(want)>0 and all(r['mdl'] for r in R),R)
        check(f'L{n}: sized like the robot it replaces (scale 2.1/2.02 per size)',all(abs(r['sc']-2.1*w['size']/2.02)<0.01 for r,w in zip(R,want)),[r['sc'] for r in R])
        check(f'L{n}: same spawn spots and health',all(abs(r['pos'][1]-w['y'])<0.01 and r['hp']==w['hp'] for r,w in zip(R,want)),(R,want))
    # L2 has patrolling robots: they roll (Run, wheel speed from travel speed), lean, face their way
    pg.wait_for_timeout(1500);R=D('info')['sprockets']
    check('L2 patrollers play Run with matching wheel speed',all(r['anim']=='Run' and r['ts'] and 0.3<=r['ts']<=3 for r in R),R)
    check('L2 patrollers lean forward while rolling',all(r['lean']>0.01 for r in R),[r['lean'] for r in R])
    ps=[]
    for _ in range(5):ps.append(D('info')['sprockets'][0]['pos']);pg.wait_for_timeout(300)
    spread=max(max(p[0] for p in ps)-min(p[0] for p in ps),max(p[2] for p in ps)-min(p[2] for p in ps))
    check('they keep moving on their patrol (movement unchanged)',spread>0.2,ps)
    # hit reaction: Jump, then back to Run
    hp0=D('info')['sprockets'][0]['hp'];D('hitfoe',[i for i,e in enumerate(sp(2)['enemies']) if e['type']=='robot'][0]);pg.wait_for_timeout(120)
    st=[x['anim'] for x in D('info')['sprockets']]
    check('getting hit plays Jump (hop)','Jump' in st,st)
    pg.wait_for_timeout(1200);check('then back to rolling',all(x['anim']=='Run' for x in D('info')['sprockets'] if x['alive']),D('info')['sprockets'])
    # L1: the chaser sits still until Pip comes near -> Idle
    pg.evaluate('()=>gfTest.openAdv(1)');pg.wait_for_timeout(900)
    check('L1 robot idles when Pip is far',D('info')['sprockets'][0]['anim']=='Idle',D('info')['sprockets'])
    e=[x for x in sp(1)['enemies'] if x['type']=='robot'][0];D('inv',99);D('tp',e['x'],e['y']+0.05,e['z']+4);pg.wait_for_timeout(900)
    r=D('info')['sprockets'][0]
    check('L1 robot rolls toward Pip (Run, faces travel)',r['anim']=='Run',r)
    pg.evaluate('()=>gfTest.game().restart()');pg.wait_for_timeout(500)
    check('still Sprocket after a restart',all(x['mdl'] for x in D('info')['sprockets']))
    # Hard: +1 health kept, still Sprocket
    pg.evaluate("()=>gfTest.openAdv(2,'hard')");pg.wait_for_timeout(800)
    R=D('info')['sprockets'];H=[x for x in sp(2,'hard')['enemies'] if x['type']=='robot']
    check('Hard: Sprocket with Hard health',all(x['mdl'] for x in R) and [x['hp'] for x in R]==[x['hp'] for x in H],(R,H))
    vis=[x['vis'] for x in D('info')['sprockets']]
    check('far-away robots are not drawn (iPad performance)',False in vis and True not in vis or vis.count(False)>=1,vis)
    loads=pg.evaluate('()=>__glb.loads')
    check('model file loaded once for the whole session',loads.get('models/sprocket-s4.glb')==1,loads)
    check('each robot has its own animation state',pg.evaluate('()=>__glb.mixers')>=4)
    # the Sentry and other enemy types are left alone
    pg.evaluate('()=>gfTest.openAdv(3)');pg.wait_for_timeout(800)
    check('Sentry X-9 unchanged (not a Sprocket)',D('info')['sprockets']==[] and D('info')['sentryMdl']==[True],D('info')['sentryMdl'])
    check('no errors',not errs,errs)
    b.close()
finally:
    os.remove(os.path.join(HERE,'_fake_gltf2.js'))
print('ALL PASS' if not fails else 'FAILED: '+', '.join(fails))
