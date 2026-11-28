(function(){
class V{constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;}set(x,y,z){this.x=x;this.y=y;this.z=z;return this;}copy(v){this.x=v.x;this.y=v.y;this.z=v.z;return this;}clone(){return new V(this.x,this.y,this.z);}
add(v){this.x+=v.x;this.y+=v.y;this.z+=v.z;return this;}sub(v){this.x-=v.x;this.y-=v.y;this.z-=v.z;return this;}addScaledVector(v,s){this.x+=v.x*s;this.y+=v.y*s;this.z+=v.z*s;return this;}
multiplyScalar(s){this.x*=s;this.y*=s;this.z*=s;return this;}length(){return Math.hypot(this.x,this.y,this.z);}normalize(){const l=this.length()||1;return this.multiplyScalar(1/l);}
distanceTo(v){return Math.hypot(this.x-v.x,this.y-v.y,this.z-v.z);}dot(v){return this.x*v.x+this.y*v.y+this.z*v.z;}lerp(v,a){this.x+=(v.x-this.x)*a;this.y+=(v.y-this.y)*a;this.z+=(v.z-this.z)*a;return this;}
setScalar(s){this.x=this.y=this.z=s;return this;}applyAxisAngle(ax,a){const c=Math.cos(a),s=Math.sin(a),x=this.x,z=this.z;this.x=x*c+z*s;this.z=-x*s+z*c;return this;}}
class C{constructor(c){this.v=c;}convertSRGBToLinear(){return this;}copy(o){this.v=o.v;return this;}set(c){if(typeof c!=='string'&&typeof c!=='number')throw new Error('bad color '+c);this.v=c;return this;}lerp(){return this;}getHexString(){return 'aabbcc';}}
class O{constructor(){this.position=new V();this.rotation={x:0,y:0,z:0,set(a,b,c){this.x=a;this.y=b;this.z=c;return this;}};this.scale=new V(1,1,1);this.children=[];this.visible=true;this.userData={};}
add(o){if(o&&o.parent&&o.parent!==this&&o.parent.remove)o.parent.remove(o);this.children.push(o);if(o)o.parent=this;return this;}remove(o){this.children=this.children.filter(x=>x!==o);if(o&&o.parent===this)o.parent=null;return this;}traverse(f){f(this);this.children.forEach(c=>c.traverse?c.traverse(f):f(c));}lookAt(){}rotateX(){}}
class G{constructor(){this.userData={};}dispose(){}}
const geo=['BoxGeometry','CylinderGeometry','SphereGeometry','ConeGeometry','TorusGeometry','PlaneGeometry','DodecahedronGeometry','OctahedronGeometry','RingGeometry'];
class M{constructor(p){p=p||{};this.color=new C(p.color);this.opacity=p.opacity||1;this.emissive=new C(p.emissive||0);this.userData={};this.map=p.map||null;}}
class Mesh extends O{constructor(g,m){super();if(!g||!m)throw new Error('mesh needs geo+mat');this.geometry=g;this.material=m;this.isMesh=true;}}
class Light extends O{constructor(c,g,i){super();this.color=new C(c);this.groundColor=new C(g||0);this.intensity=i;this.shadow={mapSize:{x:1024,set(a){this.x=a;}},camera:{updateProjectionMatrix(){}}};this.target=new O();}}
const T={Vector3:V,Color:C,Scene:class extends O{},Group:class extends O{},Mesh,Sprite:class extends O{constructor(m){super();this.material=m;}},SpriteMaterial:M,MeshLambertMaterial:M,MeshBasicMaterial:M,
 PerspectiveCamera:class extends O{constructor(){super();this.aspect=1;this.fov=60;}updateProjectionMatrix(){}},HemisphereLight:Light,DirectionalLight:Light,Fog:class{constructor(c){this.color=new C(c);}},
 CanvasTexture:class{constructor(){this.repeat={set(){}};this.userData={};}clone(){return new T.CanvasTexture();}},EdgesGeometry:class{constructor(g){if(!g)throw new Error('edges needs geo');this.userData={};}dispose(){}},LineSegments:class extends O{constructor(g,m){super();if(!g||!m)throw new Error('line needs geo+mat');this.geometry=g;}},LineBasicMaterial:M,GridHelper:class extends O{},RepeatWrapping:1000,NearestFilter:1003,WebGLRenderer:class{constructor(){this.shadowMap={};this.capabilities={getMaxAnisotropy(){return 8;}};}getPixelRatio(){return 1;}setPixelRatio(){}setSize(){}render(){window.__frames=(window.__frames||0)+1;}dispose(){}},PCFSoftShadowMap:2,DoubleSide:2,MeshStandardMaterial:M,MeshPhysicalMaterial:M,
IcosahedronGeometry:class{constructor(){const a=new Float32Array(9*80);this.userData={};this.attributes={position:{count:240,array:a,getX:i=>a[i*3]||0.5,getY:i=>a[i*3+1]||0.5,getZ:i=>a[i*3+2]||0.5,setXYZ(i,x,y,z){if(!isFinite(x+y+z))throw new Error('NaN vertex');a[i*3]=x;a[i*3+1]=y;a[i*3+2]=z;}}};}computeVertexNormals(){}dispose(){}},
InstancedMesh:class extends O{constructor(g,m,n){super();if(!g||!m||!(n>0))throw new Error('bad instanced');this.geometry=g;this.material=m;this.count=n;this.instanceMatrix={needsUpdate:false};this.isMesh=true;}setMatrixAt(i){if(i>=this.count)throw new Error('instance out of range');}},
Matrix4:class{compose(){return this;}},Quaternion:class{setFromEuler(){return this;}},Euler:class{constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;}},
PMREMGenerator:class{fromEquirectangular(){return{texture:{}};}dispose(){}},
ShaderMaterial:class{constructor(p){p=p||{};if(!p.vertexShader||!p.fragmentShader)throw new Error('shader src');this.uniforms=p.uniforms||{};this.userData={};}},
 PointsMaterial:M,
 BufferAttribute:class{constructor(a,n){if(!(a instanceof Float32Array)||n!==3)throw new Error('bad attr');this.array=a;this.count=a.length/3;}getX(i){return this.array[i*3];}getY(i){return this.array[i*3+1];}getZ(i){return this.array[i*3+2];}setXYZ(i,x,y,z){if(i>=this.count||!isFinite(x+y+z))throw new Error('bad xyz');this.array[i*3]=x;this.array[i*3+1]=y;this.array[i*3+2]=z;}},
 BufferGeometry:class{constructor(){this.attributes={};this.userData={};}setAttribute(n,a){this.attributes[n]=a;return this;}dispose(){}},
 Points:class extends O{constructor(g,m){super();if(!g||!m)throw new Error('points needs geo+mat');this.geometry=g;this.material=m;}},
AdditiveBlending:2,BackSide:1,sRGBEncoding:3001,LinearEncoding:3000,ACESFilmicToneMapping:4,NoToneMapping:0};
geo.forEach(n=>T[n]=G);window.THREE=T;})();
