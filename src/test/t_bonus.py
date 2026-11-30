# All-coins bonus: finishing a level with every coin grants Bubble Shield or Mega Laser at the start of the next.
import os,json
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__));MOCK=os.path.join(HERE,'mock3.js')
SITE='file://'+os.path.abspath(os.path.join(HERE,'..','player','site','index.html'))
fails=[]
def check(n,ok,info=''):
    print(('PASS ' if ok else 'FAIL ')+n+('' if ok else '  '+str(info)[:400]))
    if not ok:fails.append(n)
def route(r):
    u=r.request.url
    if 'cdnjs' in u and 'three' in u:return r.fulfill(path=MOCK)
    if u.startswith('http'):return r.abort()
    return r.continue_()
with sync_playwright() as p:
    b=p.chromium.launch();ctx=b.new_context(viewport={'width':1180,'height':820});ctx.route('**/*',route);ctx.add_init_script("localStorage.setItem('gf-nm','Tester');")
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('console',lambda m:errs.append(m.text) if 'game step' in m.text else None)
    pg.goto(SITE);pg.wait_for_timeout(400)
    D=lambda *a:pg.evaluate('a=>gfTest.game().debug(...a)',list(a))
    sp=lambda n:pg.evaluate(f"()=>Engine.normalize(Engine.adventure({n},'normal'))")
    # --- earning it: collect every coin in Level 1, then fly ---
    pg.evaluate('()=>gfTest.openAdv(1,"normal")');pg.wait_for_timeout(800);s=sp(1);D('inv',99)
    for c in s['coins']:
        for dy in(0.6,1.0,1.4):D('tp',c[0],c[1]-dy,c[2]);pg.wait_for_timeout(40)
    B=D('bonus');check('all coins: gift box appears over the rocket',B['prize']['on'] and B['prize']['vis'],B['prize'])
    g=s['goal'];pg.evaluate("()=>gfTest.game().debug('clearguards')");D('tp',g['x'],g['y']+0.05,g['z'])
    seen=None
    for k in range(40):
        pg.wait_for_timeout(150);B=D('bonus')
        if B['prize']['card'] and not seen:seen=B['prize']
    check('rocket smashes the box and a bonus card shows',seen and seen['kind'] in('shield','laser','jet') and not seen['vis'],seen)
    pg.wait_for_timeout(1500)
    txt=pg.evaluate("()=>document.querySelector('.gf-end p').textContent")
    names={'shield':'Bubble Shield','laser':'Mega Laser','jet':'Jet Flight'}
    check('end screen names the same bonus',seen and names[seen['kind']] in txt,txt)
    pr=json.loads(pg.evaluate("()=>localStorage.getItem('gf-adv')"))
    check('all coins: end screen announces the Level 2 bonus',"All coins! Level 2 bonus" in txt,txt)
    check('bonus saved for Level 2',pr.get('bonus',{}).get('n')==2 and seen and pr['bonus']['k']==seen['kind'],pr.get('bonus'))
    k=pr.get('bonus',{}).get('k');pg.evaluate('()=>gfTest.openAdv(2,"normal")');pg.wait_for_timeout(700);B=D('bonus')
    check('Level 2 starts with that bonus',B['kind']==k and {'shield':B['st']=='on','laser':B['mega'],'jet':B['jet']=='on'}.get(k),B)
    check('bonus used up (not given again)','bonus' not in json.loads(pg.evaluate("()=>localStorage.getItem('gf-adv')")))
    # --- missing a coin: no bonus ---
    pg.evaluate('()=>gfTest.openAdv(1,"normal")');pg.wait_for_timeout(800);D('inv',99);pg.evaluate("()=>gfTest.game().debug('clearguards')");D('tp',g['x'],g['y']+0.05,g['z']);pg.wait_for_timeout(5600)
    check('missing coins = no bonus','bonus' not in json.loads(pg.evaluate("()=>localStorage.getItem('gf-adv')")))
    # --- shield ---
    pg.evaluate('()=>gfTest.openAdv(2,"normal")');pg.wait_for_timeout(700);s=sp(2);B=D('bonus',{'set':'shield'});D('inv',0);hp=B['hp']
    check('bubble shield on at the start',B['st']=='on' and B['frac']<0.2,B)
    pg.evaluate("()=>{const g=gfTest.game();}");
    # hurt Pip directly through a hazard: stand in a meteor zone and let the debug hurt run via a laser-free route -> use the slug/robot touch
    e=[x for x in s['enemies']][0];D('tp',e['x']+0.3,e['y']+0.05,e['z']);pg.wait_for_timeout(600)
    check('shield blocks hits',D('bonus')['hp']==hp,D('bonus'))
    gx,gz=s['goal']['x'],s['goal']['z'];D('inv',99);D('tp',gx*0.55,s['goal']['y']+0.05,gz*0.55)
    pg.wait_for_timeout(300);B=D('bonus');check('past halfway the shield starts fading',B['st'] in('fade','off') and B['frac']>=0.5,B)
    pg.wait_for_timeout(1900);check('then it pops',D('bonus')['st']=='off',D('bonus'))
    # --- mega laser ---
    pg.evaluate('()=>gfTest.openAdv(3,"normal")');pg.wait_for_timeout(1000);s=sp(3);D('bonus',{'set':'laser'});D('inv',99);pg.wait_for_timeout(150);B=D('bonus')
    check('mega laser ready on Pip',B['mega'] and B['gun'],B)
    bs=s['boss'];D('tp',bs['x'],bs['y']+0.05,bs['z']+9);pg.wait_for_timeout(300);n0=D('bonus')['alive']
    pg.evaluate("()=>gfTest.game().debug('brkcfg',{fire:1,ry:Math.PI})");B=D('bonus')
    check('one shot destroys the Sentry boss outright',B['alive']<n0 and not D('info')['locked'],(n0,B,D('info')['locked']))
    check('Mega Laser has 5 shots left after the first',B['mega']==5 and B['gun'],B)
    for k in range(5):pg.evaluate("()=>{const g=gfTest.game();g.debug('brkcfg',{fire:1,ry:Math.PI});}");pg.wait_for_timeout(850)
    B=D('bonus');check('after 6 shots the launcher is thrown away',not B['mega'] and not B['gun'],B)
    pg.evaluate("()=>gfTest.game().debug('brkcfg',{fire:1,ry:Math.PI})");check('next Blast is a normal shot again',D('brk')['shots'][-1:]==[True],D('brk')['shots'])
    # --- jet flight ---
    pg.evaluate('()=>gfTest.openAdv(2,"normal")');pg.wait_for_timeout(800);D('bonus',{'set':'jet'});D('inv',99);pg.wait_for_timeout(300);y0=D('bonus')['y']
    check('jet flight ready',D('bonus')['jet']=='on')
    pg.keyboard.down(' ');pg.wait_for_timeout(60);pg.keyboard.up(' ');pg.wait_for_timeout(150);pg.keyboard.down(' ');pg.wait_for_timeout(1800);B=D('bonus')
    check('double jump + hold Jump: Pip flies and hovers about 2.8 m up',2.2<B['y']-y0<3.3,(y0,B['y']))
    pg.wait_for_timeout(800);B2=D('bonus');check('keeps hovering while held',abs(B2['y']-B['y'])<0.5,(B['y'],B2['y']))
    pg.keyboard.up(' ');pg.wait_for_timeout(250);vy=D('info')['v'][1];check('let go: glides down slowly',-2.6<=vy<0,vy)
    s2=sp(2);D('tp',s2['goal']['x']*0.55,s2['goal']['y']+0.05,s2['goal']['z']*0.55);pg.wait_for_timeout(300)
    check('jet power ends halfway',D('bonus')['jet']=='off',D('bonus'))
    # --- last-coin finder (Level 3) ---
    pg.evaluate('()=>gfTest.openAdv(3,"normal")');pg.wait_for_timeout(900);s3=sp(3);D('inv',99)
    for c in s3['coins'][:-1]:
        for dy in(0.6,1.0,1.4):D('tp',c[0],c[1]-dy,c[2]);pg.wait_for_timeout(25)
    D('tp',s3['coins'][0][0],s3['coins'][0][1]-1,s3['coins'][0][2]);pg.wait_for_timeout(300);L=D('live')
    check('one coin left: gold light beam + arrow show the way',len(L['left'])==1 and L['beam'] and L['arrow'],L)
    # --- Level 4: in-level bonus box pauses the game and loads Pip ---
    pg.evaluate('()=>gfTest.openAdv(4,"normal")');pg.wait_for_timeout(900);s4=sp(4);D('inv',99)
    for c in s4['coins']:
        for dy in(0.6,1.0,1.4):
            if D('live')['mode']=='prize':break
            D('tp',c[0],c[1]-dy,c[2]);pg.wait_for_timeout(25)
    L=D('live');check('Level 4 all coins: game pauses and a bonus box pops up',L['mode']=='prize' and L['live'],L)
    pg.wait_for_timeout(1300);L=D('live');check('box explodes and the bonus card shows',L['boom'] and L['card'],L)
    pg.wait_for_timeout(2800);L=D('live');check('then play resumes with the bonus loaded into Pip',L['mode']=='play' and L['bonus']==L['kind'] and not L['card'],L)
    check('timed bonus in Level 4 (30 s) for shield/jet',L['kind']=='laser' or (L['endT'] and abs(L['endT']-L['runT']-30)<5),L)
    pg.evaluate("()=>localStorage.removeItem('gf-bonbag')");seq=[D('pickbonus') for _ in range(30)]
    check('bonuses cycle: every 3 picks has all three',all(sorted(seq[i:i+3])==['jet','laser','shield'] for i in range(0,30,3)),seq)
    check('never the same bonus twice in a row',all(seq[i]!=seq[i+1] for i in range(29)),seq)
    check('no errors',not errs,errs[:3])
    b.close()
print('ALL PASS' if not fails else 'FAILED: '+', '.join(fails))
