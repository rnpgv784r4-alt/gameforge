# End-to-end check of the Galaxy Top 10: runs the real worker code (player/ai/worker.js) locally in Node
# with an in-memory KV, serves the site, and drives the leaderboard dialog. Needs node.
import os,json,subprocess,threading,time,urllib.request,http.server,socketserver,functools
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__));SRC=os.path.dirname(HERE)
SITE_DIR=os.path.join(SRC,'player','site');MOCK=os.path.join(HERE,'mock3.js')
NODE=r"""
const fs=require('fs'),http=require('http');
const src=fs.readFileSync(process.argv[1],'utf8').replace(/^import .*$/m,'class DurableObject{}').replace(/export default/,'globalThis.W=').replace(/export class/,'class');eval(src);
const kv=new Map();const env={ALLOWED_ORIGIN:'http://127.0.0.1:8765',LIMITS:{get:async k=>kv.get(k)||null,put:async(k,v)=>kv.set(k,v)}};
http.createServer(async(q,s)=>{let b='';q.on('data',d=>b+=d);q.on('end',async()=>{const h=new Headers();for(const[k,v]of Object.entries(q.headers))h.set(k,v);
  const r=await W.fetch(new Request('https://lb.test'+q.url,{method:q.method,headers:h,body:q.method==='POST'?b:undefined}),env);
  s.writeHead(r.status,Object.fromEntries(r.headers));s.end(await r.text());});}).listen(8766,()=>console.log('ready'));
"""
fails=[]
def check(n,ok,info=''):
    print(('PASS ' if ok else 'FAIL ')+n+('' if ok else '  '+str(info)[:300]))
    if not ok:fails.append(n)
srv=subprocess.Popen(['node','-e',NODE,os.path.join(SRC,'player','ai','worker.js')],stdout=subprocess.PIPE,text=True)
srv.stdout.readline()
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
web=socketserver.TCPServer(('127.0.0.1',8765),functools.partial(Q,directory=SITE_DIR));threading.Thread(target=web.serve_forever,daemon=True).start()
def route(r):
    u=r.request.url
    if 'cdnjs' in u and 'three' in u:return r.fulfill(path=MOCK)
    if u.endswith('/rooms.json'):return r.fulfill(body='{"relay":"https://lb.test"}',content_type='application/json')
    if u.startswith('https://lb.test'):
        rq=urllib.request.Request('http://127.0.0.1:8766'+u[len('https://lb.test'):],data=r.request.post_data_buffer,method=r.request.method,headers={k:v for k,v in r.request.headers.items()})
        try:resp=urllib.request.urlopen(rq);st=resp.status;body=resp.read();hd=dict(resp.headers)
        except urllib.error.HTTPError as e:st=e.code;body=e.read();hd=dict(e.headers)
        return r.fulfill(status=st,body=body,headers=hd)
    if u.startswith('http://127.0.0.1:8765'):return r.continue_()
    if u.startswith('http'):return r.abort()
    return r.continue_()
try:
  with sync_playwright() as p:
    b=p.chromium.launch();ctx=b.new_context(viewport={'width':1180,'height':820});ctx.route('**/*',route)
    ctx.add_init_script("localStorage.setItem('gf-nm','Tester');")
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('http://127.0.0.1:8765/index.html');pg.wait_for_timeout(700)
    pg.click('#boardBtn');pg.wait_for_timeout(500)
    check('board opens, says beat all 4 levels, no form',pg.is_visible('#boardDlg') and 'Beat all 4' in pg.text_content('#bSub') and not pg.is_visible('#bForm'))
    check('empty board message',"Be the first" in pg.text_content('#bList'),pg.text_content('#bList'))
    pg.click('#bClose')
    pg.evaluate("()=>localStorage.setItem('gf-adv',JSON.stringify({l1:{t:40,c:15},l2:{t:70,c:28},l3:{t:95,c:30},l4:{t:150,c:20}}))")
    pg.click('#boardBtn');pg.wait_for_timeout(500)
    check('shows your total time 5:55 and 93 coins','5:55' in pg.text_content('#bSub') and '93 coins' in pg.text_content('#bSub'),pg.text_content('#bSub'))
    check('initials suggested from player name (Tester -> TES)',pg.input_value('#bName')=='TES',pg.input_value('#bName'))
    pg.fill('#bName','ckd');pg.click('#bSend');pg.wait_for_timeout(700)
    check('score added, rank #1, row highlighted','#1' in pg.text_content('#bMsg') and pg.locator('.board li.me').count()==1,pg.text_content('#bMsg'))
    check('form hidden after sending',not pg.is_visible('#bForm'))
    pg.click('#bClose');pg.click('#boardBtn');pg.wait_for_timeout(500)
    check('reopening shows saved rank','#1' in pg.text_content('#bMsg') and 'CKD' in pg.text_content('#bList'))
    pg.click('#bClose')
    # a rude nickname gets replaced; an impossible time is refused
    pg.evaluate("()=>localStorage.setItem('gf-adv',JSON.stringify({l1:{t:30,c:15},l2:{t:60,c:28},l3:{t:90,c:30},l4:{t:120,c:20},id:'other'}))")
    pg.click('#boardBtn');pg.wait_for_timeout(400);pg.fill('#bName','fuk');pg.click('#bSend');pg.wait_for_timeout(600)
    lst=pg.text_content('#bList')
    check('rude initials replaced','FUK' not in lst and any(x in lst for x in ['ACE','PIP','ZAP','JET','SKY','STA','ORB','UFO']),lst)
    pg.click('#bClose')
    pg.evaluate("()=>localStorage.setItem('gf-adv',JSON.stringify({l1:{t:31,c:1},l2:{t:61,c:1},l3:{t:91,c:1},l4:{t:121,c:1},id:'two'}))")
    pg.click('#boardBtn');pg.wait_for_timeout(400);pg.fill('#bName','a1');pg.click('#bSend');pg.wait_for_timeout(300)
    check('needs exactly 3 letters','3 letters' in pg.text_content('#bMsg'),pg.text_content('#bMsg'))
    pg.click('#bClose')
    pg.evaluate("()=>localStorage.setItem('gf-adv',JSON.stringify({l1:{t:3,c:15},l2:{t:60,c:28},l3:{t:90,c:30},l4:{t:120,c:20},id:'cheat'}))")
    pg.click('#boardBtn');pg.wait_for_timeout(400);pg.click('#bSend');pg.wait_for_timeout(600)
    check('impossible time refused',"couldn't be checked" in pg.text_content('#bMsg'),pg.text_content('#bMsg'))
    pg.click('#bClose')
    # beating level 4 opens the board automatically
    pg.evaluate("()=>localStorage.setItem('gf-adv',JSON.stringify({l1:{t:40,c:15},l2:{t:70,c:28},l3:{t:95,c:30}}))")
    pg.evaluate('()=>gfTest.openAdv(4)');pg.wait_for_timeout(600)
    D=lambda *a:pg.evaluate('a=>gfTest.game().debug(...a)',list(a))
    D('inv',99);D('nodes');pg.wait_for_timeout(200);D('core');pg.wait_for_timeout(1800)
    s=pg.evaluate('()=>Engine.normalize(Engine.adventure(4))');g=s['goal'];D('tp',g['x'],g['y']+0.05,g['z']);pg.wait_for_timeout(5000)
    check('board pops up after beating the game',pg.is_visible('#boardDlg') and pg.is_visible('#bForm'),pg.text_content('#bSub'))
    pg.locator('#boardDlg').screenshot(path=os.environ.get('BOARD_SHOT','/tmp/board.png'))
    check('no page errors',not errs,errs)
    b.close()
finally:
    srv.kill();web.shutdown()
print('ALL PASS' if not fails else 'FAILED: '+', '.join(fails))
