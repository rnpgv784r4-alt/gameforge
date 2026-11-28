# Checks the Pip Comet hero code path with a fake GLTFLoader / SkeletonUtils / AnimationMixer.
import os
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__))
MOCK=os.path.join(HERE,'mock3.js')
SITE='file://'+os.path.abspath(os.path.join(HERE,'..','player','site','index.html'))
FAKE=r"""
(function(T){
 if(location.href.indexOf('x')<0)return;
})(window.THREE);
"""
LOADER=r"""(function(T){
 window.__pip={mixers:0,updates:0,plays:{}};
 function col(r,g,b){return{r,g,b,copy(){return this;},set(){return this;}};}
 function mat(r,g,b){const m={color:col(r,g,b),userData:{},clone(){return mat(r,g,b);}};return m;}
 class N extends T.Group{constructor(n){super();this.name=n;}}
 function make(){const sc=new N('Rig');const t=new N('Torso');sc.add(t);t.add(new N('StarboardArm'));
   const m1=new T.Mesh({},mat(0.95,0.13,0.03));const m2=new T.Mesh({},mat(0.1,0.1,0.1));t.add(m1);t.add(m2);sc.__make=make;return sc;}
 T.GLTFLoader=class{load(url,ok){setTimeout(()=>{ok({scene:make(),animations:['Idle','Run','Jump'].map(n=>({name:n,tracks:[{name:'Rig.position'},{name:'Torso.quaternion'}]}))});},10);}};
 T.SkeletonUtils={clone(o){return o.__make?o.__make():o;}};
 T.LoopOnce=2200;
 T.AnimationMixer=class{constructor(){__pip.mixers++;}clipAction(c){const a={timeScale:1,reset(){return a;},setEffectiveWeight(){return a;},fadeIn(){return a;},fadeOut(){return a;},play(){__pip.plays[c.name]=(__pip.plays[c.name]||0)+1;return a;},setLoop(){return a;}};return a;}update(){__pip.updates++;}};
})(window.THREE);"""
open(os.path.join(HERE,'_fake_gltf.js'),'w').write(LOADER)
def route(r):
    u=r.request.url
    if 'cdnjs' in u and 'three' in u:return r.fulfill(path=MOCK)
    if 'GLTFLoader' in u:return r.fulfill(path=os.path.join(HERE,'_fake_gltf.js'))
    if 'SkeletonUtils' in u:return r.fulfill(body='',content_type='text/javascript')
    if u.startswith('http'):return r.abort()
    return r.continue_()
with sync_playwright() as p:
    b=p.chromium.launch();ctx=b.new_context(viewport={'width':1024,'height':700});ctx.route('**/*',route)
    pg=ctx.new_page();errs=[];warns=[]
    pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('console',lambda m:warns.append(m.text) if m.type in('warning','error') and 'Pip' in m.text else None)
    pg.goto(SITE);pg.wait_for_timeout(500)
    r=pg.evaluate("""()=>new Promise(res=>{const s=generate({world:'space',kind:'race',foe:'mix',level:'easy',style:'cartoon',cam:'third',seed:3});
      const d=document.createElement('div');d.style.cssText='position:fixed;left:0;top:0;width:800px;height:500px';document.body.appendChild(d);
      const g=Engine.create(d,s,{});setTimeout(()=>{const out={pip:window.__pip,st:g.state()};g.destroy();d.remove();res(out);},700);})""")
    pg.evaluate("()=>localStorage.setItem('gf-nm','T')")
    pg.evaluate('()=>gfTest.openAdv(3)');pg.wait_for_timeout(800)
    sm=pg.evaluate("()=>gfTest.game().debug('info').sentryMdl")
    print('sentry model',sm)
    print('pip',r['pip']);print('errors',errs,'warnings',warns)
    ok=sm==[True] and r['pip']['mixers']>=1 and r['pip']['updates']>5 and r['pip']['plays'].get('Idle') and not errs and not warns
    print('PIP OK' if ok else 'PIP FAIL')
    b.close()
os.remove(os.path.join(HERE,'_fake_gltf.js'))
