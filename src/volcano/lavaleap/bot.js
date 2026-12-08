// Course bot for GameForge: drives the real engine through test hooks at a fixed 1/60 s step.
// Regions: {kind:'box', i} (live platform solid) or {kind:'poly', pts:[[x,z]...], y} (rock top, world coords).
// A jump is run along the closest pair of points between A and B (where a player would line up), with the
// take-off `before` metres before A's edge (negative: past the edge, on coyote time). Blocked by a lip: jump.
(function () {
  const G = () => gfTest.game(), D = (...a) => G().debug(...a);
  const segP = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz; let t = l ? ((px - ax) * dx + (pz - az) * dz) / l : 0; t = Math.max(0, Math.min(1, t)); const qx = ax + dx * t, qz = az + dz * t; return [Math.hypot(px - qx, pz - qz), qx, qz]; };
  function inPoly(px, pz, P) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, zi] = P[i], [xj, zj] = P[j]; if ((zi > pz) !== (zj > pz) && px < (xj - xi) * (pz - zi) / (zj - zi) + xi) c = !c; } return c; }
  function region(r) {
    if (r.kind === 'box') { const s = D('solid', r.i); return { y: s.y, pts: [[s.minX, s.minZ], [s.maxX, s.minZ], [s.maxX, s.maxZ], [s.minX, s.maxZ]] }; }
    return { y: r.y, pts: r.pts };
  }
  function near(px, pz, R) {
    if (inPoly(px, pz, R.pts)) return [0, px, pz];
    let best = [1e9, 0, 0]; for (let i = 0; i < R.pts.length; i++) { const a = R.pts[i], b = R.pts[(i + 1) % R.pts.length]; const d = segP(px, pz, a[0], a[1], b[0], b[1]); if (d[0] < best[0]) best = d; } return best;
  }
  function closest(A, B) {   // [gap, pa, pb]
    let best = [1e9, null, null];
    const edge = (P, i) => [P[i], P[(i + 1) % P.length]];
    for (const [S, T, sw] of [[A, B, 0], [B, A, 1]]) for (const p of S.pts) { const [d, qx, qz] = near(p[0], p[1], T); if (d < best[0]) best = sw ? [d, [qx, qz], p] : [d, p, [qx, qz]]; }
    // edge midpoints too (parallel edges)
    for (const [S, T, sw] of [[A, B, 0], [B, A, 1]]) for (let i = 0; i < S.pts.length; i++) { const [a, b] = edge(S.pts, i); for (const f of [0.25, 0.5, 0.75]) { const p = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; const [d, qx, qz] = near(p[0], p[1], T); if (d < best[0] - 1e-6) best = sw ? [d, [qx, qz], p] : [d, p, [qx, qz]]; } }
    return best;
  }
  function centre(R) { let x = 0, z = 0; for (const p of R.pts) { x += p[0]; z += p[1]; } return [x / R.pts.length, z / R.pts.length]; }
  function inside(R, p, k) { const c = centre(R); return [p[0] + (c[0] - p[0]) * k, p[1] + (c[1] - p[1]) * k]; }
  const onRegion = (st, R) => st.g != null && near(st.p[0], st.p[2], R)[0] < 0.45 && Math.abs(st.p[1] - R.y) < 0.35;
  const aim = (x, z) => { const st = D('pl'); D('aim', Math.atan2(-(x - st.p[0]), -(z - st.p[2])), 0.3); };
  function walkTo(x, z, maxF) { D('keys', { w: true }); for (let k = 0; k < maxF; k++) { const st = D('pl'); if (Math.hypot(x - st.p[0], z - st.p[2]) < 0.25) break; aim(x, z); D('sim', 1); } D('keys', { w: false }); D('sim', 8); }
  // stand on A at the run-up point for the jump to B (runup m back from A's closest point, kept inside A)
  window.botRunup = function (A, B, runup = 1.6, tp = false) {
    const RA = region(A), RB = region(B); const [, pa, pb] = closest(RA, RB);
    const dx = pb[0] - pa[0], dz = pb[1] - pa[1], l = Math.hypot(dx, dz) || 1; let q = A.runup ? A.runup.slice() : [pa[0] - dx / l * runup, pa[1] - dz / l * runup];
    for (let k = 0; k < 12 && !inPoly(q[0], q[1], RA.pts); k++) q = inside(RA, q, 0.25);
    if (tp) { D('tp', q[0], RA.y + 0.05, q[1]); D('sim', 20); } else walkTo(q[0], q[1], 360);
    return D('pl');
  };
  window.botLeg = function (A, B, opt = {}) {
    const before = opt.before == null ? 0.4 : opt.before, maxT = opt.maxT || 8, bounce = !!opt.bounce, log = [];
    let t = 0; const hp0 = D('pl').hp, p0 = D('pl').p;
    if (opt.mover) {  // wait until the gap is near its smallest
      let best = 1e9, k = 0; for (; k < 480; k++) { const g = closest(region(A), region(B))[0]; best = Math.min(best, g); if (k > 60 && g <= best + 0.2) break; D('sim', 1); } t += k / 60;
    }
    let [gap0, pa, pb] = closest(region(A), region(B));
    let jumped = !!opt.walk, slow = 0, air = 0; if (opt.autoDbl && gap0 > 4.6) opt.dbl = true;
    D('keys', { w: true });
    for (let k = 0; k < maxT * 60; k++) {
      const RA = region(A), RB = region(B); [, pa, pb] = closest(RA, RB);
      const st = D('pl');
      if (st.hp < hp0 || st.p[1] < -3.2 || (k > 5 && Math.hypot(st.p[0] - p0[0], st.p[2] - p0[2]) > 25)) { D('keys', { w: false }); return { ok: false, why: 'fell', gap: gap0, at: st.p, log }; }
      const [d] = near(st.p[0], st.p[2], RB);
      if (bounce && jumped && ((d < 0.45 && Math.abs(st.p[1] - RB.y) < 0.5) || (d < 2.5 && st.p[1] > RB.y + 1.5 && st.v[1] > 6))) { D('keys', { w: false }); return { ok: true, t: t + k / 60, gap: gap0, bounced: true }; }
      if (onRegion(st, RB) && jumped) {
        if (!opt.quick) { const c = inside(RB, [st.p[0], st.p[2]], 0.35); walkTo(c[0], c[1], 40); } let s3 = D('pl');
        for (let j = 0; j < 4 && !onRegion(s3, region(B)); j++) { D('sim', 10); s3 = D('pl'); }
        return { ok: onRegion(s3, region(B)), t: t + k / 60, gap: gap0, at: s3.p.map(v => +v.toFixed(2)), g: s3.g, log };
      }
      const ux = pb[0] - pa[0], uz = pb[1] - pa[1], ul = Math.hypot(ux, uz) || 1;
      // before take-off run at B's closest point; in the air, at a point 1 m inside B
      if (!jumped) aim(pb[0], pb[1]); else { const c = inside(RB, pb, 0.3); aim(c[0], c[1]); }
      const s = ((st.p[0] - pa[0]) * ux + (st.p[2] - pa[1]) * uz) / ul;   // signed distance past A's edge along the jump
      const sp = Math.hypot(st.v[0], st.v[2]); slow = st.g != null && sp < 1 ? slow + 1 : 0;
      air = st.g != null ? 0 : air + 1;   // frames since last grounded: the engine's coyote time is 0.12 s (7 frames)
      if (!jumped && air <= 6 && (s >= -before || slow > 8)) { D('keys', { ' ': true }); jumped = true; log.push({ jump: st.p.map(v => +v.toFixed(2)), s: +s.toFixed(2), blocked: slow > 8 }); }
      if (jumped && opt.dbl && !opt._dj && st.g == null && st.v[1] <= 0.5) { D('keys', { ' ': true }); opt._dj = true; log.push({ dj: st.p.map(v => +v.toFixed(2)) }); }
      D('sim', 1); if (jumped) D('keys', { ' ': false });
    }
    D('keys', { w: false });
    return { ok: false, why: 'timeout', gap: gap0, at: D('pl').p, log };
  };
})();
