# PvP arena: up to three iPads here (browser contexts) linked through a fake room relay that speaks the same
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
web=socketserver.TCPServer(('127.0.0.1',8775),functools.partial(Q,directory=SITE_DIR));threading.Thread(target=web.serve_forever,daemon=True).start()
def route(r):
    u=r.request.url
    if 'cdnjs' in u and 'three' in u:return r.fulfill(path=MOCK)
    if u.endswith('/rooms.json'):return r.fulfill(body='{"relay":"https://relay.test"}',content_type='application/json')
    if u.startswith('http://127.0.0.1:8775'):return r.continue_()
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
    for nm in['HOSTY','GUESTY','THIRD']:
        ctx=b.new_context(viewport={'width':1180,'height':820});ctx.route('**/*',route);ctx.route_web_socket(re.compile(r'wss://relay\.test/.*'),relay)
        ctx.add_init_script("localStorage.setItem('gf-nm',%s);localStorage.setItem('gf-col','#4dabff');"%json.dumps(nm))
        pg=ctx.new_page();pg.on('pageerror',lambda e:errs.append(str(e)));pages.append(pg)
    A,B,C=pages
    I=lambda pg:pg.evaluate("()=>gfTest.game().pvp('info')")
    D=lambda pg,*a:pg.evaluate('a=>gfTest.game().debug(...a)',list(a))
    A.goto('http://127.0.0.1:8775/index.html');A.wait_for_timeout(900)
    A.click('#tabs button[data-t=rooms]');A.wait_for_timeout(200)
    check('PvP buttons on the Rooms tab',A.is_visible('#pvpHost') and A.is_visible('#pvpJoin'))
    A.click('#tabs button[data-t=rooms]');A.click('#pvpHost');A.wait_for_timeout(1800)
    A.evaluate("()=>{gfPvp.PV.order=['deck','deck','deck'];gfPvp.PV.tr=0;}")  # keep every round on the Space Deck for these checks
    code=A.text_content('#roomCode').strip()
    check('host gets a 4-letter room code',re.fullmatch('[A-Z]{4}',code) is not None,code)
    ia=I(A);check('host waits on the blue pad, frozen',ia['seat']==0 and ia['freeze'] and abs(ia['p'][0]+13)<0.5,ia)
    check('arena has a portal and pink bounce pads',ia['portal'] and ia['bounce']==2,ia)
    A.click('#inviteBtn');A.wait_for_timeout(600);inv=A.input_value('#copybox2')
    check('invite link is made (and shown to copy)',('#r='+code) in inv and A.is_visible('#copybox2'),inv[:80])
    check('says waiting for players with the code','WAITING' in A.text_content('.gf-pvpbig').upper() and code in A.text_content('.gf-pvpbig'),A.text_content('.gf-pvpbig'))
    A.evaluate("()=>{const d=document.getElementById('roomDlg');if(d.open)d.close();}")
    B.goto('http://127.0.0.1:8775/index.html');B.wait_for_timeout(900)
    B.click('#tabs button[data-t=rooms]');B.click('#pvpJoin');B.wait_for_timeout(300);B.fill('#joinCode',code);B.click('#joinBtn');B.wait_for_timeout(2500)
    A.wait_for_timeout(400);ib=I(B);check('guest lands in the arena on the second pad',ib and ib['seat']==1 and abs(ib['p'][0]-13)<0.5 and ib['puppet'],ib)
    A.wait_for_timeout(300);ia=I(A)
    check('countdown starts once 2 players are in (still frozen)',ia['freeze'] and 'STARTING' in A.text_content('.gf-pvpbig').upper(),[ia,A.text_content('.gf-pvpbig')])
    A.wait_for_timeout(6500);ia,ib=I(A),I(B)
    check('then the match starts on both',not ia['freeze'] and not ib['freeze'],[ia,ib])
    check('each sees the other Pip',ia['ops']==1 and ib['ops']==1,[ia['ops'],ib['ops']])
    check('score line shows everyone with 3 hearts',re.search(r'YOU ♥♥♥',A.text_content('.gf-coins')) is not None and re.search(r'GUESTY ♥♥♥',A.text_content('.gf-coins').upper()) is not None,A.text_content('.gf-coins'))
    # --- hits: host blasts guest 3 times ---
    def hit_guest():
        D(A,'tp',-3,0.01,6);D(B,'tp',3,0.01,6);A.wait_for_timeout(500)
        A.evaluate("()=>gfTest.game().debug('brkcfg',{fire:1,ry:Math.PI/2})");B.wait_for_timeout(900)
    ia,ib=I(A),I(B)
    check('suits match start pads: host blue, guest orange',ia['col']=='#4dc3ff' and ib['col']=='#ff9f1c',[ia['col'],ib['col']])
    check('each sees the other in their pad colour',ia['ghostCols']==['#ff9f1c'] and ib['ghostCols']==['#4dc3ff'],[ia['ghostCols'],ib['ghostCols']])
    D(A,'tp',-3,0.01,6);D(B,'tp',3,0.01,6);A.wait_for_timeout(500)
    A.evaluate("()=>gfTest.game().debug('brkcfg',{fire:1,ry:Math.PI/2})");B.wait_for_timeout(60);tr=I(B)['trail']
    check('host rocket leaves a blue trail on the guest screen',tr and abs(tr[0][0]-0.3)<0.05 and abs(tr[0][2]-1.0)<0.05,tr)
    B.wait_for_timeout(900);ib=I(B)
    check('guest loses a heart from the host rocket',ib['hp']==2,ib)
    A.wait_for_timeout(300);check('host sees GUESTY down to 2 hearts',re.search(r'GUESTY ♥♥(?!♥)',A.text_content('.gf-coins').upper()) is not None,A.text_content('.gf-coins'))
    check('guest sees own 2 hearts, host still 3',re.search(r'YOU ♥♥(?!♥)',B.text_content('.gf-coins').upper()) is not None and re.search(r'HOSTY ♥♥♥',B.text_content('.gf-coins').upper()) is not None,B.text_content('.gf-coins'))
    B.wait_for_timeout(900);hit_guest();B.wait_for_timeout(900);hit_guest();A.wait_for_timeout(600)
    check('guest out of hearts: host is last one standing and wins',A.is_visible('.gf-end') and 'WIN' in A.text_content('.gf-end h2').upper(),A.text_content('.gf-end h2'))
    check('guest sees HOSTY wins',B.is_visible('.gf-end') and 'HOSTY WINS' in B.text_content('.gf-end h2').upper(),B.text_content('.gf-end h2'))
    check('round card: round 1 of 3, trophies, next arena button','ROUND 1 OF 3' in B.text_content('.gf-end p').upper() and 'HOSTY 1' in B.text_content('.gf-end p').upper() and 'next arena' in B.text_content('.gf-end button').lower(),[B.text_content('.gf-end p'),B.text_content('.gf-end button')])
    A.screenshot(path='/tmp/pvp_win.png')
    # --- next arena, from the guest's button ---
    B.click('.gf-end button');B.wait_for_timeout(700);ib=I(B)
    check('rematch: back to full hearts on own pad, counting down',ib['hp']==3 and abs(ib['p'][0]-13)<0.5 and ib['freeze'] and not B.is_visible('.gf-end'),ib)
    A.wait_for_timeout(6500);ia,ib=I(A),I(B);check('rematch starts',not ia['freeze'] and not ib['freeze'] and re.search(r'YOU ♥♥♥',A.text_content('.gf-coins')) is not None,[ia,ib])
    # --- power-ups ---
    A.evaluate("()=>{gfPvp.PV.resp=2500}")
    D(B,'tp',0,1.21,-12);B.wait_for_timeout(900);ib=I(B);ia=I(A)
    check('guest grabs the shield: host grants it',ib['sh'] and ib['bonus']=='shield',ib)
    check('shield lasts 10 s',ib['endT'] and abs(ib['endT']-ib['runT']-10)<1.5,ib)
    check('shield pad goes dark on both iPads',ia['pads'][0]==False and ib['pads'][0]==False,[ia['pads'],ib['pads']])
    D(A,'tp',0,1.21,-12);A.wait_for_timeout(600);ia=I(A);check('host cannot take the empty pad',not ia['sh'],ia)
    D(A,'tp',-3,0.01,6);D(B,'tp',3,0.01,6);A.wait_for_timeout(500);A.evaluate("()=>gfTest.game().debug('brkcfg',{fire:1,ry:Math.PI/2})");B.wait_for_timeout(900);ib=I(B)
    check('shield blocks the hit',ib['hp']==3,ib)
    A.wait_for_timeout(2600);ia=I(A);check('pad comes back after its respawn timer',ia['pads'][0]==True and I(B)['pads'][0]==True,ia['pads'])
    D(A,'tp',0,1.21,12);A.wait_for_timeout(700);ia=I(A);check('host grabs the jet pack',ia['bonus']=='jet' and ia['jet']=='on',ia)
    # --- falling off ---
    D(B,'tp',30,-60,0);B.wait_for_timeout(600);ib=I(B)
    if ib['sh']:print('  (shield still up, fall costs nothing yet)')
    B.wait_for_timeout(100);ok=abs(ib['p'][0]-13)<0.6 and ib['p'][1]>-1
    check('falling off puts you back on your pad',ok,ib)
    hp0=ib['hp'];ib=I(B);bn=B.text_content('.gf-pvpbig')
    check('a fall costs no hearts, counts 1 of 5, small banner low on screen',ib['hp']==hp0 and ib['falls']==1 and 'falls left' in bn.lower() and B.evaluate("()=>document.querySelector('.gf-pvpbig').classList.contains('small')"),[ib['hp'],ib['falls'],bn])
    for k in range(3):
        B.wait_for_timeout(1400);D(B,'tp',30,-60,0);B.wait_for_timeout(700)
    ib=I(B);check('4 falls: still in, same hearts, last-chance warning',ib['hp']==hp0 and ib['falls']==4 and 'next fall' in B.text_content('.gf-pvpbig').lower(),[ib['hp'],ib['falls'],B.text_content('.gf-pvpbig')])
    B.screenshot(path='/tmp/pvp_guest.png')
    # --- a third player joins mid-match: watches, then the arena grows to 3 seats ---
    C.goto('http://127.0.0.1:8775/index.html');C.wait_for_timeout(900)
    C.click('#tabs button[data-t=rooms]');C.click('#pvpJoin');C.wait_for_timeout(300);C.fill('#joinCode',code);C.click('#joinBtn');C.wait_for_timeout(2500)
    ic=I(C);check('late joiner waits on the lookout for the next round',ic['seat']==-1 and ic['freeze'] and ic['p'][1]>7 and 'NEXT ROUND' in C.text_content('.gf-pvpbig').upper(),[ic,C.text_content('.gf-pvpbig')])
    A.evaluate("()=>{gfPvp.PV.portal=1500}")
    A.evaluate("()=>gfPvp.pvAgain()");A.wait_for_timeout(1200)
    ia,ib,ic=I(A),I(B),I(C)
    check('arena rebuilds for 3 players',ia['n']==3 and ib['n']==3 and ic['n']==3,[ia['n'],ib['n'],ic['n']])
    check('3 seats, 3 power-up perches (+3 weapon perches), 3 bounce pads',sorted([ia['seat'],ib['seat'],ic['seat']])==[0,1,2] and sum(k in('shield','jet') for k in ia['kinds'])==3 and sorted(k for k in ia['kinds'] if k not in('shield','jet'))==['flash','laser','rpg'] and ia['bounce']==3,[ia['seat'],ib['seat'],ic['seat'],ia['kinds'],ia['bounce']])
    cols=sorted([I(A)['col'],I(B)['col'],I(C)['col']]);check('3 players, 3 different pad-colour suits',cols==sorted(['#4dc3ff','#ff9f1c','#47d16a']),cols)
    A.wait_for_timeout(6000);ia,ic=I(A),I(C);check('3-player round starts',not ia['freeze'] and not ic['freeze'],[ia['freeze'],ic['freeze']])
    sc=C.text_content('.gf-coins').upper();check('score line lists all 3',all(n in sc for n in['HOSTY','GUESTY','YOU']),sc)
    # --- portal bad guys ---
    A.wait_for_timeout(2600);ia=I(A);on=[e for e in ia['en'] if e['on']]
    check('portal drops a bad guy',len(on)>=1,ia['en'])
    B.wait_for_timeout(1200);ia,ib=I(A),I(B)
    onA=[i for i,e in enumerate(ia['en']) if e['on']];onB=[i for i,e in enumerate(ib['en']) if e['on']]
    check('other iPads see the same bad guys',onA==onB and len(onA)>=1,[onA,onB])
    A.evaluate("()=>{gfPvp.PV.portal=60000;gfPvp.PV.enT=performance.now()+60000}");i0=onA[0];pa,pb=ia['en'][i0]['p'],ib['en'][i0]['p']
    check('...in the same spot',abs(pa[0]-pb[0])<1.5 and abs(pa[2]-pb[2])<1.5,[pa,pb])
    check('first ones out: robot, orb, slug in turn',[ia['en'][i]['ty'] for i in onA][:1]==['robot'],[ia['en'][i]['ty'] for i in onA])
    for _ in range(3):B.evaluate("i=>gfPvp.pvEvent({t:'ehit',i})",i0);B.wait_for_timeout(150)
    B.wait_for_timeout(500);check('guest blasts pop a bad guy for everyone',not I(A)['en'][i0]['on'] and not I(B)['en'][i0]['on'] and not I(C)['en'][i0]['on'])
    # --- with 3 players, the shooter gets the point ---
    ckey=C.evaluate("()=>window.__gfDebug().peer.id")
    hp0=I(B)['hp'];B.evaluate("k=>{const g=gfTest.game(),p=g.pvp('info').p;g.pvp('shot',{o:[p[0]-3,p[1]+0.9,p[2]],d:[1,0,0],by:k})}",ckey);B.wait_for_timeout(700)
    sc=A.text_content('.gf-coins').upper();check('THIRD hits GUESTY: GUESTY loses a heart',I(B)['hp']<hp0 and re.search(r'GUESTY ♥♥(?!♥)',sc) is not None,[sc,I(B)['hp']])
    # --- last one standing with 3 players ---
    def zap(pg):
        pg.evaluate("()=>{const g=gfTest.game(),p=g.pvp('info').p;g.pvp('shot',{o:[p[0]-3,p[1]+0.9,p[2]],d:[1,0,0],by:'x'})}");pg.wait_for_timeout(1500)
    for _ in range(4):
        if I(B)['hp']>0:zap(B)
    A.wait_for_timeout(500);ib,ia=I(B),I(A)
    check('GUESTY out: frozen on the lookout, says out',ib['hp']==0 and ib['freeze'] and ib['seat']==-1 and ib['p'][1]>7 and 'OUT' in B.text_content('.gf-pvpbig').upper(),[ib['hp'],ib['seat'],ib['p'],B.text_content('.gf-pvpbig')])
    check('match keeps going for the other two',not ia['freeze'] and not A.is_visible('.gf-end') and 'GUESTY OUT' in A.text_content('.gf-coins').upper(),A.text_content('.gf-coins'))
    for _ in range(4):
        if I(C)['hp']>0:zap(C)
    A.wait_for_timeout(600)
    check('THIRD out too: HOSTY wins round 2 (2 trophies)',A.is_visible('.gf-end') and 'YOU WIN' in A.text_content('.gf-end h2').upper() and 'YOU 2' in A.text_content('.gf-end p').upper(),[A.text_content('.gf-end h2'),A.text_content('.gf-end p')])
    check('round over: lookout banner cleared, touch buttons step aside',not B.evaluate("()=>document.querySelector('.gf-pvpbig').classList.contains('on')") and not B.is_visible('.gf-jump'),B.text_content('.gf-pvpbig'))
    check('everyone else sees HOSTY wins',all('HOSTY WINS' in pg.text_content('.gf-end h2').upper() for pg in(B,C)),[B.text_content('.gf-end h2'),C.text_content('.gf-end h2')])
    # --- round 3 of 3: the winner of the match is the champion ---
    A.evaluate("()=>{gfPvp.PV.portal=60000}");A.evaluate("()=>gfPvp.pvAgain()");A.wait_for_timeout(1000)
    check('next round: touch buttons are back',C.is_visible('.gf-jump'))
    check('round 3 counts down','ROUND 3 OF 3' in C.text_content('.gf-pvpbig').upper(),C.text_content('.gf-pvpbig'))
    A.wait_for_timeout(6200)
    for k in range(5):   # GUESTY falls off 5 times: out, without losing a heart before that
        if I(B)['hp']>0:D(B,'tp',30,-60,0);B.wait_for_timeout(1400)
    ib=I(B);check('5th fall knocks you out',ib['hp']==0 and ib['seat']==-1 and 'OUT' in B.text_content('.gf-pvpbig').upper(),[ib['hp'],ib['falls'],B.text_content('.gf-pvpbig')])
    for _ in range(4):
        if I(C)['hp']>0:zap(C)
    A.wait_for_timeout(700)
    check('after all 3 arenas: HOSTY is the champion',"CHAMPION" in A.text_content('.gf-end h2').upper() and 'HOSTY IS THE CHAMPION' in B.text_content('.gf-end h2').upper() and 'play again' in B.text_content('.gf-end button').lower(),[A.text_content('.gf-end h2'),B.text_content('.gf-end h2'),B.text_content('.gf-end button')])
    A.evaluate("()=>gfPvp.pvAgain()");A.wait_for_timeout(900)
    check('Play again starts a new match at round 1','ROUND 1 OF 3' in B.text_content('.gf-pvpbig').upper(),B.text_content('.gf-pvpbig'))
    check('no page errors',not errs,errs[:3])
    b.close()
web.shutdown()
print('ALL PASS' if not fails else 'FAILED: '+', '.join(fails))
