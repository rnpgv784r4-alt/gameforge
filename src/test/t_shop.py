import os
HERE=os.path.dirname(os.path.abspath(__file__))
MOCK=os.path.join(HERE,'mock3.js')
SITE='file://'+os.path.abspath(os.path.join(HERE,'..','player','site','index.html'))
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch();ctx=b.new_context(viewport={'width':1024,'height':700})
    ctx.route('**/*',lambda r: r.fulfill(path=MOCK) if 'three' in r.request.url else (r.abort() if r.request.url.startswith('http') else r.continue_()))
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(SITE);pg.wait_for_timeout(500)
    pg.evaluate("""()=>{const d=document.createElement('div');d.id='T';d.style.cssText='position:fixed;left:0;top:0;width:900px;height:600px;z-index:99';document.body.appendChild(d);
      window.__end=null;window.__g=Engine.create(d,{kind:'shop',title:'Test',shop:{goal:30,time:60,item:'Smoothie',verb:'Blend'}},{onEnd:e=>window.__end=e});}""")
    def tap(sel,i=0):
        pg.evaluate(f"""()=>{{const el=document.querySelectorAll('#T {sel}')[{i}];el.dispatchEvent(new PointerEvent('pointerdown',{{bubbles:true}}));}}""")
    def serve_correct():
        pg.wait_for_function("document.querySelector('#T .gf-order').classList.contains('on')",timeout=6000)
        names=pg.evaluate("[...document.querySelectorAll('#T .gf-order .chip')].map(c=>c.textContent)")
        ings=pg.evaluate("[...document.querySelectorAll('#T .gf-ing span')].map(c=>c.textContent)")
        for n in names: tap('.gf-ing',ings.index(n))
        tap('.gf-act.serve'); msg1=pg.evaluate("document.querySelector('#T .gf-toast').textContent")
        tap('.gf-act.mix'); pg.wait_for_timeout(1000)
        tap('.gf-act.serve'); pg.wait_for_timeout(200)
        return names,msg1,pg.evaluate("document.querySelector('#T .gf-toast').textContent"),pg.evaluate("document.querySelector('#T .gf-coins').textContent")
    print(serve_correct())
    # wrong order
    pg.wait_for_function("document.querySelector('#T .gf-order').classList.contains('on')",timeout=6000)
    tap('.gf-ing',0);tap('.gf-act.mix');pg.wait_for_timeout(1000)
    names=pg.evaluate("[...document.querySelectorAll('#T .gf-order .chip')].map(c=>c.textContent)")
    tap('.gf-act.serve');pg.wait_for_timeout(200)
    print('wrong:',names,pg.evaluate("document.querySelector('#T .gf-toast').textContent"),pg.evaluate("document.querySelector('#T .gf-coins').textContent"))
    print(serve_correct())
    pg.wait_for_timeout(1000)
    print('end',pg.evaluate("window.__end"),pg.evaluate("document.querySelector('#T .gf-end p').textContent"))
    # restart works
    pg.evaluate("document.querySelector('#T .gf-end button').click()");pg.wait_for_timeout(300)
    print('after restart',pg.evaluate("document.querySelector('#T .gf-coins').textContent"),pg.evaluate("__g.state().m"))
    print('errors',errs)
    b.close()
