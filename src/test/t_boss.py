# Level 4 finale: Dread-Eye boss + two Orbital drones. A stand-in GLTF loader gives the same bone,
# material and clip names as models/dread-eye-boss.glb and models/orbital-drone.glb.
import os,math
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__))
MOCK=os.path.join(HERE,'mock3.js')
SITE='file://'+os.path.abspath(os.path.join(HERE,'..','player','site','index.html'))
fails=[]
def check(n,ok,info=''):
    print(('PASS ' if ok else 'FAIL ')+n+('' if ok else '  '+str(info)[:500]))
    if not ok:fails.append(n)
LOADER=r"""(function(T){
 window.__glb={loads:{},mixers:0,plays:[]};
 function col(){return{r:1,g:1,b:1,copy(){return this;},set(){return this;}};}
 function mat(n,e){return{name:n,color:col(),emissive:col(),emissiveIntensity:e,userData:{},clone(){return mat(n,e);}};}
 class N extends T.Group{constructor(n){super();this.name=n;}}
 function boss(){const sc=new N('Rig');sc.userData.bounds=[-3.2,-3.2,-1.3,3.2,3.2,1.5];const r=new N('Root');sc.add(r);
   ['Hull','ArmorEven','ArmorOdd','Eye','Brow','FireOrbit','PlasmaOrbit','BlueOrbit','Lightning'].forEach(n=>r.add(new N(n)));
   ['Armor | midnight violet','Plating | orange enamel','Iris ember','Plasma cyan','Pupil | obsidian','Molten gold','Lightning gold','Plasma violet'].forEach((n,i)=>{const m=new T.Mesh({},mat(n,n.startsWith('Pupil')||n.startsWith('Armor')||n.startsWith('Plating')?0:2));m.isMesh=true;sc.add(m);});sc.__make=boss;return sc;}
 function drone(){const sc=new N('Rig');sc.userData.bounds=[-0.74,-0.76,-0.46,0.74,0.83,0.51];const r=new N('Root');sc.add(r);
   ['Hull','ArmorEven','ArmorOdd','Eye','Brow','Emitter'].forEach(n=>r.add(new N(n)));const po=new N('PulseOrigin');po.position.set(0,-0.752,0);r.add(po);
   ['Armor | midnight violet','Emitter crimson','Molten gold'].forEach(n=>{const m=new T.Mesh({},mat(n,1));m.isMesh=true;sc.add(m);});sc.__make=drone;return sc;}
 function pip(){const sc=new N('Rig');sc.add(new N('Root'));sc.__make=pip;return sc;}
 const CL={boss:['Idle','Charge','Hit','Defeat'],drone:['Idle','Charge','Pulse','Hit']};
 T.GLTFLoader=class{load(url,ok,_,bad){__glb.loads[url]=(__glb.loads[url]||0)+1;if(window.__noBoss&&/dread|drone/.test(url))return setTimeout(()=>bad(new Error('404')),5);
   const k=/dread/.test(url)?'boss':/drone/.test(url)?'drone':null;
   setTimeout(()=>ok({scene:k==='boss'?boss():k==='drone'?drone():pip(),animations:(CL[k]||['Idle','Run','Jump']).map(n=>({name:n,tracks:[{name:'Root.quaternion'}]}))}),10);}};
 T.SkeletonUtils={clone(o){return o.__make?o.__make():o;}};T.LoopOnce=2200;
 T.AnimationMixer=class{constructor(){__glb.mixers++;}clipAction(c){const a={timeScale:1,reset(){return a;},setEffectiveWeight(){return a;},fadeIn(){return a;},fadeOut(){return a;},play(){__glb.plays.push(c.name);return a;},setLoop(l){a.loop=l;return a;}};return a;}update(){}};
})(window.THREE);"""
open(os.path.join(HERE,'_fake_gltf3.js'),'w').write(LOADER)
def route(r):
    u=r.request.url
    if 'cdnjs' in u and 'three' in u:return r.fulfill(path=MOCK)
    if 'GLTFLoader' in u:return r.fulfill(path=os.path.join(HERE,'_fake_gltf3.js'))
    if 'SkeletonUtils' in u:return r.fulfill(body='',content_type='text/javascript')
    if u.startswith('http'):return r.abort()
    return r.continue_()
def run(noBoss=False):
  with sync_playwright() as p:
    b=p.chromium.launch();ctx=b.new_context(viewport={'width':1180,'height':820});ctx.route('**/*',route)
    ctx.add_init_script("localStorage.setItem('gf-nm','Tester');"+("window.__noBoss=1;" if noBoss else ""))
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(SITE);pg.wait_for_timeout(400)
    D=lambda *a:pg.evaluate('a=>gfTest.game().debug(...a)',list(a))
    pg.evaluate('()=>gfTest.openAdv(4)');pg.wait_for_timeout(1200)
    s=pg.evaluate("()=>Engine.normalize(Engine.adventure(4,'normal'))");core=s['adv']['core'];fy=core['beamY']
    floor=[q for q in s['platforms'] if q.get('drop')][0];top=floor['y']+floor['h']/2 if 'h' in floor else None
    B=D('dread');tag='[fallback] ' if noBoss else ''
    if noBoss:
        check(tag+'no models: simple core and drones still work',B and not B['mdl'] and not any(d['mdl'] for d in B['drones']),B)
    else:
        L=pg.evaluate('()=>__glb.loads')
        check('boss and drone files each load once',L.get('models/dread-eye-boss.glb')==1 and L.get('models/orbital-drone.glb')==1,L)
        check('boss model on the core, drones cloned with PulseOrigin',B['mdl'] and all(d['mdl'] and d['origin'] for d in B['drones']),B)
        check('boss fits the shield (largest half-size 3.5 m)',abs(B['sc']-3.5/3.2)<0.01,B['sc'])
        # play level 4 again from the menu: the shared model shapes must not be freed (that made the boss invisible on iPhone)
        kept=pg.evaluate("()=>{const G=[];for(const k in gfTest.game().debug('glbKeep')||{})G.push(k);return gfTest.game().debug('glbKeep')}")
        check('loaded model shapes are marked keep (not freed on rebuild)',kept and all(kept.values()),kept)
        pg.evaluate('()=>gfTest.openAdv(4)');pg.wait_for_timeout(1200);B2=D('dread')
        check('replaying level 4: boss and drones still have their models',B2['mdl'] and all(d['mdl'] for d in B2['drones']) and not errs,(B2['mdl'],errs[:2]))
        check('boss starts in Idle, drones in Idle',B['anim']=='Idle' and all(d['anim']=='Idle' for d in B['drones']),B)
    st0=pg.evaluate("()=>Engine.normalize(Engine.adventure(4,'normal')).platforms[0]");D('tp',st0['x'],st0['y']+0.05,st0['z']);D('inv',0);hpS=D('dread')['hpP'];D('dcfg',{'atk':0.05,'drones':[0.05,0.3]});pg.wait_for_timeout(1500);B=D('dread')
    check(tag+'no boss or drone attacks while Pip is outside the arena',B['hpP']==hpS and B['atk']['st']=='rest' and not B['rings'] and all(d['st']=='idle' for d in B['drones']),B)
    # stand on the arena floor, 7 m toward the camera side of the left drone
    src=B['drones'][0]['pos'];y0=B['plane']
    def stand(x,z):D('tp',x,y0+0.02,z);pg.wait_for_timeout(120)
    D('dcfg',{'atk':99,'drones':[99,99],'clear':1});D('inv',0)
    stand(src[0]+7,src[2]+2)
    # --- drone ring: 1 s warning, Pulse, ring hits a standing player once ---
    D('dcfg',{'drones':[0.05,99]});pg.wait_for_timeout(250);B=D('dread')
    check(tag+'drone charges first (1 s warning marker)',B['drones'][0]['st']=='charge' and (noBoss or B['drones'][0]['anim']=='Charge'),B['drones'])
    check(tag+'source projected onto the floor under the drone',abs(B['drones'][0]['src'][1]-y0)<0.01 and abs(B['drones'][0]['src'][0]-src[0])<0.05,B['drones'][0])
    pg.wait_for_timeout(900);B=D('dread')
    check(tag+'Pulse releases an expanding ring',len(B['rings'])==1 and B['drones'][0]['st']=='pulse' and (noBoss or B['drones'][0]['anim']=='Pulse'),B)
    check(tag+'ring is low enough to jump (0.45 m up)',B['rings'] and abs(B['rings'][0]['y']-(y0+0.45))<0.01,B['rings'])
    hp0=D('dread')['hpP'];pg.wait_for_timeout(1500);B=D('dread')
    check(tag+'ring hits a standing player (1 heart)',B['hpP']==hp0-1 and B['rings'] and B['rings'][0]['hit'],(hp0,B))
    D('inv',0);pg.wait_for_timeout(300);check(tag+'only one hit per ring',D('dread')['hpP']==hp0-1)
    pg.wait_for_timeout(3500);check(tag+'ring removed after it leaves the arena',len(D('dread')['rings'])==0,D('dread')['rings'])
    # --- jump over the ring ---
    D('inv',0);stand(src[0]+7,src[2]+2);hp0=D('dread')['hpP'];D('dcfg',{'drones':[0.01,99]})
    jumped=False
    for _ in range(300):
        R=D('dread')['rings']
        if R and R[0]['r']>7-1.4-0.0 and not jumped:pg.keyboard.down(' ');pg.wait_for_timeout(60);pg.keyboard.up(' ');jumped=True
        if R and R[0]['r']>9:break
        pg.wait_for_timeout(12)
    pg.wait_for_timeout(800)
    check(tag+'jumping over the ring = no damage',jumped and D('dread')['hpP']==hp0,(jumped,D('dread')))
    # --- swept test: dashing straight through the ring between frames still counts ---
    D('dcfg',{'drones':[0.01,99],'clear':1});D('inv',0);stand(src[0]+12,src[2]);hp0=D('dread')['hpP']
    for _ in range(300):
        R=D('dread')['rings']
        if R and R[0]['r']>4:break
        pg.wait_for_timeout(10)
    D('tp',src[0]+1.5,y0+0.02,src[2]);pg.wait_for_timeout(80)
    check(tag+'crossing the ring between frames still hits (swept)',D('dread')['hpP']==hp0-1,D('dread'))
    pg.wait_for_timeout(2500)
    # --- lightning: lock, dodge, direct hit ---
    D('dcfg',{'drones':[99,99],'clear':1,'atk':99});D('inv',0);px,pz=core['x']+3,core['z']-4;stand(px,pz);hp0=D('dread')['hpP'];D('dcfg',{'atk':0.05})
    pg.wait_for_timeout(200);B=D('dread')
    check(tag+'strike warning locks the spot under Pip',B['atk']['st']=='warn' and abs(B['atk']['tgt'][0]-px)<0.3 and abs(B['atk']['tgt'][2]-pz)<0.3,B['atk'])
    check(tag+'boss plays Charge and eye brightens',noBoss or (B['anim']=='Charge' and B['glow']>0.2),B)
    stand(px-4,pz);pg.wait_for_timeout(900);B=D('dread')
    check(tag+'stepping away dodges the strike',B['hpP']==hp0 and B['atk']['st']=='rest',B)
    D('inv',0);D('dcfg',{'atk':0.05});stand(px,pz);pg.wait_for_timeout(1150);B=D('dread')
    check(tag+'standing still = struck once',B['hpP']==hp0-1,B)
    if not noBoss:check('pupil never brightened',all(v==0 for v in B['pupil']),B['pupil'])
    # --- director: no strike warning while a drone is charging ---
    D('inv',0);D('dcfg',{'drones':[0.01,99],'atk':0.2});pg.wait_for_timeout(500);B=D('dread')
    check(tag+'strike waits while a drone charges',B['drones'][0]['st']=='charge' and B['atk']['st']=='rest',B)
    pg.wait_for_timeout(2600)
    # --- phase 2: rings at platform height, triple strikes below half health ---
    D('dcfg',{'drones':[99,99],'clear':1,'atk':99});D('nodes');pg.wait_for_timeout(3200)
    pad=[q for q in s['platforms'] if q.get('kind')=='shrink'][0]
    B=D('dread');check(tag+'phase 2: rings move to the platform tops',B['phase']==2 and abs(B['plane']-(fy+2.6))<0.01,B['plane'])
    if not noBoss:
        n0=len(pg.evaluate('()=>__glb.plays'));D('dcfg',{'hit':1});pl=pg.evaluate('()=>__glb.plays')[n0:]
        check('core hit plays Hit',('Hit' in pl),pl)
    D('dcfg',{'hp':int(B['hp']*0.4)})
    D('tp',pad['x'],pad['y']+1,pad['z']);D('inv',99);D('dcfg',{'atk':0.05,'drones':[0.6,99]})
    seen=[];held=True
    for _ in range(400):
        B=D('dread');a=B['atk']
        if not seen or seen[-1]!=a['st']:seen.append(a['st'])
        if a['st']!='rest' and a['q']>1 and B['drones'][0]['st']=='charge':held=False
        if len([x for x in seen if x=='strike'])>=3 and a['st']=='rest':break
        pg.wait_for_timeout(10)
    check(tag+'low health: three strikes, each with its own warning',seen[:7]==['rest','warn','strike','warn','strike','warn','strike'] or seen[1:7]==['warn','strike','warn','strike','warn','strike'],seen)
    check(tag+'drones hold their rings during a triple strike',held)
    B0=D('dread');B0['hp']=pg.evaluate("()=>Engine.normalize(Engine.adventure(4,'normal')).adv.core.hp")
    # --- restart restores everything ---
    pg.evaluate('()=>gfTest.game().restart()');pg.wait_for_timeout(300);B=D('dread')
    check(tag+'restart: back to phase 1 with drones home',B and B['phase']==1 and B['hp']==B0['hp'] and all(d['st']=='idle' for d in B['drones']) and not B['rings'],B)
    D('nodes');pg.wait_for_timeout(3000)
    # --- defeat ---
    D('dcfg',{'clear':1});D('core');pg.wait_for_timeout(300);B=D('dread');i=D('info')
    check(tag+'defeat: phase 3, rings cleared, rocket landing',B['phase']==3 and not B['rings'] and i['rocketY'] is not None,(B,i.get('rocketY')))
    if not noBoss:check('boss plays Defeat, drones play Hit',B['anim']=='Defeat' and all(d['anim']=='Hit' for d in B['drones']),B)
    y1=D('dread')['drones'][0]['pos'][1];pg.wait_for_timeout(1800)
    check(tag+'drones fall away',D('dread')['drones'][0]['pos'][1]<y1-1,(y1,D('dread')['drones'][0]['pos']))
    check(tag+'escape rocket unlocked',not D('info')['locked'],D('info')['locked'])
    check(tag+'no page errors',not errs,errs)
    b.close()
try:
    run(False);run(True)
finally:
    try:os.remove(os.path.join(HERE,'_fake_gltf3.js'))
    except OSError:pass
# --- safe-landing check: worst gap between two staggered rings vs. Pip's jumps (g 27, jump 11.85, double 0.9x) ---
def above(t_jumps,h=0.59,g=27,v=11.85):
    # time intervals above h for a jump at 0 then double jump at t_jumps (None = single)
    dt=0.002;y=0;vy=v;t=0;out=[];on=False;dj=t_jumps is None
    while t<3:
        if not dj and t>=t_jumps:vy=v*0.9;dj=True
        vy-=g*dt;y+=vy*dt;t+=dt
        if y<=0:break
        if y>h and not on:on=t;
        if y<=h and on is not False and on:out.append((on,t));on=False
    if on:out.append((on,t))
    return out
single=above(None);dbl=above(0.6)
ws=single[0][1]-single[0][0];wd=dbl[-1][1]-dbl[0][0]
for d,(P,V) in {'easy':(7,5.2),'normal':(5.5,6.5),'hard':(4.6,7.6)}.items():
    worst=0
    for gx in range(-12,13):
        for gz in range(-12,13):
            arr=[]
            for k in range(6):
                for sx,off in((-10,0),(10,P/2)):
                    arr.append(off+k*P+(math.hypot(gx-sx,gz)-0.6)/V)
            arr.sort();gaps=[b2-a2 for a2,b2 in zip(arr,arr[1:])]
            # a gap is awkward when one jump can't cover both rings and there's no time to land and jump again
            for gp in gaps:
                if ws-0.1<gp<ws+0.15:worst=max(worst,gp)
    check(f'{d}: any awkward ring pair is cleared by a double jump ({wd:.2f}s air)',worst<wd-0.1,(worst,ws,wd))
print('\nALL PASS' if not fails else f'\n{len(fails)} FAILED')
