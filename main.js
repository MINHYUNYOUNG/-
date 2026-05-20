const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;

const W = canvas.width;
const H = canvas.height;
const TILE = 32;
const MAP_W = 48;
const MAP_H = 32;
const VIEW_W = W;
const VIEW_H = H;

const keys = new Set();
const mouse = { x: W / 2, y: H / 2, down: false };

const COLORS = {
  void: '#17131f', floor: '#665f68', floor2: '#746d75', wall: '#373044', wallTop: '#50455f', gold: '#f5c542',
  red: '#b83232', green: '#49a35b', blue: '#55b4cf', paper: '#f5d79a', ink: '#191421', purple: '#2b2038'
};

let state;
let last = 0;
let shootCooldown = 0;

function rnd(min, max) { return Math.random() * (max - min) + min; }
function irnd(min, max) { return Math.floor(rnd(min, max + 1)); }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function tileAt(x, y) { return state.map[Math.floor(y / TILE)]?.[Math.floor(x / TILE)] ?? 1; }
function solidAt(x, y) { return tileAt(x, y) === 1; }

function newGame() {
  state = {
    mode: 'title', floor: 1, score: 0, coins: 0, time: 0, map: [], rooms: [], bullets: [], enemies: [], drops: [], particles: [],
    player: { x: 0, y: 0, r: 12, hp: 100, maxHp: 100, speed: 185, dmg: 20, bulletSpeed: 440, aimX: 1, aimY: 0, inv: 0, boost: 0, power: 0 },
    objective: 'Defeat the rats, collect coins, find the stairs.'
  };
  buildFloor();
}

function buildFloor() {
  const map = Array.from({ length: MAP_H }, () => Array(MAP_W).fill(1));
  const rooms = [];
  const count = 7 + state.floor;

  for (let tries = 0; tries < 400 && rooms.length < count; tries++) {
    const rw = irnd(6, 10), rh = irnd(5, 8);
    const rx = irnd(2, MAP_W - rw - 3), ry = irnd(3, MAP_H - rh - 3);
    const room = { x: rx, y: ry, w: rw, h: rh, cleared: false, spawned: false };
    const overlaps = rooms.some(r => rx < r.x + r.w + 2 && rx + rw + 2 > r.x && ry < r.y + r.h + 2 && ry + rh + 2 > r.y);
    if (!overlaps) {
      rooms.push(room);
      for (let y = ry; y < ry + rh; y++) for (let x = rx; x < rx + rw; x++) map[y][x] = 0;
    }
  }

  rooms.sort((a, b) => a.x - b.x);
  for (let i = 1; i < rooms.length; i++) connectRooms(map, rooms[i - 1], rooms[i]);

  state.map = map;
  state.rooms = rooms;
  state.bullets = [];
  state.enemies = [];
  state.drops = [];
  state.particles = [];

  const start = rooms[0];
  state.player.x = (start.x + start.w / 2) * TILE;
  state.player.y = (start.y + start.h / 2) * TILE;
  const end = rooms[rooms.length - 1];
  state.exit = { x: (end.x + end.w / 2) * TILE, y: (end.y + end.h / 2) * TILE, r: 18, open: false };
}

function connectRooms(map, a, b) {
  let ax = Math.floor(a.x + a.w / 2), ay = Math.floor(a.y + a.h / 2);
  let bx = Math.floor(b.x + b.w / 2), by = Math.floor(b.y + b.h / 2);
  while (ax !== bx) { map[ay][ax] = 0; ax += Math.sign(bx - ax); }
  while (ay !== by) { map[ay][ax] = 0; ay += Math.sign(by - ay); }
  map[by][bx] = 0;
}

function currentRoom() {
  const tx = Math.floor(state.player.x / TILE), ty = Math.floor(state.player.y / TILE);
  return state.rooms.find(r => tx >= r.x && tx < r.x + r.w && ty >= r.y && ty < r.y + r.h);
}

function spawnRoom(room) {
  if (!room || room.spawned) return;
  room.spawned = true;
  const n = irnd(2 + state.floor, 4 + state.floor * 2);
  for (let i = 0; i < n; i++) {
    state.enemies.push({
      x: (room.x + rnd(1, room.w - 1)) * TILE,
      y: (room.y + rnd(1, room.h - 1)) * TILE,
      r: 11,
      hp: 25 + state.floor * 8,
      speed: rnd(65, 105) + state.floor * 6,
      bite: 12,
      wobble: rnd(0, Math.PI * 2)
    });
  }
}

function update(dt) {
  if (state.mode !== 'play') return;
  state.time += dt;
  shootCooldown -= dt;
  state.player.inv -= dt;
  state.player.boost -= dt;
  state.player.power -= dt;

  const p = state.player;
  let mx = 0, my = 0;
  if (keys.has('w') || keys.has('arrowup')) my--;
  if (keys.has('s') || keys.has('arrowdown')) my++;
  if (keys.has('a') || keys.has('arrowleft')) mx--;
  if (keys.has('d') || keys.has('arrowright')) mx++;
  const mag = Math.hypot(mx, my) || 1;
  const sp = p.speed * (p.boost > 0 ? 1.45 : 1);
  moveActor(p, (mx / mag) * sp * dt, (my / mag) * sp * dt);

  keyboardAim();
  if (mouse.down || keys.has(' ') || keys.has('enter')) shoot();

  spawnRoom(currentRoom());
  updateBullets(dt);
  updateEnemies(dt);
  updateDrops(dt);
  updateParticles(dt);
  checkFloorClear();

  if (state.exit.open && dist(p, state.exit) < 32) {
    state.floor++;
    state.score += 500;
    p.hp = Math.min(p.maxHp, p.hp + 25);
    buildFloor();
  }

  if (p.hp <= 0) state.mode = 'gameover';
}

function moveActor(a, dx, dy) {
  const nx = a.x + dx;
  if (!solidAt(nx - a.r, a.y) && !solidAt(nx + a.r, a.y)) a.x = nx;
  const ny = a.y + dy;
  if (!solidAt(a.x, ny - a.r) && !solidAt(a.x, ny + a.r)) a.y = ny;
}

function keyboardAim() {
  let ax = 0, ay = 0;
  if (keys.has('i')) ay--;
  if (keys.has('k')) ay++;
  if (keys.has('j')) ax--;
  if (keys.has('l')) ax++;
  if (ax || ay) {
    const m = Math.hypot(ax, ay);
    state.player.aimX = ax / m;
    state.player.aimY = ay / m;
  }
}

function shoot() {
  if (shootCooldown > 0) return;
  shootCooldown = state.player.power > 0 ? 0.12 : 0.2;
  const p = state.player;
  const rect = canvas.getBoundingClientRect();
  let ax = p.aimX, ay = p.aimY;
  if (mouse.active) {
    const wx = mouse.x + camera().x, wy = mouse.y + camera().y;
    const m = Math.hypot(wx - p.x, wy - p.y) || 1;
    ax = (wx - p.x) / m; ay = (wy - p.y) / m;
    p.aimX = ax; p.aimY = ay;
  }
  state.bullets.push({ x: p.x + ax * 16, y: p.y + ay * 16, vx: ax * p.bulletSpeed, vy: ay * p.bulletSpeed, life: 0.8, r: 5, dmg: p.dmg * (p.power > 0 ? 1.8 : 1) });
  for (let i = 0; i < 5; i++) particle(p.x + ax * 17, p.y + ay * 17, COLORS.gold);
}

function updateBullets(dt) {
  for (const b of state.bullets) {
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    if (solidAt(b.x, b.y)) b.life = 0;
    for (const e of state.enemies) {
      if (e.hp > 0 && Math.hypot(e.x - b.x, e.y - b.y) < e.r + b.r) {
        e.hp -= b.dmg; b.life = 0;
        for (let i = 0; i < 8; i++) particle(e.x, e.y, COLORS.red);
      }
    }
  }
  state.bullets = state.bullets.filter(b => b.life > 0);
}

function updateEnemies(dt) {
  const p = state.player;
  for (const e of state.enemies) {
    e.wobble += dt * 6;
    const m = Math.hypot(p.x - e.x, p.y - e.y) || 1;
    const dx = (p.x - e.x) / m + Math.sin(e.wobble) * 0.12;
    const dy = (p.y - e.y) / m + Math.cos(e.wobble) * 0.12;
    moveActor(e, dx * e.speed * dt, dy * e.speed * dt);
    if (Math.hypot(p.x - e.x, p.y - e.y) < p.r + e.r && p.inv <= 0) {
      p.hp -= e.bite; p.inv = 0.7;
      for (let i = 0; i < 12; i++) particle(p.x, p.y, COLORS.red);
    }
  }
  const dead = state.enemies.filter(e => e.hp <= 0);
  for (const e of dead) {
    state.score += 75;
    if (Math.random() < 0.75) drop(e.x, e.y);
  }
  state.enemies = state.enemies.filter(e => e.hp > 0);
}

function drop(x, y) {
  const roll = Math.random();
  const type = roll < 0.42 ? 'coin' : roll < 0.62 ? 'potion' : roll < 0.82 ? 'speed' : 'power';
  state.drops.push({ x, y, type, r: 10, t: 0 });
}

function updateDrops(dt) {
  const p = state.player;
  for (const d of state.drops) {
    d.t += dt;
    if (dist(p, d) < p.r + d.r) {
      d.pick = true;
      if (d.type === 'coin') { state.coins++; state.score += 25; }
      if (d.type === 'potion') p.hp = Math.min(p.maxHp, p.hp + 25);
      if (d.type === 'speed') p.boost = 7;
      if (d.type === 'power') p.power = 8;
      for (let i = 0; i < 10; i++) particle(d.x, d.y, COLORS.gold);
    }
  }
  state.drops = state.drops.filter(d => !d.pick);
}

function checkFloorClear() {
  const activeRoom = currentRoom();
  for (const r of state.rooms) {
    const hasEnemy = state.enemies.some(e => Math.floor(e.x / TILE) >= r.x && Math.floor(e.x / TILE) < r.x + r.w && Math.floor(e.y / TILE) >= r.y && Math.floor(e.y / TILE) < r.y + r.h);
    if (r.spawned && !hasEnemy) r.cleared = true;
  }
  state.exit.open = state.rooms.every(r => !r.spawned || r.cleared) && state.rooms.filter(r => r.spawned).length > 1;
}

function particle(x, y, color) {
  state.particles.push({ x, y, vx: rnd(-90, 90), vy: rnd(-90, 90), life: rnd(.18, .45), color });
}
function updateParticles(dt) {
  for (const p of state.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
  state.particles = state.particles.filter(p => p.life > 0);
}

function camera() {
  return { x: clamp(state.player.x - VIEW_W / 2, 0, MAP_W * TILE - VIEW_W), y: clamp(state.player.y - VIEW_H / 2, 0, MAP_H * TILE - VIEW_H) };
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  if (state.mode === 'title') { drawTitle(); return; }
  const cam = camera();
  drawMap(cam);
  drawExit(cam);
  for (const d of state.drops) drawDrop(d, cam);
  for (const b of state.bullets) drawBullet(b, cam);
  for (const e of state.enemies) drawRat(e, cam);
  drawPlayer(state.player, cam);
  for (const p of state.particles) { ctx.fillStyle = p.color; px(p.x - cam.x, p.y - cam.y, 4, 4); }
  drawHUD();
  if (state.mode === 'gameover') drawGameOver();
}

function drawMap(cam) {
  ctx.fillStyle = COLORS.void; ctx.fillRect(0, 0, W, H);
  const sx = Math.floor(cam.x / TILE), sy = Math.floor(cam.y / TILE);
  const ex = sx + Math.ceil(W / TILE) + 1, ey = sy + Math.ceil(H / TILE) + 1;
  for (let y = sy; y < ey; y++) for (let x = sx; x < ex; x++) {
    const t = state.map[y]?.[x] ?? 1;
    const px0 = x * TILE - cam.x, py0 = y * TILE - cam.y;
    if (t === 0) {
      ctx.fillStyle = (x + y) % 2 ? COLORS.floor : COLORS.floor2; px(px0, py0, TILE, TILE);
      ctx.fillStyle = 'rgba(30,24,40,.23)'; px(px0 + 3, py0 + 18, 12, 2); px(px0 + 18, py0 + 7, 10, 2);
    } else {
      ctx.fillStyle = COLORS.wall; px(px0, py0, TILE, TILE);
      ctx.fillStyle = COLORS.wallTop; px(px0, py0, TILE, 9);
      ctx.fillStyle = '#221b30'; px(px0, py0 + 24, TILE, 8);
    }
  }
  drawProps(cam);
}

function drawProps(cam) {
  ctx.fillStyle = '#c17f42';
  for (let i = 0; i < state.rooms.length; i++) {
    const r = state.rooms[i];
    const x = (r.x + 1) * TILE - cam.x, y = (r.y + 1) * TILE - cam.y;
    if (i % 2 === 0) { px(x, y, 18, 18); ctx.fillStyle = '#6d3f28'; px(x + 3, y + 3, 12, 12); ctx.fillStyle = '#c17f42'; }
    if (i % 3 === 0) { ctx.fillStyle = '#3f7f5f'; px(x + 45, y + 10, 12, 16); ctx.fillStyle = '#e05a86'; px(x + 43, y + 6, 16, 6); ctx.fillStyle = '#c17f42'; }
  }
}

function drawExit(cam) {
  const e = state.exit;
  ctx.fillStyle = e.open ? COLORS.gold : '#44394d';
  px(e.x - cam.x - 16, e.y - cam.y - 16, 32, 32);
  ctx.fillStyle = e.open ? '#fff0a6' : '#251d2e';
  px(e.x - cam.x - 8, e.y - cam.y - 8, 16, 16);
}

function drawPlayer(p, cam) {
  const x = Math.round(p.x - cam.x), y = Math.round(p.y - cam.y);
  ctx.globalAlpha = p.inv > 0 ? 0.55 : 1;
  ctx.fillStyle = '#1f1a24'; px(x - 10, y + 11, 20, 5);
  ctx.fillStyle = '#355f9b'; px(x - 9, y - 8, 18, 20);
  ctx.fillStyle = '#f1c38f'; px(x - 8, y - 18, 16, 13);
  ctx.fillStyle = '#432b28'; px(x - 9, y - 22, 18, 7); px(x - 11, y - 17, 4, 9);
  ctx.fillStyle = '#efe2c2'; px(x + p.aimX * 8 - 3, y + p.aimY * 8 - 3, 6, 6);
  ctx.globalAlpha = 1;
}

function drawRat(e, cam) {
  const x = Math.round(e.x - cam.x), y = Math.round(e.y - cam.y);
  ctx.fillStyle = '#171018'; px(x - 12, y + 9, 24, 5);
  ctx.fillStyle = '#695867'; px(x - 12, y - 8, 24, 17);
  ctx.fillStyle = '#8b7480'; px(x - 5, y - 14, 10, 9);
  ctx.fillStyle = '#d5a1ac'; px(x - 14, y - 10, 6, 6); px(x + 8, y - 10, 6, 6);
  ctx.fillStyle = '#e6d6cd'; px(x - 3, y - 12, 3, 3); px(x + 4, y - 12, 3, 3);
  ctx.fillStyle = '#c38b94'; px(x + 10, y + 2, 16, 4);
}

function drawBullet(b, cam) { ctx.fillStyle = COLORS.gold; px(b.x - cam.x - 3, b.y - cam.y - 3, 6, 6); }

function drawDrop(d, cam) {
  const x = d.x - cam.x, y = d.y - cam.y + Math.sin(d.t * 8) * 3;
  if (d.type === 'coin') { ctx.fillStyle = COLORS.gold; px(x - 7, y - 7, 14, 14); ctx.fillStyle = '#fff0a6'; px(x - 2, y - 5, 4, 10); }
  if (d.type === 'potion') { ctx.fillStyle = COLORS.red; px(x - 6, y - 5, 12, 13); ctx.fillStyle = '#efe2c2'; px(x - 4, y - 10, 8, 5); }
  if (d.type === 'speed') { ctx.fillStyle = COLORS.blue; px(x - 8, y - 6, 16, 12); ctx.fillStyle = '#d6f6ff'; px(x - 3, y - 8, 6, 16); }
  if (d.type === 'power') { ctx.fillStyle = '#b56cff'; px(x - 8, y - 8, 16, 16); ctx.fillStyle = '#f6d6ff'; px(x - 2, y - 8, 4, 16); }
}

function drawHUD() {
  ctx.fillStyle = 'rgba(19,14,26,.92)'; px(14, 12, W - 28, 54);
  ctx.strokeStyle = COLORS.gold; ctx.lineWidth = 3; ctx.strokeRect(14.5, 12.5, W - 29, 54);
  bar(30, 28, 180, 18, state.player.hp / state.player.maxHp, COLORS.red);
  text(`HP ${Math.max(0, Math.ceil(state.player.hp))}`, 36, 42, 15);
  text(`Score ${state.score}`, 240, 42, 17);
  text(`Coins ${state.coins}`, 400, 42, 17);
  text(`Time ${Math.floor(state.time)}s`, 540, 42, 17);
  text(`Floor ${state.floor}`, 680, 42, 17);
  text(state.exit.open ? 'STAIRS OPEN!' : state.objective, 790, 42, 14, state.exit.open ? COLORS.gold : COLORS.paper);
}

function bar(x, y, w, h, pct, color) {
  ctx.fillStyle = '#321c28'; px(x, y, w, h);
  ctx.fillStyle = color; px(x, y, Math.max(0, w * pct), h);
  ctx.strokeStyle = '#f5d79a'; ctx.lineWidth = 2; ctx.strokeRect(x + .5, y + .5, w, h);
}

function drawTitle() {
  ctx.fillStyle = COLORS.purple; ctx.fillRect(0, 0, W, H);
  for (let y = 90; y < H; y += 32) for (let x = 0; x < W; x += 32) { ctx.fillStyle = (x / 32 + y / 32) % 2 ? COLORS.floor : COLORS.floor2; px(x, y, 32, 32); }
  text('RATS OF', W / 2 - 130, 160, 36, COLORS.paper);
  text('MONTPELLIER', W / 2 - 210, 215, 44, COLORS.gold);
  text('A 16-BIT TOP-DOWN ROGUELIKE SHOOTER', W / 2 - 230, 285, 18);
  text('Click or press Enter to start', W / 2 - 170, 360, 22, COLORS.gold);
  text('Survive · Defeat rats · Collect coins · Reach the next floor', W / 2 - 285, 410, 16);
}

function drawGameOver() {
  ctx.fillStyle = 'rgba(14, 8, 16, .78)'; ctx.fillRect(0, 0, W, H);
  text('GAME OVER', W / 2 - 155, 245, 46, COLORS.red);
  text(`Final Score ${state.score}   Coins ${state.coins}   Floor ${state.floor}`, W / 2 - 245, 315, 20, COLORS.paper);
  text('Press R or Enter to restart', W / 2 - 170, 375, 22, COLORS.gold);
}

function text(s, x, y, size = 16, color = COLORS.paper) {
  ctx.fillStyle = color;
  ctx.font = `${size}px Courier New`;
  ctx.fillText(s, x, y);
}
function px(x, y, w, h) { ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }

function loop(t) {
  const dt = Math.min(0.033, (t - last) / 1000 || 0);
  last = t;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}

window.addEventListener('keydown', e => {
  keys.add(e.key.toLowerCase());
  if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) e.preventDefault();
  if (state.mode === 'title' && e.key === 'Enter') state.mode = 'play';
  if (state.mode === 'gameover' && (e.key.toLowerCase() === 'r' || e.key === 'Enter')) { newGame(); state.mode = 'play'; }
});
window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('mousemove', e => {
  const r = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
  mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
  mouse.active = true;
});
canvas.addEventListener('mousedown', () => { mouse.down = true; if (state.mode === 'title') state.mode = 'play'; });
window.addEventListener('mouseup', () => mouse.down = false);
canvas.addEventListener('touchstart', e => { e.preventDefault(); if (state.mode === 'title') state.mode = 'play'; mouse.down = true; }, { passive: false });
canvas.addEventListener('touchmove', e => {
  const touch = e.touches[0]; if (!touch) return;
  const r = canvas.getBoundingClientRect();
  mouse.x = (touch.clientX - r.left) * (canvas.width / r.width);
  mouse.y = (touch.clientY - r.top) * (canvas.height / r.height);
  mouse.active = true;
}, { passive: false });
canvas.addEventListener('touchend', () => mouse.down = false);

newGame();
requestAnimationFrame(loop);
