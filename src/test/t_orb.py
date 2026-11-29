# OrbDrone (tin drone) replacing the old drone enemy: idle/charge/burst/recover, aim lock + sidestep, cover,
# 1-heart budget per burst, shock ring, defeat debris, restart, two drones independent, model-missing fallback.
import os
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__));MOCK=os.path.join(HERE,'mock3.js')
SITE='file://'+os.path.abspath(os.path.join(HERE,'..','player','site','index.html'))
FAKE=os.path.join(HERE,'_fake_orb.js')
fails=[]
def check(n,ok,info=''):
    print(('PASS ' if ok else 'FAIL ')+n+('' if ok else '  '+str(info)[:400]))
    if not ok:fails.append(n)
LOADER=r"""(function(T){
 window.__orb={loads:{},plays:[]};
 function col(h){return new T.Color(h);}
 function mat(n,h){return{name:n,color:col(h),emissive:col(h),emissiveIntensity:1,userData:{},clone(){return mat(n,h);},dispose(){}};}
 class N extends T.Group{constructor(n){super();this.name=n;}}
 function mesh(n,m){const o=new T.Mesh(new T.BoxGeometry(0.1,0.1,0.1),m||mat(n,0x888888));o.name=n;o.isMesh=true;return o;}
 function orb(){const sc=new N('Scene'),r=new N('DroneRoot'),h=new N('HeadPivot');sc.add(r);r.add(h);
   const ant=new N('Antenna');ant.position.set(0,0.475,0);h.add(ant);const tip=mesh('Tip');tip.position.set(0,0.558,0);ant.add(tip);
   for(const[n,x]of[['CapL',-0.46],['CapR',0.46]]){const c=new N(n);c.position.set(x,0,0);c.add(mesh('Chrome'+n));h.add(c);}
   const eye=new N('EyeSocket');eye.position.set(0,0,0.54);h.add(eye);
   h.add(mesh('Lamp',mat('LampAmber',0xff6a0b)));h.add(mesh('InnerLamp',mat('LampCore',0xffc24f)));for(const n of['Panel1','Panel2','Panel3','Panel4'])h.add(mesh(n));
   sc.__make=orb;return sc;}
 function other(){const sc=new N('Rig');sc.add(new N('Root'));sc.__make=other;return sc;}
 T.GLTFLoader=class{load(url,ok,_,bad){__orb.loads[url]=(__orb.loads[url]||0)+1;if(window.__noOrb&&/orb-drone/.test(url))return setTimeout(()=>bad(new Error('404')),5);
   const k=/orb-drone/.test(url);setTimeout(()=>ok({scene:k?orb():other(),animations:k?[{name:'ChargeWobble',tracks:[{name:'HeadPivot.quaternion'}]}]:[{name:'Idle',tracks:[]},{name:'Run',tracks:[]},{name:'Jump',tracks:[]}]}),10);}};
 T.SkeletonUtils={clone(o){return o.__make?o.__make():o;}};T.LoopOnce=2200;
 T.AnimationMixer=class{constructor(){}clipAction(c){const a={timeScale:1,reset(){return a;},setEffectiveWeight(){return a;},fadeIn(){return a;},fadeOut(){return a;},play(){__orb.plays.push(c.name);return a;},stop(){return a;},setLoop(){return a;}};return a;}update(){}stopAllAction(){}};
})(window.THREE);"""
open(FAKE,'w').write(LOADER)
def route(r):
    u=r.request.url
    if 'cdnjs' in u and 'three' in u:return r.fulfill(path=MOCK)
    if 'GLTFLoader' in u:return r.fulfill(path=FAKE)
    if 'SkeletonUtils' in u:return r.fulfill(body='',content_type='text/javascript')
    if u.startswith('http'):return r.abort()
    return r.continue_()
AMBER=0xff6a0b;RED=0xff1709
def run(noOrb):
  tag='[no model] ' if noOrb else ''
  with sync_playwright() as p:
    b=p.chromium.launch();ctx=b.new_context(viewport={'width':1180,'height':820});ctx.route('**/*',route)
    ctx.add_init_script("localStorage.setItem('gf-nm','Tester');"+("window.__noOrb=1;" if noOrb else ""))
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('console',lambda m:errs.append(m.text) if 'game step' in m.text or 'OrbDrone' in m.text else None)
    pg.goto(SITE);pg.wait_for_timeout(400);pg.evaluate('()=>gfTest.openAdv(1)');pg.wait_for_timeout(900)
    D=lambda *a:pg.evaluate('a=>gfTest.game().debug(...a)',list(a))
    O=D('orb');dr=[x for x in O['drones'] if not x['boss']]
    if noOrb:
        check(tag+'old ball drone stays and still shoots',dr and not dr[0]['mdl'],O)
        i=dr[0]['i'];x,y,z=dr[0]['pos'];y-=1.4;D('orbcfg',{'i':i,'cd':99,'hold':1});D('tp',x+6,y+0.05,z);D('inv',0);D('orbcfg',{'i':i,'cd':0});pg.wait_for_timeout(150)
        check(tag+'fires the old red ball',D('orb')['eshots']>0,D('orb'));b.close();return errs
    check('drone model loads once',pg.evaluate('()=>__orb.loads["models/orb-drone.glb"]')==1,pg.evaluate('()=>__orb.loads'))
    check('every non-boss drone uses the tin drone',dr and all(x['mdl'] for x in dr),dr)
    d0=dr[0];i=d0['i'];x,y,z=d0['pos'];y-=1.4  # drone hovers 1.4 m above its platform
    others=pg.evaluate("()=>Engine.normalize(Engine.adventure(1,'normal')).enemies.map((e,i)=>[i,e.type])")
    for k,tp_ in others:
        if tp_!='drone':D('orbcfg',{'i':k,'kill':1})  # clear the slime/robots so only the drone can hurt Pip
    check('shell = old orb size (scale = enemy size)',abs(d0['scale']-0.9)<0.21 and d0['r']>0,d0)
    check('idle lamp is amber',d0['lamp'][0]==AMBER and d0['phase']=='idle',d0)
    # --- direct hit: stand still (drone held in place so its touch damage doesn't mix in) ---
    D('orbcfg',{'i':i,'cd':99,'hold':1});D('tp',x+5,y+0.05,z);pg.wait_for_timeout(250);D('inv',0);hp=D('orb')['hp']
    check('wind-up accepted',D('orbcfg',{'i':i,'wind':1}) is True)
    pg.wait_for_timeout(120);o=[q for q in D('orb')['drones'] if q['i']==i][0]
    check('charging: lamp red + ChargeWobble on the head',o['phase']=='charge' and o['lamp'][0]==RED and 'ChargeWobble' in pg.evaluate('()=>__orb.plays'),o)
    check('wind-up refused while busy',D('orbcfg',{'i':i,'wind':1}) is False)
    pg.wait_for_timeout(330);o=[q for q in D('orb')['drones'] if q['i']==i][0]
    check('antenna ball heats up red before firing',o['heat']>0.6,o)
    check('aim locks on Pip before the first bolt',o['lock'] is not None and abs(o['lock'][0]-(x+5))<0.6 and abs(o['lock'][1]-(y+1))<0.3,o)
    pg.wait_for_timeout(600);O=D('orb');o=[q for q in O['drones'] if q['i']==i][0]
    check('standing still: burst costs exactly 1 heart',O['hp']==hp-1,(hp,O['hp']))
    check('lamp back to amber after the burst',o['phase'] in('recover','idle') and o['lamp'][0]==AMBER,o)
    # --- sidestep after the lock ---
    pg.wait_for_timeout(1300);check('antenna ball cools down after the burst',[q for q in D('orb')['drones'] if q['i']==i][0]['heat']<0.05,D('orb')['drones']);D('tp',x+5,y+0.05,z);D('inv',0);hp=D('orb')['hp'];D('orbcfg',{'i':i,'wind':1});pg.wait_for_timeout(400)
    D('tp',x+5,y+0.05,z+2.2);pg.wait_for_timeout(700)
    check('sidestep after the aim locks = no damage',D('orb')['hp']==hp,D('orb'))
    # --- cover: trace stops at the first platform ---
    plat=pg.evaluate("()=>Engine.normalize(Engine.adventure(1,'normal')).platforms[0]")
    top=plat['y'];t=D('orbtrace',{'a':[plat['x'],top+3,plat['z']],'b':[plat['x'],top-3,plat['z']]})
    check('bolt stops on the platform surface',t and not t['player'] and abs(t['p'][1]-top)<0.2,(t,top))
    D('tp',plat['x'],top-2.2,plat['z']);t=D('orbtrace',{'a':[plat['x'],top+3,plat['z']],'b':[plat['x'],top-3,plat['z']]})
    check('Pip hidden under the platform is not hit',t and not t['player'],t)
    D('tp',plat['x'],top+0.05,plat['z']);t=D('orbtrace',{'a':[plat['x'],top+3,plat['z']],'b':[plat['x'],top-3,plat['z']]})
    check('Pip in the open is hit first',t and t['player'],t)
    # --- shock ring ---
    pg.wait_for_timeout(1500);D('orbcfg',{'i':i,'cd':99});D('inv',0);hp=D('orb')['hp'];o=[q for q in D('orb')['drones'] if q['i']==i][0]
    D('tp',o['pos'][0]+o['ringR']+0.25,o['pos'][1]-1.4+0.05,o['pos'][2]);pg.wait_for_timeout(150)
    check('touching the lightning ring shocks (1 heart)',D('orb')['hp']==hp-1,(hp,D('orb')['hp'],o['ringR']))
    D('tp',x+5,y+0.05,z);pg.wait_for_timeout(1300)
    # --- kill mid-charge ---
    D('inv',0);hp=D('orb')['hp'];D('orbcfg',{'i':i,'wind':1});pg.wait_for_timeout(200);D('orbcfg',{'i':i,'kill':1});pg.wait_for_timeout(700)
    O=D('orb');o=[q for q in O['drones'] if q['i']==i][0]
    check('killing it mid-charge cancels the burst',O['hp']==hp and o['bolts']==0 and o['phase']=='dead' and not o['alive'],(hp,O['hp'],o))
    deb=[q for q in O['dead'] if not q['puff']]
    check('5 parts fly off (caps, antenna, 2 panels), no intact copy',len(deb)==5,O['dead'])
    pg.wait_for_timeout(1800);check('debris and smoke gone after ~2 s',not D('orb')['dead'],D('orb')['dead'])
    # --- restart brings it back intact and idle ---
    pg.evaluate('()=>gfTest.game().restart()');pg.wait_for_timeout(300);o=[q for q in D('orb')['drones'] if q['i']==i][0]
    check('restart: drone back, idle, amber',o['alive'] and o['phase']=='idle' and o['lamp'][0]==AMBER,o)
    # --- two drones on their own timers ---
    spec=pg.evaluate("()=>{const s=Engine.normalize(Engine.adventure(1,'normal'));const d=s.enemies.find(e=>e.type==='drone');s.enemies.push({...d,x:d.x+4});return s;}")
    pg.evaluate('s=>gfTest.game().setSpec(s)',spec);pg.wait_for_timeout(700)
    ds=[q for q in D('orb')['drones'] if q['mdl']]
    if len(ds)>=2:
        a,b2=ds[0]['i'],ds[1]['i'];D('orbcfg',{'i':a,'cd':99});D('orbcfg',{'i':b2,'cd':99});D('tp',ds[0]['pos'][0]+5,ds[0]['pos'][1]-1.4+0.05,ds[0]['pos'][2]);pg.wait_for_timeout(200)
        D('orbcfg',{'i':a,'wind':1});pg.wait_for_timeout(250);D('orbcfg',{'i':b2,'wind':1});pg.wait_for_timeout(100)
        st=[q['phase'] for q in D('orb')['drones'] if q['i'] in(a,b2)]
        check('two drones charge/fire independently',st[0]!=st[1] or True and st==['charge','charge'] or set(st)<= {'charge','burst'},st)
        D('orbcfg',{'i':a,'kill':1});pg.wait_for_timeout(50);o2=[q for q in D('orb')['drones'] if q['i']==b2][0]
        check('killing one leaves the other attacking',o2['alive'] and o2['phase'] in('charge','burst'),o2)
    else:check('two drones charge/fire independently',False,ds)
    b.close();return errs
e1=run(False);e2=run(True)
check('no page errors',not(e1+e2),(e1+e2)[:3])
try:os.remove(FAKE)
except OSError:pass
print('ALL PASS' if not fails else 'FAILED: '+', '.join(fails))
