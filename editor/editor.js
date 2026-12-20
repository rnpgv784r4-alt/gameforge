/* GameForge level editor (BUILD workspace). Loaded by the home page when a kid makes or edits a game.
   three.js r128 (the same copy the game uses). Shares the level format with the game: what you place here
   is what Engine.normalize/Engine.create play, and the jump check reads PIP's real numbers from Engine.physics.

   GFEditor.open({project, base, save(project)->Promise, play(spec, project), close(project), sculpt(url), admin})
   GFEditor.fromSpec(spec, picks) -> project      GFEditor.toSpec(project) -> level spec
   GFEditor.check(project) -> {level, items}       (the jump check, also used by tests)
*/
(function () {
  'use strict';
  const T = window.THREE;
  const FX = 'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/';
  const BEH = {
    deco: ['🪨', 'Decoration', 'Just for looks. PIP walks through it.'],
    solid: ['🧱', 'Solid', 'PIP bumps into it and can stand on it.'],
    platform: ['🟫', 'Platform', 'PIP can stand on it.'],
    move: ['↔️', 'Moving platform', 'Slides back and forth. PIP rides it.'],
    bounce: ['🟣', 'Bounce', 'Launches PIP up high!'],
    crumble: ['💥', 'Collapsing', 'Falls apart after PIP steps on it.'],
    danger: ['🔥', 'Dangerous', 'Hurts PIP if he touches it.'],
    coin: ['🪙', 'Collectible', 'PIP picks it up.'],
    checkpoint: ['🚩', 'Checkpoint', 'PIP starts again here after a fall.'],
    goal: ['🏁', 'Goal', 'Reach it to finish the level.'],
  };
  const WALK = new Set(['platform', 'solid', 'move', 'bounce', 'crumble']);
  const ENEMY = { robot: '#ff9f1c', slime: '#47d16a', drone: '#4dabff', monster: '#c58cff', ghost: '#e8e8ff' };
  const CATN = { terrain: 'Terrain', platforms: 'Platforms', buildings: 'Buildings', vegetation: 'Plants', decorations: 'Decorations', obstacles: 'Obstacles', enemies: 'Enemies', collectibles: 'Collectibles', interactive: 'Interactive', effects: 'Effects', vehicles: 'Vehicles' };
  const COLORS = ['#ffffff', '#ff6b6b', '#ff9f1c', '#ffd23f', '#7cf04f', '#29d8ff', '#4d6bff', '#c58cff', '#ff6fae', '#8a8f99', '#5b3a29', '#222233'];
  const $ = (s, r) => (r || document).querySelector(s);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const r2 = v => Math.round(v * 100) / 100;
  let uid = 1;
  const nid = () => 'o' + Date.now().toString(36) + (uid++).toString(36);

  // ---------------------------------------------------------------- level <-> editor objects
  const BASE_KEYS = ['title', 'note', 'theme', 'style', 'camera', 'kind', 'player', 'blaster', 'tune', 'win', 'timeLimit', 'music', 'sounds', 'zones', 'volcano'];
  function fromSpec(spec, picks) {
    const s = spec || {}, base = {}, objs = [];
    for (const k of BASE_KEYS) if (s[k] !== undefined) base[k] = JSON.parse(JSON.stringify(s[k]));
    const st = s.start || [0, 0, 0];
    objs.push({ id: nid(), t: 'spawn', x: st[0], y: st[1], z: st[2], ry: 0 });
    for (const p of s.platforms || []) if (!p.prop) objs.push({ id: nid(), t: 'plat', x: p.x, y: p.y, z: p.z, ry: 0, w: p.w, d: p.d, h: p.h, color: p.color || '#ffd23f', kind: p.kind === 'bounce' || p.kind === 'crumble' ? p.kind : 'normal', move: p.move || null });
    for (const q of s.props || []) objs.push(Object.assign({ id: nid(), t: 'prop' }, JSON.parse(JSON.stringify(q))));
    for (const c of s.coins || []) objs.push({ id: nid(), t: 'coin', x: c[0], y: c[1], z: c[2], ry: 0 });
    for (const c of s.checkpoints || []) objs.push({ id: nid(), t: 'cp', x: c[0], y: c[1], z: c[2], ry: 0 });
    for (const e of s.enemies || []) objs.push({ id: nid(), t: 'enemy', x: e.x, y: e.y, z: e.z, ry: 0, type: e.type, color: e.color, size: e.size || 1, hp: e.hp || 1, speed: e.speed || 3, shoots: !!e.shoots });
    if (s.boss) objs.push({ id: nid(), t: 'enemy', boss: true, x: s.boss.x, y: s.boss.y, z: s.boss.z, ry: 0, type: s.boss.type, color: s.boss.color, size: s.boss.size || 2, hp: s.boss.hp || 10, speed: s.boss.speed || 3, shoots: !!s.boss.shoots, name: s.boss.name, patrol: s.boss.patrol || null });
    for (const h of s.hazards || []) if (h.type !== 'lava') objs.push({ id: nid(), t: 'hazard', type: h.type, x: h.x, y: h.y, z: h.z, ry: 0, w: h.w, d: h.d, speed: h.speed || 1 });
    if (s.goal && (s.win === 'goal' || !s.win)) objs.push({ id: nid(), t: 'goal', x: s.goal.x, y: s.goal.y, z: s.goal.z, ry: 0 });
    for (const z of s.gz || []) { const b = z.b; objs.push({ id: z.id || nid(), t: 'zone', name: z.name || '', mode: z.mode, x: (b[0] + b[3]) / 2, y: b[1], z: (b[2] + b[5]) / 2, w: b[3] - b[0], h: b[4] - b[1], d: b[5] - b[2], ry: 0, prio: z.prio, axis: z.axis, plane: z.plane, flip: !!z.flip, path: z.path || '', cam: z.cam, tr: z.tr }); }
    for (const pa of s.paths || []) pa.pts.forEach((q, i) => objs.push({ id: nid(), t: 'pt', pid: pa.id, i, x: q[0], y: q[1], z: q[2], ry: 0, pw: pa.w }));
    return { v: 1, id: null, title: s.title || 'My Game', picks: picks || null, base, objs, updated: Date.now(), playOk: null };
  }
  function aabb(o) {
    if (o.t === 'plat') return [o.x - o.w / 2, o.y - o.h, o.z - o.d / 2, o.x + o.w / 2, o.y, o.z + o.d / 2];
    if (o.t === 'prop') {
      const b = o.lb || [-0.5, 0, -0.5, 0.5, 1, 0.5], c = Math.cos(o.ry || 0), s = Math.sin(o.ry || 0);
      let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (const X of [b[0], b[3]]) for (const Y of [b[1], b[4]]) for (const Z of [b[2], b[5]]) {
        const x = X * o.sx, y = Y * o.sy, z = Z * o.sz, w = [o.x + x * c + z * s, o.y + y, o.z - x * s + z * c];
        for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], w[k]); hi[k] = Math.max(hi[k], w[k]); }
      }
      return lo.concat(hi).map(r2);
    }
    if (o.t === 'spawn') return [o.x - 3, o.y - 1, o.z - 3, o.x + 3, o.y, o.z + 3];
    if (o.t === 'coin') return [o.x - 0.4, o.y - 0.4, o.z - 0.4, o.x + 0.4, o.y + 0.4, o.z + 0.4];
    if (o.t === 'enemy') { const r = 0.6 * (o.size || 1); return [o.x - r, o.y, o.z - r, o.x + r, o.y + 1.6 * (o.size || 1), o.z + r]; }
    if (o.t === 'hazard') return [o.x - o.w / 2, o.y, o.z - o.d / 2, o.x + o.w / 2, o.y + 1, o.z + o.d / 2];
    if (o.t === 'zone') return [o.x - o.w / 2, o.y, o.z - o.d / 2, o.x + o.w / 2, o.y + o.h, o.z + o.d / 2].map(r2);
    if (o.t === 'pt') return [o.x - 0.3, o.y, o.z - 0.3, o.x + 0.3, o.y + 0.6, o.z + 0.3];
    return [o.x - 0.7, o.y, o.z - 0.7, o.x + 0.7, o.y + 3, o.z + 0.7];
  }
  function toSpec(P) {
    const s = JSON.parse(JSON.stringify(P.base || {}));
    s.title = P.title || s.title || 'My Game';
    s.platforms = []; s.props = []; s.coins = []; s.checkpoints = []; s.enemies = []; s.hazards = []; s.boss = null;
    let goal = null;
    for (const o of P.objs) {
      if (o.t === 'plat') s.platforms.push({ x: r2(o.x), y: r2(o.y), z: r2(o.z), w: r2(o.w), d: r2(o.d), h: r2(o.h), color: o.color, kind: o.kind || 'normal', move: o.move || null });
      else if (o.t === 'prop') s.props.push({ a: o.a, u: o.u, name: o.name, x: r2(o.x), y: r2(o.y), z: r2(o.z), ry: r2(o.ry || 0), sx: r2(o.sx), sy: r2(o.sy), sz: r2(o.sz), beh: o.beh, move: o.beh === 'move' ? (o.move || { axis: 'x', dist: 3, speed: 1 }) : null, tint: o.tint || null, b: aabb(o), lb: o.lb });
      else if (o.t === 'coin') s.coins.push([r2(o.x), r2(o.y), r2(o.z)]);
      else if (o.t === 'cp') s.checkpoints.push([r2(o.x), r2(o.y), r2(o.z)]);
      else if (o.t === 'enemy') { const e = { type: o.type, x: r2(o.x), y: r2(o.y), z: r2(o.z), color: o.color, size: o.size, hp: o.hp, speed: o.speed, shoots: !!o.shoots, patrol: o.patrol || null }; if (o.boss) s.boss = Object.assign(e, { name: o.name || 'Big Boss' }); else s.enemies.push(e); }
      else if (o.t === 'hazard') s.hazards.push({ type: o.type, x: r2(o.x), y: r2(o.y), z: r2(o.z), w: r2(o.w), d: r2(o.d), speed: o.speed || 1 });
      else if (o.t === 'goal') goal = { x: r2(o.x), y: r2(o.y), z: r2(o.z) };
      else if (o.t === 'spawn') s.start = [r2(o.x), r2(o.y), r2(o.z), 0];
      else if (o.t === 'zone') (s.gz = s.gz || []).push({ id: o.id, name: o.name || '', mode: o.mode, b: aabb(o), prio: o.prio == null ? 1 : o.prio, axis: o.axis || 'x', plane: o.plane == null ? null : o.plane, path: o.path || '', flip: !!o.flip, cam: o.cam || null, tr: o.tr || null });
    }
    const pids = {}; for (const o of P.objs) if (o.t === 'pt') (pids[o.pid] = pids[o.pid] || []).push(o);
    s.paths = Object.keys(pids).map(id => ({ id, w: pids[id][0].pw || 2.4, pts: pids[id].sort((a, b) => a.i - b.i).map(o => [r2(o.x), r2(o.y), r2(o.z)]) })).filter(q => q.pts.length >= 2);
    if (!s.gz) s.gz = [];
    if (goal) s.goal = goal;
    else if (!s.props.some(p => p.beh === 'goal')) { delete s.goal; }
    if (s.win === 'boss' && !s.boss) s.win = 'goal';
    return s;
  }
  const MCV = {};
  async function refreshVersions() { try { for (const r of await GFStore.list()) MCV[r.id] = r.v + ':' + (r.glb ? r.glb.byteLength : 0); } catch (e) {} }
  function playSig(P) { const s = toSpec(P), used = [...new Set((s.props || []).filter(q => q.u && q.u.startsWith('mc:')).map(q => q.u.slice(3)))].sort(); return specHash(s) + '|' + used.map(id => id + '@' + (MCV[id] || '?')).join(','); }
  const specHash = s => { const j = JSON.stringify(s); let h = 0; for (let i = 0; i < j.length; i++) h = (h * 31 + j.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };

  // ---------------------------------------------------------------- the jump check
  // Uses Engine.physics (the game's own numbers). It's an estimate from the shapes' boxes: green = inside what
  // PIP can do with a normal jump, yellow = needs a double jump / dash, a small landing or good timing, red = a
  // problem we're sure about, gray = not checked. Only playing it proves the whole level works.
  function reachDist(PH, dh) {
    const g = PH.g, v = PH.jumpV, v2 = PH.airJumpV, run = PH.run;
    const one = v * v >= 2 * g * dh ? run * (v + Math.sqrt(v * v - 2 * g * dh)) / g : -1;
    const H1 = v * v / (2 * g), peak = H1 + v2 * v2 / (2 * g);
    const two = peak >= dh ? run * (v / g + (v2 + Math.sqrt(Math.max(0, v2 * v2 + 2 * g * (H1 - dh)))) / g) : -1;
    const dash = (PH.dash.speed - run) * PH.dash.time;
    return { one, two: two > 0 ? two + dash : -1, H1, peak };
  }
  function gapXZ(a, b) {
    const dx = Math.max(0, Math.max(a[0], b[0]) - Math.min(a[3], b[3]));
    const dz = Math.max(0, Math.max(a[2], b[2]) - Math.min(a[5], b[5]));
    return Math.hypot(dx, dz);
  }
  function check(P) {
    const spec = toSpec(P), PH = (window.Engine && Engine.physics) ? Engine.physics(spec) : { run: 7.2, g: 27, jumpV: 11.85, airJumpV: 10.66, bounceV: 18.4, dash: { speed: 18, time: 0.2 }, radius: 0.4, stepUp: 0.45 };
    const items = {}, surf = [], solids = [];
    for (const o of P.objs) {
      const b = aabb(o);
      let walk = false, beh = null;
      if (o.t === 'plat' || o.t === 'spawn') { walk = true; beh = o.t === 'plat' ? (o.move ? 'move' : o.kind === 'bounce' ? 'bounce' : o.kind === 'crumble' ? 'crumble' : 'platform') : 'platform'; }
      else if (o.t === 'prop') { beh = o.beh; walk = WALK.has(beh); }
      if (walk) {
        let bb = b.slice();
        const mv = o.t === 'plat' ? o.move : (beh === 'move' ? (o.move || { axis: 'x', dist: 3 }) : null);
        if (mv) { const k = { x: 0, y: 1, z: 2 }[mv.axis] || 0; bb[k] -= mv.dist; bb[k + 3] += mv.dist; }
        surf.push({ o, b: bb, top: bb[4], low: b[4] - (mv && mv.axis === 'y' ? mv.dist : 0), beh, moving: !!mv, size: Math.min(b[3] - b[0], b[5] - b[2]) });
      }
      if ((o.t === 'plat' || (o.t === 'prop' && (WALK.has(o.beh) || o.beh === 'danger')))) solids.push({ o, b });
    }
    const spawn = surf.find(s => s.o.t === 'spawn');
    // links between surfaces
    const reach = new Map();
    const level = (a, b) => {
      if (a === b) return 0;
      const dh = b.top - a.top, gap = gapXZ(a.b, b.b);
      if (dh <= PH.stepUp && gap <= 0.15) return 1;
      const up = a.beh === 'bounce' ? { one: PH.run * 2 * PH.bounceV / PH.g, two: PH.run * 2 * PH.bounceV / PH.g + 3, H1: PH.bounceV * PH.bounceV / (2 * PH.g), peak: PH.bounceV * PH.bounceV / (2 * PH.g) * 1.6 } : reachDist(PH, dh);
      if (a.beh === 'bounce') { const H = up.H1; if (dh > H + 0.1) return 0; return gap <= up.one * 0.6 ? 1 : gap <= up.one ? 2 : 0; }
      if (up.one > 0 && gap <= up.one * 0.8 && dh <= up.H1 * 0.85) return 1;
      if ((up.one > 0 && gap <= up.one) || (up.two > 0 && gap <= up.two * 0.92)) return 2;
      return 0;
    };
    let best = new Map(), order = new Map(); // surface -> 1 easy, 2 tricky; order = when the search first reached it
    if (spawn) {
      best.set(spawn, 1); order.set(spawn, 0);
      const q = [spawn];
      while (q.length) {
        const a = q.shift(), la = best.get(a);
        for (const b of surf) {
          if (b === a) continue;
          let l = level(a, b);
          if (!l) continue;
          l = Math.max(l, la, b.moving ? 2 : 1);
          if (!best.has(b) || best.get(b) > l) { if (!order.has(b)) order.set(b, order.size); best.set(b, l); q.push(b); }
        }
      }
    }
    // how hard the easiest single jump INTO each surface is (an object's own colour); best = the whole path (level colour)
    const local = new Map();
    for (const s of surf) { let m = 0; for (const [a] of best) { if (a === s) continue; const l = level(a, s); if (l && (!m || l < m)) m = l; if (m === 1) break; } if (m) local.set(s, m); }
    const nearest = s => { let bs = null, bg = 1e9; for (const [r] of best) { if (r === s) continue; const g = gapXZ(r.b, s.b) + Math.max(0, s.top - r.top) * 0.6; if (g < bg) { bg = g; bs = r; } } return bs; };
    for (const s of surf) {
      if (s.o.t === 'spawn') { items[s.o.id] = { st: 'green', msg: 'PIP starts here.' }; continue; }
      const l = best.has(s) ? (local.get(s) || 1) : 0, src = nearest(s);
      let it;
      if (!spawn) it = { st: 'gray', msg: 'Put PIP\'s start in the level so I can check this.' };
      else if (!l) {
        const dh = src ? s.top - src.top : 0, R = reachDist(PH, dh);
        const what = s.o.t === 'prop' ? 'this ' + String(s.o.name || 'rock').replace(/^my /i, '').toLowerCase() : 'this platform';
        it = { st: 'red', msg: src && R.peak < dh ? `Too high! Move ${what} a little lower.` : `PIP can't jump that far! Move ${what} a little closer.`, fix: 'reach', src: src && src.o.id };
      }
      else if (s.size < 0.6) it = { st: 'red', msg: 'This needs a bigger landing spot.', fix: 'size' };
      else if (s.size < 1.1) it = { st: 'yellow', msg: 'This platform needs a bigger landing spot.', fix: 'size' };
      else if (s.moving) it = { st: 'yellow', msg: 'Try this jump! It moves, so time it.' };
      else if (l === 2) it = { st: 'yellow', msg: 'Try this jump! PIP may need a double jump or a dash.', fix: 'reach', src: src && src.o.id };
      else it = { st: 'green', msg: s.beh === 'bounce' ? 'Bouncy! PIP can reach it.' : 'PIP can reach this.' };
      if (it.st === 'green' && s.beh === 'crumble') it.msg = 'PIP can reach it. It falls after he lands, so keep moving!';
      items[s.o.id] = it;
    }
    const inSolid = (p) => solids.find(s => p[0] > s.b[0] + 0.15 && p[0] < s.b[3] - 0.15 && p[2] > s.b[2] + 0.15 && p[2] < s.b[5] - 0.15 && p[1] > s.b[1] + 0.1 && p[1] < s.b[4] - 0.1);
    const standOn = (p, up) => { let bs = null; for (const s of surf) { if (p[0] < s.b[0] - 0.4 || p[0] > s.b[3] + 0.4 || p[2] < s.b[2] - 0.4 || p[2] > s.b[5] + 0.4) continue; const d = p[1] - s.top, d0 = p[1] - s.low; if ((d >= -0.3 && d <= up) || (s.moving && d0 >= -0.3 && d <= up)) { if (!bs || s.top > bs.top) bs = s; } } return bs; };
    const needs = [];
    for (const o of P.objs) {
      if (o.t === 'coin' || o.t === 'goal' || o.t === 'cp' || (o.t === 'prop' && (o.beh === 'coin' || o.beh === 'goal' || o.beh === 'checkpoint'))) {
        const b = aabb(o), c = o.t === 'coin' ? [o.x, o.y, o.z] : [(b[0] + b[3]) / 2, o.t === 'prop' && o.beh === 'coin' ? (b[1] + b[4]) / 2 : b[1] + 0.3, (b[2] + b[5]) / 2];
        let it;
        if (inSolid(c)) it = { st: 'red', msg: o.t === 'goal' || o.beh === 'goal' ? 'The goal is stuck inside something!' : 'Your treasure is trapped inside a wall.', fix: 'free' };
        else {
          const s = standOn(c, o.t === 'coin' || o.beh === 'coin' ? 2.3 : 0.6);
          const l = s && best.has(s) ? (s.o.t === 'spawn' ? 1 : local.get(s) || 1) : 0;
          if (!s) it = { st: 'red', msg: o.t === 'goal' || o.beh === 'goal' ? 'The goal is floating. Put it on a platform.' : 'This is floating where PIP can\'t grab it.', fix: 'drop' };
          else if (!l) it = { st: 'red', msg: 'PIP can\'t get to this yet. Can you make a path to it?', fix: 'path', on: s.o.id };
          else it = { st: l === 2 ? 'yellow' : 'green', msg: l === 2 ? 'PIP can get here with a tricky jump.' : 'PIP can get this.', path: best.get(s) };
        }
        items[o.id] = it;
        if (o.t === 'goal' || o.beh === 'goal') needs.push(['goal', it]);
        else if ((o.t === 'coin' || o.beh === 'coin') && spec.win === 'coins') needs.push(['coin', it]);
      } else if (o.t === 'prop' && o.beh === 'danger') items[o.id] = { st: 'gray', msg: 'Dangerous! PIP gets hurt if he touches it.' };
      else if (!items[o.id]) items[o.id] = { st: 'gray', msg: o.t === 'enemy' ? 'Bad guy. Test the fight in Play!' : o.t === 'prop' && o.beh === 'deco' ? 'Decoration: PIP walks right through it.' : 'Not checked.' };
    }
    if (spec.win === 'boss') { const b = P.objs.find(o => o.t === 'enemy' && o.boss); if (b) { const s = standOn([b.x, b.y, b.z], 0.6), l = s && best.get(s); needs.push(['boss', { st: !s ? 'yellow' : !l ? 'red' : l === 2 ? 'yellow' : 'green' }]); } }
    let lv;
    if (!spawn) lv = { st: 'red', msg: 'Put PIP\'s start in your level.' };
    else if (!needs.length) lv = { st: 'red', msg: spec.win === 'coins' ? 'Add some coins to collect!' : 'Add a goal flag so PIP can finish!' };
    else if (needs.some(n => n[1].st === 'red')) lv = { st: 'red', msg: needs.find(n => n[1].st === 'red')[0] === 'goal' ? 'Can you make another path to the finish?' : 'PIP can\'t reach everything he needs yet.' };
    else if (needs.some(n => n[1].st !== 'green' || n[1].path === 2)) lv = { st: 'yellow', msg: 'Try it! Some jumps are tricky, so play to see if PIP makes them.' };
    else lv = { st: 'green', msg: 'PIP can reach the finish! (Play it to be sure.)' };
    lv.tested = !!P.playOk && P.playOk === playSig(P);
    return { level: lv, items, PH, surf, best, order };
  }

  // ---------------------------------------------------------------- styles
  function css() {
    if ($('#gfEdCss')) return;
    const s = el('style'); s.id = 'gfEdCss';
    s.textContent = `
#gfEd{position:fixed;inset:0;z-index:60;background:#0b1035;color:#fff;font:600 15px/1.3 system-ui,-apple-system,Segoe UI,sans-serif;display:flex;flex-direction:column;-webkit-user-select:none;user-select:none;touch-action:none}
#gfEd *{box-sizing:border-box}#gfEd button{font:inherit;color:inherit;border:0;cursor:pointer;-webkit-tap-highlight-color:transparent}
#gfEd .disp{font-family:Anton,Impact,sans-serif;letter-spacing:.04em;text-transform:uppercase;font-weight:400}
#gfEd .top{display:flex;align-items:center;gap:6px;padding:calc(env(safe-area-inset-top) + 6px) 8px 6px;background:#14185a;border-bottom:3px solid #0b0420}
#gfEd .tb{min-width:44px;height:44px;border-radius:12px;background:#232a80;font-size:20px;padding:0 10px}
#gfEd .tb:disabled{opacity:.35}#gfEd .ettl{flex:1;min-width:0;font-size:19px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:none;text-align:left}
#gfEd .eplay{background:linear-gradient(180deg,#ffe46a,#ffc21a);color:#0b0420;padding:0 12px;font-size:17px;white-space:nowrap;box-shadow:0 3px 0 #b8860b}#gfEd .top .tb:not(.ettl):not(.eplay){flex:0 0 44px;padding:0}#gfEd .top .eplay{flex:0 0 auto}
#gfEd .modes{display:flex;gap:6px;padding:6px 8px;background:#10154a}
#gfEd .modes button{flex:1;height:40px;border-radius:12px;background:#1d2370;font-size:16px}#gfEd .modes button.on{background:#ffd23f;color:#0b0420}
#gfEd .stage{position:relative;flex:1;min-height:0;overflow:hidden}#gfEd canvas.main{display:block;width:100%;height:100%;touch-action:none}
#gfEd .lvl{position:absolute;left:8px;top:8px;right:8px;display:flex;gap:6px;align-items:flex-start;pointer-events:none}
#gfEd .echip{pointer-events:auto;display:inline-flex;align-items:center;gap:6px;max-width:100%;padding:7px 11px;border-radius:14px;background:#0b0420e6;border:2px solid #fff3;font-size:14px}
#gfEd .edot{width:13px;height:13px;border-radius:50%;flex:0 0 13px;box-shadow:0 0 0 2px #0006}
#gfEd .st-green{background:#47d16a}#gfEd .st-yellow{background:#ffd23f}#gfEd .st-red{background:#ff4d4d}#gfEd .st-gray{background:#b8bcc8}
#gfEd .saved{margin-left:auto;font-size:12px;opacity:.85;white-space:nowrap}
#gfEd .panel{position:absolute;left:0;right:0;bottom:0;background:#14185af2;border-top:3px solid #0b0420;padding:8px 8px calc(env(safe-area-inset-bottom) + 8px);max-height:62%;display:flex;flex-direction:column;gap:8px;touch-action:pan-y}
#gfEd .erow{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
#gfEd .act{min-width:58px;height:54px;border-radius:14px;background:#232a80;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:12px;padding:2px 6px;gap:1px}
#gfEd .act b{font-size:20px;line-height:1}#gfEd .act.on{background:#ffd23f;color:#0b0420}#gfEd .act.warn{background:#7a1f2b}
#gfEd .ebig{height:50px;border-radius:14px;padding:0 16px;background:linear-gradient(180deg,#ffe46a,#ffc21a);color:#0b0420;font-size:17px;box-shadow:0 3px 0 #b8860b}
#gfEd .eghost{height:46px;border-radius:14px;padding:0 14px;background:#232a80;font-size:15px}
#gfEd .msg{display:flex;gap:8px;align-items:center;font-size:15px}#gfEd .msg .name{font-size:17px}
#gfEd .tabs2{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none}#gfEd .tabs2::-webkit-scrollbar{display:none}
#gfEd .tabs2 button{flex:0 0 auto;height:36px;border-radius:18px;padding:0 13px;background:#232a80;font-size:14px;white-space:nowrap}#gfEd .tabs2 button.on{background:#ffd23f;color:#0b0420}
#gfEd .egrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(86px,1fr));gap:8px;overflow-y:auto;min-height:96px;max-height:34vh;touch-action:pan-y;padding-bottom:4px}
#gfEd .tile{position:relative;background:#0b1035;border:2px solid #2c3390;border-radius:14px;padding:4px;display:flex;flex-direction:column;align-items:center;gap:2px;font-size:11px;text-align:center;touch-action:pan-y}
#gfEd .tile img,#gfEd .tile .em{width:64px;height:64px;object-fit:contain;pointer-events:none;-webkit-user-drag:none}#gfEd .tile .em{font-size:44px;line-height:64px}
#gfEd .tile .fav{position:absolute;right:4px;top:2px;font-size:13px}
#gfEd input[type=search],#gfEd input[type=text],#gfEd input[type=password]{height:40px;border-radius:12px;border:2px solid #2c3390;background:#0b1035;color:#fff;padding:0 12px;font:inherit;min-width:0;flex:1;-webkit-user-select:text;user-select:text}
#gfEd .sheet{position:absolute;inset:0;background:#0006;display:flex;align-items:flex-end;justify-content:center;z-index:5}
#gfEd .sheet>div{width:min(560px,100%);max-height:88%;overflow:auto;background:#14185a;border-radius:20px 20px 0 0;border:3px solid #0b0420;padding:14px 14px calc(env(safe-area-inset-bottom) + 14px);display:flex;flex-direction:column;gap:10px;touch-action:pan-y}
#gfEd .sheet h3{margin:0;font-size:22px}#gfEd .sheet p{margin:0;opacity:.9;font-weight:500}
#gfEd .eopts{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
#gfEd .eopt{min-height:56px;border-radius:14px;background:#232a80;text-align:left;padding:8px 10px;display:flex;gap:8px;align-items:center}
#gfEd .eopt.on{background:#ffd23f;color:#0b0420}#gfEd .eopt b{font-size:22px}#gfEd .eopt small{display:block;opacity:.8;font-weight:500;font-size:12px}
#gfEd .pv{width:100%;height:220px;border-radius:14px;background:radial-gradient(#2a3290,#0b1035);touch-action:none}
#gfEd .enote{position:absolute;left:50%;top:64px;transform:translateX(-50%);background:#ffd23f;color:#0b0420;border-radius:14px;padding:9px 14px;font-size:15px;box-shadow:0 4px 0 #0005;pointer-events:none;opacity:0;transition:opacity .2s;max-width:92%;text-align:center;z-index:6}
#gfEd .enote.on{opacity:1}
#gfEd .swatch{width:38px;height:38px;border-radius:50%;border:3px solid #fff4}#gfEd .swatch.on{border-color:#ffd23f}
#gfEd .drag{position:fixed;width:70px;height:70px;pointer-events:none;z-index:70;opacity:.85}
#gfEd .elbl{font-size:13px;opacity:.85}#gfEd .num{width:74px;flex:0 0 74px}
#gfEd .hide{display:none!important}
@media (min-width:700px){#gfEd .panel{left:auto;width:430px;right:8px;bottom:8px;border-radius:18px;border:3px solid #0b0420;max-height:75%}#gfEd .egrid{max-height:46vh}}
`;
    document.head.appendChild(s);
  }

  // ---------------------------------------------------------------- libraries
  function script(src) {
    return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('could not load ' + src)); document.head.appendChild(s); });
  }
  let libs = null;
  function loadLibs() {
    if (libs) return libs;
    libs = (async () => {
      if (!T.GLTFLoader) await script(FX + 'loaders/GLTFLoader.js');
      if (!T.TransformControls) await script(FX + 'controls/TransformControls.js');
    })();
    libs.catch(() => { libs = null; });
    return libs;
  }

  // ---------------------------------------------------------------- the editor
  let E = null; // one editor at a time
  function open(opts) {
    if (E) E.destroy();
    css();
    E = new Editor(opts);
    return E.ready;
  }
  function Editor(opts) {
    const ed = this, P = opts.project, base = opts.base || '';
    ed.P = P;
    if (!P.objs.some(o => o.t === 'spawn')) P.objs.unshift({ id: nid(), t: 'spawn', x: 0, y: 0, z: 0, ry: 0 });
    const world = (P.picks && P.picks.world) || 'lava';
    const root = el('div'); root.id = 'gfEd';
    root.innerHTML = `
<div class="top"><button class="tb" data-a="done" aria-label="Done">←</button><button class="tb ettl disp" data-a="rename"></button>
<button class="tb" data-a="undo" aria-label="Undo">↶</button><button class="tb" data-a="redo" aria-label="Redo">↷</button><button class="tb" data-a="menu" aria-label="More">⚙︎</button><button class="tb eplay disp" data-a="play" style="flex:0 0 auto;min-width:78px">▶ Play</button></div>
<div class="modes disp"><button data-m="build" class="on">🛠 Build</button><button data-m="create">✨ Create</button><button data-m="play">▶ Play</button></div>
<div class="stage"><canvas class="main"></canvas><div class="lvl"><button class="echip" data-a="hint" aria-label="Hint" style="flex:0 0 auto">🤖</button><button class="echip" data-a="issues"><span class="edot st-gray"></span><span class="lmsg">Checking…</span></button><span class="echip saved"></span></div><div class="enote"></div><div class="panel"></div></div>`;
    document.body.appendChild(root);
    ed.root = root;
    const canvas = $('canvas.main', root), stage = $('.stage', root), panel = $('.panel', root), noteEl = $('.enote', root);
    let noteT = 0;
    const note = (t, ms) => { noteEl.textContent = t; noteEl.classList.add('on'); clearTimeout(noteT); noteT = setTimeout(() => noteEl.classList.remove('on'), ms || 2600); };
    ed.note = note;
    $('.ettl', root).textContent = P.title;

    // ---- three scene
    const renderer = new T.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    if (renderer.outputEncoding !== undefined) renderer.outputEncoding = T.sRGBEncoding;
    renderer.shadowMap.enabled = false;
    const scene = new T.Scene();
    const th = (P.base && P.base.theme) || { sky: '#ffb07a', floor: 'lava', ground: '#5b3a29' };
    scene.background = new T.Color(th.sky || '#7ec8ff');
    scene.fog = new T.Fog(th.sky || '#7ec8ff', 90, 260);
    scene.add(new T.HemisphereLight(0xfff4e8, 0x40304a, 1.0));
    const sun = new T.DirectionalLight(0xffffff, 0.85); sun.position.set(30, 60, 20); scene.add(sun);
    const cam = new T.PerspectiveCamera(55, 1, 0.1, 600);
    const floorY = th.floor === 'grass' ? 0 : th.floor === 'void' ? -12 : -4;
    {
      const m = th.floor === 'lava' ? new T.MeshBasicMaterial({ color: '#ff5a1f' }) : th.floor === 'water' ? new T.MeshLambertMaterial({ color: '#2f8fff' }) : th.floor === 'grass' ? new T.MeshLambertMaterial({ color: th.ground || '#5cc45a' }) : null;
      if (m) { const f = new T.Mesh(new T.PlaneGeometry(600, 600), m); f.rotation.x = -Math.PI / 2; f.position.y = floorY; f.userData.floor = true; scene.add(f); }
      const grid = new T.GridHelper(200, 100, 0xffffff, 0xffffff); grid.material.transparent = true; grid.material.opacity = 0.12; grid.position.y = th.floor === 'grass' ? 0.02 : 0; scene.add(grid); ed.grid = grid;
    }
    const objRoot = new T.Group(); scene.add(objRoot);
    const fxRoot = new T.Group(); scene.add(fxRoot);
    const ray = new T.Raycaster();
    const groundPlane = new T.Plane(new T.Vector3(0, 1, 0), 0);

    // ---- camera: drag empty space to turn, two fingers to slide and zoom (pieces only move with the handles)
    const C = { tgt: new T.Vector3(0, 0, -6), yaw: 0.6, pitch: 0.75, dist: 26 };
    function placeCam() {
      C.pitch = Math.max(0.12, Math.min(1.45, C.pitch)); C.dist = Math.max(4, Math.min(140, C.dist));
      cam.position.set(C.tgt.x + Math.sin(C.yaw) * Math.cos(C.pitch) * C.dist, C.tgt.y + Math.sin(C.pitch) * C.dist, C.tgt.z + Math.cos(C.yaw) * Math.cos(C.pitch) * C.dist);
      cam.lookAt(C.tgt); need();
    }
    {
      // start looking over the course
      const b = new T.Box3(); for (const o of P.objs) { const a = aabb(o); b.expandByPoint(new T.Vector3(a[0], a[1], a[2])); b.expandByPoint(new T.Vector3(a[3], a[4], a[5])); }
      // stand behind PIP's start, looking along the course
      const sp = P.objs.find(o => o.t === 'spawn');
      if (!b.isEmpty() && sp) { const c = b.getCenter(new T.Vector3()), dx = c.x - sp.x, dz = c.z - sp.z, L = Math.hypot(dx, dz) || 1; C.yaw = Math.atan2(-dx / L, -dz / L); const k = Math.min(L * 0.45, 12); C.tgt.set(sp.x + dx / L * k, sp.y + 1, sp.z + dz / L * k); C.dist = 26; C.pitch = 0.62; }
    }
    function resize() {
      const w = stage.clientWidth || 1, h = stage.clientHeight || 1;
      renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); need();
    }
    let dirty = true, raf = 0;
    const need = () => { dirty = true; };
    ed.need = need;
    let lastDraw = 0;
    function loop() {
      raf = requestAnimationFrame(loop);
      if (performance.now() - lastDraw > 500) dirty = true;   // a slow safety redraw (models arriving, size changes)
      const fs = Object.values(anim); if (fs.length) { const t = performance.now() / 1000; for (const f of fs) f(t); dirty = true; }
      if (!dirty) return; dirty = false; lastDraw = performance.now();
      renderer.render(scene, cam);
    }
    const anim = {};

    // ---- object visuals
    const MAT = {};
    const mat = (c, emit) => MAT[c + (emit ? 'e' : '')] || (MAT[c + (emit ? 'e' : '')] = emit ? new T.MeshBasicMaterial({ color: c }) : new T.MeshLambertMaterial({ color: c }));
    const GEO = { box: new T.BoxGeometry(1, 1, 1), coin: new T.TorusGeometry(0.34, 0.11, 8, 18), cyl: new T.CylinderGeometry(1, 1, 1, 18), cone: new T.ConeGeometry(0.28, 0.7, 6), sph: new T.SphereGeometry(0.5, 16, 12) };
    const models = {};
    function model(u) {
      if (models[u]) return models[u];
      models[u] = (async () => {
        await loadLibs();
        const url = await window.GFStore.url(u, base);
        if (!url) throw new Error('model missing');
        const g = await new Promise((ok, no) => new T.GLTFLoader().load(url, ok, undefined, no));
        const box = new T.Box3().setFromObject(g.scene);
        return { scene: g.scene, lb: [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z].map(v => Math.round(v * 1000) / 1000) };
      })();
      models[u].catch(() => { delete models[u]; });
      return models[u];
    }
    ed.model = model;
    function tinted(sc, tint) {
      const o = sc.clone(true);
      if (tint) o.traverse(c => { if (c.isMesh && c.material) { c.material = (Array.isArray(c.material) ? c.material : [c.material]).map(m => { const k = m.clone(); if (k.color) k.color.multiply(new T.Color(tint)); return k; }); if (c.material.length === 1) c.material = c.material[0]; } });
      return o;
    }
    let pip = null;
    function pipModel() {
      if (pip) return pip;
      pip = (async () => {
        await loadLibs();
        const g = await new Promise((ok, no) => new T.GLTFLoader().load(base + 'models/pip-comet.glb', ok, undefined, no));
        const o = g.scene, b = new T.Box3().setFromObject(o), s = 1.6 / Math.max(0.01, b.max.y - b.min.y);
        o.scale.setScalar(s); o.position.y = -b.min.y * s; const w = new T.Group(); w.add(o); return w;
      })().catch(() => { const w = new T.Group(); const m = new T.Mesh(new T.CapsuleGeometry ? new T.CapsuleGeometry(0.4, 0.8, 4, 10) : new T.CylinderGeometry(0.4, 0.4, 1.6, 12), mat('#ff5a36')); m.position.y = 0.8; w.add(m); return w; });
      return pip;
    }
    function crit(o) {
      const g = new T.Group(), c = o.color || ENEMY[o.type] || '#ff9f1c', s = o.size || 1;
      const body = new T.Mesh(o.type === 'slime' ? GEO.sph : o.type === 'drone' || o.type === 'ghost' ? GEO.sph : GEO.box, mat(c));
      body.scale.set(1.1 * s, (o.type === 'slime' ? 0.8 : 1.3) * s, 1.1 * s); body.position.y = (o.type === 'drone' || o.type === 'ghost' ? 1.9 : 0.7) * s; g.add(body);
      const eye = new T.Mesh(GEO.sph, mat('#ffffff', true)); eye.scale.setScalar(0.35 * s); eye.position.set(0, body.position.y + 0.15 * s, 0.5 * s); g.add(eye);
      if (o.boss) { const cr = new T.Mesh(GEO.cone, mat('#ffd23f', true)); cr.scale.setScalar(1.6 * s); cr.position.y = body.position.y + 1.1 * s; g.add(cr); }
      return g;
    }
    function flag(col) {
      const g = new T.Group(); const p = new T.Mesh(GEO.cyl, mat('#ffffff')); p.scale.set(0.09, 4, 0.09); p.position.y = 2; g.add(p);
      const f = new T.Mesh(GEO.box, mat(col)); f.scale.set(1.5, 0.9, 0.08); f.position.set(0.78, 3.45, 0); g.add(f);
      const d = new T.Mesh(GEO.cyl, mat('#ffd23f', true)); d.scale.set(1.2, 0.25, 1.2); d.position.y = 0.12; g.add(d); return g;
    }
    function vis(o) {
      const reattach = tc && o.g && tc.object === o.g; if (reattach) tc.detach();
      if (o.g) { objRoot.remove(o.g); } delete anim[o.id];
      const g = new T.Group(); g.userData.oid = o.id; o.g = g; objRoot.add(g);
      if (reattach) setTimeout(() => { if (o.g === g && sel.has(o.id)) attach(); }, 0);
      g.position.set(o.x, o.y, o.z); g.rotation.y = o.ry || 0;
      if (o.t === 'plat') {
        const m = new T.Mesh(GEO.box, mat(o.kind === 'crumble' ? '#a8865c' : o.color || '#ffd23f')); m.scale.set(o.w, o.h, o.d); m.position.y = -o.h / 2; g.add(m);
        const top = new T.Mesh(GEO.box, mat(new T.Color(o.color || '#ffd23f').lerp(new T.Color('#ffffff'), 0.3).getStyle())); top.scale.set(o.w + 0.04, 0.14, o.d + 0.04); top.position.y = -0.06; g.add(top);
        if (o.kind === 'bounce') { const pd = new T.Mesh(GEO.cyl, mat('#ff5fa2', true)); pd.scale.set(Math.min(o.w, o.d) * 0.4, 0.16, Math.min(o.w, o.d) * 0.4); pd.position.y = 0.07; g.add(pd); }
      } else if (o.t === 'prop') {
        g.scale.set(o.sx, o.sy, o.sz);
        const ph = new T.Mesh(GEO.box, new T.MeshBasicMaterial({ color: '#ffffff', wireframe: true, transparent: true, opacity: 0.4 }));
        const b = o.lb || [-0.5, 0, -0.5, 0.5, 1, 0.5]; ph.scale.set(b[3] - b[0], b[4] - b[1], b[5] - b[2]); ph.position.set((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2); g.add(ph);
        model(o.u).then(M => {
          if (o.g !== g) return; g.remove(ph);
          if (!o.lb || o.lb.join() !== M.lb.join()) { o.lb = M.lb; queueCheck(); }
          g.add(tinted(M.scene, o.tint)); if (sel.has(o.id)) outline(); need();
        }).catch(() => { ph.material.color.set('#ff4d4d'); need(); });
      } else if (o.t === 'coin') {
        const m = new T.Mesh(GEO.coin, mat('#ffd23f', true)); g.add(m); anim[o.id] = t => { m.rotation.y = t * 2; };
      } else if (o.t === 'cp') {
        const gg = flag('#47d16a'); gg.scale.setScalar(0.7); g.add(gg);
      } else if (o.t === 'goal') {
        g.add(flag('#ff4d6d'));
      } else if (o.t === 'enemy') {
        g.add(crit(o));
      } else if (o.t === 'hazard') {
        if (o.type === 'spikes') { const n = Math.max(1, Math.round(o.w / 0.7)), k = Math.max(1, Math.round(o.d / 0.7)); for (let i = 0; i < n && i < 12; i++) for (let j = 0; j < k && j < 12; j++) { const c = new T.Mesh(GEO.cone, mat('#d9dde8')); c.position.set(-o.w / 2 + (i + 0.5) * o.w / n, 0.35, -o.d / 2 + (j + 0.5) * o.d / k); g.add(c); } }
        else { const p = new T.Mesh(GEO.cyl, mat('#555b80')); p.scale.set(0.28, 1.2, 0.28); p.position.y = 0.6; g.add(p); const bar = new T.Mesh(GEO.box, mat('#ff4d6d')); bar.scale.set(o.w, 0.4, 0.4); bar.position.y = 0.95; g.add(bar); }
      } else if (o.t === 'zone') {
        const c = ZCOL[o.mode] || '#29d8ff', m = new T.Mesh(GEO.box, new T.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.16, depthWrite: false }));
        m.scale.set(o.w, o.h, o.d); m.position.y = o.h / 2; g.add(m);
        const e = new T.LineSegments(new T.EdgesGeometry(GEO.box), new T.LineBasicMaterial({ color: c })); e.scale.copy(m.scale); e.position.copy(m.position); g.add(e);
        g.add(label((ZNAME[o.mode] || o.mode) + (o.name ? ': ' + o.name : ''), c, o.h + 0.6));
        g.visible = ed.showZones !== false;
      } else if (o.t === 'pt') {
        const m = new T.Mesh(GEO.sph, mat('#29d8ff', true)); m.scale.setScalar(0.7); m.position.y = 0.35; g.add(m); g.visible = ed.showZones !== false; queuePaths();
      } else if (o.t === 'spawn') {
        const pad = new T.Mesh(GEO.box, mat('#f4f1e8')); pad.scale.set(6, 1, 6); pad.position.y = -0.5; g.add(pad);
        pipModel().then(w => { if (o.g !== g) return; const c = w.clone(true); c.rotation.y = Math.PI; g.add(c); need(); });
      }
      need();
      return g;
    }
    ed.vis = vis;
    const ZCOL = { free: '#47d16a', side: '#4dabff', vertical: '#a24dff', boss: '#ff9f1c', curve: '#29d8ff', fixed: '#ff4d4d', cinematic: '#ff4d4d' };
    const ZNAME = { free: 'Free Roam 3D', side: 'Side Scroller 2.5D', vertical: 'Vertical Platformer', curve: 'Curved 2.5D', boss: 'Boss Arena', fixed: 'Fixed Camera', cinematic: 'Cinematic' };
    function label(text, col, y) { const c = document.createElement('canvas'); c.width = 512; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#0b0420cc'; x.fillRect(0, 0, 512, 64); x.fillStyle = col; x.font = 'bold 34px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(text).slice(0, 28), 256, 33);
      const s2 = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(c), depthTest: false, transparent: true })); s2.scale.set(6, 0.75, 1); s2.position.y = y; s2.renderOrder = 11; return s2; }
    // path lines through each path's points (Catmull-Rom, like the game)
    const pathRoot = new T.Group(); scene.add(pathRoot); let pathT = 0;
    function queuePaths() { clearTimeout(pathT); pathT = setTimeout(drawPaths, 30); }
    function drawPaths() {
      while (pathRoot.children.length) pathRoot.remove(pathRoot.children[0]);
      if (ed.showZones === false) { need(); return; }
      const by = {}; for (const o of P.objs) if (o.t === 'pt') (by[o.pid] = by[o.pid] || []).push(o);
      for (const id in by) { const pts = by[id].sort((a, b) => a.i - b.i).map(o => new T.Vector3(o.x, o.y + 0.3, o.z)); if (pts.length < 2) continue;
        const cur = new T.CatmullRomCurve3(pts, false, 'catmullrom', 0.5), ln = new T.Line(new T.BufferGeometry().setFromPoints(cur.getPoints(pts.length * 16)), new T.LineBasicMaterial({ color: '#29d8ff', depthTest: false })); ln.renderOrder = 9; pathRoot.add(ln); }
      need();
    }
    ed.showZones = true;
    // ---- status dots over things the jump check looked at
    const dotTex = {};
    function dotMat(st) {
      if (dotTex[st]) return dotTex[st];
      const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
      x.fillStyle = '#0b0420'; x.beginPath(); x.arc(32, 32, 30, 0, 7); x.fill();
      x.fillStyle = { green: '#47d16a', yellow: '#ffd23f', red: '#ff4d4d', gray: '#b8bcc8' }[st]; x.beginPath(); x.arc(32, 32, 23, 0, 7); x.fill();
      x.fillStyle = '#0b0420'; x.font = 'bold 34px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText({ green: '✓', yellow: '!', red: '✕', gray: '·' }[st], 32, 34);
      return (dotTex[st] = new T.SpriteMaterial({ map: new T.CanvasTexture(c), depthTest: false, transparent: true }));
    }
    const dots = new T.Group(); scene.add(dots);
    function paintDots() {
      while (dots.children.length) dots.remove(dots.children[0]);
      if (!ed.res) return;
      for (const o of P.objs) {
        const it = ed.res.items[o.id]; if (!it || it.st === 'gray' || o.t === 'spawn') continue;
        const b = aabb(o), s = new T.Sprite(dotMat(it.st)); s.position.set((b[0] + b[3]) / 2, b[4] + 0.7, (b[2] + b[5]) / 2); s.scale.setScalar(0.9); s.renderOrder = 10; dots.add(s);
      }
      need();
    }

    // ---- selection, handles
    const sel = new Set();
    let tc = null, helper = null, mode = 'move';
    const pivot = new T.Group(); scene.add(pivot);
    const byId = id => P.objs.find(o => o.id === id);
    const selected = () => [...sel].map(byId).filter(Boolean);
    function outline() {
      if (helper) { scene.remove(helper); helper = null; }
      const s = selected(); if (!s.length) { need(); return; }
      const b = new T.Box3(); for (const o of s) { const a = aabb(o); b.expandByPoint(new T.Vector3(a[0], a[1], a[2])); b.expandByPoint(new T.Vector3(a[3], a[4], a[5])); }
      helper = new T.Box3Helper(b, new T.Color(s.some(o => o.lock) ? '#b8bcc8' : '#ffd23f')); scene.add(helper); need();
    }
    function attach() {
      if (!tc) return;
      const s = selected();
      if (!s.length || s.some(o => o.lock) || mode === 'none') { tc.detach(); tc.visible = false; return; }
      if (s.length === 1) { tc.attach(s[0].g); }
      else { const b = new T.Box3(); s.forEach(o => { o.g.updateMatrixWorld(true); b.expandByObject(o.g); }); const c = b.getCenter(new T.Vector3()); pivot.position.set(c.x, b.min.y, c.z); pivot.rotation.set(0, 0, 0); pivot.scale.set(1, 1, 1); pivot.updateMatrixWorld(true); pivot.userData.start = s.map(o => ({ o, m: o.g.matrixWorld.clone() })); pivot.userData.inv = pivot.matrixWorld.clone().invert(); tc.attach(pivot); }
      tc.visible = true;
      tc.setMode(mode === 'turn' ? 'rotate' : mode === 'size' ? 'scale' : 'translate');
      tc.showX = mode !== 'turn'; tc.showZ = mode !== 'turn'; tc.showY = true;
      const snap = ed.snap;
      tc.setTranslationSnap(snap ? 0.5 : null); tc.setRotationSnap(snap ? Math.PI / 12 : null); tc.setScaleSnap(snap ? 0.1 : null);
      tc.setSize(window.innerWidth < 700 ? 1.25 : 1);
      need();
    }
    function select(ids, add) {
      if (!add) sel.clear();
      for (const id of ids || []) { const o = byId(id); if (!o) continue; if (o.grp) P.objs.filter(x => x.grp === o.grp).forEach(x => sel.add(x.id)); else sel.add(id); }
      outline(); attach(); renderPanel(); arcs();
    }
    ed.select = select;
    // read handles back into the level
    function fromGroup(o) {
      const g = o.g;
      o.x = r2(g.position.x); o.y = r2(g.position.y); o.z = r2(g.position.z); o.ry = Math.round(g.rotation.y * 1000) / 1000;
      if (o.t === 'plat') { o.w = r2(Math.max(0.8, o.w * g.scale.x)); o.h = r2(Math.max(0.2, o.h * g.scale.y)); o.d = r2(Math.max(0.8, o.d * g.scale.z)); }
      else if (o.t === 'prop') { o.sx = r2(Math.max(0.05, g.scale.x)); o.sy = r2(Math.max(0.05, g.scale.y)); o.sz = r2(Math.max(0.05, g.scale.z)); }
      else if (o.t === 'hazard') { o.w = r2(Math.max(0.5, o.w * g.scale.x)); o.d = r2(Math.max(0.5, o.d * g.scale.z)); }
      else if (o.t === 'zone') { o.w = r2(Math.max(2, o.w * g.scale.x)); o.h = r2(Math.max(2, o.h * g.scale.y)); o.d = r2(Math.max(2, o.d * g.scale.z)); }
      else if (o.t === 'enemy') { o.size = r2(Math.max(0.5, Math.min(3.5, (o.size || 1) * g.scale.y))); }
      if (o.t !== 'prop') o.ry = 0;
      if (o.t === 'pt') queuePaths();
    }
    let dragFrom = null;
    function initTC() {
      tc = new T.TransformControls(cam, canvas);
      tc.addEventListener('change', () => { need(); if (tc.dragging) { applyPivot(); outline(); arcs(true); } });
      tc.addEventListener('dragging-changed', e => {
        if (e.value) { dragFrom = snapState(); return; }
        const s = selected();
        if (tc.object === pivot) { applyPivot(); for (const it of pivot.userData.start || []) { fromGroup(it.o); vis(it.o); } }
        else s.forEach(o => { fromGroup(o); vis(o); });
        if (tc.object && tc.object !== pivot && s[0]) tc.attach(s[0].g);
        commit(dragFrom); dragFrom = null; outline(); attach(); renderPanel();
      });
      scene.add(tc);
    }
    function applyPivot() {
      if (!tc || tc.object !== pivot || !pivot.userData.inv) return;
      pivot.updateMatrixWorld(true);
      const D = new T.Matrix4().multiplyMatrices(pivot.matrixWorld, pivot.userData.inv);
      for (const it of pivot.userData.start || []) new T.Matrix4().multiplyMatrices(D, it.m).decompose(it.o.g.position, it.o.g.quaternion, it.o.g.scale);
    }

    // ---- touch / mouse on the 3D view
    const ptr = new Map();
    let gest = null;
    function ndc(x, y) { const r = canvas.getBoundingClientRect(); return new T.Vector2((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1); }
    function pick(x, y) {
      ray.setFromCamera(ndc(x, y), cam);
      const hits = ray.intersectObjects(objRoot.children, true);
      for (const h of hits) { let o = h.object; while (o && !o.userData.oid) o = o.parent; if (o) return o.userData.oid; }
      return null;
    }
    function surfaceAt(x, y, skip) {
      ray.setFromCamera(ndc(x, y), cam);
      const hits = ray.intersectObjects(objRoot.children, true);
      for (const h of hits) { let o = h.object; while (o && !o.userData.oid) o = o.parent; if (o && (!skip || !skip.has(o.userData.oid)) && h.face && h.face.normal && h.object.matrixWorld) { const n = h.face.normal.clone().transformDirection(h.object.matrixWorld); if (n.y > 0.5) return h.point; } }
      const p = new T.Vector3(); groundPlane.constant = -(th.floor === 'grass' ? 0 : 0);
      return ray.ray.intersectPlane(groundPlane, p) ? p : null;
    }
    ed.surfaceAt = surfaceAt;
    canvas.addEventListener('pointerdown', e => {
      if (tc && (tc.dragging || tc.axis)) return;
      canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
      ptr.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), b: e.button });
      gest = null;
    });
    canvas.addEventListener('pointermove', e => {
      const p = ptr.get(e.pointerId); if (!p || (tc && tc.dragging)) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (ptr.size === 1) {
        if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 6) p.moved = true;
        if (!p.moved) return;
        if (p.b === 2 || e.shiftKey) pan(dx, dy); else { C.yaw -= dx * 0.008; C.pitch += dy * 0.006; placeCam(); }
      } else if (ptr.size === 2) {
        const [a, b] = [...ptr.values()]; a.moved = b.moved = true;
        const d = Math.hypot(a.x - b.x, a.y - b.y), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        if (gest) { C.dist *= gest.d / Math.max(10, d); pan(m.x - gest.m.x, m.y - gest.m.y); }
        gest = { d, m };
      }
    });
    const up = e => {
      const p = ptr.get(e.pointerId); ptr.delete(e.pointerId); if (ptr.size < 2) gest = null;
      if (!p || p.moved || ptr.size || (tc && tc.dragging)) return;
      if (performance.now() - p.t > 600) return;
      const id = pick(e.clientX, e.clientY);
      if (ed.multi && id) { if (sel.has(id)) { sel.delete(id); select([...sel]); } else select([id], true); }
      else select(id ? [id] : []);
    };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', e => { ptr.delete(e.pointerId); gest = null; });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('wheel', e => { e.preventDefault(); C.dist *= Math.exp(e.deltaY * 0.001); placeCam(); }, { passive: false });
    function pan(dx, dy) {
      const k = C.dist * 0.0022, fx = -Math.cos(C.yaw), fz = Math.sin(C.yaw);
      C.tgt.x += (fx * dx) * k - Math.sin(C.yaw) * dy * k; C.tgt.z += (fz * dx) * k - Math.cos(C.yaw) * dy * k; placeCam();
    }
    ed.cam = C; ed.placeCam = placeCam; ed.camera = cam; ed.canvas = canvas;

    // ---- undo / redo
    const undo = [], redo = [];
    const snapState = () => JSON.stringify(P.objs.map(o => { const c = Object.assign({}, o); delete c.g; return c; }));
    function restoreState(js) {
      for (const o of P.objs) if (o.g) objRoot.remove(o.g);
      for (const k in anim) delete anim[k];
      P.objs = JSON.parse(js); for (const o of P.objs) vis(o);
      for (const id of [...sel]) if (!byId(id)) sel.delete(id);
      outline(); attach(); changed();
    }
    function commit(before) {
      if (before && before !== snapState()) { undo.push(before); if (undo.length > 80) undo.shift(); redo.length = 0; }
      changed();
    }
    ed.commit = commit; ed.snapState = snapState;
    function doUndo() { if (!undo.length) return; redo.push(snapState()); restoreState(undo.pop()); note('Undone'); }
    function doRedo() { if (!redo.length) return; undo.push(snapState()); restoreState(redo.pop()); note('Redone'); }

    // ---- check + autosave after every change
    let chkT = 0, saveT = 0, saving = null, savedHash = null;
    function queueCheck() { clearTimeout(chkT); chkT = setTimeout(runCheck, 120); }
    let lastSt = null;
    function runCheck() {
      ed.res = check(P);
      if (lastSt && lastSt !== ed.res.level.st) buddyNote(ed.res.level.st === 'green' ? 'Nice! PIP can make it all the way now.' : ed.res.level.st === 'red' ? ed.res.level.msg + ' Tap a red ✕ to see why.' : ed.res.level.msg, 4500, true);
      lastSt = ed.res.level.st;
      const lv = ed.res.level, chip = $('.lvl [data-a=issues]', root);
      chip.querySelector('.edot').className = 'edot st-' + lv.st;
      chip.querySelector('.lmsg').textContent = (lv.tested ? '✅ Played to the end! ' : '') + lv.msg;
      paintDots(); if (sel.size) renderPanel(true); arcs();
    }
    ed.runCheck = runCheck;
    function changed() {
      P.updated = Date.now();
      $('[data-a=undo]', root).disabled = !undo.length; $('[data-a=redo]', root).disabled = !redo.length;
      queueCheck(); clearTimeout(saveT); saveT = setTimeout(save, 1500); savedLabel('Not saved yet');
    }
    ed.changed = changed;
    function savedLabel(t) { $('.saved', root).textContent = t === 'Saved ✓' ? 'Saved on this iPad ✓' : t; }
    function plain() { const c = Object.assign({}, P); c.objs = P.objs.map(o => { const k = Object.assign({}, o); delete k.g; return k; }); return c; }
    ed.plain = plain;
    async function save() {
      clearTimeout(saveT);
      if (saving) { await saving.catch(() => {}); }
      const snap = plain(), h = specHash(snap.objs);
      if (h === savedHash) { savedLabel('Saved ✓'); return true; }
      savedLabel('Saving…');
      saving = (async () => { const out = await opts.save(snap); if (out && out.id) P.id = out.id; savedHash = h; savedLabel('Saved ✓'); return true; })();
      try { return await saving; } catch (e) { savedLabel('⚠️ Not saved'); note('Could not save: ' + (e && e.message || e), 5000); return false; } finally { saving = null; }
    }
    ed.save = save;

    // ---- adding things
    function addObj(o, at) {
      const before = snapState();
      o.id = nid();
      if (at) { o.x = r2(at.x); o.z = r2(at.z); o.y = r2(at.y + (o.t === 'plat' ? (o.h || 1) : o.t === 'coin' ? 1.1 : 0)); }
      P.objs.push(o); vis(o); select([o.id]); commit(before);
      return o;
    }
    function dropPoint(x, y) {
      const r = canvas.getBoundingClientRect();
      return surfaceAt(x == null ? r.left + r.width / 2 : x, y == null ? r.top + r.height * 0.45 : y) || new T.Vector3(C.tgt.x, 0, C.tgt.z);
    }
    async function placeAsset(a, at) {
      at = at || dropPoint();
      if (a.engine) {
        const k = a.engine, [t, sub] = k.split(':');
        if (t === 'spawn') { const s = P.objs.find(o => o.t === 'spawn'); const before = snapState(); s.x = r2(at.x); s.y = r2(at.y); s.z = r2(at.z); vis(s); select([s.id]); commit(before); note('PIP will start here.'); return s; }
        if (t === 'goal') { const g = P.objs.find(o => o.t === 'goal'); if (g) { const before = snapState(); g.x = r2(at.x); g.y = r2(at.y); g.z = r2(at.z); vis(g); select([g.id]); commit(before); note('Goal moved here.'); return g; } return addObj({ t: 'goal', ry: 0 }, at); }
        if (t === 'coin') return addObj({ t: 'coin', ry: 0 }, at);
        if (t === 'checkpoint') return addObj({ t: 'cp', ry: 0 }, at);
        if (t === 'enemy') return addObj({ t: 'enemy', type: sub, color: ENEMY[sub], size: 1, hp: 1, speed: 3, shoots: false, ry: 0 }, at);
        if (t === 'hazard') return addObj({ t: 'hazard', type: sub, w: sub === 'spikes' ? 1.4 : 3, d: sub === 'spikes' ? 1.4 : 1, speed: 1, ry: 0 }, at);
        if (t === 'platform') return addObj({ t: 'plat', w: 3, d: 3, h: 1, color: (WCOL[world] || WCOL.lava)[Math.floor(Math.random() * 4)], kind: sub || 'normal', move: null, ry: 0 }, at);
      }
      const o = { t: 'prop', a: a.id, u: a.mine ? 'mc:' + a.id : a.model, name: a.name, sx: 1, sy: 1, sz: 1, ry: 0, beh: a.beh || 'deco', lb: a.lb || null, tint: null, move: null };
      if (a.lb) o.lb = a.lb;
      const r = addObj(o, at);
      recent(a.mine ? 'mc:' + a.id : a.id);
      return r;
    }
    ed.placeAsset = placeAsset;
    const WCOL = { lava: ['#ffd23f', '#4dabff', '#ff6fae', '#47d16a'], space: ['#7ff7ff', '#c58cff', '#ff6fae', '#ffd23f'], candy: ['#ff6fae', '#7fd6ff', '#ffe066', '#9dff8a'], jungle: ['#c9a27a', '#47d16a', '#ffd23f', '#ff9f1c'], snow: ['#ffffff', '#bfe6ff', '#7fb8ff', '#c58cff'], city: ['#8a8f99', '#c9b48c', '#d9604a', '#4a7fc1'], haunted: ['#7a4dff', '#47d16a', '#ff9f1c', '#c58cff'] };
    async function recent(k) { try { const r = (await GFStore.kv('recent')) || []; await GFStore.kv('recent', [k].concat(r.filter(x => x !== k)).slice(0, 16)); } catch (e) {} }

    // ---- jump arcs: from the best place PIP jumps from to what you're moving
    function arcs(live) {
      while (fxRoot.children.length) fxRoot.remove(fxRoot.children[0]);
      const s = selected(); if (s.length !== 1 || !ed.res) { need(); return; }
      const o = s[0]; if (o.t === 'spawn') { need(); return; }
      let res = ed.res;
      if (live) { fromGroupTemp(o); res = check(P); restoreTemp(o); }
      const it = res.items[o.id]; if (!it) { need(); return; }
      const tb = live ? aabbOfGroup(o) : aabb(o);
      const me = res.surf.find(sf => sf.o.id === o.id), mo = me && res.order && res.order.has(me) ? res.order.get(me) : Infinity;
      const srcs = []; for (const [sf] of res.best) if (sf.o.id !== o.id && (!res.order || (res.order.get(sf) ?? 0) < mo)) srcs.push(sf);
      let bs = null, bg = 1e9; for (const sf of srcs) { const g = gapXZ(sf.b, tb) + Math.max(0, tb[4] - sf.top) * 0.6; if (g < bg) { bg = g; bs = sf; } }
      if (!bs) { need(); return; }
      const col = { green: '#47d16a', yellow: '#ffd23f', red: '#ff4d4d', gray: '#b8bcc8' }[it.st];
      // jump path
      const a = new T.Vector3(Math.max(bs.b[0], Math.min(bs.b[3], (tb[0] + tb[3]) / 2)), bs.top, Math.max(bs.b[2], Math.min(bs.b[5], (tb[2] + tb[5]) / 2)));
      const b = new T.Vector3(Math.max(tb[0], Math.min(tb[3], a.x)), tb[4], Math.max(tb[2], Math.min(tb[5], a.z)));
      const PH = res.PH, H = Math.max(PH.jumpH, b.y - a.y + 0.6), pts = [];
      for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push(new T.Vector3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t + 4 * H * t * (1 - t) * (it.st === 'red' ? 0.8 : 1) + 0.9, a.z + (b.z - a.z) * t)); }
      const ln = new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineDashedMaterial({ color: col, dashSize: 0.4, gapSize: 0.25, depthTest: false }));
      ln.computeLineDistances(); ln.renderOrder = 9; fxRoot.add(ln);
      // where PIP can land from there (at this height): easy ring and stretch ring
      const R = reachDist(PH, tb[4] - bs.top), cx = (bs.b[0] + bs.b[3]) / 2, cz = (bs.b[2] + bs.b[5]) / 2, half = Math.max(bs.b[3] - bs.b[0], bs.b[5] - bs.b[2]) / 2;
      const ring = (r, c) => { if (r <= 0) return; const m = new T.Mesh(new T.RingGeometry(half + r - 0.12, half + r, 64), new T.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.6, side: T.DoubleSide, depthTest: false })); m.rotation.x = -Math.PI / 2; m.position.set(cx, tb[4] + 0.05, cz); m.renderOrder = 8; fxRoot.add(m); };
      ring(R.one * 0.8, '#47d16a'); ring(R.two * 0.92, '#ffd23f');
      need();
    }
    let tmp = null;
    function fromGroupTemp(o) { tmp = JSON.stringify(Object.assign({}, o, { g: null })); fromGroup(o); }
    function restoreTemp(o) { if (!tmp) return; const k = JSON.parse(tmp); Object.assign(o, k, { g: o.g }); tmp = null; }
    function aabbOfGroup(o) { fromGroupTemp(o); const a = aabb(o); restoreTemp(o); return a; }

    // ---- "show me how to fix it"
    function fixFor(o) {
      const it = ed.res && ed.res.items[o.id]; if (!it || !it.fix) return null;
      const c = Object.assign({}, o, { g: null });
      if (it.fix === 'size') { const k = 1.7 / Math.max(0.3, Math.min(aabb(o)[3] - aabb(o)[0], aabb(o)[5] - aabb(o)[2])); if (o.t === 'plat') { c.w = r2(Math.max(o.w, 1.8)); c.d = r2(Math.max(o.d, 1.8)); } else { c.sx = r2(o.sx * k); c.sz = r2(o.sz * k); } return { c, say: 'Make it a bit bigger so PIP has room to land.' }; }
      if (it.fix === 'free') { const sol = P.objs.filter(x => x !== o && (x.t === 'plat' || (x.t === 'prop' && x.beh !== 'deco'))).map(aabb).find(b => o.x > b[0] && o.x < b[3] && o.z > b[2] && o.z < b[5]); if (sol) { c.y = r2(sol[4] + (o.t === 'coin' ? 1.1 : 0)); return { c, say: 'Lift it out onto the top so PIP can reach it.' }; } return null; }
      if (it.fix === 'drop') { const b = aabb(o), cx = (b[0] + b[3]) / 2, cz = (b[2] + b[5]) / 2; let best = null; for (const s of ed.res.surf) { const d = Math.hypot(cx - (s.b[0] + s.b[3]) / 2, cz - (s.b[2] + s.b[5]) / 2); if (ed.res.best.has(s) && (!best || d < best.d)) best = { s, d }; } if (!best) return null; const s = best.s; c.x = r2((s.b[0] + s.b[3]) / 2); c.z = r2((s.b[2] + s.b[5]) / 2); c.y = r2(s.top + (o.t === 'coin' ? 1.1 : 0) - (o.t === 'prop' ? (o.lb ? o.lb[1] * o.sy : 0) : 0)); return { c, say: 'Put it on a platform PIP can reach.' }; }
      if (it.fix === 'reach' || it.fix === 'path') {
        const target = it.fix === 'path' ? byId(it.on) : o; if (!target) return null;
        const tb = aabb(target); let bs = null, bg = 1e9;
        for (const [sf] of ed.res.best) { if (sf.o === target) continue; const g = gapXZ(sf.b, tb) + Math.max(0, tb[4] - sf.top) * 0.6; if (g < bg) { bg = g; bs = sf; } }
        if (!bs) return null;
        const PH = ed.res.PH, t = Object.assign({}, target, { g: null });
        const maxUp = PH.jumpH * 0.7; let top = tb[4];
        if (top - bs.top > maxUp) top = bs.top + maxUp;
        const want = reachDist(PH, top - bs.top).one * 0.6;
        const scx = (bs.b[0] + bs.b[3]) / 2, scz = (bs.b[2] + bs.b[5]) / 2, tcx = (tb[0] + tb[3]) / 2, tcz = (tb[2] + tb[5]) / 2;
        let dx = tcx - scx, dz = tcz - scz; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
        const hs = Math.abs(dx) * (bs.b[3] - bs.b[0]) / 2 + Math.abs(dz) * (bs.b[5] - bs.b[2]) / 2, ht = Math.abs(dx) * (tb[3] - tb[0]) / 2 + Math.abs(dz) * (tb[5] - tb[2]) / 2;
        const dist = Math.min(L, hs + want + ht);
        const nx = scx + dx * dist, nz = scz + dz * dist;
        t.x = r2(target.x + (nx - tcx)); t.z = r2(target.z + (nz - tcz)); t.y = r2(target.y + (top - tb[4]));
        return { c: t, target, say: it.fix === 'path' ? 'Move this platform closer so PIP can get there.' : top < tb[4] ? 'Move it closer and a little lower.' : 'Move it a little closer.' };
      }
      return null;
    }
    let ghost = null, pendingFix = null;
    function showFix(o) {
      const f = fixFor(o); if (!f) { note('Try moving it closer to a platform PIP can reach.'); return; }
      clearGhost(); pendingFix = f;
      const tgt = f.target || o, c = f.c; const before = Object.assign({}, tgt);
      Object.assign(tgt, c, { id: tgt.id, g: tgt.g }); const gb = aabb(tgt); Object.assign(tgt, before);
      ghost = new T.Mesh(GEO.box, new T.MeshBasicMaterial({ color: '#47d16a', transparent: true, opacity: 0.35, depthWrite: false }));
      ghost.scale.set(gb[3] - gb[0], gb[4] - gb[1], gb[5] - gb[2]); ghost.position.set((gb[0] + gb[3]) / 2, (gb[1] + gb[4]) / 2, (gb[2] + gb[5]) / 2); scene.add(ghost);
      const e2 = new T.LineSegments(new T.EdgesGeometry(GEO.box), new T.LineBasicMaterial({ color: '#47d16a' })); ghost.add(e2);
      sheetFix(f); need();
    }
    function clearGhost() { if (ghost) { scene.remove(ghost); ghost = null; } pendingFix = null; need(); }
    function applyFix() {
      if (!pendingFix) return; const before = snapState(), tgt = pendingFix.target || selected()[0]; if (!tgt) return;
      Object.assign(tgt, pendingFix.c, { id: tgt.id, g: tgt.g }); vis(tgt); clearGhost(); commit(before); outline(); attach(); note('Fixed! Check the colours again.');
    }

    // ---- panel: library when nothing is picked, tools when something is
    let lib = { tab: 'originals', cat: 'all', q: '', all: false };
    let cat = null, mine = [], favs = [];
    async function loadLib() {
      try { cat = await GFStore.catalog(base); } catch (e) { cat = { assets: [] }; note('Couldn\'t load the parts library. Check the internet.'); }
      try { mine = await GFStore.list(); } catch (e) { mine = []; }
      try { favs = (await GFStore.kv('favs')) || []; } catch (e) { favs = []; }
      try { const h = JSON.parse(localStorage.getItem('gf-ed-hint') || 'null'); localStorage.removeItem('gf-ed-hint'); if (h) { if (h.lib) lib.tab = h.lib; if (h.cat) lib.cat = h.cat; if (h.msg) setTimeout(() => buddyNote(h.msg, 7000, true), 600); } } catch (e) {}
      renderPanel();
    }
    ed.reloadMine = async () => { try { mine = await GFStore.list(); } catch (e) {} renderPanel(); };
    function libItems() {
      const q = lib.q.trim().toLowerCase();
      let list;
      if (lib.tab === 'mine') list = mine.map(m => ({ id: m.id, name: m.name, mine: true, thumb: m.thumb, beh: m.beh || 'platform', lb: m.lb || null, cat: 'mine', remix: true }));
      else if (lib.tab === 'favs') list = (cat ? cat.assets : []).filter(a => favs.includes(a.id)).concat(mine.filter(m => favs.includes('mc:' + m.id)).map(m => ({ id: m.id, name: m.name, mine: true, thumb: m.thumb, beh: m.beh, lb: m.lb, remix: true })));
      else list = (cat ? cat.assets : []).filter(a => a.lib === lib.tab && !a.retired && (lib.all || !a.worlds || a.worlds.includes(world)));
      if (lib.cat !== 'all' && lib.tab !== 'mine' && lib.tab !== 'favs') list = list.filter(a => a.cat === lib.cat);
      if (q) list = list.filter(a => (a.name + ' ' + (a.cat || '')).toLowerCase().includes(q));
      return list;
    }
    const EM = { spawn: '🧑‍🚀', goal: '🏁', coin: '🪙', checkpoint: '🚩', 'enemy:robot': '🤖', 'enemy:slime': '🟢', 'enemy:drone': '🛸', 'enemy:monster': '👾', 'enemy:ghost': '👻', 'hazard:spikes': '🔺', 'hazard:spinner': '🌀', platform: '🟨', 'platform:bounce': '🟣', 'platform:crumble': '🧱' };
    function tile(a) {
      const t = el('button', 'tile'); t.dataset.id = a.id; t.dataset.mine = a.mine ? '1' : '';
      t.innerHTML = (a.engine ? `<span class="em">${EM[a.engine] || '⭐'}</span>` : `<img alt="" src="${esc(a.mine ? (a.thumb || '') : base + a.thumb)}">`) + `<span>${esc(a.name)}</span>` + (favs.includes(a.mine ? 'mc:' + a.id : a.id) ? '<span class="fav">★</span>' : '');
      t.addEventListener('click', () => { if (t.dataset.dragged) { delete t.dataset.dragged; return; } assetSheet(a); });
      // drag a tile up into the level to drop it right there
      t.addEventListener('pointerdown', e => {
        const sx = e.clientX, sy = e.clientY; let img = null;
        const mv = ev => { if (!img && sy - ev.clientY > 26 && Math.abs(ev.clientX - sx) < Math.abs(sy - ev.clientY) * 1.4) { img = t.querySelector('img,.em').cloneNode(true); img.className = 'drag'; root.appendChild(img); } if (img) { ev.preventDefault(); img.style.left = ev.clientX - 35 + 'px'; img.style.top = ev.clientY - 60 + 'px'; } };
        const upf = ev => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', upf); if (!img) return; img.remove(); t.dataset.dragged = '1'; const r = canvas.getBoundingClientRect(); if (ev.clientY < panel.getBoundingClientRect().top && ev.clientY > r.top) placeAsset(a, dropPoint(ev.clientX, ev.clientY)); };
        window.addEventListener('pointermove', mv, { passive: false }); window.addEventListener('pointerup', upf);
      });
      return t;
    }
    function renderPanel(soft) {
      const s = selected();
      if (s.length) return toolsPanel(s, soft);
      if (soft) return;
      panel.innerHTML = '';
      const libs = el('div', 'tabs2');
      [['originals', '⭐ GameForge Originals'], ['blocks', '🧱 Building Blocks'], ['mine', '🎨 My Creations'], ['favs', '★ Favorites'], ['zones', '🧭 Zones']].forEach(([k, n]) => { const b = el('button', lib.tab === k ? 'on' : '', esc(n)); b.addEventListener('click', () => { lib.tab = k; lib.cat = 'all'; renderPanel(); }); libs.appendChild(b); });
      panel.appendChild(libs);
      if (lib.tab === 'originals' || lib.tab === 'blocks') {
        const cats = el('div', 'tabs2'); const have = new Set((cat ? cat.assets : []).filter(a => a.lib === lib.tab && (lib.all || !a.worlds || a.worlds.includes(world))).map(a => a.cat));
        [['all', 'All']].concat(Object.entries(CATN).filter(([k]) => have.has(k))).forEach(([k, n]) => { const b = el('button', lib.cat === k ? 'on' : '', n); b.addEventListener('click', () => { lib.cat = k; renderPanel(); }); cats.appendChild(b); });
        const aw = el('button', lib.all ? 'on' : '', '🌍 All worlds'); aw.addEventListener('click', () => { lib.all = !lib.all; renderPanel(); }); cats.appendChild(aw);
        panel.appendChild(cats);
      }
      if (lib.tab === 'zones') { zonesPanel(); return; }
      const sr = el('div', 'erow');
      const inp = el('input'); inp.type = 'search'; inp.placeholder = 'Search parts…'; inp.value = lib.q; inp.addEventListener('input', () => { lib.q = inp.value; fill(); });
      sr.appendChild(inp);
      if (lib.tab === 'mine') { const nb = el('button', 'eghost', '✨ New'); nb.addEventListener('click', () => createNew()); sr.appendChild(nb); if (may('imports')) { const ib = el('button', 'eghost', '📥 .glb'); ib.addEventListener('click', () => importGlb()); sr.appendChild(ib); } }
      panel.appendChild(sr);
      const grid = el('div', 'egrid'); panel.appendChild(grid);
      function fill() {
        grid.innerHTML = ''; const it = libItems();
        if (!it.length) grid.appendChild(el('p', 'elbl', lib.tab === 'mine' ? 'Nothing here yet. Tap ✨ New to make your own, or pick a part and tap Remix!' : lib.tab === 'favs' ? 'Tap ★ on a part to keep it here.' : 'No parts match.'));
        it.forEach(a => grid.appendChild(tile(a)));
      }
      fill();
    }
    function act(icon, label, fn, cls) { const b = el('button', 'act' + (cls ? ' ' + cls : ''), `<b>${icon}</b>${esc(label)}`); b.addEventListener('click', fn); return b; }
    function nameOf(o) { return o.t === 'prop' ? o.name || 'Part' : o.t === 'plat' ? (o.kind === 'bounce' ? 'Bounce pad' : o.kind === 'crumble' ? 'Crumbly block' : 'Block platform') : o.t === 'coin' ? 'Coin' : o.t === 'cp' ? 'Checkpoint' : o.t === 'goal' ? 'Goal flag' : o.t === 'spawn' ? 'PIP\'s start' : o.t === 'enemy' ? (o.boss ? (o.name || 'Boss') : o.type[0].toUpperCase() + o.type.slice(1)) : o.t === 'hazard' ? (o.type === 'spikes' ? 'Spike trap' : 'Spinning bar') : o.t === 'zone' ? (ZNAME[o.mode] || 'Zone') + (o.name ? ': ' + o.name : '') : o.t === 'pt' ? 'Path point ' + (o.i + 1) : 'Thing'; }
    function toolsPanel(s, soft) {
      const o = s[0], one = s.length === 1, it = ed.res && ed.res.items[o.id];
      panel.innerHTML = '';
      const head = el('div', 'msg');
      head.innerHTML = `<span class="dot st-${one && it ? it.st : 'gray'}"></span><span><b class="name disp">${esc(one ? nameOf(o) : s.length + ' things')}</b><br><span class="elbl">${esc(one ? (it ? it.msg : '') : o.grp ? 'A group: they move together.' : 'Move them all together.')}</span></span>`;
      const x = el('button', 'tb', '✕'); x.style.marginLeft = 'auto'; x.addEventListener('click', () => { clearGhost(); select([]); }); head.appendChild(x);
      panel.appendChild(head);
      if (one && it && (it.st === 'red' || it.st === 'yellow') && it.fix) { const fb = el('button', 'ebig', '💡 Show me how to fix it'); fb.addEventListener('click', () => showFix(o)); panel.appendChild(fb); }
      const locked = s.some(q => q.lock);
      const r1 = el('div', 'erow');
      if (!locked) {
        r1.appendChild(act('✥', 'Move', () => { mode = 'move'; attach(); renderPanel(); }, mode === 'move' ? 'on' : ''));
        if (o.t === 'prop' || s.length > 1) r1.appendChild(act('⟳', 'Turn', () => { mode = 'turn'; attach(); renderPanel(); }, mode === 'turn' ? 'on' : ''));
        if (['prop', 'plat', 'hazard', 'enemy', 'zone'].includes(o.t) || s.length > 1) r1.appendChild(act('⤢', 'Size', () => { mode = 'size'; attach(); renderPanel(); }, mode === 'size' ? 'on' : ''));
        r1.appendChild(act('⬇︎', 'Drop', () => dropSel()));
        if (o.t !== 'spawn' && o.t !== 'goal') r1.appendChild(act('⧉', 'Copy', () => dup()));
        if (o.t !== 'spawn') r1.appendChild(act('🗑', 'Delete', () => del(), 'warn'));
        if (one && it && it.st !== 'gray' && o.t !== 'spawn') r1.appendChild(act('▶', 'Try this jump', () => tryHere(o)));
      }
      r1.appendChild(act(locked ? '🔓' : '🔒', locked ? 'Unlock' : 'Lock', () => { const before = snapState(); const v = !locked; s.forEach(q => q.lock = v); commit(before); outline(); attach(); renderPanel(); note(v ? 'Locked: it won\'t move by accident.' : 'Unlocked.'); }));
      panel.appendChild(r1);
      if (one && !locked) {
        const r2b = el('div', 'erow');
        if (o.t === 'prop') {
          r2b.appendChild(act('❓', 'What does it do?', () => behSheet(o)));
          r2b.appendChild(act('🎨', 'Color', () => colorSheet(o)));
          r2b.appendChild(act('✨', 'Remix', () => remix(o)));
        } else if (o.t === 'plat') {
          r2b.appendChild(act('❓', 'What does it do?', () => platSheet(o)));
          r2b.appendChild(act('🎨', 'Color', () => colorSheet(o)));
        } else if (o.t === 'enemy' && ed.full) r2b.appendChild(act('⚙︎', 'Settings', () => enemySheet(o)));
        else if (o.t === 'zone') { r2b.appendChild(act('🧭', 'Zone settings', () => zoneSheet(o))); r2b.appendChild(act('💾', 'Save template', () => saveTemplate(o))); }
        else if (o.t === 'pt') r2b.appendChild(act('➕', 'Add point', () => addPoint(o)));
        if (r2b.children.length) panel.appendChild(r2b);
      }
      if (ed.full && one && !locked) panel.appendChild(numbers(o));
      if (ed.full && s.length > 1 && !locked) { const g = el('div', 'erow'); g.appendChild(act('🔗', o.grp ? 'Ungroup' : 'Group', () => { const before = snapState(); const id = o.grp ? null : 'g' + nid(); s.forEach(q => { q.grp = id; }); commit(before); renderPanel(); note(id ? 'Grouped! Tap one to pick them all.' : 'Ungrouped.'); })); panel.appendChild(g); }
      if (!soft) arcs();
    }
    function numbers(o) {
      const w = el('div', 'erow');
      const f = (lab, key, step) => { const l = el('span', 'elbl', lab); const i = el('input'); i.type = 'text'; i.inputMode = 'decimal'; i.className = 'num'; i.value = key === 'ry' ? Math.round((o.ry || 0) * 180 / Math.PI) : o[key]; i.addEventListener('change', () => { const v = parseFloat(i.value); if (!isFinite(v)) return; const before = snapState(); o[key] = key === 'ry' ? v * Math.PI / 180 : v; vis(o); commit(before); outline(); attach(); }); w.append(l, i); };
      f('X', 'x'); f('Y', 'y'); f('Z', 'z');
      if (o.t === 'prop') { f('Turn°', 'ry'); f('W', 'sx'); f('H', 'sy'); f('D', 'sz'); }
      if (o.t === 'plat') { f('W', 'w'); f('H', 'h'); f('D', 'd'); }
      return w;
    }
    function dropSel() {
      const before = snapState(), s = selected(), skip = new Set(s.map(o => o.id));
      for (const o of s) {
        const b = aabb(o); let best = th.floor === 'grass' ? 0 : null;
        for (const q of P.objs) { if (skip.has(q.id) || !(q.t === 'plat' || q.t === 'spawn' || (q.t === 'prop' && q.beh !== 'deco'))) continue; const a = aabb(q); if (a[3] < b[0] || a[0] > b[3] || a[5] < b[2] || a[2] > b[5]) continue; if (a[4] <= b[1] + 0.6 && (best == null || a[4] > best)) best = a[4]; }
        if (best == null) continue;
        const dy = best - b[1] + (o.t === 'coin' ? 0.7 : 0); o.y = r2(o.y + dy); vis(o);
      }
      commit(before); outline(); attach(); note('Dropped onto the surface below.');
    }
    function dup() {
      const before = snapState(), s = selected(), ids = [], gmap = {};
      for (const o of s) { const c = JSON.parse(JSON.stringify(Object.assign({}, o, { g: null }))); c.id = nid(); c.x = r2(c.x + 2); c.z = r2(c.z + 2); c.lock = false; if (c.grp) c.grp = gmap[c.grp] || (gmap[c.grp] = 'g' + nid()); delete c.g; if (c.t === 'enemy') c.boss = false; P.objs.push(c); vis(c); ids.push(c.id); }
      select(ids); commit(before); note('Copied!');
    }
    function del() {
      const before = snapState(), s = selected();
      P.objs = P.objs.filter(o => { if (sel.has(o.id) && o.t !== 'spawn') { objRoot.remove(o.g); delete anim[o.id]; return false; } return true; });
      sel.clear(); outline(); attach(); renderPanel(); commit(before); note(s.length > 1 ? 'Deleted them.' : 'Deleted. (↶ brings it back)');
    }
    ed.del = del; ed.dup = dup; ed.dropSel = dropSel;

    // ---- sheets
    function sheet(html, build) {
      const sh = el('div', 'sheet'), box = el('div'); box.innerHTML = html; sh.appendChild(box);
      sh.addEventListener('click', e => { if (e.target === sh) close(); });
      const close = () => { sh.remove(); if (sh._closed) sh._closed(); };
      stage.appendChild(sh); if (build) build(box, close, sh); return close;
    }
    ed.sheet = sheet;
    function behSheet(o) {
      const a = cat && cat.assets.find(x => x.id === o.a), m = mine.find(x => 'mc:' + x.id === o.u);
      const allowed = (a && a.behs) || ['deco', 'solid', 'platform', 'move', 'bounce', 'crumble', 'danger', 'coin', 'checkpoint', 'goal'];
      sheet(`<h3 class="disp">What does it do?</h3><p>${esc(nameOf(o))} keeps its look. Pick what it does in the game.</p><div class="eopts"></div><div class="emore"></div><button class="ebig" data-x>Done</button>`, (b, close) => {
        const box = $('.eopts', b);
        const paint = () => {
          box.innerHTML = '';
          for (const k of allowed) { if (!BEH[k]) continue; const [ic, n, d] = BEH[k]; const bt = el('button', 'eopt' + (o.beh === k ? ' on' : ''), `<b>${ic}</b><span>${esc(n)}<small>${esc(d)}</small></span>`); bt.addEventListener('click', () => { const before = snapState(); o.beh = k; if (k === 'move' && !o.move) o.move = { axis: 'x', dist: 3, speed: 1 }; commit(before); paint(); renderPanel(); }); box.appendChild(bt); }
          const more = $('.emore', b); more.innerHTML = '';
          if (o.beh === 'move') {
            more.appendChild(el('p', 'elbl', 'Which way does it move?'));
            const r = el('div', 'erow'); [['x', '↔️ Side to side'], ['z', '↕️ Forward and back'], ['y', '⬆️ Up and down']].forEach(([k, n]) => { const bt = el('button', 'eghost' + (o.move.axis === k ? ' on' : ''), n); if (o.move.axis === k) bt.style.background = '#ffd23f', bt.style.color = '#0b0420'; bt.addEventListener('click', () => { const before = snapState(); o.move.axis = k; commit(before); paint(); }); r.appendChild(bt); }); more.appendChild(r);
            if (ed.full) { more.appendChild(slider('How far (m)', o.move.dist, 0.5, 10, 0.5, v => o.move.dist = v)); more.appendChild(slider('How fast', o.move.speed, 0.1, 3, 0.1, v => o.move.speed = v)); }
          }
        };
        paint(); $('[data-x]', b).addEventListener('click', close);
      });
    }
    function slider(label, v, min, max, step, set) {
      const w = el('div', 'erow'); const l = el('span', 'elbl', esc(label) + ': <b>' + v + '</b>'); const i = el('input'); i.type = 'range'; i.min = min; i.max = max; i.step = step; i.value = v; i.style.flex = '1';
      let before = null; i.addEventListener('pointerdown', () => { before = snapState(); });
      i.addEventListener('input', () => { set(+i.value); l.innerHTML = esc(label) + ': <b>' + i.value + '</b>'; });
      i.addEventListener('change', () => { commit(before || snapState()); before = null; });
      w.append(l, i); return w;
    }
    function platSheet(o) {
      sheet(`<h3 class="disp">What does it do?</h3><div class="eopts"></div><div class="emore"></div><button class="ebig" data-x>Done</button>`, (b, close) => {
        const paint = () => {
          const box = $('.eopts', b); box.innerHTML = '';
          [['normal', 'platform'], ['move', 'move'], ['bounce', 'bounce'], ['crumble', 'crumble']].forEach(([k, bk]) => { const [ic, n, d] = BEH[bk]; const on = k === 'move' ? !!o.move : (!o.move && o.kind === k); const bt = el('button', 'eopt' + (on ? ' on' : ''), `<b>${ic}</b><span>${n}<small>${d}</small></span>`); bt.addEventListener('click', () => { const before = snapState(); if (k === 'move') { o.kind = 'normal'; o.move = o.move || { axis: 'x', dist: 3, speed: 1 }; } else { o.kind = k; o.move = null; } vis(o); commit(before); paint(); renderPanel(); }); box.appendChild(bt); });
          const more = $('.emore', b); more.innerHTML = '';
          if (o.move) { const r = el('div', 'erow'); [['x', '↔️ Side'], ['z', '↕️ Forward'], ['y', '⬆️ Up']].forEach(([k, n]) => { const bt = el('button', 'eghost', n); if (o.move.axis === k) bt.style.background = '#ffd23f', bt.style.color = '#0b0420'; bt.addEventListener('click', () => { const before = snapState(); o.move.axis = k; commit(before); paint(); }); r.appendChild(bt); }); more.appendChild(r); if (ed.full) { more.appendChild(slider('How far (m)', o.move.dist, 0.5, 10, 0.5, v => o.move.dist = v)); more.appendChild(slider('How fast', o.move.speed, 0.1, 3, 0.1, v => o.move.speed = v)); } }
        };
        paint(); $('[data-x]', b).addEventListener('click', close);
      });
    }
    function enemySheet(o) {
      sheet(`<h3 class="disp">${esc(nameOf(o))}</h3><div class="emore"></div><button class="ebig" data-x>Done</button>`, (b, close) => {
        const m = $('.emore', b);
        m.appendChild(slider('Hits to beat', o.hp, 1, o.boss ? 40 : 5, 1, v => o.hp = v));
        m.appendChild(slider('Speed', o.speed, 1, 8, 0.5, v => o.speed = v));
        const sh = el('button', 'eghost', o.shoots ? '🔫 Shoots: yes' : '🔫 Shoots: no'); sh.addEventListener('click', () => { const before = snapState(); o.shoots = !o.shoots; sh.textContent = o.shoots ? '🔫 Shoots: yes' : '🔫 Shoots: no'; commit(before); }); m.appendChild(sh);
        $('[data-x]', b).addEventListener('click', () => { vis(o); close(); });
      });
    }
    function colorSheet(o) {
      sheet(`<h3 class="disp">Pick a color</h3><div class="erow sw"></div><button class="ebig" data-x>Done</button>`, (b, close) => {
        const r = $('.sw', b);
        const cur = o.t === 'plat' ? o.color : o.tint || '#ffffff';
        COLORS.forEach(c => { const s = el('button', 'swatch' + (c === cur ? ' on' : '')); s.style.background = c; s.setAttribute('aria-label', c); s.addEventListener('click', () => { const before = snapState(); if (o.t === 'plat') o.color = c; else o.tint = c === '#ffffff' ? null : c; vis(o); commit(before); [...r.children].forEach(x => x.classList.toggle('on', x === s)); }); r.appendChild(s); });
        $('[data-x]', b).addEventListener('click', close);
      });
    }
    function sheetFix(f) {
      sheet(`<h3 class="disp">💡 Here's an idea</h3><p>${esc(f.say)} The green box shows where it would go.</p><div class="erow"><button class="ebig" data-ok>Do it!</button><button class="eghost" data-no>No thanks</button></div>`, (b, close, sh) => {
        sh.style.background = 'transparent';
        $('[data-ok]', b).addEventListener('click', () => { applyFix(); close(); });
        $('[data-no]', b).addEventListener('click', () => { clearGhost(); close(); });
        sh._closed = () => { if (pendingFix) clearGhost(); };
      });
    }
    // asset card: 3D preview next to PIP, then PLACE / REMIX / FAVORITE
    function assetSheet(a) {
      const key = a.mine ? 'mc:' + a.id : a.id, fav = favs.includes(key);
      const can = a.engine ? '' : (a.remix !== false ? '<button class="eghost" data-r>✨ REMIX</button>' : '');
      sheet(`<h3 class="disp">${esc(a.name)}</h3>${a.engine ? `<p>${esc(EM[a.engine] || '')} A game piece. Place it, then move it where you want.</p>` : '<canvas class="pv"></canvas><p class="elbl">Drag to spin it. PIP is next to it so you can see how big it is.</p>'}
<p class="elbl">${a.beh && BEH[a.beh] ? BEH[a.beh][0] + ' ' + esc(BEH[a.beh][1]) + ': ' + esc(BEH[a.beh][2]) : ''}</p>
<div class="erow"><button class="ebig" data-p>➕ PLACE</button>${can}<button class="eghost" data-f>${fav ? '★ Favorite' : '☆ FAVORITE'}</button></div>
${!a.engine && a.creator ? `<p class="elbl">By ${esc(a.creator)} · ${esc(String(a.license || '').split(':')[0])}</p>` : ''}${a.mine ? `<div class="erow"><button class="eghost" data-h>🕘 Versions</button>${may('exporting') ? '<button class="eghost" data-e>📤 Export .glb</button>' : ''}<button class="eghost" data-d>🗑 Delete</button></div>` : ''}`, (b, close, sh) => {
        $('[data-p]', b).addEventListener('click', () => { close(); placeAsset(a); });
        const rb = $('[data-r]', b); if (rb) rb.addEventListener('click', () => { close(); remixAsset(a); });
        $('[data-f]', b).addEventListener('click', async () => { favs = favs.includes(key) ? favs.filter(x => x !== key) : favs.concat(key); try { await GFStore.kv('favs', favs); } catch (e) {} $('[data-f]', b).textContent = favs.includes(key) ? '★ Favorite' : '☆ FAVORITE'; renderPanel(); });
        if (a.mine) {
          const eb = $('[data-e]', b); if (eb) eb.addEventListener('click', () => exportGlb('mc:' + a.id, a.name));
          $('[data-h]', b).addEventListener('click', () => { close(); versionsSheet(a); });
          $('[data-d]', b).addEventListener('click', async () => { const used = P.objs.filter(o => o.u === 'mc:' + a.id).length; if (!confirmIn(b, used ? `Delete "${a.name}"? It's used ${used} time(s) in this level, and those copies will turn into red boxes.` : `Delete "${a.name}" from My Creations?`)) return; await GFStore.del(a.id); close(); await ed.reloadMine(); note('Deleted.'); });
        }
        const cv = $('canvas.pv', b); if (cv) sh._closed = preview(cv, a.mine ? 'mc:' + a.id : a.model);
      });
    }
    function confirmIn(b, t) { return window.confirm(t); }
    function preview(cv, u) {
      let r2d = null, stop = false;
      try { r2d = new T.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }); } catch (e) { return () => {}; }
      r2d.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); if (r2d.outputEncoding !== undefined) r2d.outputEncoding = T.sRGBEncoding;
      const sc = new T.Scene(); sc.add(new T.HemisphereLight(0xfff4e8, 0x40304a, 1.1)); const d = new T.DirectionalLight(0xffffff, 0.8); d.position.set(3, 6, 4); sc.add(d);
      const cm = new T.PerspectiveCamera(35, 1, 0.05, 400); const holder = new T.Group(); sc.add(holder);
      let yaw = 0.7, rad = 6, cy = 1;
      const draw = () => { if (stop) return; const w = cv.clientWidth || 300, h = cv.clientHeight || 200; r2d.setSize(w, h, false); cm.aspect = w / h; cm.updateProjectionMatrix(); cm.position.set(Math.sin(yaw) * rad, cy + rad * 0.45, Math.cos(yaw) * rad); cm.lookAt(0, cy, 0); r2d.render(sc, cm); };
      Promise.all([model(u), pipModel()]).then(([M, pw]) => {
        if (stop) return; const o = M.scene.clone(true); holder.add(o);
        const b = new T.Box3().setFromObject(o), s = b.getSize(new T.Vector3());
        const pc = pw.clone(true); pc.position.set(b.max.x + 0.8, b.min.y, 0); pc.rotation.y = -0.5; holder.add(pc);
        const all = new T.Box3().setFromObject(holder), sz = all.getSize(new T.Vector3()); cy = sz.y * 0.4 + all.min.y; rad = Math.max(sz.x, sz.y, sz.z) * 1.6 + 1; draw();
      }).catch(() => {});
      let px = null; cv.addEventListener('pointerdown', e => { px = e.clientX; cv.setPointerCapture(e.pointerId); }); cv.addEventListener('pointermove', e => { if (px == null) return; yaw -= (e.clientX - px) * 0.01; px = e.clientX; draw(); }); cv.addEventListener('pointerup', () => { px = null; });
      return () => { stop = true; try { r2d.dispose(); r2d.forceContextLoss && r2d.forceContextLoss(); } catch (e) {} };
    }
    async function versionsSheet(a) {
      let hs = []; try { hs = await GFStore.history(a.id); } catch (e) {}
      sheet(`<h3 class="disp">${esc(a.name)}: older versions</h3><p>${hs.length ? 'Tap one to bring it back. The current one is kept as a version too.' : 'No older versions yet. Every time you save a remix, the old one is kept here (up to 6).'}</p><div class="eopts"></div><button class="eghost" data-x>Close</button>`, (b, close) => {
        const box = $('.eopts', b);
        hs.forEach(h => { const bt = el('button', 'eopt', `${h.thumb ? `<img src="${esc(h.thumb)}" style="width:48px;height:48px">` : '<b>🕘</b>'}<span>Version ${h.v}<small>${new Date(h.at).toLocaleString()}</small></span>`); bt.addEventListener('click', async () => { try { await GFStore.restore(a.id, h.hid); delete models['mc:' + a.id]; P.objs.filter(o => o.u === 'mc:' + a.id).forEach(vis); await ed.reloadMine(); close(); note('Brought back version ' + h.v + '.'); } catch (e) { note('Could not bring it back: ' + e.message); } }); box.appendChild(bt); });
        $('[data-x]', b).addEventListener('click', close);
      });
    }

    // ---- Remix / Create: open Volcano sculpt with a copy, then come back here
    async function remixAsset(a, inst) {
      const ok = await save(); if (!ok) return;
      const src = a.mine ? 'mc:' + a.id : a.model;
      const uses = a.mine ? P.objs.filter(o => o.u === 'mc:' + a.id).length : 0;
      const q = new URLSearchParams({ gf: 'remix', src, name: a.name, beh: a.beh || 'platform', proj: P.id || '', a: a.id, mine: a.mine ? '1' : '', uses: String(uses), world });
      if (inst) q.set('inst', inst);
      opts.sculpt('sculpt/?' + q.toString());
    }
    function remix(o) {
      const a = o.u && o.u.startsWith('mc:') ? (mine.find(m => 'mc:' + m.id === o.u) || { id: o.u.slice(3), name: o.name }) : (cat && cat.assets.find(x => x.id === o.a)) || { id: o.a, name: o.name, model: o.u };
      remixAsset(Object.assign({}, a, { mine: o.u && o.u.startsWith('mc:'), beh: o.beh, model: a.model || o.u }), o.id);
    }
    async function createNew() {
      const ok = await save(); if (!ok) return;
      opts.sculpt('sculpt/?' + new URLSearchParams({ gf: 'new', proj: P.id || '', world }).toString());
    }
    ed.createNew = createNew; ed.remix = remix;

    // ---- .glb in and out (Blender round trip)
    async function exportGlb(u, name) {
      try {
        const url = await GFStore.url(u, base); const r = await fetch(url); const b = await r.blob();
        const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = String(name || 'model').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') + '.glb'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
        note('Downloaded. Open it in Blender, then bring it back with 📥 .glb.');
      } catch (e) { note('Could not export: ' + e.message); }
    }
    ed.exportGlb = exportGlb;
    function importGlb(replaceId) {
      const i = document.createElement('input'); i.type = 'file'; i.accept = '.glb,model/gltf-binary';
      i.addEventListener('change', async () => {
        const f = i.files && i.files[0]; if (!f) return;
        const buf = await f.arrayBuffer(), info = glbInfo(buf);
        if (!info.ok) { note('That file isn\'t a .glb model.'); return; }
        const warn = budget(info, buf.byteLength);
        const name = f.name.replace(/\.glb$/i, '').replace(/[-_]+/g, ' ').slice(0, 40) || 'My model';
        try {
          const thumb = await snapThumb(buf);
          const rec = await GFStore.put({ id: replaceId || undefined, name, glb: buf, thumb, beh: 'platform', kind: 'import', from: 'import:' + f.name });
          delete models['mc:' + rec.id]; P.objs.filter(o => o.u === 'mc:' + rec.id).forEach(vis);
          await ed.reloadMine(); lib.tab = 'mine'; renderPanel();
          note((replaceId ? 'Updated! ' : 'Added to My Creations! ') + (warn.length ? '⚠️ ' + warn.join(', ') : 'It fits the phone budget ✓'), 6000);
        } catch (e) { note('Could not save it: ' + e.message, 5000); }
      });
      i.click();
    }
    ed.importGlb = importGlb;
    // ---- level settings, grown-up tools
    function menuSheet() {
      sheet(`<h3 class="disp">⚙︎ Level settings</h3>
<div class="eopts">
<button class="eopt" data-k="snap"><b>🧲</b><span>Grid snapping<small>${ed.snap ? 'On: moves in ½ m steps' : 'Off: move freely'}</small></span></button>
<button class="eopt" data-k="full"><b>${ed.full ? '🧰' : '🧸'}</b><span>${ed.full ? 'Full Editor' : 'Starter Studio'}<small>${ed.full ? 'Numbers, groups and more settings' : 'Simple tools. Tap for more.'}</small></span></button>
<button class="eopt" data-k="multi"><b>👆</b><span>Pick many<small>${ed.multi ? 'On: tap things to add them' : 'Off'}</small></span></button>
<button class="eopt" data-k="win"><b>🏆</b><span>How to win<small>${esc({ goal: 'Reach the goal', coins: 'Collect all coins', boss: 'Beat the boss' }[P.base.win || 'goal'] || 'Reach the goal')}</small></span></button>
<button class="eopt" data-k="vers"><b>🕘</b><span>Older versions<small>Go back to how your level was before</small></span></button>
<button class="eopt" data-k="backup"><b>💾</b><span>Back up this level<small>Download a file with everything in it</small></span></button>
<button class="eopt" data-k="pub"><b>🔐</b><span>Grown-up tools<small>${opts.admin && opts.admin.on() ? 'Admin is on' : 'Publish to Try a Sample'}</small></span></button>
</div><button class="ebig" data-x>Done</button>`, (b, close) => {
        $('[data-x]', b).addEventListener('click', close);
        b.querySelectorAll('.eopt').forEach(o => o.addEventListener('click', () => {
          const k = o.dataset.k;
          if (k === 'snap') { ed.snap = !ed.snap; attach(); }
          if (k === 'full') { if (!ed.full && !may('advanced')) { close(); note('The Full Editor is switched off. Ask a parent!'); return; } ed.full = !ed.full; try { localStorage.setItem('gf-ed-full', ed.full ? '1' : ''); } catch (e) {} renderPanel(); }
          if (k === 'multi') ed.multi = !ed.multi;
          if (k === 'win') { const order = ['goal', 'coins', 'boss'], cur = P.base.win || 'goal'; let n = order[(order.indexOf(cur) + 1) % 3]; if (n === 'boss' && !P.objs.some(x => x.t === 'enemy' && x.boss)) n = 'goal'; const before = snapState(); P.base.win = n; commit(before); }
          if (k === 'backup') { close(); opts.backup && opts.backup(plain()); return; }
          if (k === 'vers') { close(); versionsLevel(); return; }
          if (k === 'pub') { close(); opts.admin && opts.admin.sheet(ed); return; }
          close(); menuSheet();
        }));
      });
    }
    // tap the level status: go straight to the worst jump (select it, swing the camera there); tap again for the list
    let lastFocus = null;
    function focusProblem() {
      const r = ed.res; if (!r) return;
      const bad = P.objs.filter(o => r.items[o.id] && r.items[o.id].st === 'red').concat(P.objs.filter(o => r.items[o.id] && r.items[o.id].st === 'yellow'));
      if (!bad.length || (lastFocus && sel.has(lastFocus))) { lastFocus = null; issuesSheet(); return; }
      const o = bad[0]; lastFocus = o.id; select([o.id]); C.tgt.set(o.x, o.y, o.z); C.dist = Math.min(C.dist, 22); placeCam(); buddyNote(r.items[o.id].msg, 5000);
    }
    // Bolt's hint, on demand (works in quiet mode too: quiet only stops tips nobody asked for)
    function hint() {
      const r = ed.res, o = r && P.objs.find(x => r.items[x.id] && r.items[x.id].st === 'red') || r && P.objs.find(x => r.items[x.id] && r.items[x.id].st === 'yellow');
      if (o) { select([o.id]); C.tgt.set(o.x, o.y, o.z); placeCam(); buddyNote(r.items[o.id].msg + (r.items[o.id].fix ? ' Tap 💡 Show me how to fix it.' : ' Tap ▶ Try this jump.'), 7000); return; }
      if (r && r.level.st === 'red') { buddyNote(r.level.msg, 7000); return; }
      if (r && !r.level.tested) { buddyNote('Everything looks reachable! Tap ▶ Play and get PIP to the flag.', 6000); return; }
      buddyNote('You beat your own level! Try adding a rock you made: ✨ Create → Create New Element.', 6000);
    }
    ed.hint = hint; ed.focusProblem = focusProblem;
    function issuesSheet() {
      const r = ed.res; if (!r) return;
      const bad = P.objs.filter(o => r.items[o.id] && (r.items[o.id].st === 'red' || r.items[o.id].st === 'yellow'));
      sheet(`<h3 class="disp"><span class="dot st-${r.level.st}" style="display:inline-block"></span> ${esc(r.level.msg)}</h3>
<p class="elbl">${r.level.tested ? '✅ You played this version to the end.' : 'The colours are my best guess from PIP\'s real jumps. Playing it to the end is the real test!'}</p>
<p class="elbl">🟢 PIP can do it · 🟡 tricky, test it · 🔴 a problem · ⚪ not checked</p><div class="eopts"></div><button class="ebig" data-x>OK</button>`, (b, close) => {
        const box = $('.eopts', b);
        if (!bad.length) box.appendChild(el('p', 'elbl', 'No problems found.'));
        bad.slice(0, 30).forEach(o => { const it = r.items[o.id]; const bt = el('button', 'eopt', `<span class="dot st-${it.st}"></span><span>${esc(nameOf(o))}<small>${esc(it.msg)}</small></span>`); bt.addEventListener('click', () => { close(); select([o.id]); C.tgt.set(o.x, o.y, o.z); placeCam(); }); box.appendChild(bt); });
        $('[data-x]', b).addEventListener('click', close);
      });
    }
    function renameSheet() {
      sheet(`<h3 class="disp">Name your game</h3><div class="erow"><input type="text" maxlength="40"></div><button class="ebig" data-x>Save name</button>`, (b, close) => {
        const i = $('input', b); i.value = P.title; setTimeout(() => i.focus(), 50);
        $('[data-x]', b).addEventListener('click', () => { const v = i.value.trim().slice(0, 40); if (v) { P.title = v; $('.ettl', root).textContent = v; changed(); } close(); });
      });
    }
    function createSheet() {
      const s = selected()[0];
      sheet(`<h3 class="disp">✨ Create</h3><p>Make your own parts in Volcano sculpt. They're saved in My Creations and work in all your games.</p>
<div class="eopts"><button class="eopt" data-k="new"><b>✨</b><span>Create New Element<small>Start from a shape and sculpt it</small></span></button>
${s && s.t === 'prop' ? `<button class="eopt" data-k="remix"><b>🎨</b><span>Remix "${esc(s.name || 'this')}"<small>Make your own copy and change it</small></span></button>` : ''}
<button class="eopt" data-k="mine"><b>📦</b><span>My Creations<small>Place the things you made</small></span></button>
<button class="eopt" data-k="boss"><b>👹</b><span>Boss Creator<small>Design the big bad guy, step by step</small></span></button>
<button class="eopt" data-k="hero"><b>🦸</b><span>Hero Creator<small>Colour, speed and jump power</small></span></button></div><button class="eghost" data-x>Close</button>`, (b, close) => {
        $('[data-x]', b).addEventListener('click', close);
        b.querySelectorAll('.eopt').forEach(o => o.addEventListener('click', () => { close(); const k = o.dataset.k; if (k === 'new') createNew(); else if (k === 'remix') remix(s); else if (k === 'boss') bossCreator(); else if (k === 'hero') heroCreator(); else { select([]); lib.tab = 'mine'; renderPanel(); } }));
      });
    }
    // the building buddy (VolcanoForge companion) talks through the note; quiet mode keeps it silent
    function buddyNote(t, ms, tip) {
      let b = null; try { b = JSON.parse(localStorage.getItem('gf-buddy') || 'null'); } catch (e) {}
      if (tip && b && b.quiet) return; note('🤖 ' + ((b && b.name) || 'Bolt') + ': ' + t, ms);
    }
    function may(k) { try { return !window.GFForge || GFForge.allowed(k); } catch (e) { return true; } }
    // kids' version history: saved snapshots of this level (made by the home page while you build)
    async function versionsLevel() {
      let list = []; try { list = (await GFStore.listProjects()).filter(x => x.id.startsWith('snap:' + P.id + ':')).sort((a, b) => b.updated - a.updated); } catch (e) {}
      sheet(`<h3 class="disp">🕘 Older versions</h3><p>${list.length ? 'Tap one to go back to it. (↶ Undo brings you right back here.)' : 'No older versions yet. I keep one every few minutes while you build.'}</p><div class="eopts"></div><button class="eghost" data-x>Close</button>`, (b, close) => {
        list.slice(0, 10).forEach(v => { const bt = el('button', 'eopt', `<b>🕘</b><span>${new Date(v.updated).toLocaleString()}<small>${v.ed.objs.length} things</small></span>`); bt.addEventListener('click', () => { const before = snapState(); for (const o of P.objs) if (o.g) objRoot.remove(o.g); P.objs = JSON.parse(JSON.stringify(v.ed.objs)); for (const o of P.objs) vis(o); sel.clear(); outline(); attach(); renderPanel(); commit(before); close(); note('Went back to that version.'); }); $('.eopts', b).appendChild(bt); });
        $('[data-x]', b).addEventListener('click', close);
      });
    }
    // ---- Gameplay Zones tool: zones change how an area plays (and the camera); curved zones follow a path of points
    function zonesPanel() {
      const r = el('div', 'erow'); const sh = el('button', 'eghost', ed.showZones ? '👁 Hide zones' : '👁 Show zones');
      sh.addEventListener('click', () => { ed.showZones = !ed.showZones; for (const o of P.objs) if (o.t === 'zone' || o.t === 'pt') vis(o); drawPaths(); renderPanel(); }); r.appendChild(sh);
      panel.appendChild(r);
      const grid = el('div', 'egrid'); panel.appendChild(grid);
      [['free', '🌍', 'Free Roam 3D'], ['side', '➡️', 'Side Scroller 2.5D'], ['vertical', '⬆️', 'Vertical Platformer'], ['curve', '〰️', 'Curved 2.5D (with a path)'], ['boss', '👹', 'Boss Arena'], ['fixed', '🎥', 'Fixed Camera']].forEach(([m, e, n]) => {
        const t = el('button', 'tile', `<span class="em">${e}</span><span>${esc(n)}</span>`); t.style.borderColor = ZCOL[m]; t.addEventListener('click', () => addZone(m)); grid.appendChild(t); });
      GFStore.kv('zoneTpl').then(list => { (list || []).forEach((tp, k) => { const t = el('button', 'tile', `<span class="em">📐</span><span>${esc(tp.name)}</span>`); t.addEventListener('click', () => templateSheet(tp)); grid.appendChild(t); }); }).catch(() => {});
      panel.appendChild(el('p', 'elbl', 'Draw a zone around an area to change how it plays. Zones are invisible in the game. Tap 📐 to use a saved template.'));
    }
    const ZDEF = { side: { dist: 13, h: 2.5, look: 1.5 }, vertical: { dist: 16, h: 1, look: 0.5 }, curve: { dist: 12, h: 2.5, look: 1.5 }, fixed: { dist: 14, h: 6, look: 0 }, boss: { dist: 13, h: 3, look: 0 }, free: { dist: 13, h: 3, look: 0 } };
    function addZone(mode, at) {
      at = at || dropPoint(); const before = snapState();
      const z = { id: nid(), t: 'zone', mode, name: '', x: r2(at.x), y: r2(at.y - 1), z: r2(at.z), w: mode === 'boss' ? 18 : 24, h: mode === 'vertical' ? 24 : 10, d: mode === 'boss' ? 18 : 10, ry: 0, prio: mode === 'boss' ? 3 : 2, axis: 'x', plane: null, flip: false, path: '', cam: Object.assign({}, ZDEF[mode]), tr: { type: 'smooth', dur: 0.8 } };
      P.objs.push(z); vis(z);
      if (mode === 'curve') { const pid = 'path' + nid(); z.path = pid; z.w = 26; z.d = 26; [[-10, -8], [-2, -6], [5, 0], [9, 9]].forEach(([dx, dz], i) => { const q = { id: nid(), t: 'pt', pid, i, x: r2(at.x + dx), y: r2(at.y), z: r2(at.z + dz), ry: 0, pw: 2.4 }; P.objs.push(q); vis(q); }); }
      select([z.id]); commit(before); buddyNote(mode === 'curve' ? 'Drag the blue dots to bend the path. PIP will follow it with left and right.' : 'Size the box around the area. When PIP walks in, the game switches to ' + ZNAME[mode] + '.', 6000, true);
      return z;
    }
    function addPoint(o) {
      const before = snapState(), pts = P.objs.filter(q => q.t === 'pt' && q.pid === o.pid).sort((a, b) => a.i - b.i);
      pts.filter(q => q.i > o.i).forEach(q => q.i++);
      const nx = pts.find(q => q.i === o.i + 2), q = { id: nid(), t: 'pt', pid: o.pid, i: o.i + 1, x: r2(nx ? (o.x + nx.x) / 2 : o.x + 4), y: o.y, z: r2(nx ? (o.z + nx.z) / 2 : o.z), ry: 0, pw: o.pw || 2.4 };
      P.objs.push(q); vis(q); select([q.id]); commit(before);
    }
    function zoneSheet(z) {
      sheet(`<h3 class="disp">🧭 Zone settings</h3><div class="erow"><span class="elbl">Name</span><input type="text" maxlength="30" data-n></div><p class="elbl">How it plays</p><div class="eopts m"></div><div class="emore"></div><button class="ebig" data-x>Done</button>`, (b, close) => {
        const n = $('[data-n]', b); n.value = z.name || ''; n.addEventListener('change', () => { const v = n.value.trim(); if (window.GFForge && !GFForge.check(v).ok) { n.value = z.name || ''; return; } const before = snapState(); z.name = v; vis(z); commit(before); });
        const paint = () => {
          const m = $('.m', b); m.innerHTML = '';
          Object.keys(ZNAME).filter(k => k !== 'cinematic').forEach(k => { const bt = el('button', 'eopt' + (z.mode === k ? ' on' : ''), `<span>${esc(ZNAME[k])}</span>`); bt.style.borderLeft = '6px solid ' + ZCOL[k]; bt.addEventListener('click', () => { const before = snapState(); z.mode = k; z.cam = Object.assign({}, ZDEF[k], z.cam || {}); vis(z); commit(before); paint(); }); m.appendChild(bt); });
          const more = $('.emore', b); more.innerHTML = '';
          if (z.mode === 'side' || z.mode === 'vertical') { const r = el('div', 'erow'); [['x', '↔️ Runs east–west'], ['z', '↕️ Runs north–south']].forEach(([k, t]) => { const bt = el('button', 'eghost', t); if ((z.axis || 'x') === k) { bt.style.background = '#ffd23f'; bt.style.color = '#0b0420'; } bt.addEventListener('click', () => { const before = snapState(); z.axis = k; commit(before); paint(); }); r.appendChild(bt); }); const fl = el('button', 'eghost', z.flip ? '⇄ Flipped' : '⇄ Flip direction'); fl.addEventListener('click', () => { const before = snapState(); z.flip = !z.flip; commit(before); paint(); }); r.appendChild(fl); more.appendChild(r); }
          if (z.mode === 'curve') more.appendChild(el('p', 'elbl', 'PIP follows the blue path. Tap a dot to move it or ➕ to add one.'));
          z.cam = z.cam || Object.assign({}, ZDEF[z.mode]); z.tr = z.tr || { type: 'smooth', dur: 0.8 };
          more.appendChild(slider('Camera distance', z.cam.dist, 4, 40, 1, v => { z.cam.dist = v; }));
          more.appendChild(slider('Camera height', z.cam.h, -4, 20, 0.5, v => { z.cam.h = v; }));
          if (ed.full) { more.appendChild(slider('Look ahead', z.cam.look, 0, 8, 0.5, v => { z.cam.look = v; })); more.appendChild(slider('Priority (higher wins where zones overlap)', z.prio == null ? 1 : z.prio, 0, 9, 1, v => { z.prio = v; })); }
          const tr = el('div', 'erow'); tr.appendChild(el('span', 'elbl', 'Switch: ')); [['smooth', 'Smooth'], ['instant', 'Instant'], ['fade', 'Fade'], ['cinematic', 'Cinematic']].forEach(([k, t]) => { const bt = el('button', 'eghost', t); if (z.tr.type === k) { bt.style.background = '#ffd23f'; bt.style.color = '#0b0420'; } bt.addEventListener('click', () => { const before = snapState(); z.tr.type = k; commit(before); paint(); }); tr.appendChild(bt); }); more.appendChild(tr);
          if (ed.full) more.appendChild(slider('Switch time (s)', z.tr.dur, 0, 4, 0.1, v => { z.tr.dur = v; }));
          const cv = el('button', 'eghost', '🎥 Use this view as the camera'); cv.addEventListener('click', () => { const before = snapState(); z.cam.pos = [r2(cam.position.x), r2(cam.position.y), r2(cam.position.z)]; if (z.mode !== 'fixed') z.mode = 'fixed'; vis(z); commit(before); paint(); note('Fixed camera set from this view.'); }); more.appendChild(cv);
        };
        paint(); $('[data-x]', b).addEventListener('click', close);
      });
    }
    // templates: a zone's settings, optionally with everything inside it (positions kept relative to the zone)
    async function saveTemplate(z) {
      const nm = prompt('Template name', z.name || ZNAME[z.mode]); if (!nm) return; if (window.GFForge && !GFForge.check(nm).ok) { note('Pick a different name.'); return; }
      const b = aabb(z), inside = P.objs.filter(o => o !== z && o.t !== 'spawn' && o.t !== 'zone' && (o.t !== 'pt' || o.pid === z.path) && o.x >= b[0] && o.x <= b[3] && o.z >= b[2] && o.z <= b[5] && o.y >= b[1] - 1 && o.y <= b[4]);
      const rel = inside.map(o => { const c = JSON.parse(JSON.stringify(Object.assign({}, o, { g: null }))); delete c.g; c.x = r2(c.x - z.x); c.y = r2(c.y - z.y); c.z = r2(c.z - z.z); return c; });
      const tp = { id: nid(), name: nm.slice(0, 30), v: 1, at: Date.now(), zone: Object.assign(JSON.parse(JSON.stringify(Object.assign({}, z, { g: null }))), { x: 0, y: 0, z: 0 }), items: rel };
      delete tp.zone.g;
      try { const list = (await GFStore.kv('zoneTpl')) || []; list.unshift(tp); await GFStore.kv('zoneTpl', list.slice(0, 40)); note('Saved template "' + tp.name + '" (' + rel.length + ' things inside).'); } catch (e) { note('Could not save the template: ' + e.message); }
    }
    function templateSheet(tp) {
      const z = selected().find(o => o.t === 'zone');
      sheet(`<h3 class="disp">📐 ${esc(tp.name)}</h3><p>${esc(ZNAME[tp.zone.mode] || '')} · ${tp.items.length} things inside</p><div class="eopts">${z ? '<button class="eopt" data-k="set"><span>⚙︎ Settings only<small>Use its mode, camera and switch on the zone you picked</small></span></button>' : ''}<button class="eopt" data-k="all"><span>📦 Complete section<small>Add the zone and everything in it here</small></span></button></div><button class="eghost" data-x>Close</button>`, (b, close) => {
        $('[data-x]', b).addEventListener('click', close);
        b.querySelectorAll('[data-k]').forEach(x => x.addEventListener('click', () => {
          const before = snapState();
          if (x.dataset.k === 'set') { Object.assign(z, { mode: tp.zone.mode, axis: tp.zone.axis, flip: tp.zone.flip, cam: JSON.parse(JSON.stringify(tp.zone.cam || {})), tr: JSON.parse(JSON.stringify(tp.zone.tr || {})), prio: tp.zone.prio }); vis(z); }
          else { const at = dropPoint(), map = {}, nz = Object.assign(JSON.parse(JSON.stringify(tp.zone)), { id: nid(), x: r2(at.x), y: r2(at.y - 1), z: r2(at.z) }); if (nz.path) nz.path = map[nz.path] = 'path' + nid(); P.objs.push(nz); vis(nz);
            for (const it of tp.items) { const c = JSON.parse(JSON.stringify(it)); c.id = nid(); c.x = r2(c.x + nz.x); c.y = r2(c.y + nz.y); c.z = r2(c.z + nz.z); if (c.pid) c.pid = map[c.pid] || (map[c.pid] = 'path' + nid()); P.objs.push(c); vis(c); }
            select([nz.id]); }
          commit(before); close(); note('Template used. Everything stays editable.');
        }));
      });
    }
    ed.addZone = addZone; ed.saveTemplate = saveTemplate; ed.templateSheet = templateSheet; ed.addPoint = addPoint;

    // ---- Boss Creator: a guided sheet over the engine's boss (look, size, toughness, attack, movement, name)
    // Teaches fair fights: a warning before attacks (bosses glow before they shoot), rest time, and a weakness.
    function bossCreator() {
      let b = P.objs.find(o => o.t === 'enemy' && o.boss);
      const draft = b ? Object.assign({}, b, { g: null }) : { t: 'enemy', boss: true, type: 'robot', color: '#7a4dff', size: 3, hp: 15, speed: 3, shoots: true, name: 'Magma Mech', ry: 0 };
      const steps = [
        ['What does your boss look like?', () => cards([['robot', '🤖 Robot'], ['slime', '🟢 Slime'], ['drone', '🛸 Drone'], ['monster', '👾 Monster'], ['ghost', '👻 Ghost']], 'type').concat([swatches()])],
        ['How big is it?', () => cards([[2, '🐣 Big'], [3, '🦍 Huge'], [4, '🦖 Giant'], [5, '🏔️ Enormous']], 'size')],
        ['What makes it dangerous?', () => cards([[true, '🔫 It shoots at PIP (it glows first, so PIP can dodge)'], [false, '💨 It charges at PIP']], 'shoots')],
        ['How does it move?', () => cards([[null, '🛡️ Guards its spot'], ['x', '↔️ Paces side to side'], ['z', '↕️ Paces forward and back']], 'patrolAxis')],
        ['How tough is it?', () => cards([[8, '💥 8 hits: a quick fight'], [15, '⚔️ 15 hits: a real battle'], [25, '🔥 25 hits: epic!'], [40, '🌋 40 hits: legendary']], 'hp')],
        ['How fast is it?', () => cards([[2, '🐢 Slow and strong'], [3, '🚶 Steady'], [5, '🏃 Quick'], [7, '⚡ Lightning fast']], 'speed')],
        ['What\'s its name?', () => { const w = el('div', 'erow'); const i = el('input'); i.type = 'text'; i.maxLength = 30; i.value = draft.name || ''; i.addEventListener('input', () => { draft.name = i.value; }); w.appendChild(i); return [w]; }],
      ];
      if (draft.patrol) draft.patrolAxis = draft.patrol.axis; else if (!('patrolAxis' in draft)) draft.patrolAxis = null;
      let i = 0;
      function cards(list, key) { const box = el('div', 'eopts'); list.forEach(([v, n]) => { const bt = el('button', 'eopt' + (draft[key] === v ? ' on' : ''), `<span>${esc(n)}</span>`); bt.addEventListener('click', () => { draft[key] = v; box.querySelectorAll('.eopt').forEach(x => x.classList.toggle('on', x === bt)); }); box.appendChild(bt); }); return [box]; }
      function swatches() { const r = el('div', 'erow'); ['#7a4dff', '#ff4d4d', '#ff9f1c', '#47d16a', '#29d8ff', '#ff6fae', '#222233'].forEach(c => { const sw = el('button', 'swatch' + (draft.color === c ? ' on' : '')); sw.style.background = c; sw.addEventListener('click', () => { draft.color = c; r.querySelectorAll('.swatch').forEach(x => x.classList.toggle('on', x === sw)); }); r.appendChild(sw); }); return r; }
      const tipFor = () => draft.hp >= 25 && draft.speed >= 5 ? 'That\'s a tough one! Add a checkpoint before the fight so players can try again quickly.' : draft.shoots ? 'Good boss design: it glows before it shoots, so players know when to dodge. Give PIP somewhere to hide!' : 'A charging boss is easy to see coming. Make the arena big enough to dodge.';
      function show() {
        sheet(`<h3 class="disp">👹 Boss Creator · ${i + 1}/${steps.length}</h3><p>${esc(steps[i][0])}</p><div class="body"></div><div class="erow"><button class="eghost" data-back>${i ? '← Back' : 'Cancel'}</button><button class="ebig" data-next>${i === steps.length - 1 ? 'Make my boss!' : 'Next →'}</button></div>`, (bx, close) => {
          steps[i][1]().forEach(n => $('.body', bx).appendChild(n));
          $('[data-back]', bx).addEventListener('click', () => { close(); if (i) { i--; show(); } });
          $('[data-next]', bx).addEventListener('click', () => {
            if (i < steps.length - 1) { close(); i++; show(); return; }
            const nm = String(draft.name || '').trim() || 'Big Boss', c = window.GFForge ? GFForge.check(nm) : { ok: true };
            if (!c.ok) { note(c.say, 5000); return; }
            draft.name = nm.slice(0, 30); draft.patrol = draft.patrolAxis ? { axis: draft.patrolAxis, dist: 3, speed: 1 } : null; delete draft.patrolAxis;
            const before = snapState();
            if (b) { Object.assign(b, draft, { id: b.id, g: b.g }); vis(b); select([b.id]); }
            else { const at = dropPoint(); b = addObj(Object.assign({}, draft), at); }
            if (P.base.win !== 'boss') P.base.win = 'boss';
            commit(before); close(); buddyNote(draft.name + ' is ready! ' + tipFor(), 7000);
          });
        });
      }
      show();
    }
    // ---- Hero Creator: PIP's colour and how he moves (the jump check uses the same numbers as the game)
    function heroCreator() {
      const pl = P.base.player = Object.assign({ speed: 6, jump: 6, gravity: 5, hp: 5, color: '#ff5a36' }, P.base.player || {});
      sheet(`<h3 class="disp">🦸 Hero Creator</h3><p>Change how your hero looks and moves. The jump colours update to match.</p><div class="erow sw"></div><div class="emore"></div><button class="ebig" data-x>Done</button>`, (bx, close) => {
        ['#ff5a36', '#2f6bff', '#47d16a', '#ffd23f', '#c58cff', '#ff6fae', '#29d8ff', '#f4f1e8'].forEach(c => { const sw = el('button', 'swatch' + (pl.color === c ? ' on' : '')); sw.style.background = c; sw.addEventListener('click', () => { const before = snapState(); pl.color = c; commit(before); bx.querySelectorAll('.swatch').forEach(x => x.classList.toggle('on', x === sw)); }); $('.sw', bx).appendChild(sw); });
        const m = $('.emore', bx);
        m.appendChild(slider('Run speed', pl.speed, 1, 10, 1, v => { pl.speed = v; }));
        m.appendChild(slider('Jump power', pl.jump, 1, 10, 1, v => { pl.jump = v; }));
        m.appendChild(slider('Hearts', pl.hp, 3, 10, 1, v => { pl.hp = v; }));
        const ph = el('p', 'elbl'); const paint = () => { const k = window.Engine && Engine.physics ? Engine.physics({ player: pl }) : null; ph.textContent = k ? `Jumps ${k.jumpH.toFixed(1)} m high, runs ${k.run.toFixed(1)} m/s.` : ''; };
        paint(); m.addEventListener('input', paint); m.appendChild(ph);
        $('[data-x]', bx).addEventListener('click', () => { close(); runCheck(); });
      });
    }
    ed.bossCreator = bossCreator; ed.heroCreator = heroCreator;
    // ---- play: save, then run the real game
    async function play() {
      const ok = await save(); if (!ok) return;
      opts.play(toSpec(P), plain());
    }
    ed.play = play;
    async function tryHere(o) {
      const r = ed.res; if (!r) return; const tb = aabb(o); let bs = null, bg = 1e9;
      const me = r.surf.find(sf => sf.o.id === o.id), mo = me && r.order.has(me) ? r.order.get(me) : Infinity;
      for (const [sf] of r.best) { if (sf.o.id === o.id || (r.order.get(sf) ?? 0) >= mo) continue; const g = gapXZ(sf.b, tb) + Math.max(0, tb[4] - sf.top) * 0.6; if (g < bg) { bg = g; bs = sf; } }
      if (!bs) { buddyNote('First give PIP a way to get near here.', 5000); return; }
      const ok = await save(); if (!ok) return;
      // start a short run-up back from the edge PIP jumps off (inside that surface), facing the jump
      const spec = toSpec(P), ex = Math.max(bs.b[0] + 0.5, Math.min(bs.b[3] - 0.5, (tb[0] + tb[3]) / 2)), ez = Math.max(bs.b[2] + 0.5, Math.min(bs.b[5] - 0.5, (tb[2] + tb[5]) / 2));
      const mx = (bs.b[0] + bs.b[3]) / 2, mz = (bs.b[2] + bs.b[5]) / 2, dl = Math.hypot(mx - ex, mz - ez) || 1, run = Math.min(2.5, dl), cx = ex + (mx - ex) / dl * run, cz = ez + (mz - ez) / dl * run;
      spec.start = [r2(cx), r2(bs.top), r2(cz), bs.o.t === 'spawn' ? 0 : 1];
      opts.play(spec, plain(), { partial: true });
    }
    ed.tryHere = tryHere;

    root.addEventListener('click', e => {
      const b = e.target.closest('[data-a],[data-m]'); if (!b || !root.contains(b)) return;
      const a = b.dataset.a, m = b.dataset.m;
      if (a === 'done') ed.close();
      else if (a === 'undo') doUndo(); else if (a === 'redo') doRedo();
      else if (a === 'menu') menuSheet(); else if (a === 'hint') hint(); else if (a === 'issues') focusProblem(); else if (a === 'rename') renameSheet();
      else if (a === 'play' || m === 'play') play();
      else if (m === 'create') createSheet();
      else if (m === 'build') { select([]); }
    });
    window.addEventListener('resize', resize);
    const ro = window.ResizeObserver ? new ResizeObserver(resize) : null; if (ro) ro.observe(stage);
    ed.close = async () => { await save(); const p = plain(); ed.destroy(); opts.close && opts.close(p); };
    ed.destroy = () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); if (ro) ro.disconnect(); clearTimeout(saveT); try { if (tc) tc.dispose(); renderer.dispose(); renderer.forceContextLoss && renderer.forceContextLoss(); } catch (e) {} root.remove(); if (E === ed) E = null; };
    ed.full = (() => { try { return localStorage.getItem('gf-ed-full') === '1' && (!window.GFForge || GFForge.allowed('advanced')); } catch (e) { return false; } })();
    ed.snap = true; ed.multi = false;
    ed.objs = () => P.objs; ed.toSpec = () => toSpec(P); ed.check = () => check(P); ed.selected = selected; ed.setMode = m => { mode = m; attach(); renderPanel(); }; ed.tc = () => tc;
    ed.applyFix = applyFix; ed.showFix = showFix; ed.fixFor = fixFor;
    ed.snapshot = (type, q) => { renderer.render(scene, cam); return canvas.toDataURL(type || 'image/jpeg', q || 0.82); };
    ed.world = world; ed.catalog = () => cat; ed.mine = () => mine; ed.byId = byId; ed.nameOf = nameOf; ed.anim = anim; ed.models = models;
    ed.ready = (async () => {
      resize(); placeCam(); loop();
      for (const o of P.objs) vis(o);
      runCheck(); savedLabel(P.id ? 'Saved ✓' : 'Not saved yet');
      savedHash = P.id ? specHash(plain().objs) : null;
      await refreshVersions(); runCheck();
      try { await loadLibs(); initTC(); } catch (e) { note('Some editing tools could not load. Check the internet.', 5000); }
      await loadLib();
      if (!P.id) save();
      return ed;
    })();
  }

  async function snapThumb(buf) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 160;
    let r = null;
    try {
      await loadLibs(); r = new T.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, preserveDrawingBuffer: true }); if (r.outputEncoding !== undefined) r.outputEncoding = T.sRGBEncoding;
      const g = await new Promise((ok, no) => new T.GLTFLoader().parse(buf.slice(0), '', ok, no));
      const sc = new T.Scene(); sc.add(new T.HemisphereLight(0xfff4e8, 0x40304a, 1.15)); const d = new T.DirectionalLight(0xffffff, 0.9); d.position.set(3, 6, 4); sc.add(d); sc.add(g.scene);
      const b = new T.Box3().setFromObject(g.scene), m = b.getCenter(new T.Vector3()), rr = Math.max(0.01, b.getSize(new T.Vector3()).length() / 2), c = new T.PerspectiveCamera(30, 1, rr / 50, rr * 10), dist = rr / Math.sin(0.26) * 1.05;
      c.position.set(m.x + dist * 0.62, m.y + dist * 0.5, m.z + dist * 0.6); c.lookAt(m); r.render(sc, c);
      return cv.toDataURL('image/png');
    } catch (e) { return null; } finally { if (r) { r.dispose(); r.forceContextLoss && r.forceContextLoss(); } }
  }

  // ---------------------------------------------------------------- .glb checks (budgets for phones)
  function glbInfo(buf) {
    try {
      const dv = new DataView(buf); if (dv.getUint32(0, true) !== 0x46546c67) return { ok: false };
      const n = dv.getUint32(12, true), j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, n)));
      let tris = 0; for (const m of j.meshes || []) for (const p of m.primitives || []) { const a = p.indices != null ? j.accessors[p.indices] : j.accessors[p.attributes.POSITION]; tris += Math.floor((a && a.count || 0) / 3); }
      let tex = 0; const binOff = 20 + n + 8;
      for (const im of j.images || []) { if (im.bufferView == null) continue; const bv = j.bufferViews[im.bufferView], o = binOff + (bv.byteOffset || 0); const b = new Uint8Array(buf, o, Math.min(32, bv.byteLength)); if (b[0] === 0x89 && b[1] === 0x50) { const d = new DataView(buf, o + 16, 8); tex = Math.max(tex, d.getUint32(0), d.getUint32(4)); } else if (b[0] === 0xff && b[1] === 0xd8) { tex = Math.max(tex, 1); } }
      return { ok: true, tris, tex, skins: (j.skins || []).length, anims: (j.animations || []).length, meshes: (j.meshes || []).length };
    } catch (e) { return { ok: false }; }
  }
  function budget(info, bytes) {
    const w = [];
    if (bytes > 2 * 1024 * 1024) w.push('bigger than 2 MB (' + (bytes / 1048576).toFixed(1) + ' MB): try Decimate in Blender');
    if (info.tex > 1024) w.push('textures over 1024×1024 (' + info.tex + '): shrink them');
    if (info.tris > 20000) w.push(info.tris + ' triangles (aim for under 20,000)');
    return w;
  }

  window.GFEditor = { open, fromSpec, toSpec, check, aabb, specHash, playSig, refreshVersions, reachDist, glbInfo, budget, snapThumb, loadLibs, current: () => E, BEH };
})();
