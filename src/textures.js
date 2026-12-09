// Procedural 16x16 pixel art for every block and item. Nothing is loaded from disk:
// every tile is painted from hash noise at startup.

const S = 16;
const lerp = (a, b, t) => a + (b - a) * t;

function h(x, y, s = 0) {
  x = ((x % S) + S) % S; y = ((y % S) + S) % S;
  let n = Math.imul(((x + 1) * 73856093) ^ ((y + 1) * 19349663) ^ ((s + 1) * 83492791), 0x27d4eb2d);
  n ^= n >>> 15; n = Math.imul(n, 0x85ebca6b); n ^= n >>> 13; n = Math.imul(n, 0xc2b2ae35); n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}
function vn(x, y, cell, s) {
  const P = S / cell, fx = x / cell, fy = y / cell;
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  let tx = fx - x0, ty = fy - y0;
  tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
  const g = (i, j) => h(((i % P) + P) % P, ((j % P) + P) % P, s + 57);
  return lerp(lerp(g(x0, y0), g(x0 + 1, y0), tx), lerp(g(x0, y0 + 1), g(x0 + 1, y0 + 1), tx), ty);
}
const q = (v, n) => Math.floor(v * n) / n;
const sh = (c, k) => [c[0] * k, c[1] * k, c[2] * k, c[3] ?? 255];
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), 255];
const CLEAR = [0, 0, 0, 0];
function vor(x, y, n, s) {
  let d1 = 1e9, d2 = 1e9, id = 0;
  for (let i = 0; i < n; i++) {
    const px = h(i, 0, s) * S, py = h(i, 1, s) * S;
    let dx = Math.abs(x + 0.5 - px), dy = Math.abs(y + 0.5 - py);
    if (dx > 8) dx = 16 - dx; if (dy > 8) dy = 16 - dy;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < d1) { d2 = d1; d1 = d; id = i; } else if (d < d2) d2 = d;
  }
  return { id, edge: d2 - d1 };
}

const T = {};

// ---- terrain ----
const STONE = [128, 130, 136];
const stone = (x, y) => sh(STONE, 0.8 + q(vn(x, y, 4, 1) * 0.55 + h(x, y, 2) * 0.45, 5) * 0.38);
T.stone = stone;
const cobble = (x, y) => {
  const v = vor(x, y, 8, 11);
  if (v.edge < 1.3) return sh([66, 68, 74], 0.9 + h(x, y, 3) * 0.2);
  return sh([124, 126, 130], 0.78 + h(v.id, 5, 12) * 0.4 + h(x, y, 4) * 0.08);
};
T.cobble = cobble;
T.mossy_cobble = (x, y) => {
  const c = cobble(x, y);
  return vn(x, y, 4, 21) + h(x, y, 22) * 0.25 > 0.68 ? sh([78, 128, 62], 0.8 + h(x, y, 23) * 0.4) : c;
};
const DIRT = [122, 86, 58];
const dirt = (x, y) => (h(x, y, 31) > 0.95 ? sh([150, 140, 128], 1) : sh(DIRT, 0.8 + q(h(x, y, 30), 4) * 0.36));
T.dirt = dirt;
const GRASS = [96, 158, 68];
const grass = (x, y) => sh(GRASS, 0.8 + q(vn(x, y, 4, 40) * 0.5 + h(x, y, 41) * 0.5, 5) * 0.42);
T.grass_top = grass;
T.grass_side = (x, y) => {
  const d = 2 + Math.floor(h(x, 0, 42) * 3);
  if (y < d) return grass(x, y);
  if (y === d && h(x, 1, 43) > 0.5) return sh(GRASS, 0.66);
  return dirt(x, y);
};
const snow = (x, y) => sh([236, 243, 250], 0.94 + q(h(x, y, 50), 3) * 0.07);
T.snow = snow;
T.snowy_side = (x, y) => {
  const d = 2 + Math.floor(h(x, 0, 51) * 3);
  return y < d ? snow(x, y) : y === d && h(x, 1, 52) > 0.5 ? sh([196, 208, 222], 1) : dirt(x, y);
};
const SAND = [224, 208, 152];
T.sand = (x, y) => sh(SAND, 0.9 + q(h(x, y, 60), 4) * 0.14);
T.sandstone = (x, y) => sh([212, 194, 138], (y === 0 ? 1.06 : y === 5 || y === 11 || y === 15 ? 0.84 : 0.94) + h(x, y, 61) * 0.07 + (y > 5 && y < 11 ? 0.04 : 0));
T.sandstone_top = (x, y) => sh([216, 200, 144], 0.95 + h(x, y, 62) * 0.08);
T.gravel = (x, y) => {
  const v = vor(x, y, 16, 70);
  const base = h(v.id, 2, 71) > 0.5 ? [136, 130, 126] : [112, 110, 114];
  return sh(base, (v.edge < 0.7 ? 0.72 : 0.9) + h(x, y, 72) * 0.2);
};
T.clay = (x, y) => sh([152, 162, 176], 0.9 + q(vn(x, y, 4, 80), 4) * 0.14 + h(x, y, 81) * 0.04);
T.bedrock = (x, y) => sh([62, 62, 70], 0.45 + q(vn(x, y, 4, 90) * 0.5 + h(x, y, 91) * 0.5, 4) * 1.0);
T.basalt = (x, y) => sh([52, 46, 62], 0.75 + h(x, 0, 92) * 0.35 + h(x, y, 93) * 0.18);
T.ice = (x, y) => [...sh([164, 208, 246], (x + 2 * y) % 11 === 0 || (x * 3 + y) % 13 === 0 ? 1.1 : 0.94 + h(x, y, 95) * 0.06).slice(0, 3), 205];
T.water = (x, y) => [...sh([44, 104, 206], 0.88 + vn(x, y, 8, 96) * 0.2).slice(0, 3), 168];
T.lava = (x, y) => mix([196, 52, 8], [255, 214, 64], q(vn(x, y, 4, 98) * 0.75 + h(x, y, 99) * 0.25, 5));

// ---- wood ----
const WOOD = {
  oak: { bark: [102, 78, 50], wood: [178, 142, 88], leaf: [58, 126, 48] },
  birch: { bark: [218, 216, 206], wood: [214, 196, 142], leaf: [112, 158, 66] },
  pine: { bark: [70, 50, 36], wood: [130, 92, 58], leaf: [38, 92, 62] },
};
let ws = 100;
for (const [name, c] of Object.entries(WOOD)) {
  const s = (ws += 10);
  T[name + '_log'] = (x, y) => {
    if (name === 'birch' && h(x >> 2, y, s) > 0.8) return sh([58, 54, 50], 0.9 + h(x, y, s + 1) * 0.3);
    return sh(c.bark, 0.76 + h(x, 0, s + 2) * 0.3 + h(x, y >> 1, s + 3) * 0.14);
  };
  T[name + '_log_top'] = (x, y) => {
    const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
    return d > 6.5 ? sh(c.bark, 0.8 + h(x, y, s + 4) * 0.2) : sh(c.wood, 0.82 + (Math.floor(d) % 2) * 0.16 + h(x, y, s + 5) * 0.05);
  };
  T[name + '_planks'] = (x, y) => {
    const b = y >> 2;
    if (y % 4 === 3) return sh(c.wood, 0.66);
    if (x === (b * 5 + 3) % 16) return sh(c.wood, 0.74);
    return sh(c.wood, 0.88 + h(x >> 2, b, s + 6) * 0.14 + h(x, y, s + 7) * 0.05);
  };
  T[name + '_leaves'] = (x, y) => (h(x, y, s + 8) < (name === 'pine' ? 0.1 : 0.16) ? CLEAR : sh(c.leaf, 0.7 + q(h(x, y, s + 9), 4) * 0.55));
}
T.cactus = (x, y) => (h(x, y, 140) > 0.94 ? [226, 230, 190, 255] : sh([72, 142, 64], (x % 4 === 1 ? 0.72 : 0.95) + h(x, y, 141) * 0.1));
T.cactus_top = (x, y) => sh([92, 160, 78], 0.85 + (Math.floor(Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5))) % 3 === 0 ? 0.14 : 0) + h(x, y, 142) * 0.06);
T.thatch = (x, y) => sh([204, 172, 72], 0.8 + (((x + y * 2) >> 1) & 1) * 0.22 + h(x, y, 143) * 0.1);

// ---- ores & metal ----
const ore = (col, s) => (x, y) => (vn(x, y, 4, s) > 0.56 && h(x, y, s + 1) > 0.3 ? sh(col, 0.78 + h(x, y, s + 2) * 0.45) : stone(x, y));
T.coal_ore = ore([40, 40, 46], 150);
T.copper_ore = ore([214, 124, 74], 160);
T.iron_ore = ore([208, 172, 142], 170);
T.gold_ore = ore([248, 208, 62], 180);
T.crystal_ore = ore([96, 232, 220], 190);
const plate = (col, s) => (x, y) => {
  if (x === 0 || y === 0) return sh(col, 1.14);
  if (x === 15 || y === 15) return sh(col, 0.68);
  return sh(col, 0.9 + ((x + y) % 8 < 2 ? 0.1 : 0) + h(x, y, s) * 0.08);
};
T.copper_block = plate([212, 124, 76], 200);
T.iron_block = plate([212, 214, 220], 201);
T.gold_block = plate([246, 206, 66], 202);
T.crystal_block = (x, y) => sh([104, 224, 214], 0.72 + (((x + y) >> 2) & 1) * 0.2 + (((x - y + 16) >> 2) & 1) * 0.16);

// ---- crafted ----
T.glass = (x, y) => {
  if (x === 0 || y === 0 || x === 15 || y === 15) return [206, 228, 238, 255];
  if ((x + y === 9 && x > 2 && x < 7) || (x + y === 20 && x > 9 && x < 13)) return [255, 255, 255, 255];
  return CLEAR;
};
T.brick = (x, y) => {
  const r = y >> 2, o = (r & 1) * 4;
  if (y % 4 === 3 || (x + o) % 8 === 7) return sh([192, 186, 174], 0.95 + h(x, y, 210) * 0.08);
  return sh([166, 86, 66], 0.84 + h((x + o) >> 3, r, 211) * 0.26 + h(x, y, 212) * 0.07);
};
const stoneBrick = (x, y) => {
  const r = y >> 3, o = (r & 1) * 8;
  if (y % 8 === 7 || (x + o) % 16 === 15) return sh([82, 84, 90], 1);
  return sh([138, 140, 146], (y % 8 === 0 ? 1.08 : 0.92) + h(x, y, 220) * 0.1);
};
T.stone_brick = stoneBrick;
const oakPlank = (x, y) => T.oak_planks(x, y);
T.bookshelf = (x, y) => {
  if (y < 2 || y > 13 || y === 7 || y === 8) return oakPlank(x, y);
  const row = y > 8 ? 1 : 0;
  if (h(x, row, 230) > 0.86) return [40, 30, 22, 255];
  const pal = [[170, 58, 52], [58, 96, 160], [74, 138, 82], [196, 160, 70], [122, 78, 146], [206, 204, 190]];
  const c = pal[Math.floor(h(x, row, 231) * pal.length)];
  if ((y === 2 || y === 9) && h(x, row, 232) > 0.5) return [40, 30, 22, 255];
  return sh(c, y === 4 || y === 11 ? 1.2 : 0.95);
};
T.workbench_top = (x, y) => {
  if (x === 0 || y === 0 || x === 15 || y === 15) return sh(WOOD.pine.wood, 0.8);
  if (x % 5 === 0 || y % 5 === 0) return sh(WOOD.oak.wood, 0.78);
  return sh(WOOD.oak.wood, 0.96 + h(x, y, 240) * 0.08);
};
T.workbench_side = (x, y) => {
  if (y < 3) return sh(WOOD.pine.wood, y === 2 ? 0.7 : 0.95);
  if (x > 2 && x < 13 && y > 5 && y < 13) return x === 3 || x === 12 || y === 6 || y === 12 ? sh(WOOD.pine.wood, 0.75) : sh(WOOD.oak.wood, 1.05 + h(x, y, 241) * 0.05);
  return oakPlank(x, y);
};
T.kiln = (x, y) => {
  if (x > 3 && x < 12 && y > 6 && y < 14) {
    if (y > 11) return mix([220, 80, 20], [255, 220, 90], h(x, y, 250));
    return x === 4 || x === 11 || y === 7 ? [52, 48, 50, 255] : [26, 22, 24, 255];
  }
  return stoneBrick(x, y);
};
T.lamp = (x, y) => {
  if (x === 0 || y === 0 || x === 15 || y === 15) return [98, 66, 38, 255];
  const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)) / 8;
  const c = mix([255, 240, 170], [222, 156, 62], d);
  return x === 7 || x === 8 || y === 7 || y === 8 ? sh(c, 0.82) : c;
};
T.torch = (x, y) => {
  if (x < 7 || x > 8) return CLEAR;
  if (y === 6) return [255, 246, 176, 255];
  if (y === 7) return [255, 196, 70, 255];
  if (y > 7) return sh([118, 82, 46], x === 8 ? 0.78 : 1);
  return CLEAR;
};
const CLOTH = { white: [232, 232, 228], red: [186, 58, 52], orange: [226, 132, 46], yellow: [236, 206, 66], green: [84, 146, 62], blue: [58, 96, 186], purple: [132, 72, 170], black: [42, 42, 48] };
for (const [n, c] of Object.entries(CLOTH)) T['cloth_' + n] = (x, y) => sh(c, 0.86 + ((x + y) & 1) * 0.1 + h(x, y, 260) * 0.08);

// ---- plants ----
T.tall_grass = (x, y) => {
  if (h(x, 1, 270) < 0.3) return CLEAR;
  const hh = 4 + Math.floor(h(x, 0, 271) * 10);
  return y >= 16 - hh ? sh([88, 156, 64], 0.75 + h(x, y, 272) * 0.45) : CLEAR;
};
const flower = (petal, core, shape) => (x, y) => {
  if ((x === 7 || x === 8) && y > 7) return sh([64, 132, 56], x === 8 ? 0.8 : 1);
  if ((x === 6 && y === 12) || (x === 9 && y === 11) || (x === 5 && y === 11)) return [78, 148, 64, 255];
  const dx = Math.abs(x - 7.5), dy = Math.abs(y - 5);
  if (dx < 1 && dy < 1) return core;
  const inside = shape === 0 ? dx * dx + dy * dy < 9 : shape === 1 ? (dx < 1 && dy < 3.5) || (dy < 1 && dx < 3.5) || dx + dy < 3 : dy < 3 && dx < 1.5 + (y - 3) * 0.6;
  return inside ? sh(petal, 0.85 + h(x, y, 280) * 0.3) : CLEAR;
};
T.flower_red = flower([214, 62, 58], [60, 30, 30, 255], 0);
T.flower_yellow = flower([246, 212, 66], [198, 120, 40, 255], 1);
T.flower_blue = flower([92, 128, 232], [232, 236, 255, 255], 2);
T.mushroom = (x, y) => {
  if ((x === 7 || x === 8) && y > 10) return [226, 216, 190, 255];
  const w = y === 8 ? 2 : y === 9 ? 3 : y === 10 ? 4 : 0;
  if (w && Math.abs(x - 7.5) < w) return h(x, y, 290) > 0.8 ? [236, 226, 206, 255] : sh([178, 78, 62], 0.9 + h(x, y, 291) * 0.2);
  return CLEAR;
};
T.dry_bush = (x, y) => {
  if (y < 5) return CLEAR;
  const k = (15 - y) >> 1;
  if (x === 7 || x === 7 - k || x === 8 + k || (h(x, y, 300) > 0.9 && Math.abs(x - 7.5) < k)) return sh([134, 98, 56], 0.8 + h(x, y, 301) * 0.4);
  return CLEAR;
};

// ---- break stages ----
for (let s = 0; s < 6; s++)
  T['crack_' + s] = (x, y) => {
    const v = vor(x, y, 6, 310);
    return v.edge < (s + 1) * 0.42 && h(x, y, 311) < 0.55 + s * 0.09 ? [10, 10, 14, 190] : CLEAR;
  };

// ---- item icons ----
T.i_stick = (x, y) => ((x + y === 15 || x + y === 16) && x > 2 && x < 13 ? sh([134, 96, 54], x + y === 16 ? 0.75 : 1) : CLEAR);
T.i_coal = (x, y) => (Math.hypot(x - 7.5, y - 8) < 4.4 + h(x, y, 320) * 1.6 ? sh([46, 46, 54], 0.7 + q(h(x, y, 321), 3) * 0.8) : CLEAR);
const ingot = (c) => (x, y) => {
  if (y < 5 || y > 10) return CLEAR;
  const o = (10 - y) * 0.7;
  if (x < 2 + o || x > 10 + o) return CLEAR;
  return sh(c, y < 7 ? 1.12 : y === 10 ? 0.66 : 0.9);
};
T.i_copper_ingot = ingot([216, 128, 80]);
T.i_iron_ingot = ingot([214, 216, 222]);
T.i_gold_ingot = ingot([248, 208, 70]);
T.i_crystal = (x, y) => {
  const dx = x - 7.5, dy = y - 7.5;
  if (Math.abs(dx) + Math.abs(dy) * 0.8 > 5.5) return CLEAR;
  return sh([104, 230, 220], (dx < 0 ? 1.1 : 0.82) * (dy < 0 ? 1.08 : 0.88));
};
T.i_fiber = (x, y) => {
  if (y < 3 || y > 13) return CLEAR;
  for (let k = 0; k < 3; k++) if (x === 5 + k * 3 + Math.round(Math.sin(y * 0.6 + k) * 1.3)) return sh([150, 186, 96], 0.85 + k * 0.1);
  return CLEAR;
};
T.i_apple = (x, y) => {
  if (x === 8 && (y === 3 || y === 4)) return [96, 66, 40, 255];
  if ((x === 9 || x === 10) && y === 3) return [86, 156, 66, 255];
  const d = Math.hypot(x - 7.5, y - 9.5);
  if (d > 4.6) return CLEAR;
  return (x === 5 || x === 6) && y === 7 ? [246, 150, 140, 255] : sh([206, 54, 48], d > 3.6 ? 0.78 : 1);
};
const TIER_COL = { wood: [176, 138, 84], stone: [142, 144, 150], copper: [218, 130, 82], iron: [222, 224, 230], crystal: [100, 232, 222] };
const HEADS = {
  pick: (x, y) => { const d = Math.hypot(x - 5, y - 10); return d > 6.2 && d < 8.4 && x > 3 && y < 12 && x + (15 - y) > 12; },
  axe: (x, y) => x >= 8 && x <= 13 && y >= 1 && y <= 7 && x - y < 10 && !(x > 11 && y > 5) && x + y > 10,
  shovel: (x, y) => x >= 9 && x <= 13 && y >= 2 && y <= 6 && !(x === 9 && y === 2) && !(x === 13 && y === 6) && x + y > 12,
};
for (const [t, c] of Object.entries(TIER_COL))
  for (const [k, head] of Object.entries(HEADS))
    T[`i_${t}_${k}`] = (x, y) => {
      if (head(x, y)) return sh(c, !head(x - 1, y) || !head(x, y - 1) ? 1.12 : !head(x + 1, y) || !head(x, y + 1) ? 0.7 : 0.94);
      const s = x + y;
      if ((s === 15 || s === 16) && x >= 2 && x <= 10) return sh([124, 88, 50], s === 16 ? 0.76 : 1);
      return CLEAR;
    };

export function makeTiles() {
  const names = Object.keys(T);
  const canvases = {};
  const pixels = new Uint8Array(S * S * 4 * names.length);
  names.forEach((name, i) => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(S, S);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const p = T[name](x, y), o = (y * S + x) * 4;
        img.data[o] = Math.max(0, Math.min(255, p[0]));
        img.data[o + 1] = Math.max(0, Math.min(255, p[1]));
        img.data[o + 2] = Math.max(0, Math.min(255, p[2]));
        img.data[o + 3] = p[3] ?? 255;
      }
    ctx.putImageData(img, 0, 0);
    pixels.set(img.data, i * S * S * 4);
    canvases[name] = c;
  });
  return { names, canvases, pixels, size: S };
}
