# Level title card: yellow "LEVEL n" + white short name, above Pip, fades out
import os,sys
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__));MOCK=os.path.join(HERE,'mock3.js')
SITE='file://'+os.path.abspath(os.path.join(HERE,'..','player','site','index.html'))
OUT=sys.argv[1] if len(sys.argv)>1 else '/tmp/title.png'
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
    for vw,vh,dpr in[(393,638,3),(820,1180,2),(1180,820,2)]:
        ctx=b.new_context(viewport={'width':vw,'height':vh},device_scale_factor=dpr);ctx.route('**/*',route)
        ctx.add_init_script("localStorage.setItem('gf-nm','Tester');")
        pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)));pg.goto(SITE);pg.wait_for_timeout(500)
        for n in(1,4):
            pg.evaluate(f'()=>gfTest.openAdv({n})');pg.wait_for_timeout(900)
            r=pg.evaluate("""()=>{const c=document.querySelector('.gf-lt'),g=c.parentNode.getBoundingClientRect(),b=c.getBoundingClientRect(),x=c.getContext('2d');
              const d=x.getImageData(0,0,c.width,c.height).data;let yel=0,wht=0;for(let i=0;i<d.length;i+=4){if(d[i]>240&&d[i+1]>200&&d[i+2]<90)yel++;if(d[i]>245&&d[i+1]>245&&d[i+2]>245)wht++;}
              return{on:c.classList.contains('on'),op:getComputedStyle(c).opacity,top:(b.top-g.top)/g.height,bot:(b.bottom-g.top)/g.height,w:b.width/g.width,yel,wht,toast:document.querySelector('.gf-toast').classList.contains('on'),hud:(document.querySelector('.gf-hud').getBoundingClientRect().bottom-g.top)/g.height}}""")
            tag=f'{vw}x{vh} L{n}: '
            check(tag+'title shows, yellow + white, no long text',r['on'] and r['yel']>200 and r['wht']>100 and not r['toast'],r)
            check(tag+'sits under the HUD and above Pip (ends above 45% of the screen)',r['top']>0.12 and r['bot']<0.45 and r['top']>=r['hud']-0.001 and r['w']<0.8,r)
            if n==1 and vw==393:pg.locator('.gf-lt').screenshot(path=OUT)
            pg.wait_for_timeout(3200)
            check(tag+'fades away after ~2.6 s',not pg.evaluate("()=>document.querySelector('.gf-lt').classList.contains('on')"))
            pg.evaluate('()=>gfTest.game()&&gfTest.game().pause&&0')
        check(f'{vw}x{vh} no page errors',not errs,errs)
        ctx.close()
    b.close()
print('ALL PASS' if not fails else 'FAILED: '+', '.join(fails))
