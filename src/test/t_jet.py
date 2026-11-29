# Double jump: jet-pack flames from Pip's backpack instead of the white blocks
import os
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__));MOCK=os.path.join(HERE,'mock3.js')
SITE='file://'+os.path.abspath(os.path.join(HERE,'..','player','site','index.html'))
fails=[]
def check(n,ok,info=''):
    print(('PASS ' if ok else 'FAIL ')+n+('' if ok else '  '+str(info)[:300]))
    if not ok:fails.append(n)
def route(r):
    u=r.request.url
    if 'cdnjs' in u and 'three' in u:return r.fulfill(path=MOCK)
    if u.startswith('http'):return r.abort()
    return r.continue_()
with sync_playwright() as p:
    b=p.chromium.launch();ctx=b.new_context();ctx.route('**/*',route);ctx.add_init_script("localStorage.setItem('gf-nm','Tester');")
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('console',lambda m:errs.append(m.text) if 'game step' in m.text else None)
    pg.goto(SITE);pg.wait_for_timeout(400);pg.evaluate('()=>gfTest.openAdv(1)');pg.wait_for_timeout(1500)
    D=lambda *a:pg.evaluate('a=>gfTest.game().debug(...a)',list(a))
    D('inv',99);pg.keyboard.down(' ');pg.wait_for_timeout(60);pg.keyboard.up(' ');pg.wait_for_timeout(200)
    j0=D('jet');check('single jump: no flames',j0['t']<=0 and j0['air']==0,j0)
    bits0=j0['bits'];pg.keyboard.down(' ');pg.wait_for_timeout(50);pg.keyboard.up(' ');pg.wait_for_timeout(60)
    j=D('jet');check('double jump: blue thrust glows, no flame puffs',j['air']==1 and j['t']>0.2 and j['cones']==[True,True] and j['puffs']==0,j)
    check('no white blocks on the double jump',j['bits']<=bits0,(bits0,j['bits']))
    pg.wait_for_timeout(800);j=D('jet');check('flames die out',j['t']<=0 and j['cones']==[False,False] and j['puffs']==0,j)
    check('no errors',not errs,errs[:3])
    b.close()
print('ALL PASS' if not fails else 'FAILED: '+', '.join(fails))
