# Lava Leap's giant erupting volcano (models/volcano.glb): placed past the flag along the climb, huge,
# EruptionLoop playing, lava materials glow and flow, a fog-free smoke column you have to look up to see.
# Run: python3 src/test/t_volcano.py   (fake three.js and a fake model loader)
import os, math, json, struct
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__));MOCK=os.path.join(HERE,'mock3.js')
ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
SITE='file://'+os.path.join(ROOT,'src','player','site','index.html')
FAKE=os.path.join(HERE,'_fake_volcano.js')
fails=[]
def check(n,ok,info=''):
    print(('PASS ' if ok else 'FAIL ')+n+('' if ok else '  '+str(info)[:300]))
    if not ok:fails.append(n)
# the real file: a valid model with the EruptionLoop clip and glowing lava materials
b=open(os.path.join(ROOT,'models','volcano.glb'),'rb').read();j=json.loads(b[20:20+struct.unpack('<I',b[12:16])[0]])
check('volcano.glb is a valid model under 2 MB',b[:4]==b'glTF' and len(b)<2*1024*1024,len(b))
check('it has the EruptionLoop animation',any(a.get('name')=='EruptionLoop' for a in j.get('animations',[])))
check('it has glowing lava materials',sum(1 for m in j['materials'] if m.get('emissiveFactor'))>=2)
open(FAKE,'w').write(r"""(function(T){window.__vo={updates:0,plays:0,compiled:0};
 function mat(name,em){const m={name,fog:true,emissive:{r:em,g:em*0.3,b:0},color:{lerp(){this.l=1;return this;}},emissiveIntensity:1,clone(){const c=mat(name,em);return c;}};return m;}
 function vol(){const sc=new T.Group();sc.name='Scene';const rock=mat('Weathered basalt 0',0),lava=mat('Molten orange',1),gold=mat('Liquid gold',1);
  for(const m of [rock,lava,gold,rock]){const o=new T.Mesh(new T.BoxGeometry(1,1,1),m);o.material=m;o.isMesh=true;sc.add(o);}sc.__make=vol;return sc;}
 T.GLTFLoader=class{load(u,ok,_,bad){if(/volcano/.test(u))setTimeout(()=>ok({scene:vol(),animations:[{name:'EruptionLoop',duration:4,tracks:[]}]}),10);else setTimeout(()=>bad(new Error('n/a')),10);}};
 T.SkeletonUtils={clone(o){return o.__make?o.__make():o;}};T.LoopOnce=2200;
 T.AnimationMixer=class{clipAction(c){const a={play(){if(c.name==='EruptionLoop')__vo.plays++;return a;},reset(){return a;},setLoop(){return a;},stop(){return a;},fadeIn(){return a;},fadeOut(){return a;},setEffectiveWeight(){return a;}};return a;}update(){__vo.updates++;}stopAllAction(){}};})(window.THREE);""")
def route(r):
    u=r.request.url
    if 'cdnjs' in u and 'three' in u:return r.fulfill(path=MOCK)
    if 'GLTFLoader' in u:return r.fulfill(path=FAKE)
    if 'SkeletonUtils' in u:return r.fulfill(body='',content_type='text/javascript')
    if u.startswith('http'):return r.abort()
    return r.continue_()
with sync_playwright() as p:
    br=p.chromium.launch();ctx=br.new_context(viewport={'width':1180,'height':820});ctx.route('**/*',route);ctx.add_init_script("localStorage.setItem('gf-nm','Tester');")
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(SITE);pg.wait_for_timeout(500)
    s=pg.evaluate('()=>Engine.normalize(Engine.demo())');L=s['landmark'];G=s['goal'];P0=s['platforms'][0]
    check('Lava Leap has the volcano',L and L['model']=='volcano' and L['scale']==10,L)
    dg=math.hypot(L['x']-G['x'],L['z']-G['z']);ds=math.hypot(L['x']-P0['x'],L['z']-P0['z']);dsg=math.hypot(G['x']-P0['x'],G['z']-P0['z'])
    check('it stands past the flag, straight on along the climb',80<dg<100 and ds>dsg+80,(dg,ds,dsg))
    pg.evaluate('()=>gfTest.play(Engine.demo())');pg.wait_for_timeout(1500)
    D=lambda *a:pg.evaluate('a=>gfTest.game().debug(...a)',list(a))
    i=D('info');ld=i.get('land')
    check('the volcano loads into the level, 10x scale',ld and ld['scale']==10,i.get('land'))
    if ld:
        check('crater is about 60 m up',50<ld['top']-L['y']<65,ld)
        vo=pg.evaluate('()=>window.__vo');check('EruptionLoop is playing',vo['plays']>=1 and vo['updates']>5,vo)
        t0=ld['lavaT'];pg.wait_for_timeout(800);ld2=D('info')['land']
        check('lava keeps flowing (its glow bands move)',ld2['lavaT']>t0,(t0,ld2['lavaT']))
        check('a smoke column rises far above the crater',ld2['smoke']>=30 and ld2['smokeTop']>ld2['top']+40,ld2)
        up=math.degrees(math.atan2(ld2['smokeTop']-G['y'],math.hypot(ld2['x']-G['x'],ld2['z']-G['z'])))
        check(f'standing at the flag you look up {up:.0f} degrees to see the smoke',up>35,up)
    check('status shows ok in the 5-tap check box',D('info')['landSt']=='ok' and 'volcano ok' in str(D('vis').get('volcano','')) or D('vis').get('volcano','').startswith('ok'),D('vis').get('volcano'))
    # every Lava Volcano game gets one (no landmark in the spec): past the flag, clear of the platforms
    sp={'title':'Kid lava game','theme':{'floor':'lava','sky':'#ffb07a','ground':'#5b3a29','light':'sunset'},'player':{},
        'platforms':[{'x':0,'y':0,'z':0,'w':6,'d':6},{'x':0,'y':1,'z':-10,'w':4,'d':4},{'x':6,'y':2,'z':-20,'w':4,'d':4}],'goal':{'x':6,'y':2,'z':-20},'win':'goal'}
    pg.evaluate('s=>gfTest.play(s)',sp);pg.wait_for_timeout(1500);i=D('info')
    check('a kid-made lava game gets the volcano too',i['land'] is not None and i['landSt']=='ok',i.get('landSt'))
    if i['land']:
        dmin=min(math.hypot(p_['x']-i['land']['x'],p_['z']-i['land']['z']) for p_ in sp['platforms'])
        check('...past its flag, clear of every platform',dmin>80 and i['land']['z']<-60,(dmin,i['land']))
    pg.evaluate("()=>gfTest.play(Engine.arena(4,'forge'))");pg.wait_for_timeout(1500);i=D('info')
    check('the Lava Forge battle arena gets it too',i['land'] is not None,i.get('landSt'))
    if i['land']:
        A=pg.evaluate("()=>Engine.normalize(Engine.arena(4,'forge'))")['platforms']
        dmin=min(math.hypot(p_['x']-i['land']['x'],p_['z']-i['land']['z']) for p_ in A)
        check('...out past the arena, clear of every platform',dmin>80,dmin)
    pg.evaluate("()=>gfTest.play(Engine.arena(4,'deck'))");pg.wait_for_timeout(1200)
    check('no volcano where there is no lava',D('info')['land'] is None)
    check('no page errors',not errs,errs[:3])
    br.close()
os.remove(FAKE)
print('ALL PASS' if not fails else f'{len(fails)} FAILED: '+', '.join(fails))
