// Worker /publish routes with a fake GitHub and fake KV
import { readFileSync, writeFileSync } from 'node:fs';
let src = readFileSync('/home/claude/gameforge/src/player/ai/worker.js', 'utf8').replace(/^import .*cloudflare:workers.*$/m, 'class DurableObject {}');
writeFileSync('/tmp/worker-under-test.mjs', src);
const W = (await import('/tmp/worker-under-test.mjs')).default;
const kv = new Map(), LIMITS = { get: async k => kv.get(k) ?? null, put: async (k, v) => kv.set(k, v) };
const repo = {}; let calls = []; let mainSha = 'h';
globalThis.fetch = async (url, opt = {}) => { calls.push(url); const u = new URL(url); const p = u.pathname.replace('/repos/rnpgv784r4-alt/gameforge', ''); const J = (s, o) => new Response(JSON.stringify(o), { status: s });
  if (!(opt.headers || {}).Authorization?.includes('secret-gh')) return J(401, { message: 'Bad' });
  if (p.startsWith('/contents/')) { const f = p.slice(10); return repo[f] ? J(200, { content: repo[f] }) : J(404, { message: 'Not Found' }); }
  if (p === '/branches') return J(200, [{ name: 'main', commit: { sha: mainSha } }, { name: 'rollback/2026-12-20-before-forge', commit: { sha: 'old' } }]);
  if (p.startsWith('/commits/')) { const id = decodeURIComponent(p.slice(9)); return J(200, { sha: id, commit: { committer: { date: '2026-12-20T10:00:00Z' }, message: id === 'old' || id.startsWith('rollback') ? 'Old release' : 'Live', tree: { sha: id.startsWith('rollback') ? 'OLDTREE' : 'T' } } }); }
  if (p.startsWith('/compare/')) return J(200, { ahead_by: 3, commits: [{ commit: { message: 'Milestone 1' } }], files: [{ status: 'added', filename: 'editor/editor.js' }] });
  if (p === '/git/ref/heads/main') return J(200, { object: { sha: mainSha } }); if (p.startsWith('/git/commits/')) return J(200, { tree: { sha: 't' } });
  const b = JSON.parse(opt.body || '{}'); if (p === '/git/blobs') { const id = 'b' + calls.length; repo['__' + id] = b.content; return J(201, { sha: id }); }
  if (p === '/git/trees') { repo.__tree = b.tree; return J(201, { sha: 'T' }); } if (p === '/git/commits') { if (b.tree === 'OLDTREE') { repo.__restoredTree = b.tree; repo.__restoreParent = b.parents[0]; return J(201, { sha: 'R' }); } for (const t of repo.__tree) repo[t.path] = repo['__' + t.sha]; return J(201, { sha: 'C' }); } if (p === '/git/refs/heads/main') return J(200, {}); return J(404, {}); };
const env = { ALLOWED_ORIGIN: 'https://rnpgv784r4-alt.github.io', ADMIN_KEY: 'volcano-owner-pass', GITHUB_TOKEN: 'secret-gh', LIMITS };
const call = (op, body, origin = 'https://rnpgv784r4-alt.github.io') => W.fetch(new Request('https://w.dev/publish/' + op, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.2.3.4' }, body: JSON.stringify(body) }), env).then(async r => [r.status, await r.json()]);
const out = [];
out.push(['wrong origin refused', (await call('check', { key: 'volcano-owner-pass' }, 'https://evil.example'))[0] === 403]);
out.push(['wrong password refused', (await call('check', { key: 'nope' }))[0] === 401]);
out.push(['right password accepted', (await call('check', { key: 'volcano-owner-pass' }))[1].ok === true]);
out.push(['path outside samples/assets refused', (await call('commit', { key: 'volcano-owner-pass', files: [{ path: 'index.html', b64: 'eA==' }] }))[0] === 400]);
const c = await call('commit', { key: 'volcano-owner-pass', message: 'test', files: [{ path: 'samples/index.json', b64: Buffer.from('{"levels":[]}').toString('base64') }, { path: 'samples/x/v1.json', b64: 'e30=' }] });
out.push(['commit writes both files in one commit', c[1].ok && repo['samples/index.json'] && repo['samples/x/v1.json']]);
const rd = await call('read', { key: 'volcano-owner-pass', path: 'samples/index.json' });
out.push(['read returns the file', Buffer.from(rd[1].b64, 'base64').toString() === '{"levels":[]}']);
out.push(['missing file is 404', (await call('read', { key: 'volcano-owner-pass', path: 'samples/none.json' }))[0] === 404]);
const rl = await call('releases', { key: 'volcano-owner-pass' });
out.push(['releases lists the restore points and what is live', rl[1].releases.length === 1 && rl[1].releases[0].name === 'rollback/2026-12-20-before-forge' && rl[1].live.msg === 'Live']);
const cp = await call('compare', { key: 'volcano-owner-pass', name: 'rollback/2026-12-20-before-forge' });
out.push(['compare shows the changes since a release', cp[1].ahead === 3 && cp[1].files.length === 1]);
out.push(['only rollback/ branches can be restored', (await call('restore', { key: 'volcano-owner-pass', name: 'main' }))[0] === 400]);
const rs = await call('restore', { key: 'volcano-owner-pass', name: 'rollback/2026-12-20-before-forge' });
out.push(['restore adds a new commit with the old files on top of main (undoable)', rs[1].ok && repo.__restoredTree === 'OLDTREE' && repo.__restoreParent === 'h']);
for (let i = 0; i < 8; i++) await call('check', { key: 'bad' + i });
out.push(['too many wrong passwords means a wait', (await call('check', { key: 'volcano-owner-pass' }))[0] === 429]);
out.push(['the GitHub token never appears in replies', !JSON.stringify([c, rd]).includes('secret-gh')]);
for (const [n, ok] of out) console.log(ok ? 'PASS' : 'FAIL', n); console.log(out.filter(x => x[1]).length + '/' + out.length);
