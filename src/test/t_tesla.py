# Tesla-field orbs (Level 4, trial 3): checks the effect runs, moves, strikes, and the stand-still shock.
# Also writes a player-camera preview: the orbs' real geometry projected through the game camera
# (additive, like the real renderer, without bloom). Run: python3 src/test/t_tesla.py [out.png]
import os,sys,json,math
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__))
MOCK=os.path.join(HERE,'mock3.js')
SITE='file://'+os.path.abspath(os.path.join(HERE,'..','player','site','index.html'))
OUT=sys.argv[1] if len(sys.argv)>1 else '/tmp/tesla_preview.png'
fails=[]
def check(n,ok,info=''):
    print(('PASS ' if ok else 'FAIL ')+n+('' if ok else '  '+str(info)[:300]))
    if not ok:fails.append(n)
def route(r):
    u=r.request.url
    if 'cdnjs' in u and 'three' in u:return r.fulfill(path=MOCK)
    if u.startswith('http'):return r.abort()
    return r.continue_()
DRAW=r"""(args)=>{const {frames,plats,W,H,labels,title}=args;
 const cv=document.createElement('canvas');cv.width=W*2+30;cv.height=(H+40)*Math.ceil(frames.length/2)+60;const g=cv.getContext('2d');
 g.fillStyle='#16121f';g.fillRect(0,0,cv.width,cv.height);g.fillStyle='#fff';g.font='bold 22px sans-serif';g.fillText(title,12,32);
 const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cr=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],nz=a=>{const l=Math.hypot(...a)||1;return a.map(x=>x/l);};
 frames.forEach((F,fi)=>{const ox=10+(fi%2)*(W+10),oy=50+Math.floor(fi/2)*(H+40);g.save();g.beginPath();g.rect(ox,oy,W,H);g.clip();
  const bg=g.createLinearGradient(0,oy,0,oy+H);bg.addColorStop(0,'#2a0f4a');bg.addColorStop(1,'#120725');g.fillStyle=bg;g.fillRect(ox,oy,W,H);
  const f=nz(sub(F.tg,F.cam)),r=nz(cr(f,[0,1,0])),u=cr(r,f),tf=1/Math.tan(31*Math.PI/180);
  const P=p=>{const d=sub(p,F.cam);const z=dot(d,f);if(z<0.15)return null;return[ox+W/2+dot(d,r)/z*tf*H/2,oy+H/2-dot(d,u)/z*tf*H/2,z];};
  // platforms (far to near)
  const ps=plats.map(p=>({p,d:Math.hypot(p.x-F.cam[0],p.z-F.cam[2])})).filter(x=>x.d<70).sort((a,b)=>b.d-a.d);
  for(const {p} of ps){const y=p.y,x0=p.x-p.w/2,x1=p.x+p.w/2,z0=p.z-p.d/2,z1=p.z+p.d/2;const top=[[x0,y,z0],[x1,y,z0],[x1,y,z1],[x0,y,z1]].map(P),fr=[[x0,y,z1],[x1,y,z1],[x1,y-p.h,z1],[x0,y-p.h,z1]].map(P);
   for(const [q,c] of [[fr,'#1c1d2a'],[top,'#3b3f55']]){if(q.some(v=>!v))continue;g.beginPath();q.forEach((v,i)=>i?g.lineTo(v[0],v[1]):g.moveTo(v[0],v[1]));g.closePath();g.fillStyle=c;g.fill();}
   if(!top.some(v=>!v)){g.strokeStyle='rgba(220,230,255,.8)';g.lineWidth=1.5;g.beginPath();g.moveTo(top[3][0],top[3][1]);g.lineTo(top[2][0],top[2][1]);g.stroke();}}
  // Pip (simple stand-in at the real position and size)
  const pf=P(F.pip),ph=P([F.pip[0],F.pip[1]+1.8,F.pip[2]]);if(pf&&ph){const hh=pf[1]-ph[1];g.fillStyle='#e8e2f5';g.fillRect(pf[0]-hh*0.2,ph[1]+hh*0.3,hh*0.4,hh*0.7);g.beginPath();g.arc(pf[0],ph[1]+hh*0.18,hh*0.2,0,7);g.fill();g.fillStyle='#2b4fd6';g.fillRect(pf[0]-hh*0.2,ph[1]+hh*0.55,hh*0.4,hh*0.15);}
  g.globalCompositeOperation='lighter';
  for(const w of F.wells){const c=P(w.c);if(!c)continue;const k=H/2*tf/c[2];
   const rg=g.createRadialGradient(c[0],c[1],0,c[0],c[1],0.85*k*1.4);rg.addColorStop(0,'rgba(255,240,255,1)');rg.addColorStop(0.35,'rgba(255,220,255,.9)');rg.addColorStop(0.6,'rgba(176,107,255,.35)');rg.addColorStop(1,'rgba(176,107,255,0)');g.fillStyle=rg;g.beginPath();g.ellipse(c[0],c[1],0.85*k*1.4*w.core,0.85*k*1.4,0,0,7);g.fill();
   const A=w.pos,Cc=w.col;for(let i=0;i<A.length;i+=9){const c0=Cc[i]+Cc[i+3]+Cc[i+6];if(c0<0.02)continue;const a=P([A[i]+w.c[0],A[i+1]+w.c[1],A[i+2]+w.c[2]]),b=P([A[i+3]+w.c[0],A[i+4]+w.c[1],A[i+5]+w.c[2]]),d=P([A[i+6]+w.c[0],A[i+7]+w.c[1],A[i+8]+w.c[2]]);if(!a||!b||!d)continue;
    const cl=j=>Math.min(255,Math.round((Cc[i+j]+Cc[i+3+j]+Cc[i+6+j])/3*255));g.fillStyle='rgb('+cl(0)+','+cl(1)+','+cl(2)+')';g.beginPath();g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);g.lineTo(d[0],d[1]);g.closePath();g.fill();}}
  g.globalCompositeOperation='source-over';g.restore();g.fillStyle='#d9c2ff';g.font='16px sans-serif';g.fillText(labels[fi],ox+4,oy+H+22);});
 document.body.appendChild(cv);cv.id='tfprev';cv.style.cssText='position:fixed;left:0;top:0;z-index:999999';return cv.toDataURL();}"""
with sync_playwright() as p:
    b=p.chromium.launch();ctx=b.new_context(viewport={'width':1400,'height':1300});ctx.route('**/*',route)
    ctx.add_init_script("localStorage.setItem('gf-nm','Tester');")
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(SITE);pg.wait_for_timeout(400)
    pg.evaluate('()=>gfTest.openAdv(4)');pg.wait_for_timeout(700)
    D=lambda *a:pg.evaluate('a=>gfTest.game().debug(...a)',list(a))
    s=pg.evaluate('()=>Engine.normalize(Engine.adventure(4))');A=s['adv'];wells=[f for f in A['fields'] if f['type']=='well']
    # the path platforms of trial 3 sit between the wells; stand on the 2nd one
    path=[q for q in s['platforms'] if q['w']==3 and q['d']==3 and q['kind']=='normal']
    st=path[1];D('inv',99);D('tp',st['x'],st['y']+0.05,st['z']+1.2);pg.wait_for_timeout(900)
    i=D('info');check('6 Tesla orbs built, all lit',len(i['tesla'])==6 and all(t['lit']>100 for t in i['tesla'][:3]),i['tesla'])
    frames=[];labels=[];heads=[]
    for k in range(4):
        g=D('tfgeo');frames.append(g);labels.append(f'{0.83+k*0.17:.2f} s  (player camera, normal gameplay)');pg.wait_for_timeout(167)
        # head of current 0 of the nearest orb: first tip strip centre
        w=g['wells'][0];heads.append(w['pos'][0:3])
    moved=[math.dist(heads[k],heads[k+1]) for k in range(3)]
    check('current tips race around the shell (move every frame)',all(m>0.3 for m in moved),moved)
    # bolts and glitch happen within a few seconds
    seen_b=False
    for k in range(30):
        g=D('tfgeo');w=g['wells'][0];n=len(w['pos'])
        # bolt block sits after 5 currents
        start=8*(20*18+48+12)*3;cnt=sum(1 for j in range(start,start+156*3,3) if w['col'][j]>0.05)
        if cnt>20:seen_b=True;break
        pg.wait_for_timeout(120)
    check('occasional forked bolt from the core through the shell',seen_b)
    # stand-still rule
    D('tp',st['x'],st['y']+0.05,st['z']);D('inv',0);pg.wait_for_timeout(300);hp0=D('info')['hp'];reach=[];shock_frames=[]
    for k in range(32):
        pg.wait_for_timeout(120);i=D('info');reach.append(max(t['reach'] for t in i['tesla']))
        if 0.35<reach[-1]<0.75 and len(shock_frames)<1:shock_frames.append(D('tfgeo'))
        if reach[-1]>0.75 and len(shock_frames)<2:shock_frames.append(D('tfgeo'))
        if i['hp']<hp0:break
    check('standing still: current reaches toward Pip',max(reach)>0.3,reach)
    check('standing still too long: Pip gets shocked',D('info')['hp']<hp0,(hp0,D('info')))
    # moving resets it
    D('inv',99);pg.wait_for_timeout(1300);D('tp',st['x'],st['y']+0.05,st['z']);pg.wait_for_timeout(300);r1=max(t['reach'] for t in D('info')['tesla'])
    D('tp',st['x'],st['y']+0.05,st['z']+1.2);pg.wait_for_timeout(150);D('tp',st['x'],st['y']+0.05,st['z']);pg.wait_for_timeout(120);r2=max(t['reach'] for t in D('info')['tesla'])
    # (stillT is 0.5 s on normal, so these checks look within 0.3 s of the last move)
    check('no reaching while Pip keeps moving',r1==0 and r2==0,(r1,r2))
    frames+=shock_frames;labels+=['standing still ~2.5 s: current bulges and reaches','about to shock: move!'][:len(shock_frames)]
    pg.evaluate(DRAW,{'frames':frames,'plats':s['platforms'],'W':640,'H':400,'labels':labels,'title':'Level 4 Tesla field orbs: player-camera preview (real effect geometry, additive, no bloom)'})
    pg.locator('#tfprev').screenshot(path=OUT)
    check('no page errors',not errs,errs)
    b.close()
print('ALL PASS' if not fails else 'FAILED: '+', '.join(fails))
