// A tiny top-down stealth game shared by the Code Red and Stealth Rogue demos.
// Stealth({ canvas, theme, joystick, radar, intel }) — WASD or arrows; on touch, a joystick.
function Stealth(o){
  const cv = o.canvas, ctx = cv.getContext('2d'), T = o.theme;
  const MAP = [
    '####################',
    '#P....#......#.....#',
    '#.....#..I...#..I..#',
    '#..##.#......#.....#',
    '#..#..####.###..####',
    '#..#...............#',
    '#......##..I..##...#',
    '####...#.......#...#',
    '#......#.......#...#',
    '#..I...####.####...#',
    '#..................#',
    '#.###..........###.#',
    '#...#....##....#..E#',
    '####################'];
  const W = MAP[0].length, H = MAP.length, wall = (x, y) => { const r = MAP[Math.floor(y)]; return !r || r[Math.floor(x)] === '#' || r[Math.floor(x)] === undefined; };
  const GUARDS = [[[9, 5.5], [17, 5.5]], [[2.5, 10.5], [12, 10.5]], [[10.5, 1.5], [10.5, 3.5]], [[17.5, 7.5], [17.5, 10.5]]];
  let P, G, intel, got, state, msg, upg = { speed: 0, quiet: 0 }, level = 1, keys = {}, joy = { x: 0, y: 0 }, last = 0;
  function reset(full){
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (MAP[y][x] === 'P') P = { x: x + .5, y: y + .5, a: 0 };
    intel = []; if (o.intel) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (MAP[y][x] === 'I') intel.push({ x: x + .5, y: y + .5, got: false });
    G = GUARDS.slice(0, 2 + Math.min(2, level)).map(([a, b]) => ({ a, b, t: Math.random(), dir: 1, x: a[0], y: a[1], ang: 0, alert: 0 }));
    got = 0; state = 'play'; msg = o.intel ? 'Grab the intel, then reach extraction.' : 'Reach the extraction zone. Stay out of the light.';
    if (full){ upg = { speed: 0, quiet: 0 }; level = 1; }
  }
  function sees(g){
    const dx = P.x - g.x, dy = P.y - g.y, d = Math.hypot(dx, dy), range = 4.2 - upg.quiet * .5;
    if (d > range) return false;
    let da = Math.atan2(dy, dx) - g.ang; da = Math.atan2(Math.sin(da), Math.cos(da));
    if (Math.abs(da) > .55) return false;
    for (let s = .2; s < d; s += .2) if (wall(g.x + dx / d * s, g.y + dy / d * s)) return false;
    return true;
  }
  function step(dt){
    if (state !== 'play') return;
    let mx = (keys.ArrowRight || keys.d ? 1 : 0) - (keys.ArrowLeft || keys.a ? 1 : 0) + joy.x, my = (keys.ArrowDown || keys.s ? 1 : 0) - (keys.ArrowUp || keys.w ? 1 : 0) + joy.y;
    const m = Math.hypot(mx, my); if (m > 1){ mx /= m; my /= m; }
    const sp = (2.6 + upg.speed * .5) * dt;
    if (m > .05){ const nx = P.x + mx * sp, ny = P.y + my * sp; if (!wall(nx + Math.sign(mx) * .25, P.y)) P.x = nx; if (!wall(P.x, ny + Math.sign(my) * .25)) P.y = ny; P.a = Math.atan2(my, mx); }
    for (const g of G){
      g.t += dt * .16 * g.dir; if (g.t > 1 || g.t < 0){ g.dir *= -1; g.t = Math.max(0, Math.min(1, g.t)); }
      const nx = g.a[0] + (g.b[0] - g.a[0]) * g.t, ny = g.a[1] + (g.b[1] - g.a[1]) * g.t;
      if (Math.hypot(nx - g.x, ny - g.y) > .001) g.ang = Math.atan2(ny - g.y, nx - g.x);
      g.x = nx; g.y = ny;
      if (sees(g)){ g.alert += dt; if (g.alert > .45){ state = 'caught'; msg = 'Spotted! Tap or press Space to try again.'; } } else g.alert = Math.max(0, g.alert - dt);
    }
    for (const it of intel) if (!it.got && Math.hypot(it.x - P.x, it.y - P.y) < .5){ it.got = true; got++; msg = `Intel ${got} of ${intel.length}.` + (got === intel.length ? ' Now get to extraction.' : ''); }
    if (MAP[Math.floor(P.y)][Math.floor(P.x)] === 'E'){
      if (o.intel && got < intel.length) msg = 'Extraction won’t take you without all the intel.';
      else { state = 'won'; msg = o.intel ? 'Extracted! Pick an upgrade for the next run.' : 'Extracted! Space for a harder level.'; if (o.onWin) o.onWin(); }
    }
  }
  function draw(){
    const s = Math.min(cv.width / W, cv.height / H), ox = (cv.width - W * s) / 2, oy = (cv.height - H * s) / 2;
    ctx.fillStyle = T.bg; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.save(); ctx.translate(ox, oy); ctx.scale(s, s);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++){ const c = MAP[y][x]; ctx.fillStyle = c === '#' ? T.wall : c === 'E' ? T.exit : T.floor; ctx.fillRect(x, y, 1.02, 1.02); }
    for (const g of G){
      ctx.fillStyle = g.alert > 0 ? T.alert : T.cone; ctx.beginPath(); ctx.moveTo(g.x, g.y); ctx.arc(g.x, g.y, 4.2 - upg.quiet * .5, g.ang - .55, g.ang + .55); ctx.closePath(); ctx.fill();
    }
    for (const it of intel) if (!it.got){ ctx.fillStyle = T.intel; ctx.fillRect(it.x - .22, it.y - .22, .44, .44); }
    for (const g of G){ ctx.fillStyle = T.guard; ctx.beginPath(); ctx.arc(g.x, g.y, .32, 0, 7); ctx.fill(); }
    ctx.fillStyle = T.player; ctx.beginPath(); ctx.arc(P.x, P.y, .3, 0, 7); ctx.fill();
    ctx.strokeStyle = T.player; ctx.lineWidth = .08; ctx.beginPath(); ctx.moveTo(P.x, P.y); ctx.lineTo(P.x + Math.cos(P.a) * .5, P.y + Math.sin(P.a) * .5); ctx.stroke();
    ctx.restore();
    if (o.radar){ // the sentry radar, top right
      const R = Math.min(cv.width, cv.height) * .13, cx = cv.width - R - 10, cy = R + 10;
      ctx.fillStyle = 'rgba(0,30,10,.75)'; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill(); ctx.strokeStyle = '#3fbf5f'; ctx.lineWidth = 1.5; ctx.stroke();
      const sw = (performance.now() / 900) % (Math.PI * 2); ctx.strokeStyle = 'rgba(63,191,95,.6)'; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(sw) * R, cy + Math.sin(sw) * R); ctx.stroke();
      for (const g of G){ const dx = (g.x - P.x) / 8, dy = (g.y - P.y) / 8; if (Math.hypot(dx, dy) < 1){ ctx.fillStyle = g.alert ? '#ff4d4d' : '#ffd84a'; ctx.beginPath(); ctx.arc(cx + dx * R, cy + dy * R, 3, 0, 7); ctx.fill(); } }
      ctx.fillStyle = '#3fbf5f'; ctx.beginPath(); ctx.arc(cx, cy, 2.5, 0, 7); ctx.fill();
    }
    if (o.onMsg) o.onMsg(msg, state, level, got, intel.length);
  }
  function loop(t){ const dt = Math.min(.05, (t - last) / 1000 || 0); last = t; step(dt); draw(); requestAnimationFrame(loop); }
  function size(){ const r = cv.getBoundingClientRect(); cv.width = r.width * devicePixelRatio; cv.height = r.height * devicePixelRatio; }
  addEventListener('resize', size); size();
  addEventListener('keydown', (e) => { keys[e.key.length === 1 ? e.key.toLowerCase() : e.key] = true; if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); if (e.key === ' ' && state !== 'play') again(); });
  addEventListener('keyup', (e) => { keys[e.key.length === 1 ? e.key.toLowerCase() : e.key] = false; });
  function again(){ if (state === 'won' && !o.intel) level++; reset(false); }
  cv.addEventListener('pointerdown', () => { if (state === 'caught' || (state === 'won' && !o.intel)) again(); });
  if (o.joystick){
    const base = o.joystick, knob = base.firstElementChild; let id = null;
    base.addEventListener('pointerdown', (e) => { id = e.pointerId; base.setPointerCapture(id); mv(e); });
    base.addEventListener('pointermove', (e) => { if (e.pointerId === id) mv(e); });
    const end = () => { id = null; joy = { x: 0, y: 0 }; knob.style.transform = ''; };
    base.addEventListener('pointerup', end); base.addEventListener('pointercancel', end);
    function mv(e){ const r = base.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R; const m = Math.hypot(x, y); if (m > 1){ x /= m; y /= m; } joy = { x, y }; knob.style.transform = `translate(${x * R * .6}px,${y * R * .6}px)`; }
  }
  reset(true); requestAnimationFrame(loop);
  return { again, upgrade(k){ upg[k]++; level++; reset(false); }, get upg(){ return upg; } };
}
