# Pip's Space Adventure difficulty picker (Easy / Normal / Hard). Run: python3 src/test/t_diff.py
import os
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__))
MOCK=os.path.join(HERE,'mock3.js')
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
    b=p.chromium.launch();ctx=b.new_context(viewport={'width':1180,'height':820});ctx.route('**/*',route)
    ctx.add_init_script("localStorage.setItem('gf-nm','Tester');")
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(SITE);pg.wait_for_timeout(500)
    sp=lambda n,d:pg.evaluate(f"()=>Engine.normalize(Engine.adventure({n},'{d}'))")
    e,nm,h=[sp(4,x) for x in ('easy','normal','hard')]
    check('hearts 7 / 5 / 3',[x['player']['hp'] for x in (e,nm,h)]==[7,5,3],[x['player']['hp'] for x in (e,nm,h)])
    check('Core gets tougher',e['adv']['core']['hp']<nm['adv']['core']['hp']<h['adv']['core']['hp'])
    check('asteroid lanes faster on hard',abs(h['adv']['streams'][0]['speed'])>abs(nm['adv']['streams'][0]['speed'])>abs(e['adv']['streams'][0]['speed']))
    check('crumbling grid: more time on easy',e['adv']['collapseT']>nm['adv']['collapseT']>h['adv']['collapseT'])
    check('stand-still timer: more time on easy',e['adv']['stillT']>nm['adv']['stillT']>h['adv']['stillT'])
    check('falling costs a heart: easy never, normal L4, hard L3+',[sp(3,'easy')['adv']['fallHurt'],sp(4,'easy')['adv']['fallHurt'],sp(3,'normal')['adv']['fallHurt'],sp(4,'normal')['adv']['fallHurt'],sp(3,'hard')['adv']['fallHurt']]==[False,False,False,True,True])
    l2=[sp(2,x)['adv']['debris'][0]['every'] for x in ('easy','normal','hard')]
    check('meteors more often on hard',l2[0]>l2[1]>l2[2],l2)
    l3=[sp(3,x) for x in ('easy','normal','hard')]
    check('laser gates: longer safe gaps on easy',l3[0]['adv']['lasers'][0]['off']>l3[1]['adv']['lasers'][0]['off']>l3[2]['adv']['lasers'][0]['off'])
    check('Sentry hp 10 / 14 / 18',[x['boss']['hp'] for x in l3]==[10,14,18],[x['boss']['hp'] for x in l3])
    check('normal is unchanged (titles)',nm['title']=='4 · Dread-Eye' and h['title']=='4 · Dread-Eye (Hard)')
    # picker on the card
    check('picker shows Normal selected by default',pg.evaluate("()=>document.querySelector('#advDiff button.on').dataset.d")=='normal')
    pg.click("#advDiff button[data-d='hard']");pg.wait_for_timeout(100)
    check('picking Hard is remembered',pg.evaluate("()=>JSON.parse(localStorage.getItem('gf-adv')).diff")=='hard')
    pg.click('#advLv .lv');pg.wait_for_timeout(600)
    check('level opens on Hard',pg.evaluate("()=>document.getElementById('ttl').textContent")=='1 · Space Jump (Hard)' and pg.evaluate("()=>gfTest.game().state().hp")==3,pg.evaluate("()=>[document.getElementById('ttl').textContent,gfTest.game().state()]"))
    # beat it on hard -> saved under hard, level 2 unlocks for every difficulty
    s=sp(1,'hard');g=s['goal'];pg.evaluate("()=>gfTest.game().debug('clearguards')");pg.evaluate(f"()=>gfTest.game().debug('tp',{g['x']},{g['y']+0.05},{g['z']})");pg.wait_for_timeout(5600)
    pr=pg.evaluate("()=>JSON.parse(localStorage.getItem('gf-adv'))")
    check('Hard time saved separately',('hard_l1' in pr) and ('l1' not in pr),list(pr.keys()))
    pg.evaluate("()=>gfTest.game().debug('tp',0,0.05,0)");pg.click('#menuBtn');pg.wait_for_timeout(300)
    pg.click("#advDiff button[data-d='easy']");pg.wait_for_timeout(100)
    tiles=pg.evaluate("()=>[...document.querySelectorAll('#advLv .lv')].map(b=>[b.disabled,b.classList.contains('done')])")
    check('Level 2 unlocked on Easy too; Level 1 not marked done on Easy',tiles[1][0]==False and tiles[0][1]==False,tiles)
    # old saves (before difficulty existed) count as Normal
    # (headless Chromium sometimes drops a file:// localStorage write across a reload; retry the setup, not the check)
    for _ in range(3):
        pg.evaluate("()=>localStorage.setItem('gf-adv',JSON.stringify({l1:{t:40,c:9},l2:{t:60,c:9}}))");pg.reload();pg.wait_for_timeout(1200)
        if pg.evaluate("()=>localStorage.getItem('gf-adv')"):break
    tiles=pg.evaluate("()=>[...document.querySelectorAll('#advLv .lv')].map(b=>[b.disabled,b.classList.contains('done')])")
    check('earlier progress shows as Normal',tiles[0][1] and tiles[1][1] and not tiles[2][0],(tiles,pg.evaluate("()=>localStorage.getItem('gf-adv')")))
    check('no page errors',not errs,errs)
    b.close()
print('ALL PASS' if not fails else 'FAILED: '+', '.join(fails))
