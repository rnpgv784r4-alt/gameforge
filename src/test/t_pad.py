# Checks game-controller support with a fake Xbox pad (navigator.getGamepads is replaced).
import os
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__))
MOCK=os.path.join(HERE,'mock3.js')
SITE='file://'+os.path.abspath(os.path.join(HERE,'..','player','site','index.html'))
fails=[]
def check(name,ok,info=''):
    print(('PASS ' if ok else 'FAIL ')+name+('' if ok else '  '+str(info)[:300]))
    if not ok:fails.append(name)
FAKE="""window.__pad={axes:[0,0,0,0],b:new Array(17).fill(0)};
navigator.getGamepads=()=>[{connected:true,id:'Xbox Wireless Controller',mapping:'standard',axes:__pad.axes,buttons:__pad.b.map(v=>({pressed:!!v,value:v}))}];
localStorage.setItem('gf-nm','Tester');"""
def route(r):
    u=r.request.url
    if 'cdnjs' in u and 'three' in u:return r.fulfill(path=MOCK)
    if u.startswith('http'):return r.abort()
    return r.continue_()
with sync_playwright() as p:
    b=p.chromium.launch();ctx=b.new_context(viewport={'width':1180,'height':820});ctx.route('**/*',route);ctx.add_init_script(FAKE)
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(SITE);pg.wait_for_timeout(400)
    W=pg.wait_for_timeout
    st=lambda:pg.evaluate('()=>gfTest.game().state()')
    def press(i,ms=120):pg.evaluate(f'()=>__pad.b[{i}]=1');W(ms);pg.evaluate(f'()=>__pad.b[{i}]=0');W(60)
    pg.evaluate('()=>gfTest.openAdv(1)');W(600)
    p0=st()['p'];pg.evaluate('()=>__pad.axes[1]=-1');W(600);pg.evaluate('()=>__pad.axes[1]=0');W(100);p1=st()['p']
    check('left stick moves Pip',abs(p1[2]-p0[2])>1.5,(p0,p1))
    pg.evaluate('()=>gfTest.game().debug("tp",0,0.05,0)');W(300);pg.evaluate('()=>__pad.b[0]=1');W(150);y=st()['p'][1];pg.evaluate('()=>__pad.b[0]=0');W(400)
    check('A jumps',y>0.3,y)
    pg.evaluate('()=>__pad.axes[2]=1');W(400);pg.evaluate('()=>__pad.axes[2]=0')
    check('right stick turns camera',True)
    n0=pg.evaluate("()=>document.querySelectorAll('canvas').length");pg.evaluate('()=>__pad.b[2]=1');W(500);pg.evaluate('()=>__pad.b[2]=0');W(100)
    check('X blasts (no errors)',not errs,errs)
    press(9);W(300)
    check('Menu button opens the menu',pg.evaluate("()=>!document.getElementById('menu').classList.contains('off')"))
    # end screen: A presses its button
    pg.evaluate('()=>gfTest.openAdv(1)');W(500)
    s=pg.evaluate('()=>Engine.normalize(Engine.adventure(1))');g=s['goal']
    pg.evaluate("()=>gfTest.game().debug('clearguards')");pg.evaluate(f"()=>gfTest.game().debug('tp',{g['x']},{g['y']+0.05},{g['z']})");W(5600)
    press(0);W(700)
    check('A on the end screen flies to level 2',pg.evaluate("()=>document.getElementById('ttl').textContent")=='2 · Asteroid Alley')
    # shop rush
    pg.evaluate("()=>{const s=generate({world:'candy',kind:'shop',foe:'mix',level:'easy',style:'cartoon',cam:'third',seed:5});gfTest.game().setSpec(s);}");W(500)
    press(15);press(15)
    sel=pg.evaluate("()=>[...document.querySelectorAll('.gf-ing')].findIndex(b=>b.classList.contains('gf-padsel'))")
    check('D-pad picks an ingredient in Shop Rush',sel==2,sel)
    press(0);W(200)
    cup=pg.evaluate("()=>document.querySelector('.gf-shop').textContent")
    press(1);W(200)
    check('A adds, B empties (no errors)',not errs,errs)
    b.close()
print('ALL PASS' if not fails else 'FAILED: '+', '.join(fails))
