# PvP arenas: Lava Forge + Asteroid Drift with two iPads (host + guest). Checks the picker, both iPads
# build the same arena, Tesla gates, eruptions burn players on the low ring (not on high pads), low gravity,
# sudden-death crumbling, respawning on the centre rock when your pad is gone, Forge volcanoes with flowing
# lava, Drift floaters, and smashing / regrowing asteroids (host counts the hits).
# (Shares its fake relay with t_pvp.) (browser contexts) linked through a fake room relay that speaks the same
# protocol as the Room class in player/ai/worker.js. Checks waiting -> 3-2-1 -> fight, hits decided by the
# player who gets hit, last one standing wins, rematch, power-up grab + 30 s respawn (shortened here), shield blocks, falls.
import os,json,threading,http.server,socketserver,functools,re
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__));SRC=os.path.dirname(HERE)
SITE_DIR=os.path.join(SRC,'player','site');MOCK=os.path.join(HERE,'mock3.js')
fails=[]
def check(n,ok,info=''):
    print(('PASS ' if ok else 'FAIL ')+n+('' if ok else '  '+str(info)[:400]))
    if not ok:fails.append(n)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
socketserver.TCPServer.allow_reuse_address=True
web=socketserver.TCPServer(('127.0.0.1',8778),functools.partial(Q,directory=SITE_DIR));threading.Thread(target=web.serve_forever,daemon=True).start()
def route(r):
    u=r.request.url
    if 'cdnjs' in u and 'three' in u:return r.fulfill(path=MOCK)
    if u.endswith('/rooms.json'):return r.fulfill(body='{"relay":"https://relay.test"}',content_type='application/json')
    if u.startswith('http://127.0.0.1:8778'):return r.continue_()
    if u.startswith('http'):return r.abort()
    return r.continue_()
# ---- fake relay (same rules as worker.js Room) ----
ROOMS={}
NID=[0]
def relay(ws):
    m=re.search(r'/room/([A-Z]+)\?role=(\w+)',ws.url);code,role=m.group(1),m.group(2)
    R=ROOMS.setdefault(code,{'host':None,'joins':{}})
    if role=='host':
        R['host']=ws;ws.send(json.dumps({'t':'_ok'}))
        def hm(msg):
            d=json.loads(msg)
            if d.get('t')=='_kick':
                j=R['joins'].pop(d.get('to'),None)
                if j:j.close()
                return
            for jid,j in list(R['joins'].items()):
                if d.get('to')=='*' or d.get('to')==jid:j.send(json.dumps(d.get('d')))
        ws.on_message(hm)
    else:
        if not R['host']:ws.send(json.dumps({'t':'_nohost'}));return
        NID[0]+=1;jid='g%d'%NID[0];R['joins'][jid]=ws;ws.send(json.dumps({'t':'_ok','id':jid}))
        R['host'].send(json.dumps({'t':'_joined','from':jid}))
        def jm(msg):
            d=json.loads(msg)
            if R['host']:R['host'].send(json.dumps({'from':jid,'d':d.get('d')}))
        ws.on_message(jm)
with sync_playwright() as p:
    b=p.chromium.launch();errs=[]
    def two(pick):
        pages=[]
        for nm in['HOSTY','GUESTY']:
            ctx=b.new_context(viewport={'width':1180,'height':820});ctx.route('**/*',route);ctx.route_web_socket(re.compile(r'wss://relay\.test/.*'),relay)
            ctx.add_init_script("localStorage.setItem('gf-nm',%s);localStorage.setItem('gf-pvpmap',%s);"%(json.dumps(nm),json.dumps(pick)))
            pg=ctx.new_page();pg.on('pageerror',lambda e:errs.append(str(e)));pages.append(pg)
        A,B=pages
        A.goto('http://127.0.0.1:8778/index.html');A.wait_for_timeout(900);A.click('#tabs button[data-t=rooms]')
        A.evaluate("()=>{gfPvp.PV.eruptMs=2500;gfPvp.PV.doomAt=1500;gfPvp.PV.doomEvery=400;gfPvp.PV.portal=600000}")
        A.click('#pvpHost');A.wait_for_timeout(1600);code=A.text_content('#roomCode').strip()
        A.evaluate("()=>{const d=document.getElementById('roomDlg');if(d.open)d.close();}")
        B.goto('http://127.0.0.1:8778/index.html');B.wait_for_timeout(900);B.click('#tabs button[data-t=rooms]');B.click('#pvpJoin');B.wait_for_timeout(300);B.fill('#joinCode',code);B.click('#joinBtn')
        B.wait_for_timeout(2200)
        return A,B
    I=lambda pg:pg.evaluate("()=>gfTest.game().pvp('info')")
    D=lambda pg,*a:pg.evaluate('a=>gfTest.game().debug(...a)',list(a))
    # ---- picker ----
    A,B=two('forge')
    check('arena picker shows 4 cards',A.locator('#arenaPick .opt').count()==4)
    check('picked arena is highlighted',A.get_attribute('#arenaPick .opt[data-k=ar-forge]','aria-pressed')=='true')
    ia,ib=I(A),I(B)
    check('both iPads build Lava Forge',ia['map']=='forge' and ib['map']=='forge',[ia['map'],ib['map']])
    check('countdown names the arena','LAVA FORGE' in A.text_content('.gf-pvpbig').upper(),A.text_content('.gf-pvpbig'))
    check('Lava Forge has Tesla gates',ia['lasers']==2,ia['lasers'])
    check('spires rise out of the lava on both iPads (same layout)',ia['spires']>=12 and ia['spires']==ib['spires'],[ia['spires'],ib['spires']])
    A.wait_for_timeout(6500);ia,ib=I(A),I(B);check('Forge round starts',not ia['freeze'] and not ib['freeze'])
    check('lava runs down the volcanoes',ia['flowing'],ia['flowing'])
    # guest stands on the low ring, host on its high start pad
    D(B,'tp',12,0.05,0);A.wait_for_timeout(600);ib=I(B);check('guest stands on the low ring',ib['ground'] is not None and ib['ground']<0.75,ib['ground'])
    hp0,hpA0=I(B)['hp'],I(A)['hp']
    ok=False
    for _ in range(30):
        A.wait_for_timeout(250)
        if I(B)['warn'] or I(B)['erupting']:ok=True;break
    check('eruption starts on the guest iPad too',ok)
    B.wait_for_timeout(3200);D(B,'tp',12,0.05,0);B.wait_for_timeout(300)
    check('eruption burns the player on the low ring',I(B)['hp']<hp0,[hp0,I(B)['hp']])
    check('host on the high pad is safe',I(A)['hp']==hpA0,[hpA0,I(A)['hp']])
    A.screenshot(path='/tmp/arena_forge.png')
    A.context.close();B.context.close()
    # ---- drift ----
    A,B=two('drift')
    ia,ib=I(A),I(B)
    check('both iPads build Asteroid Drift',ia['map']=='drift' and ib['map']=='drift',[ia['map'],ib['map']])
    check('Drift has low gravity',ia['gravity']<3,ia['gravity'])
    check('Drift has crumble rocks (incl. start pads)',len(ia['doom'])>=8,len(ia['doom']))
    check('Drift has floating rocks to ride (2 across, 2 up and down)',ia['movers']>=4,ia['movers'])
    check('every asteroid can be smashed (centre, rings, floaters, pads)',len(ia['rocks'])>=len(ia['doom'])+8 and len(ia['rocks'])==len(ib['rocks']),[len(ia['rocks']),len(ia['doom'])])
    A.evaluate("()=>{gfPvp.PV.doomAt=60000}")
    A.wait_for_timeout(6500)
    hpm=A.evaluate("()=>gfTest.game().pvp('rockHp')");ci=hpm.index(6)
    for _ in range(5):B.evaluate("i=>gfPvp.pvEvent({t:'rhit',i})",ci);B.wait_for_timeout(120)
    B.wait_for_timeout(400);check('5 blasts: centre rock still there',I(A)['rocks'][ci]==1 and I(B)['rocks'][ci]==1)
    B.evaluate("i=>gfPvp.pvEvent({t:'rhit',i})",ci);B.wait_for_timeout(600)
    check('6th blast smashes the centre rock on both iPads',I(A)['rocks'][ci]==0 and I(B)['rocks'][ci]==0,[I(A)['rocks'][ci],I(B)['rocks'][ci]])
    A.evaluate("i=>{gfPvp.PV.grow[i]=performance.now()}",ci);A.wait_for_timeout(700)
    check('smashed rock grows back on both iPads',I(A)['rocks'][ci]==1 and I(B)['rocks'][ci]==1)
    A.evaluate("()=>{gfPvp.PV.ev=performance.now()+300}")
    A.wait_for_timeout(3500)
    ia,ib=I(A),I(B)
    ga,gb=sum(1 for x in ia['doom'] if x),sum(1 for x in ib['doom'] if x)
    check('sudden death: outer rocks crumbling',ga>=3,ia['doom'])
    check('guest sees the same rocks crumbling',ia['doom']==ib['doom'] or abs(ga-gb)<=1,[ia['doom'],ib['doom']])
    A.wait_for_timeout(5000);ib=I(B)
    if all(x==2 for x in ib['doom']):
        D(B,'tp',40,-60,0);B.wait_for_timeout(700);ib=I(B)
        check('with the pads gone you respawn on the centre rock',abs(ib['p'][0])<1.5 and abs(ib['p'][2])<1.5 and ib['p'][1]>-1,ib['p'])
    else:check('all outer rocks gone after a while',False,ib['doom'])
    A.screenshot(path='/tmp/arena_drift.png')
    check('no page errors',not errs,errs[:3])
    b.close()
web.shutdown()
print('ALL PASS' if not fails else 'FAILED: '+', '.join(fails))
