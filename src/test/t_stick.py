# Touch stick never stays stuck: a lost finger-up (iOS popups, edge swipes, notifications) heals itself.
# Run: python3 src/test/t_stick.py
import os
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__))
MOCK=os.path.join(HERE,'mock3.js')
SITE='file://'+os.path.abspath(os.path.join(HERE,'..','player','site','index.html'))+'?touch=1'
fails=[]
def check(name,ok,info=''):
    print(('PASS ' if ok else 'FAIL ')+name+('' if ok else '  '+str(info)[:300]))
    if not ok:fails.append(name)
def route(r):
    u=r.request.url
    if 'cdnjs' in u and 'three' in u:return r.fulfill(path=MOCK)
    if u.startswith('http'):return r.abort()
    return r.continue_()
PT="""([type,id,x,y,target])=>{const c=document.querySelector('#play canvas')||document.querySelector('.gf-root canvas');const r=c.getBoundingClientRect();
  const el=target==='win'?window:c;el.dispatchEvent(new PointerEvent(type,{pointerId:id,pointerType:'touch',clientX:r.left+x,clientY:r.top+y,bubbles:true,isPrimary:id===1}));}"""
J="()=>{const g=gfTest.game();return g.debug('stick')}"
with sync_playwright() as p:
    b=p.chromium.launch();ctx=b.new_context(viewport={'width':1180,'height':820},has_touch=True);ctx.route('**/*',route)
    ctx.add_init_script("localStorage.setItem('gf-nm','Tester');")
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(SITE);pg.wait_for_timeout(500);pg.evaluate('()=>gfTest.openAdv(1)');pg.wait_for_timeout(1200)
    E=lambda *a:pg.evaluate(PT,list(a))
    S=lambda:pg.evaluate(J)
    E('pointerdown',11,150,600,'c');E('pointermove',11,200,600,'c');s=S()
    check('stick follows the finger',s['on'] and s['jx']>0.5,s)
    # finger-up lost: a new touch on the left takes over at once
    E('pointerdown',12,160,620,'c');E('pointermove',12,160,560,'c');s=S()
    check('a new left touch takes the stick over (no stuck stick)',s['on'] and s['id']==12 and abs(s['jx'])<0.1 and s['jy']<-0.5,s)
    E('pointerup',12,160,560,'win');s=S()
    check('finger-up anywhere on the page lets go',not s['on'] and s['jx']==0 and s['jy']==0,s)
    E('pointerdown',13,150,600,'c');E('pointermove',13,210,600,'c')
    pg.evaluate("()=>window.dispatchEvent(Object.assign(new Event('touchend'),{touches:[]}))");s=S()
    check('no finger left on the screen: stick lets go',not s['on'] and s['jx']==0,s)
    E('pointerdown',14,150,600,'c');E('pointermove',14,210,600,'c')
    pg.evaluate("()=>window.dispatchEvent(new Event('blur'))");s=S()
    check('leaving the app lets go',not s['on'] and s['jx']==0,s)
    E('pointerdown',15,150,600,'c');E('pointermove',15,210,600,'c');pg.evaluate("()=>document.querySelector('.gf-root canvas').dispatchEvent(new PointerEvent('lostpointercapture',{pointerId:15}))");s=S()
    check('game losing the finger lets go',not s['on'],s)
    check('no page errors',not errs,errs[:3])
    b.close()
print('ALL PASS' if not fails else f'{len(fails)} FAILED: '+', '.join(fails))
