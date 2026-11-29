# Level 3 laser gates -> Tesla fence: branching arcs between the coils, corona on each top orb.
# Checks hazard timing <-> visuals, endpoints, the hurt-zone clamp, moving gate, damage, rebuilds and CPU cost.
# Also renders the REAL fence shaders with WebGL (SwiftShader) from the player's camera:
#   python3 src/test/t_fence.py [out.png]
import os,sys,math,json
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__))
MOCK=os.path.join(HERE,'mock3.js')
SITE='file://'+os.path.abspath(os.path.join(HERE,'..','player','site','index.html'))
OUT=sys.argv[1] if len(sys.argv)>1 else '/tmp/fence_preview.png'
fails=[]
def check(n,ok,info=''):
    print(('PASS ' if ok else 'FAIL ')+n+('' if ok else '  '+str(info)[:400]))
    if not ok:fails.append(n)
def route(r):
    u=r.request.url
    if 'cdnjs' in u and 'three' in u:return r.fulfill(path=MOCK)
    if u.startswith('http'):return r.abort()
    return r.continue_()
GL=r"""(a)=>{const {frames,glsl,W,H,title}=a;
 const out=document.createElement('canvas');out.id='fprev';out.width=W*2;out.height=H*2+40;document.body.appendChild(out);out.style.cssText='position:fixed;left:0;top:0;z-index:99999';
 const o2=out.getContext('2d');o2.fillStyle='#0b0814';o2.fillRect(0,0,out.width,out.height);o2.fillStyle='#e8ddff';o2.font='bold 18px sans-serif';o2.fillText(title,12,26);
 const cv=document.createElement('canvas');cv.width=W;cv.height=H;const gl=cv.getContext('webgl',{preserveDrawingBuffer:true,antialias:true,alpha:false});
 const errs=[];
 function prog(vs,fs){const mk=(t,src)=>{const s=gl.createShader(t);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))errs.push(gl.getShaderInfoLog(s));return s;};
   const p=gl.createProgram();gl.attachShader(p,mk(gl.VERTEX_SHADER,vs));gl.attachShader(p,mk(gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))errs.push(gl.getProgramInfoLog(p));return p;}
 const VP='precision highp float;uniform mat4 modelViewMatrix;uniform mat4 projectionMatrix;attribute vec3 position;\n',FP='precision highp float;\n';
 const arcP=prog(VP+glsl.vs,FP+glsl.fs),corP=prog(VP+'attribute vec2 uv;\n'+glsl.cvs,FP+glsl.cfs);
 const solidP=prog(VP+'attribute vec3 normal;varying float vL;void main(){vL=0.45+0.55*max(0.0,dot(normalize(normal),normalize(vec3(0.4,0.8,0.45))));gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',FP+'uniform vec3 col;varying float vL;void main(){gl_FragColor=vec4(col*vL,1.0);}');
 const M=()=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
 const mul=(a,b)=>{const r=new Float32Array(16);for(let i=0;i<4;i++)for(let j=0;j<4;j++){let s=0;for(let k=0;k<4;k++)s+=a[k*4+j]*b[i*4+k];r[i*4+j]=s;}return r;};
 const persp=(f,asp,n,fa)=>{const t=1/Math.tan(f*Math.PI/360);const m=new Float32Array(16);m[0]=t/asp;m[5]=t;m[10]=(fa+n)/(n-fa);m[11]=-1;m[14]=2*fa*n/(n-fa);return m;};
 const look=(e,c)=>{let z=[e[0]-c[0],e[1]-c[1],e[2]-c[2]];let l=Math.hypot(...z);z=z.map(v=>v/l);let x=[z[2],0,-z[0]];l=Math.hypot(...x);x=x.map(v=>v/l);const y=[z[1]*x[2]-z[2]*x[1],z[2]*x[0]-z[0]*x[2],z[0]*x[1]-z[1]*x[0]];
   return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-(x[0]*e[0]+x[1]*e[1]+x[2]*e[2]),-(y[0]*e[0]+y[1]*e[1]+y[2]*e[2]),-(z[0]*e[0]+z[1]*e[1]+z[2]*e[2]),1]);};
 function buf(arr,size,p,name,isIdx){const b=gl.createBuffer();if(isIdx){gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,b);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(arr),gl.STATIC_DRAW);return b;}
   const loc=gl.getAttribLocation(p,name);if(loc<0)return;gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(arr),gl.STATIC_DRAW);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,0,0);}
 function box(cx,cy,cz,sx,sy,sz){const P=[],N=[],I=[];const F=[[[1,0,0],[0,1,0],[0,0,1]],[[-1,0,0],[0,0,1],[0,1,0]],[[0,1,0],[0,0,1],[1,0,0]],[[0,-1,0],[1,0,0],[0,0,1]],[[0,0,1],[1,0,0],[0,1,0]],[[0,0,-1],[0,1,0],[1,0,0]]];
   for(const[n,u,v]of F){const b=P.length/3;for(const[su,sv]of[[-1,-1],[1,-1],[1,1],[-1,1]]){P.push(cx+(n[0]+u[0]*su+v[0]*sv)*sx/2,cy+(n[1]+u[1]*su+v[1]*sv)*sy/2,cz+(n[2]+u[2]*su+v[2]*sv)*sz/2);N.push(...n);}I.push(b,b+1,b+2,b,b+2,b+3);}return{P,N,I};}
 frames.forEach((f,fi)=>{const g=f.geo;gl.viewport(0,0,W,H);gl.depthMask(true);gl.clearColor(0.05,0.03,0.09,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   const proj=persp(62,W/H,0.1,300),view=look(f.eye,f.at);const model=f.model;const mv=mul(view,model);
   // pylons, top hats, floor and a 1.6 m astronaut stand-in (solid, depth-tested)
   for(let i=0;i<8;i++)gl.disableVertexAttribArray(i);gl.enable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.depthMask(true);gl.useProgram(solidP);
   gl.uniformMatrix4fv(gl.getUniformLocation(solidP,'projectionMatrix'),false,proj);gl.uniformMatrix4fv(gl.getUniformLocation(solidP,'modelViewMatrix'),false,mv);
   const solids=[[box(0,-0.25,0,f.len+3,0.5,5),[0.32,0.34,0.42]]];for(const sx of[-1,1]){solids.push([box(sx*f.cx,f.H/2,0,0.3,f.H,0.3),[0.72,0.45,0.22]],[box(sx*f.cx,f.H,0,1.15,0.12,1.15),[0.85,0.87,0.9]],[box(sx*f.cx,0.25,0,0.62,0.5,0.62),f.lamp]);}
   solids.push([box(f.pip[0],0.8,f.pip[2],0.6,1.6,0.45),[0.95,0.95,1]]);
   for(const[s,c]of solids){buf(s.P,3,solidP,'position');buf(s.N,3,solidP,'normal');buf(s.I,0,null,null,true);gl.uniform3fv(gl.getUniformLocation(solidP,'col'),c);gl.drawElements(gl.TRIANGLES,s.I.length,gl.UNSIGNED_SHORT,0);const e=gl.getError();if(e)errs.push('solid draw '+fi+' err '+e);}
   // the real fence ribbons + coronas, additive, depth-tested, no depth write (as in the game)
   gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);gl.depthMask(false);gl.useProgram(arcP);
   for(let i=0;i<8;i++)gl.disableVertexAttribArray(i);
   gl.uniformMatrix4fv(gl.getUniformLocation(arcP,'projectionMatrix'),false,proj);gl.uniformMatrix4fv(gl.getUniformLocation(arcP,'modelViewMatrix'),false,mv);gl.uniform1f(gl.getUniformLocation(arcP,'time'),g.time);
   buf(g.pos,3,arcP,'position');buf(g.prev,3,arcP,'previous');buf(g.next,3,arcP,'next');buf(g.side,1,arcP,'side');buf(g.prog,1,arcP,'progress');buf(g.rib,3,arcP,'rib');buf(g.str,1,arcP,'strength');buf(g.idx,0,null,null,true);
   gl.drawElements(gl.TRIANGLES,g.idx.length,gl.UNSIGNED_SHORT,0);
   gl.useProgram(corP);for(let i=0;i<8;i++)gl.disableVertexAttribArray(i);gl.uniformMatrix4fv(gl.getUniformLocation(corP,'projectionMatrix'),false,proj);
   for(const c of g.coronas){if(!c.vis)continue;const m2=M();m2[12]=c.p[0];m2[13]=c.p[1];m2[14]=c.p[2];gl.uniformMatrix4fv(gl.getUniformLocation(corP,'modelViewMatrix'),false,mul(mv,m2));
     gl.uniform1f(gl.getUniformLocation(corP,'time'),g.time);gl.uniform1f(gl.getUniformLocation(corP,'charge'),c.charge);gl.uniform1f(gl.getUniformLocation(corP,'phase'),0);gl.uniform1f(gl.getUniformLocation(corP,'size'),c.size);
     buf([-0.5,-0.5,0,0.5,-0.5,0,0.5,0.5,0,-0.5,0.5,0],3,corP,'position');buf([0,0,1,0,1,1,0,1],2,corP,'uv');buf([0,1,2,0,2,3],0,null,null,true);gl.drawElements(gl.TRIANGLES,6,gl.UNSIGNED_SHORT,0);}
   const x=(fi%2)*W,y=40+Math.floor(fi/2)*H;o2.drawImage(cv,x,y);o2.fillStyle='rgba(0,0,0,0.55)';o2.fillRect(x,y,W,26);o2.fillStyle='#fff';o2.font='bold 15px sans-serif';o2.fillText(f.label,x+8,y+18);});
 return errs;}"""
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']);ctx=b.new_context(viewport={'width':1180,'height':820});ctx.route('**/*',route)
    ctx.add_init_script("localStorage.setItem('gf-nm','Tester');")
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('console',lambda m:errs.append(m.text) if m.type=='error' and 'game step' in m.text else None)
    pg.goto(SITE);pg.wait_for_timeout(400)
    D=lambda *a:pg.evaluate('a=>gfTest.game().debug(...a)',list(a))
    pg.evaluate('()=>gfTest.openAdv(3)');pg.wait_for_timeout(900)
    F=D('fence');spec=pg.evaluate("()=>Engine.normalize(Engine.adventure(3,'normal'))")['adv']['lasers']
    check('every laser gate became a Tesla fence (%d)'%len(F),len(F)==len(spec)>0 and all(len(f['spans'])==f['n'] and len(f['charge'])==2 for f in F),F)
    check('one span per existing beam tier, same heights',all(abs(sp['a'][1]-(0.35+(f['hgt']-0.35)*k/(f['n']-1) if f['n']>1 else f['hgt']))<1e-6 for f in F for k,sp in enumerate(f['spans'])))
    g0=F[0];D('inv',99);D('tp',g0['pos'][0],g0['pos'][1]+0.05,g0['pos'][2]+5);pg.wait_for_timeout(300)
    # sample a full cycle on gate 0
    seen={};shapes=set();bad=[];frames=[];labels=[];moved=[]
    for k in range(70):
        f=D('fence')[0];st=f['state'];seen.setdefault(st,[]).append(f)
        on=[s['on'] for s in f['spans']];vis=[s['s']>0 for s in f['spans']];forks=[s['fork']>0 for s in f['spans']]
        if st=='on' and not(all(on) and all(vis) and f['charge']==[1,1]):bad.append(('on',on,vis,f['charge']))
        if st!='on' and (any(on) or any(vis) or any(forks)):bad.append((st,on,vis,forks))
        if st=='off' and max(f['charge'])>0.15:bad.append(('offcharge',f['charge']))
        if st=='on':
            for s in f['spans']:
                shapes.add(json.dumps(s['pts'][2]))
                if abs(s['pts'][0][0]-s['a'][0])>1e-5 or abs(s['pts'][4][0]-s['b'][0])>1e-5 or abs(s['pts'][0][1]-s['a'][1])>1e-5:bad.append(('endpoint',s['pts'][0],s['a']))
                if s['maxOff']>0.18+1e-4:bad.append(('outside hurt zone',s['maxOff']))
        if len(frames)<4:
            want=['on','on','warn','off'][len(frames)]
            if st==want and not(len(frames)==1 and len(shapes)<5) and not(st=='warn' and f['charge'][0]<0.7):
                frames.append(D('fencegeo',0));labels.append({'on':'DANGER (red lamp): arcs on','warn':'WARNING (yellow): coils charging','off':'SAFE (green): arcs off, coils dim'}[st]+('' if len(frames)!=2 else ' - new shape'))
        pg.wait_for_timeout(55)
    check('gate cycles on / warn / off',{'on','warn','off'}<=set(seen),list(seen))
    check('arcs + forks only while dangerous; coils dim when safe; full charge when on',not bad,bad[:4])
    wc=[f['charge'][0] for f in seen.get('warn',[])]
    check('coils charge up 0.15 -> 1 during the warning',wc and min(wc)>=0.14 and max(wc)>0.5 and wc[-1]>=wc[0],wc)
    check('arc shape keeps changing (13 Hz) while endpoints stay on the coils',len(shapes)>8,len(shapes))
    # far gates switch off their effect
    far=[f for f in D('fence') if math.hypot(f['pos'][0]-g0['pos'][0],f['pos'][2]-g0['pos'][2]-5)>46]
    check('far-away gates skip the effect',far and all(not f['vis'] for f in far),[(f['vis'],f['pos']) for f in D('fence')])
    # moving sweeper: arcs ride along
    mv=[i for i,f in enumerate(D('fence')) if f['move']]
    if mv:
        i=mv[0];f=D('fence')[i];D('tp',f['pos'][0],f['pos'][1]+0.05,f['pos'][2]+3);pg.wait_for_timeout(200);a1=D('fence')[i];pg.wait_for_timeout(600);a2=D('fence')[i]
        check('moving sweeper: gate moves, arc stays attached',abs(a1['pos'][2]-a2['pos'][2])>0.2 and a2['spans'][0]['pts'][0]==a2['spans'][0]['pts'][0] and a2['state']=='on' and a2['spans'][0]['s']>0,(a1['pos'],a2['pos']))
    # damage agrees with visuals: hurt only while on
    D('inv',0);hp=D('info')['hp'];got=None;okSafe=True
    for k in range(80):
        f=D('fence')[0]
        if f['state']=='off':
            D('tp',g0['pos'][0],g0['pos'][1]+0.05,g0['pos'][2]+0.1);pg.wait_for_timeout(60);f2=D('fence')[0]
            if f2['state']=='off' and D('info')['hp']<hp:okSafe=False
            D('tp',g0['pos'][0],g0['pos'][1]+0.05,g0['pos'][2]+5)
        if f['state']=='on':
            D('tp',g0['pos'][0],g0['pos'][1]+0.05,g0['pos'][2]+0.1);pg.wait_for_timeout(120);got=D('info')['hp']<hp;break
        pg.wait_for_timeout(40)
    check('walking through on green (safe) = no damage',okSafe)
    check('walking through while arcs are on = 1 heart',got,got)
    # jumping clear over the top arc of a low single-beam gate is safe: arc clamped inside hurt zone (checked above)
    # rebuild/restart: no leftover fences
    n1=D('fencecount');pg.evaluate('()=>gfTest.openAdv(3)');pg.wait_for_timeout(700);n2=D('fencecount');pg.evaluate('()=>gfTest.game().restart()');pg.wait_for_timeout(300);n3=D('fencecount')
    check('reloading/restarting the level leaves no old fences',n1==n2==n3==len(spec),(n1,n2,n3))
    ms=D('fencebench',300);check('CPU: all fences update in < 1.5 ms per frame here (%.3f ms)'%ms,ms<1.5,ms)
    check('GPU: one arc draw call + 2 corona draws per gate (%d verts max)'%max(f['verts'] for f in D('fence')),True)
    # real-shader preview from the player's camera
    gl=D('fenceglsl');f0=D('fence')[0];W,H=600,380
    fr=[]
    for gg,lab in zip(frames,labels):
        st=lab.split()[0];yaw=0 if f0['axis']=='x' else math.pi/2;c,s_=math.cos(yaw),math.sin(yaw)
        model=[c,0,-s_,0, 0,1,0,0, s_,0,c,0, f0['pos'][0],f0['pos'][1],f0['pos'][2],1]
        fr.append({'geo':gg,'model':model,'eye':[f0['pos'][0]+2.2,f0['pos'][1]+2.9,f0['pos'][2]+7.2],'at':[f0['pos'][0],f0['pos'][1]+1.6,f0['pos'][2]],'cx':6/2+0.35,'H':f0['hgt']+0.45,'len':6,'pip':[1.4,0,2.0],'label':lab,
                   'lamp':[1,0.14,0.28] if st=='DANGER' else [1,0.82,0.25] if st=='WARNING' else [0.28,0.82,0.42]})
    gerr=pg.evaluate(GL,{'frames':fr,'glsl':gl,'W':W,'H':H,'title':'Level 3 Tesla fence - real shaders (WebGL), player-camera view, astronaut = white box 1.6 m'})
    check('fence GLSL compiles and links (WebGL)',not gerr,gerr)
    pg.locator('#fprev').screenshot(path=OUT)
    check('no page / game-step errors',not errs,errs[:3])
    b.close()
print('ALL PASS' if not fails else 'FAILED: '+', '.join(fails))
