// Procedural terrain: continents, hills, ridged mountains, biomes, caves, ores, trees.
import { Simplex, mulberry32, hash3 } from './noise.js';
import { B } from './blocks.js';

export const SEA = 48;
export const CH = 128;
export const OCEAN = 0, BEACH = 1, PLAINS = 2, FOREST = 3, DESERT = 4, TAIGA = 5, TUNDRA = 6, MOUNTAIN = 7, BIRCH = 8;
export const BIOME_NAMES = ['Open Water', 'Shore', 'Meadow', 'Oakwood', 'Dunes', 'Pinewood', 'Frostland', 'Highlands', 'Birch Grove'];

const ORES = [
  ['coal_ore', 18, 9, 6, 110],
  ['copper_ore', 10, 7, 8, 72],
  ['iron_ore', 10, 6, 4, 58],
  ['gold_ore', 4, 5, 3, 30],
  ['crystal_ore', 3, 4, 2, 16],
];

export class Gen {
  constructor(seed) {
    this.seed = seed;
    const s = (i) => new Simplex((seed + i * 7919) | 0);
    this.nCont = s(1); this.nHill = s(2); this.nMount = s(3); this.nRidge = s(4);
    this.nTemp = s(5); this.nWet = s(6); this.nC1 = s(7); this.nC2 = s(8); this.nC3 = s(9); this.nPatch = s(10);
    this.h = 0; this.biome = 0;
  }

  /** Surface height and biome for a column; result is left in this.h / this.biome. */
  column(x, z) {
    const c = this.nCont.fbm2(x / 520, z / 520, 4);
    const e = this.nHill.fbm2(x / 140, z / 140, 3);
    const mm = this.nMount.n2(x / 420, z / 420);
    const m = Math.max(0, (mm - 0.1) / 0.9);
    const ridge = 1 - Math.abs(this.nRidge.fbm2(x / 170, z / 170, 3));
    const inland = Math.max(0, Math.min(1, (c + 0.15) * 3));
    const mt = m * m * ridge * ridge * inland;
    let hh = SEA + 8 + c * 27 + e * 6 * (0.4 + Math.max(0, c + 0.3)) + mt * 72;
    hh = Math.max(6, Math.min(120, Math.round(hh)));
    const t = this.nTemp.fbm2(x / 760, z / 760, 2) - (hh - SEA) / 130;
    const w = this.nWet.fbm2(x / 520 + 31, z / 520 - 17, 2);
    let b;
    if (hh < SEA - 1) b = OCEAN;
    else if (hh <= SEA + 1) b = BEACH;
    else if (hh > 92 || mt > 0.32) b = MOUNTAIN;
    else if (t > 0.28 && w < 0.08) b = DESERT;
    else if (t < -0.34) b = TUNDRA;
    else if (w > 0.12) b = t < -0.08 ? TAIGA : this.nPatch.n2(x / 180, z / 180) > 0.25 ? BIRCH : FOREST;
    else b = PLAINS;
    this.h = hh; this.biome = b; this.wet = w; this.temp = t;
    return hh;
  }

  cave(x, y, z) {
    if (y < 40 && this.nC3.n3(x / 96, y / 52, z / 96) > 0.66) return true;
    const a = this.nC1.n3(x / 56, y / 36, z / 56);
    if (a > 0.1 || a < -0.1) return false;
    const b = this.nC2.n3(x / 56 + 91, y / 36, z / 56 - 37);
    return b < 0.1 && b > -0.1;
  }

  generate(chunk) {
    const blocks = chunk.blocks;
    const bx = chunk.cx << 4, bz = chunk.cz << 4;
    const M = 3, W = 16 + M * 2;
    const hs = new Uint8Array(W * W), bs = new Uint8Array(W * W), cold = new Uint8Array(W * W);
    for (let z = -M; z < 16 + M; z++)
      for (let x = -M; x < 16 + M; x++) {
        this.column(bx + x, bz + z);
        hs[(z + M) * W + x + M] = this.h; bs[(z + M) * W + x + M] = this.biome; cold[(z + M) * W + x + M] = this.temp < -0.34 ? 1 : 0;
      }

    for (let z = 0; z < 16; z++)
      for (let x = 0; x < 16; x++) {
        const wx = bx + x, wz = bz + z, col = (z << 4) | x;
        const hh = hs[(z + M) * W + x + M], bi = bs[(z + M) * W + x + M];
        const r = hash3(wx, 1, wz, this.seed);
        let top = B.grass, mid = B.dirt, depth = 3;
        if (bi === OCEAN) { const p = this.nPatch.n2(wx / 40, wz / 40); top = mid = p > 0.45 ? B.clay : p < -0.4 ? B.gravel : B.sand; }
        else if (bi === BEACH) { top = mid = B.sand; }
        else if (bi === DESERT) { top = mid = B.sand; depth = 4; }
        else if (bi === TUNDRA) { top = B.snowy_grass; }
        else if (bi === TAIGA) { top = hh > 78 ? B.snowy_grass : B.grass; }
        else if (bi === MOUNTAIN) {
          if (hh > 98 + r * 6) { top = mid = B.snow; depth = 2; }
          else if (hh < 80 && r > 0.25) { top = B.grass; depth = 1; }
          else { top = mid = B.stone; }
        }
        const guard = hh <= SEA + 2 ? 8 : 0;
        for (let y = 0; y <= hh; y++) {
          let id;
          if (y === 0) id = B.bedrock;
          else if (y < 3 && hash3(wx, y, wz, this.seed) > y * 0.3) id = y === 1 ? B.bedrock : B.basalt;
          else if (y === hh) id = top;
          else if (y >= hh - depth) id = bi === DESERT && y < hh - 2 ? B.sandstone : mid;
          else id = B.stone;
          if (y > 1 && y <= hh - guard && this.cave(wx, y, wz)) id = y < 11 ? B.lava : 0;
          blocks[(y << 8) | col] = id;
        }
        for (let y = hh + 1; y <= SEA; y++) blocks[(y << 8) | col] = y === SEA && cold[(z + M) * W + x + M] ? B.ice : B.water;

        // ground cover
        if (hh >= SEA && hh < CH - 2 && blocks[(hh << 8) | col] !== 0) {
          const g = blocks[(hh << 8) | col], up = ((hh + 1) << 8) | col;
          const p = hash3(wx, 2, wz, this.seed);
          if (g === B.grass) {
            const dens = bi === PLAINS ? 0.16 : 0.07;
            if (p < dens) blocks[up] = B.tall_grass;
            else if (p < dens + 0.012) blocks[up] = [B.flower_red, B.flower_yellow, B.flower_blue][(p * 9973) % 3 | 0];
            else if (p > 0.992 && (bi === FOREST || bi === TAIGA)) blocks[up] = B.mushroom;
          } else if (g === B.sand && bi === DESERT && p < 0.012) blocks[up] = B.dry_bush;
        }
      }

    // trees (scanned with a margin so canopies cross chunk borders seamlessly)
    for (let z = -M; z < 16 + M; z++)
      for (let x = -M; x < 16 + M; x++) {
        const bi = bs[(z + M) * W + x + M], hh = hs[(z + M) * W + x + M];
        const dens = bi === FOREST || bi === BIRCH ? 0.035 : bi === TAIGA ? 0.03 : bi === PLAINS ? 0.0025 : bi === TUNDRA ? 0.004 : bi === DESERT ? 0.006 : 0;
        if (!dens || hh <= SEA || hh > 108) continue;
        const wx = bx + x, wz = bz + z;
        if (hash3(wx, 3, wz, this.seed) >= dens) continue;
        if (this.cave(wx, hh, wz)) continue;
        const rnd = mulberry32((Math.imul(wx, 73856093) ^ Math.imul(wz, 19349663) ^ this.seed) | 0);
        const put = (dx, dy, dz, id, force) => {
          const lx = x + dx, lz = z + dz, y = hh + dy;
          if (lx < 0 || lx > 15 || lz < 0 || lz > 15 || y >= CH) return;
          const i = (y << 8) | (lz << 4) | lx;
          if (force || blocks[i] === 0 || blocks[i] === B.tall_grass) blocks[i] = id;
        };
        if (bi === DESERT) { const n = 2 + ((rnd() * 3) | 0); for (let i = 1; i <= n; i++) put(0, i, 0, B.cactus, true); continue; }
        if (bi === TAIGA || bi === TUNDRA) {
          const th = 7 + ((rnd() * 4) | 0);
          for (let i = 1; i <= th; i++) put(0, i, 0, B.pine_log, true);
          let rad = 1;
          for (let y = th + 1; y >= 3; y--) {
            const rr = y > th ? 0 : rad;
            for (let dz = -rr; dz <= rr; dz++) for (let dx = -rr; dx <= rr; dx++) if (Math.abs(dx) + Math.abs(dz) <= rr + (rr > 1 ? 1 : 0)) put(dx, y, dz, B.pine_leaves);
            rad = y > th ? 1 : rad === 1 ? 2 : (th - y) % 2 === 0 ? 1 : 2;
          }
          continue;
        }
        const birch = bi === BIRCH || (bi === FOREST && rnd() < 0.12);
        const log = birch ? B.birch_log : B.oak_log, leaf = birch ? B.birch_leaves : B.oak_leaves;
        const th = (birch ? 5 : 4) + ((rnd() * 3) | 0);
        for (let i = 1; i <= th; i++) put(0, i, 0, log, true);
        for (let dy = th - 2; dy <= th + 1; dy++) {
          const rr = dy >= th ? 1 : 2;
          for (let dz = -rr; dz <= rr; dz++)
            for (let dx = -rr; dx <= rr; dx++) {
              if (Math.abs(dx) === rr && Math.abs(dz) === rr && (dy === th + 1 || rnd() < 0.55)) continue;
              put(dx, dy, dz, leaf);
            }
        }
      }

    // ore veins
    const rnd = mulberry32((Math.imul(chunk.cx, 341873128) ^ Math.imul(chunk.cz, 132897987) ^ this.seed) | 0);
    for (const [name, veins, size, lo, hi] of ORES) {
      const id = B[name];
      for (let v = 0; v < veins; v++) {
        let x = (rnd() * 16) | 0, y = lo + ((rnd() * (hi - lo)) | 0), z = (rnd() * 16) | 0;
        for (let k = 0; k < size; k++) {
          if (x >= 0 && x < 16 && z >= 0 && z < 16 && y > 1 && y < CH) { const i = (y << 8) | (z << 4) | x; if (blocks[i] === B.stone) blocks[i] = id; }
          const d = (rnd() * 6) | 0;
          if (d === 0) x++; else if (d === 1) x--; else if (d === 2) y++; else if (d === 3) y--; else if (d === 4) z++; else z--;
        }
      }
    }
  }

  /** A dry-land spawn point near the origin. */
  findSpawn() {
    for (let r = 0; r < 4000; r += 12)
      for (let a = 0; a < 8; a++) {
        const x = Math.round(Math.cos(a * 0.785) * r), z = Math.round(Math.sin(a * 0.785) * r);
        this.column(x, z);
        if (this.h > SEA + 1 && this.h < 90 && this.biome !== DESERT && !this.cave(x, this.h, z)) return [x + 0.5, this.h + 1, z + 0.5];
      }
    this.column(0, 0);
    return [0.5, Math.max(this.h, SEA) + 2, 0.5];
  }
}
