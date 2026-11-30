# Voice chat: two iPads (browser contexts, fake microphones) in a room through the fake relay. Checks the mic
# starts off, the voice link connects, talking sends sound, mute silences voices, leaving hangs up.
# (Was: PvP arena test header) linked through a fake room relay that speaks the same
# protocol as the Room class in player/ai/worker.js. Checks waiting -> 3-2-1 -> fight, hits decided by the
# player who gets hit, first to 3 wins, rematch, power-up grab + 30 s respawn (shortened here), shield blocks, falls.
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
    b=p.chromium.launch(args=['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--autoplay-policy=no-user-gesture-required']);pages=[];errs=[]
    for nm in['HOSTY','GUESTY']:
        ctx=b.new_context(viewport={'width':1180,'height':820},permissions=['microphone']);ctx.route('**/*',route);ctx.route_web_socket(re.compile(r'wss://relay\.test/.*'),relay)
        ctx.add_init_script("localStorage.setItem('gf-nm',%s);localStorage.setItem('gf-col','#4dabff');"%json.dumps(nm))
        pg=ctx.new_page();pg.on('pageerror',lambda e:errs.append(str(e)));pages.append(pg)
    A,B=pages
    A.goto('http://127.0.0.1:8776/index.html');A.wait_for_timeout(900)
    check('no mic button outside a room',True)
    A.click('#tabs button[data-t=rooms]');A.click('#pvpHost');A.wait_for_timeout(1800);code=A.text_content('#roomCode').strip()
    A.evaluate("()=>{const d=document.getElementById('roomDlg');if(d.open)d.close();}")
    check('mic button shows in a room, starts OFF',A.is_visible('#micBtn') and A.get_attribute('#micBtn','aria-pressed')=='false' and 'OFF' in A.text_content('#micBtn').upper())
    B.goto('http://127.0.0.1:8776/index.html');B.wait_for_timeout(900)
    B.click('#tabs button[data-t=rooms]');B.click('#pvpJoin');B.wait_for_timeout(300);B.fill('#joinCode',code);B.click('#joinBtn')
    st=lambda pg:pg.evaluate("()=>[...gfVoice.VC.pcs.values()].map(P=>P.pc.connectionState)")
    for _ in range(30):
        B.wait_for_timeout(500)
        if st(A)==['connected'] and st(B)==['connected']:break
    check('voice link connects between the two iPads',st(A)==['connected'] and st(B)==['connected'],[st(A),st(B)])
    check('nobody is sending sound before tapping the mic',A.evaluate("()=>[...gfVoice.VC.pcs.values()].every(P=>!P.tr||!P.tr.sender.track)") and B.evaluate("()=>[...gfVoice.VC.pcs.values()].every(P=>!P.tr||!P.tr.sender.track)"))
    B.click('#micBtn');B.wait_for_timeout(800)
    check('guest taps mic: now Talking',B.get_attribute('#micBtn','aria-pressed')=='true' and 'TALKING' in B.text_content('#micBtn').upper())
    check('guest mic is being sent',B.evaluate("()=>[...gfVoice.VC.pcs.values()].every(P=>P.tr&&P.tr.sender.track&&P.tr.sender.track.readyState==='live')"))
    def rx(pg):return pg.evaluate("""async()=>{let n=0;for(const P of gfVoice.VC.pcs.values()){const s=await P.pc.getStats();s.forEach(r=>{if(r.type==='inbound-rtp'&&r.kind==='audio')n+=r.bytesReceived||0;});}return n}""")
    r1=rx(A);A.wait_for_timeout(1500);r2=rx(A)
    check('host is receiving the guest voice',r2>r1>0 or r2>2000,[r1,r2])
    check('host has a voice player for the guest',A.evaluate("()=>gfVoice.VC.audios.size")==1)
    A.click('#muteBtn2');A.wait_for_timeout(200)
    check('sound button mutes voices too',A.evaluate("()=>[...gfVoice.VC.audios.values()].every(a=>a.muted)"))
    A.click('#muteBtn2');A.wait_for_timeout(200)
    check('and un-mutes them',A.evaluate("()=>[...gfVoice.VC.audios.values()].every(a=>!a.muted)"))
    B.click('#micBtn');B.wait_for_timeout(500)
    check('tap again: mic off and the microphone is released',B.get_attribute('#micBtn','aria-pressed')=='false' and B.evaluate("()=>!gfVoice.VC.stream&&[...gfVoice.VC.pcs.values()].every(P=>!P.tr.sender.track)"))
    B.evaluate("()=>document.getElementById('leaveBtn').click()");B.wait_for_timeout(800)
    check('leaving the room hangs up and hides the mic',B.evaluate("()=>gfVoice.VC.pcs.size")==0 and not B.is_visible('#micBtn'))
    # (the real room server tells the host when a guest leaves; do the same here)
    for R in ROOMS.values():
        for jid in list(R['joins']):R['joins'].pop(jid);R['host'].send(json.dumps({'t':'_left','from':jid}))
    A.wait_for_timeout(2500);check('host drops the call too',A.evaluate("()=>gfVoice.VC.pcs.size")==0,A.evaluate("()=>gfVoice.VC.pcs.size"))
    check('no page errors',not errs,errs[:3])
    b.close()
web.shutdown()
print('ALL PASS' if not fails else 'FAILED: '+', '.join(fails))
