# Sound stops when the app goes to the background (home screen / another app) and comes back after.
# Run: python3 src/test/t_bgsound.py
import os
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__))
MOCK=os.path.join(HERE,'mock3.js')
SITE='file://'+os.path.abspath(os.path.join(HERE,'..','player','site','index.html'))
fails=[]
def check(name,ok,info=''):
    print(('PASS ' if ok else 'FAIL ')+name+('' if ok else '  '+str(info)[:300]))
    if not ok:fails.append(name)
def route(r):
    u=r.request.url
    if 'cdnjs' in u and 'three' in u:return r.fulfill(path=MOCK)
    if u.startswith('http'):return r.abort()
    return r.continue_()
HIDE="""v=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>v?'hidden':'visible'});
  Object.defineProperty(document,'hidden',{configurable:true,get:()=>v});document.dispatchEvent(new Event('visibilitychange'));}"""
A=lambda pg:pg.evaluate("()=>({st:Engine.Audio.state(),mus:Engine.Audio.playing(),asleep:Engine.Audio.asleep()})")
with sync_playwright() as p:
    b=p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required']);ctx=b.new_context(viewport={'width':1180,'height':820});ctx.route('**/*',route)
    ctx.add_init_script("localStorage.setItem('gf-nm','Tester');")
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(SITE);pg.wait_for_timeout(500);pg.mouse.click(600,30);pg.wait_for_timeout(600)
    a=A(pg);check('menu music playing',a['st']=='running' and a['mus']=='arcade',a)
    pg.evaluate(HIDE,True);pg.wait_for_timeout(400);a=A(pg)
    check('menu: going to the home screen stops the sound',a['st']=='suspended' and a['mus'] is None,a)
    pg.evaluate(HIDE,False);pg.wait_for_timeout(600);a=A(pg)
    check('menu: coming back starts the menu music again',a['st']=='running' and a['mus']=='arcade',a)
    pg.evaluate('()=>gfTest.openAdv(1)');pg.wait_for_timeout(1500);a=A(pg);m0=a['mus']
    check('in a level: level music playing',a['st']=='running' and m0 and m0!='arcade',a)
    pg.evaluate(HIDE,True);pg.wait_for_timeout(400);a=A(pg)
    check('in a level: switching apps stops the sound',a['st']=='suspended' and a['mus'] is None,a)
    pg.evaluate(HIDE,False);pg.wait_for_timeout(600);a=A(pg)
    check('in a level: coming back picks the same music up again',a['st']=='running' and a['mus']==m0,a)
    pg.evaluate(HIDE,True);pg.evaluate('()=>window.dispatchEvent(new Event("pagehide"))');pg.wait_for_timeout(300)
    check('pagehide while hidden is fine',A(pg)['st']=='suspended')
    pg.evaluate(HIDE,False);pg.wait_for_timeout(500)
    check('no page errors',not errs,errs[:3])
    b.close()
print('ALL PASS' if not fails else f'{len(fails)} FAILED: '+', '.join(fails))
