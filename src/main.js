// Common — game orchestration: state machine, input, interaction, simulation, saving.
import { makeTiles } from './textures.js';
import { blocks, B, getItem, resolveTextures, matches, byName, FACE_TEX, SOLID, REPLACE, TYPE, CUBE, CROSS, TORCH, ITEM_BASE } from './blocks.js';
import { World, CH } from './world.js';
import { BIOME_NAMES } from './worldgen.js';
import { Builder, meshChunk } from './mesher.js';
import { Renderer } from './renderer.js';
import { Player, EYE } from './player.js';
import { Audio } from './audio.js';
import { Storage, loadSettings, saveSettings } from './storage.js';
import { UI } from './ui.js';
import { hashStr } from './noise.js';

const canvas = document.getElementById('c');
const lerp = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

class Game {
  constructor() {
    this.settings = loadSettings();
    this.tiles = makeTiles();
    resolveTextures(this.tiles.names);
    this.crackLayer = this.tiles.names.indexOf('crack_0');
    this.renderer = new Renderer(canvas, this.tiles);
    this.audio = new Audio();
    this.A = new Builder(16384); this.T = new Builder(2048);
    this.player = new Player();
    this.keys = new Set(); this.mouse = [false, false, false];
    this.particles = [];
    this.inv = new Array(36).fill(null); this.cursor = null; this.selected = 0; this.invDirty = true;
    this.locked = false; this.noLock = location.hash.includes('nolock');
    this.time = 0; this.clock = 0; this.swing = 0; this.heldDrop = 0;
    this.breakT = null; this.breakP = 0; this.cool = 0; this.tickAcc = 0; this.saveAcc = 0; this.unloadAcc = 0; this.regen = 0; this.hurtAcc = 0;
    this.fps = 60; this.last = performance.now();
    this.ui = new UI(this);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); window.reportProblem && window.reportProblem('The graphics context was lost. Reload the page.'); });
    this.applySettings();
    this.bind();
    this.startTitle();
    requestAnimationFrame((t) => this.frame(t));
  }

  applySettings() { this.audio.volume = this.settings.volume; }

  attach(world) {
    world.onMesh = (c) => { meshChunk(world, c, this.A, this.T); this.renderer.upload(c, this.A, this.T); };
    world.onFree = (c) => this.renderer.free(c);
    this.world = world;
  }

  // ---------- lifecycle ----------
  startTitle() {
    if (this.world) this.world.dispose();
    this.meta = null; this.state = 'menu';
    this.attach(new World(hashStr('common-title')));
    this.titleAt = this.world.gen.findSpawn();
    this.ui.hud.classList.add('hidden');
    this.ui.show('title');
  }

  async openWorld(meta) {
    this.state = 'loading';
    this.ui.show('loading');
    const keys = await Storage.chunkKeys(meta.id);
    this.world.dispose();
    this.attach(new World(meta.seed, { savedKeys: keys, loadChunk: (k) => Storage.getChunk(meta.id, k), saveChunk: (k, b) => Storage.putChunk(meta.id, k, b) }));
    this.meta = meta;
    const p = (this.player = new Player());
    this.spawn = this.world.gen.findSpawn();
    if (meta.player) Object.assign(p, meta.player); else [p.x, p.y, p.z] = this.spawn;
    p.fallPeak = p.y;
    this.inv = new Array(36).fill(null);
    if (meta.inv) meta.inv.forEach((s, i) => { if (s && getItem(s.id)) this.inv[i] = s; });
    this.selected = meta.selected || 0; this.time = meta.time || 0;
    this.cursor = null; this.particles = []; this.invDirty = true; this.breakT = null;
    await Storage.putWorld(meta);
  }

  saveGame() {
    if (!this.meta) return;
    const p = this.player, m = this.meta;
    m.player = { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, health: p.health, air: p.air, flying: p.flying };
    m.inv = this.inv; m.selected = this.selected; m.time = this.time; m.played = Date.now();
    Storage.putWorld(m);
    this.world.saveAll();
  }
  quitToTitle() { this.saveGame(); this.unlock(); this.startTitle(); }
  pause() { if (this.state !== 'playing') return; this.state = 'paused'; this.saveGame(); this.keys.clear(); this.mouse.fill(false); this.ui.show('pause'); }
  resume() { this.state = 'playing'; this.ui.hide(); this.lock(); }
  respawn() { const p = this.player; [p.x, p.y, p.z] = this.spawn; p.vx = p.vy = p.vz = 0; p.health = 20; p.air = 10; p.fallPeak = p.y; this.state = 'loading'; this.ui.show('loading'); }
  lock() {
    if (this.noLock || this.locked) return;
    const fail = () => { if (!this.locked && !this.noLock) { this.noLock = true; if (this.state === 'playing') this.ui.toast('Mouse capture is blocked here: move the mouse or use arrow keys to look'); } };
    try {
      if (!canvas.requestPointerLock) return fail();
      const r = canvas.requestPointerLock();
      if (r && r.catch) r.catch(() => { this.lockFails = (this.lockFails || 0) + 1; if (this.lockFails > 1) fail(); });
    } catch { fail(); }
  }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }

  openInventory(station) {
    this.state = 'inventory'; this.keys.clear(); this.mouse.fill(false);
    this.unlock(); this.ui.show('inventory', station);
  }
  closeInventory() {
    if (this.cursor) { if (this.meta.mode !== 'creative') this.addItem(this.cursor.id, this.cursor.n, this.cursor.d); this.cursor = null; }
    this.invDirty = true; this.state = 'playing'; this.ui.hide(); this.lock();
  }

  // ---------- inventory ----------
  addItem(id, n, d, range = [0, 36]) {
    const def = getItem(id), inv = this.inv;
    if (def.stack > 1) for (let i = range[0]; i < range[1] && n > 0; i++) {
      const s = inv[i];
      if (s && s.id === id && s.n < def.stack) { const m = Math.min(n, def.stack - s.n); s.n += m; n -= m; }
    }
    for (let i = range[0]; i < range[1] && n > 0; i++) if (!inv[i]) { const m = Math.min(n, def.stack); inv[i] = { id, n: m }; if (def.tool) inv[i].d = d ?? def.tool.dur; n -= m; }
    this.invDirty = true;
    return n;
  }
  count(ing) { let n = 0; for (const s of this.inv) if (s && matches(s.id, ing)) n += s.n; return n; }
  canCraft(r) { return r.ins.every(([ing, n]) => this.count(ing) >= n); }
  craft(r) {
    if (!this.canCraft(r)) return false;
    for (const [ing, need] of r.ins) {
      let n = need;
      for (let i = 0; i < 36 && n > 0; i++) { const s = this.inv[i]; if (s && matches(s.id, ing)) { const m = Math.min(n, s.n); s.n -= m; n -= m; if (!s.n) this.inv[i] = null; } }
    }
    this.addItem(byName[r.out].id, r.n);
    return true;
  }
  select(i) {
    this.selected = ((i % 9) + 9) % 9; this.invDirty = true; this.heldDrop = 0.35;
    const s = this.inv[this.selected];
    if (s) this.ui.toast(getItem(s.id).label);
  }

  // ---------- input ----------
  bind() {
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      const c = e.code;
      if (c === 'F3') { e.preventDefault(); this.settings.debug = !this.settings.debug; saveSettings(this.settings); return; }
      if (this.state === 'playing') {
        if (c === 'Tab' || c === 'Space' || c.startsWith('Arrow')) e.preventDefault();
        if (!e.repeat) {
          const now = performance.now();
          if (c === 'Space') { if (this.meta.mode === 'creative' && now - (this.lastSpace || 0) < 280) { this.player.flying = !this.player.flying; this.player.vy = 0; } this.lastSpace = now; }
          if (c === 'KeyW') { if (now - (this.lastW || 0) < 280) this.dashW = true; this.lastW = now; }
          if (c === 'KeyE') { this.openInventory(null); return; }
          if (c === 'Escape') { this.unlock(); this.pause(); return; }
          if (c.startsWith('Digit')) { const n = +c.slice(5); if (n >= 1 && n <= 9) this.select(n - 1); }
        }
        this.keys.add(c);
      } else if (this.state === 'inventory' && (c === 'KeyE' || c === 'Escape')) this.closeInventory();
      else if (this.state === 'paused' && c === 'Escape' && this.ui.name === 'pause') this.resume();
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); if (e.code === 'KeyW') this.dashW = false; });
    window.addEventListener('blur', () => { this.keys.clear(); this.mouse.fill(false); });
    document.addEventListener('pointerlockerror', () => { this.lockFails = (this.lockFails || 0) + 1; if (this.lockFails > 1) { this.noLock = true; this.ui.toast('Mouse capture is blocked here: move the mouse or use arrow keys to look'); } });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked && this.state === 'playing' && !this.noLock) this.pause();
    });
    canvas.addEventListener('mousedown', (e) => {
      this.audio.ensure();
      if (this.state !== 'playing') return;
      if (!this.locked && !this.noLock) { this.lock(); return; }
      this.mouse[e.button] = true;
      if (e.button === 2) { this.use(); this.cool = 0.25; }
      if (e.button === 1) { e.preventDefault(); this.pick(); }
    });
    window.addEventListener('mouseup', (e) => { this.mouse[e.button] = false; });
    document.addEventListener('mousemove', (e) => {
      if (this.state !== 'playing' || !(this.locked || this.noLock)) return;
      const p = this.player, k = 0.0023 * this.settings.sens;
      p.yaw -= e.movementX * k;
      p.pitch = Math.max(-1.5607, Math.min(1.5607, p.pitch - e.movementY * k));
    });
    window.addEventListener('wheel', (e) => { if (this.state === 'playing') this.select(this.selected + (e.deltaY > 0 ? 1 : -1)); }, { passive: true });
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('beforeunload', () => this.saveGame());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.saveGame(); });
  }

  // ---------- interaction ----------
  held() { return this.inv[this.selected]; }
  survival() { return this.meta.mode !== 'creative'; }

  breakTime(def) {
    if (def.hard < 0) return Infinity;
    const st = this.held(), tool = st && getItem(st.id).tool;
    const right = tool && def.tool === tool.type;
    return Math.max(0.05, def.hard * (right ? 1.5 / tool.speed : def.tier ? 5 : 1.5));
  }

  doBreak(t) {
    const def = blocks[t.id], w = this.world;
    if (!w.setBlock(t.x, t.y, t.z, 0)) return;
    this.audio.dig(def.sound);
    this.burst(t.x, t.y, t.z, def, 14);
    this.swing = 1e-3;
    if (!this.survival()) return;
    const st = this.held(), tool = st && getItem(st.id).tool;
    const ok = !def.tier || (tool && tool.type === def.tool && tool.tier >= def.tier);
    if (ok) {
      let drop = def.drop === undefined ? def.name : def.drop, n = 1;
      const r = Math.random();
      if (def.name === 'oak_leaves' && r < 0.08) drop = 'apple';
      else if (def.name.endsWith('_leaves') && r > 0.94) drop = 'stick';
      else if (def.name === 'tall_grass' && r < 0.45) drop = 'fiber';
      else if (def.name === 'dry_bush') { drop = 'stick'; n = 1 + (r > 0.5); }
      else if (def.name === 'gravel' && r < 0.1) drop = 'coal';
      if (drop !== 'none' && this.addItem(byName[drop].id, n)) this.ui.toast('Your pack is full');
    }
    if (tool && def.hard > 0) {
      if (--st.d <= 0) { this.inv[this.selected] = null; this.audio.burst(2000, 3, 0.2, 0.5); this.ui.toast(getItem(st.id).label + ' broke'); }
      this.invDirty = true;
    }
  }

  use() {
    const t = this.target, st = this.held(), w = this.world, p = this.player;
    if (t && blocks[t.id].station && !this.keys.has('ShiftLeft')) { this.openInventory(blocks[t.id].station); return; }
    if (!st) return;
    const def = getItem(st.id);
    if (def.food) {
      if (p.health >= 20) return;
      p.health = Math.min(20, p.health + def.food); this.audio.eat(); this.swing = 1e-3;
      if (this.survival() && !--st.n) this.inv[this.selected] = null;
      this.invDirty = true; return;
    }
    if (st.id >= ITEM_BASE || !t) return;
    let x = t.x, y = t.y, z = t.z;
    if (!REPLACE[t.id]) { x += t.nx; y += t.ny; z += t.nz; }
    if (y < 1 || y >= CH - 1 || !REPLACE[w.getBlock(x, y, z)]) return;
    if (SOLID[st.id] && p.overlaps(x, y, z)) return;
    const below = w.getBlock(x, y - 1, z);
    if (def.type === TORCH && !SOLID[below]) return;
    if (def.type === CROSS && !(below === B.grass || below === B.dirt || below === B.sand || below === B.snowy_grass)) return;
    if (st.id === B.cactus && below !== B.sand && below !== B.cactus) return;
    if (!w.setBlock(x, y, z, st.id)) return;
    this.audio.place(def.sound); this.swing = 1e-3;
    if (this.survival()) { if (!--st.n) this.inv[this.selected] = null; this.invDirty = true; }
  }

  pick() {
    const t = this.target;
    if (!t || blocks[t.id].hidden) return;
    let i = this.inv.findIndex((s, k) => k < 9 && s && s.id === t.id);
    if (i < 0) {
      const j = this.inv.findIndex((s) => s && s.id === t.id);
      if (j >= 0) { [this.inv[this.selected], this.inv[j]] = [this.inv[j], this.inv[this.selected]]; i = this.selected; }
      else if (!this.survival()) { this.inv[this.selected] = { id: t.id, n: 1 }; i = this.selected; }
      else return;
    }
    this.select(i);
  }

  burst(x, y, z, def, n) {
    const layer = FACE_TEX[def.id * 6], l = this.world.getLight(x, y + 1, z);
    for (let i = 0; i < n; i++)
      this.particles.push({ x: x + Math.random(), y: y + Math.random(), z: z + Math.random(), vx: (Math.random() - 0.5) * 3, vy: Math.random() * 4, vz: (Math.random() - 0.5) * 3, life: 0.4 + Math.random() * 0.5, layer, u: (Math.random() * 12) | 0, v: (Math.random() * 12) | 0, size: 0.05 + Math.random() * 0.05, sky: (l & 15) * 17, blk: (l >> 4) * 17 });
  }

  hurt(n) {
    if (!this.survival() || n <= 0) return;
    this.player.health -= n; this.audio.hurt();
    document.getElementById('tint').classList.add('hurt');
    setTimeout(() => document.getElementById('tint').classList.remove('hurt'), 180);
    if (this.player.health <= 0) { this.player.health = 0; this.state = 'dead'; this.unlock(); this.saveGame(); this.ui.show('dead'); }
  }

  // ---------- simulation ----------
  simulate(dt) {
    const p = this.player, w = this.world, k = this.keys;
    this.time += dt;
    const input = {
      f: (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0),
      s: (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0),
      jump: k.has('Space'), down: k.has('ShiftLeft') || k.has('ShiftRight'), sprint: k.has('ControlLeft') || this.dashW,
    };
    p.yaw += ((k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0)) * dt * 2.2;
    p.pitch = Math.max(-1.56, Math.min(1.56, p.pitch + ((k.has('ArrowUp') ? 1 : 0) - (k.has('ArrowDown') ? 1 : 0)) * dt * 1.8));
    const wasWater = p.inWater;
    const ev = p.update(dt, input, w, !this.survival());
    if (p.inWater && !wasWater && Math.abs(p.vy) > 3) this.audio.splash();
    if (ev.fall > 3.5) this.hurt(Math.floor(ev.fall - 3));
    if (ev.step) this.audio.step(blocks[w.getBlock(Math.floor(p.x), Math.floor(p.y - 0.5), Math.floor(p.z))].sound);
    if (this.survival()) {
      p.air = p.headWater ? p.air - dt * 0.7 : Math.min(10, p.air + dt * 4);
      this.hurtAcc += dt;
      if (this.hurtAcc > 0.5) { this.hurtAcc = 0; if (p.inLava) this.hurt(3); else if (p.air <= 0) { p.air = 0; this.hurt(2); } }
      if (p.y < -20) this.hurt(20);
      this.regen += dt;
      if (this.regen > 6) { this.regen = 0; if (p.health < 20 && p.health > 0) p.health = Math.min(20, p.health + 1); }
    }
    if (this.state !== 'playing') return;

    // targeting
    const cp = Math.cos(p.pitch);
    const dx = -Math.sin(p.yaw) * cp, dy = Math.sin(p.pitch), dz = -Math.cos(p.yaw) * cp;
    this.target = w.raycast(p.x, p.y + EYE, p.z, dx || 1e-9, dy || 1e-9, dz || 1e-9, this.survival() ? 4.6 : 5.6);
    const t = this.target;
    this.cool -= dt;
    if (this.mouse[0] && t) {
      const def = blocks[t.id];
      if (!this.survival()) { if (this.cool <= 0 && def.id !== B.bedrock) { this.doBreak(t); this.cool = 0.18; } }
      else {
        if (!this.breakT || this.breakT.x !== t.x || this.breakT.y !== t.y || this.breakT.z !== t.z) { this.breakT = t; this.breakP = 0; this.hitAcc = 0; }
        this.breakP += dt / this.breakTime(def);
        this.hitAcc += dt;
        if (this.hitAcc > 0.22) { this.hitAcc = 0; this.audio.hit(def.sound); this.burst(t.x, t.y, t.z, def, 2); if (!this.swing) this.swing = 1e-3; }
        if (this.breakP >= 1) { this.doBreak(t); this.breakT = null; this.breakP = 0; this.target = null; }
      }
    } else { this.breakT = null; this.breakP = 0; }
    if (this.mouse[2] && this.cool <= 0) { this.use(); this.cool = 0.22; }

    this.tickAcc += dt;
    if (this.tickAcc > 0.12) { this.tickAcc = 0; w.tick(); }
    this.saveAcc += dt;
    if (this.saveAcc > 20) { this.saveAcc = 0; this.saveGame(); }
  }

  sky() {
    const td = (this.time / (this.settings.dayLength * 60) + 0.09) % 1;
    const a = td * Math.PI * 2;
    let sun = [Math.cos(a) * 0.92, Math.sin(a), 0.32];
    const l = Math.hypot(...sun); sun = sun.map((v) => v / l);
    const day = smooth(-0.14, 0.22, sun[1]);
    const sunset = Math.max(0, 1 - Math.abs(sun[1]) / 0.32) * smooth(-0.3, -0.05, sun[1]);
    const zen = mix3([0.012, 0.02, 0.06], [0.24, 0.5, 0.92], day);
    let fog = mix3([0.035, 0.05, 0.11], [0.68, 0.83, 0.97], day);
    fog = mix3(fog, [0.92, 0.6, 0.42], sunset * 0.35);
    const light = mix3(mix3([0.1, 0.13, 0.25], [1, 1, 1], day), [1, 0.82, 0.66], sunset * 0.3 * day);
    return { zen, fog, sun, day, sunset, light, td };
  }

  // ---------- frame ----------
  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    try { this.step(now); } catch (e) { if (!this.failed) { this.failed = true; console.error(e); window.reportProblem && window.reportProblem(e.message || String(e)); } }
  }

  step(now) {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now; this.clock += dt;
    this.fps += (1 / Math.max(dt, 1e-3) - this.fps) * 0.05;
    const p = this.player, w = this.world, s = this.settings;
    let cam, radius = s.radius;

    if (this.state === 'menu') {
      const a = this.clock * 0.04, c = this.titleAt;
      cam = { x: c[0] + Math.cos(a) * 46, y: c[1] + 26, z: c[2] + Math.sin(a) * 46, yaw: Math.PI / 2 - a, pitch: -0.42, fov: 70 };
      radius = Math.min(radius, 7);
      this.time = s.dayLength * 60 * 0.1;
      w.update(cam.x, cam.z, radius, 7);
    } else {
      if (this.state === 'loading') {
        w.update(p.x, p.z, radius, 30);
        const c = w.chunkAt(Math.floor(p.x) >> 4, Math.floor(p.z) >> 4);
        const near = Math.min(radius, 3);
        let ready = !!(c && c.mesh);
        if (ready) for (let dz = -near; dz <= near && ready; dz++) for (let dx = -near; dx <= near; dx++) { const n = w.chunkAt(c.cx + dx, c.cz + dz); if (!n || !n.mesh) { ready = false; break; } }
        const msg = document.getElementById('loadmsg');
        if (msg) msg.textContent = `Shaping the land… ${Math.max(0, w.pending)} pieces left`;
        if (ready) {
          while (p.collides(w, p.x, p.y, p.z) && p.y < CH) p.y += 1;
          p.fallPeak = p.y;
          this.state = 'playing'; this.ui.hide(); this.ui.hud.classList.remove('hidden'); this.lock();
        }
      } else {
        if (this.state === 'playing') this.simulate(dt);
        w.update(p.x, p.z, radius, 7);
        this.unloadAcc += dt;
        if (this.unloadAcc > 2) { this.unloadAcc = 0; w.unloadFar(radius); }
      }
      const bob = s.bob ? p.bobAmt : 0;
      cam = { x: p.x + Math.cos(p.yaw) * Math.cos(p.bob) * 0.03 * bob, y: p.y + EYE + Math.abs(Math.sin(p.bob)) * 0.06 * bob, z: p.z, yaw: p.yaw, pitch: p.pitch, fov: s.fov + (p.sprint && this.state === 'playing' ? 8 : 0) * Math.min(1, Math.hypot(p.vx, p.vz) / 5) };
    }

    // particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const q = this.particles[i];
      q.life -= dt;
      if (q.life <= 0) { this.particles[i] = this.particles[this.particles.length - 1]; this.particles.pop(); continue; }
      q.vy -= 14 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if (SOLID[w.getBlock(Math.floor(q.x), Math.floor(q.y), Math.floor(q.z))]) { q.y -= q.vy * dt; q.vy = 0; q.vx *= 0.6; q.vz *= 0.6; }
    }
    if (this.swing) { this.swing += dt * 4.5; if (this.swing >= 1) this.swing = 0; }
    this.heldDrop = Math.max(0, this.heldDrop - dt * 1.6);

    const sky = this.sky();
    const playing = this.state !== 'menu' && this.state !== 'loading';
    const headId = playing ? w.getBlock(Math.floor(cam.x), Math.floor(cam.y), Math.floor(cam.z)) : 0;
    const underwater = headId === B.water ? mix3([0.01, 0.03, 0.09], [0.1, 0.3, 0.62], sky.day) : headId === B.lava ? [0.9, 0.3, 0.05] : null;
    document.getElementById('tint').className = (headId === B.water ? 'water' : headId === B.lava ? 'lava' : '') + (document.getElementById('tint').classList.contains('hurt') ? ' hurt' : '');

    let held = null;
    if (playing) {
      const st = this.held();
      if (st) {
        const d = getItem(st.id), l = w.getLight(Math.floor(p.x), Math.floor(p.y + EYE), Math.floor(p.z));
        const cube = st.id < ITEM_BASE && d.type === CUBE;
        held = { flat: !cube, layers: cube ? Array.from(FACE_TEX.subarray(st.id * 6, st.id * 6 + 6)) : [st.id < ITEM_BASE ? FACE_TEX[st.id * 6] : d.layer], swing: this.swing, sky: (l & 15) * 17, blk: Math.max((l >> 4) * 17, d.light ? 255 : 0), bob: s.bob ? Math.sin(p.bob * 2) * 0.012 * p.bobAmt : 0, drop: this.heldDrop };
      }
    }
    const t = playing && this.state === 'playing' ? this.target : null;
    this.renderer.render({
      cam, world: w, radius, time: this.clock, sky, clouds: s.clouds, underwater, particles: this.particles, held, crackLayer: this.crackLayer,
      sel: t ? { x: t.x, y: t.y, z: t.z, stage: this.breakT && this.breakP > 0 ? Math.floor(this.breakP * 6) : -1 } : null,
    });

    if (playing) {
      this.ui.updateHud();
      if (s.debug) {
        w.gen.column(Math.floor(p.x), Math.floor(p.z));
        const l = w.getLight(Math.floor(p.x), Math.floor(p.y + EYE), Math.floor(p.z));
        const hrs = (sky.td * 24 + 6) % 24;
        this.ui.debug(`Common 0.1  ${this.fps.toFixed(0)} fps\nxyz ${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}\nchunks ${this.renderer.drawn}/${w.chunks.size}  pending ${w.pending}\nbiome ${BIOME_NAMES[w.gen.biome]}\nlight sky ${l & 15} block ${l >> 4}\ntime ${String(hrs | 0).padStart(2, '0')}:${String(((hrs % 1) * 60) | 0).padStart(2, '0')}\nseed ${this.meta.seedText}` + (t ? `\nlooking at ${blocks[t.id].label}` : ''));
      } else if (this.ui.elDebug.textContent) this.ui.debug('');
    }
  }
}

try { window.game = new Game(); } catch (e) {
  document.getElementById('screen').className = 'on';
  document.getElementById('screen').innerHTML = `<div class="panel"><h2>Common could not start</h2><p class="dim">${String(e.message || e)}</p></div>`;
  console.error(e);
}
