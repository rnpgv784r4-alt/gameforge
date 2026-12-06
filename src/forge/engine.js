
window.Engine=(function(){
'use strict';
const T=window.THREE;
const clamp=(v,a,b,d)=>{v=Number(v);return Number.isFinite(v)?Math.min(b,Math.max(a,v)):d;};
const hex=(c,d)=>typeof c==='string'&&/^#[0-9a-fA-F]{6}$/.test(c)?c:d;
const txt=(s,n,d)=>typeof s==='string'&&s.trim()?s.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,n):d;
const one=(v,list,d)=>list.includes(v)?v:d;
const arr=(a,n)=>Array.isArray(a)?a.slice(0,n):[];
const TYPES=['robot','slime','drone','monster','ghost'];

// ================= sound catalogue (kid labels) =================
const SFX={boing:'Boing',hop:'Hop',blip:'Blip',coin:'Coin',chime:'Chime',zap:'Zap',laser:'Laser',pop:'Pop',splash:'Splash',sizzle:'Sizzle',crash:'Crash',whoosh:'Whoosh',step:'Step',thud:'Thud',ding:'Ding',fanfare:'Ta-da!',buzzer:'Buzzer',tick:'Tick-tock',ouch:'Ouch',none:'No sound'};
const EVENTS=[
  ['Moving',[['jump','Jump','hop'],['land','Land','thud'],['dash','Dash','whoosh'],['step','Footsteps','step']]],
  ['Touching',[['coin','Grab a coin','coin'],['lava','Hit lava','sizzle'],['bounce','Bounce pad','boing'],['break','Break a block','crash']]],
  ['Game',[['start','Game starts','chime'],['checkpoint','Checkpoint','ding'],['timerlow','Time running out','tick'],['win','You win','fanfare'],['lose','Game over','buzzer']]],
  ['Blasting',[['shoot','Blast','zap'],['pop','Bad guy pops','pop'],['hurt','Ouch','ouch']]]];
const EV={};for(const[,list]of EVENTS)for(const[k,label,def]of list)EV[k]={label,def};
const QUIET={step:0.35};
const MUSIC={chiptune:'8-bit Chiptune',synthwave:'Upbeat Synthwave',spooky:'Spooky Ambient',orchestral:'Epic Orchestral',none:'No music'};
const AMB={wind:'Wind',waves:'Ocean waves',birds:'Birds',bubbles:'Bubbles',lava:'Bubbling lava',spooky:'Spooky hum',machine:'Robot machines'};
const AMB_COL={wind:'#bfe6ff',waves:'#4dabff',birds:'#47d16a',bubbles:'#7ff7ff',lava:'#ff6a1a',spooky:'#c58cff',machine:'#ffd23f'};

// ================= audio =================
const Audio=(function(){
  let ac=null,master=null,musicBus=null,sfxBus=null,noiseBuf=null,muted=false;const subs=[];
  let asleep=false,sleepMusic=null;   // app in the background (see sleep/wake)
  try{muted=localStorage.getItem('gf-muted')==='1';}catch(e){}
  function unlock(){
    if(ac){if(ac.state!=='running'){ac.resume().catch(()=>{});kickIOS();}return true;}
    try{ac=new(window.AudioContext||window.webkitAudioContext)();}catch(e){ac=null;return false;}
    master=ac.createGain();master.gain.value=muted?0:1;master.connect(ac.destination);
    musicBus=ac.createGain();musicBus.gain.value=0.32;musicBus.connect(master);
    sfxBus=ac.createGain();sfxBus.gain.value=0.9;sfxBus.connect(master);
    noiseBuf=ac.createBuffer(1,ac.sampleRate*2,ac.sampleRate);const d=noiseBuf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
    if(pendingMusic)startMusic(pendingMusic);
    kickIOS();return true;
  }
  // iPhone / iPad: sound only unlocks if something plays during the tap itself, so play one silent sample
  function kickIOS(){try{const b=ac.createBuffer(1,1,22050),src=ac.createBufferSource();src.buffer=b;src.connect(ac.destination);src.start(0);}catch(e){}}
  const running=()=>!!ac&&ac.state==='running';
  function setMuted(b){muted=!!b;try{localStorage.setItem('gf-muted',muted?'1':'0');}catch(e){}if(master)master.gain.setTargetAtTime(muted?0:1,ac.currentTime,0.03);subs.forEach(f=>{try{f(muted);}catch(e){}});}
  const mtof=m=>440*Math.pow(2,(m-69)/12);
  function tone(type,f0,f1,dur,vol,t,bus,opt){opt=opt||{};const o=ac.createOscillator(),g=ac.createGain();o.type=type;o.frequency.setValueAtTime(f0,t);if(f1&&f1!==f0)o.frequency.exponentialRampToValueAtTime(Math.max(20,f1),t+dur);if(opt.detune)o.detune.value=opt.detune;
    const a=opt.attack||0.005;g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(Math.max(0.0002,vol),t+a);g.gain.exponentialRampToValueAtTime(0.0001,t+dur+(opt.release||0));
    let out=g;if(opt.lp){const f=ac.createBiquadFilter();f.type='lowpass';f.frequency.value=opt.lp;g.connect(f);out=f;}
    o.connect(g);out.connect(bus||sfxBus);o.start(t);o.stop(t+dur+(opt.release||0)+0.05);}
  function noise(dur,vol,type,f0,f1,t,bus){const s=ac.createBufferSource();s.buffer=noiseBuf;const f=ac.createBiquadFilter();f.type=type;f.frequency.setValueAtTime(f0,t);if(f1)f.frequency.exponentialRampToValueAtTime(f1,t+dur);const g=ac.createGain();g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(0.0001,t+dur);s.connect(f);f.connect(g);g.connect(bus||sfxBus);s.start(t,Math.random());s.stop(t+dur+0.05);}
  const LIB={
    boing:(t,p,v)=>{tone('sine',180*p,620*p,0.12,0.5*v,t);tone('sine',620*p,260*p,0.18,0.35*v,t+0.12);},
    hop:(t,p,v)=>tone('square',320*p,640*p,0.12,0.12*v,t),
    blip:(t,p,v)=>tone('square',660*p,660*p,0.07,0.12*v,t),
    uiclick:(t,p,v)=>{noise(0.012,0.3*v,'highpass',3200*p,null,t);tone('sine',1900*p,950*p,0.035,0.09*v,t);},   // menu button tick
    coin:(t,p,v)=>{tone('square',988*p,988*p,0.07,0.1*v,t);tone('square',1319*p,1319*p,0.16,0.1*v,t+0.07);},
    chime:(t,p,v)=>{[1046,1318,1568].forEach((f,i)=>tone('triangle',f*p,f*p,0.35,0.22*v,t+i*0.09));},
    zap:(t,p,v)=>tone('sawtooth',900*p,140*p,0.14,0.1*v,t),
    laser:(t,p,v)=>tone('square',1500*p,300*p,0.12,0.09*v,t),
    pop:(t,p,v)=>{noise(0.09,0.5*v,'bandpass',1400*p,600*p,t);tone('sine',520*p,90*p,0.12,0.3*v,t);},
    splash:(t,p,v)=>noise(0.45,0.5*v,'lowpass',3500*p,300,t),
    sizzle:(t,p,v)=>{noise(0.4,0.35*v,'highpass',3500*p,6000,t);tone('sawtooth',200*p,70*p,0.25,0.12*v,t);},
    crash:(t,p,v)=>{noise(0.35,0.6*v,'lowpass',1800*p,120,t);tone('square',150*p,50*p,0.25,0.12*v,t);},
    whoosh:(t,p,v)=>noise(0.28,0.5*v,'bandpass',350*p,2400*p,t),
    step:(t,p,v)=>noise(0.05,0.45*v,'lowpass',700*p,300,t),
    thud:(t,p,v)=>tone('sine',130*p,45*p,0.14,0.5*v,t),
    ding:(t,p,v)=>{tone('triangle',1568*p,1568*p,0.6,0.25*v,t);tone('sine',3136*p,3136*p,0.3,0.06*v,t);},
    fanfare:(t,p,v)=>{[523,659,784].forEach((f,i)=>tone('square',f*p,f*p,0.11,0.09*v,t+i*0.12,null,{lp:3000}));tone('square',1046*p,1046*p,0.5,0.1*v,t+0.36,null,{lp:3000});},
    buzzer:(t,p,v)=>tone('sawtooth',150*p,110*p,0.55,0.12*v,t,null,{lp:1200}),
    tick:(t,p,v)=>tone('square',2000*p,2000*p,0.025,0.08*v,t),
    ouch:(t,p,v)=>tone('square',420*p,150*p,0.22,0.1*v,t),
    charge:(t,p,v)=>{tone('sawtooth',180*p,720*p,0.7,0.06*v,t,null,{lp:2400});noise(0.6,0.12*v,'bandpass',1800*p,600,t);},
    pulsecharge:(t,p,v)=>{tone('square',220*p,880*p,0.9,0.045*v,t,null,{lp:1800});},
    pulse:(t,p,v)=>{tone('sawtooth',1200*p,160*p,0.35,0.11*v,t,null,{lp:4200});tone('square',70*p,45*p,0.25,0.09*v,t);},
    teslazap:(t,p,v)=>{noise(0.14,0.55*v,'highpass',2600*p,7500,t);tone('sawtooth',1500*p,170*p,0.17,0.13*v,t,null,{lp:5200});noise(0.06,0.45*v,'bandpass',950*p,320,t+0.015);tone('square',90*p,60*p,0.1,0.08*v,t);},
    none:()=>{}
  };
  function play(name,vol,pitch){if(!ac||!LIB[name])return;try{LIB[name](ac.currentTime+0.005,pitch||1,vol==null?1:vol);}catch(e){}}
  // ---- music ----
  let mus=null,pendingMusic=null;
  const G={
    chiptune:{bpm:150,chords:[[48,4,7],[43,4,7],[45,3,7],[41,4,7]]},
    synthwave:{bpm:104,chords:[[45,3,7],[41,4,7],[48,4,7],[43,4,7]]},
    spooky:{bpm:68,chords:[[50,3,7],[46,4,7],[50,3,6],[45,4,7]]},
    orchestral:{bpm:92,chords:[[50,3,7],[46,4,7],[53,4,7],[45,4,7]]},
    arcade:{bpm:138,chords:[[48,4,7],[43,4,7],[45,3,7],[41,4,7]]}};   // the menu theme (not offered in the builder)
  // MENU THEME "Forge Fanfare": an 8-bar arcade tune in C (C-G-Am-F twice). A = the hook, B = it climbs
  // higher and runs back down into the loop. Notes are [step, midi, length] on a 16-step bar.
  const ARC=[
    [[0,76,2],[2,79,2],[4,84,3],[8,83,1],[9,84,1],[10,79,2],[12,76,4]],
    [[0,74,2],[2,79,2],[4,83,3],[8,81,1],[9,83,1],[10,79,2],[12,74,4]],
    [[0,72,2],[2,76,2],[4,81,3],[8,79,2],[10,76,2],[12,72,2],[14,76,2]],
    [[0,77,3],[4,81,3],[8,79,2],[10,77,2],[12,76,2],[14,74,2]],
    [[0,79,1],[1,81,1],[2,79,2],[4,76,2],[6,79,2],[8,84,4],[12,86,2],[14,88,2]],
    [[0,86,3],[4,83,2],[6,79,2],[8,81,2],[10,83,2],[12,86,4]],
    [[0,84,2],[2,83,2],[4,81,2],[6,76,2],[8,81,3],[12,84,2],[14,83,2]],
    [[0,81,2],[2,77,2],[4,81,2],[6,84,2],[8,83,2],[10,79,2],[12,86,2],[14,83,2]]];
  function stepArcade(i,t,sd){const bar=Math.floor(i/16)%8,s=i%16,ch=G.arcade.chords[bar%4],root=ch[0],tri=[root,root+ch[1],root+ch[2]];
    for(const[st,n,len]of ARC[bar])if(st===s){tone('square',mtof(n),0,sd*len*0.92,0.05,t,musicBus,{lp:3600});tone('triangle',mtof(n-12),0,sd*len*0.9,0.035,t,musicBus);}
    if(s%2===0)tone('triangle',mtof(root-12+(s%4===2?12:0)),0,sd*1.7,0.2,t,musicBus);                          // bouncing octave bass
    if(s%4===2)tri.forEach(n=>tone('square',mtof(n+12),0,sd*0.8,0.018,t,musicBus,{lp:2200}));                  // off-beat chord stabs
    if(s%4===0)kick(t,1);if(s===4||s===12)snare(t,1);if(s%2===0)hat(t,s%4===2?1:0.6);
    if(bar===7&&s>=12)snare(t,0.5);}                                                                              // little fill into the loop
  function kick(t,v){tone('sine',140,40,0.18,0.6*v,t,musicBus);}
  function snare(t,v){noise(0.14,0.35*v,'highpass',1500,null,t,musicBus);}
  function hat(t,v){noise(0.03,0.15*v,'highpass',7000,null,t,musicBus);}
  function stepMusic(g,i,t,sd){
    if(g==='arcade'){stepArcade(i,t,sd);return;}
    const cfg=G[g],bar=Math.floor(i/16)%4,s=i%16,ch=cfg.chords.at(bar),root=ch[0],tri=[root,root+ch[1],root+ch[2]];
    if(g==='chiptune'){
      const arp=[0,1,2,1,0,1,2,3].at(s%8);const n=arp===3?root+12:tri.at(arp);tone('square',mtof(n+24),0,sd*0.9,0.05,t,musicBus,{lp:4000});
      if(s%2===0)tone('triangle',mtof(root-12),0,sd*1.8,0.22,t,musicBus);
      if(s===0||s===8)kick(t,0.8);if(s===4||s===12)snare(t,0.7);if(s%2===1)hat(t,0.8);
    }else if(g==='synthwave'){
      if(s===0)tri.forEach(n=>{tone('sawtooth',mtof(n+12),0,sd*15,0.035,t,musicBus,{attack:0.25,lp:1400,detune:-8});tone('sawtooth',mtof(n+12),0,sd*15,0.035,t,musicBus,{attack:0.25,lp:1400,detune:8});});
      if(s%2===0)tone('sawtooth',mtof(root-12),0,sd*1.6,0.12,t,musicBus,{lp:500});
      if(s%4===2)tone('sine',mtof(tri.at((s/4|0)%3)+24),0,sd*1.8,0.06,t,musicBus);
      if(s===0||s===8)kick(t,1);if(s===4||s===12)snare(t,0.9);hat(t,0.5);
    }else if(g==='spooky'){
      if(s===0){tone('sine',mtof(root-12),0,sd*16,0.14,t,musicBus,{attack:1.2});tone('sine',mtof(root-11),0,sd*16,0.05,t,musicBus,{attack:1.5});tone('triangle',mtof(tri.at(1)),0,sd*16,0.04,t,musicBus,{attack:1.5,lp:900});}
      if(s%4===2&&Math.random()<0.35){const sc=[0,2,3,5,7,8,10];tone('triangle',mtof(root+24+sc.at(Math.floor(Math.random()*7))),0,sd*6,0.05,t,musicBus,{lp:3000});}
      if(s===8&&bar%2===1)tone('sine',70,40,0.5,0.25,t,musicBus);
    }else if(g==='orchestral'){
      if(s===0)tri.forEach(n=>tone('sawtooth',mtof(n),0,sd*15,0.04,t,musicBus,{attack:0.35,lp:1600}));
      if(s===0||s===6||s===10)tri.forEach(n=>tone('square',mtof(n+12),0,sd*1.5,0.03,t,musicBus,{lp:1800}));
      if(s===0||s===8)tone('sine',mtof(root-24)*1.0,mtof(root-24)*0.8,0.5,0.4,t,musicBus);
      if(s===12&&bar===3)[0,4,7].forEach((x,k)=>tone('square',mtof(root+12+x),0,sd*1.2,0.03,t+k*sd,musicBus,{lp:2000}));
    }
  }
  function startMusic(g){
    stopMusic();pendingMusic=g;if(!ac||!G[g])return;if(asleep){sleepMusic=g;return;}
    const sd=60/G[g].bpm/4;const st={g,i:0,next:ac.currentTime+0.12,sd,timer:0};
    st.timer=setInterval(()=>{if(!ac)return;while(st.next<ac.currentTime+0.15){try{stepMusic(st.g,st.i,st.next,st.sd);}catch(e){}st.next+=st.sd;st.i++;}},30);mus=st;
  }
  function stopMusic(){if(mus){clearInterval(mus.timer);mus=null;}}
  function stopAll(){stopMusic();pendingMusic=null;}
  // ---- ambient sound spots ----
  function ambient(kind){
    if(!ac)return null;
    const g=ac.createGain();g.gain.value=0;g.connect(sfxBus);const nodes=[];let lvl=0,nextBlip=0,ext=null;
    const src=()=>{const s=ac.createBufferSource();s.buffer=noiseBuf;s.loop=true;s.start();nodes.push(s);return s;};
    const filt=(type,f,q)=>{const x=ac.createBiquadFilter();x.type=type;x.frequency.value=f;if(q)x.Q.value=q;return x;};
    const lfo=(rate,depth,param)=>{const o=ac.createOscillator(),d=ac.createGain();o.frequency.value=rate;d.gain.value=depth;o.connect(d);d.connect(param);o.start();nodes.push(o);};
    const osc=(type,f)=>{const o=ac.createOscillator();o.type=type;o.frequency.value=f;o.start();nodes.push(o);return o;};
    try{
      if(kind==='wind'){const f=filt('bandpass',500,0.8);src().connect(f);f.connect(g);lfo(0.13,250,f.frequency);}
      else if(kind==='waves'){const f=filt('lowpass',700);const w=ac.createGain();w.gain.value=0.6;src().connect(f);f.connect(w);w.connect(g);lfo(0.12,0.4,w.gain);}
      else if(kind==='lava'){const f=filt('lowpass',260);src().connect(f);f.connect(g);}
      else if(kind==='spooky'){const a=osc('sine',110),b=osc('sine',116.5),m=ac.createGain();m.gain.value=0.35;a.connect(m);b.connect(m);m.connect(g);}
      else if(kind==='tesla'){const a=osc('sawtooth',60),b=osc('square',120.7),f=filt('bandpass',520,1.4),m=ac.createGain();m.gain.value=0.22;a.connect(f);b.connect(f);f.connect(m);m.connect(g);lfo(13,90,f.frequency);
        const hn=filt('highpass',4200),hg=ac.createGain();hg.gain.value=0.05;src().connect(hn);hn.connect(hg);hg.connect(g);lfo(9,0.035,hg.gain);ext={f,a,b};}
      else if(kind==='machine'){const a=osc('sawtooth',55),b=osc('square',110),f=filt('lowpass',380),m=ac.createGain();m.gain.value=0.25;a.connect(f);b.connect(f);f.connect(m);m.connect(g);lfo(2,120,f.frequency);}
    }catch(e){}
    return{
      tick(level,now,x){lvl=level;
        if(kind==='tesla'&&ext){x=x||0;try{const c=ac.currentTime;g.gain.setTargetAtTime(level*0.5*(1+1.2*x),c,0.08);ext.f.frequency.setTargetAtTime(520+x*1100,c,0.05);ext.a.frequency.setTargetAtTime(60+x*45,c,0.05);ext.b.frequency.setTargetAtTime(120.7+x*90,c,0.05);}catch(e){}
          if(level>0.05&&now>nextBlip){nextBlip=now+0.035+Math.random()*0.2*(1.25-level);const c=ac.currentTime,v=level*(0.7+x);try{noise(0.02+Math.random()*0.035,0.32*v,'highpass',2800+Math.random()*3500,null,c);if(Math.random()<0.22)tone('sawtooth',2200+Math.random()*900,700,0.05,0.05*v,c,null,{lp:6000});}catch(e){}}return;}
        try{g.gain.setTargetAtTime(level*0.55,ac.currentTime,0.15);}catch(e){}
        if(level>0.05&&now>nextBlip){const v=level;
          if(kind==='birds'){nextBlip=now+0.6+Math.random()*1.6;const t=ac.currentTime,f=2200+Math.random()*1200;tone('sine',f,f*1.3,0.08,0.12*v,t);tone('sine',f*1.1,f*1.4,0.08,0.1*v,t+0.11);}
          else if(kind==='bubbles'){nextBlip=now+0.15+Math.random()*0.5;tone('sine',400+Math.random()*300,900+Math.random()*500,0.06,0.15*v,ac.currentTime);}
          else if(kind==='lava'){nextBlip=now+0.4+Math.random()*1.2;tone('sine',120+Math.random()*80,50,0.12,0.3*v,ac.currentTime);}
          else nextBlip=now+10;}},
      stop(){try{g.gain.setTargetAtTime(0,ac.currentTime,0.05);}catch(e){}setTimeout(()=>{nodes.forEach(n=>{try{n.stop();}catch(e){}});try{g.disconnect();}catch(e){}},300);}
    };
  }
  // Leaving the app (home screen / another app): fade out and freeze all sound right away. iOS slows the page's
  // timers in the background, which made the music stutter. Coming back: sound picks up where it left off.
  function sleep(){if(asleep||!ac)return;asleep=true;sleepMusic=mus?mus.g:null;stopMusic();
    try{master.gain.cancelScheduledValues(ac.currentTime);master.gain.setValueAtTime(0,ac.currentTime);}catch(e){}
    try{ac.suspend().catch(()=>{});}catch(e){}}
  function wake(){if(!asleep||!ac)return;asleep=false;
    const go=()=>{try{master.gain.cancelScheduledValues(ac.currentTime);master.gain.setValueAtTime(0,ac.currentTime);master.gain.linearRampToValueAtTime(muted?0:1,ac.currentTime+0.25);}catch(e){}
      if(sleepMusic&&!mus)startMusic(sleepMusic);sleepMusic=null;};
    try{ac.resume().then(go,go);}catch(e){go();}}
  try{document.addEventListener('visibilitychange',()=>{document.visibilityState==='hidden'?sleep():wake();});
    window.addEventListener('pagehide',sleep);window.addEventListener('pageshow',()=>{if(document.visibilityState!=='hidden')wake();});}catch(e){}
  return{unlock,play,startMusic,stopMusic,stopAll,ambient,setMuted,asleep:()=>asleep,isMuted:()=>muted,onMute(f){subs.push(f);},ready:()=>!!ac,running,state:()=>ac?ac.state:'none',playing:()=>mus?mus.g:null};
})();

// ================= spec =================
function enemyN(e,boss){e=e||{};const pa=e.patrol&&typeof e.patrol==='object'?{axis:one(e.patrol.axis,['x','z'],'x'),dist:clamp(e.patrol.dist,0.5,20,3),speed:clamp(e.patrol.speed,0.2,4,1)}:null;return{patrol:pa,attack:one(e.attack,['shots','laser'],'shots'),type:one(e.type,TYPES,boss?'robot':'slime'),name:txt(e.name,30,boss?'Big Boss':''),x:clamp(e.x,-300,300,0),y:clamp(e.y,-60,80,0),z:clamp(e.z,-300,300,0),hp:Math.round(boss?clamp(e.hp,5,40,15):clamp(e.hp,1,5,2)),speed:clamp(e.speed,1,10,3),shoots:!!e.shoots,color:hex(e.color,boss?'#7a4dff':'#47d16a'),size:boss?clamp(e.size,2,5,3):clamp(e.size,0.6,2,1)};}
function soundsN(o){const out={};if(!o||typeof o!=='object')return out;for(const k of Object.keys(EV)){const v=o[k];if(!v)continue;const s=typeof v==='string'?{sound:v}:v;if(typeof s!=='object')continue;
  out[k]={sound:one(s.sound||s.s,Object.keys(SFX),EV[k].def),repeat:one(s.repeat||s.r,['always','half','once'],'always'),wobble:!!(s.wobble||s.w),volume:clamp(s.volume!=null?s.volume:s.v,0,1,QUIET[k]||0.8)};}return out;}
const STYLES=['cartoon','blocky','neon','retro'];
const SHOP_DEF=[{name:'Strawberry',color:'#ff4d6d'},{name:'Banana',color:'#ffe066'},{name:'Blueberry',color:'#4d6bff'},{name:'Mango',color:'#ffa53d'},{name:'Kiwi',color:'#7ed957'},{name:'Ice',color:'#dff6ff'}];
function shopN(o){o=o&&typeof o==='object'?o:{};let ing=arr(o.ingredients,8).map(i=>{i=i&&typeof i==='object'?i:{name:i};return{name:txt(i.name,14,''),color:hex(i.color,'#ffd23f')};}).filter(i=>i.name);
  if(ing.length<3)ing=SHOP_DEF.slice();
  return{place:txt(o.place,30,'Smoothie Stand'),item:txt(o.item,20,'Smoothie'),verb:txt(o.verb,10,'Blend'),ingredients:ing,time:Math.round(clamp(o.time,30,300,90)),goal:Math.round(clamp(o.goal,30,2000,150)),counter:hex(o.counter,'#ff6fae')};}
function advN(a,P,Y,pt){if(!a||typeof a!=='object')return null;const c=a.core;
  return{bonus:one(a.bonus,['none','shield','laser','jet'],'none'),level:Math.round(clamp(a.level,0,9,0)),diff:one(a.diff,['easy','normal','hard'],'normal'),collapseT:clamp(a.collapseT,0.4,3,1.1),stillT:clamp(a.stillT,0.3,6,0.5),coreRate:clamp(a.coreRate,0.6,4,1.7),ringP:clamp(a.ringP,3,12,5.5),ringV:clamp(a.ringV,3,12,6.5),aimT:clamp(a.aimT,0.6,3,1.35),rocket:!!a.rocket,lock:one(a.lock,['none','boss','core','guards'],'none'),fallHurt:!!a.fallHurt,intro:txt(a.intro,140,''),pvp:!!a.pvp,pvpT:clamp(a.pvpT,3,30,10),
    pads:arr(a.pads,16).map(d=>{d=d||{};return{k:one(d.k,['shield','jet','laser','rpg','flash'],'shield'),x:P(d.x),y:Y(d.y),z:P(d.z),resp:clamp(d.resp,0,180,0)};}),seats:arr(a.seats,6).map(pt).filter(Boolean),look:pt(a.look),portal:pt(a.portal),pvpN:Math.round(clamp(a.pvpN,2,6,2)),pvpMap:one(a.pvpMap,['deck','forge','drift'],'deck'),ringR:clamp(a.ringR,0,60,0),doomR:clamp(a.doomR,0,60,0),smash:a.smash===true,volcanoes:Math.round(clamp(a.volcanoes,0,14,0)),deck:clamp(a.deck,8,40,14),
    debris:arr(a.debris,12).map(d=>{d=d||{};return{kind:one(d.kind,['fall','drift'],'fall'),x:P(d.x),y:Y(d.y),z:P(d.z),w:clamp(d.w,2,40,8),d:clamp(d.d,2,40,8),every:clamp(d.every,0.4,10,2),axis:one(d.axis,['x','z'],'x'),speed:clamp(d.speed,2,20,7)};}),
    lasers:arr(a.lasers,24).map(l=>{l=l||{};const m=l.move&&typeof l.move==='object'?{axis:one(l.move.axis,['x','z'],'z'),dist:clamp(l.move.dist,0.5,20,3),speed:clamp(l.move.speed,0.1,4,1)}:null;
      return{x:P(l.x),y:Y(l.y),z:P(l.z),len:clamp(l.len,1,30,6),axis:one(l.axis,['x','z'],'x'),on:clamp(l.on,0.3,20,1.5),off:clamp(l.off,0,20,1.5),ph:clamp(l.ph,0,20,0),n:Math.round(clamp(l.n,1,6,4)),hgt:clamp(l.hgt,0.5,8,4),move:m};}),
    fields:arr(a.fields,12).map(f=>{f=f||{};return{type:one(f.type,['lowg','well'],'lowg'),x:P(f.x),y:Y(f.y),z:P(f.z),r:clamp(f.r,1,30,6),h:clamp(f.h,1,40,10),down:clamp(f.down,0,70,0),pull:clamp(f.pull,0,30,7),g:clamp(f.g,0.1,1,0.35)};}),
    streams:arr(a.streams,12).map(L=>{L=L||{};return{x:P(L.x),y:Y(L.y),z:P(L.z),axis:one(L.axis,['x','z'],'x'),len:clamp(L.len,6,60,30),speed:clamp(L.speed,-12,12,3),n:Math.round(clamp(L.n,1,12,4)),size:clamp(L.size,1.2,6,2.6)};}),
    deep:(()=>{const d=a.deep;if(!d||typeof d!=='object')return null;const L=d.lift&&typeof d.lift==='object'?d.lift:{};
      return{x0:P(d.x0),x1:P(d.x1),z0:P(d.z0),z1:P(d.z1),top:Y(d.top),y:Y(d.y),fall:clamp(d.fall,1,12,4.2),guide:clamp(d.guide,0,30,10),
        lift:{x:P(L.x),z:P(L.z),r:clamp(L.r,1,8,3),top:Y(L.top),speed:clamp(L.speed,1,10,3.6)}};})(),
    core:c&&typeof c==='object'?{x:P(c.x),y:Y(c.y),z:P(c.z),hp:Math.round(clamp(c.hp,5,60,18)),nodes:arr(c.nodes,6).map(pt).filter(Boolean),beams:Math.round(clamp(c.beams,0,4,2)),beamY:Y(c.beamY),beamR:clamp(c.beamR,4,40,16),beamSpeed:clamp(c.beamSpeed,0.1,3,0.7),safe:pt(c.safe),name:txt(c.name,30,'Dread-Eye')}:null};}
function normalize(r){
  r=r&&typeof r==='object'?r:{};
  const th=r.theme||{},pl=r.player||{},bl=r.blaster||{},tu=r.tune||{};
  const P=n=>clamp(n,-300,300,0),Y=n=>clamp(n,-60,80,0);
  const pt=c=>Array.isArray(c)?[P(c[0]),Y(c[1]),P(c[2])]:(c&&typeof c==='object'?[P(c.x),Y(c.y),P(c.z)]:null);
  const s={title:txt(r.title,40,'My Game'),note:txt(r.note,220,''),
    theme:{sky:hex(th.sky,'#7ec8ff'),ground:hex(th.ground,'#5cc45a'),floor:one(th.floor,['grass','lava','water','void'],'grass'),light:one(th.light,['day','sunset','night'],'day'),decor:one(th.decor,['trees','rocks','crystals','clouds','candy','city','none'],'trees'),env:one(th.env,['plain','space'],th.floor==='void'&&th.decor==='crystals'&&th.light==='night'?'space':'plain')},
    // a giant animated backdrop model (e.g. the erupting volcano behind Lava Leap's flag)
    landmark:(()=>{const l=r.landmark;if(!l||typeof l!=='object')return null;return{model:one(l.model,['volcano','spires','caldera'],'volcano'),x:clamp(l.x,-400,400,0),y:clamp(l.y,-60,80,0),z:clamp(l.z,-400,400,0),scale:clamp(l.scale,1,30,10),rot:clamp(l.rot,-7,7,0)};})(),
    style:one(r.style,STYLES,'cartoon'),camera:one(r.camera,['third','first'],'third'),kind:one(r.kind,['adventure','shop'],'adventure'),
    player:{speed:clamp(pl.speed,1,10,6),jump:clamp(pl.jump,1,10,6),gravity:clamp(pl.gravity,1,10,5),hp:Math.round(clamp(pl.hp,3,10,5)),color:hex(pl.color,'#ff5a36')},
    blaster:{kind:one(bl.kind,['paintball','foam','laser','snowball','bubbles'],'paintball'),color:hex(bl.color,'#ffd23f'),rate:clamp(bl.rate,1,10,5)},
    tune:{enemySpeed:clamp(tu.enemySpeed,0.2,2,1)},
    platforms:arr(r.platforms,160).map(p=>{p=p||{};const kind=one(p.kind,['normal','bounce','crumble','phase','collapse','shrink'],'normal');const m=(kind==='normal'||kind==='bounce')&&p.move&&typeof p.move==='object'?{axis:one(p.move.axis,['x','y','z'],'x'),dist:clamp(p.move.dist,0.5,10,3),speed:clamp(p.move.speed,0.1,3,1)}:null;return{x:P(p.x),y:Y(p.y),z:P(p.z),w:clamp(p.w,0.8,40,4),d:clamp(p.d,0.8,40,4),h:clamp(p.h,0.2,20,1),color:hex(p.color,'#ffd23f'),kind,move:m,per:clamp(p.per,1,30,5),ph:clamp(p.ph,0,30,0),grp:Math.round(clamp(p.grp,0,20,0)),row:Math.round(clamp(p.row,0,60,0)),min:clamp(p.min,0.2,1,0.4),p2:!!p.p2,drop:!!p.drop,after:!!p.after};}),
    hazards:arr(r.hazards,24).map(h=>{h=h||{};return{type:one(h.type,['lava','spikes','spinner'],'spikes'),x:P(h.x),y:Y(h.y),z:P(h.z),w:clamp(h.w,0.5,30,3),d:clamp(h.d,0.5,30,3),speed:clamp(h.speed,0.2,4,1)};}),
    coins:arr(r.coins,120).map(pt).filter(Boolean),
    checkpoints:arr(r.checkpoints,12).map(pt).filter(Boolean),
    enemies:arr(r.enemies,24).map(e=>enemyN(e,false)),
    boss:r.boss&&typeof r.boss==='object'?enemyN(r.boss,true):null,
    goal:null,win:one(r.win,['goal','boss','coins','pvp'],'goal'),
    timeLimit:0,music:one(r.music,Object.keys(MUSIC),'chiptune'),sounds:soundsN(r.sounds),
    zones:arr(r.zones,10).map(z=>{z=z||{};return{x:P(z.x),y:Y(z.y),z:P(z.z),r:clamp(z.r,2,25,8),sound:one(z.sound,Object.keys(AMB),'wind')};})};
  const tl=Math.round(clamp(r.timeLimit,0,600,0));s.timeLimit=tl>0?Math.max(20,tl):0;
  if(r.goal&&typeof r.goal==='object')s.goal={x:P(r.goal.x),y:Y(r.goal.y),z:P(r.goal.z)};
  else{const l=s.platforms[s.platforms.length-1];s.goal=l?{x:l.x,y:l.y,z:l.z}:{x:0,y:0,z:-20};}
  s.adv=advN(r.adv,P,Y,pt);
  if(s.kind==='shop')s.shop=shopN(r.shop);
  if(s.win==='boss'&&!s.boss)s.win='goal';
  if(s.win==='coins'&&!s.coins.length)s.win='goal';
  return s;
}
function rng(seed){let a=0;for(const ch of String(seed))a=(a*31+ch.charCodeAt(0))|0;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
const lerpA=(a,b,k)=>{let d=((b-a+Math.PI)%(Math.PI*2)+Math.PI*2)%(Math.PI*2)-Math.PI;return a+d*k;};

const HUD='<canvas></canvas><canvas class="gf-lt"></canvas><div class="gf-prize"></div><div class="gf-coinarr"><i></i><b></b></div><div class="gf-flash"></div><div class="gf-hud"><div class="gf-hearts"></div><div class="gf-coins"></div><div class="gf-time"></div></div><div class="gf-boss"><span></span><div><i></i></div></div><div class="gf-players"></div><div class="gf-joyhint"><span>Move</span></div><div class="gf-joy"><i></i></div><div class="gf-btn gf-dash"><span>Dash</span></div><div class="gf-btn gf-fire"><span>Blast</span></div><div class="gf-btn gf-jump"><span>Jump</span></div><div class="gf-cross"></div><div class="gf-shop"></div><div class="gf-toast"></div><div class="gf-end"><div><h2></h2><p></p><button type="button">Play again</button></div></div>';

function create(root,spec,hooks){
  hooks=hooks||{};
  root.classList.add('gf-root');root.innerHTML=HUD;
  const q=s=>root.querySelector(s);
  const canvas=q('canvas');
  // Cool mode for phones (small screens): 30 frames a second, softer pixels, no SSAO shading.
  // Phones heat up fast with full 3D + 5G + voice; iPads keep the full look.
  const COOL=(()=>{try{const sw=Math.min(screen.width||9999,screen.height||9999);return sw<=500||/[?&]cool=1/.test(location.search);}catch(e){return false;}})();
  const renderer=new T.WebGLRenderer({canvas,antialias:true});
  // colour along the very top of the picture (read right after drawing, about twice a second), so the page
  // can paint the iPhone's clock strip to match the game instead of showing a bar
  let topCol=null,topN=0;const topPx=new Uint8Array(4*8);
  function sampleTop(){if(++topN%30)return;try{const gl=renderer.getContext&&renderer.getContext();if(!gl||!gl.readPixels)return;const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;if(!w||!h)return;
    let r=0,g=0,b=0;for(let i=0;i<8;i++){gl.readPixels(Math.floor((i+0.5)*w/8),h-2,1,1,gl.RGBA,gl.UNSIGNED_BYTE,topPx.subarray(i*4,i*4+4));r+=topPx[i*4];g+=topPx[i*4+1];b+=topPx[i*4+2];}
    const hx=v=>Math.round(v/8).toString(16).padStart(2,'0');topCol='#'+hx(r)+hx(g)+hx(b);}catch(e){}}if(T.PCFSoftShadowMap)renderer.shadowMap.type=T.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,COOL?1.25:2));
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(62,1,0.1,500);
  const hemi=new T.HemisphereLight(0xffffff,0x445566,0.95);scene.add(hemi);
  const sun=new T.DirectionalLight(0xffffff,0.85);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
  Object.assign(sun.shadow.camera,{left:-28,right:28,top:28,bottom:-28,near:1,far:120});sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun);scene.add(sun.target);
  let world=new T.Group();scene.add(world);
  const mats={},lineMats={},texs={};
  // ---- art styles: cartoon (round, bright), blocky (cubes, pixel texture), neon (dark + glowing edges), retro (90s console) ----
  const rgb=c=>{c=String(c).replace('#','');return[0,2,4].map(i=>parseInt(c.substr(i,2),16)||0);};
  const toHex=a=>'#'+a.map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('');
  const mix=(a,b,k)=>{const x=rgb(a),y=rgb(b);return toHex(x.map((v,i)=>v+(y[i]-v)*k));};
  const muted=c=>{const x=rgb(c),g=(x[0]+x[1]+x[2])/3;return toHex(x.map(v=>(v+(g-v)*0.45)*0.86));};
  const bright=c=>{const x=rgb(c),m=Math.max(1,...x);return toHex(x.map(v=>v*255/m*0.8+60));};
  const sty=()=>S.style==='cartoon'&&S.theme.env==='space'?'real':S.style;
  const lin=c=>new T.Color(c).convertSRGBToLinear();
  function tex(kind){if(texs[kind])return texs[kind];const n=kind==='blocky'?16:32;const cv=document.createElement('canvas');cv.width=cv.height=n;const x=cv.getContext('2d');
    if(kind==='blocky'){for(let i=0;i<n;i++)for(let k=0;k<n;k++){const v=205+Math.floor(Math.random()*50);x.fillStyle='rgb('+v+','+v+','+v+')';x.fillRect(i,k,1,1);}x.fillStyle='rgba(0,0,0,0.18)';x.fillRect(0,0,n,1);x.fillRect(0,0,1,n);}
    else{x.fillStyle='#d8d8d8';x.fillRect(0,0,n,n);for(let i=0;i<70;i++){const v=150+Math.floor(Math.random()*90);x.fillStyle='rgba('+v+','+v+','+(v-8)+',0.55)';x.beginPath();x.arc(Math.random()*n,Math.random()*n,1+Math.random()*4,0,Math.PI*2);x.fill();}
      x.fillStyle='rgba(60,60,60,0.25)';x.fillRect(0,n-2,n,2);x.fillRect(n-2,0,2,n);}
    const t=new T.CanvasTexture(cv);t.wrapS=t.wrapT=T.RepeatWrapping;if(kind==='blocky'){t.magFilter=T.NearestFilter;t.minFilter=T.NearestFilter;}
    t.userData={keep:true};texs[kind]=t;return t;}
  function newMat(c,glow){const s=sty();
    if(s==='real')return new T.MeshStandardMaterial({color:lin(glow?c:mix(c,'#20242c',0.25)),metalness:glow?0.7:0.35,roughness:glow?0.28:0.42,emissive:glow?lin(c):new T.Color(0),emissiveIntensity:glow?1.6:0});
    if(s==='neon')return new T.MeshLambertMaterial({color:mix(c,'#07041a',0.8),emissive:glow?c:mix(c,'#000000',0.55),emissiveIntensity:glow?0.95:0.6});
    if(s==='blocky')return new T.MeshLambertMaterial({color:c,map:tex('blocky'),emissive:glow?c:'#000000',emissiveIntensity:glow?0.5:0});
    if(s==='retro')return new T.MeshLambertMaterial({color:glow?c:muted(c),map:tex('retro'),flatShading:true,emissive:glow?c:'#000000',emissiveIntensity:glow?0.4:0});
    return new T.MeshLambertMaterial({color:c,emissive:glow?c:'#000000',emissiveIntensity:glow?0.55:0});}
  const mat=(c,glow)=>{const k=sty()+c+(glow?'g':'');if(!mats[k]){mats[k]=newMat(c,glow);mats[k].userData.base=c;}return mats[k];};
  const uvScale=(g,k)=>{const uv=g.attributes&&g.attributes.uv;if(!uv||k<=1)return g;for(let i=0;i<uv.array.length;i++)uv.array[i]*=k;uv.needsUpdate=true;return g;};
  const GEO={
    box:(w,h,d)=>{const g=new T.BoxGeometry(w,h,d);const s=sty();if(s==='real')uvScale(g,Math.max(1,Math.round(Math.max(w,h,d)/4)));if(s==='blocky')uvScale(g,Math.max(1,Math.round(Math.max(w,h,d)/1.2)));else if(s==='retro')uvScale(g,Math.max(1,Math.round(Math.max(w,h,d)/3)));return g;},
    sph:(r,ws,hs,...a)=>{const s=sty();if(s==='blocky')return GEO.box(r*1.7,r*1.7,r*1.7);if(s==='retro')return new T.SphereGeometry(r,Math.min(ws||8,7),Math.min(hs||6,5),...a);return new T.SphereGeometry(r,ws,hs,...a);},
    cyl:(a,b,h,seg,...x)=>{const s=sty();if(s==='blocky'){const m=Math.max(a,b)*1.8;return GEO.box(m,h,m);}if(s==='retro')return new T.CylinderGeometry(a,b,h,Math.min(seg||8,6),...x);return new T.CylinderGeometry(a,b,h,seg,...x);},
    cone:(r,h,seg)=>{const s=sty();if(s==='blocky')return GEO.box(r*1.3,h,r*1.3);return new T.ConeGeometry(r,h,s==='retro'?Math.min(seg||8,5):seg);},
    tor:(r,t,a,b,arc)=>{const s=sty();if(s==='blocky')return GEO.box(r*2,arc?t*2:r*2,t*1.6);return new T.TorusGeometry(r,t,s==='retro'?4:a,s==='retro'?8:b,arc||Math.PI*2);},
    oct:(r,d)=>sty()==='blocky'?GEO.box(r*1.2,r*1.2,r*1.2):new T.OctahedronGeometry(r,d),
    dod:(r,d)=>sty()==='blocky'?GEO.box(r*1.6,r*1.4,r*1.6):new T.DodecahedronGeometry(r,d)};
  const add=(geo,m,x,y,z,parent,shadow)=>{const o=new T.Mesh(geo,m);o.position.set(x,y,z);if(shadow!==false&&sty()!=='retro'){o.castShadow=true;o.receiveShadow=true;}(parent||world).add(o);
    if(sty()==='neon'&&shadow!==false&&m.userData&&m.userData.base&&T.EdgesGeometry){const c=bright(m.userData.base);if(!lineMats[c])lineMats[c]=new T.LineBasicMaterial({color:c});const e=new T.LineSegments(new T.EdgesGeometry(geo,25),lineMats[c]);o.add(e);}
    return o;};

  // ---------- characters ----------
  function recolor(m,c){const s=sty();if(s==='real'){m.color.copy(lin(c));return;}m.color.set(s==='neon'?mix(c,'#07041a',0.8):s==='retro'?muted(c):c);if(s==='neon'&&m.emissive)m.emissive.set(mix(c,'#000000',0.55));}

  // ================= Realistic space (Outer Space world, cartoon style) =================
  const RS={tex:{},mats:{},env:null,rim:null,sky:null,rocks:[],debris:null,fx:null,fxTried:false,fxLoad:null,ssao:!COOL,bloom:true,slow:0,frames:0,tAcc:0};
  function cv(w,h,fn){const c=document.createElement('canvas');c.width=w;c.height=h;fn(c.getContext('2d'),w,h);return c;}
  function rtex(kind){if(RS.tex[kind])return RS.tex[kind];let c,srgb=true,rep=true;const rr=rng('space-'+kind);
    if(kind==='nebula'){rep=false;c=cv(2048,1024,(x,w,h)=>{x.fillStyle='#03040b';x.fillRect(0,0,w,h);
      const blob=(cx,cy,r,col,a)=>{const g=x.createRadialGradient(cx,cy,0,cx,cy,r);g.addColorStop(0,col.replace('A',a));g.addColorStop(1,col.replace('A',0));x.fillStyle=g;x.fillRect(cx-r,cy-r,r*2,r*2);};
      const band=(y0,amp)=>{for(let i=0;i<260;i++){const t=i/260,cx=t*w,cy=y0+Math.sin(t*9.3)*amp+Math.sin(t*23)*amp*0.4+(rr()-0.5)*90,r=60+rr()*170;
        blob(cx,cy,r,['rgba(120,40,200,A)','rgba(230,60,170,A)','rgba(40,90,220,A)','rgba(255,120,80,A)','rgba(90,40,150,A)'][Math.floor(rr()*5)],0.06+rr()*0.07);}};
      band(h*0.46,110);band(h*0.4,60);
      for(let i=0;i<90;i++){const cx=rr()*w,cy=h*0.3+rr()*h*0.35;x.strokeStyle='rgba(0,0,0,'+(0.12+rr()*0.18)+')';x.lineWidth=6+rr()*26;x.beginPath();x.moveTo(cx,cy);x.bezierCurveTo(cx+rr()*120,cy-40,cx+rr()*200,cy+50,cx+120+rr()*200,cy+(rr()-0.5)*60);x.stroke();}
      for(let i=0;i<5200;i++){const sx=rr()*w,sy=rr()*h,b=rr();x.fillStyle='rgba(255,255,255,'+(0.25+b*0.75)+')';const r=b>0.985?1.8:b>0.9?1.1:0.6;x.fillRect(sx,sy,r,r);}
      for(let i=0;i<60;i++){const sx=rr()*w,sy=rr()*h;blob(sx,sy,10+rr()*16,'rgba(200,220,255,A)',0.35);x.fillStyle='#fff';x.fillRect(sx-1,sy-1,2.5,2.5);}});}
    else if(kind==='planet'){c=cv(1024,512,(x,w,h)=>{const base=['#c96d3c','#e0a15e','#a9532d','#f0c98a','#8e4a2a','#d78a4b'];
      for(let y=0;y<h;y+=2){const t=y/h;x.fillStyle=base[Math.floor((Math.sin(t*31)+Math.sin(t*13+1)+2)/4*base.length)%base.length];x.globalAlpha=0.55;x.fillRect(0,y,w,2);}
      x.globalAlpha=1;for(let i=0;i<500;i++){x.fillStyle='rgba(255,240,220,'+(rr()*0.08)+')';const y=rr()*h;x.fillRect(0,y,w,1+rr()*3);}
      x.fillStyle='rgba(120,40,20,0.5)';x.beginPath();x.ellipse(w*0.62,h*0.62,60,26,0,0,Math.PI*2);x.fill();});}
    else if(kind==='glow'){rep=false;c=cv(256,256,(x,w,h)=>{const g=x.createRadialGradient(128,128,40,128,128,128);g.addColorStop(0,'rgba(255,170,120,0.55)');g.addColorStop(0.45,'rgba(255,120,90,0.18)');g.addColorStop(1,'rgba(255,120,90,0)');x.fillStyle=g;x.fillRect(0,0,w,h);});}
    else if(kind==='rock'||kind==='rockB'){const bump=kind==='rockB';srgb=!bump;c=cv(256,256,(x,w,h)=>{x.fillStyle=bump?'#808080':'#6c665f';x.fillRect(0,0,w,h);
      for(let i=0;i<900;i++){const v=bump?Math.floor(rr()*255):70+Math.floor(rr()*70);x.fillStyle=bump?'rgba('+v+','+v+','+v+',0.35)':'rgba('+v+','+(v-4)+','+(v-10)+',0.45)';x.beginPath();x.arc(rr()*w,rr()*h,1+rr()*7,0,Math.PI*2);x.fill();}
      for(let i=0;i<40;i++){x.strokeStyle=bump?'rgba(0,0,0,0.6)':'rgba(30,28,26,0.5)';x.lineWidth=1+rr()*2;x.beginPath();x.arc(rr()*w,rr()*h,4+rr()*14,0,Math.PI*2);x.stroke();}});}
    else{// panel / panelR / panelB: sci-fi deck plating
      const kindP=kind;srgb=kindP==='panel';c=cv(512,512,(x,w,h)=>{const P=kindP==='panel',Rg=kindP==='panelR',B=kindP==='panelB';
      x.fillStyle=P?'#5b6068':Rg?'#9a9a9a':'#808080';x.fillRect(0,0,w,h);
      const cells=[[0,0,256,256],[256,0,256,128],[256,128,256,128],[0,256,128,256],[128,256,384,256]];
      for(const[a,b,cw,ch]of cells){if(P){const g=x.createLinearGradient(a,b,a+cw,b+ch);g.addColorStop(0,'#666b73');g.addColorStop(1,'#4c5058');x.fillStyle=g;x.fillRect(a+3,b+3,cw-6,ch-6);}
        if(Rg){x.fillStyle='rgb('+(130+Math.floor(rr()*50))+',0,0)';x.fillStyle='rgba(150,150,150,1)';x.fillRect(a+3,b+3,cw-6,ch-6);}
        if(B){x.fillStyle='#8a8a8a';x.fillRect(a+3,b+3,cw-6,ch-6);}
        x.strokeStyle=P?'#1d2026':B?'#202020':'#e0e0e0';x.lineWidth=5;x.strokeRect(a+2.5,b+2.5,cw-5,ch-5);
        x.fillStyle=P?'#2a2d33':B?'#c8c8c8':'#505050';for(const[u,v]of[[a+12,b+12],[a+cw-12,b+12],[a+12,b+ch-12],[a+cw-12,b+ch-12]]){x.beginPath();x.arc(u,v,4,0,Math.PI*2);x.fill();}}
      if(P){x.fillStyle='rgba(255,170,40,0.85)';for(let i=0;i<8;i++){x.save();x.beginPath();x.rect(140,290,220,26);x.clip();x.fillRect(140+i*34,290,16,26);x.restore();}
        x.fillStyle='rgba(225,230,240,0.55)';x.font='bold 54px monospace';x.fillText('07',300,90);x.font='bold 20px monospace';x.fillText('DECK-B',30,240);
        x.strokeStyle='rgba(255,140,40,0.55)';x.lineWidth=3;x.beginPath();x.moveTo(40,420);x.lineTo(90,420);x.lineTo(110,440);x.lineTo(200,440);x.moveTo(60,470);x.lineTo(120,470);x.lineTo(140,490);x.stroke();}
      for(let i=0;i<160;i++){const sx=rr()*w,sy=rr()*h,l=4+rr()*30,a=rr()*Math.PI;x.strokeStyle=P?'rgba(190,195,205,'+(0.15+rr()*0.3)+')':Rg?'rgba(60,60,60,0.8)':'rgba(70,70,70,0.6)';x.lineWidth=0.6+rr();x.beginPath();x.moveTo(sx,sy);x.lineTo(sx+Math.cos(a)*l,sy+Math.sin(a)*l);x.stroke();}
      if(P||Rg)for(let i=0;i<30;i++){const gx=rr()*w,gy=rr()*h,r=20+rr()*60;const g=x.createRadialGradient(gx,gy,0,gx,gy,r);g.addColorStop(0,P?'rgba(20,18,15,0.25)':'rgba(220,220,220,0.4)');g.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=g;x.fillRect(gx-r,gy-r,r*2,r*2);}});}
    const t=new T.CanvasTexture(c);if(srgb&&T.sRGBEncoding)t.encoding=T.sRGBEncoding;if(rep){t.wrapS=t.wrapT=T.RepeatWrapping;}if(renderer.capabilities&&renderer.capabilities.getMaxAnisotropy)t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
    t.userData={keep:true};RS.tex[kind]=t;return t;}
  function platMat(c,top){const k=c+(top?'t':'');if(RS.mats[k])return RS.mats[k];
    const m=new T.MeshStandardMaterial({color:lin(mix(top?'#a9afb8':'#8a9099',c,0.1)),map:rtex('panel'),roughnessMap:rtex('panelR'),bumpMap:rtex('panelB'),bumpScale:0.035,metalness:0.82,roughness:0.85,envMapIntensity:1.1});
    m.userData.base=c;RS.mats[k]=m;return m;}
  function ledMat(c){const k='led'+c;if(!RS.mats[k])RS.mats[k]=new T.MeshStandardMaterial({color:new T.Color(0),emissive:lin(c),emissiveIntensity:3.2,roughness:0.4});return RS.mats[k];}
  function rockGeo(seed){const g=new T.IcosahedronGeometry(1,2);const pos=g.attributes.position,r=rng('rock'+seed);const a=[r()*3,r()*3,r()*3],f=[1.6+r()*1.4,2.2+r(),3.1+r()*2];
    for(let i=0;i<pos.count;i++){const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);const n=1+0.22*Math.sin(x*f[0]+a[0])*Math.cos(y*f[1]+a[1])+0.12*Math.sin(z*f[2]+a[2]+x*2.1)+0.06*Math.sin((x+y+z)*7.3);
      pos.setXYZ(i,x*n*(1+r()*0.0),y*n*0.82,z*n);}
    pos.needsUpdate=true;g.computeVertexNormals();g.userData.keep=true;return g;}
  function buildSpace(baseY){
    if(!RS.env&&T.PMREMGenerator){try{const pm=new T.PMREMGenerator(renderer);RS.env=pm.fromEquirectangular(rtex('nebula')).texture;pm.dispose();}catch(e){RS.env=null;}}
    scene.environment=RS.env;
    const skyR=camera.far*0.82;
    const sky=new T.Mesh(new T.SphereGeometry(skyR,48,24),new T.MeshBasicMaterial({map:rtex('nebula'),side:T.BackSide,fog:false,depthWrite:false,toneMapped:false}));sky.renderOrder=-10;world.add(sky);RS.sky=sky;
    const pg=new T.Group();sky.add(pg);
    const planet=new T.Mesh(new T.SphereGeometry(70,64,32),new T.MeshStandardMaterial({map:rtex('planet'),roughness:0.9,metalness:0,fog:false}));planet.position.set(-skyR*0.55,skyR*0.18,-skyR*0.62);planet.rotation.z=0.35;pg.add(planet);
    if(T.Sprite){const sp=new T.Sprite(new T.SpriteMaterial({map:rtex('glow'),blending:T.AdditiveBlending,depthWrite:false,transparent:true,fog:false}));sp.scale.set(230,230,1);sp.position.copy(planet.position);pg.add(sp);}
    // asteroid field: a few rock shapes, many copies, kept clear of the course
    const near=(x,y,z,m)=>Math.hypot(x,z)<m+6||advNear(x,y,z,m)||S.platforms.some(p=>Math.abs(p.x-x)<p.w/2+m&&Math.abs(p.z-z)<p.d/2+m&&Math.abs(p.y-y)<m+14);
    const rm=new T.MeshStandardMaterial({color:lin('#8a837a'),map:rtex('rock'),bumpMap:rtex('rockB'),bumpScale:0.6,roughness:0.97,metalness:0.04,envMapIntensity:0.35});
    const rnd=rng(S.title+'rocks');const m4=new T.Matrix4(),q=new T.Quaternion(),e=new T.Euler(),v=new T.Vector3(),sc=new T.Vector3();
    RS.rocks=[];
    for(let k=0;k<4;k++){const n=k===0?40:55;const im=new T.InstancedMesh(rockGeo(k),rm,n);const data=[];let placed=0;
      for(let tries=0;placed<n&&tries<n*12;tries++){const ang=rnd()*Math.PI*2,rad=k===0?14+rnd()*45:30+rnd()*230,x=Math.cos(ang)*rad,z=Math.sin(ang)*rad,y=baseY-30+rnd()*(k===0?45:110);
        const s0=k===0?0.25+rnd()*1.1:(rad>150?3+rnd()*11:0.8+rnd()*4.5);if(near(x,y,z,s0*1.4+2))continue;
        const d={p:new T.Vector3(x,y,z),r:new T.Euler(rnd()*6,rnd()*6,rnd()*6),w:new T.Vector3((rnd()-0.5)*0.5,(rnd()-0.5)*0.5,(rnd()-0.5)*0.5),s:new T.Vector3(s0*(0.8+rnd()*0.5),s0*(0.7+rnd()*0.4),s0*(0.8+rnd()*0.5))};
        q.setFromEuler(d.r);m4.compose(d.p,q,d.s);im.setMatrixAt(placed,m4);data.push(d);placed++;}
      im.count=placed;im.castShadow=k===0;im.receiveShadow=true;im.instanceMatrix.needsUpdate=true;im.userData.rocks=data;im.userData.live=k===0;world.add(im);RS.rocks.push(im);}
  }
  function stepSpace(dt){
    if(RS.sky)RS.sky.position.copy(camera.position);
    const m4=new T.Matrix4(),q=new T.Quaternion();
    for(const im of RS.rocks){if(im.userData.live){const D=im.userData.rocks;for(let i=0;i<D.length;i++){const d=D[i];d.r.x+=d.w.x*dt;d.r.y+=d.w.y*dt;d.r.z+=d.w.z*dt;q.setFromEuler(d.r);m4.compose(d.p,q,d.s);im.setMatrixAt(i,m4);}im.instanceMatrix.needsUpdate=true;}
      else im.rotation.y+=dt*0.004;}
  }

  // ================= Molten lava world (cartoon style + lava floor) =================
  const lavaFx=()=>sty()==='cartoon'&&S.theme.floor==='lava';
  const LV={mat:null,bubbles:[],embers:null,under:null,t:0,mats:{}};
  function ltex(kind){if(RS.tex[kind])return RS.tex[kind];const rr=rng('lava-'+kind);let c;
    if(kind==='basalt'){c=cv(256,256,(x,w,h)=>{x.fillStyle='#4a3b36';x.fillRect(0,0,w,h);for(let i=0;i<1400;i++){const v=40+Math.floor(rr()*60);x.fillStyle='rgba('+(v+12)+','+v+','+(v-6)+',0.5)';x.beginPath();x.arc(rr()*w,rr()*h,1+rr()*5,0,Math.PI*2);x.fill();}
      for(let i=0;i<30;i++){x.strokeStyle='rgba(20,12,10,0.6)';x.lineWidth=1+rr()*2;x.beginPath();let px=rr()*w,py=rr()*h;x.moveTo(px,py);for(let k=0;k<5;k++){px+=(rr()-0.5)*50;py+=(rr()-0.5)*50;x.lineTo(px,py);}x.stroke();}});}
    else{// cracks: glowing seams, thicker and brighter toward the bottom edge where the lava is
      c=cv(256,256,(x,w,h)=>{x.fillStyle='#000';x.fillRect(0,0,w,h);
        const crack=(px,py,len,wd,up)=>{x.beginPath();x.moveTo(px,py);for(let k=0;k<len;k++){px+=(rr()-0.5)*34;py+=up?-(6+rr()*16):(rr()-0.5)*34;x.lineTo(px,py);}x.stroke();};
        for(const[col,lw]of[['rgba(255,90,10,0.55)',7],['rgba(255,170,40,0.9)',3],['rgba(255,240,150,1)',1.2]]){x.strokeStyle=col;x.lineWidth=lw;x.lineJoin='round';const r2=rng('cr'+kind);
          for(let i=0;i<(kind==='cracksTop'?7:11);i++){const sx=r2()*w;const up=kind!=='cracksTop';const oldR=rr;crack(sx,up?h:r2()*h,up?5+Math.floor(r2()*6):6,lw,up);}}
        if(kind!=='cracksTop'){const g=x.createLinearGradient(0,h,0,h*0.7);g.addColorStop(0,'rgba(255,120,20,0.9)');g.addColorStop(1,'rgba(255,80,0,0)');x.fillStyle=g;x.fillRect(0,h*0.7,w,h*0.3);}});}
    const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.userData={keep:true};RS.tex[kind]=t;return t;}
  function rockMat(c,top){const k=c+(top?'t':'s');if(LV.mats[k])return LV.mats[k];
    const m=new T.MeshLambertMaterial({color:top?mix('#6b544a',c,0.35):mix('#5a4741',c,0.12),map:ltex('basalt'),emissive:'#ff7a1a',emissiveMap:ltex(top?'cracksTop':'cracks'),emissiveIntensity:top?0.9:1.25});
    m.userData.base=c;LV.mats[k]=m;return m;}
  function critMat(c){const k='cr'+c;if(!LV.mats[k]){LV.mats[k]=new T.MeshLambertMaterial({color:c,emissive:'#ff8a1f',emissiveMap:ltex('cracksTop'),emissiveIntensity:1.1});LV.mats[k].userData.base=c;}return LV.mats[k];}
  function lavaMaterial(){if(LV.mat)return LV.mat;
    LV.mat=new T.ShaderMaterial({uniforms:{time:{value:0},big:{value:0}},fog:false,
      vertexShader:'varying vec2 vP;void main(){vec4 w=modelMatrix*vec4(position,1.0);vP=w.xz;gl_Position=projectionMatrix*viewMatrix*w;}',
      // molten yellow-orange core; dark broken crust chunks (moving cells) drift with the flow, glowing cracks between them
      fragmentShader:'uniform float time;uniform float big;varying vec2 vP;float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}vec2 h2(vec2 p){return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453);}'+
        'float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(h(i),h(i+vec2(1.0,0.0)),f.x),mix(h(i+vec2(0.0,1.0)),h(i+vec2(1.0,1.0)),f.x),f.y);}float fbm(vec2 p){float s=0.0,a=0.5;for(int i=0;i<4;i++){s+=a*n(p);p*=2.03;a*=0.5;}return s;}'+
        'vec2 vor(vec2 x){vec2 i=floor(x),f=fract(x);float d1=8.0,d2=8.0;for(int j=-1;j<=1;j++)for(int k=-1;k<=1;k++){vec2 g=vec2(float(k),float(j));vec2 o=h2(i+g);o=0.5+0.38*sin(time*0.22+6.2831*o);vec2 r=g+o-f;float d=dot(r,r);if(d<d1){d2=d1;d1=d;}else if(d<d2){d2=d;}}return vec2(sqrt(d1),sqrt(d2));}'+
        'void main(){vec2 p=vP*0.07;vec2 fl=vec2(time*0.04,time*0.025);float q=fbm(p+fl);float r=fbm(p*1.7+q*1.6-fl*1.2+vec2(3.1,1.7));'+
        'vec3 hot=mix(vec3(1.0,0.36,0.03),vec3(1.0,0.88,0.34),smoothstep(0.32,0.72,r));'+
        'vec2 cp=vP*0.17+vec2(q,r)*1.3+fl*3.0;vec2 V=vor(cp);float edge=V.y-V.x;float cov=smoothstep(0.40,0.60,fbm(p*0.8-fl*0.5+5.0));'+
        'float plate=smoothstep(0.05,0.15,edge)*cov;vec3 crust=mix(vec3(0.13,0.06,0.035),vec3(0.3,0.15,0.08),n(cp*3.0));crust+=vec3(0.5,0.12,0.0)*(1.0-smoothstep(0.1,0.3,edge))*cov;'+
        'vec3 col=mix(hot,crust,plate*0.93);col+=vec3(1.0,0.6,0.15)*(1.0-smoothstep(0.0,0.1,edge))*cov*0.55;col*=0.9+0.1*sin(time*1.6+r*12.0);'+
        // second layer (from the new caldera script, used in the Caldera scene): big matte grey-brown crust plates drifting slowly,
        // incandescent seams between them, hairline glowing cracks across them
        'if(big>0.5){vec2 Bv=vor(vP*0.045+fl*0.6);float eb=Bv.y-Bv.x;float cb=smoothstep(0.32,0.52,n(vP*0.018+3.0));float pb=smoothstep(0.06,0.14,eb)*cb;'+
        'vec3 rk=vec3(0.15,0.12,0.1)*(0.8+0.4*n(vP*0.3));rk=mix(rk,vec3(1.0,0.42,0.06),(1.0-smoothstep(0.0,0.06,edge))*0.85);col=mix(col,rk,pb);'+
        'col=mix(col,vec3(1.0,0.95,0.65),(1.0-smoothstep(0.0,0.05,eb))*cb*0.9);}'+
        'gl_FragColor=vec4(col,1.0);}'});
    return LV.mat;}
  function buildLava(baseY){
    const W=new T.Group();world.add(W);LV.bubbles=[];LV.volc=null;
    // bubbling pools near the course
    const rnd=rng(S.title+'bub');const pts=S.platforms.length?S.platforms:[{x:0,z:0,w:6,d:6}];
    for(let i=0;i<16;i++){const p=pts[Math.floor(rnd()*pts.length)];const a=rnd()*6.28,r=Math.max(p.w,p.d)/2+2+rnd()*7;
      const b=add(GEO.sph(1,14,10),mat('#ffb020',true),p.x+Math.cos(a)*r,-4,p.z+Math.sin(a)*r,W,false);b.scale.setScalar(0.01);
      const ring=add(new T.RingGeometry(0.8,1,24),new T.MeshBasicMaterial({color:'#ffd27a',transparent:true,opacity:0,depthWrite:false}),b.position.x,-3.95,b.position.z,W,false);ring.rotation.x=-Math.PI/2;
      LV.bubbles.push({b,ring,t:rnd()*3,len:1.6+rnd()*1.4,r:0.4+rnd()*0.7});}
    // PvP Lava Forge: volcanoes rising out of the lava all around, with lava running down them
    // twilight look: cool night sky, mist, jagged basalt spires with glowing cracks all around (replaces the cones)
    LV.pal=twiPick();applyTwi();
    LV.land=null;LV.landSt=null;const LM=S.landmark||autoVolcano();
    try{buildSpireRing(W,S.adv&&S.adv.volcanoes?16:11,LM);}catch(e){console.warn('spires off',e);}
    if(LM)buildLandmark(W,LM);
    // distant volcano with a glowing crater and lava streams
    const vg=new T.Group();vg.visible=false;   // the old orange background volcano (the spires replace it)
   vg.position.set(-110,-6,-150);W.add(vg);
    add(GEO.cone(60,70,24),mat('#3a2a26'),0,35,0,vg);add(GEO.cyl(14,16,4,20),mat('#ff7a1a',true),0,69,0,vg,false);
    for(let i=0;i<5;i++){const s2=add(GEO.box(2.2,46,0.6),mat('#ff6a10',true),Math.cos(i*1.3)*18,40,Math.sin(i*1.3)*18+30,vg,false);s2.rotation.z=(i-2)*0.25;s2.rotation.x=-0.62;}
    // rising embers
    if(T.Points&&T.BufferGeometry){const n=260,pos=new Float32Array(n*3),spd=new Float32Array(n);for(let i=0;i<n;i++){pos[i*3]=(rnd()-0.5)*90;pos[i*3+1]=-4+rnd()*26;pos[i*3+2]=(rnd()-0.5)*90;spd[i]=1+rnd()*2.5;}
      const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(pos,3));
      const gl=cv(64,64,(x)=>{const gr=x.createRadialGradient(32,32,0,32,32,32);gr.addColorStop(0,'rgba(255,240,180,1)');gr.addColorStop(0.35,'rgba(255,150,40,0.85)');gr.addColorStop(1,'rgba(255,80,0,0)');x.fillStyle=gr;x.fillRect(0,0,64,64);});
      const pm=new T.PointsMaterial({map:new T.CanvasTexture(gl),size:0.55,transparent:true,depthWrite:false,blending:T.AdditiveBlending,color:'#ffb060'});
      const P=new T.Points(g,pm);P.userData.spd=spd;W.add(P);LV.embers=P;}
    if(!LV.under){LV.under=new T.DirectionalLight(0xff6a1a,0.8);LV.under.position.set(0,-30,0);scene.add(LV.under);scene.add(LV.under.target);}
  }
  // a volcano = rock cone + glowing crater + lava streams (a scrolling glow texture, so the lava flows down)
  function flowTex(){if(LV.flow)return LV.flow;const c=cv(64,256,(x,w,h)=>{const g=x.createLinearGradient(0,0,w,0);g.addColorStop(0,'rgba(255,60,0,0)');g.addColorStop(0.2,'#ff5a10');g.addColorStop(0.5,'#ffd27a');g.addColorStop(0.8,'#ff5a10');g.addColorStop(1,'rgba(255,60,0,0)');x.fillStyle=g;x.fillRect(0,0,w,h);
      for(let i=0;i<46;i++){const y=Math.random()*h,l=8+Math.random()*30,xx=10+Math.random()*44;x.fillStyle=Math.random()<0.5?'rgba(255,245,190,.85)':'rgba(140,20,0,.55)';x.fillRect(xx,y,2+Math.random()*4,l);}
      for(let i=0;i<9;i++){const cx=16+Math.random()*32,cy=Math.random()*h,r=4+Math.random()*6;x.beginPath();for(let k=0;k<6;k++){const a=k/6*6.283+Math.random()*0.5,rr=r*(0.7+Math.random()*0.5);x.lineTo(cx+Math.cos(a)*rr,cy+Math.sin(a)*rr*1.4);}x.closePath();x.fillStyle='rgba(52,20,10,.95)';x.fill();x.strokeStyle='rgba(255,170,60,.9)';x.lineWidth=1.5;x.stroke();}   // crust chunks riding down
    });
    const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(1,2);LV.flow=t;return t;}
  // Lava Forge backdrop: a ring of jagged, low-poly volcanoes far out in the lava (random sizes and spots,
  // seeded so every iPad sees the same skyline), each with a glowing crater, smoke, and lava veins running
  // down the sides (a scrolling glow texture, so the lava flows). Darker peaks fill the gaps between them.
  function jagCone(r,h,seg,rnd,crater){const g=crater?new T.CylinderGeometry(r*crater,r,h,seg,7,true):new T.ConeGeometry(r,h,seg,7,true);const a=g.attributes&&g.attributes.position;if(!a)return g;
    const key=(x,y,z)=>Math.round(x*50)+','+Math.round(y*50)+','+Math.round(z*50),done={};
    for(let i=0;i<a.count;i++){const x=a.getX(i),y=a.getY(i),z=a.getZ(i),k=key(x,y,z);
      if(!done[k]){const f=(y+h/2)/h;let rr=Math.hypot(x,z);const ang=Math.atan2(z,x);
        rr*=f>0.98?0.9+rnd()*0.2:1+(rnd()-0.5)*0.16*(1-f*0.5);
        const ny=f<0.02||f>0.98?y:y+(rnd()-0.5)*h*0.05;done[k]=[Math.cos(ang)*rr,ny,Math.sin(ang)*rr];}
      const v=done[k];a.setXYZ(i,v[0],v[1],v[2]);}
    a.needsUpdate=true;if(g.computeVertexNormals)g.computeVertexNormals();return g;}
  function veinRibbon(r,h,crR,ang,len,w,rnd){  // a glowing strip that snakes down the slope from the crater rim
    const pts=[];const n=14;let a=ang;for(let i=0;i<=n;i++){const f=i/n*len;const y=h*(0.97-f*0.97);const rad=crR+(r-crR)*(0.03+0.97*f)+r*0.07;a+=(rnd()-0.5)*0.12;pts.push([Math.cos(a)*rad,y,Math.sin(a)*rad,a]);}
    const P=[],U=[];for(let i=0;i<n;i++){const A=pts[i],B=pts[i+1];const wa=w*(1-i/n*0.6),wb=w*(1-(i+1)/n*0.6);
      const sa=[-Math.sin(A[3])*wa,0,Math.cos(A[3])*wa],sb=[-Math.sin(B[3])*wb,0,Math.cos(B[3])*wb];
      const a0=[A[0]-sa[0],A[1],A[2]-sa[2]],a1=[A[0]+sa[0],A[1],A[2]+sa[2]],b0=[B[0]-sb[0],B[1],B[2]-sb[2]],b1=[B[0]+sb[0],B[1],B[2]+sb[2]];
      P.push(...a0,...a1,...b1,...a0,...b1,...b0);const va=i/n*3,vb=(i+1)/n*3;U.push(0,va,1,va,1,vb,0,va,1,vb,0,vb);}
    const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(new Float32Array(P),3));g.setAttribute('uv',new T.BufferAttribute(new Float32Array(U),2));return g;}
  // ================= giant landmark: the erupting volcano (models/volcano.glb, "EruptionLoop" animation) =================
  // Scaled up to tower over the level (scale 10 = about 60 m tall, smoke climbing far above). It ignores the fog so it
  // stays visible from the start, its lava glows and runs down in bands (a small shader tweak on the lava materials),
  // and a column of smoke rolls up out of the crater, so you have to look up to see the top.
  const LANDMARK_URL={volcano:'models/volcano.glb'},CRATER=[0.3,5.7,-0.3];
  // ================= twilight lava look (concept art: dark basalt spires, glowing cracks, cool night sky, mist) =================
  // Three palettes. Lava Leap = cyan twilight, Lava Forge battle arena = violet, kid-made lava games = picked from
  // the game's name (so each one has its own look, the same on every iPad). Platforms, lava lake and controls untouched.
  const TWI={
    cyan:{top:'#0d1233',mid:'#2c4a7e',hor:'#8fc3dc',fog:'#56709a',mist:'201,216,240',hemi:'#8aa2d6',sun:'#b4c9ff',rock:[0.36,0.2,0.1],cap:[0.62,0.42,0.24],shaft:'168,230,255',warm:0.35,fogc:'#8fb0c8'},
    violet:{top:'#120b2e',mid:'#3d2c6e',hor:'#a596d6',fog:'#5d4c88',mist:'214,204,245',hemi:'#9a8ad6',sun:'#c9b8ff',rock:[0.33,0.19,0.12],cap:[0.58,0.4,0.3],shaft:'214,190,255',warm:0.4,fogc:'#a497c8'},
    // the Caldera (Lava Leap): warm daytime haze from the concept art, pale green sky
    caldera:{top:'#5f9c86',mid:'#a7c2a4',hor:'#c9b792',fog:'#938875',fogc:'#a39780',fogExp:0.0035,mist:'210,196,160',hemi:'#c4d8c6',sun:'#ffd7a4',rock:[0.34,0.25,0.17],cap:[0.55,0.45,0.33],shaft:'255,220,170',warm:0.5,noStars:true},
    teal:{top:'#061c25',mid:'#1d4f5a',hor:'#86d3c6',fog:'#467a7c',mist:'200,238,230',hemi:'#86c2c0',sun:'#b8f0e4',rock:[0.32,0.21,0.1],cap:[0.56,0.45,0.25],shaft:'160,255,220',warm:0.35,fogc:'#93c4b6'}};
  function twiPick(){if(S.adv&&S.adv.pvp)return'violet';if(S.landmark&&S.landmark.model==='caldera')return'caldera';if(S.landmark&&S.landmark.model==='spires'&&/lava leap/i.test(S.title||''))return'cyan';
    const k=['cyan','violet','teal'];return k[Math.floor(rng(S.title+'twilight')()*3)%3];}
  function applyTwi(){const P=TWI[LV.pal||'cyan'];LV.warm=P.warm;
    hemi.color.set(P.hemi);hemi.groundColor.set('#ff5a14');hemi.intensity=0.9;sun.color.set(P.sun);sun.intensity=0.75;
    scene.background=new T.Color(P.hor);
    // sulfur haze (exponential fog) in the Caldera; ordinary distance fog elsewhere
    if(P.fogExp&&T.FogExp2){if(!(scene.fog&&scene.fog.isFogExp2))scene.fog=new T.FogExp2(P.fogc||P.fog,P.fogExp);scene.fog.color.set(P.fogc||P.fog);scene.fog.density=P.fogExp;}
    else{if(scene.fog&&scene.fog.isFogExp2)scene.fog=new T.Fog(P.fogc||P.fog,80,470);if(scene.fog){scene.fog.color.set(P.fogc||P.fog);scene.fog.near=P.fn||80;scene.fog.far=P.ff||470;}}
    if(LV.mat)LV.mat.uniforms.big.value=1;   // big crust plates on every lava level   // far mountains fade into the haze
    try{if(RS.fx&&RS.fx.grade)RS.fx.grade.uniforms.warm.value=P.warm;}catch(e){}}
  function twiSky(W){const P=TWI[LV.pal];const key='sky'+LV.pal;
    const tx=LV[key]||(LV[key]=new T.CanvasTexture(cv(256,256,(c,w,h)=>{const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,P.top);g.addColorStop(0.32,P.top);g.addColorStop(0.47,P.mid);g.addColorStop(0.5,P.hor);g.addColorStop(1,P.hor);c.fillStyle=g;c.fillRect(0,0,w,h);
      const r=rng('stars'+LV.pal);for(let i=0;i<(P.noStars?0:220);i++){const y=r()*h*0.42,a=0.35+r()*0.65*(1-y/(h*0.42));c.fillStyle='rgba(235,242,255,'+a.toFixed(2)+')';c.fillRect(r()*w,y,r()<0.12?2:1,r()<0.12?2:1);}
      if(LV.pal==='teal'){c.globalAlpha=0.22;c.strokeStyle='#7dffd6';c.lineWidth=6;c.beginPath();for(let x=0;x<=w;x+=8)c.lineTo(x,h*0.2+Math.sin(x/w*12)*10);c.stroke();}})));
    const sky=new T.Mesh(new T.SphereGeometry(420,32,16),new T.MeshBasicMaterial({map:tx,side:T.BackSide,fog:false,depthWrite:false,toneMapped:false}));sky.renderOrder=-10;sky.frustumCulled=false;W.add(sky);}
  // ---- spire geometry: stacked, offset, jittered prisms (one merged mesh per set, flat shaded, colour per face)
  function spireBlocks(x,z,y0,h,r,rnd){const B=[];let y=y0,cx=x,cz=z,rr=r;const n=3+Math.floor(rnd()*3),sid=LV.sidN=(LV.sidN||0)+1;
    // a wide, low skirt of broken rock first, so every peak flares out at the bottom like a real volcanic mountain
    {const sh=h*(0.22+rnd()*0.1);B.push({sid,x,z,y0:y,y1:y+sh,r0:r*(1.45+rnd()*0.3),r1:r*1.02,seg:6+Math.floor(rnd()*3),rot:rnd()*6.28,j:rnd});y+=sh;}
    for(let i=0;i<n;i++){const bh=(i===n-1?h-(y-y0):h/n*(0.75+rnd()*0.5)),top=Math.min(y0+h,y+bh);
      B.push({sid,x:cx,z:cz,y0:y,y1:top,r0:rr,r1:rr*(i===n-1||top>=y0+h-0.01?0.3+rnd()*0.2:0.82+rnd()*0.1),seg:5+Math.floor(rnd()*3),rot:rnd()*6.28,j:rnd});   // the last block comes to a craggy point
      y=top;rr*=0.68+rnd()*0.14;cx+=(rnd()-0.5)*r*0.25;cz+=(rnd()-0.5)*r*0.25;if(y>=y0+h-0.01)break;}
    return B;}
  // cartoon shading: 3 flat light bands (toon), falls back to the normal material where that isn't available
  function toonRock(){if(LV.toon)return LV.toon;let gm=null;try{if(T.DataTexture){gm=new T.DataTexture(new Uint8Array([95,95,95,255,160,160,160,255,225,225,225,255,255,255,255,255]),4,1,T.RGBAFormat);gm.minFilter=gm.magFilter=T.NearestFilter;gm.generateMipmaps=false;gm.needsUpdate=true;}}catch(e){gm=null;}
    LV.toon=lavaGlow(T.MeshToonMaterial&&gm?new T.MeshToonMaterial({vertexColors:true,gradientMap:gm}):new T.MeshStandardMaterial({vertexColors:true,roughness:0.95,metalness:0}),-4,3.5,LV.glowT||(LV.glowT={value:0}));return LV.toon;}
  // rock-surface noise shared by the spire mesh and the cracks on it: domain-warped ridged noise in world space
  function vn2(x,z){const fr=v=>v-Math.floor(v),h=(a,b)=>fr(Math.sin(a*127.1+b*311.7)*43758.5453),i=Math.floor(x),j=Math.floor(z),u=fr(x),v=fr(z),su=u*u*(3-2*u),sv=v*v*(3-2*v);
    return(h(i,j)*(1-su)+h(i+1,j)*su)*(1-sv)+(h(i,j+1)*(1-su)+h(i+1,j+1)*su)*sv;}
  function rockDisp(x,y,z){const wy=y*0.022+0.6*vn2(x*0.02,z*0.02);let s=0,amp=1,f=1,w=1;   // stretched up the slope: vertical ridges and gullies, like weathered volcanic rock
    for(let i=0;i<4;i++){const hx=x*0.11*f+0.8*vn2(x*0.03*f,y*0.03),hz=z*0.11*f+0.8*vn2(z*0.03*f+9,y*0.03);let n=1-Math.abs(2*(0.5*vn2(hx+11,wy*f)+0.5*vn2(hz+31,wy*f+5))-1);n*=n*w;w=Math.min(1,n*1.8);s+=n*amp;amp*=0.5;f*=2.07;}
    return 1+0.42*(s-0.55)+0.06*(vn2(y*0.15,x*0.02)-0.5);}
  // ---- spires: each one a smooth, dense lathe of rock (radius from the stacked blocks), pushed in and out by ridged noise,
  // smooth normals and toon bands, scorched and glowing where it meets the lava
  function spireMesh(blocks,P,W){const pos=[],col=[],idx=[],R=rng('rockc'+LV.pal),N=28;const groups=new Map();for(const B of blocks){if(!groups.has(B.sid))groups.set(B.sid,[]);groups.get(B.sid).push(B);}
    for(const G of groups.values()){const rings=[];let cx=G[0].x,cz=G[0].z;
      G.forEach((B,bi)=>{const M=Math.max(3,Math.min(8,Math.round((B.y1-B.y0)/Math.max(1.5,(B.r0+B.r1)*0.22))));
        for(let st=bi?1:0;st<=M;st++){const t=st/M,y=B.y0+(B.y1-B.y0)*t,r=B.r0+(B.r1-B.r0)*t,b=pos.length/3;cx=B.x;cz=B.z;
          for(let k=0;k<N;k++){const a=B.rot*0+k/N*6.283,x0=cx+Math.cos(a)*r,z0=cz+Math.sin(a)*r,d=rockDisp(x0,y,z0);pos.push(cx+Math.cos(a)*r*d,y,cz+Math.sin(a)*r*d);col.push(d,y,0);}
          rings.push(b);}});
      for(let q=0;q<rings.length-1;q++){const a=rings[q],b=rings[q+1];for(let k=0;k<N;k++){const k2=(k+1)%N;idx.push(a+k,b+k2,a+k2,a+k,b+k,b+k2);}}
      const L=G[G.length-1],last=rings[rings.length-1],tip=pos.length/3;pos.push(L.x,L.y1+L.r1*0.35,L.z);col.push(1,L.y1,0);for(let k=0;k<N;k++)idx.push(last+k,tip,last+(k+1)%N);}
    const Pp=new Float32Array(pos),Nn=smoothN(Pp,idx),C=new Float32Array(col.length);
    for(let i=0;i<C.length;i+=3){const d=col[i],y=col[i+1],ny=Nn[i+1],k=Math.min(1,Math.max(0,ny)*1.6),v=(0.88+R()*0.12)*(0.8+0.7*(d-1)+0.2),hot=Math.max(0,1-(y+4.6)/10);
      C[i]=(P.rock[0]+(P.cap[0]-P.rock[0])*k)*v+0.22*hot;C[i+1]=(P.rock[1]+(P.cap[1]-P.rock[1])*k)*v+0.05*hot;C[i+2]=(P.rock[2]+(P.cap[2]-P.rock[2])*k)*v;
      if(hot>0){const s2=1-hot*0.35;C[i]*=s2+0.25*hot;C[i+1]*=s2;C[i+2]*=s2;}}
    const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(Pp,3));g.setAttribute('normal',new T.BufferAttribute(Nn,3));g.setAttribute('color',new T.BufferAttribute(C,3));if(g.setIndex)g.setIndex(idx);
    const m=new T.Mesh(g,toonRock());(LV.geoDbg=LV.geoDbg||[]).push({k:'rs',glow:[-4,3.5],p:pos,n:Array.from(Nn),c:Array.from(C),i:idx});m.castShadow=false;m.receiveShadow=false;W.add(m);
    // glowing shoreline around every spire foot
    shoreBand(W,[...groups.values()].filter(G=>G[0].y0<=-3.9).map(G=>{const B=G[0],t=Math.min(1,Math.max(0,(-4-B.y0)/((B.y1-B.y0)||1)));return{x:B.x,z:B.z,r:B.r0+(B.r1-B.r0)*t};}));
    return idx.length/3;}
  // soft additive glow on the lava hugging the foot of each rock (radius wobbles with the same rock noise)
  function shoreBand(W,list){if(!list.length)return 0;const sp=[],sc=[],si=[],NA=40,y0=-3.94;
    for(const c of list){const base=sp.length/3;for(let k=0;k<=NA;k++){const a=k/NA*6.283,r=c.r*rockDisp(c.x+Math.cos(a)*c.r,-4,c.z+Math.sin(a)*c.r);
        for(const [dr,v] of[[-0.12,0.7],[0,1],[0.14,0.45],[0.42,0]]){const rr=r*(1+dr)+(dr>0?dr*6:0);sp.push(c.x+Math.cos(a)*rr,y0,c.z+Math.sin(a)*rr);sc.push(v,0.42*v,0.08*v);}
        if(k)for(let j=0;j<3;j++){const b=base+(k-1)*4+j,c2=base+k*4+j;si.push(b,c2,c2+1,b,c2+1,b+1);}}}
    const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(new Float32Array(sp),3));g.setAttribute('color',new T.BufferAttribute(new Float32Array(sc),3));if(g.setIndex)g.setIndex(si);
    const m=new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:0.9,depthWrite:false,blending:T.AdditiveBlending,fog:true});(LV.shoreMs=LV.shoreMs||[]).push(m);
    const o=new T.Mesh(g,m);o.frustumCulled=false;o.renderOrder=2;W.add(o);(LV.geoDbg=LV.geoDbg||[]).push({k:'glow',p:sp,c:sc,i:si});LV.shoreN=(LV.shoreN||0)+list.length;return list.length;}
  // a glowing crack (or a lavafall when wide) running down a spire's face; all share one scrolling lava texture
  function crackPts(blocks,ang,from,to,wob,rnd){const out=[];const y0=blocks[0].y0,y1=blocks[blocks.length-1].y1,H=y1-y0;let a=ang;
    for(let i=0;i<=16;i++){const y=y1-H*(from+(to-from)*i/16);const B=blocks.find(b=>y>=b.y0-0.01&&y<=b.y1+0.01)||blocks[0];const f=(y-B.y0)/((B.y1-B.y0)||1);
      const r0=B.r0+(B.r1-B.r0)*f;a+=(rnd()-0.5)*wob;const r=r0*rockDisp(B.x+Math.cos(a)*r0,y,B.z+Math.sin(a)*r0)+0.45;out.push([B.x+Math.cos(a)*r,y,B.z+Math.sin(a)*r,a]);}   // sits on the noisy rock surface
    return out;}
  function ribbons(list,W){const P=[],U=[];for(const R of list){const pts=R.pts,n=pts.length-1;
      for(let i=0;i<n;i++){const A=pts[i],B=pts[i+1],wa=R.w*(1-i/n*R.taper),wb=R.w*(1-(i+1)/n*R.taper);
        const sa=[-Math.sin(A[3])*wa,Math.cos(A[3])*wa],sb=[-Math.sin(B[3])*wb,Math.cos(B[3])*wb];
        const a0=[A[0]-sa[0],A[1],A[2]-sa[1]],a1=[A[0]+sa[0],A[1],A[2]+sa[1]],b0=[B[0]-sb[0],B[1],B[2]-sb[1]],b1=[B[0]+sb[0],B[1],B[2]+sb[1]];
        P.push(...a0,...a1,...b1,...a0,...b1,...b0);const va=i/n*R.len,vb=(i+1)/n*R.len;U.push(0,va,1,va,1,vb,0,va,1,vb,0,vb);}}
    if(!P.length)return 0;(LV.geoDbg=LV.geoDbg||[]).push({k:'lava',p:P});const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(new Float32Array(P),3));g.setAttribute('uv',new T.BufferAttribute(new Float32Array(U),2));
    W.add(new T.Mesh(g,new T.MeshBasicMaterial({map:flowTex(),transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false,fog:false,polygonOffset:true,polygonOffsetFactor:-4})));return list.length;}
  function mistTex(){const P=TWI[LV.pal],k='mist'+LV.pal;return LV[k]||(LV[k]=new T.CanvasTexture(cv(128,64,(c,w,h)=>{const g=c.createRadialGradient(w/2,h/2,0,w/2,h/2,w/2);g.addColorStop(0,'rgba('+P.mist+',0.9)');g.addColorStop(0.5,'rgba('+P.mist+',0.35)');g.addColorStop(1,'rgba('+P.mist+',0)');c.fillStyle=g;c.fillRect(0,0,w,h);})));}
  function mist(W,x,y,z,sx,sy,op){if(!T.Sprite)return null;const sp=new T.Sprite(new T.SpriteMaterial({map:mistTex(),transparent:true,depthWrite:false,fog:false,opacity:op}));sp.scale.set(sx,sy,1);sp.position.set(x,y,z);W.add(sp);(LV.mists=LV.mists||[]).push({sp,x,z,ph:Math.random()*6});return sp;}
  // distant spires all around the level, shrouded in mist (seeded per game, clear of platforms and the centrepiece)
  function buildSpireRing(W,count,LM){LV.mists=[];LV.geoDbg=[];LV.ledges=0;LV.shoreMs=[];LV.shoreN=0;twiSky(W);const P=TWI[LV.pal],rnd=rng(S.title+'spires'),pts=S.platforms||[];
    let cx=0,cz=0;for(const p of pts){cx+=p.x;cz+=p.z;}if(pts.length){cx/=pts.length;cz/=pts.length;}let R=0;for(const p of pts)R=Math.max(R,Math.hypot(p.x-cx,p.z-cz));
    const blocks=[],cracks=[];let placed=0,tries=0;
    while(placed<count&&tries<count*12){tries++;const ang=rnd()*6.283,d=R+90+rnd()*170,x=cx+Math.cos(ang)*d,z=cz+Math.sin(ang)*d;
      if(pts.some(p=>Math.hypot(p.x-x,p.z-z)<55))continue;if(LM&&Math.hypot(LM.x-x,LM.z-z)<(LM.model==='caldera'?150:90))continue;
      const h=26+rnd()*50,r=h*(0.3+rnd()*0.12),b=spireBlocks(x,z,-5,h,r,rnd);blocks.push(...b);
      if(rnd()<0.6)cracks.push({pts:crackPts(b,rnd()*6.28,0.05+rnd()*0.2,0.95,0.35,rnd),w:0.8+rnd()*0.9,taper:0.4,len:3});
      if(rnd()<0.5){const sh=h*(0.3+rnd()*0.3);blocks.push(...spireBlocks(x+(rnd()-0.5)*r*3,z+(rnd()-0.5)*r*3,-5,sh,sh*0.24,rnd));}
      mist(W,x,2+rnd()*4,z,r*9+rnd()*20,9+rnd()*6,0.3+rnd()*0.2);placed++;}
    LV.spireTris=spireMesh(blocks,P,W);LV.cracks=ribbons(cracks,W);LV.spireCount=placed;}
  // the centrepiece spire (Lava Leap, some kid games): a towering fractured monolith with a lavafall down its face
  function buildSpireLandmark(W,L){const P=TWI[LV.pal],rnd=rng(S.title+'monolith'),S10=L.scale/10;
    const H=120*S10,r=17*S10,x=L.x,z=L.z,y0=L.y,main=spireBlocks(x,z,y0,H,r,rnd);const blocks=[...main],cracks=[];
    for(let i=0;i<7;i++){const a=rnd()*6.28,d=r*(1.1+rnd()*1.3),h=H*(0.22+rnd()*0.4);blocks.push(...spireBlocks(x+Math.cos(a)*d,z+Math.sin(a)*d,y0,h,h*(0.2+rnd()*0.06),rnd));}
    const face=L.rot+Math.PI;   // the side facing the level
    cracks.push({pts:crackPts(main,face+0.25,0.08,1,0.05,rnd),w:3.2*S10,taper:-0.4,len:8});            // the lavafall
    for(let i=0;i<6;i++)cracks.push({pts:crackPts(main,face+(rnd()-0.5)*2.6,0.08+rnd()*0.3,0.7+rnd()*0.3,0.5,rnd),w:(0.9+rnd()*0.7)*S10,taper:0.5,len:4});
    spireMesh(blocks,P,W);ribbons(cracks,W);
    const fx=x+Math.cos(face+0.25)*r,fz=z+Math.sin(face+0.25)*r;
    add(GEO.cyl(5*S10,6*S10,0.6,18),mat('#ffb347',true),fx,y0+4.2,fz,W,false);                                // glowing pool where it lands
    if(T.PointLight){const pl2=new T.PointLight('#ff7a2a',2.4,140*S10,1.4);pl2.position.set(fx,y0+14,fz);W.add(pl2);}   // warm light on the rocks
    let shaft=null;if(T.Sprite){shaft=new T.Sprite(new T.SpriteMaterial({map:mistTex(),color:'#ffffff',transparent:true,depthWrite:false,fog:false,opacity:0.22,blending:T.AdditiveBlending}));shaft.scale.set(40*S10,260*S10,1);shaft.position.set(x,y0+H+90*S10,z);W.add(shaft);}
    for(let i=0;i<6;i++){const a=rnd()*6.28;mist(W,x+Math.cos(a)*r*2.5,y0+8+rnd()*8,z+Math.sin(a)*r*2.5,60*S10,14*S10,0.35);}
    LV.land={kind:'spires',inner:{scale:{x:L.scale}},x,z,top:y0+H,s:L.scale,smoke:[],lavaU:{value:0},shaft,height:H,cracks:cracks.length};}
  function stepSpires(dt){const L=LV.land;L.lavaU.value+=dt;if(L.shaft)L.shaft.material.opacity=0.18+0.06*Math.sin(LV.t*0.7);
    if(LV.mists)for(const m of LV.mists){m.ph+=dt*0.15;m.sp.position.x=m.x+Math.sin(m.ph)*3;}}
  // ================= the Caldera (Lava Leap's backdrop) =================
  // Terrain and the four rooted decks come from the supplied caldera.mjs (buildCaldera, same maths, one metre = one
  // unit before scaling). Here it's scenery past the flag, scaled up 4x: no colliders, the course is unchanged.
  // Tweaks over the original: it sits in the game's endless lava lake (its own lake + texture lookups are dropped),
  // darker rock so the lava band pops, bright lava streams down its fracture lines with embers, thicker warm haze.
  // smooth (averaged) vertex normals for an indexed mesh, so rock reads as rounded stone, not triangle facets
  function smoothN(P,I){const N=new Float32Array(P.length);for(let k=0;k<I.length;k+=3){const a=I[k]*3,b=I[k+1]*3,c=I[k+2]*3;
      const ux=P[b]-P[a],uy=P[b+1]-P[a+1],uz=P[b+2]-P[a+2],vx=P[c]-P[a],vy=P[c+1]-P[a+1],vz=P[c+2]-P[a+2],nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
      for(const q of[a,b,c]){N[q]+=nx;N[q+1]+=ny;N[q+2]+=nz;}}
    for(let i=0;i<N.length;i+=3){const l=Math.hypot(N[i],N[i+1],N[i+2])||1;N[i]/=l;N[i+1]/=l;N[i+2]/=l;}return N;}
  // rock that glows hot where it meets the lava: emissive orange fading out over the lowest few metres (world height)
  function lavaGlow(m,base,H,tU){m.onBeforeCompile=sh=>{sh.uniforms.gBase={value:base};sh.uniforms.gH={value:H};sh.uniforms.gT=tU;
      sh.vertexShader='varying float vGy;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvGy=(modelMatrix*vec4(transformed,1.0)).y;');
      sh.fragmentShader='uniform float gBase,gH,gT;varying float vGy;\n'+sh.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\nfloat gk=1.0-smoothstep(gBase-0.5,gBase+gH,vGy);totalEmissiveRadiance+=vec3(1.0,0.36,0.05)*gk*gk*(0.85+0.15*sin(gT*2.0+vGy*0.7));');};
    m.customProgramCacheKey=()=>'lavaglow';return m;}
  // Lava Leap's jump blocks as stone ledges: a flat walkable top exactly where the collider is, a lipped rim, and a craggy
  // tapering rock body underneath that rises out of the lava (moving / crumbling blocks get a short broken-off chunk instead)
  function ledgeGeo(w,d,depth,seed,tint){const R=rng('ledge'+seed),N=20,hw=w/2,hd=d/2,P=[],C=[],I=[];
    const ring=(sc,y,ox,oz,jit,ph)=>{const b=P.length/3;for(let k=0;k<N;k++){const a=k/N*6.283+0.0001,ca=Math.cos(a),sa=Math.sin(a),e=1/Math.max(Math.abs(ca)/hw,Math.abs(sa)/hd);
        const m=sc*(1+jit*(R()-0.4)+0.09*Math.sin(3*a+ph)+0.06*Math.sin(7*a+ph*2));P.push(ox+ca*e*m,y+(jit>0.05?(R()-0.5)*0.5*jit*4:0),oz+sa*e*m);}return b;};
    const shade=(t,b,n)=>{for(let k=0;k<n;k++){const v=0.92+R()*0.16;C.push(b[0]*v*(1-0.45*t)+0.06*t*t,b[1]*v*(1-0.5*t)+0.02*t*t,b[2]*v*(1-0.55*t));}};
    const PR=(TWI[LV.pal]||TWI.caldera).rock,side=[0.37*0.65+PR[0]*1.1*0.35,0.32*0.65+PR[1]*1.1*0.35,0.28*0.65+PR[2]*1.1*0.35],top=[0.52*0.88+tint[0]*0.12,0.46*0.88+tint[1]*0.12,0.40*0.88+tint[2]*0.12],ph=R()*6;
    const rings=[];rings.push(ring(1.0,-0.02,0,0,0.04,ph));shade(0,side,N);rings.push(ring(1.07,-0.38,0,0,0.12,ph));shade(0.05,side,N);
    const K=Math.max(3,Math.min(7,Math.round(depth/1.1)));let ox=0,oz=0;
    for(let k=1;k<=K;k++){const t=k/K;ox+=(R()-0.5)*0.7;oz+=(R()-0.5)*0.7;rings.push(ring(Math.max(0.1,Math.pow(1-t,1.15)*1.0),-0.38-t*depth,ox*t,oz*t,0.3,ph+k*1.7));shade(t,(k&1)?side:[side[0]*0.88,side[1]*0.87,side[2]*0.86],N);}
    const tip=P.length/3;P.push(ox,-0.9-depth,oz);shade(1,side,1);
    for(let r=0;r<rings.length-1;r++){const a=rings[r],b=rings[r+1];for(let k=0;k<N;k++){const k2=(k+1)%N;I.push(a+k,a+k2,b+k2,a+k,b+k2,b+k);}}
    const last=rings[rings.length-1];for(let k=0;k<N;k++)I.push(last+k,last+(k+1)%N,tip);
    const cb=P.length/3;P.push(0,0,0);shade(0,top,1);for(let k=0;k<N;k++){const a=k/N*6.283+0.0001,ca=Math.cos(a),sa=Math.sin(a),e=1/Math.max(Math.abs(ca)/hw,Math.abs(sa)/hd);
      const m=1.01+0.03*R();P.push(ca*e*m,0,sa*e*m);}shade(0,top,N);for(let k=0;k<N;k++)I.push(cb,cb+1+(k+1)%N,cb+1+k);   // flat walkable cap
    return{P:new Float32Array(P),C:new Float32Array(C),I};}
  function ledgeMesh(w,d,depth,seed,col,wx,wy,wz){const G=ledgeGeo(w,d,depth,seed,(()=>{const c=new T.Color(col);return[c.r||0,c.g||0,c.b||0];})());
    const geo=new T.BufferGeometry(),Nn=smoothN(G.P,G.I);   // cap normals stay up-facing below
    const cb=G.P.length/3-21;for(let v=cb;v<cb+21;v++){Nn[v*3]=0;Nn[v*3+1]=1;Nn[v*3+2]=0;}
    geo.setAttribute('position',new T.BufferAttribute(G.P,3));geo.setAttribute('normal',new T.BufferAttribute(Nn,3));geo.setAttribute('color',new T.BufferAttribute(G.C,3));if(geo.setIndex)geo.setIndex(G.I);
    if(!LV.ledgeMat){LV.ledgeMat=lavaGlow(new T.MeshStandardMaterial({vertexColors:true,roughness:0.93,metalness:0}),-4,2.2,LV.glowT||(LV.glowT={value:0}));}
    const o=new T.Mesh(geo,LV.ledgeMat);o.castShadow=true;o.receiveShadow=true;
    const wp=[];for(let i=0;i<G.P.length;i+=3)wp.push(G.P[i]+wx,G.P[i+1]+wy,G.P[i+2]+wz);(LV.geoDbg=LV.geoDbg||[]).push({k:'rs',ledge:true,p:wp,n:Array.from(Nn),c:Array.from(G.C),i:G.I});
    return o;}
  function buildCalderaLandmark(W,L){const C=calderaGeo(),s=L.scale,th=L.rot+Math.PI,c=Math.cos(th),sn=Math.sin(th);
    const toW=(x,y,z)=>{const X=(x-3)*s,Z=(z+12)*s;return[L.x+X*c+Z*sn,L.y+y*s*1.7,L.z-X*sn+Z*c];};   // stretched upward so it towers like the concept art   // mountain centre (3,-12) sits on the landmark spot
    const g=new T.Group();W.add(g);const lavaU={value:0};LV.glowT=LV.glowT||{value:0};const rock=lavaGlow(new T.MeshStandardMaterial({vertexColors:true,roughness:0.95,metalness:0}),L.y,7,LV.glowT);
    const plats=S.platforms||[];let minClear=1e9;
    for(const m of C.meshes){const P=new Float32Array(m.p.length),col=new Float32Array(m.colors.length);
      for(let i=0;i<m.p.length;i+=3){const w=toW(m.p[i],m.p[i+1],m.p[i+2]);P[i]=w[0];P[i+1]=w[1];P[i+2]=w[2];
        if(w[1]>L.y)for(const q of plats)minClear=Math.min(minClear,Math.hypot(q.x-w[0],q.z-w[2])-Math.max(q.w||4,q.d||4)/2);}
      for(let i=0;i<col.length;i+=3){const r=m.colors[i],g2=m.colors[i+1],b=m.colors[i+2],l=(r+g2+b)/3;   // lighter earthy brown-grey (Zelda reference), not charcoal
        col[i]=(r*0.7+l*0.3)*1.45+0.02;col[i+1]=(g2*0.7+l*0.3)*1.45+0.015;col[i+2]=(b*0.7+l*0.3)*1.45+0.01;
        const t=Math.max(0,Math.min(1,1-(P[i+1]-L.y)/16));if(t>0){const k=t*t*0.65;col[i]=col[i]*(1-k)+0.30*k;col[i+1]=col[i+1]*(1-k)+0.16*k;col[i+2]=col[i+2]*(1-k)+0.09*k;}}   // scorched, warmer rock toward the lava
      const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(P,3));geo.setAttribute('color',new T.BufferAttribute(col,3));
      const Nn=smoothN(P,m.idx);geo.setAttribute('normal',new T.BufferAttribute(Nn,3));if(geo.setIndex)geo.setIndex(m.idx);   // smooth normals: no triangle facets
      const o=new T.Mesh(geo,rock);o.castShadow=false;o.receiveShadow=false;o.frustumCulled=false;g.add(o);(LV.geoDbg=LV.geoDbg||[]).push({k:'rs',glow:[L.y,7],p:Array.from(P),n:Array.from(Nn),c:Array.from(col),i:m.idx});}
    // glowing shoreline: a soft additive band on the lava hugging the line where the mountain foot goes under
    {const NA=180,sp=[],sc=[],si=[],y0=L.y+0.06;for(let k=0;k<=NA;k++){const a=k/NA*6.283;let r=4;while(r<34&&C.ground(3+Math.cos(a)*r,-12+Math.sin(a)*r)>0.15)r+=0.2;
        for(const [dr,v] of[[-0.8,0.7],[0,1],[0.9,0.45],[2.6,0]]){const w=toW(3+Math.cos(a)*(r+dr),0,-12+Math.sin(a)*(r+dr));sp.push(w[0],y0,w[2]);sc.push(1*v,0.42*v,0.08*v);}
        if(k)for(let j=0;j<3;j++){const b=(k-1)*4+j,c2=k*4+j;si.push(b,c2,c2+1,b,c2+1,b+1);}}
      const sg=new T.BufferGeometry();sg.setAttribute('position',new T.BufferAttribute(new Float32Array(sp),3));sg.setAttribute('color',new T.BufferAttribute(new Float32Array(sc),3));if(sg.setIndex)sg.setIndex(si);
      LV.shoreM=new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:0.9,depthWrite:false,blending:T.AdditiveBlending,fog:true});const so=new T.Mesh(sg,LV.shoreM);so.frustumCulled=false;so.renderOrder=2;g.add(so);
      (LV.geoDbg=LV.geoDbg||[]).push({k:'glow',p:sp,c:sc,i:si});LV.shore=NA;}
    // lava streams: start high on the rim and run downhill along the steepest line into the lake
    const streams=[],R=rng(S.title+'caldera');
    for(let k=0;k<9;k++){let best=null;for(let t=0;t<12;t++){const a=(k<7?0.25+k*0.42+(R()-0.5)*0.3:R()*6.283),/*spread across the side facing the course*/r=5+R()*3,x=3+Math.cos(a)*r,z=-12+Math.sin(a)*r,y=C.ground(x,z);if(!best||y>best[1])best=[x,y,z];}
      let [x,y,z]=best;const pts=[];
      for(let i=0;i<90&&y>-0.2;i++){const e=0.4,gx=C.ground(x+e,z)-C.ground(x-e,z),gz=C.ground(x,z+e)-C.ground(x,z-e),gl=Math.hypot(gx,gz)||1;
        const dx=-gx/gl+(R()-0.5)*0.9,dz=-gz/gl+(R()-0.5)*0.9,dl=Math.hypot(dx,dz)||1;x+=dx/dl*0.5;z+=dz/dl*0.5;y=C.ground(x,z);
        const w=toW(x,y+0.18,z),hd=Math.atan2(-dx/dl*sn+dz/dl*c,dx/dl*c+dz/dl*sn);pts.push([w[0],w[1],w[2],hd]);}
      if(pts.length>6)streams.push({pts,w:(0.55+R()*0.4)*s,taper:-0.6,len:pts.length/6});}
    ribbons(streams,g);
    for(let i=0;i<8;i++){const a=R()*6.28,r=9+R()*7,w=toW(3+Math.cos(a)*r,1,-12+Math.sin(a)*r);mist(g,w[0],L.y+6+R()*10,w[2],28*s/4,8*s/4,0.4);}   // warm dust drifting at the base
    // basalt pillars with flared bases (from the new script), roots sunk in the lava, kept off the side facing the course
    if(T.CylinderGeometry){const pg=new T.CylinderGeometry(6,18,45,8),pm=new T.MeshStandardMaterial({color:'#7a6a5c',roughness:0.92,metalness:0,flatShading:true}),toward=Math.atan2(-Math.cos(L.rot),-Math.sin(L.rot));let n=0;
      for(let t=0;t<40&&n<6;t++){const a=toward+0.9+R()*(6.283-1.8),rad=125+R()*35,x=L.x+Math.cos(a)*rad,z=L.z+Math.sin(a)*rad;
        if(plats.some(q=>Math.hypot(q.x-x,q.z-z)<45))continue;const sc=1.2+R()*0.5,o=new T.Mesh(pg,pm);o.rotation.y=R()*3.14;o.scale.set(sc,0.8*sc+R()*0.4*sc,sc);o.position.set(x,L.y+0.2*45*o.scale.y,z);/*about 30% sunk in the lava*/o.castShadow=false;g.add(o);n++;}
      LV.pillars=n;}
    LV.land={kind:'caldera',pillars:LV.pillars||0,shore:LV.shore||0,inner:{scale:{x:s}},x:L.x,z:L.z,top:L.y+20*s*1.7,s,smoke:[],lavaU,streams,decks:C.walkable.length,minClear,height:20*s*1.7};}
  function stepCaldera(dt){const L=LV.land;L.lavaU.value+=dt;if(LV.shoreM)LV.shoreM.opacity=0.8+0.2*Math.sin(L.lavaU.value*1.3);if(LV.mists)for(const m of LV.mists){m.ph+=dt*0.15;m.sp.position.x=m.x+Math.sin(m.ph)*3;}
    // embers rising from the lava streams and the cracks at their feet
    if(L.streams.length&&Math.random()<dt*14){const st=L.streams[Math.floor(Math.random()*L.streams.length)],q=st.pts[Math.floor(Math.random()*st.pts.length)];
      puff(q[0]+(Math.random()-.5)*2,q[1]+0.3,q[2]+(Math.random()-.5)*2,{add:true,v:[(Math.random()-.5)*1.5,2.5+Math.random()*3,(Math.random()-.5)*1.5],life:1.4+Math.random(),s:0.12,grow:0.5,c0:[1,0.85,0.4],c1:[1,0.3,0],g:-0.4,drag:0.3});}}
  // every Lava Volcano game gets the giant volcano: past the flag if there is one (straight on from the start),
  // otherwise out beyond the far side of the level; always pushed back until it's clear of every platform
  function autoVolcano(){const P=S.platforms||[];if(!P.length&&!S.goal)return null;
    let cx=0,cz=0;for(const p of P){cx+=p.x;cz+=p.z;}if(P.length){cx/=P.length;cz/=P.length;}
    const s0=P[0]||{x:0,z:0},g=S.goal&&!(S.adv&&S.adv.pvp)?S.goal:null;let dx,dz,bx,bz;
    if(g){dx=g.x-s0.x;dz=g.z-s0.z;bx=g.x;bz=g.z;}else{dx=0;dz=-1;bx=cx;bz=cz;}
    const d=Math.hypot(dx,dz)||1;dx/=d;dz/=d;
    const clear=D=>{const x=bx+dx*D,z=bz+dz*D;let m=1e9;for(const p of P)m=Math.min(m,Math.hypot(p.x-x,p.z-z)-Math.max(p.w||4,p.d||4)/2);return m;};
    let D=80;while(clear(D)<120&&D<360)D+=6;
    const pvp=!!(S.adv&&S.adv.pvp),kind=pvp?'volcano':(rng(S.title+'centre')()<0.5?'spires':'volcano');   // battle arena: the erupting volcano; kid games: either
    return{model:kind,x:+(bx+dx*D).toFixed(1),y:-4.6,z:+(bz+dz*D).toFixed(1),scale:10,rot:+Math.atan2(dx,dz).toFixed(2)};}
  function buildLandmark(W,L){if(L.model==='caldera'){try{buildCalderaLandmark(W,L);LV.landSt='ok';}catch(e){LV.landSt='off: '+(e&&e.message||e);console.warn('caldera off',e);}return;}
    if(L.model==='spires'){try{buildSpireLandmark(W,L);LV.landSt='ok';}catch(e){LV.landSt='off: '+(e&&e.message||e);console.warn('spires off',e);}return;}
    LV.landSt='loading';loadGLB(LANDMARK_URL[L.model]).then(G=>{if(!G){LV.landSt='off: model did not load';try{toast('🌋 The volcano could not load ('+LV.landSt+')',4000,true);}catch(e){}return;}if(!W.parent){LV.landSt='off: level changed';return;}try{
      const inner=T.SkeletonUtils.clone(G.scene);inner.scale.setScalar(L.scale);inner.position.set(L.x,L.y,L.z);inner.rotation.y=L.rot;
      const tan=new T.Color('#a87a52'),mats=new Map(),lavaU={value:0};
      inner.traverse(o=>{if(!o.isMesh)return;o.frustumCulled=false;o.castShadow=false;o.receiveShadow=false;
        let m=mats.get(o.material);
        if(!m){const m0=o.material;m=m0.clone();const e=m.emissive,hot=e&&(e.r+e.g+e.b)>0.2;m.fog=!hot;   // rock fades into the haze, lava keeps glowing
          if(hot){m.emissiveIntensity=/gold/i.test(m0.name)?3.2:1.9;
            m.onBeforeCompile=sh=>{sh.uniforms.uLavaT=lavaU;
              sh.vertexShader='varying float vLavaY;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n  vLavaY=position.y;');
              sh.fragmentShader='uniform float uLavaT;\nvarying float vLavaY;\n'+sh.fragmentShader.replace('#include <emissivemap_fragment>',
                '#include <emissivemap_fragment>\n  totalEmissiveRadiance*=max(0.25,0.75+0.45*sin(vLavaY*3.2+uLavaT*3.6)+0.2*sin(vLavaY*9.0+uLavaT*7.0))*(1.0+0.6*step(0.93,fract(vLavaY*1.7+uLavaT*0.9)));');};}
          else if(m.color){m.color.lerp(tan,0.55);if('roughness' in m)m.roughness=1;m.flatShading=false;lavaGlow(m,L.y,0.06*L.scale*10,LV.glowT||(LV.glowT={value:0}));}   // lighter, warmer brown rock, glowing at the lava line
          mats.set(m0,m);}
        o.material=m;});
      W.add(inner);
      try{if(T.Box3){const bb=new T.Box3().setFromObject(inner),sz=bb.getSize(new T.Vector3()),ctr=bb.getCenter(new T.Vector3());shoreBand(W,[{x:ctr.x,z:ctr.z,r:Math.min(sz.x,sz.z)*0.46}]);}}catch(e){}   // glowing shoreline at its foot
      const mixer=new T.AnimationMixer(inner),clip=(G.animations||[]).find(c=>c.name==='EruptionLoop')||(G.animations||[])[0];if(clip)mixer.clipAction(clip).play();
      const c=Math.cos(L.rot),sn=Math.sin(L.rot),cx=L.x+(CRATER[0]*c+CRATER[2]*sn)*L.scale,cz=L.z+(-CRATER[0]*sn+CRATER[2]*c)*L.scale,top=L.y+CRATER[1]*L.scale;
      // the smoke column: its own puffs (not the shared effect pool), fog-free so it reads from far away
      const geo=new T.SphereGeometry(1,8,6),smoke=[];
      for(let i=0;i<34;i++){const m=new T.Mesh(geo,new T.MeshBasicMaterial({color:'#3a3436',transparent:true,depthWrite:false,fog:false}));m.frustumCulled=false;W.add(m);
        const q={m,life:12+Math.random()*4,age:0,ox:0,oz:0};q.age=Math.random()*q.life;smoke.push(q);smokeSpawn(q,L.scale,true);}
      // lava bombs: crusted chunks with glowing cores, thrown out of the crater in bursts
      const bg=new T.IcosahedronGeometry?new T.IcosahedronGeometry(1,0):GEO.sph(1,6,4),bm=mat('#ff7a1c',true),bombs=[];
      for(let i=0;i<16;i++){const b=new T.Mesh(bg,i%3?new T.MeshLambertMaterial({color:'#3a1a0c',emissive:'#ff4a10',emissiveIntensity:0.7}):bm);b.visible=false;b.frustumCulled=false;W.add(b);bombs.push({m:b,v:[0,0,0],t:0,live:false});}
      LV.land={inner,mixer,lavaU,x:cx,z:cz,top,s:L.scale,smoke,bombs,burst:1};LV.landSt='ok';
    }catch(e){LV.landSt='off: '+(e&&e.message||e);console.warn('landmark off',e);try{toast('🌋 The volcano could not load ('+LV.landSt+')',4000,true);}catch(_){}}});}
  function smokeSpawn(q,S,keepAge){if(!keepAge)q.age=0;q.ox=(Math.random()-.5)*1.2*S;q.oz=(Math.random()-.5)*1.2*S;q.spin=(Math.random()-.5)*0.6;}
  function stepLandmark(dt){const L=LV.land;if(L.kind==='caldera'){stepCaldera(dt);return;}if(L.kind==='spires'){stepSpires(dt);return;}if(LV.mists)for(const m of LV.mists){m.ph+=dt*0.15;m.sp.position.x=m.x+Math.sin(m.ph)*3;}L.mixer.update(dt);L.lavaU.value+=dt;const S=L.s;
    for(const q of L.smoke){q.age+=dt;if(q.age>=q.life)smokeSpawn(q,S);const k=q.age/q.life,m=q.m;
      // rises fast out of the crater, slows and spreads, leans with the wind
      const h=S*(0.4+9.5*(1-Math.pow(1-k,1.6))),w=S*1.6*k*k;
      m.position.set(L.x+q.ox*(0.3+k)+w,L.top+h,L.z+q.oz*(0.3+k)+w*0.35);m.scale.setScalar(S*(0.32+2.1*k));m.rotation.y+=q.spin*dt;
      const glow=Math.max(0,1-k*4);   // lit orange from below near the crater, then grey
      m.material.color.setRGB(0.2+0.5*glow+0.12*k,0.18+0.17*glow+0.1*k,0.19+0.05*glow+0.1*k);
      m.material.opacity=Math.min(1,k*8)*0.82*(1-k*k);}
    if(L.bombs){L.burst-=dt;if(L.burst<=0){L.burst=1.2+Math.random()*1.6;let k=3+Math.floor(Math.random()*4);
        for(const b of L.bombs){if(b.live||k<=0)continue;k--;b.live=true;b.t=0;b.m.visible=true;b.m.position.set(L.x,L.top,L.z);const a=Math.random()*6.28,sp=(0.6+Math.random()*1.2)*S;b.v=[Math.cos(a)*sp,(2.4+Math.random()*1.6)*S,Math.sin(a)*sp];b.m.scale.setScalar(S*(0.12+Math.random()*0.22));b.spin=[Math.random()*4,Math.random()*4];}
        for(let i=0;i<10;i++)puff(L.x,L.top+0.2*S,L.z,{add:true,v:[(Math.random()-.5)*2*S,(1.5+Math.random()*2.5)*S,(Math.random()-.5)*2*S],life:1.3,s:0.18*S,grow:1.2,c0:[1,0.85,0.35],c1:[1,0.3,0],op:0.95,g:1.2*S,drag:0.3});}   // a fountain of lava
      for(const b of L.bombs){if(!b.live)continue;b.t+=dt;b.v[1]-=2.2*S*dt;const m=b.m;m.position.x+=b.v[0]*dt;m.position.y+=b.v[1]*dt;m.position.z+=b.v[2]*dt;m.rotation.x+=b.spin[0]*dt;m.rotation.y+=b.spin[1]*dt;
        if(Math.random()<dt*8)puff(m.position.x,m.position.y,m.position.z,{v:[0,0.3*S,0],life:1.4,s:0.12*S,grow:2.5,c0:[0.3,0.25,0.25],c1:[0.15,0.13,0.14],op:0.5});
        if(m.position.y<-4){b.live=false;m.visible=false;puff(m.position.x,-3.8,m.position.z,{add:true,v:[0,0.6*S,0],life:0.8,s:0.25*S,grow:2,c0:[1,0.8,0.3],c1:[1,0.3,0],op:0.9});}}}
    if(Math.random()<dt*7)puff(L.x+(Math.random()-.5)*0.8*S,L.top+0.3*S,L.z+(Math.random()-.5)*0.8*S,{add:true,v:[(Math.random()-.5)*0.6*S,(1+Math.random())*S,(Math.random()-.5)*0.6*S],life:1.6,s:0.06*S,grow:0.8,c0:[1,0.85,0.35],c1:[1,0.25,0],g:0.6*S,drag:0.4});}
  function buildVolcanoes(W,baseY,count){LV.volc=[];const ft=flowTex(),rnd=rng(S.title+'volcanoes');
    const rockM=new T.MeshStandardMaterial({color:lin('#2a2026'),roughness:1,metalness:0,flatShading:true});
    const farM=new T.MeshStandardMaterial({color:lin('#1e1820'),roughness:1,metalness:0,flatShading:true});
    const veinM=new T.MeshBasicMaterial({map:ft,transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false,fog:false,polygonOffset:true,polygonOffsetFactor:-4});
    const n=Math.max(1,count|0),a0=rnd()*Math.PI*2;
    for(let k=0;k<n;k++){const ang=a0+k*Math.PI*2/n+(rnd()-0.5)*(Math.PI*2/n)*0.7,dist=115+rnd()*80;
      const h=26+rnd()*34,r=h*(0.75+rnd()*0.45),x=Math.cos(ang)*dist,z=Math.sin(ang)*dist,crR=0.17+rnd()*0.08;
      const g=new T.Group();g.position.set(x,baseY-2,z);g.rotation.y=rnd()*6.28;W.add(g);
      const body=new T.Mesh(jagCone(r,h,9+Math.floor(rnd()*4),rnd,crR),rockM);body.position.y=h/2;g.add(body);
      if(rnd()<0.6){const sh=h*(0.45+rnd()*0.25),sr=sh*0.8;const side=new T.Mesh(jagCone(sr,sh,8,rnd,0),rockM);side.position.set((rnd()-0.5)*r*1.2,sh/2,(rnd()-0.5)*r*1.2);g.add(side);}  // a shoulder peak
      const top=h*0.96;add(GEO.cyl(r*crR*0.95,r*crR*0.7,h*0.06,14),mat('#ff6a10',true),0,top,0,g,false);    // lava in the crater
      if(T.Sprite){const sp=new T.Sprite(new T.SpriteMaterial({map:LV.glow||(LV.glow=new T.CanvasTexture(cv(64,64,(c)=>{const q2=c.createRadialGradient(32,32,0,32,32,32);q2.addColorStop(0,'rgba(255,200,90,1)');q2.addColorStop(0.4,'rgba(255,90,20,.6)');q2.addColorStop(1,'rgba(255,40,0,0)');c.fillStyle=q2;c.fillRect(0,0,64,64);}))),blending:T.AdditiveBlending,depthWrite:false,transparent:true,fog:false}));sp.scale.set(r*1.1,r*0.8,1);sp.position.set(0,top+2,0);g.add(sp);}
      const nv=3+Math.floor(rnd()*4);for(let i=0;i<nv;i++){const v=new T.Mesh(veinRibbon(r,h,r*crR,rnd()*6.28,0.45+rnd()*0.55,0.5+rnd()*0.9,rnd),veinM);g.add(v);}
      add(GEO.cyl(r*1.02,r*1.08,1,16),mat('#ff6a10',true),0,1.6,0,g,false);                                // hot glow where it meets the lava
      LV.volc.push({x,z,top:baseY-2+top,s:r/20});}
    // dark ridges in between and behind, so it reads as a mountain range
    for(let k=0;k<n*2;k++){const ang=a0+(k+0.5)*Math.PI/n+(rnd()-0.5)*0.3,dist=175+rnd()*70,h=14+rnd()*24,r=h*(1+rnd()*0.6);
      const m=new T.Mesh(jagCone(r,h,7+Math.floor(rnd()*3),rnd,0),farM);m.position.set(Math.cos(ang)*dist,baseY-2+h/2,Math.sin(ang)*dist);m.rotation.y=rnd()*6;W.add(m);}
    // stormy red sky that fades into the far mountains
    scene.background=new T.Color('#4a1d2c');if(scene.fog){scene.fog.color.set('#5c2632');scene.fog.near=70;scene.fog.far=330;}
  }
  function stepLava(dt){LV.t+=dt;if(LV.mat)LV.mat.uniforms.time.value=LV.t;if(LV.glowT)LV.glowT.value+=dt;if(LV.shoreMs)for(const m of LV.shoreMs)m.opacity=0.78+0.22*Math.sin(LV.t*1.3+m.id);if(LV.land)stepLandmark(dt);
    if(LV.flow&&LV.flow.offset)LV.flow.offset.y+=dt*0.35;
    if(LV.volc)for(const v of LV.volc){if(Math.random()<dt*2.2)puff(v.x+(Math.random()-.5)*2*v.s,v.top+1,v.z+(Math.random()-.5)*2*v.s,{v:[0.9*v.s,3.2*v.s+Math.random(),0.4*v.s],life:4.5,s:1.8*v.s,grow:4,c0:[0.22,0.17,0.19],c1:[0.1,0.08,0.1],op:0.6});
      if(Math.random()<dt*3)puff(v.x,v.top+0.5,v.z,{v:[(Math.random()-.5)*3*v.s,(4+Math.random()*4)*v.s,(Math.random()-.5)*3*v.s],life:1.1,s:0.35*v.s,grow:1.4,c0:[1,0.75,0.2],c1:[1,0.25,0],op:0.95,add:true});}
    for(const B of LV.bubbles){B.t+=dt;const k=B.t/B.len;if(k<1){B.b.scale.setScalar(Math.max(0.01,B.r*Math.sin(k*Math.PI*0.5)));B.b.position.y=-4+B.r*0.2*k;B.ring.material.opacity=0;}
      else{const q=(B.t-B.len)/0.6;B.b.scale.setScalar(0.01);B.ring.material.opacity=Math.max(0,0.8*(1-q));B.ring.scale.setScalar(0.5+q*B.r*3);if(q>1){B.t=-Math.random()*2;}}}
    const P=LV.embers;if(P){const a=P.geometry.attributes.position,sp=P.userData.spd,c=pl.p;for(let i=0;i<a.count;i++){let y=a.getY(i)+sp[i]*dt;let x=a.getX(i)+Math.sin(LV.t*1.3+i)*dt*0.6;let z=a.getZ(i);
        if(y>c.y+20||Math.abs(x-c.x)>48||Math.abs(z-c.z)>48){x=c.x+(Math.random()-0.5)*90;z=c.z+(Math.random()-0.5)*90;y=-4;}a.setXYZ(i,x,y,z);}a.needsUpdate=true;}
    if(LV.under)LV.under.target.position.copy(pl.p),LV.under.position.set(pl.p.x,pl.p.y-30,pl.p.z);
  }
  // post effects (bloom, SSAO, heat haze, vignette and colour grade)
  const FX_BASE='https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/';
  const FX_FILES=['shaders/CopyShader.js','shaders/LuminosityHighPassShader.js','math/SimplexNoise.js','shaders/SSAOShader.js','postprocessing/EffectComposer.js','postprocessing/RenderPass.js','postprocessing/ShaderPass.js','postprocessing/UnrealBloomPass.js','postprocessing/SSAOPass.js'];
  function loadFX(){if(RS.fxLoad)return RS.fxLoad;RS.fxLoad=(async()=>{for(const f of FX_FILES){const name=f.split('/').pop().replace('.js','');if(T[name])continue;
      const ok=await new Promise(res=>{const s=document.createElement('script');s.src=FX_BASE+f;s.onload=()=>res(true);s.onerror=()=>res(false);document.head.appendChild(s);});if(!ok)return false;}return!!(T.EffectComposer&&T.UnrealBloomPass);})();return RS.fxLoad;}
  const fxMode=()=>sty()==='real'?'space':lavaFx()?'lava':null;
  const HEAT={uniforms:{tDiffuse:{value:null},time:{value:0},amt:{value:1}},
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:'uniform sampler2D tDiffuse;uniform float time;uniform float amt;varying vec2 vUv;void main(){vec2 uv=vUv;float k=amt*(1.0-smoothstep(0.15,0.75,uv.y));uv.x+=(sin(uv.y*70.0+time*4.0)*0.0018+sin(uv.y*23.0-time*2.3)*0.0012)*k;uv.y+=cos(uv.x*55.0+time*3.1)*0.0014*k;gl_FragColor=texture2D(tDiffuse,uv);}'};
  const GRADE={uniforms:{tDiffuse:{value:null},vig:{value:0.95},gam:{value:1.0/2.2},warm:{value:0.0}},
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:'uniform sampler2D tDiffuse;uniform float vig;uniform float gam;uniform float warm;varying vec2 vUv;void main(){vec3 c=texture2D(tDiffuse,vUv).rgb;c=pow(max(c,vec3(0.0)),vec3(gam));c*=mix(vec3(1.0),vec3(1.06,0.98,0.9),warm);float l=dot(c,vec3(0.299,0.587,0.114));c=mix(c,c*vec3(0.9,0.98,1.1),1.0-smoothstep(0.0,0.45,l));c=mix(c,c*vec3(1.07,1.0,0.92),smoothstep(0.55,1.0,l));c=(c-0.5)*1.14+0.5-0.025;vec2 d=vUv-0.5;c*=1.0-vig*dot(d,d)*1.15;gl_FragColor=vec4(clamp(c,0.0,1.0),1.0);}'};
  function makeFX(mode){const w=Math.max(1,root.clientWidth),h=Math.max(1,root.clientHeight);
    try{const fx={mode,composer:new T.EffectComposer(renderer)};fx.composer.setPixelRatio&&fx.composer.setPixelRatio(renderer.getPixelRatio());fx.composer.setSize(w,h);
      fx.render=new T.RenderPass(scene,camera);
      fx.ssao=mode==='space'&&T.SSAOPass?new T.SSAOPass(scene,camera,w,h):null;if(fx.ssao){fx.ssao.kernelRadius=6;fx.ssao.minDistance=0.0015;fx.ssao.maxDistance=0.04;}
      fx.bloom=mode==='lava'?new T.UnrealBloomPass(new T.Vector2(w,h),0.7,0.6,0.82):new T.UnrealBloomPass(new T.Vector2(w,h),0.85,0.55,0.78);
      fx.grade=new T.ShaderPass(GRADE);fx.grade.uniforms.gam.value=mode==='lava'?1.0:1.0/2.2;fx.grade.uniforms.warm.value=mode==='lava'?(LV.warm==null?1:LV.warm):0.0;fx.grade.uniforms.vig.value=mode==='lava'?0.75:0.95;
      fx.composer.addPass(RS.ssao&&fx.ssao?fx.ssao:fx.render);if(mode==='lava'){fx.heat=new T.ShaderPass(HEAT);fx.composer.addPass(fx.heat);}fx.composer.addPass(fx.bloom);fx.composer.addPass(fx.grade);
      return fx;}catch(e){console.warn('fx off',e);return null;}}
  function fxQuality(dt){if(!RS.fx)return;RS.frames++;RS.tAcc+=dt;if(RS.frames<90)return;const avg=RS.tAcc/RS.frames;RS.frames=0;RS.tAcc=0;
    if(avg>(COOL?0.045:0.024)){if(RS.ssao&&RS.fx.ssao){RS.ssao=false;RS.fx.composer.passes[0]=RS.fx.render;}else if(RS.bloom){RS.bloom=false;RS.fx.bloom.enabled=false;}}}
  function wantFX(){const m=fxMode();if(!m)return;loadFX().then(ok=>{if(!ok||fxMode()!==m)return;if(!RS.fx||RS.fx.mode!==m){RS.fx=makeFX(m);}if(RS.fx&&T.LinearEncoding)renderer.outputEncoding=T.LinearEncoding;});}
  function lavaOn(on){root.classList.toggle('gf-lava',on);if(LV.under)LV.under.visible=on;if(on){applyTwi();wantFX();}else{LV.bubbles=[];LV.embers=null;LV.volc=null;}}
  function realOn(on){
    root.classList.toggle('gf-real',on);document.body.classList.toggle('gf-real-on',on);
    if(T.ACESFilmicToneMapping){renderer.toneMapping=on?T.ACESFilmicToneMapping:T.NoToneMapping;renderer.toneMappingExposure=on?1.08:1;}
    if(T.sRGBEncoding)renderer.outputEncoding=on&&!RS.fx?T.sRGBEncoding:T.LinearEncoding;
    if(!on){scene.environment=null;RS.sky=null;RS.rocks=[];}
    if(on&&!RS.rim){RS.rim=new T.DirectionalLight(0x8f7bff,0.55);RS.rim.position.set(-40,10,-30);scene.add(RS.rim);}
    if(RS.rim)RS.rim.visible=on;
    const ms=on?2048:1024;if(sun.shadow.mapSize.x!==ms){sun.shadow.mapSize.set(ms,ms);if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null;}}
    sun.shadow.bias=on?-0.0004:0;if('normalBias'in sun.shadow)sun.shadow.normalBias=on?0.03:0;
    if(on)wantFX();
  }
  // ---------- Pip Comet: the 3D-modelled astronaut (models/pip-comet.glb), used for the realistic space hero ----------
  const PIP={gltf:null,load:null,ver:0,mixers:[]};
  // shared .glb loader (three r128 GLTFLoader + SkeletonUtils from the same CDN as the effects)
  const GLB=window.__gfGLB||(window.__gfGLB={libs:null,c:{},v:{}});
  function loadLibs(){if(GLB.libs)return GLB.libs;
    const js=f=>T[f.split('/').pop().replace('.js','')]?Promise.resolve(true):new Promise(res=>{const el=document.createElement('script');el.src=FX_BASE+f;el.onload=()=>res(true);el.onerror=()=>res(false);document.head.appendChild(el);});
    GLB.libs=(async()=>(await js('loaders/GLTFLoader.js'))&&(await js('utils/SkeletonUtils.js'))&&!!(T.GLTFLoader&&T.SkeletonUtils&&T.AnimationMixer))();return GLB.libs;}
  function loadGLB(url){if(GLB.c[url])return GLB.c[url];
    GLB.c[url]=(async()=>{if(!(await loadLibs()))return null;const gltf=await new Promise((res,rej)=>new T.GLTFLoader().load(url,res,undefined,rej));
      for(const c of gltf.animations)if(c.name==='Jump')c.tracks=c.tracks.filter(t=>!/\.position$/.test(t.name));
      // every copy of a model shares these shapes: never free them when a level is rebuilt (playing level 4 again
      // from the menu freed the boss and drone shapes, and their next copies were invisible on iPhone)
      try{gltf.scene.traverse(o=>{if(o.geometry)(o.geometry.userData=o.geometry.userData||{}).keep=true;});}catch(e){}GLB.v[url]=gltf;return gltf;})().catch(e=>{console.warn('model off: '+url,e);return null;});return GLB.c[url];}
  function loadPip(){if(PIP.load)return PIP.load;PIP.load=loadGLB('models/pip-comet.glb').then(G=>{if(!G)return false;PIP.gltf=G;PIP.ver++;return true;});return PIP.load;}
  // Cinder Scout (models/cinder-scout.glb): the explorer hero for Lava World. Same rig and clips as Pip
  // (Rig/Torso/Helmet/Port+StarboardArm/Leg; Idle, Run, Jump), so it is driven exactly like Pip.
  // Used whenever the floor is lava, except PvP (there every player is a Pip in their pad colour) and the
  // pixel styles (blocky / retro keep their toy hero).
  const CIN={gltf:null,load:null};
  function loadCinder(){if(CIN.load)return CIN.load;CIN.load=loadGLB('models/cinder-scout.glb').then(G=>{if(!G)return false;CIN.gltf=G;PIP.ver++;return true;});return CIN.load;}
  // His browns sit on dark lava rock, so make him pop: a gentle self-glow on every colour (still reads as
  // his own colours, just lit) and a thin warm-gold outline (a slightly inflated back-face copy of the
  // skinned mesh that moves with his skeleton).
  function cinderPop(h){const add2=[];
    h.traverse(o=>{if(!o.isMesh||o.userData.outline)return;const m=o.material;if(m&&m.emissive&&m.color){m.emissive.copy(m.color).multiplyScalar(0.55);m.emissiveIntensity=1;if(m.roughness!==undefined)m.roughness=Math.min(m.roughness,0.75);}
      if(o.isSkinnedMesh&&T.SkinnedMesh)add2.push(o);});
    for(const o of add2){try{const om=new (T.MeshLambertMaterial||T.MeshBasicMaterial)({color:new T.Color(0),emissive:lin('#ffcf6a'),side:T.BackSide,skinning:true});  // Lambert: its vertex shader always has the skinned normal
      om.onBeforeCompile=sh=>{sh.vertexShader=sh.vertexShader.replace('#include <skinning_vertex>','#include <skinning_vertex>\n#ifdef USE_SKINNING\ntransformed += normalize(objectNormal) * 0.028;\n#endif');};
      const ol=new T.SkinnedMesh(o.geometry,om);ol.userData.outline=true;ol.frustumCulled=false;ol.castShadow=false;ol.bind(o.skeleton,o.bindMatrix);o.parent.add(ol);ol.position.copy(o.position);ol.quaternion.copy(o.quaternion);ol.scale.copy(o.scale);}catch(e){console.warn('outline off',e);}}}
  const useCinder=()=>S.theme.floor==='lava'&&!(S.adv&&S.adv.pvp)&&sty()!=='blocky'&&sty()!=='retro';
  const heroKind=()=>sty()==='real'?'pip':useCinder()?'cinder':'toy';
  function rigPlayer(inner,G,g){const mixer=new T.AnimationMixer(inner);const acts={};for(const c of G.animations){const a=mixer.clipAction(c);if(c.name==='Jump'){a.setLoop(T.LoopOnce,1);a.clampWhenFinished=true;}acts[c.name]=a;}
    const P={mixer,acts,cur:null,g,last:g.position.clone(),sp:0};
    P.play=(n,fade)=>{const a=acts[n];if(!a||P.cur===n)return;const old=P.cur&&acts[P.cur];a.reset().setEffectiveWeight(1).fadeIn(fade||0.15).play();if(old)old.fadeOut(fade||0.15);P.cur=n;};
    P.play('Idle',0.01);PIP.mixers.push(P);return P;}
  // Sprocket-S4 (models/sprocket-s4.glb): the one-wheeled orange robot that replaces the minor block robots
  // in Pip's Space Adventure. Loaded once; each enemy gets its own skeleton copy and animation state.
  // Height matches the block robot it replaces (about 2.1 x size), wheel bottom on the platform.
  const SPR_URL='models/sprocket-s4.glb',SPR_ROLL=2*Math.PI*0.2827/1.04;// metres rolled per Run loop at scale 1 (one wheel turn)
  function skinSprocket(e,G){try{const g=e.g,old=g.userData.body,sc=2.1*e.size/2.02;const body=new T.Group();const inner=T.SkeletonUtils.clone(G.scene);inner.scale.setScalar(sc);body.add(inner);
      inner.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;o.frustumCulled=false;}});g.remove(old);g.add(body);g.userData.body=body;e.mdl=true;
      e.inner=inner;const P=rigPlayer(inner,G,g);P.driven=true;e.spr={P,sc,sp:0,last:e.pos.clone(),lean:0,face:g.rotation.y,jt:0,ph:0};}catch(err){console.warn('Sprocket model off',err);}}
  function stepSprocket(e,dt,to,d){const S2=e.spr,P=S2.P;if(!PIP.mixers.includes(P))PIP.mixers.push(P);
    e.g.visible=Math.hypot(camera.position.x-e.pos.x,camera.position.z-e.pos.z)<55;// detailed model: skip drawing far-away robots (iPad)
    const dx=e.pos.x-S2.last.x,dz=e.pos.z-S2.last.z;S2.last.copy(e.pos);const v=Math.hypot(dx,dz)/Math.max(dt,1e-3);S2.sp+=(Math.min(v,12)-S2.sp)*Math.min(1,dt*8);
    const want=S2.sp>0.3&&(dx||dz)?Math.atan2(dx,dz):d<20?Math.atan2(to.x,to.z):S2.face;let da=want-S2.face;da=Math.atan2(Math.sin(da),Math.cos(da));S2.face+=da*Math.min(1,dt*9);e.g.rotation.y=S2.face;
    S2.lean+=(Math.min(0.16,S2.sp*0.03)-S2.lean)*Math.min(1,dt*6);e.g.userData.body.rotation.x=S2.lean;
    if(e.hit>S2.ph+0.01){S2.jt=0.85;P.play('Jump',0.08);if(P.acts.Jump)P.acts.Jump.timeScale=1.8;}S2.ph=e.hit;S2.jt-=dt;
    if(S2.jt<=0){if(S2.sp>0.3){P.play('Run',0.15);if(P.acts.Run)P.acts.Run.timeScale=Math.min(3,Math.max(0.3,S2.sp/(SPR_ROLL*S2.sc)));}else P.play('Idle',0.25);}
    P.driven=true;}
  // Sentry X-9 model (models/sentry-x9.glb) replaces the block robot for tracking-laser bosses
  function skinSentry(e,G){try{const g=e.g,old=g.userData.body,sc=e.size*2/1.8;const body=new T.Group();const inner=T.SkeletonUtils.clone(G.scene);inner.scale.setScalar(sc);body.add(inner);
      inner.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;o.frustumCulled=false;}});g.remove(old);g.add(body);g.userData.body=body;e.mdl=true;e.eyeY=1.55*sc;e.inner=inner;e.sentryMdl=true;rigPlayer(inner,G,g);}catch(err){console.warn('Sentry model off',err);}}
  function makePip(color,G){G=G||PIP.gltf;const g=new T.Group();const inner=T.SkeletonUtils.clone(G.scene);g.add(inner);
    let acc=null;const cache=new Map();
    inner.traverse(o=>{if(!o.isMesh)return;o.castShadow=true;o.receiveShadow=true;o.frustumCulled=false;
      const m0=o.material;if(!cache.has(m0)){const m=m0.clone();if(m.color&&m.color.r>0.8&&m.color.g<0.3&&m.color.b<0.2){acc=m;m.userData.base=color;m.color.copy(lin(color));}cache.set(m0,m);}o.material=cache.get(m0);});
    let arm=null;inner.traverse(o=>{if(o.name==='StarboardArm')arm=o;});
    const gun=new T.Group();(arm||inner).add(gun);gun.position.set(0.06,-0.42,0.16);
    const gp=(geo,mm,x,y,z)=>{const o=new T.Mesh(geo,mm);o.position.set(x,y,z);o.castShadow=true;gun.add(o);return o;};
    gp(new T.BoxGeometry(0.14,0.16,0.46),new T.MeshStandardMaterial({color:lin('#2b2f38'),metalness:0.8,roughness:0.35}),0,0,0.12);
    gp(new T.CylinderGeometry(0.045,0.045,0.18,12),new T.MeshStandardMaterial({color:new T.Color(0),emissive:lin(S.blaster.color),emissiveIntensity:2.5}),0,0.01,0.42).rotation.x=Math.PI/2;
    const P=rigPlayer(inner,G,g);
    g.userData.pip=P;g.userData.mat=acc||newMat(color);return g;}
  function pipReady(){if((sty()==='real'||useCinder())&&pl&&pl.mesh&&!pl.mesh.userData.pip){const vis=pl.mesh.visible;scene.remove(pl.mesh);pl.mesh=makeHero(S.player.color);pl.mesh.visible=vis;scene.add(pl.mesh);}}
  function stepPips(dt){PIP.mixers=PIP.mixers.filter(P=>{let o=P.g;while(o.parent)o=o.parent;if(o!==scene)return false;
      if(!P.driven){const d=P.g.position.distanceTo(P.last)/Math.max(dt,1e-3);P.last.copy(P.g.position);P.sp+=(d-P.sp)*Math.min(1,dt*8);P.play(P.sp>0.8?'Run':'Idle');if(P.acts.Run)P.acts.Run.timeScale=Math.min(1.6,Math.max(0.7,P.sp/5));}
      P.driven=false;P.mixer.update(dt);return true;});}
  function makeHero(color){
    if(heroKind()==='cinder'){if(CIN.gltf){try{const h=makePip(color,CIN.gltf);h.userData.kind='cinder';cinderPop(h);return h;}catch(e){console.warn('Cinder build failed',e);}}else loadCinder().then(ok=>{if(ok)pipReady();});}
    const g=new T.Group();const m=newMat(color);m.userData.base=color;
    if(sty()==='real'){
      if(PIP.gltf){try{return makePip(color);}catch(e){console.warn('Pip build failed',e);}}else loadPip().then(ok=>{if(ok)pipReady();});
      const suit=T.MeshPhysicalMaterial?new T.MeshPhysicalMaterial({color:lin('#eef1f5'),roughness:0.32,metalness:0.05,clearcoat:0.8,clearcoatRoughness:0.18}):new T.MeshStandardMaterial({color:lin('#eef1f5'),roughness:0.3});
      const acc=new T.MeshStandardMaterial({color:lin(color),roughness:0.35,metalness:0.3});acc.userData.base=color;
      const visor=T.MeshPhysicalMaterial?new T.MeshPhysicalMaterial({color:lin('#c8962a'),metalness:1,roughness:0.06,clearcoat:1,clearcoatRoughness:0.02,envMapIntensity:2.2}):new T.MeshStandardMaterial({color:lin('#c8962a'),metalness:1,roughness:0.06});
      const body=new T.Group();g.add(body);body.position.y=0.72;
      const part=(geo,mm,x,y,z,par)=>{const o=new T.Mesh(geo,mm);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;(par||body).add(o);return o;};
      part(new T.CylinderGeometry(0.33,0.3,0.62,24),suit,0,0,0);part(new T.SphereGeometry(0.33,24,16),suit,0,0.3,0).scale.y=0.6;part(new T.SphereGeometry(0.3,24,16),suit,0,-0.3,0).scale.y=0.5;
      part(new T.BoxGeometry(0.5,0.12,0.06),acc,0,0.05,0.32);part(new T.BoxGeometry(0.16,0.12,0.04),new T.MeshStandardMaterial({color:new T.Color(0),emissive:lin('#4dd6ff'),emissiveIntensity:2.4}),0.12,0.2,0.33);
      part(new T.BoxGeometry(0.5,0.6,0.26),new T.MeshStandardMaterial({color:lin('#c9ced6'),roughness:0.45,metalness:0.4}),0,0.05,-0.42);
      part(new T.BoxGeometry(0.06,0.38,0.03),new T.MeshStandardMaterial({color:new T.Color(0),emissive:lin(color),emissiveIntensity:2.6}),0.16,0.05,-0.56);
      for(const sx of[-0.15,0.15])part(new T.CylinderGeometry(0.12,0.11,0.5,16),suit,sx,-0.62,0);
      for(const sx of[-0.15,0.15])part(new T.BoxGeometry(0.2,0.12,0.3),acc,sx,-0.9,0.04);
      for(const sx of[-0.42,0.42]){const a=part(new T.CylinderGeometry(0.1,0.09,0.5,14),suit,sx,0.0,0.02);a.rotation.z=sx>0?0.25:-0.25;}
      const head=new T.Group();head.position.y=0.66;body.add(head);
      part(new T.SphereGeometry(0.34,32,24),suit,0,0,0,head);const v=part(new T.SphereGeometry(0.28,32,24,-Math.PI*0.42,Math.PI*0.84,Math.PI*0.28,Math.PI*0.4),visor,0,0,0.075,head);v.rotation.y=0;
      part(new T.TorusGeometry(0.29,0.04,10,32),acc,0,-0.25,0,head).rotation.x=Math.PI/2;
      const gun=new T.Group();body.add(gun);gun.position.set(0.48,-0.05,0.22);
      part(new T.BoxGeometry(0.14,0.16,0.5),new T.MeshStandardMaterial({color:lin('#2b2f38'),metalness:0.8,roughness:0.35}),0,0,0,gun);
      part(new T.CylinderGeometry(0.045,0.045,0.18,12),new T.MeshStandardMaterial({color:new T.Color(0),emissive:lin(S.blaster.color),emissiveIntensity:2.5}),0,0.01,0.33,gun).rotation.x=Math.PI/2;
      g.userData.mat=acc;return g;}
    if(sty()==='blocky'){
      add(GEO.box(0.62,0.95,0.42),m,0,0.62,0,g);add(GEO.box(0.6,0.6,0.6),mat('#ffe0bd'),0,1.4,0,g);add(GEO.box(0.64,0.18,0.64),m,0,1.75,0,g);
      for(const sx of[-0.13,0.13]){add(GEO.box(0.12,0.12,0.04),mat('#ffffff'),sx,1.42,0.31,g,false);add(GEO.box(0.06,0.06,0.04),mat('#111111'),sx,1.42,0.33,g,false);}
      const gun=new T.Group();g.add(gun);gun.position.set(0.44,0.85,0.2);add(GEO.box(0.16,0.18,0.55),mat('#2b2f55'),0,0,0,gun);add(GEO.box(0.14,0.14,0.2),mat('#ffd23f'),0,0,0.32,gun);
      g.userData.mat=m;return g;}
    // cartoon rig: hips -> torso, head, shoulders -> elbows -> hands; hips -> legs -> knees -> boots
    const skin=mat('#ffe0bd'),pants=mat(mix(color,'#1d2240',0.55)),boot=mat('#3b2a22'),dark=mat('#2b2f55');
    const grp=(par,x,y,z)=>{const o=new T.Group();o.position.set(x,y,z);par.add(o);return o;};
    const hips=grp(g,0,0.72,0);
    const torso=grp(hips,0,0,0);
    add(GEO.cyl(0.3,0.33,0.46,18),m,0,0.24,0,torso);add(GEO.sph(0.33,18,12),m,0,0.04,0,torso).scale.y=0.55;add(GEO.sph(0.3,18,12),m,0,0.47,0,torso).scale.y=0.45;
    add(GEO.cyl(0.335,0.335,0.07,18),dark,0,0.04,0,torso,false);add(GEO.box(0.12,0.09,0.04),mat('#ffd23f'),0,0.04,0.33,torso,false);
    const head=grp(torso,0,0.86,0);
    add(GEO.sph(0.4,20,16),skin,0,0,0,head);
    add(GEO.sph(0.415,20,10,0,Math.PI*2,0,Math.PI/2.3),m,0,0.06,0,head);add(GEO.cyl(0.26,0.3,0.05,18),m,0,0.12,0.3,head,false).rotation.x=0.25;
    for(const sx of[-0.14,0.14]){add(GEO.sph(0.1,12,10),mat('#ffffff'),sx,0.0,0.33,head,false);add(GEO.sph(0.052,10,8),mat('#111111'),sx,0.0,0.42,head,false);add(GEO.sph(0.018,6,4),mat('#ffffff'),sx+0.02,0.025,0.465,head,false);
      const br=add(GEO.box(0.13,0.03,0.03),mat('#5a3a22'),sx,0.14,0.37,head,false);br.rotation.z=sx>0?-0.18:0.18;}
    add(GEO.sph(0.05,10,8),mat('#ffc0a0'),0,-0.07,0.4,head,false);
    const mouth=add(GEO.tor(0.08,0.022,6,12,Math.PI),mat('#7a2a2a'),0,-0.16,0.35,head,false);mouth.rotation.z=Math.PI;mouth.scale.y=0.7;
    const limb=(par,sx,sy,len,r,mm,hand)=>{const sh=grp(par,sx,sy,0);add(GEO.cyl(r,r*0.9,len,12),mm,0,-len/2,0,sh);add(GEO.sph(r,10,8),mm,0,0,0,sh);
      const el=grp(sh,0,-len,0);add(GEO.sph(r*0.95,10,8),mm,0,0,0,el);add(GEO.cyl(r*0.9,r*0.8,len*0.9,12),mm,0,-len*0.45,0,el);
      const end=grp(el,0,-len*0.9,0);if(hand)add(GEO.sph(r*1.25,12,10),skin,0,-0.02,0,end);return{sh,el,end};};
    const armL=limb(torso,-0.39,0.52,0.27,0.085,m,true),armR=limb(torso,0.39,0.52,0.27,0.085,m,true);
    const legL=limb(hips,-0.15,-0.02,0.3,0.105,pants,false),legR=limb(hips,0.15,-0.02,0.3,0.105,pants,false);
    for(const L of[legL,legR]){add(GEO.sph(0.16,12,10),boot,0,-0.06,0.06,L.end).scale.set(1,0.62,1.4);add(GEO.cyl(0.125,0.13,0.12,12),boot,0,0.04,0,L.end);}
    const gun=new T.Group();armR.end.add(gun);gun.position.set(0,-0.05,0.12);gun.rotation.x=Math.PI/2;
    add(GEO.box(0.16,0.18,0.55),dark,0,0,0.12,gun);add(GEO.cyl(0.08,0.08,0.2,10),mat(S.blaster.color||'#ffd23f'),0,0,0.44,gun).rotation.x=Math.PI/2;add(GEO.box(0.08,0.2,0.1),mat('#ffd23f'),0,-0.14,-0.02,gun);
    g.userData.rig={hips,torso,head,armL,armR,legL,legR,ph:0,sq:0,air:false};
    g.userData.mat=m;return g;
  }
  function makeCritter(type,color,size){
    const g=new T.Group();const b=new T.Group();g.add(b);const LAV=lavaFx();const c=LAV?critMat(color):mat(color);const s=size;
    const eyes=(y,z,sp,r)=>{for(const sx of[-sp,sp]){add(GEO.sph(r,10,8),mat('#ffffff'),sx,y,z,b,false);add(GEO.sph(r*0.5,8,6),mat('#111111'),sx,y,z+r*0.7,b,false);}};
    if(type==='robot'){add(GEO.box(0.9*s,0.9*s,0.7*s),c,0,0.75*s,0,b);add(GEO.box(0.7*s,0.5*s,0.6*s),c,0,1.45*s,0,b);add(GEO.cyl(0.03*s,0.03*s,0.35*s,6),mat('#333333'),0,1.85*s,0,b);add(GEO.sph(0.09*s,8,6),mat('#ff4d6d',1),0,2.05*s,0,b);
      for(const sx of[-0.15,0.15])add(GEO.box(0.16*s,0.1*s,0.05*s),mat('#7ff7ff',1),sx*s,1.5*s,0.31*s,b,false);
      for(const sx of[-0.22,0.22])add(GEO.box(0.22*s,0.3*s,0.3*s),mat('#333a66'),sx*s,0.15*s,0,b);}
    else if(type==='slime'){const o=add(GEO.sph(0.6*s,18,14),c,0,0.5*s,0,b);o.scale.y=0.8;eyes(0.65*s,0.45*s,0.18*s,0.13*s);}
    else if(type==='drone'){add(GEO.sph(0.5*s,16,12),c,0,0.5*s,0,b);const r=add(GEO.tor(0.75*s,0.07*s,8,24),mat('#ffd23f'),0,0.5*s,0,b);r.rotation.x=Math.PI/2;add(GEO.sph(0.2*s,10,8),mat('#ff4d6d',1),0,0.5*s,0.4*s,b,false);}
    else if(type==='ghost'){const m2=new T.MeshLambertMaterial({color,transparent:true,opacity:0.8});add(GEO.sph(0.55*s,16,12),m2,0,0.9*s,0,b);add(GEO.cyl(0.55*s,0.65*s,0.7*s,16,1,true),m2,0,0.45*s,0,b);eyes(1.0*s,0.45*s,0.17*s,0.12*s);}
    else{add(GEO.sph(0.65*s,16,12),c,0,0.7*s,0,b);for(const sx of[-0.3,0.3]){const h=add(GEO.cone(0.14*s,0.45*s,8),mat('#fff4d6'),sx*s,1.35*s,0,b);h.rotation.z=-sx*1.2;}eyes(0.9*s,0.5*s,0.2*s,0.14*s);add(GEO.box(0.5*s,0.08*s,0.05*s),mat('#fff4d6'),0,0.55*s,0.62*s,b,false);}
    if(LAV&&type!=='robot'&&type!=='drone'){const top=type==='slime'?0.65:type==='ghost'?1.0:0.9;const ez=type==='slime'?0.45:0.5;
      for(const sx of[-1,1]){const br=add(GEO.box(0.2*s,0.05*s,0.05*s),mat('#2a1208'),sx*0.18*s,top*s+0.2*s,ez*s+0.08*s,b,false);br.rotation.z=sx*0.38;}
      const gr=add(GEO.tor(0.14*s,0.035*s,6,14,Math.PI),mat('#3a0d06'),0,top*s-0.2*s,ez*s+0.06*s,b,false);gr.rotation.z=Math.PI;
      for(const sx of[-0.06,0.06])add(GEO.cone(0.03*s,0.07*s,4),mat('#fff4d6'),sx*s,top*s-0.22*s,ez*s+0.1*s,b,false).rotation.x=Math.PI;
      for(let i=0;i<4;i++){const a=i*1.7;add(GEO.sph(0.07*s,8,6),mat('#ffb020',true),Math.cos(a)*0.45*s,(0.45+0.25*Math.sin(a*1.3))*s,Math.sin(a)*0.45*s-0.1*s,b,false);}}
    if(LAV&&(type==='robot'||type==='drone'))add(GEO.sph(0.12*s,10,8),mat('#ff8a1f',true),0,(type==='robot'?1.05:0.5)*s,(type==='robot'?0.36:0.48)*s,b,false);
    g.userData.body=b;return g;
  }
  function label(name,color){
    const cv=document.createElement('canvas');cv.width=256;cv.height=64;const x=cv.getContext('2d');
    x.fillStyle='rgba(10,16,60,.75)';x.beginPath();if(x.roundRect)x.roundRect(4,8,248,48,24);else x.rect(4,8,248,48);x.fill();
    x.fillStyle=color;x.beginPath();x.arc(32,32,13,0,Math.PI*2);x.fill();
    const nm=String(name).slice(0,24);x.fillStyle='#fff';x.font='bold '+Math.round(Math.min(30,30*13/Math.max(13,nm.length)))+'px Nunito, sans-serif';x.textBaseline='middle';x.fillText(nm,54,33);
    const sp=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(cv),depthTest:false}));sp.scale.set(2.4,0.6,1);sp.position.y=2.3;return sp;
  }

  // ---------- state ----------
  let S=normalize(spec);
  const R=0.4,H=1.6,GROUND={static:true,kind:'normal'};
  const pl={p:new T.Vector3(),v:new T.Vector3(),ry:Math.PI,hp:5,coins:0,inv:0,ground:null,coy:0,jumpBuf:0,fireCd:0,safe:new T.Vector3(0,0.01,0),safeT:0,mesh:makeHero(S.player.color),dashT:0,dashCd:0,airDash:false,dashBuf:0,stepT:0,cp:null,airJumps:0};
  scene.add(pl.mesh);
  let solids=[],hazards=[],coins=[],enemies=[],shots=[],eshots=[],bits=[],goal=null,boss=null,decorAnim=[],cps=[],zoneObjs=[];
  let fpPitch=-0.04,vm=null,vmKick=0,vmSide=0;
  const fp=()=>S.camera==='first'&&S.kind!=='shop';
  scene.add(camera);
  let yaw=0,pitch=0.38,t=0,runT=0,mode='play',paused=false,camHold=0,killY=-25,lastHud='',edit=false,lastTick=-1,started=false;
  // ---------- third-person follow camera ("CAM rig") ----------
  // yaw/pitch are the camera's orbit angles around Pip (camera sits at target + (sin yaw, cos yaw) * arm).
  //  * Spring arm: the look-at target trails Pip a little (smooth, less bob on jumps) and the arm shortens when
  //    a platform or rock is between Pip and the camera (fast pull-in, slow push-out).
  //  * Auto-centering: while Pip runs, the camera eases round behind his facing (a damped spring on yaw, with a
  //    stronger push for ~0.8 s when he starts moving, takes off or lands). It never whips 180° when he runs
  //    toward the screen.
  //  * Free look: dragging the right side / right stick / Q-E / right mouse turns the camera and pauses the
  //    centering; it blends back in smoothly once Pip is moving and the player lets go. Double-tap the right
  //    side (or press R, or middle-click) to snap the view back behind Pip.
  //  * Steady controls: while the stick is held, "forward" stays where it was when you pressed it (plus any
  //    manual turning), so auto-centering can't make Pip run in circles; it re-syncs when you let go.
  const CAMR={moveYaw:0,held:false,gain:0,boost:0,vel:0,reset:0,manualT:9,lastYaw:0,wasMoving:false,wasGround:true,arm:9,tg:null,lastTap:0};
  const CAM_DIST=9,CAM_PITCH=0.38;
  function camReset(){CAMR.reset=0.9;CAMR.boost=1;CAMR.manualT=9;}
  function camSnap(){CAMR.tg=null;CAMR.arm=CAM_DIST;CAMR.vel=0;CAMR.gain=0;CAMR.held=false;CAMR.lastYaw=yaw;CAMR.moveYaw=yaw;}
  // segment (a -> b) against the level's boxes: fraction of the way to the first hit (1 = clear)
  function camRay(a,b){let best=1;const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,pad=0.3;
    const lx=Math.min(a.x,b.x)-pad,hx=Math.max(a.x,b.x)+pad,ly=Math.min(a.y,b.y)-pad,hy=Math.max(a.y,b.y)+pad,lz=Math.min(a.z,b.z)-pad,hz=Math.max(a.z,b.z)+pad;
    for(const q of solids){if(q.gone||q.kind==='bounce'||q.minX===undefined||q.maxX<lx||q.minX>hx||q.maxY<ly||q.minY>hy||q.maxZ<lz||q.minZ>hz)continue;
      if(q.maxX-q.minX<0.8&&q.maxZ-q.minZ<0.8)continue;   // thin posts / poles don't pull the camera in
      let t0=0,t1=best,ok=true;
      for(const[o,d,mn,mx]of[[a.x,dx,q.minX-pad,q.maxX+pad],[a.y,dy,q.minY-pad,q.maxY+pad],[a.z,dz,q.minZ-pad,q.maxZ+pad]]){
        if(Math.abs(d)<1e-6){if(o<mn||o>mx){ok=false;break;}continue;}
        let u=(mn-o)/d,v=(mx-o)/d;if(u>v){const w=u;u=v;v=w;}t0=Math.max(t0,u);t1=Math.min(t1,v);if(t0>t1){ok=false;break;}}
      if(ok&&t0>0.02&&t0<best)best=t0;}
    return best;}
  // auto-centering (called once per play step with how hard Pip is being pushed)
  // snap-back speed: quicker everywhere, quickest in battle arenas (CAM_SNAP.pvp)
  const CAM_SNAP={adv:{f:2.4,idle:0.35,hold:0.6},pvp:{f:2.4,idle:0.35,hold:0.6}};
  function camAuto(dt,push,head){CAMR.manualT+=dt;const SN=PVP.on?CAM_SNAP.pvp:CAM_SNAP.adv,F=SN.f;
    const hs=Math.hypot(pl.v.x,pl.v.z),moving=push>0.15&&hs>1.2,ground=!!pl.ground,manual=!!inp.cam||!!PAD.rx||!!inp.keys.q||!!inp.keys.e;
    if(moving&&!CAMR.wasMoving)CAMR.boost=1;                       // starting to move
    if(ground!==CAMR.wasGround&&(moving||!ground))CAMR.boost=Math.max(CAMR.boost,0.8);  // take off / land
    CAMR.wasMoving=moving;CAMR.wasGround=ground;CAMR.boost=Math.max(0,CAMR.boost-dt*1.25);CAMR.reset=Math.max(0,CAMR.reset-dt);
    // standing still for over 1 s: swing round behind Pip, whichever way he faces (not during the scenic lift ride)
    // (if the player looked around themselves while standing, keep their view until they move again)
    if(push>0.15||hs>1.2)CAMR.looked=false;else if(manual||camHold>0){if(!CAMR.looked&&CAMR.idleT>1){CAMR.gain=0;CAMR.vel=0;}CAMR.looked=true;}
    CAMR.idleT=(push>0.15||hs>1.2||CAMR.looked||(ADV.on&&ADV.lifting))?0:(CAMR.idleT||0)+dt;const idle=CAMR.idleT>SN.idle;
    if(CAMR.wasIdle&&!idle&&push>0.15&&CAMR.reset<=0){CAMR.gain=0;CAMR.vel=0;}   // starting to move ends the idle swing at once (no spin when you then run at the screen)
    CAMR.wasIdle=idle;
    const want=CAMR.reset>0||idle?1:(manual||camHold>0)?0:moving?(CAMR.manualT>0.35/F?1:0):0;
    CAMR.gain+=(want-CAMR.gain)*Math.min(1,dt*(want>CAMR.gain?2.2*F:8));     // ease in slowly, let go fast
    const target=pl.ry+Math.PI,diff=Math.atan2(Math.sin(target-yaw),Math.cos(target-yaw));
    // running at the screen: judged by where the stick points (Pip may still be turning), so no spin round
    const hd=head==null?diff:Math.atan2(Math.sin(head+Math.PI-yaw),Math.cos(head+Math.PI-yaw));
    const towardCam=(Math.abs(diff)>2.45||Math.abs(hd)>2.45)&&CAMR.reset<=0&&!idle;                     // running at the screen: don't spin round
    const k=(1.6*F+3.2*CAMR.boost+(CAMR.reset>0?4:0))*CAMR.gain*(towardCam?0:1);
    const vm=(idle?2.4:3.6)*F,wantVel=Math.max(-vm,Math.min(vm,diff*k));
    CAMR.vel+=(wantVel-CAMR.vel)*Math.min(1,dt*(idle?3*F:9*F));yaw+=CAMR.vel*dt;
    if(CAMR.gain>0.5&&!manual)pitch+=(CAM_PITCH-pitch)*Math.min(1,dt*(CAMR.reset>0?4:1.2));}
  const ghosts=new Map();
  const evLast={},evOnce=new Set();

  // ---------- events -> sounds ----------
  function emit(evt){
    const cfg=S.sounds[evt]||{sound:EV[evt]?EV[evt].def:'none',repeat:'always',wobble:evt==='step'||evt==='coin',volume:QUIET[evt]||0.8};
    if(cfg.repeat==='once'){if(evOnce.has(evt))return;evOnce.add(evt);}
    else if(cfg.repeat==='half'){if(evLast[evt]!=null&&t-evLast[evt]<0.5)return;}
    evLast[evt]=t;
    Audio.play(cfg.sound,cfg.volume,cfg.wobble?0.9+Math.random()*0.2:1);
    if(hooks.onEvent)try{hooks.onEvent(evt);}catch(e){}
  }
  function unlock(){const fresh=!Audio.ready();if(Audio.unlock()){if(!started&&!paused){started=true;Audio.startMusic(S.music);buildZones();if(fresh||runT<1)emit('start');}}}

  // ---------- world ----------
  function look(){
    const th=S.theme,s=sty();let sky=th.sky;
    const L={day:[1,0.85,'#ffffff'],sunset:[0.75,0.8,'#ffb27a'],night:[0.5,0.45,'#9fb4ff']}[th.light];
    let fogN=50,fogF=170,hi=L[0],si=L[1];
    if(s==='neon'){sky=mix(th.sky,'#0a0620',0.85);fogN=30;fogF=140;hi=0.45;si=0.35;}
    else if(s==='retro'){sky=muted(mix(th.sky,'#c4c9cc',0.45));fogN=14;fogF=80;hi=L[0]*1.15;si=L[1]*0.55;}
    if(s==='real'){scene.background=new T.Color('#02030a');scene.fog=null;hemi.color.set('#7f95ff');hemi.groundColor.set('#140a24');hemi.intensity=0.22;sun.intensity=3.4;sun.color.set('#fff0dc');}
    else{hemi.color.set('#ffffff');scene.background=new T.Color(sky);scene.fog=new T.Fog(sky,fogN,fogF);}
    if(s!=='real'){hemi.intensity=hi;hemi.groundColor.set(s==='neon'?'#1a0f40':th.ground);sun.intensity=si;sun.color.set(L[2]);}
    realOn(s==='real');lavaOn(lavaFx());
    renderer.shadowMap.enabled=s==='cartoon'||s==='blocky'||s==='real';
    const pr=s==='retro'?0.42:COOL?Math.min(window.devicePixelRatio||1,1.25):(s==='real'||lavaFx())?Math.min(window.devicePixelRatio||1,1.5):Math.min(window.devicePixelRatio||1,2);renderer.setPixelRatio(pr);if(RS.fx&&RS.fx.composer.setPixelRatio)RS.fx.composer.setPixelRatio(pr);
    if(root.clientWidth&&root.clientHeight)renderer.setSize(root.clientWidth,root.clientHeight,false);
    canvas.style.imageRendering=s==='retro'||s==='blocky'?'pixelated':'';
    root.classList.toggle('gf-style-retro',s==='retro');root.classList.toggle('gf-style-neon',s==='neon');
    recolor(pl.mesh.userData.mat,S.player.color);
  }
  function solidFrom(p,col){
    const g=new T.Group();world.add(g);const kind=p.kind||'normal';
    const top=new T.Color(col).lerp(new T.Color('#ffffff'),0.3),topHex='#'+top.getHexString();
    if(sty()==='real'){const M=platMat(col),Mt=platMat(col,true),L=ledMat(col);
      if(kind==='crumble'){const hw=p.w/2,hd=p.d/2;for(const sx of[-1,1])for(const sz of[-1,1]){add(GEO.box(hw-0.1,p.h,hd-0.1),M,sx*hw/2,-p.h/2,sz*hd/2,g);add(GEO.box(hw-0.06,0.14,hd-0.06),Mt,sx*hw/2,-0.06,sz*hd/2,g);}}
      else{add(GEO.box(p.w,p.h,p.d),M,0,-p.h/2,0,g);add(GEO.box(p.w+0.04,0.14,p.d+0.04),Mt,0,-0.06,0,g);}
      const y=-0.24;add(GEO.box(p.w-0.3,0.07,0.05),L,0,y,p.d/2+0.03,g,false);add(GEO.box(p.w-0.3,0.07,0.05),L,0,y,-p.d/2-0.03,g,false);
      add(GEO.box(0.05,0.07,p.d-0.3),L,p.w/2+0.03,y,0,g,false);add(GEO.box(0.05,0.07,p.d-0.3),L,-p.w/2-0.03,y,0,g,false);}
    else if(lavaFx()&&T.BufferGeometry){const sd=p.x+','+p.z;
      if(kind==='crumble'){const hw=p.w/2,hd=p.d/2;for(const sx of[-1,1])for(const sz of[-1,1]){const o=ledgeMesh(hw-0.1,hd-0.1,1.3,sd+sx+sz,col,p.x+sx*hw/2,p.y,p.z+sz*hd/2);o.position.set(sx*hw/2,0,sz*hd/2);g.add(o);}}
      else{const o=ledgeMesh(p.w,p.d,p.move?1.8:Math.min(6.5,p.y+5.2),sd,col,p.x,p.y,p.z);g.add(o);}LV.ledges=(LV.ledges||0)+1;}
    else if(lavaFx()){const M=rockMat(col),Mt=rockMat(col,true);
      if(kind==='crumble'){const hw=p.w/2,hd=p.d/2;for(const sx of[-1,1])for(const sz of[-1,1]){add(GEO.box(hw-0.1,p.h,hd-0.1),M,sx*hw/2,-p.h/2,sz*hd/2,g);add(GEO.box(hw-0.06,0.18,hd-0.06),Mt,sx*hw/2,-0.08,sz*hd/2,g);}}
      else{add(GEO.box(p.w,p.h,p.d),M,0,-p.h/2,0,g);add(GEO.box(p.w+0.06,0.18,p.d+0.06),Mt,0,-0.08,0,g);
        const rr=rng('chunk'+p.x+p.z);for(let i=0;i<3;i++){const ch=add(GEO.dod(0.35+rr()*0.35,0),M,(rr()-0.5)*p.w*0.9,-p.h-0.15,(rr()-0.5)*p.d*0.9,g);ch.rotation.set(rr()*3,rr()*3,rr()*3);}}}
    else if(kind==='crumble'){const hw=p.w/2,hd=p.d/2;for(const sx of[-1,1])for(const sz of[-1,1]){add(GEO.box(hw-0.1,p.h,hd-0.1),mat(col),sx*hw/2,-p.h/2,sz*hd/2,g);add(GEO.box(hw-0.06,0.14,hd-0.06),mat(topHex),sx*hw/2,-0.06,sz*hd/2,g);}}
    else{add(GEO.box(p.w,p.h,p.d),mat(col),0,-p.h/2,0,g);add(GEO.box(p.w+0.04,0.14,p.d+0.04),mat(topHex),0,-0.06,0,g);}
    let pad=null;if(kind==='bounce'){pad=add(GEO.cyl(Math.min(p.w,p.d)*0.38,Math.min(p.w,p.d)*0.42,0.16,24),mat('#ff5fa2',true),0,0.07,0,g,false);}
    const s={src:p,w:p.w,h:p.h,d:p.d,base:new T.Vector3(p.x,p.y,p.z),move:p.move,g,pad,kind,dx:0,dy:0,dz:0,static:!p.move,crumbleT:-1,gone:false,back:0,minX:0,maxX:0,minY:0,maxY:0,minZ:0,maxZ:0};
    setSolid(s,p.x,p.y,p.z);solids.push(s);return s;
  }
  function setSolid(s,x,y,z){s.g.position.set(x,y,z);s.minX=x-s.w/2;s.maxX=x+s.w/2;s.minZ=z-s.d/2;s.maxZ=z+s.d/2;s.maxY=y;s.minY=y-s.h;}
  function clearZones(){for(const z of zoneObjs){if(z.amb)z.amb.stop();}zoneObjs=[];}
  function buildZones(){
    for(const z of zoneObjs){if(z.amb)z.amb.stop();if(z.g)world.remove(z.g);}zoneObjs=[];
    for(const z of S.zones){const g=new T.Group();g.position.set(z.x,z.y+0.06,z.z);g.visible=edit;world.add(g);const col=AMB_COL[z.sound]||'#ffffff';
      const ringM=new T.MeshBasicMaterial({color:col,transparent:true,opacity:0.55,side:T.DoubleSide,depthWrite:false});
      const ring=new T.Mesh(new T.RingGeometry(z.r-0.18,z.r,64),ringM);ring.rotation.x=-Math.PI/2;g.add(ring);
      const pulseM=new T.MeshBasicMaterial({color:col,transparent:true,opacity:0.5,side:T.DoubleSide,depthWrite:false});
      const pulse=new T.Mesh(new T.RingGeometry(0.85,1,48),pulseM);pulse.rotation.x=-Math.PI/2;g.add(pulse);
      add(GEO.sph(0.35,16,12),mat(col,true),0,1.2,0,g,false);
      zoneObjs.push({z,g,pulse,pulseM,amb:Audio.ready()?Audio.ambient(z.sound):null,lvl:0});}
  }
  function build(){
    root.classList.toggle('gf-adv',!!S.adv);
    clearZones();
    scene.remove(world);world.traverse(o=>{if(o.isMesh&&!o.geometry.userData.keep)o.geometry.dispose();});
    world=new T.Group();scene.add(world);
    solids=[];hazards=[];coins=[];enemies=[];shots=[];eshots=[];bits=[];goal=null;boss=null;decorAnim=[];cps=[];zoneObjs=[];
    shop.on=false;root.classList.remove('gf-mode-shop');q('.gf-shop').innerHTML='';
    look();const th=S.theme;const rnd=rng(S.title);
    const groundM=(c,glow)=>{const s=sty();if(s!=='blocky'&&s!=='retro')return mat(c,glow);const t=tex(s).clone();t.needsUpdate=true;t.repeat.set(s==='blocky'?160:60,s==='blocky'?160:60);const m=newMat(c,glow);m.map=t;return m;};
    const grid=y=>{if(sty()==='neon'&&T.GridHelper){const gh=new T.GridHelper(500,125,'#ff2fd6','#22e3ff');gh.position.y=y;world.add(gh);}};
    LV.land=null;LV.landSt=null;   // the giant volcano belongs to the level being replaced
    if(th.floor==='grass'){const g=add(new T.PlaneGeometry(500,500),groundM(th.ground),0,-0.02,0,world);g.rotation.x=-Math.PI/2;g.castShadow=false;killY=-25;grid(0.01);}
    else if(th.floor==='lava'&&lavaFx()&&T.ShaderMaterial){const g=add(new T.PlaneGeometry(500,500),lavaMaterial(),0,-4,0,world,false);g.rotation.x=-Math.PI/2;killY=-3.2;try{buildLava(-4);}catch(e){console.warn('lava extras off',e);}}
    else if(th.floor==='lava'||th.floor==='water'){const g=add(new T.PlaneGeometry(500,500),groundM(th.floor==='lava'?'#ff5a1f':'#2f8fff',th.floor==='lava'),0,-4,0,world,false);g.rotation.x=-Math.PI/2;g.receiveShadow=true;killY=-3.2;grid(-3.98);}
    else{killY=-25;grid(-12);}
    if(S.kind!=='shop'){solidFrom({x:0,y:0,z:0,w:6,d:6,h:1,move:null,kind:'normal'},'#f4f1e8');
    for(const p of S.platforms)solidFrom(p,p.color);}
    let kind=th.decor;if(th.floor==='void'&&kind!=='none')kind=kind==='crystals'?'crystals':'clouds';
    const baseY=th.floor==='grass'?0:-4;
    if(sty()==='real'){buildSpace(baseY);kind='none';}
    if(kind==='city'){const night=th.light==='night',cols=['#8a8f99','#a39b8e','#6f7c8a','#b5a48c','#7d8590','#9c8f84','#c26b5a','#5f7fa3'];
      const near=(x,z,m)=>Math.hypot(x,z)<m+8||S.platforms.some(p=>Math.abs(p.x-x)<p.w/2+m&&Math.abs(p.z-z)<p.d/2+m);
      for(let i=0,n=0;i<140&&n<44;i++){const a=rnd()*Math.PI*2,r=30+rnd()*95,x=Math.cos(a)*r,z=Math.sin(a)*r,w=6+rnd()*8,d=6+rnd()*8;if(near(x,z,Math.max(w,d)/2+4))continue;n++;
        const h=8+rnd()*(r>70?34:20);const g=new T.Group();g.position.set(x,baseY,z);world.add(g);
        add(GEO.box(w,h,d),mat(cols[Math.floor(rnd()*cols.length)]),0,h/2,0,g);
        const wc=night?'#ffe27a':'#cfe3f5';for(let y=2.6,k=0;y<h-1&&k<8;y+=3.4,k++)add(GEO.box(w+0.08,0.9,d+0.08),mat(wc,night),0,y,0,g,false);
        add(GEO.box(w*0.35,1.4,d*0.35),mat('#565c66'),w*0.15,h+0.7,-d*0.1,g);}
      kind='none';}
    for(let i=0;i<46&&kind!=='none';i++){
      const a=rnd()*Math.PI*2,r=80+rnd()*50,x=Math.cos(a)*r,z=Math.sin(a)*r,sc=1+rnd()*2;
      const g=new T.Group();g.position.set(x,baseY,z);g.scale.setScalar(sc);world.add(g);
      if(kind==='trees'){add(GEO.cyl(0.3,0.4,2,8),mat('#8a5a2b'),0,1,0,g);add(GEO.cone(1.6,3.6,10),mat(rnd()<.5?'#2e9e4f':'#3cc25e'),0,3.6,0,g);}
      else if(kind==='rocks')add(GEO.dod(1.4,0),mat(rnd()<.5?'#8a8fa8':'#a7a0b8'),0,0.8,0,g);
      else if(kind==='crystals'){const o=add(GEO.oct(1.3,0),mat(['#7ff7ff','#c58cff','#ff8fe1'][i%3],1),0,1.6+(th.floor==='void'?rnd()*20:0),0,g);o.scale.y=2;decorAnim.push(o);}
      else if(kind==='candy'){add(GEO.cyl(0.12,0.12,3,8),mat('#ffffff'),0,1.5,0,g);add(GEO.sph(1.1,14,10),mat(['#ff6fae','#7fd6ff','#ffe066','#9dff8a'][i%4]),0,3.4,0,g);}
      else{g.position.y=12+rnd()*25;for(let k=0;k<3;k++)add(GEO.sph(1.4+rnd(),12,10),mat('#ffffff'),k*1.6-1.6,rnd()*0.6,rnd()*0.8,g,false);decorAnim.push(g);}
    }
    if(S.kind==='shop'){buildShop(baseY);makeVM();if(started){buildZones();Audio.startMusic(S.music);}else buildZones();restartPlayer(false);return;}
    for(const h of S.hazards){
      if(h.type==='lava'){const o=add(GEO.box(h.w,0.16,h.d),mat('#ff6a1a',true),h.x,h.y+0.06,h.z,world,false);o.receiveShadow=true;hazards.push({...h,o});}
      else if(h.type==='spikes'){const g=new T.Group();g.position.set(h.x,h.y,h.z);world.add(g);const nx=Math.max(1,Math.round(h.w/0.8)),nz=Math.max(1,Math.round(h.d/0.8));
        for(let i=0;i<nx&&i<20;i++)for(let k=0;k<nz&&k<20;k++)add(GEO.cone(0.28,0.7,6),mat('#d9dde8'),-h.w/2+(i+0.5)*h.w/nx,0.35,-h.d/2+(k+0.5)*h.d/nz,g);hazards.push({...h,o:g});}
      else{const g=new T.Group();g.position.set(h.x,h.y,h.z);world.add(g);add(GEO.cyl(0.25,0.3,1.2,10),mat('#555b80'),0,0.6,0,g);
        const bar=add(GEO.box(h.w,0.4,0.4),mat('#ff4d6d'),0,0.95,0,g);hazards.push({...h,o:g,bar});}
    }
    for(const c of S.coins){const o=add(GEO.tor(0.34,0.11,8,18),mat('#ffd23f',true),c[0],c[1],c[2],world,false);coins.push({o,got:false});}
    for(const c of S.checkpoints){const g=new T.Group();g.position.set(c[0],c[1],c[2]);world.add(g);add(GEO.cyl(0.07,0.07,2.6,8),mat('#ffffff'),0,1.3,0,g);
      const fm=newMat('#47d16a');const f=add(GEO.box(1,0.6,0.06),fm,0.52,2.25,0,g);add(GEO.cyl(0.8,0.9,0.14,20),mat('#47d16a'),0,0.07,0,g);cps.push({pos:new T.Vector3(c[0],c[1]+0.01,c[2]),got:false,fm,f});}
    const mk=(e,isBoss)=>{const g=makeCritter(e.type,e.color,e.size);world.add(g);const fly=e.type==='drone'||e.type==='ghost';
      const home=new T.Vector3(e.x,e.y+(fly?1.4:0),e.z);let area=null;
      for(const s of solids)if(Math.abs(s.maxY-e.y)<0.6&&e.x>=s.minX&&e.x<=s.maxX&&e.z>=s.minZ&&e.z<=s.maxZ&&s.static){area=s;break;}
      const o={...e,g,home,pos:home.clone(),max:e.hp,alive:true,isBoss,fly,area,r:0.6*e.size+0.15,cd:1+Math.random()*2,ph:Math.random()*6,hit:0};g.position.copy(home);
      if(isBoss){const lb=label(e.name||'Boss','#ff4d6d');lb.position.y=2.4*e.size;g.add(lb);}
      return o;};
    for(const e of S.enemies)enemies.push(mk(e,false));
    if(S.boss){boss=mk(S.boss,true);enemies.push(boss);}
    if(S.win==='goal'){const g=new T.Group();g.position.set(S.goal.x,S.goal.y,S.goal.z);world.add(g);
      add(GEO.cyl(0.09,0.09,4,8),mat('#ffffff'),0,2,0,g);const f=add(GEO.box(1.5,0.9,0.08),mat('#ff4d6d'),0.78,3.45,0,g);
      add(GEO.cyl(1.1,1.3,0.25,20),mat('#ffd23f',true),0,0.12,0,g);goal={g,f};}
    buildAdv();pvpInit();
    makeVM();
    if(started){buildZones();Audio.startMusic(S.music);}else buildZones();
    restartPlayer(false);
  }
  function makeVM(){
    if(vm){camera.remove(vm);vm=null;}
    vm=new T.Group();camera.add(vm);const B=S.blaster,retro=sty()==='retro';
    const one=x=>{const g=new T.Group();g.position.set(x,-0.34,-0.78);g.rotation.y=x>0?0.06:-0.06;vm.add(g);
      add(GEO.box(0.15,0.17,0.62),mat(retro?'#b9bec4':'#2b2f55'),0,0,0,g,false);
      add(GEO.cyl(0.055,0.055,0.26,10),mat(retro?'#8d9399':B.color,!retro&&B.kind==='laser'),0,0.02,-0.42,g,false).rotation.x=Math.PI/2;
      add(GEO.box(0.11,0.24,0.13),mat(retro?'#5c6b7a':'#ffd23f'),0,-0.17,0.16,g,false);return g;};
    vm.userData.parts=retro?[one(-0.34),one(0.34)]:[one(0.32)];vm.visible=false;
    root.classList.toggle('gf-fp',fp());
  }

  // ================= Shop Rush: make what customers order before the timer runs out =================
  const shop={on:false};
  function buildShop(baseY){
    const SH=S.shop;root.classList.add('gf-mode-shop');
    const floor=add(GEO.box(16,0.2,12),mat(sty()==='neon'?'#3a2a6a':'#e9dcc4'),0,-0.1,-1,world);
    const counter=add(GEO.box(9,1.1,1.3),mat(SH.counter),0,0.55,0.4,world);
    add(GEO.box(9.3,0.14,1.5),mat('#ffffff'),0,1.15,0.4,world);
    for(let i=0;i<7;i++)add(GEO.box(1.32,0.22,1.6),mat(i%2?'#ffffff':SH.counter),-3.96+i*1.32,3.65,-0.6,world);
    for(const x of[-4.4,4.4])add(GEO.box(0.2,3.6,0.2),mat('#ffffff'),x,1.8,-0.6,world);
    const sign=label(SH.place,SH.counter);sign.scale.set(5,1.25,1);sign.position.set(0,4.35,-0.6);world.add(sign);
    const cup=new T.Group();cup.position.set(2.6,1.22,0.55);world.add(cup);
    add(GEO.cyl(0.32,0.25,0.75,14),new T.MeshLambertMaterial({color:'#ffffff',transparent:true,opacity:0.55}),0,0.38,0,cup,false);
    const fillM=new T.MeshLambertMaterial({color:'#ffffff'});const fill=add(GEO.cyl(0.29,0.23,0.7,14),fillM,0,0.36,0,cup,false);fill.scale.y=0.01;
    SH.ingredients.forEach((g,i)=>{const n=SH.ingredients.length,x=-3.8+i*(5.4/Math.max(1,n-1));add(GEO.box(0.55,0.3,0.5),mat(g.color),x,1.32,0.75,world,false);});
    Object.assign(shop,{on:true,cup,fill,fillM,list:[],mixed:false,mixT:0,score:0,served:0,missed:0,cust:null,next:0.6,tick:-1});
    pl.mesh.visible=false;
    shopUI();
  }
  function shopUI(){
    const SH=S.shop,el=q('.gf-shop');el.innerHTML='';
    const order=document.createElement('div');order.className='gf-order';order.innerHTML='<b></b><div class="chips"></div><div class="pat"><i></i></div>';
    const cupbox=document.createElement('div');cupbox.className='gf-cupline';
    const ings=document.createElement('div');ings.className='gf-ings';
    SH.ingredients.forEach((g,i)=>{const b=document.createElement('button');b.type='button';b.className='gf-ing';b.innerHTML='<i></i><span></span>';b.querySelector('i').style.background=g.color;b.querySelector('span').textContent=g.name;
      b.addEventListener('pointerdown',e=>{e.preventDefault();unlock();addIng(i);});ings.appendChild(b);});
    const acts=document.createElement('div');acts.className='gf-acts';
    const mk=(cls,txt,fn)=>{const b=document.createElement('button');b.type='button';b.className='gf-act '+cls;b.textContent=txt;b.addEventListener('pointerdown',e=>{e.preventDefault();unlock();fn();});acts.appendChild(b);return b;};
    mk('dump','Dump',dumpCup);mk('mix',SH.verb,mixCup);mk('serve','Serve',serveCup);
    el.append(order,cupbox,ings,acts);paintShop();
  }
  const chip=(g,small)=>{const c=document.createElement('span');c.className='chip'+(small?' sm':'');const d=document.createElement('i');d.style.background=g.color;c.append(d,document.createTextNode(g.name));return c;};
  function paintShop(){
    const SH=S.shop,el=q('.gf-shop');if(!el.firstChild)return;const c=shop.cust;
    const o=el.querySelector('.gf-order');o.classList.toggle('on',!!(c&&c.state==='wait'));
    if(c){o.querySelector('b').textContent=c.name+' wants a '+SH.item+':';const ch=o.querySelector('.chips');if(ch.dataset.k!==c.key){ch.dataset.k=c.key;ch.textContent='';c.order.forEach(i=>ch.appendChild(chip(SH.ingredients[i])));}}
    const cl=el.querySelector('.gf-cupline');const k=shop.list.join(',')+'|'+shop.mixed;if(cl.dataset.k!==k){cl.dataset.k=k;cl.textContent='';
      const h=document.createElement('span');h.className='lbl';h.textContent=shop.list.length?(shop.mixed?'Ready to serve:':'In the cup:'):'Tap the ingredients';cl.appendChild(h);shop.list.forEach(i=>cl.appendChild(chip(SH.ingredients[i],true)));}
    el.querySelector('.mix').classList.toggle('glow',shop.list.length>0&&!shop.mixed);el.querySelector('.serve').classList.toggle('glow',shop.mixed);
  }
  function cupColor(){const SH=S.shop;if(!shop.list.length)return'#ffffff';let r=0,g=0,b=0;for(const i of shop.list){const x=rgb(SH.ingredients[i].color);r+=x[0];g+=x[1];b+=x[2];}const n=shop.list.length;return toHex([r/n,g/n,b/n]);}
  function addIng(i){if(mode!=='play'||!shop.on||shop.mixT>0)return;if(shop.list.length>=5){toast('The cup is full!');return;}shop.list.push(i);shop.mixed=false;Audio.play('blip',0.6,0.8+i*0.08);
    shop.fillM.color.set(cupColor());shop.fill.scale.y=Math.max(0.01,shop.list.length/5);paintShop();}
  function dumpCup(){if(!shop.on||mode!=='play')return;if(shop.list.length)Audio.play('splash',0.5,1.2);shop.list=[];shop.mixed=false;shop.fill.scale.y=0.01;paintShop();}
  function mixCup(){if(!shop.on||mode!=='play'||shop.mixT>0)return;if(!shop.list.length){toast('Add ingredients first!');return;}if(shop.mixed)return;shop.mixT=0.8;Audio.play('whoosh',0.8,0.7);Audio.play('zap',0.3,0.5);}
  function serveCup(){if(!shop.on||mode!=='play'||shop.mixT>0)return;const c=shop.cust;
    if(!shop.list.length){toast('The cup is empty!');return;}if(!shop.mixed){toast(S.shop.verb+' it first!');return;}
    if(!c||c.state!=='wait'){toast('Wait for a customer!');return;}
    const a=shop.list.slice().sort().join(','),b=c.order.slice().sort().join(',');
    if(a===b){const tip=Math.round(10*Math.max(0,c.pat)/c.max);const pts=10+tip;shop.score+=pts;shop.served++;pl.coins=shop.score;emit('coin');toast('+'+pts+(tip>=6?' Speedy tip!':' Yum!'),1100);
      burst(c.g.position.x,2.2,c.g.position.z,18,null);leave(c,true);if(shop.score>=S.shop.goal)setTimeout(()=>end(true),600);}
    else{Audio.play('buzzer',0.7,1);toast('Oops, wrong order!',1300);leave(c,false);}
    shop.list=[];shop.mixed=false;shop.fill.scale.y=0.01;paintShop();}
  const NAMES=['Max','Ava','Leo','Mia','Sam','Zoe','Kai','Ivy','Ben','Lily','Jay','Ruby','Finn','Nora','Theo','Emma'];
  function spawnCust(){const SH=S.shop,n=SH.ingredients.length;const len=Math.min(n,2+(shop.score>=SH.goal*0.35?1:0)+(shop.score>=SH.goal*0.7?1:0));
    const pool=[...Array(n).keys()];const order=[];while(order.length<len){order.push(pool.splice(Math.floor(Math.random()*pool.length),1)[0]);}
    const col=confetti[Math.floor(Math.random()*5)];const g=makeHero(col);g.position.set(-11,0,-1.9);g.rotation.y=Math.PI/2;world.add(g);
    const max=Math.max(9,22-shop.served*0.7);
    shop.cust={g,order,state:'in',pat:max,max,name:NAMES[Math.floor(Math.random()*NAMES.length)],key:String(Math.random())};paintShop();}
  function leave(c,happy){c.state='out';c.happy=happy;if(!happy)c.g.userData.mat.color.set('#7a7f99');paintShop();}
  function stepShop(dt){
    const SH=S.shop;if(!shop.on)return;
    if(mode==='play'){runT+=dt;
      const left=SH.time-runT;if(left<=10&&left>0){const sec=Math.ceil(left);if(sec!==lastTick){lastTick=sec;emit('timerlow');}}if(left<=0){end(false,'Time\'s up!');}}
    if(shop.mixT>0){shop.mixT-=dt;shop.cup.rotation.z=Math.sin(t*60)*0.06;shop.cup.position.y=1.22+Math.abs(Math.sin(t*40))*0.04;if(shop.mixT<=0){shop.mixed=true;shop.cup.rotation.z=0;shop.cup.position.y=1.22;Audio.play('ding',0.6,1.2);paintShop();}}
    const c=shop.cust;
    if(!c){shop.next-=dt;if(shop.next<=0&&mode==='play'){spawnCust();Audio.play('chime',0.4,1);}}
    else{const g=c.g;
      if(c.state==='in'){g.position.x=Math.min(0,g.position.x+dt*7);g.position.y=Math.abs(Math.sin(t*12))*0.12;if(g.position.x>=0){c.state='wait';g.rotation.y=0;g.position.y=0;paintShop();}}
      else if(c.state==='wait'){if(mode==='play')c.pat-=dt;g.position.y=Math.abs(Math.sin(t*3))*0.05;
        if(c.pat<=0){Audio.play('buzzer',0.4,0.8);toast(c.name+' got tired of waiting',1400);shop.missed++;leave(c,false);}}
      else{g.rotation.y=Math.PI/2;g.position.x+=dt*(c.happy?9:6);g.position.y=c.happy?Math.abs(Math.sin(t*14))*0.35:0;
        if(g.position.x>12){world.remove(g);shop.cust=null;shop.next=0.5;}}}
    const pi=q('.gf-order .pat i');if(pi&&c)pi.style.width=Math.max(0,100*c.pat/c.max)+'%';
    for(let i=bits.length-1;i>=0;i--){const b=bits[i];b.life-=dt;b.v.y-=18*dt;b.o.position.addScaledVector(b.v,dt);if(b.life<=0){world.remove(b.o);bits.splice(i,1);}}
    for(const o of decorAnim)o.rotation.y+=dt*0.2;
    camera.position.set(0,2.75,4.6);camera.lookAt(0,1.55,-2.4);
    if(vm)vm.visible=false;pl.mesh.visible=false;
    hud();
  }
  function resetShop(){if(!shop.on)return;if(shop.cust){world.remove(shop.cust.g);shop.cust=null;}Object.assign(shop,{list:[],mixed:false,mixT:0,score:0,served:0,missed:0,next:0.6});pl.coins=0;shop.fill.scale.y=0.01;paintShop();}
  // ================= Adventure mechanics (Pip's Space Adventure) =================
  // rocket goal, falling/drifting debris, laser gates, low gravity, gravity wells, asteroid lanes,
  // shifting / collapsing / shrinking platforms, patrols, the Sentry's tracking laser and the Dread-Eye.
  const ADV={on:false};
  const glowM=(c,op,add)=>new T.MeshBasicMaterial({color:sty()==='real'?lin(c):new T.Color(c),transparent:true,opacity:op,depthWrite:false,blending:add===false?T.NormalBlending:T.AdditiveBlending,fog:false});
  const v3=(x,y,z)=>new T.Vector3(x,y,z);
  function segDist(p,a,b){const abx=b.x-a.x,aby=b.y-a.y,abz=b.z-a.z;const l2=abx*abx+aby*aby+abz*abz||1;let k=((p.x-a.x)*abx+(p.y-a.y)*aby+(p.z-a.z)*abz)/l2;k=Math.max(0,Math.min(1,k));
    const dx=p.x-(a.x+abx*k),dy=p.y-(a.y+aby*k),dz=p.z-(a.z+abz*k);return Math.sqrt(dx*dx+dy*dy+dz*dz);}
  const bodyPts=()=>[v3(pl.p.x,pl.p.y+0.35,pl.p.z),v3(pl.p.x,pl.p.y+0.85,pl.p.z),v3(pl.p.x,pl.p.y+1.35,pl.p.z)];
  const bodyNear=(a,b,r)=>bodyPts().some(p=>segDist(p,a,b)<r);
  function topAt(x,z,yMax){let best=null;for(const s of solids){if(s.gone||s.kind==='rock')continue;if(x>s.minX&&x<s.maxX&&z>s.minZ&&z<s.maxZ&&s.maxY<=yMax+0.5&&(best===null||s.maxY>best))best=s.maxY;}return best;}
  // beam = yaw group > pitch group > glowing cylinder along local +X (length 1, scaled)
  function beamObj(col,r){const yawG=new T.Group(),pit=new T.Group();yawG.add(pit);
    const core=new T.Mesh(new T.CylinderGeometry(r,r,1,8),glowM('#ffffff',0.95));core.rotation.z=Math.PI/2;pit.add(core);
    const halo=new T.Mesh(new T.CylinderGeometry(r*2.6,r*2.6,1,10),glowM(col,0.55));halo.rotation.z=Math.PI/2;pit.add(halo);
    world.add(yawG);return{g:yawG,pit,core,halo,set(a,b){const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,l=Math.max(0.01,Math.hypot(dx,dy,dz));yawG.position.set(a.x,a.y,a.z);yawG.rotation.y=Math.atan2(-dz,dx);pit.rotation.z=Math.atan2(dy,Math.hypot(dx,dz));
      for(const m of[core,halo]){m.scale.y=l;m.position.x=l/2;}},width(k){core.scale.x=core.scale.z=k;halo.scale.x=halo.scale.z=k;}};}
  function rockMesh(size,seed,parent){const s=sty();let o;
    if(s==='real'){if(!RS.advRockM){RS.advRockM=new T.MeshStandardMaterial({color:lin('#8a837a'),map:rtex('rock'),bumpMap:rtex('rockB'),bumpScale:0.6,roughness:0.97,metalness:0.04,envMapIntensity:0.35});RS.advRockG=[0,1,2,3].map(k=>rockGeo(k));}o=new T.Mesh(RS.advRockG[((Math.round(seed)%4)+4)%4],RS.advRockM);o.castShadow=true;o.receiveShadow=true;(parent||world).add(o);}
    else o=add(GEO.dod(1,0),mat('#9a8f86'),0,0,0,parent||world);
    const j=rng('rk'+seed+size);o.scale.set(size*(0.85+j()*0.35),size*(0.7+j()*0.3),size*(0.85+j()*0.35));o.rotation.set(j()*6,j()*6,j()*6);return o;}

  // lightning helpers for the Tesla coil gates
  const ARC_S=7,ARC_V=ARC_S*12+3*12;
  // ================= Tesla fence VFX (ported from Tesla-Fence.js) =================
  // Branching arcs between the two pylons of each laser gate, plus a crackling corona on each top orb.
  // Same midpoint-displacement paths (64 segments), camera-facing ribbon shader (white-hot core,
  // lavender glow, violet halo) and corona shader as the supplied module. Changes for the game/iPad:
  // every ribbon of one fence lives in ONE buffer (1 draw call for all arcs + 1 per corona), paths are
  // only rebuilt when their ~13 Hz shape "epoch" changes, and the main arcs are clamped to the hurt zone.
  // Purely visual: gate timing and damage stay in the laser code.
  function tfLightning(a,b,seed,amp,levels,maxOff){let st=(seed|0)||1;const rnd=()=>{st^=st<<13;st^=st>>>17;st^=st<<5;return(st>>>0)/4294967296;};
    const d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],L=Math.hypot(d[0],d[1],d[2]),N=(1<<levels)+1;
    if(L<1e-8){const o=[];for(let i=0;i<N;i++)o.push([a[0],a[1],a[2]]);return o;}
    const ax=[d[0]/L,d[1]/L,d[2]/L],h=Math.abs(ax[1])<0.9?[0,1,0]:[1,0,0];const cr=(p,q)=>[p[1]*q[2]-p[2]*q[1],p[2]*q[0]-p[0]*q[2],p[0]*q[1]-p[1]*q[0]];
    let n=cr(ax,h);const nl=Math.hypot(n[0],n[1],n[2]);n=[n[0]/nl,n[1]/nl,n[2]/nl];const bn=cr(ax,n);
    let pts=[[a[0],a[1],a[2]],[b[0],b[1],b[2]]],disp=L*amp;
    for(let dep=0;dep<levels;dep++){const out=[pts[0]];for(let i=0;i<pts.length-1;i++){const p=pts[i],q=pts[i+1],u=(rnd()*2-1)*disp,v=(rnd()*2-1)*disp;
        out.push([(p[0]+q[0])/2+n[0]*u+bn[0]*v,(p[1]+q[1])/2+n[1]*u+bn[1]*v,(p[2]+q[2])/2+n[2]*u+bn[2]*v],q);}pts=out;disp*=0.54;}
    // keep the arc inside a tube around the straight line (the gate's hurt zone)
    if(maxOff>0)for(const p of pts){const w=[p[0]-a[0],p[1]-a[1],p[2]-a[2]],s=w[0]*ax[0]+w[1]*ax[1]+w[2]*ax[2],o=[w[0]-ax[0]*s,w[1]-ax[1]*s,w[2]-ax[2]*s],ol=Math.hypot(o[0],o[1],o[2]);
      if(ol>maxOff){const k=maxOff/ol;p[0]=a[0]+ax[0]*s+o[0]*k;p[1]=a[1]+ax[1]*s+o[1]*k;p[2]=a[2]+ax[2]*s+o[2]*k;}}
    return pts;}
  const TF_VS=`attribute vec3 previous;attribute vec3 next;attribute float side;attribute float progress;attribute vec3 rib;attribute float strength;
    varying float vSide;varying float vProgress;varying float vStrength;varying float vPhase;
    void main(){vec4 c=modelViewMatrix*vec4(position,1.0);vec4 p=modelViewMatrix*vec4(previous,1.0);vec4 n=modelViewMatrix*vec4(next,1.0);
      vec2 d=n.xy-p.xy;float m=length(d);vec2 perp=m>0.00001?vec2(-d.y,d.x)/m:vec2(1.0,0.0);
      float tip=mix(1.0,max(0.08,1.0-progress),rib.y);c.xy+=perp*side*rib.x*tip*step(0.001,strength);
      gl_Position=projectionMatrix*c;vSide=side;vProgress=progress;vStrength=strength;vPhase=rib.z;}`;
  const TF_FS=`uniform float time;varying float vSide;varying float vProgress;varying float vStrength;varying float vPhase;
    void main(){float s=abs(vSide);float core=exp(-pow(s*12.0,2.0));float inner=exp(-pow(s*4.0,2.0));float halo=exp(-pow(s*1.8,2.0));
      float surge=0.80+0.20*sin(vProgress*24.0-time*27.0+vPhase);
      vec3 col=vec3(0.34,0.045,1.0)*halo*0.65+vec3(0.66,0.31,1.0)*inner+vec3(1.0,0.96,1.0)*core*1.45;
      gl_FragColor=vec4(col*surge,(1.0-smoothstep(0.80,1.0,s))*vStrength);}`;
  const TF_CVS=`varying vec2 uvPosition;uniform float size;void main(){uvPosition=uv;vec4 c=modelViewMatrix*vec4(0.0,0.0,0.0,1.0);c.xy+=position.xy*size;gl_Position=projectionMatrix*c;}`;
  const TF_CFS=`varying vec2 uvPosition;uniform float time;uniform float charge;uniform float phase;
    void main(){vec2 p=(uvPosition-0.5)*2.0;float r=length(p);float a=atan(p.y,p.x);float fl=0.86+0.08*sin(time*19.0+phase)+0.06*sin(time*31.0-phase);
      float core=exp(-r*r*95.0);float halo=exp(-r*r*6.5);float cor=exp(-pow((r-0.24)*11.0,2.0))*(0.55+0.45*sin(a*17.0+time*9.0+phase));
      vec3 col=vec3(0.30,0.035,1.0)*(halo*0.5+cor*0.25)+vec3(0.76,0.45,1.0)*exp(-r*r*27.0)+vec3(1.0,0.96,1.0)*core*1.7;
      gl_FragColor=vec4(col*1.7,(1.0-smoothstep(0.75,1.0,r))*fl*charge);}`;
  let TF_PLANE=null;
  // spans/terminals are [x,y,z] in the parent's local space (the gate group), so a moving gate carries them along
  function teslaFence(o){const parent=o.parent,seed=o.seed||31415,width=o.width||0.065,amp=o.amplitude==null?0.075:o.amplitude,forks=Math.max(0,Math.min(8,o.forks==null?3:o.forks)),hz=o.jitterHz||13,cs=o.coronaSize||0.55,maxOff=o.maxOff||0;
    const group=new T.Group();group.name='TeslaFenceVFX';parent.add(group);let time=0,dead=false,dirty=true;
    const ribs=[];let N=0;const rib=(count,w,phase,taper)=>{const r={off:N,count,w,phase,taper,s:0};N+=count;ribs.push(r);return r;};
    const SP=o.spans.map((s,i)=>({a:s.a,b:s.b,on:s.active!==false,epoch:null,pts:null,main:rib(65,width,i,0),sec:rib(65,width*0.45,i+4,0),br:Array.from({length:forks},(_,j)=>rib(17,width*0.46,i+j,1)),brE:[]}));
    const TM=o.terminals.map((c,i)=>({c,charge:1,epoch:null,sp:Array.from({length:4},(_,j)=>rib(17,width*0.3,i+j,1))}));
    const V=N*2,buf=k=>new Float32Array(V*k);const A={position:buf(3),previous:buf(3),next:buf(3),side:buf(1),progress:buf(1),rib:buf(3),strength:buf(1)};
    const idx=[];for(const r of ribs)for(let i=0;i<r.count;i++){const v=(r.off+i)*2;A.side[v]=-1;A.side[v+1]=1;A.progress[v]=A.progress[v+1]=i/(r.count-1);
      for(const q of[v,v+1]){A.rib[q*3]=r.w;A.rib[q*3+1]=r.taper;A.rib[q*3+2]=r.phase;}if(i<r.count-1)idx.push(v,v+1,v+2,v+1,v+3,v+2);}
    const geo=new T.BufferGeometry();for(const[k,a]of Object.entries(A)){const at=new T.BufferAttribute(a,k==='side'||k==='progress'||k==='strength'?1:3);if(at.setUsage&&(k==='position'||k==='previous'||k==='next'||k==='strength'))at.setUsage(T.DynamicDrawUsage);geo.setAttribute(k,at);}
    geo.setIndex(V>65535?new T.BufferAttribute(new Uint32Array(idx),1):new T.BufferAttribute(new Uint16Array(idx),1));
    const mat=new T.ShaderMaterial({vertexShader:TF_VS,fragmentShader:TF_FS,uniforms:{time:{value:0}},transparent:true,depthWrite:false,depthTest:true,blending:T.AdditiveBlending,side:T.DoubleSide,toneMapped:false});
    const mesh=new T.Mesh(geo,mat);mesh.frustumCulled=false;group.add(mesh);
    if(!TF_PLANE)TF_PLANE=new T.PlaneGeometry(1,1);
    for(const[i,tm]of TM.entries()){const m=new T.ShaderMaterial({vertexShader:TF_CVS,fragmentShader:TF_CFS,uniforms:{time:{value:0},charge:{value:1},phase:{value:i*2.7},size:{value:cs}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});
      tm.mesh=new T.Mesh(TF_PLANE,m);tm.mesh.frustumCulled=false;tm.mesh.position.set(tm.c[0],tm.c[1],tm.c[2]);group.add(tm.mesh);}
    function write(r,pts){for(let i=0;i<pts.length&&i<r.count;i++){const v=(r.off+i)*6,p=pts[i],q=pts[Math.max(0,i-1)],n=pts[Math.min(pts.length-1,i+1)];
        A.position.set(p,v);A.position.set(p,v+3);A.previous.set(q,v);A.previous.set(q,v+3);A.next.set(n,v);A.next.set(n,v+3);}dirty=true;}
    function update(dt){if(dead)return;time+=dt;
      SP.forEach((s,i)=>{const L=Math.hypot(s.b[0]-s.a[0],s.b[1]-s.a[1],s.b[2]-s.a[2]);
        if(!s.on||L<1e-6){s.main.s=s.sec.s=0;for(const r of s.br)r.s=0;return;}
        const clock=time*hz*(1+i*0.037)+i*0.39,ep=Math.floor(clock),id=seed+i*1327+ep*7919;
        if(ep!==s.epoch){s.epoch=ep;s.pts=tfLightning(s.a,s.b,id,amp,6,maxOff);write(s.main,s.pts);write(s.sec,tfLightning(s.a,s.b,id+47,amp*0.8,6,maxOff*1.4));}
        const br=0.62+0.30*Math.abs(Math.sin(time*21+i*2.6));s.main.s=br;s.sec.s=0.24+0.22*Math.max(0,Math.sin(time*17+i));
        s.br.forEach((r,j)=>{const bc=clock*1.31+j*0.43,be=Math.floor(bc),life=bc-be;
          if(s.brE[j]!==be+':'+ep){s.brE[j]=be+':'+ep;const org=s.pts[12+((j*13+ep*7)%42+42)%42],ang=(id%941)*0.017+j*2.4+be*0.9,reach=Math.min(0.55,L*(0.09+0.035*(j%3)));
            write(r,tfLightning(org,[org[0]+reach*Math.cos(ang),org[1]+reach*Math.sin(ang),org[2]+reach*Math.sin(ang*1.7)*0.6],id+j*101+be,0.16,4,0));}
          // decorative forks are dimmer than the main arc
          r.s=life<0.7?br*(1-life/0.7)*0.5:0;});});
      TM.forEach((tm,i)=>{tm.mesh.visible=tm.charge>0.001;tm.mesh.material.uniforms.time.value=time;tm.mesh.material.uniforms.charge.value=tm.charge;
        const ep=Math.floor(time*hz*0.8+i*0.73);if(ep!==tm.epoch){tm.epoch=ep;tm.sp.forEach((r,j)=>{const ang=ep*1.39+j*2.399+i,reach=cs*(0.27+0.14*Math.sin(ep+j)**2);
            write(r,tfLightning(tm.c,[tm.c[0]+reach*Math.cos(ang),tm.c[1]+reach*Math.sin(ang),tm.c[2]+reach*Math.sin(ang*1.7)],seed+ep*367+j*97+i,0.18,4,0));});}
        tm.sp.forEach((r,j)=>{r.s=tm.charge*(0.35+0.3*Math.max(0,Math.sin(time*29+j)));});});
      for(const r of ribs){const s=r.s;for(let i=0;i<r.count*2;i++)A.strength[r.off*2+i]=s;}
      geo.attributes.strength.needsUpdate=true;if(dirty){geo.attributes.position.needsUpdate=geo.attributes.previous.needsUpdate=geo.attributes.next.needsUpdate=true;dirty=false;}
      mat.uniforms.time.value=time;}
    function setSpanActive(i,on){if(SP[i])SP[i].on=!!on;}
    function setTerminalCharge(i,c){if(TM[i]&&isFinite(c))TM[i].charge=Math.max(0,Math.min(1,c));}
    function dispose(){if(dead)return;dead=true;if(group.parent)group.parent.remove(group);const D=x=>{if(x&&x.dispose)x.dispose();};D(geo);D(mat);for(const tm of TM)D(tm.mesh.material);}
    // for tests: current main-arc points of span i (local space), its brightness, and terminal charges
    function info(){return{spans:SP.map(s=>({on:s.on,s:+s.main.s.toFixed(3),a:s.a,b:s.b,pts:s.pts&&s.on?[s.pts[0],s.pts[16],s.pts[32],s.pts[48],s.pts[64]]:null,maxOff:s.pts?Math.max(...s.pts.map(p=>Math.hypot(p[1]-s.a[1],p[2]-s.a[2]))):0,fork:+Math.max(0,...s.br.map(r=>r.s)).toFixed(3)})),charge:TM.map(t=>+t.charge.toFixed(3)),verts:V};}
    update(0);return{group,update,setSpanActive,setTerminalCharge,dispose,info};}
  // ================= OrbDrone (models/orb-drone.glb) =================
  // The 1950s tin drone replaces the old ball-and-ring "drone" enemy (same placement, hover, hit points,
  // collider and damage). Ported from OrbDrone.mjs to the engine's conventions:
  //  - amber lamp while idle; on attack the lamp turns red and the head plays ChargeWobble (0.5 s warning)
  //  - aim locks at 0.32 s, then three 95 ms blue-white pulses 140 ms apart from the centre of the eye
  //  - each pulse stops at the first platform or Pip; the whole burst can cost at most 1 heart (old shot = 1 heart)
  //  - faint blue static crawls on the three antenna rings every 1.6-4 s
  //  - on defeat: warm flash, smoke puff, caps / antenna / two panels fly off, bounce on platforms, fall through gaps
  // All bolts / static of every drone go into one shared additive ribbon (1 draw call).
  const ORB_K=1.5;// tin drone drawn 1.5x the old orb
  const ORB_URL='models/orb-drone.glb',ORB_T={warn:0.5,lock:0.32,gap:0.14,life:0.095,rec:1.15,range:15};
  const ORB={fx:null,dead:[],puffGeo:null};
  function orbFx(){if(!ORB.fx||ORB.fx.m.parent!==world){ORB.fx=mkRibbon(2400);ORB.dead=[];}return ORB.fx;}
  function skinOrb(e,G){try{const g=e.g,old=g.userData.body,s=(e.size*ORB_K);const body=new T.Group(),pivot=new T.Group();pivot.position.y=0.5*s;body.add(pivot);
      const inner=T.SkeletonUtils.clone(G.scene);inner.scale.setScalar(s);pivot.add(inner);// shell diameter is ~1 unit = old orb body (antenna not counted)
      const N=n=>inner.getObjectByName(n);const head=N('HeadPivot'),eye=N('EyeSocket'),lamp=[N('Lamp'),N('InnerLamp')].filter(Boolean),parts=['CapL','CapR','Antenna','Panel1','Panel3'].map(N);
      if(!head||!eye||parts.some(p=>!p))throw Error('OrbDrone.glb nodes missing');
      inner.traverse(o=>{if(o.isMesh){o.castShadow=/^Panel|InnerShell/.test(o.name);o.receiveShadow=false;o.frustumCulled=false;}});// only the shell casts a shadow (iPad)
      for(const p of lamp)p.material=p.material.clone();const idle=lamp.map(p=>[p.material.color.clone(),p.material.emissive.clone()]);
      const mixer=new T.AnimationMixer(inner),clip=(G.animations||[]).find(a=>a.name==='ChargeWobble');const wob=clip?mixer.clipAction(clip):null;if(wob){wob.setLoop(T.LoopOnce,1);wob.clampWhenFinished=false;}
      g.remove(old);g.add(body);g.userData.body=body;e.mdl=true;e.r=0.6*e.size*ORB_K+0.15;
      const tip=N('Tip');let tipGlow=null,tipMat=null;if(tip){if(tip.material){tip.material=tip.material.clone();tipMat=tip.material;}tipGlow=add(GEO.sph(1,12,8),glowM('#ff2a1a',0),0,0,0,tip,false);tipGlow.scale.setScalar(1.9);tipGlow.visible=false;}
      e.orb={heat:0,tipGlow,tipMat,inner,pivot,head,eye,lamp,idle,parts,mixer,wob,ant:N('Antenna'),tip,phase:'idle',time:0,shots:0,lock:null,dmg:false,stat:1+Math.random()*2,bolts:[],clock:0,pitch:0};orbFx();
    }catch(err){console.warn('OrbDrone model off',err);}}
  function orbTint(O,warn){O.lamp.forEach((p,i)=>{if(warn){p.material.color.setHex(0xff1709);p.material.emissive.setHex(0xff1604);}else{p.material.color.copy(O.idle[i][0]);p.material.emissive.copy(O.idle[i][1]);}});}
  const orbW=(o,v)=>o.getWorldPosition(v||v3());
  const orbChest=()=>mode==='play'&&pl.hp>0?v3(pl.p.x,pl.p.y+1.0,pl.p.z):null;
  // first thing on the segment a->b: a platform/wall, or Pip's body (capsule r 0.42 from feet+0.25 to feet+1.35)
  function orbTrace(a,b){const d=v3(b.x-a.x,b.y-a.y,b.z-a.z),L=d.length(),n=Math.ceil(L/0.08),p=v3(),f0=v3(pl.p.x,pl.p.y+0.25,pl.p.z),f1=v3(pl.p.x,pl.p.y+1.35,pl.p.z);
    for(let i=1;i<=n;i++){p.set(a.x+d.x*i/n,a.y+d.y*i/n,a.z+d.z*i/n);if(segDist(p,f0,f1)<0.42)return{point:p.clone(),player:true};if(inSolid(p))return{point:p.clone(),player:false};}return null;}
  function orbWindUp(e){const O=e.orb;if(!O||!e.alive||O.phase!=='idle'||!orbChest())return false;O.lock=null;O.phase='charge';O.time=0;O.shots=0;O.dmg=false;orbTint(O,true);if(O.wob){O.wob.reset();O.wob.play();}Audio.play('charge',0.35,1.6);return true;}
  function orbZap(e){const O=e.orb;if(!O.lock)return;e.g.updateMatrixWorld(true);const a=orbW(O.eye),dir=v3(O.lock.x-a.x,O.lock.y-a.y,O.lock.z-a.z).normalize();
    const end=v3(O.lock.x+dir.x*4,O.lock.y+dir.y*4,O.lock.z+dir.z*4),hit=orbTrace(a,end),imp=hit?hit.point:end,pc=hit&&hit.player;
    const to=()=>pc?(orbChest()||imp):imp;O.bolts.push({to,w:0.044*(e.size*ORB_K),c:[0.4,0.73,1],k:1,life:ORB_T.life,age:0},{to,w:0.022*(e.size*ORB_K),c:[1,1,1],k:1.2,life:ORB_T.life*0.9,age:0});
    Audio.play('teslazap',0.45,1.5);burst(imp.x,imp.y,imp.z,pc?7:4,pc?'#bfe4ff':'#66baff');
    if(pc&&!O.dmg){O.dmg=true;const dx=pl.p.x-e.pos.x,dz=pl.p.z-e.pos.z,l=Math.hypot(dx,dz)||1;hurt(1,false,{x:dx/l,z:dz/l});}}
  function stepOrb(e,dt,d){const O=e.orb,R=orbFx();
    // face Pip: yaw on the enemy group (as before), gentle pitch on the shell so the round eye looks at him
    if(d<20){const c=orbChest();if(c){const want=Math.max(-0.45,Math.min(0.45,Math.atan2(e.g.position.y+0.5*(e.size*ORB_K)-c.y,Math.max(1,d))));O.pitch+=(want-O.pitch)*Math.min(1,dt*6);O.pivot.rotation.x=O.pitch;}}
    e.g.visible=Math.hypot(camera.position.x-e.pos.x,camera.position.z-e.pos.z)<55;
    let rem=Math.min(Math.max(dt,0),0.25);while(rem>0){const h=Math.min(rem,1/60);rem-=h;O.clock+=h;O.mixer.update(h);O.time+=h;O.stat-=h;
      if(O.phase==='charge'&&O.time>=ORB_T.lock&&!O.lock){const c=orbChest();O.lock=c?c.clone():null;}
      if(O.phase==='charge'&&O.time>=ORB_T.warn){O.phase='burst';O.time=0;}
      if(O.phase==='burst'&&O.time>=O.shots*ORB_T.gap){orbZap(e);O.shots++;if(O.shots===3){O.phase='recover';O.time=0;orbTint(O,false);}}
      if(O.phase==='recover'&&O.time>=ORB_T.rec)O.phase='idle';
      if(O.stat<=0&&O.phase==='idle'){O.stat=1.6+Math.random()*2.4;O.statT=0.1;O.statSeed=Math.random()*1e9;}}
    {const want=O.phase==='charge'?Math.min(1,O.time/ORB_T.warn):O.phase==='burst'?1:O.phase==='recover'?Math.max(0,1-O.time/ORB_T.rec):0;O.heat=O.phase==='recover'?want:O.heat+(want-O.heat)*Math.min(1,dt*12);
      if(O.tipGlow){O.tipGlow.visible=O.heat>0.02;O.tipGlow.material.opacity=0.85*O.heat;O.tipGlow.scale.setScalar(1.5+0.9*O.heat+(O.phase==='burst'?0.3*Math.sin(O.clock*60):0));}
      if(O.tipMat&&O.tipMat.emissive){O.tipMat.emissive.setRGB?O.tipMat.emissive.setRGB(O.heat,0.08*O.heat,0.03*O.heat):O.tipMat.emissive.setHex(O.heat>0.5?0xff1709:0);if('emissiveIntensity'in O.tipMat)O.tipMat.emissiveIntensity=1+2*O.heat;}}
    if(!e.g.visible)return;e.g.updateMatrixWorld(true);
    // lightning ring around the drone (horizontal, at the shell's middle): it marks the shock zone
    {const cx=e.g.position.x,cy=e.g.position.y+0.5*(e.size*ORB_K),cz=e.g.position.z,rr=e.r+0.2,n=30,sp=O.clock*2.2,r=rng('ring'+e.home.x+e.home.z+Math.floor(t*24)),hot=O.shock>0?2.6:(0.75+0.25*Math.sin(O.clock*23));let p0=null,f=null;
      for(let i=0;i<=n;i++){const an=sp+i/n*6.2832,j=i===n?0:(r()-0.5)*0.12*(e.size*ORB_K),q=v3(cx+Math.cos(an)*(rr+j),cy+Math.sin(an*3+O.clock*5)*0.05*(e.size*ORB_K)+(i===n?0:(r()-0.5)*0.08*(e.size*ORB_K)),cz+Math.sin(an)*(rr+j));
        if(i===n)q.copy(f);if(!f)f=q;if(p0){R.seg(p0,q,0.02*(e.size*ORB_K),[0.85,0.93,1],[0.6,0.8,1],0.3*hot,0.3*hot);R.seg(p0,q,0.06*(e.size*ORB_K),[0.3,0.5,1],[0.45,0.3,1],0.1*hot,0.1*hot);}p0=q;}
      if(r()<0.2){const an=r()*6.28,q0=v3(cx+Math.cos(an)*rr,cy,cz+Math.sin(an)*rr),q1=v3(cx+Math.cos(an+0.25)*(rr+0.25*(e.size*ORB_K)),cy+(r()-0.5)*0.3*(e.size*ORB_K),cz+Math.sin(an+0.25)*(rr+0.25*(e.size*ORB_K)));R.seg(q0,q1,0.018*(e.size*ORB_K),[0.85,0.93,1],[0.5,0.7,1],0.35,0.15);}
      if(O.shock>0)O.shock-=dt;}
    // live bolts follow the moving eye; jitter re-rolled every frame
    const a=orbW(O.eye);for(let i=O.bolts.length-1;i>=0;i--){const B=O.bolts[i];B.age+=dt;if(B.age>=B.life){O.bolts.splice(i,1);continue;}const b=B.to(),k=B.k*(1-B.age/B.life*0.5);
      let p=a;for(let j=1;j<=8;j++){const u=j/8,q=j<8?v3(a.x+(b.x-a.x)*u+(Math.random()-0.5)*2*B.w,a.y+(b.y-a.y)*u+(Math.random()-0.5)*2*B.w,a.z+(b.z-a.z)*u+(Math.random()-0.5)*2*B.w):b;R.seg(p,q,B.w*0.5,B.c,B.c,k,k);p=q;}}
    // antenna static: short arcs on each ring, then ring -> tip
    if(O.statT>0&&O.ant){O.statT-=dt;const r=rng('st'+O.statSeed+Math.floor(t*30)),pt=(rad,y,an)=>O.ant.localToWorld(v3(rad*Math.cos(an),y,rad*Math.sin(an))),w=0.012*(e.size*ORB_K),c=[0.46,0.78,1];
      for(const[y,rad]of[[0.14,0.17],[0.265,0.121],[0.38,0.078]]){const a0=r()*6.28;let p=pt(rad,y,a0);for(let s=1;s<=4;s++){const q=pt(rad,y,a0+1.6*s/4);q.y+=(r()-0.5)*0.03*(e.size*ORB_K);R.seg(p,q,w,c,c,0.55,0.55);p=q;}}
      const tp=O.tip?orbW(O.tip):pt(0,0.56,0);R.seg(pt(0.078,0.38,O.clock*3),tp,w*1.4,c,[0.7,0.9,1],0.6,0.7);}}
  // defeat: cancel the attack at once, flash + smoke, throw five parts (copies; the drone itself is just hidden)
  function orbDestroy(e){const O=e.orb;if(!O)return;O.phase='dead';O.bolts=[];O.lock=null;O.statT=0;if(O.mixer)O.mixer.stopAllAction();orbTint(O,false);
    e.g.updateMatrixWorld(true);const u=(e.size*ORB_K),c=orbW(O.head);
    for(const p of O.parts){const piece=p.clone(true),pos=orbW(p);piece.position.copy(pos);if(p.getWorldQuaternion)p.getWorldQuaternion(piece.quaternion);if(p.getWorldScale)p.getWorldScale(piece.scale);world.add(piece);
      ORB.dead.push({o:piece,pos,v:v3((Math.random()-0.5)*3.4,1.4+Math.random()*1.4,(Math.random()-0.5)*3.4).multiplyScalar(u*1.6),w:v3((Math.random()-0.5)*10,(Math.random()-0.5)*10,(Math.random()-0.5)*10),r:0.07*u,life:2.1,age:0,g:7*u*1.6});}
    if(!ORB.puffGeo){ORB.puffGeo=new T.IcosahedronGeometry(1,1);ORB.puffGeo.userData.keep=true;}
    for(let i=0;i<12;i++){const smoke=i>=4,m=new T.MeshBasicMaterial({color:smoke?0x7c7881:0xffb53a,transparent:true,depthWrite:false}),o=new T.Mesh(ORB.puffGeo,m);o.position.copy(c);const rad=(0.08+Math.random()*0.13)*u*1.4;o.scale.setScalar(rad);world.add(o);
      ORB.dead.push({o,puff:true,smoke,rad,pos:c.clone(),v:v3((Math.random()-0.5)*1.7,0.45+Math.random()*1.15,(Math.random()-0.5)*1.7).multiplyScalar(u),life:smoke?0.4+Math.random()*0.32:0.09+Math.random()*0.1,age:0});}}
  function stepOrbDead(dt){for(let i=ORB.dead.length-1;i>=0;i--){const f=ORB.dead[i];f.age+=dt;if(f.age>=f.life){world.remove(f.o);if(f.puff&&f.o.material.dispose)f.o.material.dispose();ORB.dead.splice(i,1);continue;}const k=f.age/f.life;
      if(f.puff){f.pos.addScaledVector(f.v,dt);f.o.position.copy(f.pos);f.o.scale.setScalar(f.rad*(1+k*1.8));f.o.material.opacity=(f.smoke?0.45:1)*(1-k);continue;}
      const prev=f.pos.y;f.v.y-=f.g*dt;f.pos.addScaledVector(f.v,dt);const fl=topAt(f.pos.x,f.pos.z,prev);
      if(fl!==null&&prev>=fl+f.r-0.001&&f.pos.y<=fl+f.r&&f.v.y<0){f.pos.y=fl+f.r;f.v.y*=-0.39;f.v.x*=0.68;f.v.z*=0.68;f.w.multiplyScalar(0.65);}
      f.o.position.copy(f.pos);f.o.rotation.x+=f.w.x*dt;f.o.rotation.y+=f.w.y*dt;f.o.rotation.z+=f.w.z*dt;if(k>0.8)f.o.scale.multiplyScalar(1-dt*4);}}
  function orbReset(e){const O=e.orb;if(!O)return;O.heat=0;if(O.tipGlow)O.tipGlow.visible=false;O.phase='idle';O.time=0;O.shots=0;O.lock=null;O.bolts=[];O.dmg=false;O.statT=0;orbTint(O,false);if(O.mixer)O.mixer.stopAllAction();}
  // ================= Brain Slug (models/brain-slug.glb) =================
  // Replaces the old green blob ("slime" enemy): same spawn spots, size, movement and touch damage.
  // Contact-only. Crawl loops while it moves (speed-matched); the brain (HeadYaw) and eye (EyeAim) track Pip's
  // chest on their own while the foot follows the route. It leaves a temporary slime slick on the platform it
  // crawls over: no damage, only less grip. 3 zaps -> Melt once, the blob shrinks away.
  const SLUG_URL='models/brain-slug.glb',SLUG_HP=3,SLICK={life:7,step:0.6,max:48};
  const SLUG={slick:[],melt:[],geo:null,mat:null};
  function skinSlug(e,G){try{const g=e.g,old=g.userData.body,k=2.18*e.size;// twice the old blob (foot width 1.1 units -> 2.4*size)
      const body=new T.Group(),inner=T.SkeletonUtils.clone(G.scene);inner.scale.setScalar(k);body.add(inner);
      const N=n=>inner.getObjectByName(n),head=N('HeadYaw'),eye=N('EyeAim');if(!head||!eye)throw Error('Brain-Slug nodes missing');
      inner.traverse(o=>{if(o.isMesh){o.castShadow=!/Rivet|Tube|Feeler|Pupil|Eye|Puddle/.test(o.name);o.receiveShadow=false;o.frustumCulled=false;if(/^CollarRivet/.test(o.name))o.visible=false;}});// rivets: 17k triangles too small to see at game zoom (iPad)
      g.remove(old);g.add(body);g.userData.body=body;e.mdl=true;
      const P=rigPlayer(inner,G,g);P.driven=true;const m=P.acts.Melt;if(m){m.setLoop(T.LoopOnce,1);m.clampWhenFinished=true;}P.play('Crawl',0);
      if(e.alive&&e.hp===e.max){e.hp=e.max=SLUG_HP;}
      e.r=1.2*e.size+0.15;// collider grows with the bigger foot (dome + feelers still not counted)
      e.slug={P,head,eye,face:g.rotation.y,last:e.pos.clone(),sp:0,trail:0};
    }catch(err){console.warn('Brain-Slug model off',err);}}
  function slugChest(){return v3(pl.p.x,pl.p.y+1.0,pl.p.z);}
  function stepSlug(e,dt,d){const S2=e.slug,P=S2.P;if(!PIP.mixers.includes(P))PIP.mixers.push(P);
    e.g.visible=Math.hypot(camera.position.x-e.pos.x,camera.position.z-e.pos.z)<55;
    const dx=e.pos.x-S2.last.x,dz=e.pos.z-S2.last.z,mv=Math.hypot(dx,dz);S2.last.copy(e.pos);const v=mv/Math.max(dt,1e-3);S2.sp+=(Math.min(v,10)-S2.sp)*Math.min(1,dt*8);
    // foot follows the route
    if(S2.sp>0.2&&mv>1e-4){let da=Math.atan2(dx,dz)-S2.face;da=Math.atan2(Math.sin(da),Math.cos(da));S2.face+=da*Math.min(1,dt*6);}e.g.rotation.y=S2.face;
    P.play('Crawl',0.2);if(P.acts.Crawl)P.acts.Crawl.timeScale=Math.max(0.35,Math.min(2.2,S2.sp/1.2));
    // brain + eye track Pip's chest independently (all the way round, and up/down when he jumps)
    const c=slugChest();e.g.updateMatrixWorld(true);const ep=S2.eye.getWorldPosition(v3());
    let yaw=Math.atan2(c.x-ep.x,c.z-ep.z)-S2.face;yaw=Math.atan2(Math.sin(yaw),Math.cos(yaw));let cur=S2.head.rotation.y,dy2=yaw-cur;dy2=Math.atan2(Math.sin(dy2),Math.cos(dy2));S2.head.rotation.y=cur+dy2*Math.min(1,dt*10);
    const pitch=Math.max(-0.9,Math.min(0.9,Math.atan2(ep.y-c.y,Math.hypot(c.x-ep.x,c.z-ep.z))));S2.eye.rotation.x+=(pitch-S2.eye.rotation.x)*Math.min(1,dt*10);
    // slime trail on the platform it's crawling on
    S2.trail+=mv;if(S2.trail>=SLICK.step){S2.trail=0;dropSlick(e.pos.x,e.pos.z,e.pos.y+0.3,0.9*e.size);}}
  function dropSlick(x,z,yMax,r){let s=null;for(const q of solids){if(q.gone||q.kind==='rock'||q.kind==='drift'||q.kind==='shrink'||!q.static)continue;if(x>q.minX&&x<q.maxX&&z>q.minZ&&z<q.maxZ&&q.maxY<=yMax+0.5&&q.maxY>=yMax-1.2&&(!s||q.maxY>s.maxY))s=q;}
    if(!s)return;// over a gap or a moving platform: no slime
    const rr=Math.min(r,(s.maxX-s.minX)/2-0.02,(s.maxZ-s.minZ)/2-0.02);if(rr<0.12)return;
    const cx=Math.min(s.maxX-rr,Math.max(s.minX+rr,x)),cz=Math.min(s.maxZ-rr,Math.max(s.minZ+rr,z));// keep the whole patch on the platform
    if(!SLUG.geo){SLUG.geo=new T.CircleGeometry(1,20);SLUG.geo.userData.keep=true;}
    if(!SLUG.mat||SLUG.matWorld!==world){SLUG.mat=new T.MeshStandardMaterial({color:lin('#9fd86a'),roughness:0.08,metalness:0,transparent:true,opacity:0.13,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});SLUG.matWorld=world;SLUG.slick=[];}
    let it=SLUG.slick.length>=SLICK.max?SLUG.slick.shift():null;if(!it){const m=new T.Mesh(SLUG.geo,SLUG.mat);m.rotation.x=-Math.PI/2;m.receiveShadow=true;world.add(m);it={m};}
    it.s=s;it.x=cx;it.z=cz;it.r=rr;it.age=0;it.m.position.set(cx,s.maxY+0.012,cz);it.m.scale.setScalar(rr*(0.85+Math.random()*0.3));it.m.rotation.z=Math.random()*6.28;it.m.visible=true;if(!it.m.parent)world.add(it.m);SLUG.slick.push(it);}
  function stepSlick(dt){pl.slick=false;for(let i=SLUG.slick.length-1;i>=0;i--){const it=SLUG.slick[i];it.age+=dt;
      if(it.age>=SLICK.life||it.s.gone){world.remove(it.m);SLUG.slick.splice(i,1);continue;}
      const k=it.age>SLICK.life-1?SLICK.life-it.age:1;it.m.scale.setScalar(it.r*Math.max(0.05,k));
      if(pl.ground===it.s&&Math.hypot(pl.p.x-it.x,pl.p.z-it.z)<it.r*k+0.2)pl.slick=true;}}
  function slugMelt(e){const S2=e.slug;if(!S2)return;S2.P.play('Melt',0.05);if(S2.P.acts.Melt)S2.P.acts.Melt.timeScale=1;SLUG.melt.push({e,t:0});burst(e.pos.x,e.pos.y+0.4,e.pos.z,8,'#79d62b');}
  function stepMelt(dt){for(let i=SLUG.melt.length-1;i>=0;i--){const M=SLUG.melt[i];M.t+=dt;if(!PIP.mixers.includes(M.e.slug.P))PIP.mixers.push(M.e.slug.P);
      if(M.t>1.75){const k=Math.max(0,1-(M.t-1.75)/0.6);M.e.g.scale.setScalar(Math.max(0.001,k));if(k<=0){world.remove(M.e.g);M.e.g.scale.setScalar(1);SLUG.melt.splice(i,1);}}}}
  function slugReset(e){const S2=e.slug;if(!S2)return;SLUG.melt=SLUG.melt.filter(M=>M.e!==e);e.g.scale.setScalar(1);if(S2.P.acts.Melt)S2.P.acts.Melt.stop();S2.P.cur=null;S2.P.play('Crawl',0);S2.last.copy(e.pos);S2.trail=0;e.hp=e.max;}
  // ===== jet-pack flames on the double jump (replaces the little white blocks) =====
  const JET={t:0,pool:[],cones:null,owner:null,geo:null,cgeo:null};
  function jetCones(){if(JET.owner===pl.mesh&&JET.cones)return JET.cones;
    if(!JET.cgeo){JET.cgeo=new T.ConeGeometry(0.09,0.55,10,1,true);JET.cgeo.translate(0,-0.275,0);JET.cgeo.rotateX(Math.PI);JET.cgeo.userData.keep=true;}
    JET.cones=[-1,1].map(sx=>{const outer=add(JET.cgeo,glowM('#2f8dff',0),sx*0.13,0.72,-0.3,pl.mesh,false);outer.rotation.x=Math.PI;const inner=add(JET.cgeo,glowM('#dff3ff',0),0,0,0,outer,false);inner.scale.set(0.5,0.75,0.5);const halo=add(GEO.sph(0.16,12,8),glowM('#6fb8ff',0),0,0.02,0,outer,false);outer.visible=false;return{outer,inner,halo,sx};});
    JET.owner=pl.mesh;return JET.cones;}
  function jetFire(){JET.t=0.42;jetCones();Audio.play('whoosh',0.6,1.9);}
  function jetPuff(x,y,z){if(!JET.geo){JET.geo=new T.SphereGeometry(1,8,6);JET.geo.userData.keep=true;}let q=JET.pool.find(o=>o.life<=0&&o.m.parent===world);
    if(!q){if(JET.pool.length>=70)return;const m=new T.Mesh(JET.geo,new T.MeshBasicMaterial({color:'#ffcf6a',transparent:true,depthWrite:false,blending:T.AdditiveBlending,fog:false}));world.add(m);q={m,life:0};JET.pool.push(q);}
    q.m.visible=true;q.m.position.set(x,y,z);q.v=v3((Math.random()-0.5)*1.2,-5.5-Math.random()*3,(Math.random()-0.5)*1.2);q.max=q.life=0.22+Math.random()*0.15;q.s=0.07+Math.random()*0.05;}
  function stepJet(dt){JET.pool=JET.pool.filter(q=>q.m.parent===world);
    for(const q of JET.pool){if(q.life<=0){q.m.visible=false;continue;}q.life-=dt;const k=1-q.life/q.max;q.m.position.addScaledVector(q.v,dt);q.v.multiplyScalar(1-dt*3);
      q.m.scale.setScalar(q.s*(1+k*2.2));q.m.material.color.setRGB(1,Math.max(0.15,0.85-k*0.8),Math.max(0,0.45-k*0.6));q.m.material.opacity=Math.max(0,1-k);}
    const C=JET.owner===pl.mesh?JET.cones:null;if(JET.t>0){JET.t-=dt;const k=Math.max(0,JET.t/0.42),cs=jetCones(),c=Math.cos(pl.ry),sn=Math.sin(pl.ry);
      for(const n of cs){n.outer.visible=true;const fl=0.75+0.35*Math.random();n.outer.scale.set(0.8+0.4*k,(0.4+1.1*k)*fl,0.8+0.4*k);n.outer.material.opacity=0.75*k;n.inner.material.opacity=0.9*k;if(n.halo)n.halo.material.opacity=0.55*k*(0.8+0.2*Math.random());}}
    else if(C)for(const n of C)n.outer.visible=false;}
  // ================= shared puff particles (fire, smoke, dust) =================
  const FX={pool:[],geo:null};
  function puff(x,y,z,o){if(!FX.geo){FX.geo=new T.SphereGeometry(1,8,6);FX.geo.userData.keep=true;}const add_=!!o.add;
    let q=FX.pool.find(p=>p.life<=0&&p.add===add_&&p.m.parent===world);
    if(!q){if(FX.pool.length>=170)return;const m=new T.Mesh(FX.geo,new T.MeshBasicMaterial({color:'#ffffff',transparent:true,depthWrite:false,blending:add_?T.AdditiveBlending:T.NormalBlending,fog:!add_}));m.frustumCulled=false;world.add(m);q={m,life:0,add:add_};FX.pool.push(q);}
    q.m.visible=true;q.m.position.set(x,y,z);q.v=v3(...(o.v||[0,0,0]));q.max=q.life=o.life||0.5;q.s=o.s||0.2;q.grow=o.grow==null?2:o.grow;q.c0=o.c0||[1,1,1];q.c1=o.c1||q.c0;q.op=o.op==null?1:o.op;q.drag=o.drag==null?2:o.drag;q.g=o.g||0;}
  function stepFx(dt){FX.pool=FX.pool.filter(q=>q.m.parent===world);
    for(const q of FX.pool){if(q.life<=0){q.m.visible=false;continue;}q.life-=dt;const k=1-q.life/q.max;q.v.y-=q.g*dt;q.m.position.addScaledVector(q.v,dt);q.v.multiplyScalar(Math.max(0,1-dt*q.drag));
      q.m.scale.setScalar(q.s*(1+k*q.grow));const c=q.c0,d=q.c1;q.m.material.color.setRGB(c[0]+(d[0]-c[0])*k,c[1]+(d[1]-c[1])*k,c[2]+(d[2]-c[2])*k);q.m.material.opacity=Math.max(0,q.op*(1-k*k));}}
  const FIRE=[[1,0.95,0.7],[1,0.35,0.08]],SMOKE=[[0.55,0.53,0.52],[0.3,0.29,0.3]];
  function boom(c,u,nFire,nSmoke,spd){for(let i=0;i<nFire;i++)puff(c.x,c.y,c.z,{add:true,v:[(Math.random()-0.5)*spd,Math.random()*spd*0.8,(Math.random()-0.5)*spd],life:0.25+Math.random()*0.3,s:(0.15+Math.random()*0.2)*u,grow:2.5,c0:FIRE[0],c1:FIRE[1]});
    for(let i=0;i<nSmoke;i++)puff(c.x,c.y,c.z,{v:[(Math.random()-0.5)*spd*0.6,0.4+Math.random()*spd*0.5,(Math.random()-0.5)*spd*0.6],life:0.7+Math.random()*0.6,s:(0.18+Math.random()*0.2)*u,grow:2.2,c0:SMOKE[0],c1:SMOKE[1],op:0.6,drag:1.5});}

  // ================= break models into their parts (Sprocket, Sentry X-9) =================
  // A skinned mesh is split by the bone each triangle follows; each part is placed exactly where it is in the
  // current pose, then flies, tumbles, bounces on platforms (ORB.dead physics) and shrinks away.
  const SPLIT=new Map(),PMAT=new Map();
  function splitParts(mesh){const geo=mesh.geometry;if(SPLIT.has(geo))return SPLIT.get(geo);const out=[];
    try{const si=geo.attributes.skinIndex,sw=geo.attributes.skinWeight,ix=geo.index,pos=geo.attributes.position;if(!si||!sw||!pos)throw 0;
      const jOf=v=>{let b=0,bw=-1;for(let k=0;k<4;k++){const w=sw.array[v*4+k];if(w>bw){bw=w;b=si.array[v*4+k];}}return b;};
      const groups=new Map(),n=ix?ix.count:pos.count;for(let t=0;t<n;t+=3){const a=ix?ix.array[t]:t,b=ix?ix.array[t+1]:t+1,c=ix?ix.array[t+2]:t+2,j=jOf(a);if(!groups.has(j))groups.set(j,[]);groups.get(j).push(a,b,c);}
      for(const[j,list]of groups){if(list.length<36)continue;const g=new T.BufferGeometry();for(const k of['position','normal','uv'])if(geo.attributes[k])g.setAttribute(k,geo.attributes[k]);
        g.setIndex(new T.BufferAttribute(pos.count>65535?new Uint32Array(list):new Uint16Array(list),1));g.userData.keep=true;let cx=0,cy=0,cz=0;for(const v of list){cx+=pos.array[v*3];cy+=pos.array[v*3+1];cz+=pos.array[v*3+2];}
        out.push({j,geo:g,c:v3(cx/list.length,cy/list.length,cz/list.length)});}}catch(e){}
    SPLIT.set(geo,out);return out;}
  function pieceMat(m){if(!PMAT.has(m)){const c=m.clone();c.skinning=false;c.needsUpdate=true;PMAT.set(m,c);}return PMAT.get(m);}
  function shatter(inner,u,o){if(!inner)return;inner.updateMatrixWorld(true);const ctr=o.c;let n=0;
    inner.traverse(mesh=>{if(!mesh.isMesh||!mesh.visible)return;const parts=mesh.isSkinnedMesh?splitParts(mesh):[];
      const list=parts.length?parts:[{j:-1,geo:mesh.geometry,c:mesh.geometry.boundingSphere?mesh.geometry.boundingSphere.center.clone():v3()}];
      for(const P of list){if(n>=24)return;n++;const h=new T.Group(),m=new T.Mesh(P.geo,mesh.isSkinnedMesh?pieceMat(mesh.material):mesh.material);m.castShadow=true;m.position.set(-P.c.x,-P.c.y,-P.c.z);h.add(m);
        try{let M;if(P.j>=0&&mesh.skeleton&&mesh.skeleton.bones[P.j]){M=new T.Matrix4().multiplyMatrices(mesh.skeleton.bones[P.j].matrixWorld,mesh.skeleton.boneInverses[P.j]).multiply(mesh.bindMatrix);}else M=mesh.matrixWorld.clone();
          M.multiply(new T.Matrix4().makeTranslation(P.c.x,P.c.y,P.c.z));M.decompose(h.position,h.quaternion,h.scale);}
        catch(e){const w=mesh.getWorldPosition(v3()),k=mesh.getWorldScale?mesh.getWorldScale(v3()).x:1;h.position.set(w.x+P.c.x*k,w.y+P.c.y*k,w.z+P.c.z*k);h.scale.setScalar(k);}
        world.add(h);const pos=h.position.clone(),out=v3(pos.x-ctr.x,0,pos.z-ctr.z);const l=out.length()||1;out.multiplyScalar(1/l);
        ORB.dead.push({o:h,pos,v:v3(out.x*o.spd*(0.6+Math.random()*0.8)+(Math.random()-0.5)*1.5,o.up*(0.6+Math.random()*0.7),out.z*o.spd*(0.6+Math.random()*0.8)+(Math.random()-0.5)*1.5),
          w:v3((Math.random()-0.5)*8,(Math.random()-0.5)*8,(Math.random()-0.5)*8),r:0.18*u,life:o.life*(0.85+Math.random()*0.3),age:0,g:16});}});}
  // Sprocket: breaks apart with a small poof. Sentry X-9: explodes (flash, fire, smoke), then its parts fly and bounce.
  function breakRobot(e){const u=e.size,c=v3(e.pos.x,e.pos.y+0.9*u,e.pos.z);
    if(e.isBoss){const fl=add(GEO.sph(1,16,12),glowM('#ffd27a',0.95),c.x,c.y+0.6*u,c.z,world,false);ORB.dead.push({o:fl,puff:true,flash:true,rad:1.2*u,pos:c.clone().add(v3(0,0.6*u,0)),v:v3(),life:0.35,age:0,smoke:false});
      boom(v3(c.x,c.y+0.8*u,c.z),u*2,26,18,9);Audio.play('crash',1,0.8);shatter(e.inner,u,{c,spd:6,up:9,life:3.2});}
    else{boom(c,u,6,10,4);Audio.play('crash',0.8,1.1);shatter(e.inner,u,{c,spd:2.6,up:5,life:2.4});}}

  // ================= blocking asteroids: blast them apart =================
  function rockBreak(D,L){const i=D.live.indexOf(L);if(i<0)return;D.live.splice(i,1);const p=L.rk.position.clone();for(const k of['ring','rk','trail','glow'])if(L[k])world.remove(L[k]);
    for(let n=0;n<8;n++){const ch=rockMesh(0.2+Math.random()*0.18,Math.floor(Math.random()*400));ch.position.copy(p);const a=Math.random()*6.28;
      ORB.dead.push({o:ch,pos:p.clone(),v:v3(Math.cos(a)*(2+Math.random()*3),2+Math.random()*4,Math.sin(a)*(2+Math.random()*3)),w:v3((Math.random()-0.5)*9,(Math.random()-0.5)*9,(Math.random()-0.5)*9),r:0.2,life:1.8+Math.random()*0.6,age:0,g:16});}
    boom(p,1.2,6,10,5);emit('break');}
  // big floating asteroids along the course (the instanced field): 10 hits; every 2nd hit chips it, shrinks it and
  // darkens it so you can see it breaking; the 10th breaks it apart
  function bgRockTargets(out){if(!RS.rocks||!RS.rocks.length)return;for(const im of RS.rocks){const D=im.userData.rocks;if(!D)continue;
      for(let i=0;i<D.length;i++){const d=D[i];if(d.gone)continue;const r=Math.max(d.s.x,d.s.y,d.s.z);if(r<0.7)continue;const dx=d.p.x-pl.p.x,dy=d.p.y-pl.p.y,dz=d.p.z-pl.p.z;if(dx*dx+dz*dz>40*40||Math.abs(dy)>18)continue;
        let c=d.p;if(!im.userData.live&&im.rotation.y){const a=im.rotation.y,co=Math.cos(a),si=Math.sin(a);c=v3(d.p.x*co+d.p.z*si,d.p.y,-d.p.x*si+d.p.z*co);}
        out.push({c,r:r*0.9,rock:true,bg:true,hit:()=>bgRockHit(im,i,c)});}}}
  function bgRockHit(im,i,wc){const d=im.userData.rocks[i];const W=wc||d.p;if(d.gone)return;d.hp=(d.hp==null?10:d.hp)-1;const r=Math.max(d.s.x,d.s.y,d.s.z);
    const chip=n=>{for(let k=0;k<n;k++){const ch=rockMesh(0.12+Math.random()*0.18*Math.min(2,r),Math.floor(Math.random()*400));const a=Math.random()*6.28,p=W.clone().add(v3(Math.cos(a)*r*0.7,(Math.random()-0.3)*r*0.6,Math.sin(a)*r*0.7));ch.position.copy(p);
        ORB.dead.push({o:ch,pos:p,v:v3(Math.cos(a)*(2+Math.random()*3),1.5+Math.random()*3,Math.sin(a)*(2+Math.random()*3)),w:v3(Math.random()*9,Math.random()*9,Math.random()*9),r:0.15,life:1.6+Math.random()*0.5,age:0,g:14});}};
    if(d.hp<=0){d.gone=true;d.s.set(0.0001,0.0001,0.0001);chip(10+Math.round(r*3));boom(W,1+r*0.6,10,14,5);emit('break');}
    else if(d.hp%2===0){d.s.multiplyScalar(0.9);chip(3+Math.round(r));boom(W,0.6+r*0.3,4,6,3);Audio.play('crash',0.5,1.4);
      if(im.setColorAt){const k=0.55+0.45*(d.hp/10);im.setColorAt(i,new T.Color(k,k*0.92,k*0.85));if(im.instanceColor)im.instanceColor.needsUpdate=true;}}
    else burst(W.x,W.y,W.z,4,'#8a837a');
    const m4=new T.Matrix4(),q=new T.Quaternion();q.setFromEuler(d.r);m4.compose(d.p,q,d.s);im.setMatrixAt(i,m4);im.instanceMatrix.needsUpdate=true;}
  function rockTargets(out){bgRockTargets(out);for(const D of ADV.debris)for(const L of D.live)if(L.rk&&(L.k==='drift'||L.tm>0.15))out.push({c:L.rk.position,r:0.85,rock:true,hit:()=>rockBreak(D,L)});}

  // ================= Pip's blaster in the space adventure: mini rockets =================
  let MR=null;
  function miniRocket(){if(!MR){const cream=new T.MeshStandardMaterial({color:lin('#f3e6cc'),roughness:0.35,metalness:0.1}),red=new T.MeshStandardMaterial({color:lin('#e23a2a'),roughness:0.35,metalness:0.1});
      MR={body:new T.CylinderGeometry(0.075,0.075,0.32,10),nose:new T.ConeGeometry(0.075,0.16,10),fin:new T.BoxGeometry(0.012,0.09,0.09),flame:new T.ConeGeometry(0.06,0.32,8),cream,red};for(const k of['body','nose','fin','flame'])MR[k].userData.keep=true;}
    const g=new T.Group(),b=new T.Mesh(MR.body,MR.cream);b.rotation.x=Math.PI/2;g.add(b);const n=new T.Mesh(MR.nose,MR.red);n.rotation.x=Math.PI/2;n.position.z=0.24;g.add(n);
    for(let i=0;i<3;i++){const f=new T.Mesh(MR.fin,MR.red),a=i*2.094;f.position.set(Math.cos(a)*0.08,Math.sin(a)*0.08,-0.12);f.rotation.z=a;g.add(f);}
    const fl=add(MR.flame,glowM('#ffb347',0.9),0,0,-0.33,g,false);fl.rotation.x=-Math.PI/2;g.userData.flame=fl;return g;}

  // ================= the escape rocket (retro cream rocket from the picture) =================
  function buildShip(R){const real=sty()==='real',M=(c,r,m)=>real?new T.MeshStandardMaterial({color:lin(c),roughness:r,metalness:m||0}):mat(c);
    const cream=M('#f1e3c6',0.32,0.05),red=M('#d8321f',0.28,0.08),steel=M('#b9c0c9',0.25,0.9),brass=M('#c99a3c',0.3,0.85),dark=M('#2b2f38',0.6,0.4);
    const prof=[[0.0,0.85],[0.62,0.86],[0.98,0.98],[1.16,1.45],[1.2,2.0],[1.12,2.6],[0.95,3.15],[0.72,3.62],[0.55,3.9]].map(([r,y])=>new T.Vector2(r,y));
    const body=new T.Mesh(new T.LatheGeometry(prof,36),cream);body.castShadow=true;R.add(body);
    const noseP=[[0.57,3.88],[0.58,4.05],[0.5,4.35],[0.34,4.62],[0.14,4.82],[0,4.88]].map(([r,y])=>new T.Vector2(r,y));const nose=new T.Mesh(new T.LatheGeometry(noseP,36),red);nose.castShadow=true;R.add(nose);
    add(GEO.cyl(0.6,0.6,0.08,36),cream,0,3.86,0,R);// cream band under the nose
    add(GEO.cyl(0.99,0.9,0.2,36),red,0,0.92,0,R);// red skirt
    // porthole: steel ring, glass, 8 brass rivets
    const ph=new T.Group();ph.position.set(0.31,2.45,1.15);ph.rotation.y=0.27;ph.rotation.x=-0.04;R.add(ph);
    add(new T.TorusGeometry(0.43,0.09,12,36),steel,0,0,0,ph);const glass=add(GEO.sph(0.37,24,16),real?new T.MeshStandardMaterial({color:lin('#39c6d6'),emissive:lin('#1b8fa0'),emissiveIntensity:0.6,roughness:0.05,metalness:0.2}):mat('#58e0f0',true),0,0,-0.02,ph);glass.scale.z=0.4;
    for(let i=0;i<8;i++){const a=i/8*6.283+0.39;add(GEO.sph(0.045,8,6),brass,Math.cos(a)*0.43,Math.sin(a)*0.43,0.07,ph);}
    // door with hinge and knob (left side)
    const dr=new T.Group();dr.position.set(-0.9,2.05,0.8);dr.rotation.y=-0.85;R.add(dr);add(GEO.box(0.52,0.66,0.05),cream,0,0,0,dr);add(GEO.box(0.56,0.7,0.02),dark,0,0,-0.02,dr);
    add(GEO.sph(0.05,8,6),brass,0.17,0,0.05,dr);add(GEO.cyl(0.025,0.025,0.26,8),steel,-0.27,0.1,0.02,dr);
    // red/blue lightning bolt
    const bolt=new T.Group();bolt.position.set(0.6,1.55,1.05);bolt.rotation.y=0.52;R.add(bolt);
    for(const[c,dx,dz]of[['#2f5fd0',0.025,-0.004],['#d8321f',0,0]]){const m2=M(c,0.4);const a=add(GEO.box(0.06,0.3,0.012),m2,dx+0.03,0.12,dz,bolt);a.rotation.z=-0.45;const b=add(GEO.box(0.16,0.05,0.012),m2,dx,0,dz,bolt);const cc=add(GEO.box(0.06,0.3,0.012),m2,dx-0.03,-0.13,dz,bolt);cc.rotation.z=-0.45;}
    // four curved red fins with cream inserts, tips resting on the pad
    for(let i=0;i<4;i++){const f=new T.Group();f.rotation.y=i*Math.PI/2+Math.PI/4;R.add(f);
      const arc=new T.Mesh(new T.TorusGeometry(1.3,0.21,10,28,1.8),red);arc.position.set(0.5,1.25,0);arc.rotation.z=-0.8;arc.scale.z=0.6;arc.castShadow=true;f.add(arc);
      const ins=new T.Mesh(new T.TorusGeometry(1.3,0.09,8,20,1.0),cream);ins.position.set(0.5,1.25,0);ins.rotation.z=-0.35;ins.scale.z=1.9;f.add(ins);}
    // steel nozzle
    add(GEO.cyl(0.42,0.6,0.55,24),steel,0,0.52,0,R);add(GEO.cyl(0.36,0.5,0.5,24),dark,0,0.5,0,R);
    const flame=add(GEO.cone(0.55,1.9,16),glowM('#ff8a1f',0.9),0,-0.75,0,R,false);flame.rotation.x=Math.PI;flame.visible=false;
    const core=add(GEO.cone(0.3,1.1,12),glowM('#fff2b0',0.95),0,0.3,0,flame,false);core.rotation.x=0;
    return{flame,core};}
  // launch: struggles (sputters, rattles, little hops), then ignites with fire, smoke and pad rocks, and climbs slowly

  // ===== Pip-Retro-Rocket.glb: the launchable ship (one-shot "Launch" clip: shudder, ignition, smoke, ascent) =====
  // Sits on the pad at 1.85x (same height as the old ship). The clip already has the shake, flame, pad smoke and
  // climb, so no extra motion or particles are added on top (only the pad rocks kicked out at ignition).
  const SHIP_URL='models/pip-rocket.glb',SHIP_K=1.85;
  function skinShip(RK,G){try{const inner=T.SkeletonUtils.clone(G.scene);inner.scale.setScalar(SHIP_K);
      for(const c of RK.R.children)if(c!==RK.flame)c.visible=false;RK.R.add(inner);
      inner.traverse(o=>{if(o.isMesh){o.castShadow=!/Puff|jet|core/i.test(o.name);o.frustumCulled=false;}});
      inner.position.y=0.25;const mixer=new T.AnimationMixer(inner),clip=(G.animations||[]).find(a=>a.name==='Launch');if(!clip)throw Error('no Launch clip');
      const act=mixer.clipAction(clip);act.setLoop(T.LoopOnce,1);act.clampWhenFinished=true;act.reset().play();act.paused=true;mixer.update(0);// first frame
      RK.glb={inner,mixer,act,path:inner.getObjectByName('FlightPath'),dur:clip.duration||5,t:0,rocks:false};}catch(e){console.warn('Rocket model off',e);}}
  function shipReset(RK){const G=RK&&RK.glb;if(!G)return;G.t=0;G.rocks=false;G.act.reset().play();G.act.paused=true;G.mixer.update(0);}
  function glbLaunch(RK,dt){const G=RK.glb,g=RK.g.position;ADV.launch+=dt;pl.mesh.visible=false;RK.flame.visible=false;
    if(G.t===0&&G.act.paused){G.act.paused=false;G.act.reset().play();Audio.play('pulse',0.4,0.5);}
    G.t+=dt;G.mixer.update(dt);
    if(!G.rocks&&G.t>=0.95){G.rocks=true;Audio.play('crash',1,0.6);Audio.play('whoosh',1,0.5);
      for(let i=0;i<10;i++){const ch=rockMesh(0.14+Math.random()*0.16,Math.floor(Math.random()*400));const a=Math.random()*6.283;ch.position.set(g.x+Math.cos(a)*1.2,g.y+0.3,g.z+Math.sin(a)*1.2);
        ORB.dead.push({o:ch,pos:ch.position.clone(),v:v3(Math.cos(a)*(5+Math.random()*4),3+Math.random()*4,Math.sin(a)*(5+Math.random()*4)),w:v3(Math.random()*9,Math.random()*9,Math.random()*9),r:0.15,life:1.8,age:0,g:16});}}
    if(G.t>=0.55&&G.t<1.8&&Math.random()<dt*6)Audio.play('pulse',0.2,0.45+Math.random()*0.2);
    RK.g.updateMatrixWorld(true);const w=G.path?G.path.getWorldPosition(v3()):v3(g.x,g.y,g.z);
    if(PRIZE.on&&PRIZE.g&&PRIZE.g.visible&&w.y-g.y+2.65*SHIP_K>=PRIZE.g.position.y-0.6)prizeBreak(RK);
    pl.p.set(w.x,w.y,w.z);pl.v.set(0,0,0);if(G.t>=G.dur&&PRIZE.cardT<=0.4){mode='play';end(true);}}
  const LAUNCH={sput:1.5,end:4.8};
  function stepLaunch(RK,dt){if(RK.glb){glbLaunch(RK,dt);return;}ADV.launch+=dt;const L=ADV.launch,g=RK.g.position,base=RK.base,ny=g.y+RK.R.position.y+0.3;pl.mesh.visible=false;
    if(L<LAUNCH.sput){const on=Math.sin(L*23)+Math.sin(L*37)>0.6;RK.flame.visible=on;RK.flame.scale.set(0.5,0.25+Math.random()*0.35,0.5);
      RK.R.position.set((Math.random()-0.5)*0.07,base+Math.max(0,Math.sin(L*9))*0.06*(L>0.8?1:0.4),(Math.random()-0.5)*0.07);RK.R.rotation.z=(Math.random()-0.5)*0.03;
      if(Math.random()<dt*14)puff(g.x+(Math.random()-0.5)*0.6,ny,g.z+(Math.random()-0.5)*0.6,{v:[(Math.random()-0.5)*1.5,0.3,(Math.random()-0.5)*1.5],life:0.9,s:0.25,grow:2.5,c0:SMOKE[0],c1:SMOKE[1],op:0.55});
      if(on&&Math.random()<dt*8)Audio.play('pulse',0.25,0.5+Math.random()*0.2);}
    else{if(!RK.lit){RK.lit=true;Audio.play('crash',1,0.6);Audio.play('whoosh',1,0.5);
        for(let i=0;i<34;i++){const a=Math.random()*6.283,s=3+Math.random()*4;puff(g.x,g.y+0.35,g.z,{v:[Math.cos(a)*s,0.4+Math.random()*1.4,Math.sin(a)*s],life:1.4+Math.random()*0.8,s:0.45,grow:3,c0:SMOKE[0],c1:SMOKE[1],op:0.75,drag:1.2});}
        for(let i=0;i<10;i++){const ch=rockMesh(0.14+Math.random()*0.16,Math.floor(Math.random()*400));const a=Math.random()*6.283;ch.position.set(g.x+Math.cos(a)*1.2,g.y+0.3,g.z+Math.sin(a)*1.2);
          ORB.dead.push({o:ch,pos:ch.position.clone(),v:v3(Math.cos(a)*(5+Math.random()*4),3+Math.random()*4,Math.sin(a)*(5+Math.random()*4)),w:v3(Math.random()*9,Math.random()*9,Math.random()*9),r:0.15,life:1.8,age:0,g:16});}
        boom(v3(g.x,g.y+0.4,g.z),2,14,0,6);}
      const u=L-LAUNCH.sput;RK.flame.visible=true;RK.flame.scale.set(1+Math.random()*0.15,1.1+Math.random()*0.5+Math.min(1,u)*0.6,1+Math.random()*0.15);
      RK.R.position.set((Math.random()-0.5)*0.04*Math.max(0,1-u),base+u*u*2.1,(Math.random()-0.5)*0.04*Math.max(0,1-u));RK.R.rotation.z=0;
      const fy=g.y+RK.R.position.y-0.4;for(let i=0;i<2;i++)puff(g.x+(Math.random()-0.5)*0.3,fy,g.z+(Math.random()-0.5)*0.3,{add:true,v:[(Math.random()-0.5)*1.5,-5-Math.random()*3,(Math.random()-0.5)*1.5],life:0.3+Math.random()*0.2,s:0.28,grow:1.8,c0:FIRE[0],c1:FIRE[1]});
      if(Math.random()<dt*22)puff(g.x+(Math.random()-0.5)*0.5,fy-0.8,g.z+(Math.random()-0.5)*0.5,{v:[(Math.random()-0.5)*2.5,-1.5+Math.random(),(Math.random()-0.5)*2.5],life:1.6,s:0.4,grow:3,c0:SMOKE[0],c1:SMOKE[1],op:0.55,drag:1});}
    if(PRIZE.on&&PRIZE.g&&PRIZE.g.visible&&RK.R.position.y+4.9>=PRIZE.g.position.y-0.6)prizeBreak(RK);
    pl.p.set(g.x,g.y+RK.R.position.y,g.z);pl.v.set(0,0,0);if(L>LAUNCH.end&&PRIZE.cardT<=0.4){mode='play';end(true);}}
  // ================= all-coins bonus for the next level: Bubble Shield or Mega Laser =================
  // Shield: a see-through bubble around Pip that blocks every hit until he is halfway to the rocket, then it
  // flickers, fades and pops. Mega Laser: a big shoulder launcher; the next Blast fires one huge beam that destroys
  // everything along it (enemies, bosses, asteroids, core nodes) up to the first wall, then the launcher is thrown away.
  const BON={kind:'none',sh:null,st:'off',fade:0,mega:false,gun:null,beams:[]};
  // PvP arena state. The engine only knows "me" and "the other Pip" (the one ghost in the room).
  // The page runs the match (scores, countdown, power-up timers) and talks to the other iPad.
  const PVP_FALLS=5;   // battle arenas: falls per round before you're out (falls never cost hearts)
  const PVP={erupt:null,doom:[],rocks:[],seatSolid:null,on:false,seat:0,spawn:new T.Vector3(),face:0,freeze:false,puppet:false,pads:[],rshots:[],grabT:[],score:'',big:null,bigT:0,hitBy:null,atk:null,atkT:-99,portal:null,pool:[],flash:0};
  function bonusStart(){bonusClear();BON.endT=null;const k=S.adv&&S.adv.bonus;BON.kind=k||'none';
    if(k==='shield'){const g=new T.Group();const b=new T.Mesh(GEO.sph(1.15,28,20),new T.MeshStandardMaterial({color:lin('#8fd8ff'),emissive:lin('#2a7fd0'),emissiveIntensity:0.5,transparent:true,opacity:0.22,roughness:0.05,metalness:0.1,depthWrite:false}));
      const rim=add(GEO.sph(1.17,28,20),glowM('#7fdcff',0.12),0,0,0,g,false);g.add(b);world.add(g);BON.sh={g,b,rim,hitT:0};BON.st='on';
      setTimeout(()=>{if(BON.st==='on'&&!PVP.on)toast('All coins! Bubble Shield is on',2200,1);},2700);}
    if(k==='jet'){BON.jet='on';setTimeout(()=>{if(BON.jet==='on'&&!PVP.on)toast('All coins! Jet Flight: double jump, then hold Jump',2600,1);},2700);}
    if(k==='laser'){BON.mega=6;setTimeout(()=>{if(BON.mega&&!PVP.on)toast('All coins! Mega Laser: 6 shots — press Blast',2400,1);},2700);}}
  function bonusClear(){if(BON.sh)world.remove(BON.sh.g);BON.sh=null;BON.st='off';BON.mega=false;BON.jet='off';if(BON.gun&&BON.gun.parent)BON.gun.parent.remove(BON.gun);for(const b of BON.beams)world.remove(b.g);BON.beams=[];}
  const shieldUp=()=>BON.st==='on'||BON.st==='fade';
  function shieldHit(){if(BON.sh){BON.sh.hitT=0.3;Audio.play('boing',0.6,1.6);}}
  function levelFrac(){if(!S.goal)return 0;const d0=Math.hypot(S.goal.x,S.goal.z)||1;return 1-Math.hypot(pl.p.x-S.goal.x,pl.p.z-S.goal.z)/d0;}
  function megaGun(){if(BON.gun&&BON.gun.parent===pl.mesh)return;if(BON.gun&&BON.gun.parent)BON.gun.parent.remove(BON.gun);
    const g=new T.Group(),olive=mat('#4f5d3a'),dark=mat('#23262e');g.position.set(0.34,1.22,0.02);
    const tube=add(GEO.cyl(0.14,0.14,1.05,16),olive,0,0,0.05,g);tube.rotation.x=Math.PI/2;const back=add(GEO.cyl(0.18,0.15,0.22,16),dark,0,0,-0.5,g);back.rotation.x=Math.PI/2;
    const ring=add(GEO.cyl(0.155,0.155,0.08,16),mat('#d8321f'),0,0,0.3,g);ring.rotation.x=Math.PI/2;const lens=add(GEO.sph(0.12,12,8),glowM('#ff3a5a',0.9),0,0,0.58,g,false);lens.scale.z=0.4;
    add(GEO.box(0.08,0.22,0.12),dark,0,-0.2,0.05,g);BON.gun=g;pl.mesh.add(g);}
  function stepBonus(dt){
    if(BON.mega&&mode!=='launch')megaGun();
    if(BON.jet==='on'&&(BON.endT?runT>=BON.endT:levelFrac()>=0.5)){BON.jet='off';toast('Jet power used up!',1600,1);}
    if(BON.sh){const S2=BON.sh;S2.g.position.set(pl.p.x,pl.p.y+0.85,pl.p.z);S2.g.visible=pl.mesh.visible||mode==='play';
      if(BON.st==='on'&&(BON.endT?runT>=BON.endT:levelFrac()>=0.5)){BON.st='fade';BON.fade=1.6;toast('Shield fading…',1200,1);}
      let op=0.22,k=1;if(BON.st==='fade'){BON.fade-=dt;k=Math.max(0,BON.fade/1.6);op=0.22*k*(Math.floor(BON.fade*(k<0.4?16:8))%2?0.4:1);
        if(BON.fade<=0){burst(S2.g.position.x,S2.g.position.y,S2.g.position.z,16,'#bfe9ff');Audio.play('pop',1,1.3);world.remove(S2.g);BON.sh=null;BON.st='off';}}
      if(BON.sh){S2.hitT=Math.max(0,S2.hitT-dt);const w=1+0.03*Math.sin(t*5)+0.12*S2.hitT;S2.g.scale.set(w,w*(1-0.05*S2.hitT),w);S2.b.material.opacity=op+0.35*S2.hitT;S2.rim.material.opacity=(0.12+0.4*S2.hitT)*k;S2.g.rotation.y+=dt*0.6;}}
    for(let i=BON.beams.length-1;i>=0;i--){const B=BON.beams[i];B.t-=dt;const k=Math.max(0,B.t/0.45);B.outer.material.opacity=0.85*k;B.inner.material.opacity=k;B.g.scale.set(1+(1-k)*1.6,1,1+(1-k)*1.6);if(B.t<=0){world.remove(B.g);BON.beams.splice(i,1);}}}
  function megaFire(){if(!BON.mega)return;BON.mega--;pl.fireCd=0.8;if(BON.mega>0)toast(BON.mega+' Mega Laser shot'+(BON.mega===1?'':'s')+' left',1200,1);
    const f=v3(Math.sin(pl.ry),0,Math.cos(pl.ry)),o=pl.p.clone().add(v3(0,1.22,0)).addScaledVector(f,0.7);
    // aim: the nearest thing in front (like the normal blaster), else straight ahead
    let dir=f.clone(),bd=1e9;const cand=[];for(const e of enemies)if(e.alive)cand.push(e.pos.clone().add(v3(0,e.r,0)));if(ADV.on)for(const tg of advTargets())if(!tg.shielded)cand.push(tg.c.clone());
    for(const c of cand){const to=c.clone().sub(o),d=to.length();if(d>45)continue;const h=v3(to.x,0,to.z).normalize();if(h.dot(f)<0.7)continue;if(d<bd){bd=d;dir=to.normalize();}}
    pl.ry=Math.atan2(dir.x,dir.z);
    const hitE=new Set(),hitT=[];let end=o.clone(),p=o.clone();const tg0=ADV.on?advTargets():[];
    for(let s=0;s<180;s++){p.addScaledVector(dir,0.25);end.copy(p);if(inSolid(p))break;
      for(const e of enemies)if(e.alive&&!hitE.has(e)&&e.pos.clone().add(v3(0,e.r,0)).distanceTo(p)<e.r+0.45)hitE.add(e);
      for(const tg of tg0)if(!hitT.includes(tg)&&!tg.shielded&&tg.c.distanceTo(p)<tg.r+0.35)hitT.push(tg);}
    for(const e of hitE){boom(e.pos.clone().add(v3(0,e.r,0)),1.4,10,8,6);e.hp=0;pop(e);}
    const sig=()=>ADV.core?JSON.stringify([ADV.core.hp,ADV.core.phase,ADV.core.nodes.map(x=>x.alive+':'+x.hp)]):'';
    for(const tg of hitT){if(tg.rock){for(let n=0;n<(tg.bg?10:1);n++)tg.hit();continue;}for(let n=0;n<40;n++){const b=sig();tg.hit();if(sig()===b)break;}}
    // the beam
    const L=o.distanceTo(end),g=new T.Group();g.position.copy(o).add(end).multiplyScalar(0.5);g.lookAt(end);world.add(g);
    const outer=add(GEO.cyl(0.32,0.32,L,16),glowM('#ff2a5a',0.85),0,0,0,g,false);outer.rotation.x=Math.PI/2;const inner=add(GEO.cyl(0.11,0.11,L,12),glowM('#ffffff',1),0,0,0,g,false);inner.rotation.x=Math.PI/2;
    BON.beams.push({g,outer,inner,t:0.45});boom(end,1.6,12,8,6);Audio.play('laser',1,0.5);Audio.play('crash',0.9,0.7);pl.v.addScaledVector(dir,-6);
    // throw the empty launcher away after the last shot
    if(BON.gun&&!BON.mega){const gun=BON.gun;pl.mesh.updateMatrixWorld(true);const wp=gun.getWorldPosition(v3());gun.parent.remove(gun);gun.position.copy(wp);gun.rotation.y=pl.ry;world.add(gun);BON.gun=null;
      ORB.dead.push({o:gun,pos:wp.clone(),v:v3(-dir.x*3+Math.cos(pl.ry)*2,4.5,-dir.z*3-Math.sin(pl.ry)*2),w:v3(5,3,7),r:0.15,life:2.2,age:0,g:16});}}
  // ================= prize gift box over the rocket (all coins) =================
  // Collect every coin and a wrapped gift box floats above the rocket. On take-off the rocket smashes it open and a
  // card shows the bonus for the next level (Bubble Shield, Mega Laser or Jet Flight).
  const PRIZE={g:null,on:false,kind:null,cardT:0};
  const PRIZE_INFO={shield:['BUBBLE SHIELD','Blocks every hit for a while'],laser:['MEGA LASER','6 giant blasts clear the way'],jet:['JET FLIGHT','Double jump, then hold Jump']};
  const PRIZE_SVG={shield:'<svg viewBox="0 0 120 120"><defs><radialGradient id="pb" cx="38%" cy="32%" r="70%"><stop offset="0" stop-color="#e9fbff" stop-opacity=".9"/><stop offset=".55" stop-color="#7fd6ff" stop-opacity=".35"/><stop offset="1" stop-color="#2a7fd0" stop-opacity=".75"/></radialGradient></defs><circle cx="60" cy="60" r="50" fill="url(#pb)" stroke="#bff0ff" stroke-width="3"/><circle cx="60" cy="56" r="17" fill="#f6dfe6"/><rect x="47" y="70" width="26" height="22" rx="8" fill="#2f6bff"/><circle cx="60" cy="56" r="11" fill="#1d2440"/><circle cx="55" cy="52" r="3" fill="#9fe6ff"/><ellipse cx="42" cy="34" rx="12" ry="6" fill="#fff" opacity=".7" transform="rotate(-30 42 34)"/></svg>',
    laser:'<svg viewBox="0 0 120 120"><rect x="4" y="52" width="70" height="16" rx="4" fill="#ff2a5a" opacity=".85"/><rect x="4" y="57" width="70" height="6" rx="3" fill="#fff"/><rect x="58" y="44" width="56" height="32" rx="10" fill="#4f5d3a"/><rect x="104" y="40" width="12" height="40" rx="4" fill="#23262e"/><rect x="72" y="44" width="7" height="32" fill="#d8321f"/><rect x="84" y="76" width="9" height="20" rx="3" fill="#23262e"/><circle cx="58" cy="60" r="10" fill="#ff3a5a"/><circle cx="58" cy="60" r="5" fill="#fff"/></svg>',
    jet:'<svg viewBox="0 0 120 120"><path d="M40 78 L50 112 L60 78 Z" fill="#2f8dff" opacity=".85"/><path d="M60 78 L70 112 L80 78 Z" fill="#2f8dff" opacity=".85"/><path d="M45 78 L50 100 L55 78 Z" fill="#dff3ff"/><path d="M65 78 L70 100 L75 78 Z" fill="#dff3ff"/><rect x="36" y="28" width="48" height="52" rx="12" fill="#2f6bff"/><rect x="42" y="66" width="16" height="14" rx="4" fill="#8e98ad"/><rect x="62" y="66" width="16" height="14" rx="4" fill="#8e98ad"/><path d="M60 38 l4 9 10 1-8 6 3 10-9-6-9 6 3-10-8-6 10-1z" fill="#ffd23f"/></svg>'};
  /* bonuses cycle: shuffled bag of all 3, no repeats until each has come up, never the same twice in a row */
  function pickBonus(){const K=['shield','laser','jet'];let st={};try{st=JSON.parse(localStorage.getItem('gf-bonbag')||'{}')||{};}catch(e){}
    let bag=Array.isArray(st.bag)?st.bag.filter(k=>K.includes(k)):[];
    if(!bag.length){bag=K.slice();for(let i=bag.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[bag[i],bag[j]]=[bag[j],bag[i]];}if(bag[bag.length-1]===st.last)bag.unshift(bag.pop());}
    const k=bag.pop();try{localStorage.setItem('gf-bonbag',JSON.stringify({bag,last:k}));}catch(e){}return k;}
  function buildPrize(RK){PRIZE.on=false;PRIZE.kind=null;PRIZE.cardT=0;PRIZE.g=null;if(!RK||!S.adv||S.adv.level>=4)return;
    const g=new T.Group();g.position.set(0,7.2,0);RK.g.add(g);const red=mat('#e2363f'),gold=mat('#ffd23f',true);
    add(GEO.box(1.1,1.0,1.1),red,0,0,0,g);add(GEO.box(1.22,0.22,1.22),red,0,0.5,0,g);add(GEO.box(0.2,1.04,1.14),gold,0,0,0,g);add(GEO.box(1.14,1.04,0.2),gold,0,0,0,g);add(GEO.box(0.22,0.26,1.26),gold,0,0.5,0,g);add(GEO.box(1.26,0.26,0.22),gold,0,0.5,0,g);
    for(const s of[-1,1]){const b=add(new T.TorusGeometry(0.2,0.07,8,16),gold,s*0.18,0.78,0,g);b.rotation.y=Math.PI/2;b.rotation.x=s*0.5;}
    g.visible=false;PRIZE.g=g;}

  // Level 4 (no next level): collecting every coin pauses the game, a gift box pops up in front of Pip, explodes,
  // shows the bonus card and loads it straight into Pip (shield / jet last 30 s here, the laser is one shot).
  const LIVE={g:null,pt:0,kind:null,boom:false};
  function prizeLive(){if(mode!=='play'||LIVE.g)return;mode='prize';LIVE.pt=0;LIVE.boom=false;LIVE.kind=pickBonus();
    const f=v3(Math.sin(pl.ry),0,Math.cos(pl.ry)),g=new T.Group();g.position.set(pl.p.x+f.x*2.3,pl.p.y+1.5,pl.p.z+f.z*2.3);world.add(g);
    const red=mat('#e2363f'),gold=mat('#ffd23f',true);add(GEO.box(0.9,0.8,0.9),red,0,0,0,g);add(GEO.box(1.0,0.18,1.0),red,0,0.42,0,g);add(GEO.box(0.16,0.84,0.94),gold,0,0,0,g);add(GEO.box(0.94,0.84,0.16),gold,0,0,0,g);
    g.scale.setScalar(0.01);LIVE.g=g;Audio.play('chime',1,1);toast('All coins! Bonus time!',1600,1);}
  function stepPrizeLive(dt){LIVE.pt+=dt;const g=LIVE.g,k=LIVE.pt;
    if(g&&!LIVE.boom){g.scale.setScalar(Math.min(1,k*2));g.rotation.y+=dt*(2+k*8);g.position.y+=Math.sin(k*40)*0.004*k;
      if(k>=0.9){LIVE.boom=true;const w=g.position.clone();world.remove(g);prizeBurst(w,LIVE.kind,'BONUS UNLOCKED');PRIZE.cardT=2.8;
        // sparkles stream from the box into Pip
        for(let i=0;i<26;i++){const to=v3(pl.p.x-w.x,pl.p.y+1-w.y,pl.p.z-w.z);puff(w.x+(Math.random()-0.5)*0.6,w.y+(Math.random()-0.5)*0.6,w.z+(Math.random()-0.5)*0.6,{add:true,v:[to.x*(1.6+Math.random()),to.y*(1.6+Math.random()),to.z*(1.6+Math.random())],drag:0.5,life:0.55+Math.random()*0.3,s:0.09,grow:0.3,c0:[1,0.95,0.6],c1:[0.5,0.8,1]});}}}
    if(LIVE.boom&&k>=3.6){LIVE.g=null;q('.gf-prize').classList.remove('on');PRIZE.cardT=0;mode='play';grantBonus(LIVE.kind,30);}}
  function grantBonus(kind,secs){S.adv.bonus=kind;bonusStart();BON.endT=runT+secs;burst(pl.p.x,pl.p.y+1,pl.p.z,14,'#ffe27a');
    toast(kind==='shield'?'Bubble Shield on!':kind==='laser'?'Mega Laser loaded: 6 shots — press Blast!':'Jet Flight: double jump, then hold Jump!',2200,1);}
  // ---------- PvP arena (2 to 6 players) ----------
  // The engine knows "me" plus the other Pips (ghosts). The page runs the match: seats, scores, countdown,
  // power-up timers and the portal bad guys (the host's iPad moves them, the others copy what it sends).
  function pvpInit(){
    PVP.on=false;PVP.pads=[];PVP.rshots=[];PVP.freeze=false;PVP.puppet=false;PVP.score='';PVP.pool=[];PVP.portal=null;if(PVP.big){PVP.big.remove();PVP.big=null;}root.classList.remove('gf-pvp');
    const A=S.adv;if(!A||!A.pvp)return;PVP.on=true;PVP.freeze=true;
    // power-up perches: glowing ring with the power-up floating over it
    A.pads.forEach((pd,i)=>{const shield=pd.k==='shield';const g=new T.Group();g.position.set(pd.x,pd.y,pd.z);world.add(g);
      const ring=add(GEO.cyl(1.15,1.15,0.06,32),glowM(shield?'#7fdcff':'#ffb34d',0.5),0,0.04,0,g,false);
      const item=new T.Group();item.position.y=1.35;g.add(item);
      if(shield){item.add(new T.Mesh(GEO.sph(0.62,24,16),new T.MeshStandardMaterial({color:lin('#8fd8ff'),emissive:lin('#2a7fd0'),emissiveIntensity:0.6,transparent:true,opacity:0.45,roughness:0.05,depthWrite:false})));add(GEO.sph(0.2,12,8),glowM('#ffffff',0.9),0,0,0,item,false);}
      else{add(GEO.box(0.52,0.62,0.26),mat('#3b6fd8'),0,0,0,item);add(GEO.box(0.3,0.16,0.28),mat('#ffd23f'),0,0.12,0.01,item);
        for(const sx of[-0.2,0.2]){add(GEO.cyl(0.11,0.13,0.55,12),mat('#c9d2e0'),sx,-0.02,-0.2,item);const c=add(GEO.cone(0.12,0.42,12),glowM('#5fc8ff',0.85),sx,-0.5,-0.2,item,false);c.rotation.x=Math.PI;}}
      if(WEAPONS[pd.k]){ring.material=glowM(WPN_COL[pd.k],0.5);while(item.children.length)item.remove(item.children[0]);wpnModel(pd.k,item);}
      PVP.pads.push({k:pd.k,g,item,ring,on:true});PVP.grabT[i]=0;});
    wpnReset();
    // the portal: a spinning purple ring over the middle that drops bad guys
    if(A.portal){const g=new T.Group();g.position.set(A.portal[0],A.portal[1],A.portal[2]);world.add(g);
      const ring=add(new T.TorusGeometry(2.2,0.22,12,40),glowM('#c58cff',0.9),0,0,0,g,false);ring.rotation.x=Math.PI/2;
      const ring2=add(new T.TorusGeometry(1.6,0.08,8,32),glowM('#ff6fae',0.8),0,0,0,g,false);ring2.rotation.x=Math.PI/2;
      const disc=add(new T.CircleGeometry(2.05,40),glowM('#2a0d4a',0.75),0,0,0,g,false);disc.rotation.x=Math.PI/2;disc.material.side=T.DoubleSide;
      PVP.portal={g,ring,ring2,disc};}
    // bad-guy pool: built with the level (so their 3D models load), parked asleep until the portal drops them
    enemies.forEach((e,i)=>{e.pvI=i;e.pvSleep=true;e.g.visible=false;PVP.pool.push(e);});
    // Asteroid Drift: the outer asteroids (incl. start pads) that crumble in sudden death
    PVP.doom=A.doomR?solids.filter(q=>q.src&&Math.abs(Math.hypot(q.base.x,q.base.z)-A.doomR)<1.2&&q.base.y<0.5):[];PVP.erupt=null;
    PVP.rocks=A.smash?solids.filter(q=>q.src&&q.kind!=='bounce'&&q.base.y<7):[];  // Asteroid Drift: every asteroid can be blasted apart
    const sb=document.createElement('div');sb.className='gf-pvpbig';root.appendChild(sb);PVP.big=sb;root.classList.add('gf-pvp');
    PVP.trail=pvpTrail(S.player.color);pvpSeat(0);}
  // ---------- PvP special weapons: Laser, homing Rocket, Flash grenade (see WEAPONS) ----------
  // Who decides a hit: the player who might get hit (their own iPad), like the normal rockets. The shooter's
  // iPad sends what happened ('wpn' events: laser warn/fire, rpg fire/lost/boom, flash throw) and every iPad
  // draws it; each iPad only ever checks the shots against its own Pip. A laser or rocket hit is lethal
  // (all hearts) unless a shield is up: then the shield takes it and breaks. A flash slows you for 3 s.
  const WPN_COL={laser:'#ff3355',rpg:'#ff8a1f',flash:'#e6dcff'};
  const WPN={k:null,ammo:0,charge:0,dir:null,cd:0,prev:false,lockId:null,lockT:0,nagT:0,missiles:[],nades:[],beams:[],slowT:0,beep:0,yHist:[],prevDash:0,btnHTML:null,el:{}};
  function wpnModel(k,item){
    if(k==='laser'){add(GEO.box(0.22,0.26,0.9),mat('#2b2f3a'),0,0,0,item);add(GEO.cyl(0.07,0.07,0.5,10),glowM('#ff3355',0.9),0,0.04,0.55,item,false).rotation.x=Math.PI/2;add(GEO.box(0.1,0.3,0.14),mat('#ff3355'),0,-0.22,-0.15,item);}
    else if(k==='rpg'){const tb=add(GEO.cyl(0.17,0.17,1.1,14),mat('#556b2f'),0,0,0,item);tb.rotation.x=Math.PI/2;const tip=add(GEO.cone(0.15,0.32,12),mat('#ff8a1f'),0,0,0.68,item);tip.rotation.x=Math.PI/2;add(GEO.box(0.08,0.26,0.1),mat('#2b2f3a'),0,-0.22,0.1,item);}
    else{add(GEO.sph(0.26,16,12),new T.MeshStandardMaterial({color:lin('#cfd6e0'),metalness:0.7,roughness:0.25}),0,0,0,item);add(GEO.cyl(0.27,0.27,0.07,18),glowM('#e6dcff',0.95),0,0,0,item,false);add(GEO.cyl(0.05,0.05,0.16,8),mat('#2b2f3a'),0,0.3,0,item);}}
  function wpnUI(){if(WPN.el.lock)return;const mk=(c,h)=>{const d=document.createElement('div');d.className=c;if(h)d.innerHTML=h;root.appendChild(d);return d;};
    WPN.el.lock=mk('gf-lock','<i></i><b>LOCK</b>');WPN.el.warn=mk('gf-mwarn','<i>➤</i><b>MISSILE!</b>');WPN.el.glitch=mk('gf-glitch');}
  function wpnBtn(){const b=q('.gf-fire');if(!b)return;if(WPN.btnHTML===null)WPN.btnHTML=b.innerHTML;
    if(!WPN.k){b.innerHTML=WPN.btnHTML;b.classList.remove('gf-wpn','charging','locked');delete b.dataset.w;b.style.removeProperty('--lock');return;}
    const W=WEAPONS[WPN.k];b.classList.add('gf-wpn');b.dataset.w=WPN.k;b.innerHTML='<span class="gf-wi">'+W.icon+'</span><span class="gf-wa">×'+WPN.ammo+'</span>';}
  function wpnGive(k){if(!WEAPONS[k])return;wpnUI();WPN.k=k;WPN.ammo=WEAPONS[k].ammo;WPN.charge=0;WPN.lockT=0;WPN.lockId=null;WPN.cd=0.3;wpnBtn();
    const gp=pl.p;burst(gp.x,gp.y+1,gp.z,14,WPN_COL[k]);Audio.play('charge',0.6,1.3);
    toast(k==='laser'?'⚡ LASER! Tap Blast: a red warning beam, then ZAP (3 shots)':k==='rpg'?'🚀 ROCKET! Keep a player in front of you until the target turns red, then Blast':'💥 FLASH GRENADE! Blast to throw it: slows everyone near it',2600);}
  function wpnDrop(){WPN.k=null;WPN.ammo=0;WPN.charge=0;WPN.lockId=null;WPN.lockT=0;wpnBtn();if(WPN.el.lock)WPN.el.lock.classList.remove('on','ready');}
  function wpnClear(){for(const b of WPN.beams)wpnBeamGone(b);for(const m of WPN.missiles)world.remove(m.o);for(const n of WPN.nades)world.remove(n.o);WPN.beams=[];WPN.missiles=[];WPN.nades=[];}
  function wpnReset(){wpnDrop();wpnClear();WPN.slowT=0;WPN.yHist=[];if(WPN.el.glitch)WPN.el.glitch.classList.remove('on');if(WPN.el.warn)WPN.el.warn.classList.remove('on');}
  const wpnMuzzle=()=>v3(pl.p.x+Math.sin(pl.ry)*0.6,pl.p.y+1.0,pl.p.z+Math.cos(pl.ry)*0.6);
  // a little aim help (like the blaster): toward the nearest player roughly in front, if nothing is in the way
  function wpnAim(o,cosMin,range){const f=v3(Math.sin(pl.ry),0,Math.cos(pl.ry));let best=null,bd=1e9;
    for(const[id,gh]of ghosts){const c=gh.m.position.clone();c.y+=0.9;const to=c.clone().sub(o),d=to.length();if(d>range||d<0.5)continue;const h=v3(to.x,0,to.z).normalize();if(h.dot(f)<cosMin)continue;if(camRay(o,c)<0.97)continue;if(d<bd){bd=d;best={id,c,dir:to.normalize()};}}
    return best;}
  function wpnBeam(o,d,len,warn,col){const b=beamObj(warn?'#ff2040':(col||'#ff3355'),warn?0.03:0.09);const a=v3(o[0],o[1],o[2]),e=a.clone().addScaledVector(v3(d[0],d[1],d[2]),len);b.set(a,e);
    if(warn){b.core.material.opacity=0.0;b.halo.material.opacity=0.35;}WPN.beams.push({b,life:warn?WEAPONS.laser.charge:0.35,max:warn?WEAPONS.laser.charge:0.35,warn});return b;}
  function wpnBeamGone(x){world.remove(x.b.g);const D=o=>{if(o&&o.dispose)o.dispose();};for(const m of new Set([x.b.core,x.b.halo])){D(m.material);if(!x.flash)D(m.geometry);}}
  const wpnLen=(o,d,range)=>{const a=v3(o[0],o[1],o[2]);return range*camRay(a,a.clone().addScaledVector(v3(d[0],d[1],d[2]),range));};
  const wpnScr=v=>{try{const p=v.clone().project(camera);return isFinite(p.x)&&isFinite(p.y)?p:null;}catch(e){return null;}};  // screen spot (null if not available)
  const R3=v=>[Math.round(v.x*1000)/1000,Math.round(v.y*1000)/1000,Math.round(v.z*1000)/1000];
  function wpnSend(m){if(hooks.onPvp)hooks.onPvp(Object.assign({t:'wpn'},m));}
  function wpnMissile(id,o,d,tgt,me,mine,col){const W=WEAPONS.rpg;const m=miniRocket();m.scale.setScalar(1.7);const p=v3(o[0],o[1],o[2]),dir=v3(d[0],d[1],d[2]).normalize();m.position.copy(p);world.add(m);m.lookAt(p.clone().add(dir));
    WPN.missiles.push({id,o:m,p,v:dir.multiplyScalar(W.speed),tgt,me,mine,lost:false,lostT:0,life:W.life,tr:pvpTrail(col||'#ff8a1f')});Audio.play('whoosh',0.8,0.8);
    if(me){toast('🚀 A rocket is locked on you! Dash or fly up to shake it!',2200);WPN.beep=0;}}
  function wpnNade(id,o,v,mine){const g=new T.Group();add(GEO.sph(0.2,12,8),new T.MeshStandardMaterial({color:lin('#cfd6e0'),metalness:0.7,roughness:0.25}),0,0,0,g);add(GEO.cyl(0.21,0.21,0.05,14),glowM('#e6dcff',0.95),0,0,0,g,false);
    g.position.set(o[0],o[1],o[2]);world.add(g);WPN.nades.push({id,o:g,v:v3(v[0],v[1],v[2]),mine,age:0});Audio.play('whoosh',0.5,1.4);}
  function shieldBreak(){const c=v3(pl.p.x,pl.p.y+1,pl.p.z);burst(c.x,c.y,c.z,26,'#8fd8ff');boom(c,0.8,6,4,5);Audio.play('crash',0.7,1.5);bonusClear();BON.kind='none';if(S.adv)S.adv.bonus='none';toast('🛡️ Your shield blocked it, and broke!',1800);}
  // a Laser or Rocket hit MY Pip: lethal unless my shield takes it (spawn protection still counts)
  function wpnStruck(by,k){if(mode!=='play'||PVP.freeze||pl.inv>0)return false;if(shieldUp()){shieldBreak();return true;}
    PVP.hitBy=by;PVP.lethal=true;pl.inv=0;burst(pl.p.x,pl.p.y+1,pl.p.z,20,k==='laser'?'#ff3355':'#ff8a1f');hurt(Math.max(1,pl.hp),false,null);PVP.lethal=false;PVP.hitBy=null;return true;}
  function wpnSlow(){const W=WEAPONS.flash;WPN.slowT=W.slow;wpnUI();WPN.el.glitch.classList.add('on');toast('💥 Flashed! You\'re slowed for 3 seconds',1600);Audio.play('buzzer',0.5,1.6);}
  // something another player did with a weapon (sent by their iPad, passed on by the page)
  function wpnRemote(m){if(!PVP.on||!m)return;const n=x=>Number.isFinite(+x)?+x:0,V=a=>Array.isArray(a)&&a.length===3?a.map(n):null;const o=V(m.o),d=V(m.d),id=String(m.id||'').slice(0,16);wpnUI();
    if(m.k==='laser'&&o&&d){const W=WEAPONS.laser,dl=Math.hypot(...d)||1,dn=d.map(x=>x/dl);
      if(m.st==='warn'){wpnBeam(o,dn,wpnLen(o,dn,W.range),true);Audio.play('pulsecharge',0.6,1.4);}
      else if(m.st==='fire'){const len=Math.min(W.range,Math.max(0.5,n(m.len)||W.range));wpnBeam(o,dn,len,false,m.col);Audio.play('laser',0.8,0.8);
        const c=v3(pl.p.x,pl.p.y+0.9,pl.p.z),a=v3(o[0],o[1],o[2]),dv=v3(dn[0],dn[1],dn[2]),tt=Math.max(0,Math.min(len,c.clone().sub(a).dot(dv)));
        const miss=a.addScaledVector(dv,tt).distanceTo(c);WPN.last={miss:+miss.toFixed(2),tt:+tt.toFixed(2),len:+len.toFixed(2),inv:+pl.inv.toFixed(2),mode,fr:PVP.freeze};if(miss<W.hitR)wpnStruck(m.by,'laser');}}
    else if(m.k==='rpg'){if(m.st==='fire'&&o&&d&&!WPN.missiles.some(x=>x.id===id))wpnMissile(id,o,d,String(m.tgt||''),!!m.me,false,m.col);
      else{const M=WPN.missiles.find(x=>x.id===id);if(!M)return;if(m.st==='lost'){M.lost=true;}else if(m.st==='boom'){const P=V(m.p);if(P)M.p.set(P[0],P[1],P[2]);wpnBoom(M);}}}
    else if(m.k==='flash'&&m.st==='throw'&&o){const v=V(m.v);if(v)wpnNade(id,o,v,false);}}
  function wpnBoom(M){const i=WPN.missiles.indexOf(M);if(i<0)return;WPN.missiles.splice(i,1);world.remove(M.o);boom(M.p,1.3,14,10,7);burst(M.p.x,M.p.y,M.p.z,14,'#ff8a1f');Audio.play('crash',0.8,0.9);}
  // my weapon, every frame while I hold one (fire = Blast held this frame)
  function wpnUse(dt,fire){const k=WPN.k,W=WEAPONS[k],press=fire&&!WPN.prev,play=mode==='play'&&!PVP.freeze,btn=q('.gf-fire');WPN.cd-=dt;
    if(k==='laser'){
      if(WPN.charge>0){WPN.charge-=dt;btn.classList.add('charging');if(!play){WPN.charge=0;btn.classList.remove('charging');return;}
        if(WPN.charge<=0){btn.classList.remove('charging');const o=wpnMuzzle(),d=WPN.dir,od=R3(o),dd=R3(d),len=wpnLen(od,dd,W.range);
          wpnBeam(od,dd,len,false,S.player.color);Audio.play('laser',0.9,0.8);wpnSend({k,st:'fire',o:od,d:dd,len:Math.round(len*100)/100});
          WPN.ammo--;WPN.cd=W.cd;if(WPN.ammo<=0)wpnDrop();else wpnBtn();}}
      else if(press&&play&&WPN.cd<=0){const o=wpnMuzzle(),t2=wpnAim(o,0.94,W.range);WPN.dir=t2?t2.dir:v3(Math.sin(pl.ry),0,Math.cos(pl.ry));pl.ry=Math.atan2(WPN.dir.x,WPN.dir.z);
        WPN.charge=W.charge;const od=R3(o),dd=R3(WPN.dir);wpnBeam(od,dd,wpnLen(od,dd,W.range),true);Audio.play('pulsecharge',0.7,1.4);wpnSend({k,st:'warn',o:od,d:dd});}}
    else if(k==='rpg'){const o=wpnMuzzle(),t2=play?wpnAim(o,W.cone,W.range):null;
      if(t2&&t2.id===WPN.lockId)WPN.lockT=Math.min(W.lock,WPN.lockT+dt);else{WPN.lockId=t2?t2.id:null;WPN.lockT=0;}
      const ready=!!t2&&WPN.lockT>=W.lock,L=WPN.el.lock;btn.style.setProperty('--lock',(WPN.lockT/W.lock).toFixed(3));btn.classList.toggle('locked',ready);
      if(t2){const sp=wpnScr(t2.c)||{x:0,y:0},r=root.getBoundingClientRect();L.style.left=((sp.x+1)/2*r.width)+'px';L.style.top=((1-sp.y)/2*r.height)+'px';L.style.setProperty('--lock',(WPN.lockT/W.lock).toFixed(3));L.classList.add('on');L.classList.toggle('ready',ready);
        if(ready&&!WPN.wasReady)Audio.play('ding',0.6,1.6);}else L.classList.remove('on','ready');WPN.wasReady=ready;
      WPN.nagT-=dt;
      if(press&&play){if(ready){const id=Math.random().toString(36).slice(2,9),od=R3(o),dd=R3(t2.dir);wpnMissile(id,od,dd,t2.id,false,true,S.player.color);wpnSend({k,st:'fire',id,o:od,d:dd,tgt:t2.id});WPN.ammo=0;wpnDrop();}
        else if(WPN.nagT<=0){WPN.nagT=1.5;Audio.play('tick',0.5,1);toast(t2?'Hold steady… locking on':'Turn toward a player to lock on',1200,1);}}}
    else if(k==='flash'&&press&&play){const o=wpnMuzzle(),f=v3(Math.sin(pl.ry),0,Math.cos(pl.ry)),v=f.multiplyScalar(W.throwV).add(v3(pl.v.x*0.4,W.up,pl.v.z*0.4)),id=Math.random().toString(36).slice(2,9);
      wpnNade(id,R3(o),R3(v),true);wpnSend({k,st:'throw',id,o:R3(o),v:R3(v)});WPN.ammo=0;wpnDrop();}}
  // every frame on every iPad: beams fade, rockets home in, grenades fly; my own Pip checks what hits it
  function wpnStep(dt){
    for(let i=WPN.beams.length-1;i>=0;i--){const x=WPN.beams[i];x.life-=dt;const f=Math.max(0,x.life/x.max);
      if(x.warn){x.b.halo.material.opacity=0.2+0.3*Math.abs(Math.sin(t*22));x.b.width(1+(1-f)*0.6);}else{x.b.core.material.opacity=0.95*f;x.b.halo.material.opacity=0.6*f;x.b.width(0.4+f);}
      if(x.life<=0){wpnBeamGone(x);WPN.beams.splice(i,1);}}
    const me=v3(pl.p.x,pl.p.y+0.9,pl.p.z),live=mode==='play'&&!PVP.freeze;
    // shaking a rocket: a dash, or a big height change in half a second (jetpack, bounce pad, drop)
    WPN.yHist.push([t,pl.p.y]);while(WPN.yHist.length&&WPN.yHist[0][0]<t-0.5)WPN.yHist.shift();const dy=WPN.yHist.length?Math.abs(pl.p.y-WPN.yHist[0][1]):0;
    const dashed=pl.dashT>0&&WPN.prevDash<=0;WPN.prevDash=pl.dashT;let warnM=null,wd=1e9;
    for(let i=WPN.missiles.length-1;i>=0;i--){const M=WPN.missiles[i],W=WEAPONS.rpg;M.life-=dt;
      if(!M.lost){let tp=null;if(M.me)tp=me;else{const gh=ghosts.get(M.tgt);if(gh){tp=gh.m.position.clone();tp.y+=0.9;}}
        if(!tp)M.lost=true;else{const want=tp.clone().sub(M.p).normalize(),cur=M.v.clone().normalize(),ang=Math.acos(Math.max(-1,Math.min(1,cur.dot(want))));
          if(ang>1e-3){const k2=Math.min(1,W.turn*dt/ang);cur.lerp(want,k2).normalize();}M.v.copy(cur).multiplyScalar(W.speed);}}
      else M.lostT+=dt;
      M.p.addScaledVector(M.v,dt);M.o.position.copy(M.p);M.o.lookAt(M.p.clone().add(M.v));if(Math.random()<dt*45)trailPuff(M.o,M.tr);
      if(M.me&&!M.lost&&live){const d2=M.p.distanceTo(me);
        if(d2<W.shakeR&&(dashed||dy>W.shake)){M.lost=true;wpnSend({k:'rpg',st:'lost',id:M.id});toast('Lock broken! 🎉',1200,1);Audio.play('whoosh',0.8,1.3);}
        else if(d2<W.hitR){wpnSend({k:'rpg',st:'boom',id:M.id,p:R3(M.p)});wpnBoom(M);wpnStruck(null,'rpg');continue;}
        if(d2<wd){wd=d2;warnM=M;}}
      if(M.life<=0||M.lostT>1.4||(M.life<W.life-0.15&&inSolid(M.p))){wpnBoom(M);continue;}}
    // incoming-rocket warning: an arrow at the screen edge pointing at it, and faster beeps as it gets close
    const WE=WPN.el.warn;if(WE){if(warnM){const sp=wpnScr(warnM.p)||{x:0,y:-1,z:0};let ax=sp.x,ay=sp.y;if(sp.z>1){ax=-ax;ay=-ay;}const ang=Math.atan2(-ay,ax);
        const r=root.getBoundingClientRect(),ex=r.width/2+Math.cos(ang)*r.width*0.4,ey=r.height/2+Math.sin(ang)*r.height*0.38;WE.style.left=ex+'px';WE.style.top=ey+'px';WE.firstChild.style.transform='rotate('+ang+'rad)';WE.classList.add('on');
        WPN.beep-=dt;if(WPN.beep<=0){Audio.play('blip',0.7,1.9);WPN.beep=Math.max(0.1,Math.min(0.6,wd/30));}}else WE.classList.remove('on');}
    for(let i=WPN.nades.length-1;i>=0;i--){const N=WPN.nades[i],W=WEAPONS.flash;N.age+=dt;N.v.y-=18*dt;const prev=N.o.position.clone();N.o.position.addScaledVector(N.v,dt);N.o.rotation.x+=dt*9;
      if(N.age>0.08&&inSolid(N.o.position)){N.o.position.copy(prev);N.v.y=Math.abs(N.v.y)*0.35;N.v.x*=0.55;N.v.z*=0.55;}
      if(N.age>=W.fuse||N.o.position.y<killY){const P=N.o.position;world.remove(N.o);WPN.nades.splice(i,1);
        const fl=add(GEO.sph(1,16,12),glowM('#ffffff',0.9),P.x,P.y,P.z,world,false);WPN.beams.push({b:{g:fl,core:fl,halo:fl,width(k){fl.scale.setScalar(W.radius*(1.6-k*0.6));}},life:0.35,max:0.35,warn:false,flash:true});
        boom(P,1,10,6,6);burst(P.x,P.y,P.z,24,'#e6dcff');Audio.play('crash',0.8,1.6);Audio.play('zap',0.6,1.2);
        if(!N.mine&&live&&P.distanceTo(me)<=W.radius)wpnSlow();}}
    if(WPN.slowT>0){WPN.slowT-=dt;if(WPN.slowT<=0&&WPN.el.glitch)WPN.el.glitch.classList.remove('on');}}
  // my seat: start pad i of n, facing the middle (seat -1 = waiting on the lookout for the next round)
  function pvpSeat(i){const A=S.adv;PVP.seat=i;const sp=i>=0&&A.seats[i]?A.seats[i]:(A.look||[0,8,-30]);
    PVP.spawn.set(sp[0],sp[1]+0.01,sp[2]);PVP.face=Math.atan2(-sp[0],-sp[2]);
    PVP.seatSolid=solids.find(q=>q.src&&Math.abs(q.base.x-sp[0])<0.6&&Math.abs(q.base.z-sp[2])<0.6&&Math.abs(q.base.y-sp[1])<0.6)||null;pvpPlace();}
  function pvpPlace(){if(PVP.seatSolid&&PVP.seatSolid.gone){const c=solids.find(q=>q.src&&!q.gone&&Math.abs(q.base.x)<0.5&&Math.abs(q.base.z)<0.5);
      const alt=c||solids.filter(q=>q.src&&!q.gone&&q.kind!=='bounce'&&!q.move&&q.base.y<7).sort((a,b)=>Math.hypot(a.base.x-PVP.spawn.x,a.base.z-PVP.spawn.z)-Math.hypot(b.base.x-PVP.spawn.x,b.base.z-PVP.spawn.z))[0];
      if(alt)PVP.spawn.set(alt.base.x,alt.base.y+0.01,alt.base.z);}pl.p.copy(PVP.spawn);pl.safe.copy(PVP.spawn);pl.v.set(0,0,0);pl.ground=null;pl.dashT=0;pl.airDash=false;
    pl.ry=PVP.face;yaw=PVP.face+Math.PI;camSnap();pl.inv=Math.max(pl.inv,1.2);camHold=0;}
  // new round: full hearts, no power-ups, back on my pad, portal bad guys gone
  function pvpReset(){PVP.falls=0;root.classList.remove('gf-ended');bonusClear();wpnReset();BON.kind='none';BON.endT=null;if(S.adv)S.adv.bonus='none';pl.hp=S.player.hp;pl.inv=0;runT=0;PVP.atk=null;
    for(const r of PVP.rshots)world.remove(r.o);PVP.rshots=[];for(const e of PVP.pool)pvpSleep(e);for(const q of[...PVP.doom,...PVP.rocks]){q.gone=false;q.g.visible=true;q.pvDoom=0;q.pvDoomed=false;q.pvShake=0;q.pvGrow=0;q.g.scale.setScalar(1);q.g.rotation.set(0,0,0);}PVP.erupt=null;pvpPlace();mode='play';q('.gf-end').classList.remove('on');root.classList.remove('gf-ended');lastHud='';}
  function pvpOps(){return[...ghosts.values()];}
  // rocket smoke trail in the shooter's colour, so you can see who is firing at you
  function pvpTrail(hex){const h=/^#[0-9a-f]{6}$/i.test(hex||'')?hex:'#ffffff',c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255);return[c,c.map(v=>v*0.45)];}
  function trailPuff(o,tr){puff(o.position.x,o.position.y,o.position.z,{v:[0,0.25,0],life:0.7,s:0.11,grow:2.2,c0:tr[0],c1:tr[1],op:0.7});}
  // my suit colour (PvP: the colour of my start pad)
  function setHeroColor(hex){if(!hex||hex===S.player.color)return;S.player.color=hex;const vis=pl.mesh.visible,gun=BON.gun&&BON.gun.parent===pl.mesh?BON.gun:null;
    scene.remove(pl.mesh);pl.mesh=makeHero(hex);pl.mesh.visible=vis;scene.add(pl.mesh);if(gun)pl.mesh.add(gun);PVP.trail=pvpTrail(hex);}
  function pvpOp(){for(const g of ghosts.values())return g;return null;}
  // big = countdown / Fight! in the middle; small = a banner low on the screen (you're out, waiting, ...)
  function pvpBig(txt,ms,small){const b=PVP.big;if(!b)return;b.textContent=txt||'';b.classList.toggle('small',!!small);b.classList.toggle('on',!!txt);PVP.bigT=ms?ms/1000:0;}
  function pvpShot(o,d,by,col){// another player's rocket, flying on MY screen: only it can hurt me
    const n=x=>Number.isFinite(+x)?+x:0;const p=v3(n(o[0]),n(o[1]),n(o[2])),dir=v3(n(d[0]),n(d[1]),n(d[2]));if(dir.length()<1e-3)return;dir.normalize();
    const sh=miniRocket();sh.position.copy(p);world.add(sh);sh.lookAt(p.clone().add(dir));
    PVP.rshots.push({o:sh,v:dir.multiplyScalar(24),life:1.3,by:by==null?null:String(by),tr:pvpTrail(col)});Audio.play('shoot',0.6,0.9);}
  // ---- portal bad guys ----
  function pvpSleep(e){e.pvSleep=true;e.pvDrop=0;e.pvNet=null;e.g.visible=false;}
  function pvpWake(e,x,z){// drop out of the portal and land at x,z
    if(!e.alive){e.alive=true;world.add(e.g);}e.hp=e.max;e.hit=0;e.pvSleep=false;e.g.visible=true;e.home.x=x;e.home.z=z;e.pos.set(x,(S.adv.portal?S.adv.portal[1]:9)-0.6,z);e.pvDrop=0.9;e.pvLand=e.home.y;e.pvNet=null;
    if(e.orb)orbReset(e);if(e.slug)slugReset(e);PVP.flash=0.6;Audio.play('whoosh',0.6,0.7);}
  function pvpSpawn(){// host only: next type in turn (robot, orb, slug), max 6 at once
    const live=PVP.pool.filter(e=>e.alive&&!e.pvSleep).length;if(live>=6)return -1;
    const order=['robot','drone','slime'];PVP.next=PVP.next||0;
    for(let k=0;k<3;k++){const ty=order[(PVP.next+k)%3];const e=PVP.pool.find(x=>x.type===ty&&(!x.alive||x.pvSleep));
      if(e){PVP.next=(PVP.next+k+1)%3;const R=(S.adv.deck||14)/2-2.5,a=Math.random()*Math.PI*2,r=Math.sqrt(Math.random())*R;pvpWake(e,Math.cos(a)*r,Math.sin(a)*r);return e.pvI;}}
    return -1;}
  function pvpSnap(){return PVP.pool.map(e=>{const on=e.alive&&!e.pvSleep;return on?[1,Math.round(e.home.x*100)/100,Math.round(e.home.z*100)/100,Math.round(e.pos.x*100)/100,Math.round(e.pos.z*100)/100]:[0];});}
  function pvpApply(list){if(!Array.isArray(list))return;list.forEach((s2,i)=>{const e=PVP.pool[i];if(!e||!Array.isArray(s2))return;const on=e.alive&&!e.pvSleep;
    if(s2[0]){if(!on)pvpWake(e,+s2[1]||0,+s2[2]||0);if(!e.pvDrop)(e.pvNet=e.pvNet||v3()).set(+s2[3]||0,0,+s2[4]||0);}
    else if(on){pop(e);}});}
  function stepPvp(dt){
    if(PVP.bigT>0){PVP.bigT-=dt;if(PVP.bigT<=0)pvpBig('');}
    stepArena(dt);
    const play=mode==='play'&&!PVP.freeze;
    wpnStep(dt);
    PVP.pads.forEach((P2,i)=>{P2.item.visible=P2.on;P2.item.rotation.y+=dt*1.6;P2.item.position.y=1.35+Math.sin(t*2+i)*0.15;P2.ring.material.opacity=P2.on?0.45+0.2*Math.sin(t*4):0.12;
      PVP.grabT[i]=Math.max(0,(PVP.grabT[i]||0)-dt);
      if(play&&P2.on&&PVP.grabT[i]<=0){const gp=P2.g.position;if(Math.hypot(pl.p.x-gp.x,pl.p.z-gp.z)<1.4&&pl.p.y>gp.y-0.6&&pl.p.y<gp.y+2.4){PVP.grabT[i]=0.6;if(hooks.onPvp)hooks.onPvp({t:'grab',i,k:P2.k});}}});
    if(PVP.portal){const P3=PVP.portal;P3.ring.rotation.z+=dt*1.2;P3.ring2.rotation.z-=dt*2;PVP.flash=Math.max(0,PVP.flash-dt);const k=1+0.08*Math.sin(t*3)+0.5*PVP.flash;P3.g.scale.set(k,1,k);P3.disc.material.opacity=0.6+0.35*PVP.flash;}
    // the other Pips wear a bubble while their shield is on, and get blue jet glow while flying
    for(const op of pvpOps()){const fx=op.fx|0;
      if(!op.bub){const b=new T.Mesh(GEO.sph(1.15,24,16),new T.MeshStandardMaterial({color:lin('#8fd8ff'),emissive:lin('#2a7fd0'),emissiveIntensity:0.5,transparent:true,opacity:0.22,depthWrite:false}));b.position.y=0.85;op.m.add(b);op.bub=b;
        const j=add(GEO.cone(0.18,0.7,12),glowM('#5fc8ff',0.8),0,-0.1,-0.25,op.m,false);j.rotation.x=Math.PI;op.jet=j;}
      op.bub.visible=!!(fx&1);op.jet.visible=!!(fx&2);if(fx&4&&Math.random()<dt*14){const P=op.m.position;puff(P.x+(Math.random()-.5),P.y+0.4+Math.random()*1.4,P.z+(Math.random()-.5),{v:[0,0.6,0],life:0.5,s:0.12,grow:1.5,c0:[0.85,0.75,1],c1:[0.5,0.3,1],op:0.85,add:true});}if(fx&2)op.jet.scale.set(1,0.7+Math.random()*0.6,1);}
    // host: every bad guy chases the nearest Pip (me or a friend)
    if(!PVP.puppet){const ps=[pl.p,...pvpOps().map(o=>o.m.position)];for(const e of PVP.pool){if(!e.alive||e.pvSleep)continue;let best=null,bd=1e9;for(const q2 of ps){const d=Math.hypot(q2.x-e.pos.x,q2.z-e.pos.z);if(d<bd){bd=d;best=q2;}}e.pvT=best;}}
    for(let i=PVP.rshots.length-1;i>=0;i--){const r=PVP.rshots[i];r.life-=dt;r.o.position.addScaledVector(r.v,dt);let dead=r.life<=0;
      if(Math.random()<dt*40)trailPuff(r.o,r.tr);
      if(!dead&&inSolid(r.o.position)){dead=true;burst(r.o.position.x,r.o.position.y,r.o.position.z,5,'#ff8a1f');}
      if(!dead)for(const e of PVP.pool){if(!e.alive||e.pvSleep)continue;const c=e.pos.clone();c.y+=e.r;if(c.distanceTo(r.o.position)<e.r+0.25){dead=true;burst(r.o.position.x,r.o.position.y,r.o.position.z,6,'#ff8a1f');break;}}
      if(!dead&&mode==='play'&&!PVP.freeze&&r.o.position.distanceTo(v3(pl.p.x,pl.p.y+0.9,pl.p.z))<0.9){dead=true;if(r.by){PVP.atk=r.by;PVP.atkT=t;}PVP.hitBy=r.by;const l=Math.hypot(r.v.x,r.v.z)||1;hurt(1,false,{x:r.v.x/l,z:r.v.z/l});PVP.hitBy=null;burst(r.o.position.x,r.o.position.y,r.o.position.z,8,shieldUp()?'#4dc3ff':'#ff8a1f');}
      if(dead){if(r.life>0)boom(r.o.position,0.6,5,4,3);world.remove(r.o);PVP.rshots.splice(i,1);}}}
  // ---- arena events (the host starts them on every iPad at the same moment) ----
  // Lava Forge: 2 s warning (rumble, embers, ring glows), then 3 s of eruption. Anyone on the low ring burns once.
  function pvpErupt(){PVP.erupt={warn:2,act:0,hit:false};toast('🌋 LAVA ERUPTION! Get up high!',1900,1);Audio.play('thud',0.9,0.6);}
  // Asteroid Drift sudden death: rock i shakes, then breaks apart and is gone until the next round.
  function pvpCrumble(i){const q=PVP.doom[i];if(!q||q.pvDoomed)return;q.pvDoomed=true;if(q.gone)return;q.pvDoom=1.3;Audio.play('thud',0.7,1.2);}
  // blastable asteroids: hit = a shake and dust, smash = it bursts apart, grow = it comes back (not after sudden death)
  function rockHit(i){const q=PVP.rocks[i];if(!q||q.gone)return;q.pvShake=0.22;burst(q.g.position.x,q.g.position.y+0.3,q.g.position.z,6,'#b8a690');}
  function rockSmash(i){const q=PVP.rocks[i];if(!q||q.gone)return;q.gone=true;q.g.visible=false;q.pvDoom=0;const P=q.g.position;burst(P.x,P.y,P.z,26,'#9c8b78');boom(v3(P.x,P.y,P.z),1.2,10,12,5);Audio.play('crash',0.7,1.1);if(pl.ground===q)pl.ground=null;}
  function rockGrow(i){const q=PVP.rocks[i];if(!q||!q.gone||q.pvDoomed)return;q.gone=false;q.g.visible=true;q.pvGrow=0.01;q.g.scale.setScalar(0.01);}
  function stepArena(dt){
    const E=PVP.erupt;if(E){      if(LV.volc)for(const v of LV.volc)if(Math.random()<dt*(E.act>0?40:8))puff(v.x,v.top+1,v.z,{v:[(Math.random()-.5)*8*v.s,(9+Math.random()*10)*v.s,(Math.random()-.5)*8*v.s],life:2,s:0.9*v.s,grow:1.6,c0:[1,0.8,0.25],c1:[0.9,0.2,0],op:1,add:true});
      if(E.warn>0){E.warn-=dt;if(Math.random()<dt*18){const a=Math.random()*Math.PI*2,r=(S.adv.ringR||12)+(Math.random()-.5)*5;puff(Math.cos(a)*r,0.2,Math.sin(a)*r,{v:[0,2.5,0],life:0.7,s:0.16,grow:1.6,c0:[1,0.6,0.1],c1:[1,0.2,0],op:0.9,add:true});}
        if(E.warn<=0){E.act=3;boom(v3(0,-1,0),2.2,18,22,8);Audio.play('crash',0.9,0.7);}}
      else if(E.act>0){E.act-=dt;for(let k=0;k<3;k++)if(Math.random()<dt*20){const a=Math.random()*Math.PI*2,r=Math.random()*((S.adv.ringR||12)+3);puff(Math.cos(a)*r,-0.5,Math.sin(a)*r,{v:[(Math.random()-.5)*2,5+Math.random()*4,(Math.random()-.5)*2],life:0.9,s:0.25,grow:1.8,c0:[1,0.75,0.2],c1:[0.9,0.15,0],op:0.95,add:true});}
        if(!E.hit&&mode==='play'&&!PVP.freeze&&pl.ground&&pl.ground.maxY<0.75){E.hit=true;PVP.hitBy=null;hurt(1,false,null);PVP.hitBy=null;burst(pl.p.x,pl.p.y+0.5,pl.p.z,12,'#ff8a1f');}
        if(E.act<=0)PVP.erupt=null;}}
    for(const q of PVP.rocks){if(q.pvShake>0){q.pvShake-=dt;q.g.rotation.set((Math.random()-.5)*0.15,0,(Math.random()-.5)*0.15);if(q.pvShake<=0)q.g.rotation.set(0,0,0);}
      if(q.pvGrow){q.pvGrow=Math.min(1,q.pvGrow+dt*2.5);q.g.scale.setScalar(q.pvGrow);if(q.pvGrow>=1)q.pvGrow=0;}}
    for(const q of PVP.doom){if(!q.pvDoom)continue;q.pvDoom-=dt;q.g.rotation.set((Math.random()-.5)*0.12,0,(Math.random()-.5)*0.12);
      if(q.pvDoom<=0){q.pvDoom=0;q.gone=true;q.g.visible=false;q.g.rotation.set(0,0,0);burst(q.base.x,q.base.y,q.base.z,22,'#9c8b78');boom(v3(q.base.x,q.base.y,q.base.z),1,8,10,4);if(pl.ground===q)pl.ground=null;}}}
  // a bad guy coming out of the portal (both host and copies)
  function stepDrop(e,dt){e.pvDrop=Math.max(0,e.pvDrop-dt);const k=1-e.pvDrop/0.9,top=(S.adv.portal?S.adv.portal[1]:9)-0.6;e.pos.y=top+(e.pvLand-top)*k*k;e.g.position.set(e.pos.x,e.pos.y,e.pos.z);e.g.rotation.y+=dt*6;
    if(!e.pvDrop){e.pos.y=e.pvLand;burst(e.pos.x,e.pos.y+0.2,e.pos.z,10,'#c58cff');Audio.play('land',0.6,0.9);}}
  // last coin finder: a gold light beam over the missing coin and an arrow at the top of the screen
  const BEAM={m:null,arrow:null};
  function stepCoinFinder(){const left=ADV.on?coins.filter(c=>!c.got):[];const el=q('.gf-coinarr');
    if(left.length!==1||mode!=='play'){if(BEAM.m)BEAM.m.visible=false;if(el)el.classList.remove('on');return;}
    const c=left[0].o.position;if(!BEAM.m||BEAM.m.parent!==world){BEAM.m=add(GEO.cyl(0.22,0.22,40,12),glowM('#ffd23f',0.35),0,0,0,world,false);}
    BEAM.m.visible=true;BEAM.m.position.set(c.x,c.y+20,c.z);BEAM.m.material.opacity=0.25+0.15*Math.sin(t*5);
    const fx=pl.p.x-camera.position.x,fz=pl.p.z-camera.position.z,tx=c.x-pl.p.x,tz=c.z-pl.p.z,d=Math.hypot(tx,tz);
    if(el){if(d<2.5){el.classList.remove('on');return;}const ang=Math.atan2(fx*tz-fz*tx,fx*tx+fz*tz);el.classList.add('on');el.style.setProperty('--a',(-ang)+'rad');el.querySelector('b').textContent=Math.round(d)+' m';}}
  function prizeShow(){if(S.adv&&S.adv.level===4){prizeLive();return;}if(!PRIZE.g||PRIZE.on)return;PRIZE.on=true;PRIZE.g.visible=true;PRIZE.g.scale.setScalar(0.01);toast('All coins! A prize appeared over the rocket!',2400,1);Audio.play('chime',1,1);}
  function stepPrize(dt){const P=PRIZE;if(P.g&&P.on&&P.g.visible){const s=Math.min(1,P.g.scale.x+dt*2.5);P.g.scale.setScalar(s);P.g.rotation.y+=dt*0.9;P.g.position.y=7.2+Math.sin(t*2)*0.25;}
    if(P.cardT>0){P.cardT-=dt;if(P.cardT<=0)q('.gf-prize').classList.remove('on');}}
  function prizeBreak(RK,force){const P=PRIZE;if(!P.g||!P.on||!P.g.visible)return;P.g.visible=false;P.kind=force||pickBonus();
    prizeBurst(P.g.getWorldPosition(v3()),P.kind,'LEVEL '+(S.adv.level+1)+' BONUS');P.cardT=3.0;}
  function prizeBurst(w,kind,label){for(let i=0;i<8;i++){const c=new T.Mesh(GEO.box(0.35+Math.random()*0.2,0.08,0.35+Math.random()*0.2),i%2?mat('#e2363f'):mat('#ffd23f',true));c.position.copy(w);world.add(c);
      ORB.dead.push({o:c,pos:w.clone(),v:v3((Math.random()-0.5)*9,2+Math.random()*5,(Math.random()-0.5)*9),w:v3(Math.random()*9,Math.random()*9,Math.random()*9),r:0.05,life:1.6,age:0,g:12});}
    burst(w.x,w.y,w.z,40,null);boom(w,1.2,14,0,6);Audio.play('fanfare',0.9,1);
    const el=q('.gf-prize'),[ti,de]=PRIZE_INFO[kind];el.innerHTML=PRIZE_SVG[kind]+'<div><div class="gf-prize-k">'+label+'</div>'+(S.adv?'<b class="gf-pt">'+ti+'</b>':'<canvas></canvas>')+'<p>'+de+'</p></div>';
    if(!S.adv){const cv=el.querySelector('canvas'),u=3,cw=(ti.length*6)*u+u,ch=8*u+2,c=cv.getContext('2d');cv.width=cw;cv.height=ch;cv.style.width=cw+'px';
    for(let i=0;i<ti.length;i++){const gl=LT_FONT[ti[i]]||0;for(let r=0;r<7;r++)for(let k=0;k<5;k++)if(Math.floor(gl/2**(34-r*5-k))%2){const x=(i*6+k)*u,y=r*u;c.fillStyle='rgba(10,6,30,.85)';c.fillRect(x+1,y+1,u,u);c.fillStyle='#ffd640';c.fillRect(x,y,u,u);}}}
    el.classList.add('on');q('.gf-toast').classList.remove('on');}
  function zig(mesh,half,y,w,seed,amp){const r=rng('z'+seed);const pts=[];for(let i=0;i<=ARC_S;i++){const u=i/ARC_S;const e=i===0||i===ARC_S?0:1;pts.push([-half+2*half*u,y+(r()-0.5)*2*amp*e,(r()-0.5)*2*amp*e]);}
    const a=mesh.geometry.attributes.position,arr=a.array;let o=0;const quad=(p,q,dy,dz)=>{const v=[[p[0],p[1]-dy,p[2]-dz],[p[0],p[1]+dy,p[2]+dz],[q[0],q[1]+dy,q[2]+dz],[p[0],p[1]-dy,p[2]-dz],[q[0],q[1]+dy,q[2]+dz],[q[0],q[1]-dy,q[2]-dz]];for(const x of v){arr[o++]=x[0];arr[o++]=x[1];arr[o++]=x[2];}};
    for(let i=0;i<ARC_S;i++){quad(pts[i],pts[i+1],w,0);quad(pts[i],pts[i+1],0,w);}
    for(let f=0;f<3;f++){const i=1+Math.floor(r()*(ARC_S-2)),p=pts[i],q=[p[0]+(r()-0.5)*0.8,p[1]+(r()-0.5)*1.1,p[2]+(r()-0.5)*0.8];quad(p,q,w*0.6,0);quad(p,q,0,w*0.6);}
    while(o<arr.length)arr[o++]=0;a.needsUpdate=true;}
  function mkArc(g,x,y){const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(new Float32Array(6*12*3),3));const m=new T.Mesh(geo,glowM('#d9b8ff',0.85));m.frustumCulled=false;m.position.set(x,y,0);g.add(m);return{m};}
  function sparkArc(A,k){const arr=A.m.geometry.attributes.position.array;let o=0;for(let f=0;f<6;f++){let p=[0,0,0];const a=Math.random()*6.28,up=0.2+Math.random()*0.6;
      for(let s2=0;s2<2;s2++){const q=[p[0]+Math.cos(a)*0.45*k+(Math.random()-0.5)*0.2,p[1]+up*0.4*k,p[2]+Math.sin(a)*0.45*k+(Math.random()-0.5)*0.2];const w=0.025;
        const v=[[p[0],p[1]-w,p[2]],[p[0],p[1]+w,p[2]],[q[0],q[1]+w,q[2]],[p[0],p[1]-w,p[2]],[q[0],q[1]+w,q[2]],[q[0],q[1]-w,q[2]]];for(const x of v){arr[o++]=x[0];arr[o++]=x[1];arr[o++]=x[2];}p=q;}}
    while(o<arr.length)arr[o++]=0;A.m.geometry.attributes.position.needsUpdate=true;}
  // ---------- Tesla field: swirling electric currents around each gravity-well orb ----------
  // Everything except the core is ONE additive mesh per orb with per-vertex colours (cheap on iPad):
  // 5 jagged currents (bright tip racing forward, violet trail fading out, forks peeling inward; one runs backwards),
  // an occasional forked bolt from the core out past the shell, a short horizontal glitch on the core,
  // and the "stand still" rule: the currents bulge toward a Pip who stays put, reach for him, then shock.
  const TF={SEG:20,R:2.4,L:3.1,N:8};TF.V=TF.N*(TF.SEG*18+48+12)+(9*12+48)+(10*12+48)+18;
  const tfTip=[1,0.93,1],tfMid=[0.78,0.55,1],tfTail=[0.42,0.12,0.78];
  function buildTesla(F,g){const geo=new T.BufferGeometry();F.tf={pos:new Float32Array(TF.V*3),col:new Float32Array(TF.V*3)};
    geo.setAttribute('position',new T.BufferAttribute(F.tf.pos,3));geo.setAttribute('color',new T.BufferAttribute(F.tf.col,3));
    const m=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,fog:false}));m.frustumCulled=false;g.add(m);F.tf.mesh=m;
    F.core=add(GEO.sph(0.5,18,12),glowM('#fff0ff',1),0,0,0,g,false);F.halo=add(GEO.sph(0.85,18,12),glowM('#b06bff',0.36),0,0,0,g,false);
    const j=rng('tesla'+F.x+'_'+F.z),sp=[3.6,4.2,-3.9,4.8,3.3,3.9,-4.4,4.5,3.1,-3.5];F.cur=[];
    for(let i=0;i<TF.N;i++){let n=[j()-0.5,(j()-0.5)*1.6,j()-0.5];const l=Math.hypot(...n)||1;n=n.map(x=>x/l);let u=Math.abs(n[1])<0.9?[0,1,0]:[1,0,0];
      u=[u[1]*n[2]-u[2]*n[1],u[2]*n[0]-u[0]*n[2],u[0]*n[1]-u[1]*n[0]];const lu=Math.hypot(...u);u=u.map(x=>x/lu);const v=[n[1]*u[2]-n[2]*u[1],n[2]*u[0]-n[0]*u[2],n[0]*u[1]-n[1]*u[0]];
      F.cur.push({u,v,r:TF.R*(0.8+0.055*i),w:sp[i]*(0.85+j()*0.3),th:j()*6.28,pre:(j()-0.5)*0.9,ph:j()*6.28,seed:0,jt:0});}
    F.nb=1+j()*2.5;F.bolt=0;F.bdir=[1,0,0];F.ng=0.6+j()*1.5;F.gl=0;F.reach=0;F.cdz=0;F.local=[0,0,0];}
  function stepTesla(F,dt){const P=F.tf.pos,Cc=F.tf.col;let o=0;const near3=Math.hypot(pl.p.x-F.x,pl.p.y-F.y,pl.p.z-F.z);
    const camD=Math.hypot(camera.position.x-F.x,camera.position.y-F.y,camera.position.z-F.z);const show=camD<60;F.tf.mesh.visible=F.core.visible=F.halo.visible=show;
    // stand-still rule (only the nearest orb reaches)
    const lp=[pl.p.x-F.x,pl.p.y+0.9-F.y,pl.p.z-F.z],dh=Math.hypot(lp[0],lp[2]);F.local=lp;
    const hunt=mode==='play'&&ADV.hunter===F&&ADV.still.t>S.adv.stillT;F.cdz-=dt;
    if(hunt&&F.cdz<=0){F.reach=Math.min(1,F.reach+dt/1.05);if(F.reach>0.25)tip('still','The current is reaching for you — move!',99999);}else F.reach=Math.max(0,F.reach-dt*2.5);
    if(F.reach>=1){Audio.play('teslazap',1,0.8);F.reach=0;F.cdz=1.2;ADV.still.t=0;const l=dh||1;hurt(1,false,{x:lp[0]/l,z:lp[2]/l});burst(pl.p.x,pl.p.y+1,pl.p.z,22,'#d9b8ff');tip('zap','Zap! The current hunts anyone who stands still. Keep moving!',99999);}
    if(!show)return;
    const V=(x,y,z,c,k)=>{P[o]=x;P[o+1]=y;P[o+2]=z;Cc[o]=c[0]*k;Cc[o+1]=c[1]*k;Cc[o+2]=c[2]*k;o+=3;};
    const zero=n=>{const e=o+n*3;for(;o<e;o++){P[o]=0;Cc[o]=0;}};
    const strip=(p,q,e,cp,cq,kp,kq)=>{V(p[0]-e[0],p[1]-e[1],p[2]-e[2],cp,kp);V(p[0]+e[0],p[1]+e[1],p[2]+e[2],cp,kp);V(q[0]+e[0],q[1]+e[1],q[2]+e[2],cq,kq);V(p[0]-e[0],p[1]-e[1],p[2]-e[2],cp,kp);V(q[0]+e[0],q[1]+e[1],q[2]+e[2],cq,kq);V(q[0]-e[0],q[1]-e[1],q[2]-e[2],cq,kq);};
    const seg=(p,q,w,cp,cq,kp,kq)=>{const d=[q[0]-p[0],q[1]-p[1],q[2]-p[2]];const dl=Math.hypot(...d)||1;let n=[(p[0]+q[0])/2,(p[1]+q[1])/2,(p[2]+q[2])/2];
      const dn=(n[0]*d[0]+n[1]*d[1]+n[2]*d[2])/(dl*dl);n=[n[0]-d[0]*dn,n[1]-d[1]*dn,n[2]-d[2]*dn];let nl=Math.hypot(...n);if(nl<1e-4){n=[0,1,0];nl=1;}n=n.map(x=>x/nl);
      const b=[(d[1]*n[2]-d[2]*n[1])/dl,(d[2]*n[0]-d[0]*n[2])/dl,(d[0]*n[1]-d[1]*n[0])/dl];strip(p,q,n.map(x=>x*w),cp,cq,kp,kq);strip(p,q,b.map(x=>x*w),cp,cq,kp,kq);};
    const mix=(a,b,k)=>[a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k,a[2]+(b[2]-a[2])*k];
    const pd=Math.hypot(...lp)||1,pdir=lp.map(x=>x/pd);
    // swirling currents
    for(const C of F.cur){C.th+=C.w*dt;if(t>C.jt){C.jt=t+0.045;C.seed=Math.random()*1e9;}const r=rng('c'+C.seed);
      const a=t*C.pre+C.ph,ca=Math.cos(a),sa=Math.sin(a);const ry=x=>[x[0]*ca+x[2]*sa,x[1],-x[0]*sa+x[2]*ca];const u=ry(C.u),v=ry(C.v),nn=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
      const sg=Math.sign(C.w),pts=[],dirs=[];
      for(let k=0;k<=TF.SEG;k++){const an=C.th-sg*k*TF.L/TF.SEG,c=Math.cos(an),s2=Math.sin(an);const d=[u[0]*c+v[0]*s2,u[1]*c+v[1]*s2,u[2]*c+v[2]*s2];
        let rad=C.r*(1+(r()-0.5)*(k?0.085:0.02));if(F.reach>0){const dd=d[0]*pdir[0]+d[1]*pdir[1]+d[2]*pdir[2];if(dd>0)rad+=F.reach*2.4*dd*dd*dd*dd;}
        const jn=(r()-0.5)*(k?0.16:0.03);pts.push([d[0]*rad+nn[0]*jn,d[1]*rad+nn[1]*jn,d[2]*rad+nn[2]*jn]);dirs.push(d);}
      const col=k=>{const f=1-k/TF.SEG;return[k<2?tfTip:k<6?mix(tfTip,tfMid,(k-2)/4):mix(tfMid,tfTail,(k-6)/(TF.SEG-6)),k<2?1.25:Math.pow(f,1.15)];};
      for(let k=0;k<TF.SEG;k++){const[c0,k0]=col(k),[c1,k1]=col(k+1);const p0=pts[k],p1=pts[k+1],m=[(p0[0]+p1[0])/2,(p0[1]+p1[1])/2,(p0[2]+p1[2])/2],ml=Math.hypot(...m)||1,pw=0.2*(1-0.4*k/TF.SEG);
        strip(p0,p1,[nn[0]*pw*0.6+m[0]/ml*pw*0.4,nn[1]*pw*0.6+m[1]/ml*pw*0.4,nn[2]*pw*0.6+m[2]/ml*pw*0.4],tfTail,tfTail,k0*0.45,k1*0.45);
        if(k>3&&r()<0.08){zero(12);continue;}seg(p0,p1,k<2?0.075:0.05*(1-0.6*k/TF.SEG),c0,c1,k0,k1);}
      for(let f=0;f<2;f++){const k=2+Math.floor(r()*(TF.SEG-5)),p=pts[k],d=dirs[k],[c0,k0]=col(k);const q1=[p[0]-d[0]*0.3+(r()-0.5)*0.2,p[1]-d[1]*0.3+(r()-0.5)*0.2,p[2]-d[2]*0.3+(r()-0.5)*0.2];
        const q2=[q1[0]-d[0]*0.22+(r()-0.5)*0.18,q1[1]-d[1]*0.22+(r()-0.5)*0.18,q1[2]-d[2]*0.22+(r()-0.5)*0.18];seg(p,q1,0.03,c0,c0,k0*0.9,k0*0.55);seg(q1,q2,0.022,c0,tfTail,k0*0.55,0);}
      const h=pts[0],h2=pts[1],tw=0.07+0.02*Math.sin(t*40+C.ph);seg([h[0]+(h[0]-h2[0])*0.6,h[1]+(h[1]-h2[1])*0.6,h[2]+(h[2]-h2[2])*0.6],h,tw,tfTip,tfTip,1.3,1.3);}
    // occasional forked strike from the core through the shell and just beyond
    F.nb-=dt;if(F.nb<=0){F.nb=1.3+Math.random()*2.4;F.bolt=0.2;if(near3<20&&mode==='play')Audio.play('teslazap',Math.max(0.15,1-near3/20)*0.8,0.9+Math.random()*0.25);const a=Math.random()*6.28,y=(Math.random()-0.5)*0.9;const l=Math.hypot(1,y);F.bdir=[Math.cos(a)/l,y/l,Math.sin(a)/l];}
    const jag=(A,B,n,w,amp,k0)=>{const r=rng('b'+Math.floor(t*22)+A[0]+B[2]);const pts=[A];for(let i=1;i<n;i++){const u2=i/n;pts.push([A[0]+(B[0]-A[0])*u2+(r()-0.5)*amp,A[1]+(B[1]-A[1])*u2+(r()-0.5)*amp,A[2]+(B[2]-A[2])*u2+(r()-0.5)*amp]);}pts.push(B);
      for(let i=0;i<n;i++)seg(pts[i],pts[i+1],w,tfTip,i>n-3?tfMid:tfTip,k0,k0*(i>n-3?0.7:1));
      for(let f=0;f<2;f++){const p=pts[2+Math.floor(r()*(n-3))];const q1=[p[0]+(r()-0.5)*0.9,p[1]+(r()-0.5)*0.9,p[2]+(r()-0.5)*0.9],q2=[q1[0]+(r()-0.5)*0.7,q1[1]+(r()-0.5)*0.7,q1[2]+(r()-0.5)*0.7];seg(p,q1,w*0.6,tfMid,tfMid,k0*0.8,k0*0.5);seg(q1,q2,w*0.45,tfMid,tfTail,k0*0.5,0);}};
    if(F.bolt>0){F.bolt-=dt;const B=F.bdir.map(x=>x*TF.R*1.6);jag([0,0,0],B,9,0.06,0.55,Math.min(1,F.bolt*8+0.3));}else zero(9*12+48);
    // reach toward a Pip who stands still
    if(F.reach>0.02){const S=pdir.map(x=>x*TF.R);const E=[S[0]+(lp[0]-S[0])*F.reach,S[1]+(lp[1]-S[1])*F.reach,S[2]+(lp[2]-S[2])*F.reach];jag(S,E,10,0.05+0.03*F.reach,0.35+0.4*F.reach,(0.5+0.5*F.reach)*(Math.floor(t*18)%3?1:0.35));}else zero(10*12+48);
    // core: brief horizontal electric glitch
    F.ng-=dt;if(F.ng<=0){F.ng=0.8+Math.random()*1.7;F.gl=0.13;}
    if(F.gl>0){F.gl-=dt;const cx=camera.position.x-F.x,cz=camera.position.z-F.z,cl=Math.hypot(cx,cz)||1,rx=-cz/cl,rz=cx/cl;
      for(let i=0;i<3;i++){const y=(Math.random()-0.5)*0.8,off=(Math.random()-0.5)*0.5,hw=0.55+Math.random()*0.45;strip([rx*(off-hw),y,rz*(off-hw)],[rx*(off+hw),y,rz*(off+hw)],[0,0.03,0],tfTip,[1,0.6,0.85],1,0.8);}
      F.core.scale.set(1.25,0.85,1.25);}else{zero(18);F.core.scale.setScalar(1+0.06*Math.sin(t*30+F.x));}
    F.halo.material.opacity=0.3+0.08*Math.sin(t*9+F.z)+(F.bolt>0?0.25:0);
    while(o<P.length){P[o]=0;Cc[o]=0;o++;}
    F.tf.mesh.geometry.attributes.position.needsUpdate=true;F.tf.mesh.geometry.attributes.color.needsUpdate=true;}
  // ================= The Deep: float drop + anti-gravity lift (level 3) =================
  // Zones (all from S.adv.deep):
  //   box  x0..x1 / z0..z1, from the lower tier (y) up to the deck (top): falling inside it = slow float down
  //   lift a column (x,z,r) from the lower tier to lift.top: rides you up at lift.speed, then hovers at the top
  // Outside the box, a fall past top-14 counts as falling off (like before). Under the lower tier too.
  function buildDeep(D){const L=D.lift,H=L.top-D.y;const g=new T.Group();g.position.set(L.x,D.y,L.z);world.add(g);
    const core=add(new T.CylinderGeometry(L.r,L.r,H,32,1,true),glowM('#9ef0ff',0.12),0,H/2,0,g,false);core.material.side=T.DoubleSide;
    const pad=add(new T.RingGeometry(L.r-0.5,L.r+0.15,40),glowM('#bff6ff',0.85),0,0.06,0,g,false);pad.rotation.x=-Math.PI/2;
    const hoops=[];for(let i=0;i<7;i++){const h=add(new T.TorusGeometry(L.r*0.92,0.06,6,40),glowM('#c9f7ff',0.6),0,i*H/7,0,g,false);h.rotation.x=Math.PI/2;hoops.push(h);}
    // drifting-down motes over the whole box: shows where you can float
    const motes=[];const fg=new T.Group();world.add(fg);for(let i=0;i<70;i++){const o=add(GEO.sph(0.07,5,3),glowM('#bfe9ff',0.7),D.x0+Math.random()*(D.x1-D.x0),D.y+Math.random()*(D.top-D.y),D.z0+Math.random()*(D.z1-D.z0),fg,false);motes.push(o);}
    ADV.deep={...D,g,hoops,motes,H};}
  function inDeepBox(D,p){return p.x>D.x0&&p.x<D.x1&&p.z>D.z0&&p.z<D.z1;}
  function inLift(D,p){const L=D.lift;return Math.hypot(p.x-L.x,p.z-L.z)<L.r&&p.y>D.y-1&&p.y<L.top+1.2;}
  // runs after gravity, before moving: float, lift, falling-off check. Jump and dash still work (they set v first).
  function deepStep(dt,gNow){const D=ADV.deep;ADV.lifting=false;ADV.floating=false;ADV.lost=false;if(!D)return;const p=pl.p,v=pl.v,L=D.lift;
    if(pl.ground)ADV.lastGY=p.y;
    const box=inDeepBox(D,p),lift=inLift(D,p);
    if(lift){ADV.lifting=true;
      // smooth start, steady climb, eases to a hover at the top
      const k=Math.max(0,Math.min(1,(L.top-p.y)/3)),want=L.speed*k;v.y+=(want-v.y)*Math.min(1,dt*(v.y<want?1.6:2.6));
      const dx=L.x-p.x,dz=L.z-p.z,d=Math.hypot(dx,dz);if(k>0.5&&d>L.r*0.7){const f=(d-L.r*0.7)*6*dt/d;v.x+=dx*f;v.z+=dz*f;}
      if(!ADV.tip.lift)tip('lift','Anti-gravity lift! Float up and enjoy the view. At the top, steer onto a platform.',99999);}
    else if(box&&!pl.ground&&p.y>D.y+0.4&&p.y<ADV.lastGY-0.8&&v.y<-D.fall){ADV.floating=true;
      v.y+=gNow*dt;v.y+=(-D.fall-v.y)*Math.min(1,dt*3);   // most of gravity is cancelled: a slow, smooth sink
      // guide toward the nearest lower platform if nothing is underneath
      let best=null,bd=1e9;for(const s of solids){if(s.maxY>D.y+3||s.maxY<D.y-1||s.gone)continue;const cx=Math.min(s.maxX-0.8,Math.max(s.minX+0.8,p.x)),cz=Math.min(s.maxZ-0.8,Math.max(s.minZ+0.8,p.z));const dd=Math.hypot(cx-p.x,cz-p.z);if(dd<bd){bd=dd;best=[cx,cz];}}
      if(best&&bd>0.3){v.x+=(best[0]-p.x)/bd*D.guide*dt;v.z+=(best[1]-p.z)/bd*D.guide*dt;}
      if(!ADV.tip.float)tip('float','Floating down to The Deep! Extra coins and bad guys down there. The glowing column lifts you back up.',99999);}
    else if(box&&!pl.ground&&p.y>D.y+0.4&&p.y<ADV.lastGY-0.8)ADV.floating=v.y<0;
    if(!pl.ground&&((!box&&!lift&&p.y<D.top-14)||p.y<D.y-8))ADV.lost=true;
    if((ADV.floating||ADV.lifting)&&Math.random()<dt*10)puff(p.x+(Math.random()-.5)*0.8,p.y+0.3,p.z+(Math.random()-.5)*0.8,{v:[0,ADV.lifting?0.8:1.4,0],life:0.7,s:0.06,grow:1.5,c0:[0.75,0.96,1],c1:[0.3,0.76,1],op:0.7,add:true});}
  function deepAnim(dt){const D=ADV.deep;if(!D)return;
    for(const h of D.hoops){h.position.y+=dt*D.lift.speed*0.9;if(h.position.y>D.H)h.position.y=0;h.material.opacity=0.6*Math.min(1,h.position.y/2,(D.H-h.position.y)/2);}
    for(const o of D.motes){o.position.y-=dt*1.1;if(o.position.y<D.y)o.position.y=D.top;}
    // camera pulls back for the scenic ride; a slow orbit while you just float
    const want=ADV.lifting?1.55:ADV.floating?1.3:1;ADV.camK+=(want-ADV.camK)*Math.min(1,dt*0.9);}
  function buildAdv(){
    if(ADV.tAmb){ADV.tAmb.stop();ADV.tAmb=null;}
    for(const L of ADV.lasers||[])if(L.fx)L.fx.dispose();
    const A=S.adv;ADV.on=!!A;ADV.debris=[];ADV.lasers=[];ADV.fields=[];ADV.rocks=[];ADV.phase=[];ADV.coll=[];ADV.shrink=[];ADV.after=[];ADV.drop=[];ADV.core=null;ADV.rocket=null;ADV.launch=0;ADV.tip={};ADV.sentries=[];ADV.gMul=1;ADV.emit=[];ADV.deep=null;ADV.camK=1;ADV.lifting=false;ADV.floating=false;ADV.lost=false;ADV.lastGY=0;
    if(!A)return;
    ADV.geo={ring:new T.RingGeometry(0.2,1.5,32),trail:new T.ConeGeometry(0.55,4.5,10,1,true),glow:new T.SphereGeometry(1.25,14,10)};
    let lo=0;for(const s of solids)lo=Math.min(lo,s.minY);if(S.theme.floor==='void')killY=lo-14;
    // special platform kinds
    for(const s of solids){const p=s.src;if(!p)continue;
      if(p.kind==='phase'){s.per=p.per;s.ph=p.ph;s.ghost=add(GEO.box(s.w,0.12,s.d),glowM('#7ff7ff',0.22),0,-0.06,0,s.g,false);s.ghost.visible=false;ADV.phase.push(s);}
      if(p.kind==='collapse'){s.grp=p.grp;s.row=p.row;s.warn=add(GEO.box(s.w*0.96,0.06,s.d*0.96),glowM('#ff3b1f',0.0),0,0.03,0,s.g,false);s.ct=-1;ADV.coll.push(s);}
      if(p.kind==='shrink'){s.w0=s.w;s.d0=s.d;s.per=p.per||6;s.ph=p.ph||0;s.min=p.min||0.4;s.p2=!!p.p2;s.k=1;s.rim=add(GEO.box(s.w+0.1,0.1,s.d+0.1),glowM('#ff4d6d',0),0,0.02,0,s.g,false);ADV.shrink.push(s);}
      if(p.drop){s.drop=true;ADV.drop.push(s);}
      if(p.after){s.after=true;s.gone=true;s.g.visible=false;ADV.after.push(s);}
    }
    // asteroid lanes: rideable rocks that slide sideways and wrap around
    for(const L of A.streams){for(let i=0;i<L.n;i++){const g=new T.Group();world.add(g);const vis=new T.Group();g.add(vis);const r=rockMesh(L.size*0.62,i+Math.round(L.x*7+L.z),vis);r.position.y=-0.55;
        const top=add(GEO.cyl(L.size*0.46,L.size*0.5,0.12,16),mat('#c9b8a6'),0,-0.04,0,vis);
        const s={w:L.size,h:1.2,d:L.size,base:v3(L.x,L.y,L.z),move:null,g,pad:null,kind:'rock',dx:0,dy:0,dz:0,static:false,crumbleT:-1,gone:false,back:0,minX:0,maxX:0,minY:0,maxY:0,minZ:0,maxZ:0,lane:L,i,vis,spin:(i%2?1:-1)*(0.4+0.2*(i%3))};
        setSolid(s,L.x,L.y,L.z);solids.push(s);ADV.rocks.push(s);}}
    // debris zones (warning ring on the floor before a meteor lands; drifting rocks glow before they cross)
    for(const d of A.debris)ADV.debris.push({...d,cd:1+Math.random()*d.every,live:[]});
    // laser gates
    for(const l of A.lasers){const g=new T.Group();g.position.set(l.x,l.y,l.z);if(l.axis==='z')g.rotation.y=Math.PI/2;world.add(g);
      const H=l.hgt+0.45,cx=l.len/2+0.35,lamps=[],tops=[];
      const copper=sty()==='real'?new T.MeshStandardMaterial({color:lin('#b8733a'),metalness:0.9,roughness:0.32}):mat('#c07a3a');const chrome=sty()==='real'?new T.MeshStandardMaterial({color:lin('#d9dde3'),metalness:1,roughness:0.18}):mat('#d9dde3');
      for(const sx of[-1,1]){const c=new T.Group();c.position.x=sx*cx;g.add(c);
        lamps.push(add(GEO.box(0.62,0.5,0.62),mat('#47d16a',true),0,0.25,0,c));
        add(GEO.cyl(0.13,0.15,H-0.55,14),copper,0,0.5+(H-0.55)/2,0,c);for(let k=1;k<=5;k++)add(new T.TorusGeometry(0.17,0.025,6,18),copper,0,0.5+(H-0.55)*k/6,0,c).rotation.x=Math.PI/2;
        const top=new T.Group();top.position.y=H;c.add(top);add(GEO.cyl(0.55,0.62,0.09,24),chrome,0,0,0,top);add(GEO.cyl(0.42,0.5,0.08,24),chrome,0,0.11,0,top);add(GEO.cyl(0.3,0.36,0.07,20),chrome,0,0.21,0,top);
        add(new T.TorusGeometry(0.6,0.07,8,28),chrome,0,-0.02,0,top,false).rotation.x=Math.PI/2;const orb=add(GEO.sph(0.22,12,10),glowM('#e2c8ff',0.9),0,0.32,0,top,false);tops.push(orb);}
      // Tesla fence: one branching arc per tier between the two coils, corona on each top orb
      const beams=[];for(let k=0;k<l.n;k++)beams.push({hb:l.n===1?l.hgt:0.35+(l.hgt-0.35)*k/(l.n-1)});const ex=cx-0.12;
      const fx=teslaFence({parent:g,spans:beams.map(b=>({a:[-ex,b.hb,0],b:[ex,b.hb,0],active:false})),terminals:[[-cx,H+0.32,0],[cx,H+0.32,0]],
        width:0.15,amplitude:0.075,maxOff:0.18,forks:3,jitterHz:13,coronaSize:1.8,seed:31415+ADV.lasers.length*7919});const sparks=[];
      ADV.lasers.push({...l,g,beams,lamps,tops,sparks,fx,cx,H,state:'off',zt:0});}
    // fields: low gravity columns and gravity wells
    for(const f of A.fields){const g=new T.Group();g.position.set(f.x,f.y,f.z);world.add(g);const F={...f,obj:g,parts:[]};
      if(f.type==='lowg'){const dn=f.down||0,H=f.h+dn;const col=add(new T.CylinderGeometry(f.r,f.r,H,40,1,true),glowM('#4dc3ff',0.09),0,(f.h-dn)/2-1,0,g,false);col.material.side=T.DoubleSide;
        const ring=add(new T.RingGeometry(f.r-0.25,f.r,48),glowM('#7fe0ff',0.6),0,-0.95,0,g,false);ring.rotation.x=-Math.PI/2;
        if(dn){const r2=add(new T.RingGeometry(f.r-0.25,f.r,48),glowM('#7fe0ff',0.45),0,-dn+0.08,0,g,false);r2.rotation.x=-Math.PI/2;}
        F.lo=-1-dn;for(let i=0;i<Math.round(22*H/f.h);i++){const a=Math.random()*6.28,rr=Math.random()*f.r*0.9;const o=add(GEO.sph(0.09,6,4),glowM('#bfefff',0.9),Math.cos(a)*rr,F.lo+Math.random()*H,Math.sin(a)*rr,g,false);F.parts.push(o);}}
      else buildTesla(F,g);
      ADV.fields.push(F);}
    if(A.deep)buildDeep(A.deep);
    // sentries (tracking-laser bosses)
    for(const e of enemies)if(e.attack==='laser'){e.las={st:'cool',tm:2.2,dir:v3(0,0,1),beam:beamObj('#ff2448',0.06)};e.las.beam.g.visible=false;ADV.sentries.push(e);
      const url='models/sentry-x9.glb';if(GLB.v[url])skinSentry(e,GLB.v[url]);else loadGLB(url).then(G=>{if(G&&e.alive&&e.g.parent&&!e.mdl)skinSentry(e,G);});}
    // minor orange robots -> Sprocket-S4 (all adventure levels, every difficulty)
    for(const e of enemies)if(e.type==='slime'&&!e.isBoss){if(GLB.v[SLUG_URL])skinSlug(e,GLB.v[SLUG_URL]);else loadGLB(SLUG_URL).then(G=>{if(G&&enemies.includes(e)&&!e.mdl&&e.alive)skinSlug(e,G);});}
    SLUG.slick=[];SLUG.melt=[];ORB.dead=[];
    for(const e of enemies)if(e.type==='drone'&&!e.isBoss){if(GLB.v[ORB_URL])skinOrb(e,GLB.v[ORB_URL]);else loadGLB(ORB_URL).then(G=>{if(G&&enemies.includes(e)&&!e.mdl)skinOrb(e,G);});}
    for(const e of enemies)if(e.type==='robot'&&!e.isBoss&&e.attack!=='laser'){if(GLB.v[SPR_URL])skinSprocket(e,GLB.v[SPR_URL]);else loadGLB(SPR_URL).then(G=>{if(G&&e.g.parent&&!e.mdl&&enemies.includes(e))skinSprocket(e,G);});}
    // the Dread-Eye
    if(A.core){const C=A.core;const g=new T.Group();g.position.set(C.x,C.y,C.z);world.add(g);
      const shell=add(GEO.sph(2.2,32,24),sty()==='real'?new T.MeshStandardMaterial({color:lin('#2a2f3d'),metalness:0.9,roughness:0.3}):mat('#3a3f55'),0,0,0,g);
      const eye=add(GEO.sph(1.0,24,16),mat('#ff2448',true),0,0,1.6,g,false);const eyeL=add(GEO.sph(1.5,20,14),glowM('#ff2448',0.35),0,0,1.6,g,false);
      const rings=[];for(let i=0;i<2;i++){const r=add(new T.TorusGeometry(3.1+i*0.7,0.16,10,56),mat(i?'#ff5fd2':'#7f8cff',true),0,0,0,g,false);r.rotation.x=1.1+i;rings.push(r);}
      const shield=add(GEO.sph(3.9,32,24),glowM('#4dc3ff',0.22),0,0,0,g,false);
      const nodes=C.nodes.map((n,i)=>{const ng=new T.Group();ng.position.set(n[0],n[1],n[2]);world.add(ng);const o=add(GEO.oct(0.7,0),mat('#4dfff0',true),0,0.9,0,ng);o.scale.y=1.6;
        add(GEO.cyl(0.6,0.8,0.3,16),mat('#3a3f4f'),0,0.15,0,ng);const halo=add(GEO.sph(1.15,16,12),glowM('#4dfff0',0.25),0,0.9,0,ng,false);
        const link=beamObj('#4dfff0',0.05);return{g:ng,o,halo,link,hp:3,alive:true,hit:0,c:v3(n[0],n[1]+0.9,n[2])};});
      const beams=[];
      ADV.core={...C,g,shell,eye,eyeL,rings,shield,nodes,beams,phase:1,hp:C.hp,max:C.hp,cd:2,ring:5,dropT:-1,hit:0,c:v3(C.x,C.y,C.z),floorY:C.beamY,pyTop:C.beamY+2.6,ringP:S.adv.ringP||5.5,ringV:S.adv.ringV||6.5,hitT:0};buildBoss(ADV.core);}
    // rocket goal
    if(A.rocket&&goal){goal.g.visible=false;const g=new T.Group();g.position.set(S.goal.x,S.goal.y,S.goal.z);world.add(g);
      const pad=add(GEO.cyl(2.2,2.4,0.24,32),mat('#3a3f4f'),0,0.12,0,g);add(new T.TorusGeometry(2.05,0.08,8,48),mat('#ffd23f',true),0,0.27,0,g,false).rotation.x=Math.PI/2;
      const R=new T.Group();g.add(R);const{flame}=buildShip(R);
      const dome=add(GEO.sph(3.2,28,20),glowM('#4dc3ff',0.18),0,2.6,0,g,false);dome.visible=A.lock!=='none';
      ADV.rocket={g,R,flame,dome,pad,base:R.position.y,landT:A.lock==='core'?-1:9};if(A.lock==='core'){R.visible=false;}}
    ADV.guards=S.goal?enemies.filter(e=>Math.hypot(e.home.x-S.goal.x,e.home.z-S.goal.z)<10&&Math.abs(e.y-S.goal.y)<4):[];
    buildPrize(ADV.rocket);
    if(ADV.rocket){const RK=ADV.rocket;if(GLB.v[SHIP_URL])skinShip(RK,GLB.v[SHIP_URL]);else loadGLB(SHIP_URL).then(G=>{if(G&&ADV.rocket===RK&&!RK.glb)skinShip(RK,G);});}
    if(A.level)setTimeout(()=>{if(S.adv===A)levelTitle(A.level,ADV_NAMES[A.level-1]);},350);
  }
  // shield/lock state of the rocket
  const rocketLocked=()=>{const A=S.adv;if(!A)return false;if(A.lock==='guards')return(ADV.guards||[]).some(e=>e.alive);if(A.lock==='boss')return!!(boss&&boss.alive);if(A.lock==='core')return!!(ADV.core&&ADV.core.phase<3);return false;};
  function tip(k,m,ms){const n=performance.now();if(ADV.tip[k]&&n-ADV.tip[k]<(ms||4000))return;ADV.tip[k]=n;toast(m,2200);}
  function reachGoal(){if(!S.adv||!S.adv.rocket){end(true);return;}
    if(rocketLocked()){tip('lock',S.adv.lock==='guards'?'Beat the guards first!':S.adv.lock==='boss'?'The rocket is locked! Beat '+((boss&&boss.name)||'the guard')+' first.':'Destroy the Core first!');return;}
    if(ADV.rocket&&ADV.rocket.landT>=0&&ADV.rocket.landT<1.5)return;
    mode='launch';ADV.launch=0;pl.v.set(0,0,0);emit('checkpoint');toast('3… 2… 1… Blast off!',2000);}
  function advPre(dt){if(!ADV.on)return;
    // asteroid lanes
    for(const s of ADV.rocks){const L=s.lane;const span=L.len;let off=((s.i/L.n)*span+t*L.speed)%span;if(off<0)off+=span;off-=span/2;
      const ox=s.g.position.x,oz=s.g.position.z;const x=L.axis==='x'?L.x+off:L.x,z=L.axis==='z'?L.z+off:L.z;
      const edge=Math.min(1,(span/2-Math.abs(off))/2.5);const wrap=Math.abs(x-ox)>span*0.5||Math.abs(z-oz)>span*0.5;
      setSolid(s,x,L.y,z);s.dx=wrap?0:x-ox;s.dz=wrap?0:z-oz;s.dy=0;s.gone=edge<0.3;s.vis.scale.setScalar(Math.max(0.05,edge));s.vis.rotation.y+=dt*s.spin;if(wrap&&pl.ground===s)pl.ground=null;}
    // shifting platforms: blink before they vanish, glowing outline while gone
    for(const s of ADV.phase){const u=((t+s.ph)%s.per+s.per)%s.per,onT=s.per*0.62;const on=u<onT,warn=on&&u>onT-0.9;
      if(on&&s.gone){if(over(s))continue;s.gone=false;}if(!on&&!s.gone){s.gone=true;if(pl.ground===s)pl.ground=null;}
      s.g.children.forEach(c=>{if(c!==s.ghost)c.visible=on&&!(warn&&Math.floor(t*10)%2===0);});s.ghost.visible=!on||warn;}
    // collapsing panels
    for(const s of ADV.coll){if(s.ct>=0){s.ct-=dt;s.warn.material.opacity=0.35+0.45*(Math.floor(t*(s.ct<0.4?16:7))%2);s.g.position.set(s.base.x+(Math.random()-.5)*0.08,s.base.y,s.base.z+(Math.random()-.5)*0.08);
        if(s.ct<0){s.ct=-1;s.gone=true;s.g.visible=false;s.back=5;s.g.position.copy(s.base);s.warn.material.opacity=0;burst(s.base.x,s.base.y-0.3,s.base.z,10,'#8a90a0');emit('break');if(pl.ground===s)pl.ground=null;}}
      else if(s.gone&&!ADV.collHold){s.back-=dt;if(s.back<=0){if(over(s))s.back=0.4;else{s.gone=false;s.g.visible=true;}}}}
    // shrinking platforms
    const p2=ADV.core&&ADV.core.phase===2;
    for(const s of ADV.shrink){let k=1;if(!s.p2||p2){const c=0.5+0.5*Math.cos((t/s.per)*Math.PI*2+s.ph);k=s.min+(1-s.min)*c;}
      const dk=k-s.k;s.k=k;s.w=s.w0*k;s.d=s.d0*k;setSolid(s,s.base.x,s.base.y,s.base.z);s.g.scale.set(k,1,k);s.rim.material.opacity=dk<-1e-4?0.5+0.4*Math.sin(t*14):0;}
    // fields: low gravity and pull
    ADV.gMul=1;let inLow=false;
    for(const F of ADV.fields){const dx=F.x-pl.p.x,dz=F.z-pl.p.z,d=Math.hypot(dx,dz);
      if(F.type==='lowg'){if(d<F.r&&pl.p.y>F.y-2&&pl.p.y<F.y+F.h){ADV.gMul=Math.min(ADV.gMul,F.g);inLow=true;}}
      else if(mode==='play'&&d<F.r&&Math.abs(pl.p.y-F.y)<7){const f=F.pull*(0.45+0.55*(1-d/F.r))*(pl.ground?0.45:1);const l=d||1;pl.v.x+=dx/l*f*dt-dz/l*f*0.35*dt;pl.v.z+=dz/l*f*dt+dx/l*f*0.35*dt;if(!ADV.tip.well)tip('well','A gravity well! Steer away from its pull.',99999);}}
    if(ADV.deep&&inLift(ADV.deep,pl.p))ADV.gMul=0;   // the lift does the work (deepStep)
    if(inLow&&!ADV.tip.low)tip('low','Low gravity! Your jumps go big and floaty.',99999);
  }
  function landed(s){if(s.kind==='collapse'&&s.ct<0&&!s.gone){s.ct=S.adv.collapseT;for(const o of ADV.coll)if(o!==s&&o.grp===s.grp&&o.row<s.row&&o.ct<0&&!o.gone)o.ct=0.35+Math.random()*0.15;if(!ADV.tip.coll)tip('coll','The floor is crumbling! Keep moving!',99999);}}
  function advPost(dt){if(!ADV.on)return;const play=mode==='play';
    // debris
    for(const D of ADV.debris){const inZone=Math.abs(pl.p.x-D.x)<D.w/2+4&&Math.abs(pl.p.z-D.z)<D.d/2+4&&Math.abs(pl.p.y-D.y)<8;
      if(play&&inZone){D.cd-=dt;if(D.cd<=0){D.cd=D.every*(0.7+Math.random()*0.6);
        if(D.kind==='fall'){const aim=Math.random()<0.55;let x=aim?pl.p.x+(Math.random()-.5)*1.5:D.x+(Math.random()-.5)*D.w,z=aim?pl.p.z+(Math.random()-.5)*1.5:D.z+(Math.random()-.5)*D.d;
            x=Math.max(D.x-D.w/2,Math.min(D.x+D.w/2,x));z=Math.max(D.z-D.d/2,Math.min(D.z+D.d/2,z));const y=topAt(x,z,D.y+1);
            if(y!==null){const ring=add(ADV.geo.ring,glowM('#ff3b1f',0.8),x,y+0.06,z,world,false);ring.rotation.x=-Math.PI/2;const rk=rockMesh(0.85,Math.floor(Math.random()*400));rk.position.set(x,y+18,z);
              const trail=add(ADV.geo.trail,glowM('#c9a27a',0.16),0,0,0,world,false);D.live.push({k:'fall',ring,rk,trail,x,y,z,tm:1.25});}}
          else{const s=Math.random()<0.5?-1:1;const along=(Math.random()-.5)*(D.axis==='x'?D.d:D.w)*0.8;const st=D.axis==='x'?v3(D.x-s*(D.w/2+3),D.y+0.95,D.z+along):v3(D.x+along,D.y+0.95,D.z-s*(D.d/2+3));
            const rk=rockMesh(0.75,Math.floor(Math.random()*400));rk.position.copy(st);const glow=add(ADV.geo.glow,glowM('#ff6a1a',0.0),0,0,0,world,false);glow.position.copy(st);
            const dir=D.axis==='x'?v3(s,0,0):v3(0,0,s);D.live.push({k:'drift',rk,glow,p:st.clone(),dir,warn:0.8,life:(D.axis==='x'?D.w:D.d)/D.speed+2,sp:D.speed});}}}
      for(let i=D.live.length-1;i>=0;i--){const L=D.live[i];let done=false;
        if(L.k==='fall'){L.tm-=dt;const k=Math.max(0,L.tm/1.25);L.rk.position.y=L.y+0.7+k*17.3;L.rk.rotation.x+=dt*1.6;L.rk.rotation.z+=dt*0.9;L.trail.position.set(L.x,L.rk.position.y+2.6,L.z);L.ring.scale.setScalar(0.4+0.6*(1-k));L.ring.material.opacity=0.45+0.45*(Math.floor(t*12)%2);
          if(L.tm<=0){done=true;burst(L.x,L.y+0.3,L.z,10,'#8a837a');burst(L.x,L.y+0.3,L.z,6,'#ff8a1f');emit('break');if(play&&Math.hypot(pl.p.x-L.x,pl.p.z-L.z)<1.35&&pl.p.y<L.y+1.6&&pl.p.y>L.y-0.6){const l=Math.hypot(pl.p.x-L.x,pl.p.z-L.z)||1;hurt(1,false,{x:(pl.p.x-L.x)/l||1,z:(pl.p.z-L.z)/l});}}}
        else{if(L.warn>0){L.warn-=dt;L.glow.material.opacity=0.55*(Math.floor(t*12)%2);}else{L.p.addScaledVector(L.dir,L.sp*dt);L.life-=dt;L.glow.material.opacity=0;L.glow.visible=false;}
          L.rk.position.copy(L.p);L.glow.position.copy(L.p);L.rk.rotation.z-=dt*2.2*L.dir.x;L.rk.rotation.x+=dt*2.2*L.dir.z;
          if(play&&L.warn<=0&&bodyPts().some(p=>p.distanceTo(L.p)<1.15)){hurt(1,false,{x:L.dir.x,z:L.dir.z});}
          if(L.life<=0)done=true;}
        if(done){for(const k of['ring','rk','trail','glow'])if(L[k])world.remove(L[k]);D.live.splice(i,1);}}}
    // laser gates
    for(const L of ADV.lasers){let on=true,warn=false,wk=0;if(L.off>0){const cyc=L.on+L.off;const lt=PVP.on?runT:t;const u=((lt+L.ph)%cyc+cyc)%cyc;on=u<L.on;warn=!on&&u>cyc-0.75;if(warn)wk=(u-(cyc-0.75))/0.75;}
      if(L.move){const k=Math.sin(t*L.move.speed)*L.move.dist;L.g.position.set(L.x+(L.move.axis==='x'?k:0),L.y,L.z+(L.move.axis==='z'?k:0));}
      const fl=Math.floor(t*14)%2,near=Math.hypot(pl.p.x-L.g.position.x,pl.p.z-L.g.position.z)<45;L.state=on?'on':warn?'warn':'off';
      // arcs only while the gate is dangerous; coils charge up (0.15 -> 1) during the yellow warning, stay low when safe
      L.fx.group.visible=near;if(near){L.beams.forEach((b,k)=>L.fx.setSpanActive(k,on));const ch=on?1:warn?0.15+0.85*wk:0.12;L.fx.setTerminalCharge(0,ch);L.fx.setTerminalCharge(1,ch);L.fx.update(dt);}
      for(const o of L.tops){o.material.opacity=on?0.95:warn?0.5+0.4*fl:0.35;o.scale.setScalar(on?1.3+0.2*Math.sin(t*40):1);}
      for(const m of L.lamps)m.material=mat(on?'#ff2448':warn?'#ffd23f':'#47d16a',true);
      if(on&&play){const gx=L.g.position.x,gz=L.g.position.z;const px=pl.p.x-gx,pz=pl.p.z-gz;const ax=L.axis==='z'?0:1,az=L.axis==='z'?1:0;
        const along=L.axis==='z'?-pz:px,perp=L.axis==='z'?px:pz;
        if(Math.abs(along)<L.len/2+0.2&&Math.abs(perp)<0.5){for(const b of L.beams){const hy=L.y+b.hb;if(pl.p.y<hy+0.14&&pl.p.y+1.55>hy-0.14){const sg=perp>=0?1:-1;hurt(1,false,L.axis==='z'?{x:sg,z:0}:{x:0,z:sg});tip('laser','Lasers! Wait for the green light.');break;}}}}}
    // Tesla coil sound: hum + crackle near the orbs, rising when one reaches for Pip
    {const wells=ADV.fields.filter(F=>F.tf);if(wells.length){if(!ADV.tAmb&&Audio.ready())ADV.tAmb=Audio.ambient('tesla');
      if(ADV.tAmb){let lv=0,rx=0;for(const F of wells){const d=Math.hypot(pl.p.x-F.x,pl.p.y-F.y,pl.p.z-F.z);lv=Math.max(lv,Math.max(0,1-d/14));rx=Math.max(rx,F.reach||0);}ADV.tAmb.tick(mode==='play'?lv:0,t,rx);}}}
    // stand-still tracker for the Tesla orbs
    if(!ADV.still)ADV.still={x:pl.p.x,z:pl.p.z,t:0};{const S2=ADV.still;if(mode!=='play'||!pl.ground||Math.hypot(pl.p.x-S2.x,pl.p.z-S2.z)>0.8){S2.x=pl.p.x;S2.z=pl.p.z;S2.t=0;}else S2.t+=dt;
      let best=null,bd=1e9;for(const F of ADV.fields)if(F.type==='well'){const d=Math.hypot(pl.p.x-F.x,pl.p.z-F.z);if(d<F.r&&Math.abs(pl.p.y-F.y)<7&&d<bd){bd=d;best=F;}}ADV.hunter=best;}
    // fields animation
    deepAnim(dt);
    for(const F of ADV.fields){if(F.type==='lowg'){const lo=F.lo==null?-1:F.lo;for(const o of F.parts){o.position.y+=dt*1.2;if(o.position.y>F.h-1)o.position.y=lo;}}
      else stepTesla(F,dt);}
    // patrols are moved in the enemy loop; sentry tracking laser
    for(const e of ADV.sentries){const B=e.las;if(!e.alive){B.beam.g.visible=false;continue;}const eyeP=v3(e.pos.x,e.pos.y+(e.eyeY||e.r*1.5),e.pos.z);const tgt=v3(pl.p.x,pl.p.y+0.9,pl.p.z);const want=tgt.clone().sub(eyeP).normalize();
      if(!play){B.beam.g.visible=false;continue;}B.tm-=dt;
      if(B.st==='cool'){B.beam.g.visible=false;if(B.tm<=0&&eyeP.distanceTo(tgt)<30&&!(ADV.deep&&(ADV.lifting||Math.abs(tgt.y-eyeP.y)>12))){B.st='aim';B.tm=S.adv.aimT;B.dir.copy(want);}}
      else if(B.st==='aim'){B.dir.lerp(want,Math.min(1,dt*2.4)).normalize();B.beam.g.visible=true;B.beam.width(0.35+0.25*(Math.floor(t*14)%2));B.beam.halo.visible=false;B.beam.set(eyeP,eyeP.clone().addScaledVector(B.dir,40));if(B.tm<=0){B.st='fire';B.tm=0.5;emit('shoot');}}
      else if(B.st==='fire'){B.beam.halo.visible=true;B.beam.width(1.6);const end=eyeP.clone().addScaledVector(B.dir,40);B.beam.set(eyeP,end);if(bodyNear(eyeP,end,0.75)){hurt(1,false,{x:B.dir.x,z:B.dir.z});}if(B.tm<=0){B.st='cool';B.tm=1.6+Math.random()*0.8;}}}
    // the Core
    const C=ADV.core;if(C){C.g.position.y=C.y+Math.sin(t*1.3)*0.35;C.c.set(C.x,C.g.position.y,C.z);C.rings.forEach((r,i)=>{r.rotation.z+=dt*(0.7+i*0.5);r.rotation.y+=dt*0.4*(i?1:-1);});
      const ang=Math.atan2(pl.p.x-C.x,pl.p.z-C.z);C.shell.rotation.y=ang;C.eye.position.set(Math.sin(ang)*1.6,0,Math.cos(ang)*1.6);C.eyeL.position.copy(C.eye.position);
      if(!C.mdl){if(C.hit>0){C.hit-=dt;C.eye.visible=Math.floor(C.hit*20)%2===0;}else C.eye.visible=true;}else if(C.hit>0)C.hit-=dt;
      for(const n of C.nodes){if(!n.alive)continue;n.o.rotation.y+=dt*2;if(n.hit>0){n.hit-=dt;n.o.visible=Math.floor(n.hit*20)%2===0;}else n.o.visible=true;n.link.g.visible=C.phase===1;if(C.phase===1){n.link.set(n.c,C.c);n.link.width(0.6+0.3*Math.sin(t*8));}}
      if(C.phase===1){C.shield.visible=true;C.shield.material.opacity=0.16+0.06*Math.sin(t*3);
        for(const B of C.beams){B.a+=dt*C.beamSpeed;const a=v3(C.x,C.floorY+0.55,C.z),b=v3(C.x+Math.cos(B.a)*C.beamR,C.floorY+0.55,C.z-Math.sin(B.a)*C.beamR);B.b.g.visible=true;B.b.set(a,b);B.b.width(1+0.25*Math.sin(t*12));
          if(play){const pt=v3(pl.p.x,C.floorY+0.55,pl.p.z);if(segDist(pt,a,b)<0.55&&pl.p.y<C.floorY+0.7&&pl.p.y>C.floorY-1.2){hurt(1,false,{x:-Math.sin(B.a),z:-Math.cos(B.a)});pl.v.y=Math.max(pl.v.y,8);tip('beam','Jump over the sweeping beams!');}}}}
      else for(const B of C.beams)B.b.g.visible=false;
      if(C.dropT>=0){C.dropT-=dt;for(const s of ADV.drop){s.g.visible=Math.floor(t*(C.dropT<0.8?14:6))%2===0;}
        if(C.dropT<0){C.dropT=-1;for(const s of ADV.drop){s.gone=true;s.g.visible=false;burst(s.base.x,s.base.y,s.base.z,30,'#8a90a0');if(pl.ground===s)pl.ground=null;}emit('break');}}
      stepBoss(C,dt,play);
      if(C.phase===3){C.defT+=dt;if(!C.mdl||C.defT>2.1){C.g.position.y-=dt*1.5;C.g.rotation.z+=dt*0.8;}if(Math.random()<dt*8)burst(C.x+(Math.random()-.5)*4,C.g.position.y+(Math.random()-.5)*4,C.z+(Math.random()-.5)*4,8,null);}}
    // escape rocket lands once the Core is down
    const RK=ADV.rocket;if(RK){RK.dome.visible=rocketLocked()&&S.adv.lock!=='core';if(RK.dome.visible)RK.dome.material.opacity=0.14+0.06*Math.sin(t*3);
      if(RK.landT>=0&&RK.landT<1.5){RK.landT+=dt;const k=Math.min(1,RK.landT/1.5);RK.R.visible=true;RK.R.position.y=RK.base+(1-k)*(1-k)*28;RK.flame.visible=k<1;RK.flame.scale.setScalar(0.8+Math.random()*0.5);}
      if(mode==='launch')stepLaunch(RK,dt);}
  }
  // ================= Dread-Eye boss + Orbital drones (Level 4 finale) =================
  // models/dread-eye-boss.glb (Idle, Charge loop; Hit, Defeat once) sits at the core;
  // models/orbital-drone.glb is cloned for the two flanking drones (Idle, Charge loop; Pulse, Hit once).
  // Each character gets its own skeleton copy and AnimationMixer. If a model can't load, the old
  // core visuals / a simple stand-in drone are used and every attack still works.
  const BOSS_URL='models/dread-eye-boss.glb',DRONE_URL='models/orbital-drone.glb';
  const BFX={uT:{value:0}};
  // one additive, vertex-coloured ribbon mesh in world space for bolts, crackles and arcs
  function mkRibbon(maxV){const geo=new T.BufferGeometry(),pos=new Float32Array(maxV*3),col=new Float32Array(maxV*3);geo.setAttribute('position',new T.BufferAttribute(pos,3));geo.setAttribute('color',new T.BufferAttribute(col,3));
    const m=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,fog:false}));m.frustumCulled=false;world.add(m);
    const R={m,o:0,begin(){R.o=0;},V(x,y,z,c,k){if(R.o>=pos.length)return;pos[R.o]=x;pos[R.o+1]=y;pos[R.o+2]=z;col[R.o]=c[0]*k;col[R.o+1]=c[1]*k;col[R.o+2]=c[2]*k;R.o+=3;},
      strip(p,q,e,c0,c1,k0,k1){R.V(p.x-e.x,p.y-e.y,p.z-e.z,c0,k0);R.V(p.x+e.x,p.y+e.y,p.z+e.z,c0,k0);R.V(q.x+e.x,q.y+e.y,q.z+e.z,c1,k1);R.V(p.x-e.x,p.y-e.y,p.z-e.z,c0,k0);R.V(q.x+e.x,q.y+e.y,q.z+e.z,c1,k1);R.V(q.x-e.x,q.y-e.y,q.z-e.z,c1,k1);},
      seg(p,q,w,c0,c1,k0,k1){const d=v3(q.x-p.x,q.y-p.y,q.z-p.z),l=d.length()||1;let n=Math.abs(d.y/l)<0.9?v3(-d.z,0,d.x):v3(1,0,0);n.normalize().multiplyScalar(w);const b=v3(d.y*n.z-d.z*n.y,d.z*n.x-d.x*n.z,d.x*n.y-d.y*n.x).multiplyScalar(1/l);R.strip(p,q,n,c0,c1,k0,k1);R.strip(p,q,b,c0,c1,k0,k1);},
      end(){for(let i=R.o;i<pos.length;i++){pos[i]=0;col[i]=0;}geo.attributes.position.needsUpdate=true;geo.attributes.color.needsUpdate=true;}};return R;}
  const cW=[1,1,1],cV=[0.62,0.45,1],cB=[0.35,0.55,1],cR=[1,0.12,0.2],cO=[1,0.55,0.15];
  // jagged bolt from a to b with branches; returns the main path points
  function bolt(R,a,b,w,k,nb,seed){const r=rng('bolt'+seed),n=12,pts=[a];const d=v3(b.x-a.x,b.y-a.y,b.z-a.z),L=d.length();
    for(let i=1;i<n;i++){const u=i/n,amp=Math.min(1.4,L*0.07)*Math.sin(u*Math.PI);pts.push(v3(a.x+d.x*u+(r()-0.5)*amp,a.y+d.y*u+(r()-0.5)*amp*0.6,a.z+d.z*u+(r()-0.5)*amp));}pts.push(b);
    for(let i=0;i<n;i++)R.seg(pts[i],pts[i+1],w,cW,cW,k,k);for(let i=0;i<n;i++)R.seg(pts[i],pts[i+1],w*3.2,cV,cB,k*0.5,k*0.45);
    for(let j=0;j<nb;j++){let p=pts[2+Math.floor(r()*(n-4))];const dir=v3((r()-0.5)*2,(r()-0.7)*1.4,(r()-0.5)*2).normalize();for(let s=0;s<3;s++){const q=v3(p.x+dir.x*0.8+(r()-0.5)*0.5,p.y+dir.y*0.8+(r()-0.5)*0.5,p.z+dir.z*0.8+(r()-0.5)*0.5);R.seg(p,q,w*0.55,cW,cV,k*0.8*(1-s/3),k*0.6*(1-(s+1)/3));p=q;}}
    return pts;}
  function bossMats(inner,G){const mats={},cache=new Map();inner.traverse(o=>{if(!o.isMesh)return;o.castShadow=true;o.receiveShadow=false;o.frustumCulled=false;const m0=o.material;if(!cache.has(m0)){const m=m0.clone();m.userData.base=m.emissiveIntensity||1;cache.set(m0,m);
        // flame/plasma/lightning ribbons: vertex wobble + flicker (shader distortion); pupil and armour stay untouched
        if(/Molten|Plasma|Lightning/.test(m.name||'')){m.onBeforeCompile=sh=>{sh.uniforms.uT=BFX.uT;sh.vertexShader='uniform float uT;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n  transformed += normal*(sin(position.x*7.0+uT*11.0)*0.035+sin(position.y*9.0-uT*13.0)*0.03);');};m.customProgramCacheKey=()=>'gfwobble';m.needsUpdate=true;}
        (mats[m.name]=mats[m.name]||[]).push(m);}o.material=cache.get(m0);});return mats;}
  function fitModel(holder,inner,size){holder.updateMatrixWorld(true);let b=new T.Box3().setFromObject(inner),s=b.getSize(v3()),h=Math.max(s.x,s.y,s.z)/2||1;const k=size/h;inner.scale.setScalar(k);holder.updateMatrixWorld(true);
    b=new T.Box3().setFromObject(inner);const c=b.getCenter(v3()),hp=holder.getWorldPosition?holder.getWorldPosition(v3()):holder.position.clone();inner.position.x-=c.x-hp.x;inner.position.y-=c.y-hp.y;inner.position.z-=c.z-hp.z;return k;}
  function rigOnce(inner,G,g,once){const P=rigPlayer(inner,G,g);P.fire=(n,f)=>{if(P.cur===n)P.cur=null;P.play(n,f);};for(const n of once){const a=P.acts[n];if(a){a.setLoop(T.LoopOnce,1);a.clampWhenFinished=true;}}P.driven=true;return P;}
  function skinBoss(C,G){try{const holder=new T.Group();C.g.add(holder);const inner=T.SkeletonUtils.clone(G.scene);holder.add(inner);
      // fit the whole model (orbit ribbons included) inside the shield: largest half-extent 3.5 m
      const k=fitModel(holder,inner,3.5);C.mats=bossMats(inner,G);C.P=rigOnce(inner,G,holder,['Hit','Defeat']);C.holder=holder;C.inner=inner;C.sc=k;
      inner.traverse(o=>{if(o.name==='FireOrbit')C.boneFire=o;if(o.name==='PlasmaOrbit')C.bonePlasma=o;if(o.name==='Eye'&&!o.isMesh)C.boneEye=o;});
      for(const o of[C.shell,C.eye,C.eyeL,...C.rings])o.visible=false;C.mdl=true;C.shieldR=3.9;}catch(e){console.warn('Boss model off',e);}}
  function skinDrone(D,G){try{const holder=new T.Group();D.g.add(holder);const inner=T.SkeletonUtils.clone(G.scene);holder.add(inner);
      // drone body is a third of the boss height (boss half-size 3.5 m -> drone half-size about 1.17 m)
      fitModel(holder,inner,3.5/3);
      bossMats(inner,G);inner.traverse(o=>{if(o.isMesh)o.castShadow=false;});D.P=rigOnce(inner,G,holder,['Pulse','Hit']);D.holder=holder;D.inner=inner;inner.traverse(o=>{if(o.name==='PulseOrigin'&&!o.isMesh)D.origin=o;});
      D.stand.visible=false;D.mdl=true;}catch(e){console.warn('Drone model off',e);}}
  function buildBoss(C){const A=C;C.mdl=false;C.atk={st:'rest',tm:2.5,q:0,tgt:v3(),hit:false,seed:0,k:0};C.glow=0;C.fx=mkRibbon(3000);C.defT=-1;C.arcT=1;C.shieldR=3.9;
    // sparks: a small pooled Points cloud around the flame / plasma orbits
    const N=48,sp=new Float32Array(N*3),sc=new Float32Array(N*3),geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(sp,3));geo.setAttribute('color',new T.BufferAttribute(sc,3));
    C.sparks={pts:new T.Points(geo,new T.PointsMaterial({size:0.22,vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending})),p:[],pos:sp,col:sc,N};C.sparks.pts.frustumCulled=false;world.add(C.sparks.pts);
    for(let i=0;i<N;i++)C.sparks.p.push({x:0,y:-999,z:0,vx:0,vy:0,vz:0,life:0,c:cO});
    // two flanking drones above the side platforms
    C.drones=[-1,1].map((sd,i)=>{const g=new T.Group();g.position.set(C.x+sd*10,C.pyTop+3.4,C.z);world.add(g);
      const stand=new T.Group();g.add(stand);add(GEO.sph(0.65,18,12),mat('#1c1a2e'),0,0,0,stand);add(GEO.sph(0.28,12,10),mat('#ff2448',true),0,0,0.55,stand,false);add(GEO.cyl(0.18,0.1,0.25,12),mat('#ff2448',true),0,-0.7,0,stand,false);
      const mark=add(new T.RingGeometry(0.3,1.1,40),glowM('#ff2448',0),0,0,0,world,false);mark.rotation.x=-Math.PI/2;
      const pre=add(new T.CylinderGeometry(1,1,0.24,64,1,true),glowM('#ff2448',0),0,0,0,world,false);pre.material.side=T.DoubleSide;
      return{side:sd,g,stand,mark,pre,base:g.position.clone(),st:'idle',tm:0,next:2+i*C.ringP/2,src:v3(),P:null,mdl:false,origin:null,fall:0};});
    C.lrings=[];
    const B=GLB.v[BOSS_URL];if(B)skinBoss(C,B);else loadGLB(BOSS_URL).then(G=>{if(G&&ADV.core===C&&!C.mdl)skinBoss(C,G);});
    const Dg=GLB.v[DRONE_URL];if(Dg)for(const D of C.drones)skinDrone(D,Dg);else loadGLB(DRONE_URL).then(G=>{if(G&&ADV.core===C)for(const D of C.drones)if(!D.mdl)skinDrone(D,G);});}
  // ring plane: arena floor while it exists (phase 1), the platform tops after it drops
  const ringPlane=C=>C.phase>=2&&C.dropT<0?C.pyTop:C.floorY;
  function droneOrigin(D){if(D.origin&&D.inner){D.g.updateMatrixWorld(true);return D.origin.getWorldPosition(v3());}return v3(D.g.position.x,D.g.position.y-0.8,D.g.position.z);}
  function stepBoss(C,dt,play0){BFX.uT.value=t;const R=C.fx;R.begin();const play=play0&&Math.hypot(pl.p.x-C.x,pl.p.z-C.z)<19&&pl.p.y>C.floorY-5&&pl.p.y<C.floorY+16;C.inArena=play;
    const face=Math.atan2(pl.p.x-C.x,pl.p.z-C.z);if(C.holder&&C.phase<3){let da=face-C.holder.rotation.y;da=Math.atan2(Math.sin(da),Math.cos(da));C.holder.rotation.y+=da*Math.min(1,dt*3);}
    // ---- lightning strikes from the core ----
    const A=C.atk,hpLow=C.phase===2&&C.hp<=C.max*0.5,ringSoon=C.drones.some(D=>(D.st==='idle'&&D.next<0.9)||D.st==='charge');
    if(!play&&A.st!=='rest'){A.st='rest';A.tm=1.5;A.q=0;}
    if(C.phase<3&&play){A.tm-=dt;
      if(A.st==='rest'&&A.tm<=0){if(ringSoon)A.tm=0.35;else{A.q=hpLow?3:1;A.st='warn';A.tm=0.8;A.k=0;lockTarget(C);}}
      else if(A.st==='warn'){A.k=Math.min(1,A.k+dt/0.8);if(A.tm<=0){A.st='strike';A.tm=0.18;A.hit=false;A.seed=Math.random()*1e9;Audio.play('teslazap',1,0.75);burst(A.tgt.x,A.tgt.y+0.3,A.tgt.z,18,'#c9b8ff');}}
      else if(A.st==='strike'){if(!A.hit&&A.tm>0.05){const a=coreMuzzle(C);if(bodyNear(a,A.tgt,0.5)||(Math.hypot(pl.p.x-A.tgt.x,pl.p.z-A.tgt.z)<1.1&&pl.p.y<A.tgt.y+1.8&&pl.p.y+1.6>A.tgt.y-0.3)){A.hit=true;const dx=pl.p.x-A.tgt.x,dz=pl.p.z-A.tgt.z,l=Math.hypot(dx,dz)||1;hurt(1,false,{x:dx/l,z:dz/l});tip('bolt','Watch for the crackling spot and move away!');}}
        if(A.tm<=0){A.q--;if(A.q>0){A.st='warn';A.tm=0.8;A.k=0.6;lockTarget(C);}else{A.st='rest';A.tm=S.adv.coreRate*1.4*(hpLow?1.2:1);}}}}
    else if(C.phase>=3){A.st='rest';}
    if(A.st==='warn'){const r=rng('m'+Math.floor(t*20)),T0=A.tgt;for(let i=0;i<6;i++){const a=r()*6.28,rr=0.5+r()*0.7;let p=v3(T0.x+Math.cos(a)*0.3,T0.y+0.08,T0.z+Math.sin(a)*0.3);for(let s=0;s<3;s++){const q=v3(T0.x+Math.cos(a+(r()-0.5)*0.8)*rr*(s+1)/3+(r()-0.5)*0.2,T0.y+0.08+r()*0.25,T0.z+Math.sin(a+(r()-0.5)*0.8)*rr*(s+1)/3+(r()-0.5)*0.2);R.seg(p,q,0.035,cW,cV,1,0.5);p=q;}}
      for(let i=0;i<24;i++){const a=i/24*6.28,b2=(i+1)/24*6.28,rr=1.05+0.05*Math.sin(t*30+i);R.seg(v3(T0.x+Math.cos(a)*rr,T0.y+0.06,T0.z+Math.sin(a)*rr),v3(T0.x+Math.cos(b2)*rr,T0.y+0.06,T0.z+Math.sin(b2)*rr),0.04,cV,cV,0.6+0.4*A.k,0.6+0.4*A.k);}}
    if(A.st==='strike'){const a=coreMuzzle(C);bolt(R,a,A.tgt,0.07,1,4,A.seed+Math.floor(t*30));}
    // eye and electrical rings brighten while charging (pupil stays dark)
    const want=A.st==='warn'?0.4+0.6*A.k:A.st==='strike'?1.2:0;C.glow+=(want-C.glow)*Math.min(1,dt*10);
    if(C.mats){const fl=1+0.18*Math.sin(t*23)+0.1*Math.sin(t*37);for(const[n,list]of Object.entries(C.mats))for(const m of list){if(!('emissiveIntensity'in m))continue;const b=m.userData.base;
        if(/Iris|Lightning|Plasma/.test(n))m.emissiveIntensity=b*(1+2.6*C.glow)*(/Plasma|Lightning/.test(n)?fl:1);else if(/Molten/.test(n))m.emissiveIntensity=b*fl;}}
    if(C.P){C.P.driven=true;if(!PIP.mixers.includes(C.P))PIP.mixers.push(C.P);
      if(C.phase>=3)C.P.play('Defeat',0.15);else if(C.hitT>0){C.hitT-=dt;}else C.P.play(A.st==='warn'||A.st==='strike'?'Charge':'Idle',0.2);}
    // occasional branching electricity around the boss, and pooled sparks off the flame / plasma orbits
    C.arcT-=dt;if(C.arcT<=0&&C.phase<3){C.arcT=0.7+Math.random()*1.2;C.arcOn=0.12;C.arcSeed=Math.random()*1e9;}
    if(C.arcOn>0){C.arcOn-=dt;const r=rng('arc'+C.arcSeed),a=r()*6.28,y=(r()-0.5)*2.5;const p=v3(C.x+Math.cos(a)*2.2,C.c.y+y,C.z+Math.sin(a)*2.2),q=v3(C.x+Math.cos(a+0.6)*4.2,C.c.y+y+(r()-0.5)*1.5,C.z+Math.sin(a+0.6)*4.2);bolt(R,p,q,0.035,0.9,2,C.arcSeed+Math.floor(t*25));}
    const S2=C.sparks;if(C.phase<3&&Math.random()<dt*30){const s=S2.p.find(x=>x.life<=0);if(s){const bone=Math.random()<0.5?C.boneFire:C.bonePlasma;let o=bone?bone.getWorldPosition(v3()):v3(C.x,C.c.y,C.z);const a=Math.random()*6.28,rr=(bone?1.2:3)+Math.random()*1.8;
        s.x=o.x+Math.cos(a)*rr;s.y=o.y+(Math.random()-0.5)*2;s.z=o.z+Math.sin(a)*rr;s.vx=Math.cos(a)*2;s.vy=Math.random()*2;s.vz=Math.sin(a)*2;s.life=0.5+Math.random()*0.4;s.c=Math.random()<0.5?cO:cV;}}
    for(let i=0;i<S2.N;i++){const s=S2.p[i];if(s.life>0){s.life-=dt;s.x+=s.vx*dt;s.y+=s.vy*dt;s.z+=s.vz*dt;s.vy-=3*dt;}const k=Math.max(0,s.life*1.6);S2.pos[i*3]=s.x;S2.pos[i*3+1]=s.life>0?s.y:-999;S2.pos[i*3+2]=s.z;S2.col[i*3]=s.c[0]*k;S2.col[i*3+1]=s.c[1]*k;S2.col[i*3+2]=s.c[2]*k;}
    S2.pts.geometry.attributes.position.needsUpdate=true;S2.pts.geometry.attributes.color.needsUpdate=true;
    // ---- drones: Charge (1 s warning) -> Pulse -> expanding ring ----
    const plane=ringPlane(C),hold=A.st!=='rest'&&A.q>1;
    for(const D of C.drones){if(C.phase<3)D.g.position.y=D.base.y+Math.sin(t*1.7+D.side)*0.25;if(D.holder){let da=Math.atan2(pl.p.x-D.g.position.x,pl.p.z-D.g.position.z)-D.holder.rotation.y;da=Math.atan2(Math.sin(da),Math.cos(da));D.holder.rotation.y+=da*Math.min(1,dt*4);}
      if(D.P){D.P.driven=true;if(!PIP.mixers.includes(D.P))PIP.mixers.push(D.P);}
      if(C.phase>=3){if(D.fall===0){D.fall=0.01;if(D.P)D.P.fire('Hit',0.08);}D.fall+=dt;if(D.fall>0.9){D.g.position.y-=(D.fall-0.9)*14*dt*3;if(D.g.position.y<D.base.y-40)D.g.visible=false;D.g.rotation.z+=dt*3*D.side;if(Math.random()<dt*10)burst(D.g.position.x,D.g.position.y,D.g.position.z,6,'#ff6a3a');}
        D.mark.material.opacity=0;D.pre.material.opacity=0;continue;}
      if(!play){D.mark.material.opacity=0;D.pre.material.opacity=0;continue;}
      if(D.st==='idle'){D.next-=dt;if(D.next<=0){if(hold)D.next=0.4;else{D.st='charge';D.tm=1.0;const o=droneOrigin(D);D.src.set(o.x,plane,o.z);if(D.P)D.P.play('Charge',0.12);Audio.play('pulsecharge',0.7,1);}}}
      else if(D.st==='charge'){D.tm-=dt;const o=droneOrigin(D);D.src.set(o.x,plane,o.z);const k=1-D.tm;
        D.mark.position.set(D.src.x,plane+0.05,D.src.z);D.mark.material.opacity=0.35+0.45*(Math.floor(t*(k>0.6?16:8))%2);D.mark.scale.setScalar(0.6+0.6*k);
        D.pre.position.set(D.src.x,plane+0.45,D.src.z);D.pre.scale.set(0.8+0.6*k,1,0.8+0.6*k);D.pre.material.opacity=0.25+0.3*(Math.floor(t*14)%2);
        R.seg(o,v3(D.src.x,plane+0.45,D.src.z),0.03+0.03*k,cR,cR,0.5+0.5*k,0.5+0.5*k);
        if(D.tm<=0){D.st='pulse';D.tm=1.1;D.next=C.ringP;if(D.P)D.P.fire('Pulse',0.05);Audio.play('pulse',1,1);D.mark.material.opacity=0;D.pre.material.opacity=0;C.lrings.push(newRing(C,D));}}
      else if(D.st==='pulse'){D.tm-=dt;if(D.tm<=0){D.st='idle';if(D.P)D.P.play('Idle',0.25);}}}
    // ---- expanding laser rings: swept annulus test, one hit per ring ----
    for(let i=C.lrings.length-1;i>=0;i--){const g=C.lrings[i];const r0=g.r;g.r+=C.ringV*dt;const r1=g.r;
      g.band.scale.set(r1,1,r1);g.glow.scale.set(r1,1,r1);const fade=Math.min(1,(g.max-r1)/3);g.band.material.opacity=0.95*fade;g.glow.material.opacity=0.35*fade;
      if(play&&!g.hit){const d=Math.hypot(pl.p.x-g.src.x,pl.p.z-g.src.z),pd=Math.hypot(g.px-g.src.x,g.pz-g.src.z);const lo=Math.min(r0,r1)-0.2,hi=Math.max(r0,r1)+0.2;
        const crossed=(d>=lo&&d<=hi)||((pd-r0)*(d-r1)<0);if(crossed&&pl.p.y<g.y+0.14&&pl.p.y+1.6>g.y-0.14){g.hit=true;const l=d||1;hurt(1,false,{x:(pl.p.x-g.src.x)/l,z:(pl.p.z-g.src.z)/l});tip('ring','Jump over the red laser rings!');}}
      g.px=pl.p.x;g.pz=pl.p.z;
      if(r1>=g.max){world.remove(g.band);world.remove(g.glow);C.lrings.splice(i,1);}}
    R.end();}
  function newRing(C,D){const y=D.src.y+0.45;const band=add(RING_GEO(),glowM('#ff2448',0.95),D.src.x,y,D.src.z,world,false);band.material.side=T.DoubleSide;const glow=add(RING_GEO(true),glowM('#ff4d6d',0.35),D.src.x,y,D.src.z,world,false);glow.material.side=T.DoubleSide;
    // ring ends past the farthest arena corner
    let mx=0;for(const sx of[-12,12])for(const sz of[-12,12])mx=Math.max(mx,Math.hypot(C.x+sx-D.src.x,C.z+sz-D.src.z));
    return{src:D.src.clone(),y,r:0.6,max:mx+1,band,glow,hit:false,px:pl.p.x,pz:pl.p.z};}
  const RING_GEO=(()=>{let a=null,b=null;return glow=>glow?(b||(b=new T.CylinderGeometry(1,1,0.55,72,1,true))):(a||(a=new T.CylinderGeometry(1,1,0.22,72,1,true)));})();
  function coreMuzzle(C){if(C.boneEye&&C.holder){C.g.updateMatrixWorld(true);const e=C.boneEye.getWorldPosition(v3());const f=v3(Math.sin(C.holder.rotation.y),0,Math.cos(C.holder.rotation.y));return e.add(f.multiplyScalar(1.4*(C.sc||1)));}const f=v3(pl.p.x-C.x,0,pl.p.z-C.z).normalize();return v3(C.x+f.x*2.2,C.c.y,C.z+f.z*2.2);}
  function lockTarget(C){const A=C.atk;const y=topAt(pl.p.x,pl.p.z,pl.p.y+0.6);A.tgt.set(pl.p.x,y===null?pl.p.y:y,pl.p.z);Audio.play('charge',0.8,1);}
  function resetBoss(C){C.atk.st='rest';C.atk.tm=2.5;C.atk.q=0;C.glow=0;C.hitT=0;C.defT=-1;C.arcOn=0;for(const g of C.lrings){world.remove(g.band);world.remove(g.glow);}C.lrings=[];
    C.drones.forEach((D,i)=>{D.st='idle';D.next=2+i*C.ringP/2;D.fall=0;D.g.position.copy(D.base);D.g.rotation.z=0;D.g.visible=true;D.mark.material.opacity=0;D.pre.material.opacity=0;if(!D.g.parent)world.add(D.g);if(D.P)D.P.play('Idle',0.1);});
    if(C.holder){C.holder.rotation.z=0;}if(C.P)C.P.play('Idle',0.1);C.fx.begin();C.fx.end();}
  function coreHit(){const C=ADV.core;if(C.phase===1){tip('shield','The shield blocks it! Blast the glowing power nodes.');return;}if(C.phase!==2)return;C.hp--;C.hit=0.25;if(C.P&&C.hp>0){C.P.fire('Hit',0.06);C.hitT=0.55;}
    if(C.hp<=0){C.phase=3;C.defT=0;if(C.P)C.P.fire('Defeat',0.1);for(const g of C.lrings){world.remove(g.band);world.remove(g.glow);}C.lrings=[];emit('pop');toast(C.name+' destroyed! The escape rocket is landing!',3200);for(let i=0;i<4;i++)setTimeout(()=>{if(ADV.core===C)burst(C.x,C.g.position.y,C.z,50,null);},i*220);
      for(const s of ADV.after){s.gone=false;s.g.visible=true;}ADV.collHold=false;if(ADV.rocket){ADV.rocket.landT=0;}for(const e of eshots)world.remove(e.o);eshots.length=0;}}
  function nodeHit(n){const C=ADV.core;n.hp--;n.hit=0.25;if(n.hp>0)return;n.alive=false;world.remove(n.g);n.link.g.visible=false;burst(n.c.x,n.c.y,n.c.z,24,'#4dfff0');emit('pop');
    const left=C.nodes.filter(x=>x.alive).length;for(const D of C.drones||[])if(D.P&&D.st==='idle')D.P.fire('Hit',0.06);
    if(left>0){toast('Power node down! '+left+' to go.',1800);return;}
    C.phase=2;C.cd=2.5;C.ring=6;C.shield.visible=false;C.atk.st='rest';C.atk.tm=3.4;C.drones.forEach((D,i)=>{if(D.st==='idle')D.next=Math.max(D.next,3.2+i*C.ringP/2);});burst(C.x,C.c.y,C.z,40,'#4dc3ff');toast('Shield down! The floor is breaking — jump onto a platform!',3200);C.dropT=2.6;
    if(C.safe)pl.safe.set(C.safe[0],C.safe[1]+0.01,C.safe[2]);}
  // targets the blaster can aim at and hit, besides enemies
  function advTargets(){const out=[];if(ADV.debris)rockTargets(out);const C=ADV.core;if(!C)return out;for(const n of C.nodes)if(n.alive)out.push({c:n.c,r:0.9,hit:()=>nodeHit(n)});if(C.phase<=2)out.push({c:C.c,r:C.phase===1?3.9:(C.mdl?2.9:2.3),hit:coreHit,shielded:C.phase===1});return out;}
  function advReset(fromCp){if(!ADV.on)return;
    for(const D of ADV.debris){for(const L of D.live)for(const k of['ring','rk','trail','glow'])if(L[k])world.remove(L[k]);D.live=[];D.cd=1.2;}
    for(const s of ADV.coll){s.ct=-1;s.gone=false;s.g.visible=true;s.g.position.copy(s.base);s.warn.material.opacity=0;}
    for(const e of ADV.sentries){e.las.st='cool';e.las.tm=2.2;e.las.beam.g.visible=false;if(fromCp&&e.alive)e.hp=e.max;}
    if(fromCp&&boss&&boss.alive)boss.hp=boss.max;
    const C=ADV.core;if(C&&C.phase<3){C.phase=1;C.hp=C.max;C.dropT=-1;C.shield.visible=true;C.g.rotation.z=0;resetBoss(C);
      for(const n of C.nodes){n.hp=3;n.hit=0;if(!n.alive){n.alive=true;world.add(n.g);}}
      for(const s of ADV.drop){s.gone=false;s.g.visible=true;}for(const s of ADV.after){s.gone=true;s.g.visible=false;}if(ADV.rocket){ADV.rocket.landT=-1;ADV.rocket.R.visible=false;}}
    for(const e of eshots)world.remove(e.o);eshots.length=0;
    if(ADV.rocket){const R=ADV.rocket;R.R.position.set(0,R.base,0);R.R.rotation.z=0;R.lit=false;R.flame.visible=false;shipReset(R);}ADV.launch=0;
  }
  function advHud(){const C=ADV.core;if(!C||C.phase>=3)return null;if(C.phase===1){const n=C.nodes.filter(x=>x.alive).length;return{name:C.name+' · shield',f:C.nodes.length?n/C.nodes.length:1};}return{name:C.name,f:C.hp/C.max};}
  function advNear(x,y,z,m){const A=S.adv;if(!A)return false;
    for(const L of A.streams)if(Math.abs((L.axis==='x'?x-L.x:z-L.z))<L.len/2+m&&Math.abs((L.axis==='x'?z-L.z:x-L.x))<L.size+m&&Math.abs(y-L.y)<m+14)return true;
    for(const f of A.fields)if(Math.hypot(x-f.x,z-f.z)<f.r+m&&Math.abs(y-f.y)<m+16)return true;
    if(A.core&&Math.hypot(x-A.core.x,z-A.core.z)<A.core.beamR+m+6&&Math.abs(y-A.core.y)<m+20)return true;return false;}
  function restartPlayer(fromCp){
    const cp=fromCp&&pl.cp;
    if(cp){pl.p.copy(cp);pl.safe.copy(cp);if(!S.adv)runT=0;lastTick=-1;}else{pl.p.set(0,0.01,0);pl.safe.set(0,0.01,0);pl.coins=0;pl.cp=null;runT=0;
      for(const c of coins){c.got=false;c.o.visible=true;}for(const c of cps){c.got=false;c.fm.color.set('#47d16a');}evOnce.clear();lastTick=-1;bonusStart();if(PRIZE.g){PRIZE.on=false;PRIZE.kind=null;PRIZE.g.visible=false;}if(LIVE.g){world.remove(LIVE.g);LIVE.g=null;}q('.gf-prize').classList.remove('on');PRIZE.cardT=0;
      for(const e of enemies){if(!e.alive){e.alive=true;world.add(e.g);}e.hp=e.max;e.pos.copy(e.home);if(e.orb)orbReset(e);if(e.slug)slugReset(e);}}
    pl.v.set(0,0,0);pl.hp=S.player.hp;pl.inv=0;pl.ry=Math.PI;yaw=0;camSnap();mode='play';pl.dashT=0;pl.airDash=false;
    for(const s of solids){if(s.kind==='crumble'){s.gone=false;s.g.visible=true;s.crumbleT=-1;}}
    resetShop();advReset(fromCp);if(PVP.on)pvpPlace();
    q('.gf-end').classList.remove('on');root.classList.remove('gf-ended');lastHud='';
    if(started){Audio.startMusic(S.music);emit('start');}
  }

  // ---------- input ----------
  const inp={jx:0,jy:0,joy:null,cam:null,mwalk:null,fire:false,keys:{}};
  const joyEl=q('.gf-joy'),knob=joyEl.firstChild,hint=q('.gf-joyhint');
  function pdown(e){unlock();const r=root.getBoundingClientRect();const x=e.clientX-r.left,y=e.clientY-r.top;
    if(DESK&&e.pointerType==='mouse'){if(e.button===1){camReset();e.preventDefault();}mouseBtns(e);try{canvas.setPointerCapture(e.pointerId);}catch(_){}return;}
    // a new touch on the left always takes the stick (heals a stick whose finger-up iOS never sent)
    if(x<r.width*0.45&&(inp.joy===null||inp.joy.id!==e.pointerId)){inp.joy={id:e.pointerId,x,y};joyEl.style.left=x+'px';joyEl.style.top=y+'px';joyEl.style.display='block';hint.style.display='none';}
    else if(x>=r.width*0.45){inp.cam={id:e.pointerId,x:e.clientX,y:e.clientY};const n=performance.now();if(n-CAMR.lastTap<320)camReset();CAMR.lastTap=n;}
    try{canvas.setPointerCapture(e.pointerId);}catch(_){}}
  // desktop mouse: hold left = walk toward the pointer, hold right + drag = turn the camera (from e.buttons, so chords work)
  function mouseBtns(e){const r=root.getBoundingClientRect(),b=e.buttons|0;
    if(b&1){inp.mwalk={x:e.clientX-r.left,y:e.clientY-r.top};}else inp.mwalk=null;
    if(b&2){if(!inp.cam)inp.cam={id:e.pointerId,x:e.clientX,y:e.clientY};}else if(inp.cam&&inp.cam.id===e.pointerId)inp.cam=null;
    mouseLit('l',!!(b&1));mouseLit('r',!!(b&2));}
  function pmove(e){if(DESK&&e.pointerType==='mouse'){const c=inp.cam;mouseBtns(e);if(!(c&&inp.cam))return;}if(inp.joy&&e.pointerId===inp.joy.id){const r=root.getBoundingClientRect();let dx=e.clientX-r.left-inp.joy.x,dy=e.clientY-r.top-inp.joy.y;const l=Math.hypot(dx,dy),m=55;if(l>m){dx*=m/l;dy*=m/l;}inp.jx=dx/m;inp.jy=dy/m;knob.style.transform='translate('+dx+'px,'+dy+'px)';}
    else if(inp.cam&&e.pointerId===inp.cam.id){CAMR.manualT=0;yaw-=(e.clientX-inp.cam.x)*(fp()?0.006:0.008);if(fp())fpPitch=Math.min(0.75,Math.max(-0.75,fpPitch-(e.clientY-inp.cam.y)*0.004));else pitch=Math.min(1.2,Math.max(0.08,pitch+(e.clientY-inp.cam.y)*0.005));inp.cam.x=e.clientX;inp.cam.y=e.clientY;camHold=(PVP.on?CAM_SNAP.pvp:CAM_SNAP.adv).hold;}}
  function joyOff(){inp.joy=null;inp.jx=inp.jy=0;joyEl.style.display='none';knob.style.transform='';}
  function pup(e){if(e.pointerType==='mouse'&&DESK){mouseBtns(e);return;}if(inp.joy&&e.pointerId===inp.joy.id)joyOff();if(inp.cam&&e.pointerId===inp.cam.id)inp.cam=null;}
  // Stuck-stick guards: iOS sometimes loses the finger-up (a popup over the game, a swipe from the screen edge,
  // a notification). Catch finger-ups anywhere on the page, when the game loses the finger, and when no finger is
  // left on the screen at all; and let go when the app is hidden.
  function touchesNone(e){if(e.touches&&e.touches.length===0){if(inp.joy)joyOff();inp.cam=null;}}
  function letGo(){if(inp.joy)joyOff();inp.cam=null;inp.fire=false;inp.jhold=false;}
  canvas.addEventListener('pointerdown',pdown);canvas.addEventListener('pointermove',pmove);canvas.addEventListener('pointerup',pup);canvas.addEventListener('pointercancel',pup);
  canvas.addEventListener('lostpointercapture',pup);window.addEventListener('pointerup',pup,true);window.addEventListener('pointercancel',pup,true);
  window.addEventListener('touchend',touchesNone,true);window.addEventListener('touchcancel',touchesNone,true);
  window.addEventListener('blur',letGo);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')letGo();});canvas.addEventListener('contextmenu',e=>e.preventDefault());
  function btn(el,down,up){el.addEventListener('pointerdown',e=>{e.preventDefault();unlock();el.classList.add('down');down();});const u=()=>{el.classList.remove('down');if(up)up();};el.addEventListener('pointerup',u);el.addEventListener('pointercancel',u);el.addEventListener('pointerleave',u);}
  btn(q('.gf-jump'),()=>{pl.jumpBuf=0.15;inp.jhold=true;},()=>{inp.jhold=false;});
  btn(q('.gf-fire'),()=>{inp.fire=true;},()=>{inp.fire=false;});
  btn(q('.gf-dash'),()=>{pl.dashBuf=0.15;});
  // Desktop (mouse + keyboard): the buttons fade back and show their keys, a WASD picture replaces the
  // touch stick, keys light up while pressed, and a keyboard tip shows once at the start.
  const DESK=(()=>{try{return/[?&]desk=1/.test(location.search)||(!/[?&]touch=1/.test(location.search)&&matchMedia('(hover:hover) and (pointer:fine)').matches&&!(navigator.maxTouchPoints>0));}catch(e){return false;}})();
  if(DESK){root.classList.add('gf-desk');q('.gf-jump').dataset.key='Space';q('.gf-fire').dataset.key='F';q('.gf-dash').dataset.key='D';
    const kb=document.createElement('div');kb.className='gf-keys';kb.innerHTML='<div class="gf-mouse"><i data-m="l"><em>Walk</em></i><i data-m="r"><em>Look</em></i></div><small>Hold left click to walk · right-click drag to look</small>';root.appendChild(kb);
    let seen=false;try{seen=sessionStorage.getItem('gf-desktip')==='1';}catch(e){}
    if(!seen){const tip=document.createElement('div');tip.className='gf-desktip';tip.innerHTML='<span><kbd>Left click</kbd> walk</span><span><kbd>Right click</kbd> look</span><span><kbd>Space</kbd> jump</span><span><kbd>F</kbd> blast</span><span><kbd>D</kbd> dash</span>';root.appendChild(tip);
      const bye=()=>{tip.classList.add('off');setTimeout(()=>tip.remove(),700);try{sessionStorage.setItem('gf-desktip','1');}catch(e){}window.removeEventListener('keydown',bye);};setTimeout(bye,8000);window.addEventListener('keydown',bye);}}
  function keyLit(k,on){if(!DESK)return;const B={' ':'.gf-jump',f:'.gf-fire',j:'.gf-fire',d:'.gf-dash',shift:'.gf-dash',k:'.gf-dash'};
    const el=B[k]&&q(B[k]);if(el)el.classList.toggle('lit',on);}
  function mouseLit(m,on){const el=q('.gf-mouse i[data-m="'+m+'"]');if(el)el.classList.toggle('lit',on);}
  const typing=()=>{const a=document.activeElement;return a&&(a.tagName==='INPUT'||a.tagName==='TEXTAREA'||a.tagName==='SELECT');};
  function kd(e){if(paused||typing())return;unlock();const k=e.key.toLowerCase();keyLit(k,true);if(k==='r'&&!e.repeat)camReset();
    if(shop.on){if(/^[1-8]$/.test(k)&&+k<=S.shop.ingredients.length)addIng(+k-1);else if(k==='b'||k==='m')mixCup();else if(k==='enter'||k==='s')serveCup();else if(k==='backspace'||k==='x')dumpCup();return;}inp.keys[k]=true;if(k===' '){pl.jumpBuf=0.15;e.preventDefault();}if(k==='f'||k==='j')inp.fire=true;if(k==='shift'||k==='k'||(DESK&&k==='d'))pl.dashBuf=0.15;}
  function ku(e){const k=e.key.toLowerCase();keyLit(k,false);inp.keys[k]=false;if(k==='f'||k==='j')inp.fire=false;}
  window.addEventListener('keydown',kd);window.addEventListener('keyup',ku);window.addEventListener('blur',()=>{inp.mwalk=null;inp.keys={};});
  const noZoom=e=>{e.preventDefault();};
  const noPinch=e=>{if(e.touches&&e.touches.length>1)e.preventDefault();};
  let lastTap=0;const noDouble=e=>{const n=Date.now();if(n-lastTap<350&&e.touches&&e.touches.length===1&&!(e.target.closest&&e.target.closest('input,textarea,select,.editor')))e.preventDefault();lastTap=n;};
  for(const ev of['gesturestart','gesturechange','gestureend','dblclick'])document.addEventListener(ev,noZoom,{passive:false});
  document.addEventListener('touchmove',noPinch,{passive:false});root.addEventListener('touchstart',noDouble,{passive:false});
  document.documentElement.style.touchAction='manipulation';
  q('.gf-end button').addEventListener('click',()=>{unlock();if(hooks.endAction&&hooks.endAction(mode))return;const useCp=mode==='lose'&&!!pl.cp;restartPlayer(useCp);if(hooks.onRestart)hooks.onRestart();});

  // ---------- physics ----------
  const over=s=>!s.gone&&pl.p.x+R>s.minX&&pl.p.x-R<s.maxX&&pl.p.z+R>s.minZ&&pl.p.z-R<s.maxZ&&pl.p.y+H>s.minY&&pl.p.y<s.maxY;
  function moveAxis(ax,d){
    pl.p[ax]+=d;
    for(const s of solids){if(!over(s))continue;
      if(ax==='y'){if(d<=0){pl.p.y=s.maxY;pl.v.y=0;pl.ground=s;}else{pl.p.y=s.minY-H-0.001;pl.v.y=0;}}
      else{if(s.maxY-pl.p.y<=0.45&&pl.v.y<=0.5){pl.p.y=s.maxY;continue;}
        if(ax==='x')pl.p.x=pl.p.x<(s.minX+s.maxX)/2?s.minX-R-0.001:s.maxX+R+0.001;else pl.p.z=pl.p.z<(s.minZ+s.maxZ)/2?s.minZ-R-0.001:s.maxZ+R+0.001;pl.v[ax]=0;}}
  }
  // arcade level title: "LEVEL n" in yellow block letters with scanlines, white name underneath (5x7 bitmap font, no download)
  const LT_FONT={'A':15621670449,'B':32801506878,'C':16660316687,'D':32801080894,'E':33840644639,'F':33840644624,'G':16660416047,'H':18842895921,'I':33424543903,'J':7585466956,'K':18879369809,'L':17734058527,'M':19182306865,'N':19115132465,'O':15621211694,'P':32801505808,'Q':15621215821,'R':32801509969,'S':16660235326,'T':33424543876,'U':18842437166,'V':18842436932,'W':18842572458,'X':18834663985,'Y':18834657412,'Z':33321787935,'0':15692654126,'1':4701950094,'2':15604064799,'3':32247317566,'4':2359917634,'5':33854359086,'6':6728664622,'7':33321787656,'8':15621113390,'9':15621129292,'-':1015808,'!':4433514500,' ':0};
  function levelTitle(n,name){const cv=q('.gf-lt');if(!cv)return;const box=cv.parentNode.getBoundingClientRect(),W=box.width||800,dpr=Math.min(2,window.devicePixelRatio||1);
    const a='LEVEL '+n,b=String(name).toUpperCase().replace(/[^A-Z0-9 !-]/g,''),H=box.height||600,hud=q('.gf-hud'),hb=hud?hud.getBoundingClientRect().bottom-box.top:H*0.25,top=Math.max(H*0.12,Math.min(hb+6,H*0.3)),u=Math.max(4,Math.floor(Math.min(Math.min(W*0.72,520)/(a.length*6-1),(H*0.44-top)/15.5))),v=Math.max(3,Math.round(u*0.5));
    const cw=Math.max(a.length*6*u,b.length*6*v)+u*4,ch=7*u+u*2+7*v+u*3;cv.width=Math.round(cw*dpr);cv.height=Math.round(ch*dpr);cv.style.width=cw+'px';cv.style.height=ch+'px';cv.style.top=Math.round(top)+'px';
    const c=cv.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,cw,ch);
    const draw=(s,px,y,col,line,glow)=>{const x0=Math.round((cw-(s.length*6-1)*px)/2);for(const pass of[0,1,2])for(let i=0;i<s.length;i++){const g=LT_FONT[s[i]]||0;
        for(let r=0;r<7;r++)for(let k=0;k<5;k++)if(Math.floor(g/2**(34-r*5-k))%2){const x=x0+(i*6+k)*px,yy=y+r*px;
          if(pass===0){c.fillStyle='rgba(10,6,30,.85)';c.fillRect(x+Math.ceil(px/3),yy+Math.ceil(px/3),px,px);}
          else if(pass===1){c.shadowColor=glow;c.shadowBlur=px*1.4;c.fillStyle=col;c.fillRect(x,yy,px,px);c.shadowBlur=0;}
          else{c.fillStyle=line;c.fillRect(x,yy+Math.round(px*0.62),px,Math.max(1,Math.round(px/6)));}}}};
    draw(a,u,u,'#ffd640','#b8901f','rgba(255,190,40,.9)');draw(b,v,u+7*u+u*2,'#ffffff','#b9b3d6','rgba(200,190,255,.7)');
    cv.classList.remove('on');void cv.offsetWidth;cv.classList.add('on');clearTimeout(levelTitle.t);levelTitle.t=setTimeout(()=>cv.classList.remove('on'),2600);}
  function toast(m,ms,low){const el=q('.gf-toast');el.textContent=m;el.classList.toggle('low',!!low);el.classList.add('on');clearTimeout(toast.t);toast.t=setTimeout(()=>el.classList.remove('on'),ms||1600);}
  function hurt(n,respawn,push,evt){
    if(mode!=='play')return;
    if(respawn){pl.p.copy(pl.safe);pl.v.set(0,0,0);pl.ground=null;}
    if(n>0&&shieldUp()){shieldHit();return;}
    if(evt)emit(evt);
    if(n>0&&pl.inv<=0){if(PVP.on)(WPN.hurts=WPN.hurts||[]).push({n,by:PVP.hitBy,fell:!!PVP.fell,lethal:!!PVP.lethal,p:R3(pl.p),t:+runT.toFixed(2)});pl.hp-=n;pl.inv=1.2;if(!evt)emit('hurt');const f=q('.gf-flash');f.style.opacity='0.45';setTimeout(()=>f.style.opacity='0',120);
      if(push){pl.v.x=push.x*9;pl.v.z=push.z*9;pl.v.y=6;}
      if(PVP.on){if(hooks.onPvp)hooks.onPvp({t:'ouch',by:PVP.hitBy,fall:!!PVP.fell,lethal:!!PVP.lethal});if(pl.hp<=0){pl.hp=0;wpnReset();burst(pl.p.x,pl.p.y+1,pl.p.z,24,'#ffd23f');boom(v3(pl.p.x,pl.p.y+1,pl.p.z),0.8,6,6,4);PVP.freeze=true;bonusClear();BON.kind='none';pvpSeat(-1);pvpBig("You're out! Watch from the lookout",0,true);}}else if(pl.hp<=0)end(false,'Out of hearts.');}
  }
  function end(win,why){if(mode!=='play')return;mode=win?'win':'lose';emit(win?'win':'lose');Audio.stopMusic();
    const box=q('.gf-end');box.querySelector('h2').textContent=win?'You did it!':'Oh no!';
    box.querySelector('p').textContent=shop.on?(win?'You made '+shop.served+' '+S.shop.item.toLowerCase()+(shop.served===1?'':'s')+' and scored '+shop.score+' in '+runT.toFixed(0)+'s!':(why||'')+' You scored '+shop.score+' of '+S.shop.goal+'. Give it another go!'):win?'Time '+runT.toFixed(1)+'s · '+pl.coins+' coins':(why||'')+' Give it another go!';
    box.querySelector('button').textContent=!win&&pl.cp?'Back to checkpoint':'Play again';
    const allC=coins.length>0&&pl.coins>=coins.length,prz=PRIZE.kind;const cu=hooks.endScreen&&hooks.endScreen({win,time:runT,coins:pl.coins,allCoins:allC,bonus:prz});if(cu){if(cu.h)box.querySelector('h2').textContent=cu.h;if(cu.p)box.querySelector('p').textContent=cu.p;if(cu.btn)box.querySelector('button').textContent=cu.btn;}
    if(win&&S.adv)for(let i=0;i<5;i++)setTimeout(()=>burst(pl.p.x+(Math.random()-.5)*6,pl.p.y+3+Math.random()*3,pl.p.z+(Math.random()-.5)*6,30,null),i*180);
    box.classList.add('on');if(hooks.onEnd)hooks.onEnd({win,time:runT,coins:pl.coins,allCoins:allC,bonus:prz});}
  function pop(e){if(S.adv&&S.adv.lock==='guards'&&(ADV.guards||[]).includes(e)&&ADV.guards.filter(x=>x.alive&&x!==e).length===0)setTimeout(()=>toast('Guards beaten! The rocket is open!',2200,1),300);if((e.spr||e.sentryMdl)&&e.inner){e.alive=false;world.remove(e.g);emit('pop');breakRobot(e);
      if(e.isBoss){toast((e.name||'Boss')+' popped!'+(S.adv&&S.adv.lock==='boss'?' The rocket is unlocked!':''),2600);if(S.win==='boss')setTimeout(()=>end(true),700);}return;}
    if(e.slug){e.alive=false;emit('pop');slugMelt(e);return;}if(e.orb)orbDestroy(e);e.alive=false;world.remove(e.g);emit('pop');burst(e.pos.x,e.pos.y+e.r,e.pos.z,e.isBoss?60:22,null);
    if(e.isBoss){toast((e.name||'Boss')+' popped!'+(S.adv&&S.adv.lock==='boss'?' The rocket is unlocked!':''),2600);if(S.win==='boss')setTimeout(()=>end(true),700);}}
  const bitGeo=new T.BoxGeometry(0.16,0.16,0.16);bitGeo.userData.keep=true;const confetti=['#ff4d6d','#ffd23f','#47d16a','#4dabff','#c58cff','#ffffff'];
  function burst(x,y,z,n,col){for(let i=0;i<n&&bits.length<260;i++){const o=add(bitGeo,mat(col||confetti[i%6]),x,y,z,world,false);bits.push({o,v:new T.Vector3((Math.random()-.5)*8,Math.random()*7+2,(Math.random()-.5)*8),life:0.9+Math.random()*0.5});}}
  const shotGeo={ball:new T.SphereGeometry(0.18,10,8),big:new T.SphereGeometry(0.26,12,10),laser:new T.BoxGeometry(0.09,0.09,0.8),dart:new T.CylinderGeometry(0.08,0.08,0.45,8)};
  for(const k in shotGeo)shotGeo[k].userData.keep=true;
  function fire(){if(BON.mega){megaFire();return;}
    const B=S.blaster;pl.fireCd=0.55-B.rate*0.04;
    const F=fp();const f=new T.Vector3(Math.sin(pl.ry),0,Math.cos(pl.ry));const o=pl.p.clone().add(new T.Vector3(0,F?1.25:1.0,0)).addScaledVector(f,0.6);
    if(F){vmKick=1;vmSide=(vmSide+1)%2;if(vm&&vm.userData.parts.length>1)o.addScaledVector(new T.Vector3(Math.cos(pl.ry),0,-Math.sin(pl.ry)),vmSide?-0.3:0.3);}
    let best=null,bd=1e9;
    for(const e of enemies){if(!e.alive||e.pvSleep)continue;const c=e.pos.clone();c.y+=e.r;const to=c.sub(o);const d=to.length();if(d>28)continue;const h=new T.Vector3(to.x,0,to.z).normalize();if(h.dot(f)<0.75)continue;if(d<bd){bd=d;best=to.normalize();}}
    if(ADV.on&&!PVP.on)for(const tg of advTargets()){if(tg.shielded||(tg.bg&&best))continue;const to=tg.c.clone().sub(o);const d=to.length();if(d>30)continue;const h=new T.Vector3(to.x,0,to.z).normalize();if(h.dot(f)<0.7)continue;if(d<bd){bd=d;best=to.normalize();}}
    if(PVP.on)for(const op of pvpOps()){const to=op.m.position.clone().add(v3(0,0.9,0)).sub(o);const d=to.length(),h=v3(to.x,0,to.z).normalize();if(d<30&&h.dot(f)>0.7&&d<bd){bd=d;best=to.normalize();}}
    let dir=best||f;if(best&&!F)pl.ry=Math.atan2(dir.x,dir.z);
    if(F&&!best){dir=new T.Vector3(f.x*Math.cos(fpPitch),Math.sin(fpPitch),f.z*Math.cos(fpPitch));}
    const k=B.kind;const geo=k==='laser'?shotGeo.laser:k==='foam'?shotGeo.dart:(k==='bubbles'||k==='snowball')?shotGeo.big:shotGeo.ball;
    let m=k==='snowball'?mat('#ffffff'):k==='laser'?mat(B.color,true):mat(B.color);
    if(k==='bubbles')m=new T.MeshLambertMaterial({color:B.color,transparent:true,opacity:0.55});
    const rkt=!!S.adv;let sh;if(rkt){sh=miniRocket();sh.position.copy(o);world.add(sh);sh.lookAt(o.clone().add(dir));}else{sh=add(geo,m,o.x,o.y,o.z,world,false);if(k==='laser'||k==='foam'){sh.lookAt(o.clone().add(dir));if(k==='foam')sh.rotateX(Math.PI/2);}}
    if(PVP.on&&hooks.onPvp){const r=x=>Math.round(x*1000)/1000;hooks.onPvp({t:'shot',o:[r(o.x),r(o.y),r(o.z)],d:[r(dir.x),r(dir.y),r(dir.z)]});}
    shots.push({rk:rkt,o:sh,v:dir.multiplyScalar(k==='bubbles'?14:24),life:1.3,col:k==='snowball'?'#ffffff':B.color});emit('shoot');
  }
  const inSolid=v=>{for(const s of solids)if(!s.gone&&v.x>s.minX&&v.x<s.maxX&&v.z>s.minZ&&v.z<s.maxZ&&v.y>s.minY&&v.y<s.maxY)return true;return false;};

  // ---------- game controller (Xbox and other standard-layout pads) ----------
  // Left stick / D-pad move, right stick camera, A jump, X or RT blast, B or RB dash, Menu = back to menu.
  // Shop Rush: D-pad or stick picks an ingredient, A adds it, X mixes, Y serves, B empties the cup.
  const PAD={prev:[],sel:0,seen:false,mv:0,lx:0,ly:0,rx:0,ry:0,fire:false};
  function padPoll(dt){
    PAD.lx=PAD.ly=PAD.rx=PAD.ry=0;PAD.fire=false;
    let gp=null;try{const l=navigator.getGamepads?navigator.getGamepads():[];for(const g of l||[])if(g&&g.connected!==false){gp=g;break;}}catch(e){}
    if(!gp)return;
    const btn=i=>{const b=gp.buttons&&gp.buttons[i];return!!(b&&(b.pressed||b.value>0.5));};
    const now=[];for(let i=0;i<17;i++)now[i]=btn(i);const prev=PAD.prev;const hit=i=>now[i]&&!prev[i];PAD.prev=now;
    const dz=v=>{v=+v||0;return Math.abs(v)<0.2?0:(v-Math.sign(v)*0.2)/0.8;};
    let lx=dz(gp.axes[0]),ly=dz(gp.axes[1]);if(now[14])lx=-1;if(now[15])lx=1;if(now[12])ly=-1;if(now[13])ly=1;
    if(!PAD.seen&&now.some(Boolean)){PAD.seen=true;toast(shop.on?'Controller ready! ◀▶ pick · A add · X mix · Y serve · B empty':'Controller ready! A jump · X blast · B dash',3000);}
    if(now.some(Boolean))unlock();
    if(hit(9)&&hooks.onPadMenu){hooks.onPadMenu();return;}
    if(q('.gf-end').classList.contains('on')){if(hit(0))q('.gf-end button').click();return;}
    if(shop.on){const box=q('.gf-ings');const n=box?box.children.length:0;if(!n)return;let d=hit(14)||hit(4)?-1:hit(15)||hit(5)?1:0;
      PAD.mv-=dt;if(!d&&Math.abs(lx)>0.6&&!now[14]&&!now[15]&&PAD.mv<=0){d=Math.sign(lx);PAD.mv=0.3;}if(Math.abs(lx)<0.3)PAD.mv=0;
      PAD.sel=((PAD.sel+d)%n+n)%n;[...box.children].forEach((b,i)=>b.classList.toggle('gf-padsel',i===PAD.sel));
      if(hit(0))addIng(PAD.sel);if(hit(2))mixCup();if(hit(3))serveCup();if(hit(1))dumpCup();return;}
    PAD.lx=lx;PAD.ly=ly;PAD.rx=dz(gp.axes[2]);PAD.ry=dz(gp.axes[3]);
    if(hit(0))pl.jumpBuf=0.15;if(hit(1)||hit(5))pl.dashBuf=0.15;PAD.fire=now[2]||now[7];PAD.jump=!!now[0];if(hit(11)||hit(4))camReset();   // click the right stick (or LB): view back behind Pip
  }
  function step(dt){
    t+=dt;
    padPoll(dt);
    if(mode==='prize'){stepPrizeLive(dt);stepFx(dt);stepOrbDead(dt);return;}
    if(shop.on){stepShop(dt);return;}
    for(const s of solids){
      if(s.move){const ox=s.g.position.x,oy=s.g.position.y,oz=s.g.position.z;const k=Math.sin((PVP.on?runT:t)*s.move.speed)*s.move.dist;
        setSolid(s,s.base.x+(s.move.axis==='x'?k:0),s.base.y+(s.move.axis==='y'?k:0),s.base.z+(s.move.axis==='z'?k:0));s.dx=s.g.position.x-ox;s.dy=s.g.position.y-oy;s.dz=s.g.position.z-oz;}
      if(s.kind==='crumble'){
        if(s.crumbleT>=0){s.crumbleT-=dt;s.g.position.set(s.base.x+(Math.random()-.5)*0.12,s.base.y,s.base.z+(Math.random()-.5)*0.12);
          if(s.crumbleT<0){s.gone=true;s.g.visible=false;s.back=4;s.g.position.copy(s.base);burst(s.base.x,s.base.y-0.3,s.base.z,16,'#c9a27a');emit('break');if(pl.ground===s)pl.ground=null;}}
        else if(s.gone){s.back-=dt;if(s.back<=0){s.gone=false;if(over(s)){s.gone=true;s.back=0.5;}else{s.g.visible=true;s.crumbleT=-1;}}}}
      if(s.pad&&s.pad.scale.y<1)s.pad.scale.y=Math.min(1,s.pad.scale.y+dt*4);
    }
    advPre(dt);if(PVP.on)stepPvp(dt);
    const P=S.player,spd=(3+P.speed*0.7)*(PVP.on&&WPN.slowT>0?WEAPONS.flash.slowK:1),g=12+P.gravity*3,jv=Math.sqrt(2*g*(0.8+P.jump*0.3));
    if(mode==='play'){
      runT+=dt;
      let ix=inp.jx+PAD.lx,iz=inp.jy+PAD.ly;const K=inp.keys;
      if(PAD.rx||PAD.ry){CAMR.manualT=0;yaw-=PAD.rx*dt*2.8;if(fp())fpPitch=Math.min(0.75,Math.max(-0.75,fpPitch-PAD.ry*dt*1.8));else pitch=Math.min(1.2,Math.max(0.08,pitch+PAD.ry*dt*1.4));camHold=(PVP.on?CAM_SNAP.pvp:CAM_SNAP.adv).hold;}
      if(K.a||K.arrowleft)ix-=1;if((K.d&&!DESK)||K.arrowright)ix+=1;
      if(inp.mwalk){const r=root.getBoundingClientRect();let sx=r.width/2,sy=r.height*0.58;try{const v=pl.p.clone();v.y+=0.6;v.project(camera);if(isFinite(v.x)&&isFinite(v.y)){sx=(v.x+1)/2*r.width;sy=(1-v.y)/2*r.height;}}catch(_){}
        const dx=inp.mwalk.x-sx,dy=inp.mwalk.y-sy,l=Math.hypot(dx,dy);if(l>18){const m=Math.min(1,(l-18)/60);ix+=dx/l*m;iz+=dy/l*m;}}if(K.w||K.arrowup)iz-=1;if(K.s||K.arrowdown)iz+=1;if(K.q){yaw+=dt*2.2;CAMR.manualT=0;}if(K.e){yaw-=dt*2.2;CAMR.manualT=0;}
      if(PVP.freeze){ix=0;iz=0;pl.jumpBuf=0;pl.dashBuf=0;}
      // steady controls: lock "forward" while the stick is held (manual turns still apply; drifts back when pushing forward)
      const manualD=Math.atan2(Math.sin(yaw-CAMR.lastYaw),Math.cos(yaw-CAMR.lastYaw)),il=Math.hypot(ix,iz);
      if(il>0.15&&!inp.mwalk&&!fp()){if(!CAMR.held){CAMR.held=true;CAMR.moveYaw=yaw;}else{CAMR.moveYaw+=manualD;const fw=Math.max(0,-iz/il-0.6)/0.4;if(fw>0)CAMR.moveYaw=lerpA(CAMR.moveYaw,yaw,Math.min(1,fw*2.5*dt));}}
      else{CAMR.held=false;CAMR.moveYaw=yaw;}
      const by=CAMR.moveYaw,fx=-Math.sin(by),fz=-Math.cos(by),rx=Math.cos(by),rz=-Math.sin(by);
      let mx=rx*ix-fx*iz,mz=rz*ix-fz*iz;const ml=Math.hypot(mx,mz);if(ml>1){mx/=ml;mz/=ml;}
      pl.dashCd-=dt;pl.dashBuf-=dt;
      if(pl.dashBuf>0&&pl.dashCd<=0&&(pl.ground||!pl.airDash)){pl.dashBuf=0;pl.dashCd=0.7;pl.dashT=0.2;if(!pl.ground)pl.airDash=true;
        const dx=ml>0.1?mx/ml:Math.sin(pl.ry),dz=ml>0.1?mz/ml:Math.cos(pl.ry);pl.v.x=dx*Math.max(18,spd*2.4);pl.v.z=dz*Math.max(18,spd*2.4);pl.v.y=Math.max(pl.v.y,1.5);pl.ry=Math.atan2(dx,dz);emit('dash');
        burst(pl.p.x,pl.p.y+0.6,pl.p.z,6,'#ffffff');}
      if(pl.dashT>0)pl.dashT-=dt;
      else{const ctl=Math.min(1,(pl.ground?(pl.slick?1.1:14):6)*dt);/* slime slick: keeps momentum, very little braking */pl.v.x+=(mx*spd-pl.v.x)*ctl;pl.v.z+=(mz*spd-pl.v.z)*ctl;}
      if(fp())pl.ry=Math.atan2(fx,fz);
      else if(ml>0.1&&pl.dashT<=0)pl.ry=lerpA(pl.ry,Math.atan2(mx,mz),Math.min(1,12*dt));
      camHold-=dt;if(!fp())camAuto(dt,ml,ml>0.1?Math.atan2(mx,mz):null);
      if(ADV.on&&ADV.lifting&&ml<0.1&&camHold<=0&&!fp()){yaw+=dt*0.16;CAMR.lastYaw=yaw;}
      if(pl.ground&&pl.ground.dx!==undefined){pl.p.x+=pl.ground.dx;pl.p.y+=pl.ground.dy;pl.p.z+=pl.ground.dz;}
      pl.jumpBuf-=dt;pl.coy-=dt;
      if(pl.jumpBuf>0&&pl.coy>0){pl.v.y=jv;pl.jumpBuf=0;pl.coy=0;pl.airJumps=0;emit('jump');}
      else if(pl.jumpBuf>0&&!pl.ground&&pl.coy<=0&&pl.airJumps<1){pl.v.y=jv*0.9;pl.jumpBuf=0;pl.airJumps++;emit('jump');jetFire();}
      pl.v.y=Math.max(-40,pl.v.y-g*dt*(pl.dashT>0?0.3:1)*ADV.gMul);
      // Jet Flight bonus: after a double jump, hold Jump to climb/hover (about 2.8 m over the last ground), let go to glide down
      if(pl.ground)BON.fy=pl.p.y;else if(BON.jet==='on'&&pl.airJumps>=1&&pl.dashT<=0){const held=inp.jhold||inp.keys[' ']||PAD.jump;
        if(held){const alt=pl.p.y-(BON.fy==null?pl.p.y:BON.fy),want=alt<2.6?4.5:alt<2.9?0:-1.5;pl.v.y+=(want-pl.v.y)*Math.min(1,dt*7);JET.t=Math.max(JET.t,0.22);if(Math.random()<dt*3)Audio.play('whoosh',0.25,2.2);}
        else pl.v.y=Math.max(pl.v.y,-2.4);}
      if(ADV.on&&ADV.deep)deepStep(dt,g*(pl.dashT>0?0.3:1)*ADV.gMul);
      const wasG=!!pl.ground,vy0=pl.v.y;pl.ground=null;
      moveAxis('x',pl.v.x*dt);moveAxis('z',pl.v.z*dt);moveAxis('y',pl.v.y*dt);
      if(S.theme.floor==='grass'&&pl.p.y<0){pl.p.y=0;if(pl.v.y<0)pl.v.y=0;pl.ground=GROUND;}
      if(pl.ground){pl.airDash=false;pl.airJumps=0;
        if(pl.ground.kind==='bounce'){pl.v.y=jv*1.55;pl.coy=0;pl.ground.pad&&(pl.ground.pad.scale.y=0.3);emit('bounce');pl.ground=null;}
        else{if(!wasG&&vy0<-7)emit('land');
          if(pl.ground.kind==='crumble'&&pl.ground.crumbleT<0&&!pl.ground.gone)pl.ground.crumbleT=0.55;
          if(ADV.on)landed(pl.ground);
          pl.coy=0.12;if(pl.ground.static&&pl.ground.kind==='normal'&&!pl.ground.drop){pl.safeT+=dt;if(pl.safeT>0.35)pl.safe.copy(pl.p);}else pl.safeT=0;
          if(Math.hypot(pl.v.x,pl.v.z)>2){pl.stepT-=dt;if(pl.stepT<=0){pl.stepT=0.3;emit('step');}}else pl.stepT=0.05;}}
      else pl.safeT=0;
      if(pl.p.y<killY&&PVP.on&&PVP.freeze){pvpPlace();}
      else if(pl.p.y<killY&&PVP.on){Audio.play('splash',0.7,1);pl.safe.copy(PVP.spawn);
        // falling off costs no hearts; the PVP_FALLS-th fall of the round knocks you out
        PVP.falls=(PVP.falls||0)+1;const left=PVP_FALLS-PVP.falls;
        if(left<=0){PVP.hitBy=PVP.atk&&t-PVP.atkT<6?PVP.atk:null;PVP.fell=true;PVP.lethal=true;pl.inv=0;hurt(Math.max(1,pl.hp),true);PVP.lethal=false;PVP.hitBy=null;PVP.fell=false;}
        else{pvpBig(left===1?'Careful! Next fall and you\'re out':'Fell off! '+left+' falls left',1800,true);pl.inv=Math.max(pl.inv,1.2);}
        pvpPlace();}
      else if(pl.p.y<killY||(ADV.on&&ADV.lost&&!PVP.on)){ADV.lost=false;if(S.theme.floor==='lava')hurt(1,true,null,'lava');else if(S.adv&&S.adv.fallHurt){Audio.play('splash',0.7,1);hurt(1,true);}else{Audio.play('splash',0.7,1);hurt(0,true);}}
      pl.inv-=dt;pl.fireCd-=dt;{const fh=!!(inp.fire||PAD.fire);if(PVP.on&&WPN.k){wpnUse(dt,fh);if(!WPN.k)WPN.hold=true;}else if(fh&&!WPN.hold&&pl.fireCd<=0&&!PVP.freeze)fire();if(!fh)WPN.hold=false;WPN.prev=fh;}  // after a weapon's last shot, let go of Blast before the blaster fires again
      for(const h of hazards){const inRect=Math.abs(pl.p.x-h.x)<h.w/2+0.2&&Math.abs(pl.p.z-h.z)<h.d/2+0.2;
        if(h.type==='lava'){if(inRect&&pl.p.y<=h.y+0.3&&pl.p.y>h.y-1.2){pl.safeT=0;hurt(1,true,null,'lava');}}
        else if(h.type==='spikes'){if(inRect&&pl.p.y<h.y+0.6&&pl.p.y>h.y-1){pl.safeT=0;hurt(1,false);pl.v.y=9;}}
        else{const a=t*h.speed*1.6;h.o.rotation.y=a;const dx=Math.cos(a),dz=-Math.sin(a);const px=pl.p.x-h.x,pz=pl.p.z-h.z;const proj=Math.max(-h.w/2,Math.min(h.w/2,px*dx+pz*dz));const ex=px-dx*proj,ez=pz-dz*proj;
          if(Math.hypot(ex,ez)<0.6&&pl.p.y<h.y+1.2&&pl.p.y+H>h.y+0.7){const l=Math.hypot(ex,ez)||1;hurt(1,false,{x:ex/l,z:ez/l});}}}
      for(const c of coins){if(c.got)continue;const o=c.o.position;if(Math.abs(o.x-pl.p.x)<1&&Math.abs(o.z-pl.p.z)<1&&o.y>pl.p.y-0.5&&o.y<pl.p.y+2.1){c.got=true;c.o.visible=false;pl.coins++;if(ADV.on&&pl.coins>=coins.length)prizeShow();else if(ADV.on&&(PRIZE.g||S.adv.level===4)&&coins.length-pl.coins===1)toast('1 more coin for a prize! Follow the gold light',2200,1);emit('coin');
        if(S.win==='coins'&&pl.coins>=coins.length){toast('All the coins!');setTimeout(()=>end(true),500);}}}
      for(const c of cps){if(c.got)continue;if(Math.hypot(pl.p.x-c.pos.x,pl.p.z-c.pos.z)<1.5&&Math.abs(pl.p.y-c.pos.y)<2.5){c.got=true;c.fm.color.set('#ffd23f');pl.cp=c.pos.clone();pl.safe.copy(c.pos);emit('checkpoint');toast('Checkpoint!');}}
      if(goal&&Math.hypot(pl.p.x-S.goal.x,pl.p.z-S.goal.z)<(S.adv&&S.adv.rocket?2.2:1.6)&&Math.abs(pl.p.y-S.goal.y)<2.5)reachGoal();
      if(S.timeLimit){const left=S.timeLimit-runT;if(left<=10&&left>0){const sec=Math.ceil(left);if(sec!==lastTick){lastTick=sec;emit('timerlow');}}if(left<=0)end(false,'Time\'s up!');}
    }
    const es=S.tune.enemySpeed;
    if(ORB.fx&&ORB.fx.m.parent===world)ORB.fx.begin();
    for(const e of enemies){if(!e.alive||e.pvSleep)continue;e.ph+=dt;if(e.pvDrop){stepDrop(e,dt);continue;}
      const tq=(PVP.on&&e.pvT)||pl.p,to=new T.Vector3(tq.x-e.pos.x,0,tq.z-e.pos.z);const d=ADV.deep&&(ADV.lifting||Math.abs(tq.y-e.pos.y)>10)?99:to.length();const tl=PVP.on?new T.Vector3(pl.p.x-e.pos.x,0,pl.p.z-e.pos.z):to,dl=tl.length();const sp=(0.6+e.speed*0.35)*es*(e.isBoss?0.8:1);
      if(e.pvNet){e.pos.x+=(e.pvNet.x-e.pos.x)*Math.min(1,dt*8);e.pos.z+=(e.pvNet.z-e.pos.z)*Math.min(1,dt*8);}
      else if(e.patrol){const k=Math.sin(t*e.patrol.speed*es+(e.ph0||(e.ph0=e.ph)))*e.patrol.dist;e.pos.x=e.home.x+(e.patrol.axis==='x'?k:0);e.pos.z=e.home.z+(e.patrol.axis==='z'?k:0);}
      else{let tx=e.home.x,tz=e.home.z;if(d<16&&mode==='play'&&!(PVP.on&&PVP.freeze)){tx=tq.x;tz=tq.z;}
      const mv=new T.Vector3(tx-e.pos.x,0,tz-e.pos.z);const ml=mv.length();if(ml>e.r+0.6){mv.multiplyScalar(Math.min(sp*dt,ml-e.r-0.6)/ml);e.pos.add(mv);}}
      if(e.area){const a=e.area,m=Math.min(e.r,(a.maxX-a.minX)/2-0.01);e.pos.x=Math.min(a.maxX-m,Math.max(a.minX+m,e.pos.x));const m2=Math.min(e.r,(a.maxZ-a.minZ)/2-0.01);e.pos.z=Math.min(a.maxZ-m2,Math.max(a.minZ+m2,e.pos.z));}
      else{const hx=e.pos.x-e.home.x,hz=e.pos.z-e.home.z,hl=Math.hypot(hx,hz),lim=e.isBoss?12:8;if(hl>lim){e.pos.x=e.home.x+hx/hl*lim;e.pos.z=e.home.z+hz/hl*lim;}}
      e.g.position.set(e.pos.x,e.pos.y+(e.fly?Math.sin(e.ph*2)*0.3:0),e.pos.z);
      if(e.spr)stepSprocket(e,dt,to,d);else if(e.slug)stepSlug(e,dt,d);else if(d<20)e.g.rotation.y=Math.atan2(to.x,to.z);
      const b=e.g.userData.body;if(e.type==='slime'&&!e.mdl)b.scale.set(1+Math.sin(e.ph*6)*0.08,1-Math.sin(e.ph*6)*0.08,1+Math.sin(e.ph*6)*0.08);else if(e.type==='drone'&&!e.mdl&&b.children[1])b.children[1].rotation.z+=dt*4;else if(!e.mdl)b.position.y=Math.abs(Math.sin(e.ph*5))*0.12*e.size;
      if(e.orb)stepOrb(e,dt,d);
      if(e.hit>0){e.hit-=dt;b.visible=Math.floor(e.hit*20)%2===0;}else b.visible=true;
      if(mode==='play'){const cy=e.pos.y+e.r;if(dl<e.r+0.5&&Math.abs(pl.p.y+0.8-cy)<e.r+0.9&&!(PVP.on&&PVP.freeze)){if(e.orb&&pl.inv<=0){e.orb.shock=0.35;Audio.play('teslazap',0.7,1.2);burst(pl.p.x,pl.p.y+1,pl.p.z,8,'#bfe4ff');}hurt(1,false,{x:tl.x/(dl||1),z:tl.z/(dl||1)});}
        if(e.orb){e.cd-=dt;if(e.shoots&&d<ORB_T.range&&e.cd<=0&&orbWindUp(e))e.cd=2.4+Math.random();}else
        if(e.shoots&&d<22){e.cd-=dt;if(e.cd<=0){e.cd=(e.isBoss?1.3:2.4)+Math.random();const o=new T.Vector3(e.pos.x,cy,e.pos.z);const aim=new T.Vector3(pl.p.x,pl.p.y+1,pl.p.z).sub(o).normalize();
          const n=e.isBoss?3:1;for(let i=0;i<n;i++){const a=(i-(n-1)/2)*0.25;const dv=aim.clone().applyAxisAngle(new T.Vector3(0,1,0),a);const sh=add(e.isBoss?shotGeo.big:shotGeo.ball,mat('#ff4d6d',true),o.x+dv.x*e.r,o.y,o.z+dv.z*e.r,world,false);eshots.push({o:sh,v:dv.multiplyScalar(e.isBoss?9:8),life:3});}}}}
    }
    if(ORB.fx&&ORB.fx.m.parent===world)ORB.fx.end();stepOrbDead(dt);stepSlick(dt);stepMelt(dt);
    for(let i=shots.length-1;i>=0;i--){const s=shots[i];s.life-=dt;s.o.position.addScaledVector(s.v,dt);let dead=s.life<=0;
      if(s.rk){const fl=s.o.userData.flame;if(fl)fl.scale.set(1,0.7+Math.random()*0.6,1);if(PVP.on&&PVP.trail){if(Math.random()<dt*40)trailPuff(s.o,PVP.trail);}else if(Math.random()<dt*30)puff(s.o.position.x,s.o.position.y,s.o.position.z,{v:[0,0.3,0],life:0.45,s:0.07,grow:2.5,c0:SMOKE[0],c1:SMOKE[1],op:0.45});}
      if(!dead&&inSolid(s.o.position)){dead=true;burst(s.o.position.x,s.o.position.y,s.o.position.z,5,s.col);if(PVP.on&&PVP.rocks.length&&!PVP.freeze){const v=s.o.position,i=PVP.rocks.findIndex(q=>!q.gone&&v.x>q.minX-0.05&&v.x<q.maxX+0.05&&v.z>q.minZ-0.05&&v.z<q.maxZ+0.05&&v.y>q.minY-0.05&&v.y<q.maxY+0.05);if(i>=0&&hooks.onPvp)hooks.onPvp({t:'rhit',i});}}
      if(!dead)for(const e of enemies){if(!e.alive||e.pvSleep)continue;const c=e.pos.clone();c.y+=e.r;if(c.distanceTo(s.o.position)<e.r+0.25){dead=true;e.hit=0.3;burst(s.o.position.x,s.o.position.y,s.o.position.z,6,s.col);if(PVP.puppet){if(hooks.onPvp)hooks.onPvp({t:'ehit',i:e.pvI});}else{e.hp--;if(e.hp<=0)pop(e);}break;}}
      if(!dead&&PVP.on)for(const op of pvpOps()){if(op.m.position.clone().add(v3(0,0.9,0)).distanceTo(s.o.position)<0.9){dead=true;burst(s.o.position.x,s.o.position.y,s.o.position.z,8,(op.fx&1)?'#4dc3ff':s.col);break;}}
      if(!dead&&ADV.on)for(const tg of advTargets()){if(tg.c.distanceTo(s.o.position)<tg.r+0.25){dead=true;burst(s.o.position.x,s.o.position.y,s.o.position.z,6,tg.shielded?'#4dc3ff':s.col);tg.hit();break;}}
      if(dead){if(s.rk&&s.life>0)boom(s.o.position,0.6,5,4,3);world.remove(s.o);shots.splice(i,1);}}
    for(let i=eshots.length-1;i>=0;i--){const s=eshots[i];s.life-=dt;s.o.position.addScaledVector(s.v,dt);let dead=s.life<=0||inSolid(s.o.position);
      if(!dead&&mode==='play'&&s.o.position.distanceTo(new T.Vector3(pl.p.x,pl.p.y+0.9,pl.p.z))<0.75){dead=true;hurt(1,false);burst(s.o.position.x,s.o.position.y,s.o.position.z,6,'#ff4d6d');}
      if(dead){world.remove(s.o);eshots.splice(i,1);}}
    advPost(dt);
    for(let i=bits.length-1;i>=0;i--){const b=bits[i];b.life-=dt;b.v.y-=18*dt;b.o.position.addScaledVector(b.v,dt);b.o.rotation.x+=dt*8;if(b.life<=0){world.remove(b.o);bits.splice(i,1);}}
    for(const c of coins)if(!c.got){c.o.rotation.y+=dt*3;}
    for(const o of decorAnim)o.rotation.y+=dt*0.2;
    for(const c of cps)c.f.rotation.y=Math.sin(t*3)*0.25;
    if(goal)goal.f.rotation.y=Math.sin(t*3)*0.25;
    for(const z of zoneObjs){const d=Math.hypot(pl.p.x-z.z.x,pl.p.y-z.z.y,pl.p.z-z.z.z);const lvl=Math.max(0,Math.min(1,1-d/z.z.r));if(z.amb)z.amb.tick(mode==='play'?lvl:0,t);
      if(edit){const k=(t*0.6)%1;z.pulse.scale.setScalar(0.3+k*(z.z.r-0.3));z.pulseM.opacity=0.6*(1-k);}}
    stepJet(dt);stepFx(dt);stepBonus(dt);stepPrize(dt);stepCoinFinder();pl.mesh.position.copy(pl.p);pl.mesh.rotation.y=pl.ry;pl.mesh.visible=mode!=='launch'&&!(pl.inv>0&&Math.floor(pl.inv*12)%2===0);
    const moving=Math.hypot(pl.v.x,pl.v.z)>0.5&&pl.ground;const rig=pl.mesh.userData.rig;
    const pip=pl.mesh.userData.pip;
    if(pip){pip.driven=true;const sp=Math.hypot(pl.v.x,pl.v.z);if(!pl.ground)pip.play('Jump',0.1);else if(moving){pip.play('Run');if(pip.acts.Run)pip.acts.Run.timeScale=Math.min(1.6,Math.max(0.8,sp/6));}else pip.play('Idle',0.2);}
    else if(!rig)pl.mesh.children[0].position.y=0.72+(moving?Math.abs(Math.sin(t*14))*0.06:0);
    else{const sp=Math.hypot(pl.v.x,pl.v.z),run=pl.ground?Math.min(1,sp/6):0;rig.ph+=dt*(5+sp*1.5);const ph=rig.ph,sw=Math.sin(ph)*0.95*run;
      if(pl.ground&&rig.air)rig.sq=1;rig.air=!pl.ground;rig.sq=Math.max(0,rig.sq-dt*5);
      const L=(o,v,k)=>{o.rotation.x+=(v-o.rotation.x)*Math.min(1,k*dt);};
      if(pl.ground){L(rig.legL.sh,sw,20);L(rig.legR.sh,-sw,20);L(rig.legL.el,Math.max(0,-Math.cos(ph))*1.25*run+0.05,20);L(rig.legR.el,Math.max(0,Math.cos(ph))*1.25*run+0.05,20);
        L(rig.armL.sh,-sw*1.1,18);L(rig.armL.el,-0.35-0.6*run,18);rig.armL.sh.rotation.z=-0.12;
        rig.hips.position.y=0.72+Math.abs(Math.sin(ph))*0.11*run-rig.sq*0.12;rig.torso.rotation.x=0.16*run;rig.torso.rotation.y=Math.sin(ph)*0.18*run;rig.head.rotation.z=Math.sin(ph)*0.07*run;
        const br=run<0.1?Math.sin(t*2.4)*0.015:0;rig.torso.scale.set(1+rig.sq*0.12,1-rig.sq*0.16+br,1+rig.sq*0.12);}
      else{const up=pl.v.y>0;L(rig.legL.sh,up?-0.9:-0.3,12);L(rig.legR.sh,up?0.35:0.5,12);L(rig.legL.el,up?1.3:0.6,12);L(rig.legR.el,up?0.4:0.7,12);
        L(rig.armL.sh,up?-2.7:-1.9,10);rig.armL.sh.rotation.z=-0.5-Math.sin(t*18)*(up?0:0.25);L(rig.armL.el,-0.3,10);
        rig.hips.position.y=0.72;rig.torso.rotation.x=up?-0.08:0.12;rig.torso.rotation.y*=0.9;rig.torso.scale.set(1-(up?0.05:0),1+(up?0.08:0),1-(up?0.05:0));}
      L(rig.armR.sh,-1.35+Math.sin(ph*2)*0.05*run,20);L(rig.armR.el,-0.2,20);rig.armR.sh.rotation.z=0.08;}
    for(const gh of ghosts.values()){gh.m.position.lerp(gh.to,Math.min(1,dt*10));gh.m.rotation.y=lerpA(gh.m.rotation.y,gh.ry,Math.min(1,dt*10));}
    if(fp()){const ey=pl.p.y+1.45,fx=-Math.sin(yaw),fz=-Math.cos(yaw),c=Math.cos(fpPitch);
      camera.position.set(pl.p.x,ey,pl.p.z);camera.lookAt(pl.p.x+fx*c,ey+Math.sin(fpPitch),pl.p.z+fz*c);pl.mesh.visible=false;
      if(vm){vm.visible=mode==='play';vmKick=Math.max(0,vmKick-dt*7);const bob=moving?Math.sin(t*11)*0.025:0;
        vm.userData.parts.forEach((g,i)=>{const k=vm.userData.parts.length>1?(i===vmSide?vmKick:0):vmKick;g.position.z=-0.78+k*0.12;g.position.y=-0.34+bob+(pl.inv>0?-0.05:0);});}}
    else{if(vm)vm.visible=false;
      // spring arm: the target trails Pip (less bob on jumps), the arm shortens when something is in the way
      const want=new T.Vector3(pl.p.x,pl.p.y+1.3,pl.p.z);if(!CAMR.tg||CAMR.tg.distanceTo(want)>12)CAMR.tg=want.clone();const tg=CAMR.tg;
      tg.x+=(want.x-tg.x)*(1-Math.exp(-14*dt));tg.z+=(want.z-tg.z)*(1-Math.exp(-14*dt));
      tg.y+=(want.y-tg.y)*(1-Math.exp(-(pl.ground?9:3.2)*dt));tg.y=Math.min(want.y+0.9,Math.max(want.y-1.6,tg.y));
      const dir=new T.Vector3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch));
      const CD=CAM_DIST*(ADV.on&&ADV.camK?ADV.camK:1),f=camRay(tg,tg.clone().addScaledVector(dir,CD+0.4)),armWant=Math.max(1.8,(CD+0.4)*f-0.4);
      CAMR.arm+=(armWant-CAMR.arm)*Math.min(1,dt*(armWant<CAMR.arm?25:3.5));
      const cp=tg.clone().addScaledVector(dir,CAMR.arm);
      camera.position.lerp(cp,1-Math.exp(-(armWant<CAMR.arm+0.5?18:10)*dt));camera.lookAt(tg);}
    CAMR.lastYaw=yaw;
    if(lavaFx())stepLava(dt);
    if(PIP.mixers.length)stepPips(dt);
    if(sty()==='real'){sun.position.set(pl.p.x+34,pl.p.y+26,pl.p.z-18);stepSpace(dt);fxQuality(dt);}else sun.position.set(pl.p.x+20,pl.p.y+40,pl.p.z+12);sun.target.position.copy(pl.p);
    hud();
  }
  function hud(){
    if(shop.on){const left=Math.max(0,Math.ceil(S.shop.time-runT));const h='s|'+shop.score+'|'+left;if(h===lastHud)return;lastHud=h;
      q('.gf-coins').textContent='Score '+shop.score+' / '+S.shop.goal;const tm=q('.gf-time');tm.textContent='Time '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0');tm.classList.toggle('low',left<=10);q('.gf-boss').style.display='none';q('.gf-hearts').textContent='';return;}
    const left=S.timeLimit?Math.max(0,Math.ceil(S.timeLimit-runT)):Math.floor(runT);
    const ah=ADV.on?advHud():null;const h=pl.hp+'|'+pl.coins+'|'+left+'|'+PVP.score+'|'+(boss?boss.hp+(boss.alive?'a':'d'):'')+'|'+(ah?ah.name+ah.f:'');
    if(h===lastHud)return;lastHud=h;
    q('.gf-hearts').textContent='♥'.repeat(Math.max(0,pl.hp));
    if(PVP.on){const ce=q('.gf-coins');if(ce.dataset.v!==PVP.score){ce.dataset.v=PVP.score;ce.innerHTML=PVP.score;}q('.gf-time').textContent=left+'s';q('.gf-boss').style.display='none';return;}
    {const cs=ADV.on?'<i class="gf-ci"></i>'+pl.coins+'<small> / '+coins.length+'</small>':'Coins '+pl.coins+(S.win==='coins'?' / '+coins.length:'');const ce=q('.gf-coins');if(ce.dataset.v!==cs){ce.dataset.v=cs;if(ADV.on)ce.innerHTML=cs;else ce.textContent=cs;}}
    const tm=q('.gf-time');tm.textContent=S.timeLimit?'Time '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):left+'s';tm.classList.toggle('low',!!S.timeLimit&&left<=10);
    const bb=q('.gf-boss');if(ah){bb.style.display='block';bb.querySelector('span').textContent=ah.name;bb.querySelector('i').style.width=(100*ah.f)+'%';}else if(boss&&boss.alive){bb.style.display='block';bb.querySelector('span').textContent=boss.name||'Boss';bb.querySelector('i').style.width=(100*boss.hp/boss.max)+'%';}else bb.style.display='none';
  }
  let raf=0,last=performance.now();
  function frame(now){raf=requestAnimationFrame(frame);if(COOL&&now-last<30)return;  /* phones: about 30 frames a second */
    const dt=Math.min(0.033,(now-last)/1000);last=now;frame.steps=(frame.steps||0)+1;if(paused)return;try{step(dt);}catch(e){if(!frame.err){frame.err=1;console.error('game step failed',e);}}if(RS.fx&&RS.fx.mode===fxMode()){try{if(RS.fx.heat)RS.fx.heat.uniforms.time.value=LV.t;RS.fx.composer.render(dt);}catch(e){console.warn(e);RS.fx=null;if(T.sRGBEncoding)renderer.outputEncoding=T.sRGBEncoding;renderer.render(scene,camera);}}else{try{renderer.render(scene,camera);}catch(e){if(!frame.rerr){frame.rerr=String(e&&e.message||e).slice(0,160);console.error('render failed',e);}}}sampleTop();if(hooks.onFrame)hooks.onFrame(dt);}
  const ro=new ResizeObserver(()=>{const w=root.clientWidth,h=root.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);if(RS.fx){RS.fx.composer.setSize(w,h);if(RS.fx.ssao&&RS.fx.ssao.setSize)RS.fx.ssao.setSize(w,h);}camera.aspect=w/h;camera.fov=w<h?75:62;camera.updateProjectionMatrix();});ro.observe(root);
  build();raf=requestAnimationFrame(frame);
  return{
    get spec(){return S;},
    setSpec(s){const old=heroKind();S=normalize(s);if(old!==heroKind()){scene.remove(pl.mesh);pl.mesh=makeHero(S.player.color);scene.add(pl.mesh);}build();},
    refresh(){look();},
    restart(){restartPlayer(false);},
    pause(b){const was=paused;paused=!!b;if(b){inp.fire=false;inp.keys={};Audio.stopMusic();for(const z of zoneObjs)if(z.amb)z.amb.tick(0,t);if(ADV.tAmb)ADV.tAmb.tick(0,t,0);}else if(was&&started&&mode==='play')Audio.startMusic(S.music);},
    topColor(){return topCol;},
    setMusic(g){S.music=one(g,Object.keys(MUSIC),'none');if(Audio.unlock()){if(!started){started=true;buildZones();}if(!paused&&mode==='play')Audio.startMusic(S.music);}},
    setEdit(b){edit=!!b;for(const z of zoneObjs)z.g.visible=edit;},
    addZone(sound,r){const z={x:+pl.p.x.toFixed(1),y:+pl.p.y.toFixed(1),z:+pl.p.z.toFixed(1),r:clamp(r,2,25,8),sound:one(sound,Object.keys(AMB),'wind')};if(S.zones.length>=10)return false;S.zones.push(z);Audio.unlock();buildZones();return true;},
    removeZone(i){S.zones.splice(i,1);buildZones();},
    unlockAudio(){unlock();},
    toast,
    // test hook used by test/t_adv.py (not used by the game itself)
    debug(cmd,a,b,c){if(cmd==='cam')return{idleT:CAMR.idleT||0,yaw,pitch,ry:pl.ry,moveYaw:CAMR.moveYaw,gain:CAMR.gain,arm:CAMR.arm,held:CAMR.held,boost:CAMR.boost,reset:CAMR.reset};
      if(cmd==='face'){pl.ry=+a||0;CAMR.idleT=0;return true;}
      if(cmd==='setcam'){yaw=a;if(b!==undefined)pitch=b;CAMR.lastYaw=yaw;CAMR.manualT=0;if(!CAMR.looked){CAMR.gain=0;CAMR.vel=0;}CAMR.looked=true;return true;}
      if(cmd==='tp'){pl.p.set(a,b,c);pl.v.set(0,0,0);pl.safe.set(a,b,c);pl.ground=null;return true;}
      if(cmd==='stick')return{on:!!inp.joy,id:inp.joy?inp.joy.id:null,jx:+inp.jx.toFixed(2),jy:+inp.jy.toFixed(2),cam:!!inp.cam};
      if(cmd==='twigeo')return{geo:LV.geoDbg||[],land:LV.land?{x:LV.land.x,z:LV.land.z,top:LV.land.top}:null,pal:LV.pal,P:TWI[LV.pal],start:S.platforms[0],goal:S.goal,plats:S.platforms.map(p=>[p.x,p.y,p.z,p.w,p.d])};
      if(cmd==='pos'){pl.p.set(a,b,c);pl.v.set(0,0,0);pl.ground=null;return true;}
      if(cmd==='nodes'&&ADV.core){for(const n of ADV.core.nodes)while(n.alive)nodeHit(n);return ADV.core.phase;}
      if(cmd==='core'&&ADV.core){while(ADV.core.phase===2)coreHit();return ADV.core.phase;}
      if(cmd==='boss'&&boss&&boss.alive){pop(boss);return true;}
      if(cmd==='fence'){return(ADV.lasers||[]).map(L=>({state:L.state,vis:L.fx.group.visible,pos:[L.g.position.x,L.g.position.y,L.g.position.z],axis:L.axis,on:L.on,off:L.off,ph:L.ph,move:!!L.move,hgt:L.hgt,n:L.n,...L.fx.info()}));}
      if(cmd==='orb'){const f=v=>v?[+v.x.toFixed(2),+v.y.toFixed(2),+v.z.toFixed(2)]:null;return{drones:enemies.map((e,i)=>({i,e})).filter(x=>x.e.type==='drone').map(({i,e})=>({i,alive:e.alive,mdl:!!e.orb,boss:!!e.isBoss,shoots:e.shoots,pos:f(e.pos),r:e.r,ringR:e.r+0.2,cd:e.cd,
          phase:e.orb?e.orb.phase:null,lamp:e.orb?e.orb.lamp.map(l=>l.material.color.v!==undefined?l.material.color.v:l.material.color.getHex()):null,lock:e.orb?f(e.orb.lock):null,bolts:e.orb?e.orb.bolts.length:0,dmg:e.orb?e.orb.dmg:null,eye:e.orb?f(e.orb.eye.getWorldPosition(v3())):null,pitch:e.orb?e.orb.pitch:0,heat:e.orb?+e.orb.heat.toFixed(2):0,scale:e.orb?e.orb.inner.scale.x:0})),
        dead:ORB.dead.map(d=>({puff:!!d.puff,p:f(d.pos),age:+d.age.toFixed(2)})),eshots:eshots.length,hp:pl.hp,inv:pl.inv};}
      if(cmd==='bgrocks'){const out=[];bgRockTargets(out);if(a&&a.hit!=null&&out[a.hit])out[a.hit].hit();return out.slice(0,6).map(o=>({c:[o.c.x,o.c.y,o.c.z],r:o.r}));}
      if(cmd==='clearguards'){for(const e of ADV.guards||[])if(e.alive){e.hp=0;pop(e);}return true;}
      if(cmd==='pickbonus')return pickBonus();
      if(cmd==='cool'){frame.n=frame.n||0;return{cool:COOL,ssao:RS.ssao,steps:frame.steps||0};}
      if(cmd==='desk')return{desk:DESK,keys:!!q('.gf-keys'),tip:!!q('.gf-desktip'),jumpKey:q('.gf-jump').dataset.key||'',lit:[...root.querySelectorAll('.lit')].map(e=>e.className),dashKey:q('.gf-dash').dataset.key,walk:!!inp.mwalk,look:!!inp.cam,mouse:!!q('.gf-mouse')};
      if(cmd==='live')return{mode,live:!!LIVE.g,boom:LIVE.boom,kind:LIVE.kind,card:q('.gf-prize').classList.contains('on'),bonus:BON.kind,endT:BON.endT,runT,arrow:q('.gf-coinarr').classList.contains('on'),beam:!!(BEAM.m&&BEAM.m.visible),left:coins.filter(c=>!c.got).map(c=>[c.o.position.x,c.o.position.y,c.o.position.z])};
      if(cmd==='prizecard'){prizeShow();if(PRIZE.g)PRIZE.g.visible=true;prizeBreak(ADV.rocket,a);return PRIZE.kind;}
      if(cmd==='bonus'){if(a&&a.set){S.adv.bonus=a.set;bonusStart();}return{kind:BON.kind,st:BON.st,jet:BON.jet,prize:{on:PRIZE.on,vis:!!(PRIZE.g&&PRIZE.g.visible),kind:PRIZE.kind,card:document.querySelector('.gf-prize')&&document.querySelector('.gf-prize').classList.contains('on')},y:pl.p.y,fy:BON.fy,frac:+levelFrac().toFixed(2),mega:BON.mega,gun:!!(BON.gun&&BON.gun.parent===pl.mesh),coins:[pl.coins,coins.length],missing:coins.filter(c=>!c.got).map(c=>[+c.o.position.x.toFixed(1),+c.o.position.y.toFixed(1),+c.o.position.z.toFixed(1)]),beams:BON.beams.length,hp:pl.hp,alive:enemies.filter(e=>e.alive).length};}
      if(cmd==='brk'){const RK=ADV.rocket;return{pieces:ORB.dead.filter(d=>!d.puff).length,flash:ORB.dead.filter(d=>d.flash).length,fx:FX.pool.filter(q=>q.life>0).length,
        rocks:(ADV.debris||[]).map(D=>D.live.map(L=>({k:L.k,p:[L.rk.position.x,L.rk.position.y,L.rk.position.z],warn:L.warn||0}))),shots:shots.map(x=>!!x.rk),
        rocket:RK?{glb:!!RK.glb,gt:RK.glb?RK.glb.t:0,lit:!!RK.lit,y:RK.R.position.y,base:RK.base,launch:ADV.launch,flame:RK.flame.visible}:null,enemies:enemies.map(e=>({type:e.type,alive:e.alive,boss:!!e.isBoss,spr:!!e.spr,sentry:!!e.sentryMdl,inner:!!e.inner,pos:[e.pos.x,e.pos.y,e.pos.z]})),mode};}
      if(cmd==='brkcfg'){if(a.spawn)for(const D of ADV.debris)D.cd=0;if(a.fire){if(a.ry!=null)pl.ry=a.ry;fire();}if(a.rock!=null){const o0=[];rockTargets(o0);const out=o0.filter(x=>!x.bg);if(out[a.rock])out[a.rock].hit();}if(a.pop!=null){const e=enemies[a.pop];if(e&&e.alive){e.hp=0;pop(e);}}return true;}
      if(cmd==='jet')return{t:JET.t,cones:JET.cones?JET.cones.map(n=>n.outer.visible):null,puffs:JET.pool.filter(q=>q.life>0).length,bits:bits.length,air:pl.airJumps,vy:pl.v.y};
      if(cmd==='slug'){const f=v=>[+v.x.toFixed(2),+v.y.toFixed(2),+v.z.toFixed(2)];return{slugs:enemies.map((e,i)=>({i,e})).filter(x=>x.e.type==='slime').map(({i,e})=>({i,alive:e.alive,mdl:!!e.slug,hp:e.hp,max:e.max,pos:f(e.pos),r:e.r,anim:e.slug?e.slug.P.cur:null,face:e.slug?e.slug.face:0,headYaw:e.slug?e.slug.head.rotation.y:0,eyePitch:e.slug?e.slug.eye.rotation.x:0,inWorld:!!e.g.parent,scale:e.g.scale.x})),
        slick:SLUG.slick.map(it=>({x:it.x,z:it.z,r:it.r,y:it.m.position.y,top:it.s.maxY,minX:it.s.minX,maxX:it.s.maxX,minZ:it.s.minZ,maxZ:it.s.maxZ})),melting:SLUG.melt.length,plSlick:!!pl.slick,v:f(pl.v),p:f(pl.p),hp:pl.hp};}
      if(cmd==='slugcfg'){const e=enemies[a.i];if(a.pos){e.pos.set(...a.pos);e.home.set(...a.pos);}if(a.patrol)e.patrol=a.patrol;if(a.hit){e.hp--;e.hit=0.3;if(e.hp<=0)pop(e);}if(a.slick)dropSlick(a.slick[0],a.slick[1],a.slick[2],a.slick[3]||0.6);if(a.vel)pl.v.set(...a.vel);return true;}
      if(cmd==='orbcfg'){const e=enemies[a.i];if(a.hold)e.patrol={axis:'x',dist:0,speed:1};if(a.cd!=null)e.cd=a.cd;if(a.pos){e.pos.set(...a.pos);e.home.set(...a.pos);}if(a.kill){e.hp=0;pop(e);}if(a.wind)return orbWindUp(e);return true;}
      if(cmd==='orbtrace'){const h=orbTrace(v3(...a.a),v3(...a.b));return h?{p:[h.point.x,h.point.y,h.point.z],player:h.player}:null;}
      if(cmd==='fencecount'){let n=0;scene.traverse(o=>{if(o.name==='TeslaFenceVFX')n++;});return n;}
      if(cmd==='fenceglsl')return{vs:TF_VS,fs:TF_FS,cvs:TF_CVS,cfs:TF_CFS};
      if(cmd==='fencebench'){const t0=performance.now();for(let i=0;i<a;i++)for(const L of ADV.lasers)L.fx.update(1/60);return(performance.now()-t0)/a;}
      if(cmd==='fencegeo'){const L=ADV.lasers[a];L.g.updateMatrixWorld&&L.g.updateMatrixWorld(true);const m=L.fx.group.children[0],g=m.geometry,at=k=>Array.from(g.attributes[k].array);return{world:L.g.matrixWorld?Array.from(L.g.matrixWorld.elements):null,pos:at('position'),prev:at('previous'),next:at('next'),side:at('side'),prog:at('progress'),rib:at('rib'),str:at('strength'),idx:Array.from(g.index.array),time:m.material.uniforms.time.value,
        coronas:L.fx.group.children.slice(1).map(c=>({p:[c.position.x,c.position.y,c.position.z],charge:c.material.uniforms.charge.value,size:c.material.uniforms.size.value,vis:c.visible})),cam:(()=>{camera.updateMatrixWorld&&camera.updateMatrixWorld(true);return{p:[camera.position.x,camera.position.y,camera.position.z],fov:camera.fov,m:camera.matrixWorldInverse?Array.from(camera.matrixWorldInverse.elements):null};})()};}
      if(cmd==='glbKeep'){const o={};for(const u in GLB.v){let all=true;try{GLB.v[u].scene.traverse(x=>{if(x.geometry&&!(x.geometry.userData&&x.geometry.userData.keep))all=false;});}catch(x){}o[u]=all;}return o;}
      if(cmd==='vis'){   // what the boss and his drones look like right now (shown in the screen-size check box)
        const chain=o=>{const bad=[];let x=o;while(x){if(!x.visible)bad.push(x.name||x.type);if(x===scene)break;x=x.parent;}return x===scene?(bad.length?'hidden:'+bad.join('>'):'ok'):'not in scene';};
        const wsc=o=>{if(!o)return null;o.updateMatrixWorld&&o.updateMatrixWorld(true);const e=o.matrixWorld&&o.matrixWorld.elements;return e?+Math.hypot(e[0],e[1],e[2]).toFixed(3):null;};
        const meshes=o=>{let n=0,h=0;if(o)o.traverse(m=>{if(m.isMesh){n++;if(!m.visible)h++;}});return n+' ('+h+' hidden)';};
        const C=ADV.core;const out={render:frame.rerr||'ok',calls:renderer.info&&renderer.info.render?renderer.info.render.calls:null,programs:renderer.info&&renderer.info.programs?renderer.info.programs.length:null};
        if(LV.landSt)out.volcano=LV.landSt+(LV.land?' · '+chain(LV.land.inner)+' · at '+Math.round(LV.land.x)+','+Math.round(LV.land.z)+' top '+Math.round(LV.land.top):'');
        if(C){out.boss={phase:C.phase,mdl:C.mdl,glb:!!GLB.v[BOSS_URL],g:chain(C.g),y:+C.g.position.y.toFixed(1),inner:C.inner?chain(C.inner):'none',scale:wsc(C.inner),meshes:meshes(C.inner),anim:C.P?C.P.cur:null};
          out.drones=C.drones.map(D=>({mdl:D.mdl,g:chain(D.g),inner:D.inner?chain(D.inner):'none',scale:wsc(D.inner),meshes:meshes(D.inner),anim:D.P?D.P.cur:null}));}
        return out;}
      if(cmd==='dread'&&ADV.core){const C=ADV.core,A=C.atk,f=v=>[+v.x.toFixed(2),+v.y.toFixed(2),+v.z.toFixed(2)];return{mdl:C.mdl,sc:C.sc||0,anim:C.P?C.P.cur:null,phase:C.phase,hp:C.hp,glow:+C.glow.toFixed(2),shieldR:C.shieldR,pupil:C.mats&&C.mats['Pupil | obsidian']?C.mats['Pupil | obsidian'].map(m=>m.emissiveIntensity||0):null,
        atk:{st:A.st,q:A.q,tm:+A.tm.toFixed(2),tgt:f(A.tgt),muzzle:f(coreMuzzle(C))},drones:C.drones.map(D=>({mdl:D.mdl,st:D.st,anim:D.P?D.P.cur:null,next:+D.next.toFixed(2),pos:f(D.g.position),src:f(D.src),origin:!!D.origin})),
        rings:C.lrings.map(g=>({r:+g.r.toFixed(2),max:+g.max.toFixed(2),y:+g.y.toFixed(2),hit:g.hit,src:f(g.src)})),plane:ringPlane(C),ringP:C.ringP,ringV:C.ringV,inv:pl.inv,hpP:pl.hp};}
      if(cmd==='dcfg'&&ADV.core){const C=ADV.core;if(a.atk!=null){C.atk.st='rest';C.atk.tm=a.atk;}if(a.drones)a.drones.forEach((v,i)=>{const D=C.drones[i];D.st='idle';D.next=v;});if(a.hp!=null)C.hp=a.hp;if(a.hit)coreHit();if(a.clear){for(const g of C.lrings){world.remove(g.band);world.remove(g.glow);}C.lrings=[];}return true;}
      if(cmd==='inv'){pl.inv=a;return true;}
      if(cmd==='hitfoe'){const e=enemies.filter(x=>x.alive&&!x.isBoss)[a|0];if(!e)return false;e.hp--;e.hit=0.3;if(e.hp<=0)pop(e);return true;}
      if(cmd==='tfgeo'){const out=[];for(const F of ADV.fields||[])if(F.tf&&F.tf.mesh.visible)out.push({c:[F.x,F.y,F.z],pos:Array.from(F.tf.pos),col:Array.from(F.tf.col),core:F.core.scale.x});return{wells:out,cam:[camera.position.x,camera.position.y,camera.position.z],tg:[pl.p.x,pl.p.y+1.3,pl.p.z],pip:[pl.p.x,pl.p.y,pl.p.z]};}
      const C=ADV.core;return{twi:{pal:LV.pal,spires:LV.spireCount,cracks:LV.cracks,mists:LV.mists?LV.mists.length:0,kind:LV.land&&LV.land.kind||(LV.land?'volcano':null),height:LV.land&&LV.land.height,ledges:LV.ledges||0,shoreN:LV.shoreN||0,smoothSpires:true,shore:LV.land&&LV.land.shore,pillars:LV.land&&LV.land.pillars,lavaBig:LV.mat&&LV.mat.uniforms.big?LV.mat.uniforms.big.value:null,fogExp:!!(scene.fog&&scene.fog.isFogExp2),decks:LV.land&&LV.land.decks,streams:LV.land&&LV.land.streams?LV.land.streams.length:0,minClear:LV.land&&LV.land.minClear,fog:scene.fog&&scene.fog.color&&scene.fog.color.getHexString?scene.fog.color.getHexString():null},landSt:LV.landSt,land:LV.land?{x:+LV.land.x.toFixed(1),z:+LV.land.z.toFixed(1),top:+LV.land.top.toFixed(1),smoke:LV.land.smoke.length,smokeTop:+Math.max(...LV.land.smoke.map(q=>q.m.position.y)).toFixed(1),lavaT:+LV.land.lavaU.value.toFixed(2),bombs:LV.land.bombs?LV.land.bombs.length:0,bombsLive:LV.land.bombs?LV.land.bombs.filter(b=>b.live).length:0,scale:LV.land.inner.scale.x}:null,deep:ADV.deep?{lift:ADV.lifting,float:ADV.floating,camK:+ADV.camK.toFixed(2),coins:pl.coins,t:+runT.toFixed(2),safe:[+pl.safe.x.toFixed(1),+pl.safe.y.toFixed(1),+pl.safe.z.toFixed(1)]}:null,mode,hp:pl.hp,ground:pl.ground?pl.ground.kind:null,gMul:ADV.gMul,v:[+pl.v.x.toFixed(2),+pl.v.y.toFixed(2),+pl.v.z.toFixed(2)],p:[+pl.p.x.toFixed(2),+pl.p.y.toFixed(2),+pl.p.z.toFixed(2)],
        debris:(ADV.debris||[]).reduce((n,D)=>n+D.live.length,0),drift:(()=>{for(const D of ADV.debris||[])for(const L of D.live)if(L.k==='drift'&&L.warn>0)return{p:[L.p.x,L.p.y,L.p.z],dir:[L.dir.x,L.dir.z]};return null;})(),lasersOn:(ADV.lasers||[]).filter(L=>L.state==='on').length,collGone:(ADV.coll||[]).filter(x=>x.gone).length,collArmed:(ADV.coll||[]).filter(x=>x.ct>=0).length,
        phaseGone:(ADV.phase||[]).filter(x=>x.gone).length,core:C?{phase:C.phase,hp:C.hp,drop:(ADV.drop||[]).filter(x=>x.gone).length,after:(ADV.after||[]).filter(x=>!x.gone).length}:null,locked:rocketLocked(),tesla:(ADV.fields||[]).filter(F=>F.tf).map(F=>({reach:+F.reach.toFixed(2),lit:(()=>{let n=0;for(let i=0;i<F.tf.col.length;i+=3)if(F.tf.col[i]>0.05)n++;return n;})()})),still:ADV.still?+ADV.still.t.toFixed(2):0,tAmb:!!ADV.tAmb,audio:Audio.ready(),rocketY:ADV.rocket?+ADV.rocket.R.position.y.toFixed(2):null,
        shrinkK:(ADV.shrink||[]).map(x=>+x.k.toFixed(2)),sentry:(ADV.sentries||[]).map(e=>e.las.st),sentryMdl:(ADV.sentries||[]).map(e=>!!e.mdl),sprockets:enemies.filter(e=>e.type==='robot'&&!e.isBoss).map(e=>({mdl:!!e.mdl,anim:e.spr?e.spr.P.cur:null,ts:e.spr&&e.spr.P.acts.Run?+e.spr.P.acts.Run.timeScale.toFixed(2):null,lean:e.spr?+e.spr.lean.toFixed(3):0,sc:e.spr?+e.spr.sc.toFixed(3):0,vis:e.g.visible,hp:e.hp,alive:e.alive,pos:[+e.pos.x.toFixed(2),+e.pos.y.toFixed(2),+e.pos.z.toFixed(2)],ry:+e.g.rotation.y.toFixed(2)})),bossAlive:!!(boss&&boss.alive),endH:q('.gf-end').classList.contains('on')?q('.gf-end h2').textContent:null};},
    state(){if(shop.on)return{p:null,ry:0,hp:0,c:shop.score,m:mode,t:+runT.toFixed(1)};return{p:[+pl.p.x.toFixed(2),+pl.p.y.toFixed(2),+pl.p.z.toFixed(2)],ry:+pl.ry.toFixed(2),hp:pl.hp,c:pl.coins,m:mode,t:+runT.toFixed(1),fx:(BON.sh?1:0)|(BON.jet==='on'&&!pl.ground?2:0)|(PVP.on&&WPN.slowT>0?4:0)};},
    // PvP arena controls, used by the page's match code
    pvp(cmd,a){if(!PVP.on)return null;
      if(cmd==='seat'){pvpSeat(a|0);return true;}
      if(cmd==='puppet'){PVP.puppet=!!a;return true;}
      if(cmd==='freeze'){PVP.freeze=!!a;return true;}
      if(cmd==='reset'){pvpReset();return true;}
      if(cmd==='big'){pvpBig(a&&a.txt,a&&a.ms,a&&a.small);return true;}
      if(cmd==='score'){PVP.score=String(a||'');lastHud='';return true;}
      if(cmd==='pads'){(a||[]).forEach((on,i)=>{const p=PVP.pads[i];if(!p)return;on=!!on;if(p.on!==on){const gp=p.g.position;burst(gp.x,gp.y+1.3,gp.z,on?14:10,p.k==='shield'?'#8fd8ff':'#5fc8ff');if(on)Audio.play('chime',0.6,1.3);}p.on=on;});return true;}
      if(cmd==='grant'){if(WEAPONS[a]){wpnGive(a);return true;}grantBonus(a,(S.adv&&S.adv.pvpT)||10);return true;}
      if(cmd==='wpn'){wpnRemote(a);return true;}
      if(cmd==='wpninfo')return{hurts:(WPN.hurts||[]).slice(-4),last:WPN.last||null,cd:+WPN.cd.toFixed(2),inv:+pl.inv.toFixed(2),k:WPN.k,ammo:WPN.ammo,charge:+WPN.charge.toFixed(2),lockId:WPN.lockId,lockT:+WPN.lockT.toFixed(2),missiles:WPN.missiles.map(m=>({id:m.id,tgt:m.tgt,me:m.me,lost:m.lost,p:R3(m.p)})),nades:WPN.nades.length,beams:WPN.beams.map(b=>b.warn?'warn':'beam'),slowT:+WPN.slowT.toFixed(2),btn:(q('.gf-fire')||{}).innerHTML||'',glitch:!!(WPN.el.glitch&&WPN.el.glitch.classList.contains('on')),warnOn:!!(WPN.el.warn&&WPN.el.warn.classList.contains('on')),lockOn:!!(WPN.el.lock&&WPN.el.lock.classList.contains('on')),ready:!!(WPN.el.lock&&WPN.el.lock.classList.contains('ready')),shield:shieldUp(),spd:(3+S.player.speed*0.7)*(WPN.slowT>0?WEAPONS.flash.slowK:1)};
      if(cmd==='shot'){if(a&&Array.isArray(a.o)&&Array.isArray(a.d))pvpShot(a.o,a.d,a.by,/^#[0-9a-f]{6}$/i.test(a.col||'')?a.col:'#cfd6e0');return true;}
      if(cmd==='color'){if(/^#[0-9a-f]{6}$/i.test(a||''))setHeroColor(a);return true;}
      if(cmd==='erupt'){pvpErupt();return true;}
      if(cmd==='crumble'){pvpCrumble(a|0);return true;}
      if(cmd==='doomN')return PVP.doom.length;
      if(cmd==='rockN')return PVP.rocks.length;
      if(cmd==='rockHp')return PVP.rocks.map(q=>Math.abs(q.base.x)<0.5&&Math.abs(q.base.z)<0.5?6:3);
      if(cmd==='rhit'){rockHit(a|0);return true;}if(cmd==='smash'){rockSmash(a|0);return true;}if(cmd==='grow'){rockGrow(a|0);return true;}
      if(cmd==='rocks')return PVP.rocks.map(q=>q.gone?0:1);
      if(cmd==='espawn')return pvpSpawn();
      if(cmd==='esnap')return pvpSnap();
      if(cmd==='eapply'){pvpApply(a);return true;}
      if(cmd==='ehit'){const e=PVP.pool[a|0];if(e&&e.alive&&!e.pvSleep){e.hp--;e.hit=0.3;if(e.hp<=0)pop(e);}return true;}
      if(cmd==='end'){a=a||{};PVP.freeze=true;pvpBig('');root.classList.add('gf-ended');mode=a.win?'win':'lose';emit(a.win?'win':'lose');const box=q('.gf-end');box.querySelector('h2').textContent=a.h||'';box.querySelector('p').textContent=a.p||'';box.querySelector('button').textContent=a.btn||'Rematch';box.classList.add('on');
        if(a.win)for(let i=0;i<5;i++)setTimeout(()=>burst(pl.p.x+(Math.random()-.5)*6,pl.p.y+3+Math.random()*3,pl.p.z+(Math.random()-.5)*6,30,null),i*180);return true;}
      if(cmd==='info')return{falls:PVP.falls||0,volc:LV.volc?LV.volc.length:0,spires:LV.spireCount||0,flowing:!!(LV.flow&&LV.flow.offset&&LV.flow.offset.y>0),movers:solids.filter(q=>q.src&&q.move&&q.base.y<7).length,rocks:PVP.rocks.map(q=>q.gone?0:1),seat:PVP.seat,n:S.adv.pvpN,freeze:PVP.freeze,puppet:PVP.puppet,hp:pl.hp,p:[pl.p.x,pl.p.y,pl.p.z],pads:PVP.pads.map(p=>p.on),kinds:PVP.pads.map(p=>p.k),bonus:BON.kind,sh:!!BON.sh,jet:BON.jet,endT:BON.endT,runT,rshots:PVP.rshots.length,col:S.player.color,trail:PVP.rshots.map(r=>r.tr[0].map(x=>+x.toFixed(2))),ghostCols:pvpOps().map(g=>g.col),shots:shots.length,big:PVP.big?PVP.big.textContent:'',mode,ops:ghosts.size,
        en:PVP.pool.map(e=>({ty:e.type,on:e.alive&&!e.pvSleep,drop:+(e.pvDrop||0).toFixed(2),hp:e.hp,p:[+e.pos.x.toFixed(2),+e.pos.y.toFixed(2),+e.pos.z.toFixed(2)]})),map:S.adv.pvpMap,erupting:!!(PVP.erupt&&PVP.erupt.act>0),warn:!!(PVP.erupt&&PVP.erupt.warn>0),doom:PVP.doom.map(q=>q.gone?2:q.pvDoom?1:0),lasers:(ADV.lasers||[]).length,gravity:S.player.gravity,ground:pl.ground?+pl.ground.maxY.toFixed(2):null,portal:!!PVP.portal,bounce:solids.filter(x=>x.kind==='bounce').length};
      return null;},
    setGhosts(list){const seen=new Set();for(const g of list){if(!Array.isArray(g.p)||g.p.length<3)continue;seen.add(g.id);let gh=ghosts.get(g.id);
        if(!gh||gh.col!==g.col||gh.nm!==g.nm||gh.v!==PIP.ver){if(gh)scene.remove(gh.m);const m=makeHero(g.col);m.add(label(g.nm,g.col));scene.add(m);gh={m,col:g.col,nm:g.nm,v:PIP.ver,to:new T.Vector3(),ry:0};ghosts.set(g.id,gh);m.position.set(+g.p[0]||0,+g.p[1]||0,+g.p[2]||0);}
        gh.to.set(clamp(g.p[0],-320,320,0),clamp(g.p[1],-50,100,0),clamp(g.p[2],-320,320,0));gh.ry=clamp(g.ry,-100,100,0);gh.fx=Math.round(clamp(g.fx,0,7,0));}
      for(const[id,gh]of ghosts)if(!seen.has(id)){scene.remove(gh.m);ghosts.delete(id);}},
    setPlayers(lines){const el=q('.gf-players');el.textContent='';for(const l of lines){const d=document.createElement('div');d.textContent=l;el.appendChild(d);}},
    destroy(){if(ADV.tAmb){ADV.tAmb.stop();ADV.tAmb=null;}for(const ev of['gesturestart','gesturechange','gestureend','dblclick'])document.removeEventListener(ev,noZoom);document.removeEventListener('touchmove',noPinch);root.removeEventListener('touchstart',noDouble);document.documentElement.style.touchAction='';cancelAnimationFrame(raf);ro.disconnect();clearZones();Audio.stopAll();window.removeEventListener('keydown',kd);window.removeEventListener('keyup',ku);document.body.classList.remove('gf-real-on');try{renderer.dispose();}catch(e){}root.innerHTML='';root.classList.remove('gf-root');}
  };
}

// Caldera terrain + four rooted decks: buildCaldera() from the supplied caldera.mjs (unchanged maths).
function calderaGeo(){if(calderaGeo.c)return calderaGeo.c;
 const fract=x=>x-Math.floor(x),hash=(x,z)=>fract(Math.sin(x*127.1+z*311.7)*43758.5453),mix=(a,b,t)=>a+(b-a)*t,smooth=t=>t*t*(3-2*t);
 function noise(x,z){let i=Math.floor(x),j=Math.floor(z),u=smooth(fract(x)),v=smooth(fract(z));return mix(mix(hash(i,j),hash(i+1,j),u),mix(hash(i,j+1),hash(i+1,j+1),u),v)}
 // smooth domain-warped ridged multifractal (replaces the old stepped tiers)
 function ridged(x,z){let sum=0,amp=1,f=.098,weight=1;for(let i=0;i<6;i++){let n=1-Math.abs(2*noise(x*f+11,z*f+7)-1);n*=n*weight;weight=Math.min(1,Math.max(0,n*1.7));sum+=n*amp;amp*=.5;f*=2.03}return sum}
 function ground(x,z){const wx=x+3.4*(noise(x*.06+31,z*.06+5)-.5)+1.2*(noise(x*.17+9,z*.17+2)-.5),wz=z+3.4*(noise(x*.06+3,z*.06+41)-.5)+1.2*(noise(x*.17+5,z*.17+17)-.5);
  let X=wx-3,Z=wz+12,r=Math.hypot(X*.91,Z*1.09),a=Math.atan2(Z,X);const ridge=ridged(wx,wz);
  let rim=6.3+1.4*Math.sin(3*a)+.8*Math.cos(5*a),h=Math.max(0,1-Math.abs(r-rim)/(r<rim?rim*1.55:23));h=h*h*(3-2*h)*.35+h*.65;
  const out=h*(12+3*Math.sin(3*a+.4)+2*Math.sin(5*a)+5*(ridge-.55))-1.6;
  // flared talus skirt (from the new caldera script): the outer slopes spread wide before they meet the lava
  if(r<=rim)return out;const k=Math.max(0,1-(r-rim)/24),skirt=7.5*Math.pow(k,1.6)*(0.85+0.3*ridge)-1.6;return Math.max(out,skirt)}
 let meshes=[],walkable=[];function mesh(name){let m={name,p:[],idx:[],colors:[]};meshes.push(m);return m}
 function vertex(m,x,y,z,u,v,ao,wear){let i=m.p.length/3;m.p.push(x,y,z);let t=noise(x*.21+4,z*.21)*.09+wear*.09;let k=.48+.52*ao;m.colors.push((.18+t)*k,(.126+t*.9)*k,(.105+t*.85)*k);return i}
 let m=mesh('Caldera');const GX=176,GZ=160,W1=GX+1,HG=new Float32Array(W1*(GZ+1));   // 4x the old 88x80 grid; heights sampled once
 for(let j=0;j<=GZ;j++)for(let i=0;i<=GX;i++)HG[j*W1+i]=ground(i*.325-28.6,j*.325-39);
 const hg=(i,j)=>HG[Math.max(0,Math.min(GZ,j))*W1+Math.max(0,Math.min(GX,i))];
 for(let j=0;j<=GZ;j++)for(let i=0;i<=GX;i++){
  let x=i*.325-28.6,z=j*.325-39,y=hg(i,j);let rises=[[-1,0],[1,0],[0,1],[0,-1],[-1,-1],[1,1],[-1,1],[1,-1]].map(([a,b])=>Math.max(0,...[4,11].map(d=>(hg(i+a*d,j+b*d)-y)/(d*.325*Math.hypot(a,b)))));let ao=1-rises.reduce((s,v)=>s+Math.atan(v)*2/Math.PI,0)/8;let bend=y-(hg(i-3,j)+hg(i+3,j)+hg(i,j-3)+hg(i,j+3))*.25;vertex(m,x,y,z,i/GX,j/GZ,ao,Math.min(1,Math.max(0,bend)));if(i&&j){const d=j*W1+i;m.idx.push(d-W1-1,d-1,d,d-W1-1,d,d-W1)}}
 for(let [i,x,z] of [[1,-6,5],[2,-1,3],[3,5,1],[4,11,-2]]){
  let deck=ground(x,z)+.45,w=3,front=z+2.4,rear=z-2.4;m=mesh('Balcony_'+i);let rings=[[rear,front,w,deck],[rear-.4,front-.2,w+.24,deck-.65],[rear-2,front-1,w+1.65,null]];
  let pts=[];for(let [back,lip,half,y] of rings)for(let [xx,zz] of [[x-half,back],[x-half,lip],[x+half,lip],[x+half,back]])pts.push([xx,y??Math.min(deck-2,ground(xx,zz)-1.5),zz]);
  let faces=[[0,1,2,3],[11,10,9,8]];for(let k=0;k<8;k++){let b=4*Math.floor(k/4),n=b+(k+1)%4;faces.push([k,k+4,n+4,n])}
  faces.forEach((face,f)=>{let b=m.p.length/3;face.forEach((id,j)=>{let [xx,yy,zz]=pts[id];vertex(m,xx,yy,zz,0,0,id>=8?.5:.93,id<4?.65:.1)});m.idx.push(b,b+1,b+2,b,b+2,b+3)});walkable.push({name:m.name,center:[x,deck,z],size:[6,4.8]})}
 return calderaGeo.c={meshes,walkable,ground};}
// the giant volcano sits straight on past the flag, so the whole climb heads toward it
function volcanoBehind(S0,A){const dx=A.x-S0.x,dz=A.z-S0.z,d=Math.hypot(dx,dz)||1,D=170;
  return{model:'caldera',x:+(A.x+dx/d*D).toFixed(1),y:-4,z:+(A.z+dz/d*D).toFixed(1),scale:5,rot:+Math.atan2(dx,dz).toFixed(2)};}
function demo(){
  const p=[],coins=[],en=[];let x=0,z=-7,y=0,a=0;const cols=['#ffd23f','#4dabff','#ff6fae','#47d16a'];
  for(let i=0;i<22;i++){a+=0.32;x+=Math.sin(a)*4.6;z-=Math.cos(a)*4.6*0.9+1.4;y+=i%3===2?1.6:0.3;const mv=i%6===4?{axis:'x',dist:2.5,speed:1}:null;
    const kind=i===8?'bounce':(i===13||i===14)?'crumble':'normal';
    p.push({x:+x.toFixed(1),y:+y.toFixed(1),z:+z.toFixed(1),w:3.6,d:3.6,h:1,color:cols[i%4],kind,move:kind==='normal'?mv:null});if(!mv)coins.push([+x.toFixed(1),+(y+1.1).toFixed(1),+z.toFixed(1)]);}
  const L=p[p.length-1];p.push({x:L.x,y:L.y,z:L.z-11,w:14,d:14,h:1,color:'#c58cff',move:null});
  en.push({type:'slime',x:p[5].x,y:p[5].y,z:p[5].z,hp:2,speed:2,shoots:false,color:'#47d16a',size:0.9});
  en.push({type:'drone',x:p[11].x,y:p[11].y,z:p[11].z,hp:2,speed:3,shoots:true,color:'#4dabff',size:0.9});
  en.push({type:'robot',x:p[17].x,y:p[17].y,z:p[17].z,hp:3,speed:2,shoots:true,color:'#ff9f1c',size:1});
  const A=p[p.length-1];
  return{title:'Lava Leap',note:'A sample game: hop the platforms over the lava and pop Captain Clank!',theme:{sky:'#ffb07a',ground:'#5b3a29',floor:'lava',light:'sunset',decor:'rocks'},
    player:{speed:6,jump:6,gravity:5,hp:5,color:'#2f6bff'},blaster:{kind:'paintball',color:'#ffd23f',rate:6},platforms:p,
    hazards:[{type:'spinner',x:A.x,y:A.y,z:A.z+3,w:6,d:1,speed:1}],coins,enemies:en,checkpoints:[[p[10].x,p[10].y,p[10].z]],
    music:'chiptune',zones:[{x:0,y:0,z:0,r:9,sound:'lava'}],
    boss:{type:'robot',name:'Captain Clank',x:A.x,y:A.y,z:A.z-3,hp:14,speed:3,shoots:true,color:'#7a4dff',size:2.6},goal:{x:A.x,y:A.y,z:A.z},win:'boss',
    landmark:volcanoBehind(p[0],A)};
}
// ================= Pip's Space Adventure: the four hand-built levels =================
const ADV_NAMES=['Space Jump','Asteroid Alley','Tesla Gates','Dread-Eye'];
function adventure(n,diff){
  n=Math.max(1,Math.min(4,Math.round(+n)||1));diff=['easy','normal','hard'].includes(diff)?diff:'normal';
  const P=[],C=[],E=[],CP=[];let cx=0,cy=0,cz=0,cd=6;const cols=['#4dc3ff','#ffd23f','#ff6fae','#47d16a','#c58cff'];
  const r2=v=>Math.round(v*100)/100;
  // go(): next platform `gap` metres beyond the last one (edge to edge, heading -z), shifted dx sideways and dy up
  const go=(dx,dy,gap,w,d,o)=>{o=o||{};cz=cz-cd/2-gap-d/2;cx+=dx;cy+=dy;cd=d;
    const p={x:r2(cx),y:r2(cy),z:r2(cz),w,d,h:o.h||1,color:o.c||cols[P.length%5],kind:o.kind||'normal',move:o.move||null};for(const k of['per','ph','grp','row','min','p2','drop','after'])if(o[k]!==undefined)p[k]=o[k];
    P.push(p);if(o.coin!==false)C.push([p.x,r2(p.y+1.1),p.z]);return p;};
  const put=(x,y,z,w,d,o)=>{o=o||{};const p={x:r2(x),y:r2(y),z:r2(z),w,d,h:o.h||1,color:o.c||cols[P.length%5],kind:o.kind||'normal',move:o.move||null};for(const k of['per','ph','grp','row','min','p2','drop','after'])if(o[k]!==undefined)p[k]=o[k];P.push(p);return p;};
  const cur=(p)=>{cx=p.x;cy=p.y;cz=p.z;cd=p.d;};
  const foe=(p,type,o)=>{o=o||{};E.push({type,x:r2(p.x+(o.dx||0)),y:p.y,z:r2(p.z+(o.dz||0)),hp:o.hp||2,speed:o.speed||3,shoots:!!o.shoots,color:o.color||({slime:'#47d16a',drone:'#4dabff',robot:'#ff9f1c',monster:'#c58cff',ghost:'#dfe6ff'})[type],size:o.size||1,patrol:o.patrol||null});};
  const cp=p=>CP.push([p.x,p.y,p.z]);
  const coinRow=(p,k)=>{for(let i=0;i<k;i++)C.push([p.x,r2(p.y+1.1),r2(p.z+p.d/2-(i+0.5)*p.d/k)]);};
  const adv={level:n,rocket:true,lock:'none',fallHurt:false,debris:[],lasers:[],fields:[],streams:[],core:null};
  let goal=null,boss=null;
  if(n===1){adv.lock='guards';
    go(0,0,2,4,4);go(2,0.5,2.5,4,4);go(-2,0.5,2.5,4,4);go(0,0,3,4,4,{move:{axis:'x',dist:2.5,speed:1}});
    const a=go(0,0.5,2.5,9,9,{coin:false});coinRow(a,3);foe(a,'slime',{hp:1,speed:2});
    go(3,0,2.5,4,4);go(3,1,2.5,4,4);go(0,0,2.5,4,4,{kind:'bounce'});
    const b=go(0,4,2,7,7);cp(b);
    go(-3,0,3,4,4);go(-3,0,3,4,4,{kind:'crumble'});go(0,0,2.5,4,4,{kind:'crumble'});
    const c=go(2,0.5,2.5,9,9,{coin:false});coinRow(c,3);foe(c,'drone',{hp:2,speed:2,shoots:true,dx:-2});foe(c,'slime',{hp:2,speed:2,dx:2});
    go(0,0,3,4,4,{move:{axis:'y',dist:1.5,speed:1}});go(0,1,2.5,4,4);
    const f=go(0,0,2.5,12,12,{coin:false});foe(f,'robot',{hp:2,speed:2,dz:3});goal={x:f.x,y:f.y,z:r2(f.z-3)};}
  if(n===2){adv.lock='guards';
    go(0,0,3.5,4,4);go(2,1,3.5,4,4);go(-1,1.5,3.5,4,4);
    const a=go(0,0,4,12,12,{coin:false});coinRow(a,4);adv.debris.push({kind:'fall',x:a.x,y:a.y,z:a.z,w:11,d:11,every:1.6});foe(a,'drone',{hp:2,speed:2,shoots:true,dx:3});
    go(0,0,4,4,4,{move:{axis:'x',dist:3,speed:1.2}});
    const br=go(0,0.5,4,4,16,{coin:false});coinRow(br,4);adv.debris.push({kind:'drift',x:br.x,y:br.y,z:br.z,w:4,d:15,axis:'x',every:2.2,speed:7});
    go(0,0,3.5,5,5,{kind:'bounce'});
    const b=go(0,5,2.5,8,8);cp(b);foe(b,'slime',{hp:2,speed:2,patrol:{axis:'x',dist:2.6,speed:1.3}});
    go(3,1.5,4.5,4,4);go(3,1.5,4.5,4,4);go(0,0,4,4,4,{move:{axis:'y',dist:2,speed:1}});
    const c=go(-2,2,4,10,10,{coin:false});coinRow(c,3);adv.debris.push({kind:'fall',x:c.x,y:c.y,z:c.z,w:9,d:9,every:1.5});
    foe(c,'robot',{hp:3,speed:3,patrol:{axis:'x',dist:3.4,speed:1.4},dz:2});foe(c,'robot',{hp:3,speed:3,patrol:{axis:'x',dist:3.4,speed:1.1},dz:-2});
    go(0,0,5,4,4);go(0,0,5,4,4,{kind:'crumble'});
    const br2=go(0,1,4.5,4,14,{coin:false});coinRow(br2,4);adv.debris.push({kind:'drift',x:br2.x,y:br2.y,z:br2.z,w:4,d:13,axis:'x',every:1.7,speed:8});
    const d=go(0,0,3.5,10,10);cp(d);foe(d,'robot',{hp:3,speed:3,patrol:{axis:'z',dist:3,speed:1.3},dx:-2});foe(d,'drone',{hp:2,speed:2,shoots:true,dx:3});
    go(-3,2,4,4,4);go(-3,2,4,4,4);
    const f=go(0,0,4,14,14,{coin:false});coinRow(f,3);adv.debris.push({kind:'fall',x:f.x,y:f.y,z:f.z,w:13,d:13,every:1.4});
    foe(f,'drone',{hp:2,speed:2,shoots:true,dx:-4});foe(f,'drone',{hp:2,speed:2,shoots:true,dx:4});goal={x:f.x,y:f.y,z:r2(f.z-4)};}
  if(n===3){adv.lock='boss';
    go(0,0,3,4,4);
    const k1=go(0,0,3,6,18,{coin:false});coinRow(k1,4);
    adv.lasers.push({x:k1.x,y:k1.y,z:r2(k1.z+4),len:6,axis:'x',on:1.6,off:1.8,ph:0,n:4,hgt:4.6});
    adv.lasers.push({x:k1.x,y:k1.y,z:r2(k1.z-4),len:6,axis:'x',on:1.6,off:1.8,ph:1.7,n:4,hgt:4.6});
    // shifting pathway: each platform appears as the one before starts to fade
    for(let k=0;k<5;k++)go(k%2?1.5:-1.5,0,2.5,4,4,{kind:'phase',per:5,ph:r2(((5-1.5*k)%5+5)%5)});
    const c1=go(0,0,3,8,8);cp(c1);
    const sw=go(0,0,2,5,20,{coin:false});coinRow(sw,5);adv.lasers.push({x:sw.x,y:sw.y,z:sw.z,len:5,axis:'x',on:1,off:0,n:1,hgt:0.75,move:{axis:'z',dist:8,speed:0.9}});
    const la=go(0,0,3,8,8);
    const lb=go(0,6,12,8,8);
    // ---- The Deep: a lower tier far below the low-gravity gap ----
    // Step or jump off the deck anywhere over the Deep box and you float down slowly onto it; miss the box and
    // you fall like usual. The low-gravity column reaches all the way down: ride it back up (about 13 s).
    const DEEP={depth:34,fall:4.2,lift:{r:3,speed:3.6,over:2.5}};   // depth below the deck, float speed (m/s), lift radius / speed / height over the top deck
    const fx=la.x,fz=r2((la.z+lb.z)/2),ly=r2(la.y-DEEP.depth);
    adv.fields.push({type:'lowg',x:fx,y:la.y,z:fz,r:11,h:16,g:0.33,down:DEEP.depth});
    const dk='#5f6b80';
    const d1=put(fx,ly,fz+30,18,16,{c:dk});            // landing deck (under the sweeper corridor)
    const pL=put(fx-11,r2(ly+1),fz+16,6,6,{c:'#c58cff'}),pR=put(fx+9.5,r2(ly+1),fz+16,6,6,{c:'#c58cff'});   // side pods
    const br3=put(fx,ly,fz+14,4,12,{c:dk});            // bridge
    const d2=put(fx,ly,fz,14,14,{c:dk});               // lift base: the column rises from its middle
    const pB=put(fx,r2(ly+1.5),fz-14,7,7,{c:'#ffd23f'}); // treasure pod behind the lift
    // coins: rings you walk / jump through, a row on the bridge, a spiral up the lift
    const ring=(x,y,z,R,k,ax)=>{for(let i=0;i<k;i++){const a=i/k*Math.PI*2;C.push(ax==='z'?[r2(x+Math.cos(a)*R),r2(y+1.7+Math.sin(a)*R),r2(z)]:[r2(x),r2(y+1.7+Math.sin(a)*R),r2(z+Math.cos(a)*R)]);}};
    ring(d1.x-4,d1.y,d1.z,1.4,8,'z');ring(d1.x+4,d1.y,d1.z-3,1.4,8,'z');ring(pL.x,pL.y,pL.z,1.3,6,'x');ring(pR.x,pR.y,pR.z,1.3,6,'x');
    coinRow(br3,4);ring(pB.x,pB.y,pB.z,1.5,10,'z');
    const top=r2(lb.y+DEEP.lift.over);for(let i=0;i<12;i++){const a=i*0.9,yy=ly+4+i*((top-4-(ly+4))/11);C.push([r2(fx+Math.cos(a)*1.6),r2(yy),r2(fz+Math.sin(a)*1.6)]);}
    // bad guys: Sprocket packs, shooting drones and a small Sentry guarding the treasure pod
    foe(d1,'robot',{hp:3,speed:3,patrol:{axis:'x',dist:5,speed:1.2},dz:3});foe(d1,'robot',{hp:3,speed:3,patrol:{axis:'x',dist:5,speed:1},dz:-3});
    foe(d1,'drone',{hp:2,speed:2,shoots:true,dx:-6,dz:-5});
    foe(pR,'drone',{hp:2,speed:2,shoots:true});foe(br3,'robot',{hp:3,speed:3,patrol:{axis:'z',dist:4,speed:1.3}});
    foe(d2,'robot',{hp:3,speed:3,patrol:{axis:'z',dist:4.5,speed:1.1},dx:-5});foe(d2,'robot',{hp:3,speed:3,patrol:{axis:'z',dist:4.5,speed:1.3},dx:5});
    E.push({type:'robot',x:pB.x,y:pB.y,z:r2(pB.z-2.2),hp:5,speed:0,shoots:false,attack:'laser',color:'#ff2448',size:1.3,patrol:null});
    adv.deep={x0:r2(fx-14.5),x1:r2(fx+13),z0:r2(fz-18),z1:r2(fz+39),top:la.y,y:ly,fall:DEEP.fall,guide:10,lift:{x:fx,z:fz,r:DEEP.lift.r,top,speed:DEEP.lift.speed}};
    for(let i=1;i<=4;i++)C.push([la.x,r2(la.y+1.5+i*1.4),r2(la.z-1.5-i*2.6)]);
    const k2=go(0,0,3,6,16,{coin:false});coinRow(k2,4);
    adv.lasers.push({x:k2.x,y:k2.y,z:r2(k2.z+5),len:6,axis:'x',on:1.2,off:1.3,ph:0,n:4,hgt:4.6});
    adv.lasers.push({x:k2.x,y:k2.y,z:k2.z,len:6,axis:'x',on:1.2,off:1.3,ph:1.25,n:4,hgt:4.6});
    adv.lasers.push({x:k2.x,y:k2.y,z:r2(k2.z-5),len:6,axis:'x',on:1.2,off:1.3,ph:0.6,n:4,hgt:4.6});
    const c2=go(0,0,3,8,8);cp(c2);foe(c2,'drone',{hp:2,speed:2,shoots:true});
    for(let k=0;k<5;k++)go(k%2?2:-2,k===2?1:0,2.5,4,4,{kind:'phase',per:4,ph:r2(((4-1.2*k)%4+4)%4)});
    const ar=go(0,0,3,18,18,{coin:false});coinRow(ar,4);cp(ar);
    boss={type:'robot',name:'Sentry X-9',x:ar.x,y:ar.y,z:r2(ar.z-3),hp:14,speed:2.5,shoots:false,attack:'laser',color:'#ff2448',size:2.4};
    const f=go(0,0,2.5,8,8);goal={x:f.x,y:f.y,z:f.z};}
  if(n===4){adv.lock='core';adv.fallHurt=true;
    const A=go(0,0,2,8,6);
    // Trial 1: lanes of sliding, spinning asteroids
    const sp=[3,-3.6,4.2,-4.8,5.2];let z=A.z-3-1.2-1.5;
    for(let k=0;k<5;k++){adv.streams.push({x:A.x,y:A.y,z:r2(z),axis:'x',len:28,speed:sp[k],n:4,size:3});z-=4.2;}
    cx=A.x;cz=r2(z+4.2);cd=3;const B=go(0,0,1.2,10,6);cp(B);
    // Trial 2: the crumbling grid (4 x 7 panels)
    const z0=B.z-3-1.5-1.5;for(let r=0;r<7;r++)for(let c=0;c<4;c++){put(B.x+(c-1.5)*3.3,B.y,z0-r*3.3,3,3,{kind:'collapse',grp:1,row:r,c:'#8a90a0'});if(c===(r%4))C.push([r2(B.x+(c-1.5)*3.3),r2(B.y+1.1),r2(z0-r*3.3)]);}
    cx=B.x;cz=r2(z0-6*3.3);cd=3;const Cc=go(0,0,1.5,10,6);cp(Cc);
    // Trial 3: gravity wells beside a narrow path
    for(let k=0;k<7;k++){const p=go(0,k%3===1?0.6:0,3,3,3);if(k<6)adv.fields.push({type:'well',x:r2(p.x+(k%2?6:-6)),y:p.y,z:r2(p.z-1.5-1.5),r:8,pull:10});}
    const D=go(0,0,3,8,6);cp(D);
    // The Dread-Eye arena
    const fl=go(0,0,2,24,24,{drop:true,coin:false,c:'#5f6b80'});const ax=fl.x,az=fl.z,py=fl.y+2.6;
    const nodes=[];[[-7,-7],[7,-7],[-7,7],[7,7]].forEach(([dx,dz],i)=>{put(ax+dx,py,az+dz,5,5,{kind:'shrink',p2:true,per:6,ph:r2(i*1.57),min:0.45,c:'#ff6fae'});if(i<3)nodes.push([r2(ax+dx),py,r2(az+dz)]);});
    [[0,-10],[0,10],[-10,0],[10,0]].forEach(([dx,dz],i)=>{put(ax+dx,py,az+dz,3.4,3.4,{kind:'shrink',p2:true,per:5,ph:r2(0.8+i*1.3),min:0.55,c:'#c58cff'});C.push([r2(ax+dx),r2(py+1.1),r2(az+dz)]);});
    adv.core={x:ax,y:r2(fl.y+6.5),z:az,hp:18,nodes,beams:2,beamY:fl.y,beamR:12.5,beamSpeed:0.75,safe:[ax,py,r2(az+10)],name:'Dread-Eye'};
    const R=put(ax,py,az-17,8,8,{after:true,c:'#ffd23f'});goal={x:R.x,y:R.y,z:R.z};}
  // ---- difficulty: Normal is the level as designed ----
  const D={easy:{hp:7,es:0.75,hpE:0,every:1.5,on:0.8,off:1.35,per:1.25,lane:0.75,coll:1.6,still:0.8,coreHp:12,beam:0.55,ringP:7,ringV:5.2,rate:2.2,aim:1.7,boss:10,pull:0.7,fall:false},
    normal:{hp:5,es:1,hpE:0,every:1,on:1,off:1,per:1,lane:1,coll:1.1,still:0.5,coreHp:18,beam:0.75,ringP:5.5,ringV:6.5,rate:1.7,aim:1.35,boss:14,pull:1,fall:n===4},
    hard:{hp:3,es:1.25,hpE:1,every:0.7,on:1.15,off:0.8,per:0.85,lane:1.2,coll:0.8,still:0.35,coreHp:24,beam:0.95,ringP:4.6,ringV:7.6,rate:1.3,aim:1.05,boss:18,pull:1.25,fall:n>=3}}[diff];
  adv.diff=diff;adv.fallHurt=D.fall;adv.collapseT=D.coll;adv.stillT=D.still;adv.coreRate=D.rate;adv.ringP=D.ringP;adv.ringV=D.ringV;adv.aimT=D.aim;
  for(const d of adv.debris)d.every=r2(d.every*D.every);
  for(const l of adv.lasers)if(l.off>0){l.on=r2(l.on*D.on);l.off=r2(l.off*D.off);}else if(l.move)l.move.speed=r2(l.move.speed*(diff==='easy'?0.8:diff==='hard'?1.2:1));
  for(const p of P)if(p.kind==='phase')p.per=r2(p.per*D.per),p.ph=r2(p.ph*D.per);
  for(const L of adv.streams)L.speed=r2(L.speed*D.lane);
  for(const f of adv.fields)if(f.type==='well')f.pull=r2(f.pull*D.pull);
  for(const e of E)e.hp+=D.hpE;
  if(boss)boss.hp=D.boss;if(adv.core){adv.core.hp=D.coreHp;adv.core.beamSpeed=D.beam;}
  return{title:n+' · '+ADV_NAMES[n-1]+(diff==='normal'?'':' ('+(diff==='easy'?'Easy':'Hard')+')'),note:'',theme:{sky:'#02030a',ground:'#3a3f4f',floor:'void',light:'night',decor:'crystals',env:'space'},style:'cartoon',camera:'third',kind:'adventure',
    player:{speed:6,jump:6,gravity:5,hp:D.hp,color:'#ff5a36'},blaster:{kind:'laser',color:'#4dfff0',rate:6},tune:{enemySpeed:D.es},
    platforms:P,hazards:[],coins:C.filter(c=>!(Math.hypot(c[0]-goal.x,c[2]-goal.z)<3.4&&Math.abs(c[1]-goal.y)<7)),checkpoints:CP,enemies:E,boss,goal,win:'goal',timeLimit:0,music:n===4?'orchestral':'synthwave',zones:[],sounds:{},adv};
}
const ARENA_SEAT_COL=['#4dc3ff','#ff9f1c','#47d16a','#c58cff','#ff4d5e','#f2efe6'];  // seat = suit colour: blue, orange, green, purple, red, white
// ---------- PvP arena: a mirror-image space deck for 2 to 6 players ----------
// One start pad per player, evenly spaced around a square deck. Between every two neighbouring pads sits a
// power-up perch (shield / jet, taking turns), so each player has the same walk to the perches beside them.
// Pink bounce pads sit in front of each perch; the portal floats over the middle and drops bad guys.
function arenaDeck(n){
  const r2=v=>Math.round(v*100)/100;const P=[];const put=(x,y,z,w,d,c,o)=>{P.push(Object.assign({x:r2(x),y,z:r2(z),w,d,h:1,color:c,kind:'normal',move:null},o||{}));};
  const deck={2:14,3:16,4:18,5:20,6:22}[n],h=deck/2;
  // how far out along angle a to clear the square deck by `gap`, for something `half` wide
  const out=(a,gap,half)=>{const m=Math.max(Math.abs(Math.cos(a)),Math.abs(Math.sin(a)));return(h+gap+half)/m;};
  put(0,0,0,deck,deck,'#5f6b80');
  const seatCol=ARENA_SEAT_COL,seats=[],pads=[];
  for(let i=0;i<n;i++){const a=Math.PI+i*2*Math.PI/n,R=out(a,3,3);const x=Math.cos(a)*R,z=Math.sin(a)*R;put(x,0,z,6,6,seatCol[i]);seats.push([r2(x),0,r2(z)]);
    const b=a+Math.PI/n,Rp=out(b,2.5,2.5),px=Math.cos(b)*Rp,pz=Math.sin(b)*Rp;put(px,1.2,pz,5,5,i%2?'#ffd23f':'#7fdcff');pads.push({k:i%2?'jet':'shield',x:r2(px),y:1.2,z:r2(pz)});
    const rb=h-1.6;put(Math.cos(b)*rb,0.25,Math.sin(b)*rb,2.2,2.2,'#ff6fae',{kind:'bounce',h:0.5}); // pink bounce pad on the deck, toward the perch
    put(Math.cos(a)*3.4,1.2,Math.sin(a)*3.4,1.6,1.6,'#8a90a0',{h:1.2});}                         // cover block between you and the middle
  let far=0;for(const s of seats)far=Math.max(far,Math.hypot(s[0],s[2]));
  put(0,8,-(far+9),4,4,'#2a3350');  // lookout: late joiners watch from here until the next round
  // bad-guy pool (asleep until the portal drops them): 2 of each
  const E=[];for(let k=0;k<6;k++){const ty=['robot','drone','slime'][k%3];E.push({type:ty,x:r2((k-2.5)*1.2),y:0,z:0,hp:ty==='slime'?1:2,speed:2,shoots:false,color:{slime:'#47d16a',drone:'#4dabff',robot:'#ff9f1c'}[ty],size:1,patrol:null});}
  pads.push(...arenaWeapons('deck',n,{h}));
  const adv={level:0,rocket:false,lock:'none',fallHurt:true,pvp:true,pvpN:n,pvpMap:'deck',pvpT:10,deck,debris:[],lasers:[],fields:[],streams:[],core:null,
    pads,seats,look:[0,8,r2(-(far+9))],portal:[0,9,0]};
  return{title:'PvP Arena',note:'',theme:{sky:'#02030a',ground:'#3a3f4f',floor:'void',light:'night',decor:'crystals',env:'space'},style:'cartoon',camera:'third',kind:'adventure',
    player:{speed:6,jump:6,gravity:5,hp:3,color:'#ff5a36'},blaster:{kind:'laser',color:'#4dfff0',rate:6},tune:{enemySpeed:1},
    platforms:P,hazards:[],coins:[],checkpoints:[],enemies:E,boss:null,goal:{x:0,y:0,z:0},win:'pvp',timeLimit:0,music:'synthwave',zones:[],sounds:{},adv};
}

// shared bits for the newer arenas
function arenaFoes(){const E=[];for(let k=0;k<6;k++){const ty=['robot','drone','slime'][k%3];E.push({type:ty,x:Math.round((k-2.5)*1.2*100)/100,y:0,z:0,hp:ty==='slime'?1:2,speed:2,shoots:false,color:{slime:'#47d16a',drone:'#4dabff',robot:'#ff9f1c'}[ty],size:1,patrol:null});}return E;}
// LAVA FORGE (the game's glowing lava look, like the lava world): a ring of stone around a lava pit,
// with volcanoes rising out of the lava all around and lava running down them. Ferries cross the pit, Tesla gates guard the ring
// between start pads, and every 20 s the lava erupts (the page starts it on every iPad at once):
// anyone standing on the low ring gets burned, high pads and perches are safe.
function arenaForge(n){
  const r2=v=>Math.round(v*100)/100;const P=[];const put=(x,y,z,w,d,c,o)=>{P.push(Object.assign({x:r2(x),y,z:r2(z),w,d,h:1,color:c,kind:'normal',move:null},o||{}));};
  const RING=12;for(let k=0;k<12;k++){const a=k*Math.PI/6;put(Math.cos(a)*RING,0,Math.sin(a)*RING,6,6,k%2?'#5a4a44':'#6b5650');}
  put(0,0.6,0,4,4,'#3b2e2a');                                                    // tiny island in the pit
  put(-4,0.3,-2.6,3,3,'#8a6a3a',{move:{axis:'x',dist:4,speed:0.7}});put(4,0.3,2.6,3,3,'#8a6a3a',{move:{axis:'x',dist:4,speed:0.7}}); // ferries
  const seats=[],pads=[],lasers=[];
  for(let i=0;i<n;i++){const a=Math.PI+i*2*Math.PI/n,R=n===5?20.5:19.5;const x=Math.cos(a)*R,z=Math.sin(a)*R;put(x,1.2,z,6,6,ARENA_SEAT_COL[i]);seats.push([r2(x),1.2,r2(z)]);
    const b=a+Math.PI/n,Rp=19.5,px=Math.cos(b)*Rp,pz=Math.sin(b)*Rp;put(px,1.8,pz,5,5,i%2?'#ffd23f':'#7fdcff');pads.push({k:i%2?'jet':'shield',x:r2(px),y:1.8,z:r2(pz)});
    const rb=RING+0.2;put(Math.cos(b)*(RING-4.6),0.2,Math.sin(b)*(RING-4.6),2.2,2.2,'#ff6fae',{kind:'bounce',h:0.4});
    // a Tesla gate across the ring halfway between your pad and the next one
    const gx=Math.cos(b)*rb,gz=Math.sin(b)*rb;lasers.push({x:r2(gx),y:0,z:r2(gz),len:7,axis:Math.abs(Math.cos(b))>Math.abs(Math.sin(b))?'x':'z',on:1.6,off:2.2,ph:i*0.9,n:3,hgt:3,move:null});}
  let far=0;for(const s of seats)far=Math.max(far,Math.hypot(s[0],s[2]));
  put(0,8,-(far+9),4,4,'#3b2e2a');
  pads.push(...arenaWeapons('forge',n,{}));
  const adv={level:0,rocket:false,lock:'none',fallHurt:true,pvp:true,pvpN:n,pvpMap:'forge',pvpT:10,deck:2*RING,ringR:RING,debris:[],lasers,fields:[],streams:[],core:null,
    pads,seats,look:[0,8,r2(-(far+9))],portal:[0,9,0],
    volcanoes:9};  // how many; buildVolcanoes scatters them far out (same spots on every iPad)
  return{title:'Lava Forge',note:'',theme:{sky:'#3a0d05',ground:'#4a2a1e',floor:'lava',light:'sunset',decor:'rocks',env:'plain'},style:'cartoon',camera:'third',kind:'adventure',
    player:{speed:6,jump:6,gravity:5,hp:3,color:'#ff5a36'},blaster:{kind:'laser',color:'#ffd23f',rate:6},tune:{enemySpeed:1},
    platforms:P,hazards:[],coins:[],checkpoints:[],enemies:arenaFoes(),boss:null,goal:{x:0,y:0,z:0},win:'pvp',timeLimit:0,music:'chiptune',zone:'lava',zones:[],sounds:{},adv};
}
// ASTEROID DRIFT: no deck, just drifting asteroids and pink bounce pads in low gravity (big floaty
// jumps, so knock-offs matter). Floaters cross the arena or bob up and down. Every asteroid can be
// blasted apart (the host counts the hits; they grow back after a while). After 60 s the outer asteroids crumble one by one (sudden death).
function arenaDrift(n){
  const r2=v=>Math.round(v*100)/100;const P=[];const put=(x,y,z,w,d,c,o)=>{P.push(Object.assign({x:r2(x),y,z:r2(z),w,d,h:1.4,color:c,kind:'normal',move:null},o||{}));};
  const rock=['#7d6f62','#6b5f55','#8a7c6d'];
  put(0,0,0,7,7,'#6b5f55');                                                                       // big centre rock
  // middle ring: 2 per player, rock / pink bounce pad taking turns, so every player gets the same pattern
  for(let k=0;k<2*n;k++){const a=Math.PI+k*Math.PI/n+Math.PI/(2*n),R=n>4?10.5:9.5;const bounce=k%2===1;put(Math.cos(a)*R,bounce?0.2:0.4,Math.sin(a)*R,bounce?3:4.5,bounce?3:4.5,bounce?'#ff6fae':rock[k%3],bounce?{kind:'bounce',h:0.5}:{move:{axis:'y',dist:0.7,speed:0.6}});}
  const OUT=16.5,seatA=[];for(let i=0;i<n;i++)seatA.push(((Math.PI+i*2*Math.PI/n)%(2*Math.PI)+2*Math.PI)%(2*Math.PI));
  const isSeat=a=>seatA.some(s=>Math.abs(((a-s+3*Math.PI)%(2*Math.PI))-Math.PI)<0.27);  // skip outer rocks that would sit on a start pad (5 players don't line up with the 30° grid)
  for(let k=0;k<12;k++){const a=k*Math.PI/6;if(isSeat(a))continue;put(Math.cos(a)*OUT,0,Math.sin(a)*OUT,3.6,3.6,rock[k%3],{move:{axis:k%2?'x':'z',dist:0.8,speed:0.4}});}
  // floaters you can ride: two drift across the arena, two bob up and down like lifts
  put(0,3.4,13,3.4,3.4,rock[1],{move:{axis:'x',dist:9,speed:0.32}});put(0,3.4,-13,3.4,3.4,rock[2],{move:{axis:'x',dist:9,speed:0.32}});
  put(13,1.6,0,3.2,3.2,rock[0],{move:{axis:'y',dist:3.2,speed:0.45}});put(-13,1.6,0,3.2,3.2,rock[1],{move:{axis:'y',dist:3.2,speed:0.45}});
  const seats=[],pads=[];
  for(let i=0;i<n;i++){const a=Math.PI+i*2*Math.PI/n;const x=Math.cos(a)*OUT,z=Math.sin(a)*OUT;put(x,0,z,5,5,ARENA_SEAT_COL[i]);seats.push([r2(x),0,r2(z)]);
    const b=a+Math.PI/n;pads.push({k:i%2?'jet':'shield',x:r2(Math.cos(b)*3),y:0,z:r2(Math.sin(b)*3)});}  // power-ups ring the centre rock (the Rocket sits in the middle)
  let far=0;for(const s of seats)far=Math.max(far,Math.hypot(s[0],s[2]));
  put(0,8,-(far+9),4,4,'#2a3350');
  pads.push(...arenaWeapons('drift',n,{}));
  const adv={level:0,rocket:false,lock:'none',fallHurt:true,pvp:true,pvpN:n,pvpMap:'drift',pvpT:10,deck:14,doomR:OUT,smash:true,debris:[],lasers:[],fields:[],streams:[],core:null,
    pads,seats,look:[0,8,r2(-(far+9))],portal:[0,10,0]};
  return{title:'Asteroid Drift',note:'',theme:{sky:'#02030a',ground:'#3a3f4f',floor:'void',light:'night',decor:'crystals',env:'space'},style:'cartoon',camera:'third',kind:'adventure',
    player:{speed:6,jump:6,gravity:1.5,hp:3,color:'#ff5a36'},blaster:{kind:'laser',color:'#4dfff0',rate:6},tune:{enemySpeed:1},
    platforms:P,hazards:[],coins:[],checkpoints:[],enemies:arenaFoes(),boss:null,goal:{x:0,y:0,z:0},win:'pvp',timeLimit:0,music:'synthwave',zones:[],sounds:{},adv};
}
const ARENAS={deck:'Space Deck',forge:'Lava Forge',drift:'Asteroid Drift'};
// ---------- PvP special weapons (picked up from perches like the shield and jetpack) ----------
// While you hold one, it takes over the Blast button (icon + ammo); when the ammo runs out Blast comes back.
// resp = seconds until the perch offers it again (an arena perch can override it with its own `resp`).
const WEAPONS={
  laser:{name:'Laser',icon:'⚡',ammo:3,resp:40,charge:0.75,range:45,cd:0.6,hitR:0.75},   // 0.75 s red warning beam, then a lethal beam
  rpg:{name:'Rocket',icon:'🚀',ammo:1,resp:45,lock:1,range:38,cone:0.906,speed:15,turn:1.7,life:7,hitR:1.1,shake:3.2,shakeR:16}, // 1 s lock-on, homing
  flash:{name:'Flash',icon:'💥',ammo:1,resp:20,throwV:12,up:6.5,fuse:1.2,radius:6.5,slow:3,slowK:0.45}};       // thrown, slows everyone near it but you
// weapon perches for each arena (fair spots, away from start pads, Tesla gates and the portal drop zone)
function arenaWeapons(map,n,info){const r2=v=>Math.round(v*100)/100,W=[];
  if(map==='deck'){// greedy: the spots on the deck with the most room from cover blocks, pink pads, the middle and each other
    const h=info.h,feat=[[0,0,3]];for(let i=0;i<n;i++){const a=Math.PI+i*2*Math.PI/n;feat.push([Math.cos(a)*3.4,Math.sin(a)*3.4,0.8],[Math.cos(a+Math.PI/n)*(h-1.6),Math.sin(a+Math.PI/n)*(h-1.6),1.1]);}
    for(const k of['laser','rpg','flash']){let bx=0,bz=0,bv=-1;for(let x=-(h-1.6);x<=h-1.6;x+=0.5)for(let z=-(h-1.6);z<=h-1.6;z+=0.5){let v=1e9;for(const f of feat)v=Math.min(v,Math.hypot(f[0]-x,f[1]-z)-f[2]);if(v>bv+1e-6){bv=v;bx=x;bz=z;}}
      W.push({k,x:r2(bx),y:0,z:r2(bz)});feat.push([bx,bz,h*0.7]);}}   // (picked spots push the next ones far away, so they spread round the deck)
  else if(map==='forge'){W.push({k:'rpg',x:0,y:0.6,z:0});   // the little island in the lava pit
    const gates=[],R=12;for(let i=0;i<n;i++)gates.push(Math.PI+i*2*Math.PI/n+Math.PI/n);
    const clear=a=>Math.min(...gates.map(g=>Math.abs(Math.atan2(Math.sin(a-g),Math.cos(a-g)))));
    let best=0,bv=-1;for(let k=0;k<24;k++){const a=k*Math.PI/12,v=Math.min(clear(a),clear(a+Math.PI));if(v>bv){bv=v;best=a;}}
    W.push({k:'laser',x:r2(Math.cos(best)*R),y:0,z:r2(Math.sin(best)*R)},{k:'flash',x:r2(Math.cos(best+Math.PI)*R),y:0,z:r2(Math.sin(best+Math.PI)*R)});}
  else{const R=n>4?10.5:9.5,ang=k=>Math.PI+k*Math.PI/n+Math.PI/(2*n),k2=2*Math.floor(n/2);
    W.push({k:'rpg',x:0,y:0,z:0},{k:'laser',x:r2(Math.cos(ang(0))*R),y:0.4,z:r2(Math.sin(ang(0))*R)},{k:'flash',x:r2(Math.cos(ang(k2))*R),y:0.4,z:r2(Math.sin(ang(k2))*R)});}
  return W;}
function arena(n,map){n=Math.max(2,Math.min(6,Math.round(+n)||2));return map==='forge'?arenaForge(n):map==='drift'?arenaDrift(n):arenaDeck(n);}
return{create,normalize,demo,adventure,arena,ARENAS,WEAPONS,ADV_NAMES,Audio,SFX,EVENTS,EV,MUSIC,AMB};
})();
