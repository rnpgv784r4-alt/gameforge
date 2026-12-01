# PvP special weapons with two iPads through the fake room relay: the Blast button turns into the weapon
# (icon + ammo) and back; Laser warning beam then a lethal hit, Shield takes one Laser hit and breaks; Rocket
# lock-on (reticle turns red), homing, incoming warning, a dash breaks the lock, a hit is lethal; Flash slows
# everyone near it for 3 s except the thrower, with the glitch overlay; perch respawn times per weapon.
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
web=socketserver.TCPServer(('127.0.0.1',8780),functools.partial(Q,directory=SITE_DIR));threading.Thread(target=web.serve_forever,daemon=True).start()
def route(r):
    u=r.request.url
    if 'cdnjs' in u and 'three' in u:return r.fulfill(path=MOCK)
    if u.endswith('/rooms.json'):return r.fulfill(body='{"relay":"https://relay.test"}',content_type='application/json')
    if u.startswith('http://127.0.0.1:8780'):return r.continue_()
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
    for nm in['HOSTY','GUESTY']:
        ctx=b.new_context(viewport={'width':1180,'height':820});ctx.route('**/*',route);ctx.route_web_socket(re.compile(r'wss://relay\.test/.*'),relay)
        ctx.add_init_script("localStorage.setItem('gf-nm',%s);sessionStorage.setItem('gf-desktip','1');"%json.dumps(nm))
        pg=ctx.new_page();pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('console',lambda m,nm=nm:errs.append(nm+': '+m.text[:300]) if m.type=='error' and 'resource' not in m.text and 'Fetch API' not in m.text else None);pages.append(pg)
    A,B=pages
    I=lambda pg:pg.evaluate("()=>gfTest.game().pvp('info')")
    WI=lambda pg:pg.evaluate("()=>gfTest.game().pvp('wpninfo')")
    D=lambda pg,*a:pg.evaluate('a=>gfTest.game().debug(...a)',list(a))
    SC=lambda:A.evaluate("()=>JSON.parse(JSON.stringify(gfPvp.PV.sc))")
    A.goto('http://127.0.0.1:8780/index.html');A.wait_for_timeout(900)
    A.click('#tabs button[data-t=rooms]');A.click('#pvpHost');A.wait_for_timeout(1800)
    A.evaluate("()=>{gfPvp.PV.order=['deck','deck','deck'];gfPvp.PV.tr=0;gfPvp.PV.portal=600000;}")
    code=A.text_content('#roomCode').strip();A.evaluate("()=>{const d=document.getElementById('roomDlg');if(d.open)d.close();}")
    B.goto('http://127.0.0.1:8780/index.html');B.wait_for_timeout(900)
    B.click('#tabs button[data-t=rooms]');B.click('#pvpJoin');B.wait_for_timeout(300);B.fill('#joinCode',code);B.click('#joinBtn');B.wait_for_timeout(2500)
    def newRound():
        A.evaluate("()=>{gfPvp.PV.order=['deck','deck','deck'];gfPvp.PV.tr=0;gfPvp.pvAgain();}");A.wait_for_timeout(6800)
    def face(pg,a,bp):
        import math;pg.evaluate('a=>gfTest.game().debug("face",a)',math.atan2(bp[0]-a[0],bp[2]-a[2]))
    def place(a,bp):
        D(A,'tp',*a);D(B,'tp',*bp);A.wait_for_timeout(250);face(A,a,bp)
    import time
    def until(fn,ms=6000):   # the game clock can run slower than real time in a headless browser: wait on state, not time
        t0=time.time()
        while time.time()-t0<ms/1000:
            try:
                if fn():return True
            except Exception:pass
            A.wait_for_timeout(60)
        return False
    def fire(pg,ms=220):   # hold Blast until the game has seen it (a slow headless frame can miss a short tap)
        w0=WI(pg);pg.keyboard.down('f');pg.wait_for_timeout(ms)
        until(lambda:(lambda w:w['charge']>0 or w['ammo']!=w0['ammo'] or w['k']!=w0['k'] or w['nades'] or w['missiles'] or w0['k']=='rpg')(WI(pg)),1200)
        pg.keyboard.up('f');pg.wait_for_timeout(40)
    A.wait_for_timeout(6500)
    check('round is on',not I(A)['freeze'] and not I(B)['freeze'])
    sc=SC();hk=[k for k in sc if k!='host'][0]
    # ---- weapon perches + respawn times (host referee) ----
    kinds=I(A)['kinds'];wi=kinds.index('laser')
    pads=A.evaluate("()=>gfTest.game().spec.adv.pads");lp=pads[wi]
    D(A,'tp',lp['x'],lp['y']+0.05,lp['z']);A.wait_for_timeout(700)
    w=WI(A);t_left=A.evaluate("i=>gfPvp.PV.pads[i]-performance.now()",wi)
    check('walking onto the laser perch gives the Laser',w['k']=='laser' and w['ammo']==3,w)
    check('laser perch comes back after about 40 s',36000<t_left<=40000,t_left)
    check('Blast button shows the laser icon and ammo',('⚡' in w['btn']) and ('×3' in w['btn']),w['btn'])
    rt=A.evaluate("()=>Object.fromEntries(['shield','jet','laser','rpg','flash'].map(k=>[k,Engine.WEAPONS[k]?Engine.WEAPONS[k].resp:null]))")
    check('respawn times: laser 40 s, rocket 45 s, flash 20 s',rt['laser']==40 and rt['rpg']==45 and rt['flash']==20,rt)
    # ---- shield takes one laser hit ----
    a,bp=[-3,0.05,-3],[3,0.05,3];place(a,bp);B.evaluate("()=>gfTest.game().pvp('grant','shield')");B.wait_for_timeout(200)
    fire(A);w=WI(A);wb=WI(B)
    check('laser: red warning beam on both iPads first',w['beams'].count('warn')==1 and w['charge']>0,w)
    B.wait_for_timeout(250);check("...the target sees the warning beam",'warn' in WI(B)['beams'],WI(B)['beams'])
    until(lambda:WI(A)['ammo']==2 and not WI(B)['shield'],4000);A.wait_for_timeout(300);wb=WI(B);sc=SC()
    check('shield takes the laser hit and breaks (no heart lost)',sc[hk]==3 and not wb['shield'],(sc,wb['shield']))
    check('laser ammo goes 3 -> 2',WI(A)['ammo']==2 and '×2' in WI(A)['btn'])
    # ---- lethal hit ----
    until(lambda:WI(A)['charge']<=0,3000);A.wait_for_timeout(700);place(a,bp);fire(A);until(lambda:SC()[hk]==0,4000);sc=SC()
    check('laser direct hit is lethal (all hearts)',sc[hk]==0,sc)
    newRound()
    A.evaluate("()=>gfTest.game().pvp('grant','laser')");A.wait_for_timeout(100)
    place([-3,0.05,-3],[2,0.05,3]);B.wait_for_timeout(100)
    # dodge: B steps out of the beam during the warning
    fire(A);A.wait_for_timeout(150);D(B,'tp',5,0.05,-1);until(lambda:WI(A)['ammo']==2,4000);A.wait_for_timeout(500);sc=SC()
    check('stepping out of the warning beam dodges the laser',sc[hk]==3,sc)
    for _ in range(2):   # shoot away from B (aim help would otherwise end the round)
        n0=WI(A)['ammo'];until(lambda:WI(A)['cd']<=0 and WI(A)['charge']<=0,4000);D(A,'face',3.93);fire(A);until(lambda:WI(A)['ammo']<n0,4000)
    if WI(A)['ammo']>0:   # a shot can be missed on a slow headless frame: one more try
        until(lambda:WI(A)['cd']<=0 and WI(A)['charge']<=0,4000);D(A,'face',3.93);fire(A)
    until(lambda:WI(A)['k'] is None,5000);w=WI(A);check('after the last shot the button is Blast again',w['k'] is None and 'gf-wi' not in w['btn'],w)
    # ---- rocket ----
    newRound()
    A.evaluate("()=>gfTest.game().pvp('grant','rpg')");a,bp=[-4,0.05,-4],[4,0.05,4];place(a,bp)
    until(lambda:WI(A)['lockOn'],4000);w=WI(A);check('rocket: lock-on reticle shows, not ready yet',w['lockOn'] and not w['ready'] and w['lockT']<1,w)
    fire(A);check('firing before the lock is ready does nothing',WI(A)['missiles']==[] and WI(A)['k']=='rpg')
    until(lambda:WI(A)['ready'],5000);w=WI(A);check('after 1 s the reticle turns red (ready)',w['ready'] and w['lockT']>=1,w)
    fire(A);w=WI(A);check('rocket fired, button back to Blast',len(w['missiles'])==1 and w['k'] is None,w)
    B.wait_for_timeout(200);wb=WI(B);check('target gets the missile warning (arrow + beeps)',len(wb['missiles'])==1 and wb['missiles'][0]['me'] and wb['warnOn'],wb)
    D(B,'face',-2.36);B.keyboard.press('d');until(lambda:(not WI(A)['missiles']) or WI(A)['missiles'][0]['lost'],3000);wb=WI(B);wa=WI(A)
    check('a dash breaks the lock',(not wb['missiles']) or wb['missiles'][0]['lost'],wb['missiles'])
    check("...and the shooter's iPad sees it too",(not wa['missiles']) or wa['missiles'][0]['lost'],wa['missiles'])
    until(lambda:not WI(B)['missiles'] and not WI(A)['missiles'],5000);sc=SC();check('lock broken: no hit',sc[hk]==3,(sc,WI(B)['hurts']))
    A.evaluate("()=>gfTest.game().pvp('grant','rpg')");place(a,bp);until(lambda:WI(B)['inv']<=0,5000);until(lambda:WI(A)['ready'],5000);fire(A);until(lambda:SC()[hk]==0,6000);sc=SC()
    check('rocket that keeps its lock homes in: lethal hit',sc[hk]==0,(sc,WI(B)['hurts'],WI(B)['missiles'],WI(A)['missiles'],WI(A)['k'],WI(A)['lockT']))
    # ---- flash ----
    newRound()
    A.evaluate("()=>gfTest.game().pvp('grant','flash')");place([-3,0.05,-3],[3,0.05,3]);fire(A);until(lambda:WI(B)['slowT']>0,5000)
    wa,wb=WI(A),WI(B)
    check('flash: the target is slowed for 3 s with the glitch overlay',wb['slowT']>1 and wb['glitch'] and wb['spd']<WI(A)['spd'],wb)
    check('...the thrower is not',wa['slowT']==0 and not wa['glitch'],wa)
    check('slowed players show it to others (fx bit)',B.evaluate("()=>gfTest.game().state().fx&4")==4)
    sc=SC();check('flash does no heart damage',sc[hk]==3,sc)
    ok=until(lambda:WI(B)['slowT']<=0,9000);check('slow wears off after 3 s',ok and not WI(B)['glitch'],WI(B))
    check('no page errors',not errs,errs[:3])
    b.close()
print('\nALL PASS' if not fails else f'\n{len(fails)} FAILED: '+', '.join(fails))
