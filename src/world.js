// Chunk storage, streaming, flood-fill lighting (sky + block), edits and block ticks.
import { B, OPACITY, EMIT, TYPE, SOLID, REPLACE, CROSS, TORCH, LIQUID, blocks as DEFS } from './blocks.js';
import { Gen, SEA, CH } from './worldgen.js';

export { CH, SEA };
const DIRS = [1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1];
export const ckey = (cx, cz) => (cx + 32768) * 65536 + (cz + 32768);

export class Chunk {
  constructor(cx, cz) {
    this.cx = cx; this.cz = cz;
    this.blocks = new Uint8Array(16 * 16 * CH);
    this.light = new Uint8Array(16 * 16 * CH);
    this.state = 0; // 0 loading, 1 generated, 2 lit
    this.dirty = true; this.urgent = false; this.modified = false;
    this.mesh = null;
  }
}

export class World {
  constructor(seed, io = {}) {
    this.seed = seed;
    this.gen = new Gen(seed);
    this.chunks = new Map();
    this.saved = io.savedKeys || new Set();
    this.loadChunk = io.loadChunk || null;
    this.saveChunk = io.saveChunk || null;
    this.onMesh = null; this.onFree = null;
    this.q = [];
    this.ticks = [];
    this.order = []; this.orderR = -1;
    this._lc = null;
    this.pending = 0;
  }

  chunkAt(cx, cz) {
    const l = this._lc;
    if (l && l.cx === cx && l.cz === cz) return l;
    const c = this.chunks.get(ckey(cx, cz));
    if (c) this._lc = c;
    return c;
  }

  getBlock(x, y, z) {
    if (y < 0) return B.bedrock;
    if (y >= CH) return 0;
    const c = this.chunkAt(x >> 4, z >> 4);
    if (!c || c.state < 1) return B.bedrock;
    return c.blocks[(y << 8) | ((z & 15) << 4) | (x & 15)];
  }

  getLight(x, y, z) {
    if (y >= CH) return 15;
    if (y < 0) return 0;
    const c = this.chunkAt(x >> 4, z >> 4);
    if (!c || c.state < 1) return 15;
    return c.light[(y << 8) | ((z & 15) << 4) | (x & 15)];
  }

  // ---------- streaming ----------
  update(px, pz, radius, budgetMs) {
    const pcx = Math.floor(px / 16), pcz = Math.floor(pz / 16);
    if (this.orderR !== radius) {
      this.orderR = radius; this.order = [];
      const R = radius + 2;
      for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) this.order.push([dx, dz, Math.max(Math.abs(dx), Math.abs(dz)), dx * dx + dz * dz]);
      this.order.sort((a, b) => a[3] - b[3]);
    }
    const t0 = performance.now();
    let pending = 0, work = 0;
    for (const c of this.chunks.values()) if (c.urgent && c.state === 2) { c.urgent = false; c.dirty = false; this.onMesh && this.onMesh(c); }
    for (const [dx, dz, ring] of this.order) {
      const cx = pcx + dx, cz = pcz + dz;
      let c = this.chunks.get(ckey(cx, cz));
      const over = work > 0 && performance.now() - t0 > budgetMs;
      if (!c) {
        pending++;
        if (over) continue;
        c = new Chunk(cx, cz);
        this.chunks.set(ckey(cx, cz), c);
        const k = ckey(cx, cz);
        if (this.saved.has(k) && this.loadChunk) {
          this.loadChunk(k).then((data) => {
            if (data && data.length === c.blocks.length) c.blocks.set(data); else this.gen.generate(c);
            this.initLight(c); c.state = 1;
          });
        } else { this.gen.generate(c); this.initLight(c); c.state = 1; work++; }
        continue;
      }
      if (c.state === 0) { pending++; continue; }
      if (c.state === 1 && ring <= radius + 1) {
        pending++;
        if (over || !this.neighbors(cx, cz, 1)) continue;
        this.spread(c); work++;
      }
      if (c.state === 2 && c.dirty && ring <= radius) {
        pending++;
        if (over || !this.neighbors(cx, cz, 2)) continue;
        c.dirty = false; c.urgent = false;
        this.onMesh && this.onMesh(c); work++;
      }
    }
    this.pending = pending;
    this.pcx = pcx; this.pcz = pcz;
  }

  neighbors(cx, cz, state) {
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const n = this.chunks.get(ckey(cx + dx, cz + dz));
        if (!n || n.state < state) return false;
      }
    return true;
  }

  /** Drop far chunks (saving edited ones). */
  unloadFar(radius) {
    for (const [k, c] of this.chunks) {
      if (Math.max(Math.abs(c.cx - this.pcx), Math.abs(c.cz - this.pcz)) <= radius + 4 || c.state === 0) continue;
      this.persist(k, c);
      this.onFree && this.onFree(c);
      this.chunks.delete(k);
    }
    this._lc = null;
  }

  persist(k, c) {
    if (c.modified && this.saveChunk) { this.saveChunk(k, c.blocks); this.saved.add(k); c.modified = false; }
  }
  saveAll() { for (const [k, c] of this.chunks) this.persist(k, c); }
  dispose() { for (const c of this.chunks.values()) this.onFree && this.onFree(c); this.chunks.clear(); this._lc = null; }

  // ---------- lighting ----------
  initLight(c) {
    const bl = c.blocks, L = c.light;
    c.emit = [];
    for (let col = 0; col < 256; col++) {
      let l = 15;
      for (let y = CH - 1; y >= 0; y--) {
        const i = (y << 8) | col, id = bl[i];
        if (l > 0) { l -= OPACITY[id]; if (l < 0) l = 0; }
        L[i] = l;
        if (EMIT[id]) c.emit.push(i);
      }
    }
  }

  spread(c) {
    const bl = c.blocks, L = c.light, q = this.q, bx = c.cx << 4, bz = c.cz << 4;
    q.length = 0;
    for (let y = 0; y < CH; y++)
      for (let z = 0; z < 16; z++)
        for (let x = 0; x < 16; x++) {
          const i = (y << 8) | (z << 4) | x, s = L[i] & 15;
          if (s < 2) continue;
          let seed = false;
          if (x > 0 && x < 15 && z > 0 && z < 15) {
            seed = (L[i - 1] & 15) < s - 1 && OPACITY[bl[i - 1]] < 15 || (L[i + 1] & 15) < s - 1 && OPACITY[bl[i + 1]] < 15 ||
              (L[i - 16] & 15) < s - 1 && OPACITY[bl[i - 16]] < 15 || (L[i + 16] & 15) < s - 1 && OPACITY[bl[i + 16]] < 15;
          } else seed = true;
          if (!seed && y > 0) seed = (L[i - 256] & 15) < s - 1 && OPACITY[bl[i - 256]] < 15;
          if (!seed && y < CH - 1) seed = (L[i + 256] & 15) < s - 1 && OPACITY[bl[i + 256]] < 15;
          if (seed) q.push(bx + x, y, bz + z);
        }
    this.pullBorders(c, 0);
    this.propagate(0);
    q.length = 0;
    for (const i of c.emit) { L[i] = (L[i] & 15) | (EMIT[bl[i]] << 4); q.push(bx + (i & 15), i >> 8, bz + ((i >> 4) & 15)); }
    this.pullBorders(c, 1);
    this.propagate(1);
    c.state = 2;
  }

  pullBorders(c, ch) {
    const q = this.q, sh = ch ? 4 : 0;
    for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const n = this.chunks.get(ckey(c.cx + dx, c.cz + dz));
      if (!n || n.state < 1) continue;
      const nx = n.cx << 4, nz = n.cz << 4;
      for (let y = 0; y < CH; y++)
        for (let k = 0; k < 16; k++) {
          const lx = dx === -1 ? 15 : dx === 1 ? 0 : k, lz = dz === -1 ? 15 : dz === 1 ? 0 : k;
          if (((n.light[(y << 8) | (lz << 4) | lx] >> sh) & 15) > 1) q.push(nx + lx, y, nz + lz);
        }
    }
  }

  propagate(ch) {
    const q = this.q, sh = ch ? 4 : 0, mask = ch ? 0x0f : 0xf0;
    let head = 0;
    while (head < q.length) {
      const x = q[head++], y = q[head++], z = q[head++];
      const c0 = this.chunkAt(x >> 4, z >> 4);
      if (!c0) continue;
      const Lv = (c0.light[(y << 8) | ((z & 15) << 4) | (x & 15)] >> sh) & 15;
      if (Lv < 2) continue;
      for (let d = 0; d < 18; d += 3) {
        const ny = y + DIRS[d + 1];
        if (ny < 0 || ny >= CH) continue;
        const nx = x + DIRS[d], nz = z + DIRS[d + 2];
        const c = this.chunkAt(nx >> 4, nz >> 4);
        if (!c || c.state < 1) continue;
        const lx = nx & 15, lz = nz & 15, i = (ny << 8) | (lz << 4) | lx;
        const op = OPACITY[c.blocks[i]];
        if (op >= 15) continue;
        const nl = !ch && d === 9 && Lv === 15 && op === 0 ? 15 : Lv - (op > 1 ? op : 1);
        if (nl > ((c.light[i] >> sh) & 15)) {
          c.light[i] = (c.light[i] & mask) | (nl << sh);
          c.dirty = true;
          if (lx === 0) this.mark(c.cx - 1, c.cz); else if (lx === 15) this.mark(c.cx + 1, c.cz);
          if (lz === 0) this.mark(c.cx, c.cz - 1); else if (lz === 15) this.mark(c.cx, c.cz + 1);
          q.push(nx, ny, nz);
        }
      }
    }
    q.length = 0;
  }

  mark(cx, cz) { const c = this.chunks.get(ckey(cx, cz)); if (c) c.dirty = true; }

  unlight(x, y, z, ch) {
    const sh = ch ? 4 : 0, mask = ch ? 0x0f : 0xf0, q = this.q;
    const c0 = this.chunkAt(x >> 4, z >> 4), i0 = (y << 8) | ((z & 15) << 4) | (x & 15);
    const v0 = (c0.light[i0] >> sh) & 15;
    c0.light[i0] &= mask;
    const rq = [x, y, z, v0];
    let head = 0;
    while (head < rq.length) {
      const cx = rq[head++], cy = rq[head++], cz = rq[head++], v = rq[head++];
      for (let d = 0; d < 18; d += 3) {
        const ny = cy + DIRS[d + 1];
        if (ny < 0 || ny >= CH) continue;
        const nx = cx + DIRS[d], nz = cz + DIRS[d + 2];
        const c = this.chunkAt(nx >> 4, nz >> 4);
        if (!c || c.state < 1) continue;
        const i = (ny << 8) | ((nz & 15) << 4) | (nx & 15);
        const nl = (c.light[i] >> sh) & 15;
        if (!nl) continue;
        if (nl < v || (!ch && d === 9 && v === 15 && nl === 15)) {
          c.light[i] &= mask; c.dirty = true;
          this.markAround(nx, nz);
          rq.push(nx, ny, nz, nl);
        } else q.push(nx, ny, nz);
      }
    }
  }

  markAround(x, z) {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const c = this.chunkAt((x + dx) >> 4, (z + dz) >> 4);
      if (c) { c.dirty = true; c.urgent = true; }
    }
  }

  // ---------- edits ----------
  setBlock(x, y, z, id) {
    if (y < 1 || y >= CH - 1) return false;
    const c = this.chunkAt(x >> 4, z >> 4);
    if (!c || c.state < 2) return false;
    const i = (y << 8) | ((z & 15) << 4) | (x & 15);
    const old = c.blocks[i];
    if (old === id) return false;
    c.blocks[i] = id; c.modified = true;
    const q = this.q;
    for (let ch = 0; ch < 2; ch++) {
      q.length = 0;
      const sh = ch ? 4 : 0, emit = ch ? EMIT[id] : 0;
      if (OPACITY[id] > OPACITY[old] || (ch && EMIT[old] > emit)) this.unlight(x, y, z, ch);
      if (emit > ((c.light[i] >> sh) & 15)) c.light[i] = (c.light[i] & 0x0f) | (emit << 4);
      q.push(x, y, z);
      for (let d = 0; d < 18; d += 3) q.push(x + DIRS[d], y + DIRS[d + 1], z + DIRS[d + 2]);
      this.propagate(ch);
    }
    this.markAround(x, z);
    this.schedule(x, y, z);
    for (let d = 0; d < 18; d += 3) this.schedule(x + DIRS[d], y + DIRS[d + 1], z + DIRS[d + 2]);
    return true;
  }

  schedule(x, y, z) { this.ticks.push(x, y, z); }

  /** Run queued block updates: falling sand, water filling gaps, unsupported plants. */
  tick() {
    const t = this.ticks;
    if (!t.length) return;
    this.ticks = [];
    const n = Math.min(t.length, 3 * 96);
    for (let k = 0; k < n; k += 3) {
      const x = t[k], y = t[k + 1], z = t[k + 2];
      const id = this.getBlock(x, y, z), below = this.getBlock(x, y - 1, z);
      if (DEFS[id].falls && REPLACE[below] && y > 1) {
        this.setBlock(x, y, z, 0); this.setBlock(x, y - 1, z, id);
      } else if ((TYPE[id] === CROSS || TYPE[id] === TORCH) && !SOLID[below]) {
        this.setBlock(x, y, z, 0);
      } else if (id === B.cactus && below !== B.cactus && below !== B.sand) {
        this.setBlock(x, y, z, 0);
      } else if (REPLACE[id] && id !== B.water && id !== B.lava && y <= SEA) {
        const w = B.water;
        if (this.getBlock(x, y + 1, z) === w || this.getBlock(x + 1, y, z) === w || this.getBlock(x - 1, y, z) === w || this.getBlock(x, y, z + 1) === w || this.getBlock(x, y, z - 1) === w)
          this.setBlock(x, y, z, w);
      }
    }
    for (let k = n; k < t.length; k++) this.ticks.push(t[k]);
  }

  /** Voxel DDA. Returns the first selectable block along a ray. */
  raycast(ox, oy, oz, dx, dy, dz, max) {
    let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
    const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const tdx = Math.abs(1 / dx), tdy = Math.abs(1 / dy), tdz = Math.abs(1 / dz);
    let tx = (dx > 0 ? x + 1 - ox : ox - x) * tdx, ty = (dy > 0 ? y + 1 - oy : oy - y) * tdy, tz = (dz > 0 ? z + 1 - oz : oz - z) * tdz;
    let nx = 0, ny = 0, nz = 0, t = 0;
    while (t <= max) {
      const id = this.getBlock(x, y, z);
      if (id && TYPE[id] !== LIQUID && y >= 0 && y < CH) return { x, y, z, nx, ny, nz, id };
      if (tx < ty && tx < tz) { x += sx; t = tx; tx += tdx; nx = -sx; ny = 0; nz = 0; }
      else if (ty < tz) { y += sy; t = ty; ty += tdy; nx = 0; ny = -sy; nz = 0; }
      else { z += sz; t = tz; tz += tdz; nx = 0; ny = 0; nz = -sz; }
    }
    return null;
  }
}
