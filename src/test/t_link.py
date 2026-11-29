# Home page: space adventure card comes first; #play=space&diff=..&level=.. opens it directly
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
    b=p.chromium.launch()
    def page(url,name=True):
        ctx=b.new_context(viewport={'width':820,'height':1180});ctx.route('**/*',route)
        if name:ctx.add_init_script("localStorage.setItem('gf-nm','Tester');")
        pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)));pg.goto(url);pg.wait_for_timeout(900);return pg,errs
    pg,errs=page(SITE)
    order=pg.evaluate("()=>[...document.querySelectorAll('#menu section.card')].map(s=>s.className)")
    check('space adventure is the first card on the home page',order and 'advcard' in order[0],order)
    top=pg.evaluate("()=>document.querySelector('.advcard').getBoundingClientRect().top")
    check('visible without scrolling on an iPad',top<700,top)
    st=lambda pg:pg.evaluate("()=>{const g=gfTest.game();return g?{m:g.state().m,core:!!g.debug('info').core,hp:g.debug('info').hp}:null}")
    pg,errs=page(SITE+'#play=space&diff=hard')
    s=st(pg);check('link opens Level 1 straight away',s and s['m']!='menu' and not s['core'],s)
    check('link sets the difficulty (Hard = 3 hearts)',pg.evaluate("()=>JSON.parse(localStorage.getItem('gf-adv')).diff")=='hard' and s and s['hp']==3,s)
    check('link is removed from the address bar after use','#' not in pg.url,pg.url)
    pg,errs2=page(SITE+'#play=space&level=4')
    s=st(pg);check('locked level in the link falls back to Level 1',s and not s['core'],s)
    pg,errs3=page(SITE+'?debug=1#play=space&level=4')
    s=st(pg);check('with ?debug=1 the link can jump to Level 4 (boss)',s and s['core'],s)
    pg,errs4=page(SITE+'#play=space',name=False)
    check('asks who is playing first if no name yet',pg.evaluate("()=>{const d=document.getElementById('whoDlg');return !!(d&&d.open)}"),None)
    check('no page errors',not(errs+errs2+errs3+errs4),errs+errs2+errs3+errs4)
    b.close()
print('ALL PASS' if not fails else 'FAILED: '+', '.join(fails))
