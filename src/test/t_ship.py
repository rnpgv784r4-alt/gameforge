# Pip-Retro-Rocket.glb as the launch ship: first-frame pose on the pad, one Launch per boarding, level ends after the clip.
import os
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__));MOCK=os.path.join(HERE,'mock3.js')
SITE='file://'+os.path.abspath(os.path.join(HERE,'..','player','site','index.html'))
FAKE=os.path.join(HERE,'_fake_ship.js')
fails=[]
def check(n,ok,info=''):
    print(('PASS ' if ok else 'FAIL ')+n+('' if ok else '  '+str(info)[:300]))
    if not ok:fails.append(n)
open(FAKE,'w').write(r"""(function(T){window.__sh={plays:0,resets:0};class N extends T.Group{constructor(n){super();this.name=n;}}
 function ship(){const sc=new N('Scene'),o=new N('LaunchOrigin'),f=new N('FlightPath'),ip=new N('IgnitionPivot');sc.add(o);o.add(f);f.add(ip);const m=new T.Mesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({}));m.isMesh=true;m.name='Pear-shaped hull';ip.add(m);sc.__make=ship;return sc;}
 function oth(){const sc=new N('Rig');sc.add(new N('Root'));sc.__make=oth;return sc;}
 T.GLTFLoader=class{load(u,ok){const k=/pip-rocket/.test(u);setTimeout(()=>ok({scene:k?ship():oth(),animations:k?[{name:'Launch',duration:5,tracks:[]}]:[{name:'Idle',tracks:[]}]}),10);}};
 T.SkeletonUtils={clone(o){return o.__make?o.__make():o;}};T.LoopOnce=2200;
 T.AnimationMixer=class{clipAction(c){const a={paused:false,timeScale:1,reset(){__sh.resets++;return a;},setEffectiveWeight(){return a;},fadeIn(){return a;},fadeOut(){return a;},play(){if(c.name==='Launch'&&!a.paused)__sh.plays++;return a;},stop(){return a;},setLoop(){return a;}};return a;}update(){}stopAllAction(){}};})(window.THREE);""")
def route(r):
    u=r.request.url
    if 'cdnjs' in u and 'three' in u:return r.fulfill(path=MOCK)
    if 'GLTFLoader' in u:return r.fulfill(path=FAKE)
    if 'SkeletonUtils' in u:return r.fulfill(body='',content_type='text/javascript')
    if u.startswith('http'):return r.abort()
    return r.continue_()
with sync_playwright() as p:
    b=p.chromium.launch();ctx=b.new_context();ctx.route('**/*',route);ctx.add_init_script("localStorage.setItem('gf-nm','Tester');")
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('console',lambda m:errs.append(m.text) if 'game step' in m.text or 'Rocket model' in m.text else None)
    pg.goto(SITE);pg.wait_for_timeout(400);D=lambda *a:pg.evaluate('a=>gfTest.game().debug(...a)',list(a))
    pg.evaluate('()=>gfTest.openAdv(1)');pg.wait_for_timeout(800);B=D('brk')
    check('rocket model on the pad, waiting at its first frame',B['rocket']['glb'] and B['rocket']['gt']==0,B['rocket'])
    s=pg.evaluate("()=>Engine.normalize(Engine.adventure(1,'normal'))");g=s['goal'];p0=pg.evaluate('()=>__sh.plays')
    pg.evaluate("()=>gfTest.game().debug('clearguards')");D('tp',g['x'],g['y']+0.05,g['z']);pg.wait_for_timeout(300);D('tp',g['x'],g['y']+0.05,g['z']);pg.wait_for_timeout(300)
    B=D('brk');check('boarding starts Launch once (second touch ignored)',B['mode']=='launch' and pg.evaluate('()=>__sh.plays')-p0==1 and B['rocket']['gt']>0.3,(B['mode'],pg.evaluate('()=>__sh.plays')-p0,B['rocket']))
    pg.wait_for_timeout(5200);check('level completes when the 5 s clip ends',D('info')['mode']=='win',D('info')['mode'])
    pg.evaluate('()=>gfTest.game().restart()');pg.wait_for_timeout(300);check('restart puts the ship back at frame one',D('brk')['rocket']['gt']==0,D('brk')['rocket'])
    check('no errors',not errs,errs[:3])
    b.close()
try:os.remove(FAKE)
except OSError:pass
print('ALL PASS' if not fails else 'FAILED: '+', '.join(fails))
