(function(T){
 window.__glb={loads:{},mixers:0,plays:[]};
 function col(){return{r:1,g:1,b:1,copy(){return this;},set(){return this;}};}
 function mat(n,e){return{name:n,color:col(),emissive:col(),emissiveIntensity:e,userData:{},clone(){return mat(n,e);}};}
 class N extends T.Group{constructor(n){super();this.name=n;}}
 function boss(){const sc=new N('Rig');sc.userData.bounds=[-3.2,-3.2,-1.3,3.2,3.2,1.5];const r=new N('Root');sc.add(r);
   ['Hull','ArmorEven','ArmorOdd','Eye','Brow','FireOrbit','PlasmaOrbit','BlueOrbit','Lightning'].forEach(n=>r.add(new N(n)));
   ['Armor | midnight violet','Plating | orange enamel','Iris ember','Plasma cyan','Pupil | obsidian','Molten gold','Lightning gold','Plasma violet'].forEach((n,i)=>{const m=new T.Mesh({},mat(n,n.startsWith('Pupil')||n.startsWith('Armor')||n.startsWith('Plating')?0:2));m.isMesh=true;sc.add(m);});sc.__make=boss;return sc;}
 function drone(){const sc=new N('Rig');sc.userData.bounds=[-0.74,-0.76,-0.46,0.74,0.83,0.51];const r=new N('Root');sc.add(r);
   ['Hull','ArmorEven','ArmorOdd','Eye','Brow','Emitter'].forEach(n=>r.add(new N(n)));const po=new N('PulseOrigin');po.position.set(0,-0.752,0);r.add(po);
   ['Armor | midnight violet','Emitter crimson','Molten gold'].forEach(n=>{const m=new T.Mesh({},mat(n,1));m.isMesh=true;sc.add(m);});sc.__make=drone;return sc;}
 function pip(){const sc=new N('Rig');sc.add(new N('Root'));sc.__make=pip;return sc;}
 const CL={boss:['Idle','Charge','Hit','Defeat'],drone:['Idle','Charge','Pulse','Hit']};
 T.GLTFLoader=class{load(url,ok,_,bad){__glb.loads[url]=(__glb.loads[url]||0)+1;if(window.__noBoss&&/dread|drone/.test(url))return setTimeout(()=>bad(new Error('404')),5);
   const k=/dread/.test(url)?'boss':/drone/.test(url)?'drone':null;
   setTimeout(()=>ok({scene:k==='boss'?boss():k==='drone'?drone():pip(),animations:(CL[k]||['Idle','Run','Jump']).map(n=>({name:n,tracks:[{name:'Root.quaternion'}]}))}),10);}};
 T.SkeletonUtils={clone(o){return o.__make?o.__make():o;}};T.LoopOnce=2200;
 T.AnimationMixer=class{constructor(){__glb.mixers++;}clipAction(c){const a={timeScale:1,reset(){return a;},setEffectiveWeight(){return a;},fadeIn(){return a;},fadeOut(){return a;},play(){__glb.plays.push(c.name);return a;},setLoop(l){a.loop=l;return a;}};return a;}update(){}};
})(window.THREE);