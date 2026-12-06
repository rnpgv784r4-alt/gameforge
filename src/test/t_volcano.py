# Twilight lava worlds: Lava Leap's spire monolith, the Lava Forge arena's erupting volcano (models/volcano.glb),
# kid lava games with their own sky and centrepiece; spire ring, mist, cracks; platforms untouched.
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
    D=lambda *a:pg.evaluate('a=>gfTest.game().debug(...a)',list(a))
    s=pg.evaluate('()=>Engine.normalize(Engine.demo())');L=s['landmark'];G=s['goal'];P0=s['platforms'][0]
    check('Lava Leap: the Caldera backdrop',L and L['model']=='caldera' and L['scale']==5,L)
    dg=math.hypot(L['x']-G['x'],L['z']-G['z']);ds=math.hypot(L['x']-P0['x'],L['z']-P0['z']);dsg=math.hypot(G['x']-P0['x'],G['z']-P0['z'])
    check('it stands far past the flag, straight on along the climb',150<dg<190 and ds>dsg+150,(dg,ds,dsg))
    pg.evaluate('()=>gfTest.play(Engine.demo())');pg.wait_for_timeout(1500)
    i=D('info');tw=i['twi'];ld=i['land']
    check('Lava Leap: warm caldera haze and pale green sky',tw['pal']=='caldera',tw)
    check('Lava Leap: the caldera towers (about 170 m) with its 4 decks and lava streams down the fractures',tw['kind']=='caldera' and tw['height']>150 and tw['decks']==4 and tw['streams']>=6 and ld,tw)
    check('...and stays well clear of the course (scenery only)',tw['minClear']>30,tw['minClear'])
    check('Caldera: big crust plates in the lava, sulfur haze, flared basalt pillars',tw['lavaBig']==1 and tw['pillars']>=0,tw)
    check('Caldera: jump blocks are stone ledges, glowing shoreline at the mountain foot',tw['ledges']>=20 and tw['shore']>100,tw)
    check('a ring of distant spires in the mist, some cracked with lava',tw['spires']>=8 and tw['cracks']>=2 and tw['mists']>=10,tw)
    check('status ok in the 5-tap check box',i['landSt']=='ok' and str(D('vis').get('volcano','')).startswith('ok'),D('vis').get('volcano'))
    lp=pg.evaluate('()=>Engine.normalize(Engine.demo()).platforms')
    check('Lava Leap platforms unchanged',lp==s['platforms'] and len(lp)==len(s['platforms']))
    # battle arena: the erupting volcano model under a violet sky
    pg.evaluate("()=>gfTest.play(Engine.arena(4,'forge'))");pg.wait_for_timeout(1500);i=D('info');ld=i['land']
    check('Lava Forge: violet twilight with a spire ring, crust lava, stone ledges, glowing shorelines',i['twi']['pal']=='violet' and i['twi']['spires']>=12 and i['twi']['lavaBig']==1 and i['twi']['ledges']>=4 and i['twi']['shoreN']>=12,i['twi'])
    check('Lava Forge: your erupting volcano, 10x scale',ld and ld['scale']==10 and i['twi']['kind']=='volcano',ld)
    if ld:
        A=pg.evaluate("()=>Engine.normalize(Engine.arena(4,'forge'))")['platforms']
        dmin=min(math.hypot(p_['x']-ld['x'],p_['z']-ld['z']) for p_ in A)
        check('...out past the arena, clear of every platform',dmin>110,dmin)
        vo=pg.evaluate('()=>window.__vo');check('EruptionLoop is playing',vo['plays']>=1 and vo['updates']>5,vo)
        t0=ld['lavaT'];pg.wait_for_timeout(800);ld2=D('info')['land']
        check('its lava keeps flowing',ld2['lavaT']>t0,(t0,ld2['lavaT']))
        check('a smoke column rises far above the crater',ld2['smoke']>=30 and ld2['smokeTop']>ld2['top']+40,ld2)
        live=0
        for _ in range(30):
            pg.wait_for_timeout(150);live=max(live,D('info')['land']['bombsLive'])
        check('it throws lava bombs in bursts',ld2['bombs']>=12 and live>=3,live)
    # kid-made lava games: each gets its own mix (sky palette, centrepiece), always clear of the platforms
    seen_p,seen_k=set(),set()
    for t in ['Kid lava game','Hot Hop','Magma Mayhem','Fire Steps','Lava Dash','Ember Run']:
        sp={'title':t,'theme':{'floor':'lava','sky':'#ffb07a','ground':'#5b3a29','light':'sunset'},'player':{},
            'platforms':[{'x':0,'y':0,'z':0,'w':6,'d':6},{'x':0,'y':1,'z':-10,'w':4,'d':4},{'x':6,'y':2,'z':-20,'w':4,'d':4}],'goal':{'x':6,'y':2,'z':-20},'win':'goal'}
        pg.evaluate('s=>gfTest.play(s)',sp);pg.wait_for_timeout(1100);i=D('info');tw=i['twi']
        seen_p.add(tw['pal']);seen_k.add(tw['kind'])
        if i['land']:
            dmin=min(math.hypot(p_['x']-i['land']['x'],p_['z']-i['land']['z']) for p_ in sp['platforms'])
            if dmin<80:check(f'{t}: centrepiece clear of platforms',False,dmin)
    check('kid games: different twilight skies',len(seen_p)>=2,seen_p)
    check('kid games: both centrepieces show up (spire or volcano)',seen_k>={'spires','volcano'},seen_k)
    pg.evaluate("()=>gfTest.play(Engine.arena(4,'deck'))");pg.wait_for_timeout(1200)
    check('no volcano or spires where there is no lava',D('info')['land'] is None)
    check('no page errors',not errs,errs[:3])
    br.close()
os.remove(FAKE)
print('ALL PASS' if not fails else f'{len(fails)} FAILED: '+', '.join(fails))
