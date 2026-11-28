import os
HERE=os.path.dirname(os.path.abspath(__file__))
MOCK=os.path.join(HERE,'mock3.js')
SITE='file://'+os.path.abspath(os.path.join(HERE,'..','player','site','index.html'))
from playwright.sync_api import sync_playwright
import json
with sync_playwright() as p:
    b=p.chromium.launch();ctx=b.new_context(viewport={'width':1024,'height':700})
    ctx.route('**/*',lambda r: r.fulfill(path=MOCK) if 'three' in r.request.url else (r.abort() if r.request.url.startswith('http') else r.continue_()))
    ctx.add_init_script("localStorage.setItem('gf-nm','Tester');localStorage.setItem('gf-col','#ff0000');")
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(SITE);pg.wait_for_timeout(600)
    res=[]
    for world in ['lava','space','candy','jungle','snow','city','haunted']:
      for kind in ['race','boss','coins','shop']:
        for style in ['cartoon','blocky','neon','retro']:
          for cam in ['third','first']:
            if kind=='shop' and cam=='first':continue
            r=pg.evaluate(f"""()=>{{try{{const s=generate({{world:'{world}',kind:'{kind}',foe:'mix',level:'medium',style:'{style}',cam:'{cam}',seed:7}});
              const d=document.createElement('div');d.style.cssText='position:fixed;left:0;top:0;width:800px;height:500px';document.body.appendChild(d);
              const g=Engine.create(d,s,{{}});const f0=window.__frames||0;return new Promise(res=>setTimeout(()=>{{const st=g.state();const out={{ok:true,kind:s.kind,style:s.style,cam:s.camera,frames:(window.__frames||0)-f0,shopUI:!!d.querySelector('.gf-ing'),fp:d.classList.contains('gf-fp'),st}};g.destroy();d.remove();res(out);}},250));}}catch(e){{return {{ok:false,err:String(e.stack||e)}};}}}}""")
            res.append((world,kind,style,cam,r))
    bad=[x for x in res if not x[4].get('ok') or x[4]['frames']<3]
    print(len(res),'runs, bad:',len(bad))
    for x in bad[:5]:print(x)
    print([x for x in res if x[1]=='shop'][0])
    print([x for x in res if x[3]=='first' and x[1]=='boss'][0])
    print('errors',errs[:5])
    b.close()
