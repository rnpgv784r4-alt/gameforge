// Renders assets/thumbs/<id>.png (transparent, 192 px) for every model in assets/catalog.json.
//   node tools/assets/thumbs.mjs [three_r128_dir] [playwright_module]
// Uses headless Chrome and three r128 (the same version the game uses), served from a local copy.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const THREE = process.argv[2] || '/tmp/three128';
const PW = process.argv[3] || '/opt/node22/lib/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const cat = JSON.parse(readFileSync(join(REPO, 'assets/catalog.json'), 'utf8'));
mkdirSync(join(REPO, 'assets/thumbs'), { recursive: true });
const html = `<!doctype html><body style="margin:0;background:transparent"><canvas id="c" width="192" height="192"></canvas>
<script src="/three/build/three.min.js"></script><script src="/three/examples/js/loaders/GLTFLoader.js"></script><script>
const R=new THREE.WebGLRenderer({canvas:c,alpha:true,antialias:true,preserveDrawingBuffer:true});R.setClearColor(0,0);R.outputEncoding=THREE.sRGBEncoding;
const S=new THREE.Scene();S.add(new THREE.HemisphereLight(0xfff4e8,0x40304a,1.15));const d=new THREE.DirectionalLight(0xffffff,0.9);d.position.set(3,6,4);S.add(d);
const C=new THREE.PerspectiveCamera(30,1,0.05,500);const L=new THREE.GLTFLoader();
window.shot=url=>new Promise((ok,no)=>L.load(url,g=>{while(S.children.length>2)S.remove(S.children[2]);const o=g.scene;S.add(o);
  const b=new THREE.Box3().setFromObject(o),s=b.getSize(new THREE.Vector3()),m=b.getCenter(new THREE.Vector3()),r=Math.max(s.x,s.y,s.z)*0.5,
  dist=r/Math.sin(THREE.MathUtils.degToRad(15))*1.02;C.position.set(m.x+dist*0.62,m.y+dist*0.5,m.z+dist*0.6);C.lookAt(m);C.near=dist/50;C.far=dist*4;C.updateProjectionMatrix();
  R.render(S,C);ok(c.toDataURL('image/png'));},undefined,e=>no(String(e))));
</script>`;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 192, height: 192 } });
await ctx.route('**/*', r => {
  const u = new URL(r.request().url());
  if (u.pathname === '/') return r.fulfill({ body: html, contentType: 'text/html' });
  const f = u.pathname.startsWith('/three/') ? join(THREE, u.pathname.slice(7)) : join(REPO, u.pathname);
  return existsSync(f) ? r.fulfill({ body: readFileSync(f), contentType: extname(f) === '.js' ? 'text/javascript' : 'application/octet-stream' }) : r.fulfill({ status: 404 });
});
const p = await ctx.newPage();
p.on('pageerror', e => console.error('page:', e.message));
await p.goto('http://thumbs.test/');
let n = 0;
for (const a of cat.assets) {
  if (!a.model) continue;
  const url = await p.evaluate(u => window.shot(u), '/' + a.model);
  writeFileSync(join(REPO, a.thumb), Buffer.from(url.split(',')[1], 'base64'));
  n++;
}
console.log('thumbnails:', n);
await b.close();
