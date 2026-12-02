# Third-person follow camera: auto-centering behind Pip when he moves (and after free look), steady
# controls while the stick is held (no running in circles), double-tap / R to reset, and the spring arm
# pulling in when a block is between Pip and the camera.
import os,time,math
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__))
MOCK=os.path.join(HERE,'mock3.js')
SITE='file://'+os.path.abspath(os.path.join(HERE,'..','player','site','index.html'))
fails=[]
def check(name,ok,info=''):
    print(('PASS ' if ok else 'FAIL ')+name+('' if ok else '  '+str(info)[:300]))
    if not ok:fails.append(name)
def route(r):
    u=r.request.url
    if 'cdnjs' in u and 'three' in u:return r.fulfill(path=MOCK)
    if u.startswith('http'):return r.abort()
    return r.continue_()
ad=lambda a,b:abs(math.atan2(math.sin(a-b),math.cos(a-b)))
LEVEL={'title':'Cam test','platforms':[{'x':0,'y':-0.5,'z':0,'w':40,'d':40,'h':1,'color':'#888888'},
  {'x':0,'y':-0.5,'z':-80,'w':40,'d':40,'h':1,'color':'#888888'},{'x':0,'y':2.5,'z':-75,'w':12,'d':1,'h':5,'color':'#aa4444'}],'coins':[],'enemies':[],'goal':{'x':0,'y':0,'z':-200}}
with sync_playwright() as p:
    b=p.chromium.launch();ctx=b.new_context(viewport={'width':1180,'height':820});ctx.route('**/*',route)
    ctx.add_init_script("localStorage.setItem('gf-nm','Tester');sessionStorage.setItem('gf-desktip','1')")
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(SITE);pg.wait_for_timeout(500);W=pg.wait_for_timeout
    D=lambda *a:pg.evaluate('a=>gfTest.game().debug(...a)',list(a))
    pg.evaluate('s=>gfTest.play(s)',LEVEL);W(1500)
    pg.mouse.click(5,5);W(200)   # start / focus
    D('tp',0,0.05,0);W(400)
    c=D('cam');check('starts behind Pip',ad(c['yaw'],c['ry']+math.pi)<0.2,c)
    # free look while standing: stays where the player put it
    D('setcam',c['yaw']+1.6);W(1200);c=D('cam')
    check('free look holds while Pip stands still',ad(c['yaw'],c['ry']+math.pi)>1.3,c)
    # start running forward: camera blends back behind him
    pg.keyboard.down('w');W(1800);c=D('cam')
    check('running: camera re-centers behind Pip',ad(c['yaw'],c['ry']+math.pi)<0.35,c)
    pg.keyboard.up('w');W(300)
    # strafing with the stick held: heading must stay steady (no circles) while the camera swings round
    D('tp',0,0.05,0);W(200);c0=D('cam');pg.keyboard.down('ArrowRight');W(400);h0=D('cam')['ry'];W(1600);c1=D('cam');pg.keyboard.up('ArrowRight')
    check('holding a direction: Pip keeps running the same way (no circles)',ad(c1['ry'],h0)<0.15,(h0,c1['ry']))
    check('...while the camera swings round behind him',ad(c1['yaw'],c1['ry']+math.pi)<ad(c0['yaw'],h0+math.pi)-0.6,(c0,c1))
    W(300);c=D('cam');check('letting go re-syncs the controls to the camera',not c['held'] and ad(c['moveYaw'],c['yaw'])<0.02,c)
    # running toward the camera: no 180 spin
    D('tp',0,0.05,0);W(1500);y0=D('cam')['yaw'];pg.keyboard.down('s');W(1500);c=D('cam');pg.keyboard.up('s')
    check('running at the screen: camera does not spin round',ad(c['yaw'],y0)<0.5,(y0,c))
    t0=time.time()
    while time.time()-t0<8 and ad(D('cam')['yaw'],D('cam')['ry']+math.pi)>0.3:W(100)
    c=D('cam');check('standing still a moment: camera swings round behind Pip',ad(c['yaw'],c['ry']+math.pi)<0.3,c)
    D('face',1.2);W(120);c=D('cam');check('...waits a moment first',ad(c['yaw'],1.2+math.pi)>0.8,c)
    W(2600);c=D('cam');check('...then behind whatever way he faces',ad(c['yaw'],1.2+math.pi)<0.3,c)
    # reset: R snaps the view behind Pip even when standing
    W(300);D('setcam',D('cam')['yaw']+2.2);W(300);pg.keyboard.press('r');W(1300);c=D('cam')
    check('R resets the view behind Pip',ad(c['yaw'],c['ry']+math.pi)<0.3,c)
    # dragging (free look) while running pauses centering, then it blends back after letting go
    D('tp',0,0.05,0);pg.keyboard.down('w');W(600)
    pg.mouse.move(800,400);pg.mouse.down(button='right');pg.mouse.move(1000,400,steps=8);W(500);g=D('cam')['gain'];c=D('cam')
    check('while dragging the view, centering pauses',g<0.2,g)
    pg.mouse.up(button='right');W(1800);c=D('cam');pg.keyboard.up('w')
    check('after letting go, it blends back behind Pip',ad(c['yaw'],c['ry']+math.pi)<0.4,c)
    # spring arm: a wall between Pip and the camera pulls the camera in
    D('tp',0,0.05,-79);D('setcam',0,0.38);W(900);c=D('cam')
    check('spring arm shortens when a block is behind Pip',c['arm']<4.5,c['arm'])
    D('tp',0,0.05,-85);W(1500);c=D('cam')
    check('...and eases back out when it is clear',c['arm']>8.5,c['arm'])
    check('no page errors',not errs,errs[:3])
    b.close()
print('\nALL PASS' if not fails else f'\n{len(fails)} FAILED')
