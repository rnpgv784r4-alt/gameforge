// Room server (ai/worker.js) join alerts, run in Node with a fake Durable Object:
// host leaves -> room held, friend joins -> signed Web Push, host returns -> friends handed over,
// wrong key can't take a held room, alarm closes it, '_bye' closes at once, bad push addresses refused.
import fs from 'fs';
const src = fs.readFileSync(new URL('../player/ai/worker.js', import.meta.url), 'utf8')
  .replace("import { DurableObject } from 'cloudflare:workers';", 'class DurableObject{constructor(ctx,env){this.ctx=ctx;this.env=env;}}') + '\nexport { DurableObject };';
fs.writeFileSync('/tmp/_worker_test.mjs', src);
let fails = 0; const check = (n, ok, info = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  ' + JSON.stringify(info).slice(0, 300))); if (!ok) fails++; };
class FakeWS { constructor() { this.readyState = 1; this.out = []; this.att = null; this.peer = null; this.closed = null; }
  send(s) { if (this.readyState !== 1) return; this.peer.out.push(JSON.parse(s)); }
  serializeAttachment(a) { this.att = a; } deserializeAttachment() { return this.att; }
  close(code) { if (this.readyState === 3) return; this.readyState = 3; this.closed = code; this.peer.readyState = 3; this.peer.closed = code; } }
globalThis.WebSocketPair = function () { const c = new FakeWS(), s = new FakeWS(); c.peer = s; s.peer = c; return [c, s]; };
const RealResponse = globalThis.Response;
globalThis.Response = class { constructor(body, init = {}) { this.body = body; this.status = init.status || 200; this.webSocket = init.webSocket; } async json() { return JSON.parse(this.body); } };
const pushes = []; globalThis.fetch = async (url, opt) => { pushes.push({ url, opt }); return { status: 201 }; };
const { Room } = await import('/tmp/_worker_test.mjs');
function makeCtx() { const store = new Map(); let alarm = null; const sockets = []; const pending = [];
  return { store, sockets, pending, get alarm() { return alarm; },
    storage: { get: async k => store.get(k), put: async (k, v) => { store.set(k, JSON.parse(JSON.stringify(v))); }, delete: async k => store.delete(k), setAlarm: async t => { alarm = t; }, deleteAlarm: async () => { alarm = null; } },
    getWebSockets: () => sockets.filter(w => w.readyState !== 3), acceptWebSocket: w => sockets.push(w), waitUntil: p => pending.push(p) }; }
const rooms = new Map();
const env = { ALLOWED_ORIGIN: 'https://rnpgv784r4-alt.github.io', ROOMS: { idFromName: n => n, get: n => { if (!rooms.has(n)) rooms.set(n, new Room(makeCtx(), env)); const r = rooms.get(n); return { fetch: u => r.fetch({ url: typeof u === 'string' ? u : u.url }) }; } } };
const room = new Room(makeCtx(), env); const ctx = room.ctx;
const settle = async () => { while (ctx.pending.length) await ctx.pending.shift(); };
async function connect(q) { const r = await room.fetch({ url: 'https://x/room/ABCD?' + q }); return r.webSocket; }
const sock = c => ctx.sockets.find(s => s.peer === c);
const leaveWS = async c => { c.readyState = 3; const s = sock(c); s.readyState = 3; room.webSocketClose(s); await settle(); };
const msg = async (c, m) => { room.webSocketMessage(sock(c), JSON.stringify(m)); await settle(); };

// host, alerts on
let H = await connect('role=host&key=k1');
check('host gets _ok', H.out.some(m => m.t === '_ok'));
await msg(H, { t: '_push', sub: { endpoint: 'https://evil.example.com/x' } });
check('a non-push address is refused', H.out.at(-1).t === '_pushok' && H.out.at(-1).on === false && !ctx.store.get('hs').sub);
await msg(H, { t: '_push', sub: { endpoint: 'https://web.push.apple.com/QWERTY123' } });
check('an Apple push address is kept', H.out.at(-1).on === true && ctx.store.get('hs').sub.endpoint.includes('web.push.apple.com'));
// host steps away
await leaveWS(H);
const hs = ctx.store.get('hs');
check('host leaving: room held for 10 minutes (alerts on)', hs.away > 0 && ctx.alarm - hs.away === 600000, { hs, alarm: ctx.alarm });
// friend joins while away
const J = await connect('role=join'); await settle();
check('friend can still join, and is told the host is away', J.out[0].t === '_ok' && J.out.some(m => m.t === '_away' && m.alerts === true), J.out);
check('one push sent to the host', pushes.length === 1 && pushes[0].url.includes('web.push.apple.com'), pushes.length);
const auth = pushes[0].opt.headers.Authorization; const mm = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(auth);
check('push is VAPID-signed (JWT + public key)', !!mm, auth);
if (mm) {
  const b = s => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  const pub = await crypto.subtle.importKey('raw', b(mm[4]), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, b(mm[3]), new TextEncoder().encode(mm[1] + '.' + mm[2]));
  const claims = JSON.parse(b(mm[2]).toString());
  check('signature checks out with the public key', ok);
  check('claims: aud = push service, sub = the site, exp within 24 h', claims.aud === 'https://web.push.apple.com' && claims.sub === 'https://rnpgv784r4-alt.github.io' && claims.exp - Date.now() / 1000 < 86400, claims);
  const pubRoute = await rooms.get('__vapid').fetch({ url: 'https://room/__vapid' }); const pj = JSON.parse(pubRoute.body);
  check('public key route gives only the public half', pj.pub === mm[4] && !pj.priv, Object.keys(pj));
}
const J2 = await connect('role=join'); await settle();
check('second join within 15 s: no extra push', pushes.length === 1);
// stranger tries to take the held room
const X = await connect('role=host&key=nope');
check('another host key cannot take the held room', X.out.some(m => m.t === '_taken'));
// host returns
H = await connect('role=host&key=k1');
check('host returns: _ok and both friends handed over', H.out[0].t === '_ok' && H.out.filter(m => m.t === '_joined').length === 2, H.out);
check('friends are told the host is back', J.out.some(m => m.t === '_back') && J2.out.some(m => m.t === '_back'));
check('alarm cleared and alerts kept', ctx.alarm === null && ctx.store.get('hs').sub && !ctx.store.get('hs').away);
// relay still works
await msg(J, { d: { t: 'hello' } });
check('messages flow again', H.out.some(m => m.d && m.d.t === 'hello'));
// leave again, time passes, alarm closes room
await leaveWS(H); ctx.store.get('hs').away -= 600001; await ctx.storage.put('hs', ctx.store.get('hs'));
await room.alarm();
check('after 10 minutes the room closes', J.readyState === 3 && J.closed === 4006 && !ctx.store.get('hs'), { J: J.readyState, hs: ctx.store.get('hs') });
// _bye: leaving on purpose closes at once
const room2ctx = ctx; H = await connect('role=host&key=k2'); const J3 = await connect('role=join'); await settle();
await msg(H, { t: '_bye' }); await leaveWS(H);
check('host leaving on purpose (_bye) closes the room straight away', J3.readyState === 3 && !ctx.store.get('hs'), { J3: J3.readyState, hs: ctx.store.get('hs') });
const J4 = await connect('role=join');
check('and nobody can join it after', J4.out.some(m => m.t === '_nohost'));
// no alerts: short hold
H = await connect('role=host&key=k3'); await leaveWS(H);
const hs3 = ctx.store.get('hs');
check('without alerts the room is held 90 s', ctx.alarm - hs3.away === 90000);
console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
globalThis.Response = RealResponse;
