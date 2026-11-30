# Cool mode: phones (small screens) run about 30 frames a second without SSAO; iPads keep full speed.
import os,sys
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
    b=p.chromium.launch();res={}
    for name,vw,vh in[('phone',393,852),('ipad',820,1180)]:
        ctx=b.new_context(viewport={'width':vw,'height':vh},screen={'width':vw,'height':vh});ctx.route('**/*',route)
        ctx.add_init_script("localStorage.setItem('gf-nm','T');")
        pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('console',lambda m:errs.append(m.text) if 'failed to start' in m.text else None)
        pg.goto(SITE);pg.wait_for_timeout(600);pg.evaluate('()=>gfTest.openAdv(1)');pg.wait_for_timeout(800)
        a=pg.evaluate("()=>gfTest.game().debug('cool')");pg.wait_for_timeout(2000);z=pg.evaluate("()=>gfTest.game().debug('cool')")
        res[name]=(a,(z['steps']-a['steps'])/2.0,errs)
    ph,ip=res['phone'],res['ipad']
    check('phone is in cool mode without SSAO',ph[0]['cool'] and not ph[0]['ssao'],ph[0])
    check('phone runs about 30 frames a second',20<=ph[1]<=34,ph[1])
    check('iPad keeps the full look',not ip[0]['cool'] and ip[0]['ssao'],ip[0])
    check('iPad runs faster than the phone',ip[1]>ph[1]*1.4,[ip[1],ph[1]])
    check('no page errors',not ph[2] and not ip[2],ph[2]+ip[2])
    b.close()
print('ALL PASS' if not fails else 'FAILED: '+', '.join(fails))
