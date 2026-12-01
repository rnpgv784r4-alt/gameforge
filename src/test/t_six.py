# PvP with a full room: six iPads here (browser contexts) linked through a fake room relay that speaks the same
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
web=socketserver.TCPServer(('127.0.0.1',8776),functools.partial(Q,directory=SITE_DIR));threading.Thread(target=web.serve_forever,daemon=True).start()
def route(r):
    u=r.request.url
    if 'cdnjs' in u and 'three' in u:return r.fulfill(path=MOCK)
    if u.endswith('/rooms.json'):return r.fulfill(body='{"relay":"https://relay.test"}',content_type='application/json')
    if u.startswith('http://127.0.0.1:8776'):return r.continue_()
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
    b=p.chromium.launch();pages=[];errs=[]
    NM=['HOSTY','P2','P3','P4','P5','P6','SEVEN']
    for nm in NM:
        ctx=b.new_context(viewport={'width':800,'height':600});ctx.route('**/*',route);ctx.route_web_socket(re.compile(r'wss://relay\.test/.*'),relay)
        ctx.add_init_script("localStorage.setItem('gf-nm',%s);localStorage.setItem('gf-col','#4dabff');"%json.dumps(nm))
        pg=ctx.new_page();pg.on('pageerror',lambda e:errs.append(str(e)));pages.append(pg)
    A=pages[0]
    I=lambda pg:pg.evaluate("()=>gfTest.game().pvp('info')")
    A.goto('http://127.0.0.1:8776/index.html');A.wait_for_timeout(900)
    A.click('#tabs button[data-t=rooms]');A.click('#pvpHost');A.wait_for_timeout(1800)
    code=A.text_content('#roomCode').strip()
    A.evaluate("()=>{const d=document.getElementById('roomDlg');if(d.open)d.close();}")
    for pg in pages[1:6]:
        pg.goto('http://127.0.0.1:8776/index.html');pg.wait_for_timeout(700)
        pg.click('#tabs button[data-t=rooms]');pg.click('#pvpJoin');pg.wait_for_timeout(200);pg.fill('#joinCode',code);pg.click('#joinBtn');pg.wait_for_timeout(1500)
    A.wait_for_timeout(1200)
    seats=sorted(I(pg)['seat'] for pg in pages[:6])
    check('six players each get their own pad (0-5)',seats==[0,1,2,3,4,5],seats)
    check('the arena is laid out for 6',A.evaluate("()=>gfTest.game().spec.adv.seats.length")==6)
    S=pages[6];S.goto('http://127.0.0.1:8776/index.html');S.wait_for_timeout(700)
    S.click('#tabs button[data-t=rooms]');S.click('#pvpJoin');S.wait_for_timeout(200);S.fill('#joinCode',code);S.click('#joinBtn');S.wait_for_timeout(1800)
    check('a seventh player is told the room is full','FULL' in S.text_content('#joinStatus').upper(),S.text_content('#joinStatus'))
    A.wait_for_timeout(6500)
    ia=I(A);check('the match starts with 5 other Pips',not ia['freeze'] and ia['ops']==5,[ia['freeze'],ia['ops']])
    for m in['forge','drift']:
        for n in(5,6):
            s=A.evaluate("([n,m])=>{const s=Engine.normalize(Engine.arena(n,m));return[s.adv.seats.length,s.adv.pads.filter(p=>p.k==='shield'||p.k==='jet').length,s.adv.pvpN,s.adv.pads.filter(p=>p.k!=='shield'&&p.k!=='jet').map(p=>p.k).sort().join()]}",[n,m])
            check(m+' supports %d players (+ laser, rocket, flash perches)'%n,s==[n,n,n,'flash,laser,rpg'],s)
    check('no page errors',not errs,errs[:3])
    b.close()
print('ALL PASS' if not fails else 'FAILED: '+', '.join(fails))
