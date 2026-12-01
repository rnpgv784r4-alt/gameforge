# Join alerts (client side), through a fake room relay: the host sees 'Alert me when friends join', a friend who
# joins while the host is away is told to hang on, then 'host is back'; Leave sends _bye; an alert tap (#rehost) takes
# the same room back with the saved key. The server side is tested in t_worker_rooms.mjs.
# protocol as the Room class in player/ai/worker.js. Checks waiting -> 3-2-1 -> fight, hits decided by the
# player who gets hit, last one standing wins, rematch, power-up grab + 30 s respawn (shortened here), shield blocks, falls.
import os,json,threading,time,http.server,socketserver,functools,re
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
LOG=[];SOCK={}
def relay(ws):
    m=re.search(r'/room/([A-Z]+)\?role=(\w+)(?:&key=(\w+))?',ws.url);code,role,key=m.group(1),m.group(2),m.group(3)
    LOG.append((role,code,key));SOCK[role]=ws
    if role=='host':
        ws.send(json.dumps({'t':'_ok'}))
        def hm(msg):
            d=json.loads(msg);LOG.append(('hostmsg',d.get('t')))
        ws.on_message(hm)
    else:
        ws.send(json.dumps({'t':'_ok','id':'g1'}))
        ws.on_message(lambda msg:None)
with sync_playwright() as p:
    b=p.chromium.launch();errs=[]
    ctx=b.new_context(viewport={'width':900,'height':800});ctx.route('**/*',route);ctx.route_web_socket(re.compile(r'wss://relay\.test/.*'),relay)
    ctx.add_init_script("localStorage.setItem('gf-nm','HOSTY');")
    A=ctx.new_page();A.on('pageerror',lambda e:errs.append(str(e)))
    A.goto('http://127.0.0.1:8778/index.html');A.wait_for_timeout(900)
    A.click('#tabs button[data-t=rooms]');A.click('#hostBtn');A.wait_for_timeout(1500)
    code=A.text_content('#roomCode').strip()
    # headless Chromium starts with notifications blocked, so the dialog explains how to allow them
    check('hosting: alerts offered (here: blocked, with how to turn them on)','Settings' in A.text_content('#alertHint') and A.is_visible('#alertHint'),A.evaluate("()=>['PushManager' in window,'Notification' in window,'serviceWorker' in navigator,document.getElementById('alertBtn').hidden,document.getElementById('alertHint').textContent,window.__gfDebug().relay]"))
    saved=json.loads(A.evaluate("()=>localStorage.getItem('gf-hostroom')") or 'null')
    check('room saved for coming back (code + key)',saved and saved['code']==code and saved['key'],saved)
    A.click('#leaveBtn');A.wait_for_timeout(400)
    check('Leave tells the server to close now (_bye)',('hostmsg','_bye') in LOG,LOG[-3:])
    check('saved room cleared on leave',not A.evaluate("()=>localStorage.getItem('gf-hostroom')"))
    # come back from an alert after iOS closed the app
    A.evaluate("s=>localStorage.setItem('gf-hostroom',JSON.stringify(s))",{'code':'WXYZ','key':'savedkey1','pvp':False,'t':int(time.time()*1000),'spec':None})
    n0=len(LOG);A.goto('http://127.0.0.1:8778/index.html?from=alert#rehost=WXYZ');A.wait_for_timeout(1800)
    hosts=[l for l in LOG[n0:] if l[0]=='host']
    check('alert tap: takes the same room back with its key',hosts and hosts[-1][1]=='WXYZ' and hosts[-1][2]=='savedkey1',hosts)
    check('room dialog shows the same code',A.text_content('#roomCode').strip()=='WXYZ',A.text_content('#roomCode'))
    # a friend joins while the host is away
    B=ctx.new_page();B.on('pageerror',lambda e:errs.append(str(e)))
    B.goto('http://127.0.0.1:8778/index.html');B.wait_for_timeout(900)
    B.click('#tabs button[data-t=rooms]');B.click('#joinOpen');B.wait_for_timeout(200);B.fill('#joinCode','QQQQ');B.click('#joinBtn');B.wait_for_timeout(1500)
    SOCK['join'].send(json.dumps({'t':'_away','alerts':True}));B.wait_for_timeout(400)
    check('friend: told the host stepped away and was alerted','stepped away' in B.text_content('#joinStatus') and 'alert' in B.text_content('#joinStatus'),B.text_content('#joinStatus'))
    B.wait_for_timeout(26000)
    check('friend keeps waiting past the usual 25 s',B.is_visible('#joinDlg') and 'stepped away' in B.text_content('#joinStatus'),B.text_content('#joinStatus'))
    SOCK['join'].send(json.dumps({'t':'_back'}));B.wait_for_timeout(300)
    check('friend: host is back','host is back' in B.text_content('#joinStatus').lower(),B.text_content('#joinStatus'))
    check('no page errors',not errs,errs[:3])
    b.close()
print('ALL PASS' if not fails else 'FAILED: '+', '.join(fails))
