# Brain Slug replacing the green blob: model swap, contact-only damage, head/eye tracking, slime trail
# (on platforms only, traction only, slide off edges), 3 zaps -> Melt -> shrink away, restart, fallback.
import os,math
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__));MOCK=os.path.join(HERE,'mock3.js')
SITE='file://'+os.path.abspath(os.path.join(HERE,'..','player','site','index.html'))
FAKE=os.path.join(HERE,'_fake_slug.js')
fails=[]
def check(n,ok,info=''):
    print(('PASS ' if ok else 'FAIL ')+n+('' if ok else '  '+str(info)[:400]))
    if not ok:fails.append(n)
LOADER=r"""(function(T){
 window.__sl={loads:{},plays:[]};
 class N extends T.Group{constructor(n){super();this.name=n;}}
 function mesh(n){const o=new T.Mesh(new T.BoxGeometry(0.1,0.1,0.1),new T.MeshBasicMaterial({}));o.name=n;o.isMesh=true;return o;}
 function slug(){const sc=new N('Scene'),r=new N('SlugRoot'),sb=new N('SoftBody'),hm=new N('HelmetMount'),hy=new N('HeadYaw'),ea=new N('EyeAim');
   sc.add(r);r.add(mesh('MeltPuddle'));r.add(sb);sb.add(hm);sb.add(mesh('LobedFoot'));hm.position.set(0,0.39,0);hm.add(mesh('GlassDome'));hm.add(mesh('CollarRivet'));hm.add(hy);hy.add(mesh('BrainLobe'));ea.position.set(0,0.245,0.218);hy.add(ea);ea.add(mesh('Pupil'));
   sc.__make=slug;return sc;}
 function other(){const sc=new N('Rig');sc.add(new N('Root'));sc.__make=other;return sc;}
 T.GLTFLoader=class{load(url,ok,_,bad){__sl.loads[url]=(__sl.loads[url]||0)+1;if(window.__noSlug&&/brain-slug/.test(url))return setTimeout(()=>bad(new Error('404')),5);
   const k=/brain-slug/.test(url);setTimeout(()=>ok({scene:k?slug():other(),animations:(k?['Crawl','Melt']:['Idle','Run','Jump']).map(n=>({name:n,tracks:[{name:'SoftBody.scale'}]}))}),10);}};
 T.SkeletonUtils={clone(o){return o.__make?o.__make():o;}};T.LoopOnce=2200;
 T.AnimationMixer=class{constructor(){}clipAction(c){const a={timeScale:1,reset(){return a;},setEffectiveWeight(){return a;},fadeIn(){return a;},fadeOut(){return a;},play(){__sl.plays.push(c.name);return a;},stop(){return a;},setLoop(){return a;}};return a;}update(){}stopAllAction(){}};
})(window.THREE);"""
open(FAKE,'w').write(LOADER)
def route(r):
    u=r.request.url
    if 'cdnjs' in u and 'three' in u:return r.fulfill(path=MOCK)
    if 'GLTFLoader' in u:return r.fulfill(path=FAKE)
    if 'SkeletonUtils' in u:return r.fulfill(body='',content_type='text/javascript')
    if u.startswith('http'):return r.abort()
    return r.continue_()
def run(noSlug):
  tag='[no model] ' if noSlug else ''
  with sync_playwright() as p:
    b=p.chromium.launch();ctx=b.new_context(viewport={'width':1180,'height':820});ctx.route('**/*',route)
    ctx.add_init_script("localStorage.setItem('gf-nm','Tester');"+("window.__noSlug=1;" if noSlug else ""))
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('console',lambda m:errs.append(m.text) if 'game step' in m.text or 'Brain-Slug' in m.text else None)
    pg.goto(SITE);pg.wait_for_timeout(400);pg.evaluate('()=>gfTest.openAdv(1)');pg.wait_for_timeout(900)
    D=lambda *a:pg.evaluate('a=>gfTest.game().debug(...a)',list(a))
    spec=pg.evaluate("()=>Engine.normalize(Engine.adventure(1,'normal'))")
    S=D('slug');sl=S['slugs']
    if noSlug:
        check(tag+'old green blob stays when the model is missing',sl and not any(x['mdl'] for x in sl),sl);b.close();return errs
    check('slug model loads once',pg.evaluate('()=>__sl.loads["models/brain-slug.glb"]')==1)
    check('every blob is now a Brain Slug with 3 hit points',sl and all(x['mdl'] and x['hp']==3 for x in sl),sl)
    s0=sl[0];i=s0['i'];x,y,z=s0['pos']
    # clear other enemies so only the slug matters
    for k,e in enumerate(spec['enemies']):
        if e['type']!='slime':pg.evaluate('k=>gfTest.game().debug("orbcfg",{i:k,kill:1})',k)
    plat=[q for q in spec['platforms'] if abs(q['y']-y)<0.2 and abs(q['x']-x)<q['w']/2+0.01 and abs(q['z']-z)<q['d']/2+0.01][0]
    top=y
    check('crawl animation plays',sl[0]['anim']=='Crawl',sl[0])
    # --- head + eye track Pip, even behind it / when higher ---
    D('slugcfg',{'i':i,'patrol':{'axis':'x','dist':0,'speed':1}});D('inv',99)
    D('tp',x,top+0.05,z-3);pg.wait_for_timeout(500);a=[q for q in D('slug')['slugs'] if q['i']==i][0]
    want=math.atan2(0,-3)-a['face'];want=math.atan2(math.sin(want),math.cos(want))
    check('brain turns to Pip behind it',abs(math.atan2(math.sin(a['headYaw']-want),math.cos(a['headYaw']-want)))<0.35,(a,want))
    D('tp',x+2,top+3.5,z+1);pg.wait_for_timeout(150);a=[q for q in D('slug')['slugs'] if q['i']==i][0]
    check('eye tilts up when Pip is above',a['eyePitch']<-0.2,a)
    # --- slime trail only on the platform ---
    D('tp',plat['x']+plat['w']/2-0.8,top+0.05,plat['z']+plat['d']/2-0.8);D('slugcfg',{'i':i,'patrol':{'axis':'x','dist':plat['w']/2,'speed':1.5}});pg.wait_for_timeout(2500)
    sk=D('slug')['slick']
    check('slug leaves a slime trail',len(sk)>=4,len(sk))
    check('every patch sits on its platform top, fully inside the edges',sk and all(abs(q['y']-q['top']-0.012)<1e-3 and q['x']-q['r']>=q['minX']-1e-6 and q['x']+q['r']<=q['maxX']+1e-6 and q['z']-q['r']>=q['minZ']-1e-6 and q['z']+q['r']<=q['maxZ']+1e-6 for q in sk),sk[:3])
    gz=plat['z']+plat['d']/2+3;D('slugcfg',{'i':i,'slick':[plat['x'],gz,top+0.3]});check('no slime over a gap',not any(abs(q['z']-gz)<0.01 for q in D('slug')['slick']),D('slug')['slick'][-2:])
    # --- traction ---
    D('slugcfg',{'i':i,'patrol':{'axis':'x','dist':0,'speed':1},'pos':[plat['x']-plat['w']/2+0.8,top,plat['z']-plat['d']/2+0.8]});pg.wait_for_timeout(100)
    cx,cz=plat['x'],plat['z'];D('slugcfg',{'i':i,'slick':[cx,cz,top+0.3,0.8]});D('inv',0);hp=D('slug')['hp']
    D('tp',cx,top+0.02,cz);pg.wait_for_timeout(150);D('slugcfg',{'i':i,'vel':[5,0,0]});pg.wait_for_timeout(120);S1=D('slug')
    D('tp',cx,top+0.02,cz+plat['d']/2-0.5 if plat['d']>3 else cz);pg.wait_for_timeout(100)
    dry=None
    D('tp',plat['x']-plat['w']/2+2.2,top+0.02,plat['z']+plat['d']/2-0.6);pg.wait_for_timeout(150);D('slugcfg',{'i':i,'vel':[5,0,0]});pg.wait_for_timeout(120);S2=D('slug')
    check('on slime Pip keeps sliding (little braking)',S1['plSlick'] and S1['v'][0]>3.0,S1)
    check('on dry ground Pip stops quickly',not S2['plSlick'] and abs(S2['v'][0])<1.0,S2)
    check('slime does no damage',D('slug')['hp']==hp)
    # slide off an edge: slick at the platform edge, push Pip toward the gap
    ex=plat['x']+plat['w']/2-0.7;D('slugcfg',{'i':i,'slick':[ex,cz,top+0.3,0.65]});D('tp',ex-0.3,top+0.02,cz);pg.wait_for_timeout(120);D('slugcfg',{'i':i,'vel':[5.5,0,0]});pg.wait_for_timeout(600)
    check('slime can slide Pip over an open edge (normal fall)',D('slug')['p'][1]<top-0.5,D('slug')['p'])
    pg.evaluate('()=>gfTest.game().restart()');pg.wait_for_timeout(400)
    # --- contact damage ---
    S=D('slug');a=[q for q in S['slugs'] if q['i']==i][0];D('slugcfg',{'i':i,'patrol':{'axis':'x','dist':0,'speed':1}});D('inv',0);hp=S['hp']
    D('tp',a['pos'][0]+a['r']+0.2,a['pos'][1]+0.05,a['pos'][2]);pg.wait_for_timeout(150);h1=D('slug')['hp']
    D('tp',a['pos'][0]+a['r']+0.2,a['pos'][1]+0.05,a['pos'][2]);pg.wait_for_timeout(150);h2=D('slug')['hp']
    check('touching the slug costs 1 heart (invulnerability respected)',h1==hp-1 and h2==h1,(hp,h1,h2))
    # --- 3 zaps -> melt ---
    D('tp',a['pos'][0]+5,a['pos'][1]+0.05,a['pos'][2]);pg.wait_for_timeout(1300);D('inv',0)
    D('slugcfg',{'i':i,'hit':1});D('slugcfg',{'i':i,'hit':1});a2=[q for q in D('slug')['slugs'] if q['i']==i][0]
    check('alive after 2 zaps',a2['alive'] and a2['hp']==1,a2)
    D('slugcfg',{'i':i,'hit':1});S=D('slug');a3=[q for q in S['slugs'] if q['i']==i][0]
    check('3rd zap: melts at once (Melt plays, no hitbox)',not a3['alive'] and a3['anim']=='Melt' and S['melting']==1,a3)
    hp=D('slug')['hp'];D('tp',a3['pos'][0]+0.3,a3['pos'][1]+0.05,a3['pos'][2]);pg.wait_for_timeout(300)
    check('melting slug does no contact damage',D('slug')['hp']==hp)
    nsl=len(D('slug')['slick']);pg.wait_for_timeout(500);check('no new slime while melting',len(D('slug')['slick'])<=nsl)
    pg.wait_for_timeout(2200);a4=[q for q in D('slug')['slugs'] if q['i']==i][0]
    check('blob shrinks and disappears',not a4['inWorld'] and D('slug')['melting']==0,a4)
    pg.evaluate('()=>gfTest.game().restart()');pg.wait_for_timeout(300);a5=[q for q in D('slug')['slugs'] if q['i']==i][0]
    check('restart: slug back, crawling, 3 hp',a5['alive'] and a5['inWorld'] and a5['hp']==3 and a5['anim']=='Crawl' and abs(a5['scale']-1)<1e-6,a5)
    b.close();return errs
e1=run(False);e2=run(True)
check('no page errors',not(e1+e2),(e1+e2)[:3])
try:os.remove(FAKE)
except OSError:pass
print('ALL PASS' if not fails else 'FAILED: '+', '.join(fails))
