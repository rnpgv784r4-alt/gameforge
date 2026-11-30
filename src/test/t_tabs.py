# Launcher tabs: Play / Build / My games / Rooms show the right panels; world cards open the
# builder with that world picked; the big green Play opens the furthest unlocked level.
import os,threading,http.server,socketserver,functools
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__));MOCK=os.path.join(HERE,'mock3.js')
# served over http (file:// pages can lose localStorage across a reload in headless Chromium)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
socketserver.TCPServer.allow_reuse_address=True
_web=socketserver.TCPServer(('127.0.0.1',8777),functools.partial(Q,directory=os.path.abspath(os.path.join(HERE,'..','player','site'))));threading.Thread(target=_web.serve_forever,daemon=True).start()
SITE='http://127.0.0.1:8777/index.html'
fails=[]
def check(n,ok,info=''):
    print(('PASS ' if ok else 'FAIL ')+n+('' if ok else '  '+str(info)[:300]))
    if not ok:fails.append(n)
def route(r):
    u=r.request.url
    if 'cdnjs' in u and 'three' in u:return r.fulfill(path=MOCK)
    if u.startswith('http://127.0.0.1:8777'):return r.continue_()
    if u.startswith('http'):return r.abort()
    return r.continue_()
with sync_playwright() as p:
    b=p.chromium.launch();ctx=b.new_context(viewport={'width':393,'height':852});ctx.route('**/*',route)
    ctx.add_init_script("localStorage.setItem('gf-nm','T');")
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(SITE);pg.wait_for_timeout(800)
    V=lambda sel:pg.is_visible(sel)
    check('starts on Play: adventure + sample, no builder or rooms',V('#advPlay') and V('#playBtn') and not V('#worldCards') and not V('#hostBtn'))
    pg.click('#tabs button[data-t=build]');pg.wait_for_timeout(200)
    check('Build tab: 7 world cards + builder card',pg.locator('.wcard').count()==7 and V('#worldCards') and V('#createBtn') and not V('#advPlay'))
    pg.click('#tabs button[data-t=mine]');pg.wait_for_timeout(200);check('My games tab shows the shelf',V('#shelfEmpty') or V('#shelf'))
    pg.click('#tabs button[data-t=rooms]');pg.wait_for_timeout(200);check('Rooms tab: PvP + friends',V('#pvpHost') and V('#hostBtn') and not V('#advPlay'))
    pg.click('#tabs button[data-t=play]');pg.wait_for_timeout(200)
    check('PvP Arena sword button on Play tab',V('#pvpGo'))
    pg.click('#pvpGo');pg.wait_for_timeout(400);check('PvP button opens Rooms with Start/Join',V('#pvpHost') and V('#pvpJoin'))
    check('no NEW: PvP! burst on Play',pg.evaluate("()=>getComputedStyle(document.getElementById('advPlay'),'::after').content")in('none','normal'))
    pg.reload();pg.wait_for_timeout(800)
    try:pg.wait_for_selector('#hostBtn',state='visible',timeout=4000)
    except Exception:pass
    check('remembers the last tab',V('#hostBtn') and not V('#advPlay'),[pg.evaluate("()=>[document.getElementById('menu').dataset.tab,localStorage.getItem('gf-tab'),location.href]"),V('#hostBtn'),V('#advPlay')])
    pg.click('#tabs button[data-t=build]');pg.wait_for_timeout(200)
    pg.click('.wcard[data-k=candy] .wgo');pg.wait_for_timeout(500)
    check('world card opens the builder with that world picked',pg.evaluate("()=>document.getElementById('hero').dataset.step")=='build' and pg.get_attribute('#optWorld .opt[data-k=candy]','aria-pressed')=='true',pg.get_attribute('#optWorld .opt[data-k=candy]','aria-pressed'))
    check('world cards hide while building',not V('#worldCards'))
    pg.click('#tabs button[data-t=play]');pg.wait_for_timeout(200)
    pg.evaluate("()=>localStorage.setItem('gf-adv',JSON.stringify({l1:{t:40,c:15},diff:'normal'}))")
    pg.click('#advPlay');pg.wait_for_timeout(900)
    check('big Play opens the furthest unlocked level (2)',pg.evaluate("()=>document.getElementById('ttl').textContent").startswith('2'),pg.evaluate("()=>document.getElementById('ttl').textContent"))
    check('no page errors',not errs,errs[:3])
    b.close()
print('ALL PASS' if not fails else 'FAILED: '+', '.join(fails))
