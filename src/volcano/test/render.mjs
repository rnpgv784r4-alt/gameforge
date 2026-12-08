import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const [, , DATA, OUT, mode = 'stills'] = process.argv;
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', m => console.log('[page]', m.text()));
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.route('http://volcano.test/**', route => {
  const url = new URL(route.request().url());
  if (url.pathname === '/') return route.fulfill({ body: readFileSync(new URL('./preview.html', import.meta.url)), contentType: 'text/html' });
  if (url.pathname.startsWith('/data/')) return route.fulfill({ body: readFileSync(`${DATA}/${url.pathname.slice(6)}`) });
  return route.fulfill({ status: 404 });
});
await page.goto('http://volcano.test/');
await page.waitForFunction(() => window.__result && (window.__api || window.__result.error), null, { timeout: 120000 });
const result = await page.evaluate(() => window.__result);
writeFileSync(`${OUT}/shader-compile-log.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result.compile.map(c => `${c.ok ? 'OK ' : 'ERR'} ${c.name}${c.error ? ' :: ' + c.error : ''}`), null, 1));
if (result.error) { await browser.close(); process.exit(1); }

const cams = JSON.parse(process.env.CAMS || 'null') || {
  gameplay: { eye: [26, 19, 44], target: [0, 3.5, -6], fov: 42 },
};
const shot = async (name, frame, cam, w = 1280, h = 720) => {
  await page.evaluate(([f, c, w, h]) => { __api.size(w, h); __api.draw(f, __api.camera(c.eye, c.target, c.fov, w, h)); }, [frame, cam, w, h]);
  const data = await page.evaluate(() => document.getElementById('c').toDataURL('image/png'));
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(data.split(',')[1], 'base64'));
};
if (mode === 'stills') {
  for (const [name, cam] of Object.entries(cams)) {
    await shot(name, 0, cam);
    const m = await page.evaluate(([c]) => { __api.size(1280, 720); return __api.mask(0, __api.camera(c.eye, c.target, c.fov, 1280, 720)); }, [cam]);
    const data = await page.evaluate(() => document.getElementById('c').toDataURL('image/png'));
    writeFileSync(`${OUT}/${name}-crustmask.png`, Buffer.from(data.split(',')[1], 'base64'));
    console.log(name, 'crust coverage (camera, rest + motion frame 0):', JSON.stringify(m));
  }
} else if (mode === 'sequence') {
  const cam = Object.values(cams)[0];
  mkdirSync(`${OUT}/frames`, { recursive: true });
  const frames = await page.evaluate(() => 300);
  const cov = [];
  for (let f = 0; f < frames; f++) {
    await shot(`frames/f${String(f).padStart(4, '0')}`, f, cam, 960, 540);
    if (f % 30 === 0) cov.push(await page.evaluate(([f, c]) => { __api.size(960, 540); return __api.mask(f, __api.camera(c.eye, c.target, c.fov, 960, 540)).coverage; }, [f, cam]));
  }
  console.log('coverage over sequence', cov.map(x => x.toFixed(3)).join(' '));
}
await browser.close();
