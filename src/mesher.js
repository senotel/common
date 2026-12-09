// Turns chunk voxels into quads with smooth lighting and ambient occlusion.
// Vertex layout (20 bytes): f32 x,y,z | u8 u*16, v*16, layer, shade | u8 sky, block, ao, flag
import { B, OPAQUE, TYPE, AOCAST, CULLSAME, BLEND, FACE_TEX, CUBE, CROSS, TORCH, LIQUID } from './blocks.js';
import { CH } from './worldgen.js';
import { hash3 } from './noise.js';

export class Builder {
  constructor(cap = 2048) { this.alloc(cap); this.n = 0; }
  alloc(cap) {
    const old = this.u;
    this.cap = cap; this.buf = new ArrayBuffer(cap * 20);
    this.f = new Float32Array(this.buf); this.u = new Uint8Array(this.buf);
    if (old) this.u.set(old);
  }
  v(x, y, z, u, v, layer, shade, sky, blk, ao, flag) {
    if (this.n >= this.cap) this.alloc(this.cap * 2);
    const n = this.n++, fo = n * 5, bo = n * 20 + 12, f = this.f, b = this.u;
    f[fo] = x; f[fo + 1] = y; f[fo + 2] = z;
    b[bo] = u; b[bo + 1] = v; b[bo + 2] = layer; b[bo + 3] = shade;
    b[bo + 4] = sky; b[bo + 5] = blk; b[bo + 6] = ao; b[bo + 7] = flag;
  }
  get quads() { return this.n >> 2; }
  bytes() { return this.u.subarray(0, this.n * 20); }
}

export const FACES = [
  { n: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], shade: 158 },
  { n: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], shade: 158 },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 255 },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 128 },
  { n: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], shade: 205 },
  { n: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], shade: 205 },
];
const UV = [[0, 16], [16, 16], [16, 0], [0, 0]];

const PW = 18, DY = PW * PW, PH = CH + 2;
const PB = new Uint8Array(PW * PW * PH), PL = new Uint8Array(PW * PW * PH);
const DELTA = [1, DY, PW];
const NOFF = FACES.map((f) => f.n[0] + f.n[1] * DY + f.n[2] * PW);
const AOT = FACES.map((f) => f.c.map((c) => {
  const ax = [0, 1, 2].filter((a) => f.n[a] === 0);
  const s1 = (c[ax[0]] * 2 - 1) * DELTA[ax[0]], s2 = (c[ax[1]] * 2 - 1) * DELTA[ax[1]];
  return [s1, s2, s1 + s2];
}));

function fillPad(world, c) {
  PB.fill(0); PL.fill(15);
  PB.fill(B.bedrock, 0, DY); PL.fill(0, 0, DY);
  for (let dz = -1; dz <= 1; dz++)
    for (let dx = -1; dx <= 1; dx++) {
      const n = world.chunkAt(c.cx + dx, c.cz + dz);
      if (!n) continue;
      const x0 = dx < 0 ? 15 : 0, x1 = dx > 0 ? 0 : 15, z0 = dz < 0 ? 15 : 0, z1 = dz > 0 ? 0 : 15;
      const nb = n.blocks, nl = n.light;
      for (let y = 0; y < CH; y++)
        for (let z = z0; z <= z1; z++) {
          const src = (y << 8) | (z << 4), dst = (y + 1) * DY + (z + dz * 16 + 1) * PW + dx * 16 + 1;
          if (dx === 0) { PB.set(nb.subarray(src, src + 16), dst); PL.set(nl.subarray(src, src + 16), dst); }
          else for (let x = x0; x <= x1; x++) { PB[dst + x] = nb[src + x]; PL[dst + x] = nl[src + x]; }
        }
    }
}

const ao4 = [0, 0, 0, 0], sk4 = [0, 0, 0, 0], bl4 = [0, 0, 0, 0];

export function meshChunk(world, chunk, A, T) {
  A.n = 0; T.n = 0;
  fillPad(world, chunk);
  const wx0 = chunk.cx << 4, wz0 = chunk.cz << 4;
  for (let y = 0; y < CH; y++)
    for (let z = 0; z < 16; z++) {
      let i = (y + 1) * DY + (z + 1) * PW + 1;
      for (let x = 0; x < 16; x++, i++) {
        const id = PB[i];
        if (!id) continue;
        const type = TYPE[id];
        if (type === CUBE) {
          const out = BLEND[id] ? T : A;
          for (let f = 0; f < 6; f++) {
            const ni = i + NOFF[f], nb = PB[ni];
            if (OPAQUE[nb] || (nb === id && CULLSAME[id])) continue;
            const F = FACES[f], t = AOT[f], lf = PL[ni], sf = lf & 15, bf = lf >> 4;
            for (let k = 0; k < 4; k++) {
              const o = t[k], b1 = PB[ni + o[0]], b2 = PB[ni + o[1]], b3 = PB[ni + o[2]];
              const a1 = AOCAST[b1], a2 = AOCAST[b2];
              ao4[k] = a1 && a2 ? 0 : 3 - a1 - a2 - AOCAST[b3];
              const l1 = OPAQUE[b1] ? lf : PL[ni + o[0]], l2 = OPAQUE[b2] ? lf : PL[ni + o[1]];
              const l3 = OPAQUE[b3] || (OPAQUE[b1] && OPAQUE[b2]) ? lf : PL[ni + o[2]];
              sk4[k] = (sf + (l1 & 15) + (l2 & 15) + (l3 & 15)) * 4.25;
              bl4[k] = (bf + (l1 >> 4) + (l2 >> 4) + (l3 >> 4)) * 4.25;
            }
            const layer = FACE_TEX[id * 6 + f];
            const flip = ao4[0] + ao4[2] + (sk4[0] + sk4[2] + bl4[0] + bl4[2]) / 64 < ao4[1] + ao4[3] + (sk4[1] + sk4[3] + bl4[1] + bl4[3]) / 64 ? 1 : 0;
            for (let j = 0; j < 4; j++) {
              const k = (j + flip) & 3, c = F.c[k];
              out.v(x + c[0], y + c[1], z + c[2], UV[k][0], UV[k][1], layer, F.shade, sk4[k], bl4[k], ao4[k] * 85, 0);
            }
          }
        } else if (type === LIQUID) {
          const out = BLEND[id] ? T : A, layer = FACE_TEX[id * 6];
          const top = PB[i + DY] === id ? 1 : 0.875, flag = top < 1 && id === B.water ? 2 : 0;
          for (let f = 0; f < 6; f++) {
            const ni = i + NOFF[f], nb = PB[ni];
            if (nb === id || (OPAQUE[nb] && !(f === 2 && top < 1))) continue;
            const F = FACES[f], l = OPAQUE[nb] ? PL[i] : PL[ni];
            const sky = (l & 15) * 17, blk = id === B.lava ? 255 : (l >> 4) * 17;
            for (let k = 0; k < 4; k++) {
              const c = F.c[k], yy = c[1] ? top : 0;
              out.v(x + c[0], y + yy, z + c[2], UV[k][0], f === 2 || f === 3 ? UV[k][1] : 16 - yy * 16, layer, F.shade, sky, blk, 255, c[1] ? flag : 0);
            }
          }
        } else if (type === CROSS) {
          const layer = FACE_TEX[id * 6], l = PL[i], sky = (l & 15) * 17, blk = (l >> 4) * 17;
          const jx = (hash3(wx0 + x, y, wz0 + z, 7) - 0.5) * 0.3, jz = (hash3(wx0 + x, y, wz0 + z, 8) - 0.5) * 0.3;
          const X0 = x + 0.12 + jx, X1 = x + 0.88 + jx, Z0 = z + 0.12 + jz, Z1 = z + 0.88 + jz;
          const quad = (ax, az, bx, bz) => {
            A.v(ax, y, az, 0, 16, layer, 235, sky, blk, 255, 0); A.v(bx, y, bz, 16, 16, layer, 235, sky, blk, 255, 0);
            A.v(bx, y + 1, bz, 16, 0, layer, 235, sky, blk, 255, 1); A.v(ax, y + 1, az, 0, 0, layer, 235, sky, blk, 255, 1);
          };
          quad(X0, Z0, X1, Z1); quad(X1, Z1, X0, Z0); quad(X0, Z1, X1, Z0); quad(X1, Z0, X0, Z1);
        } else if (type === TORCH) {
          box(A, x + 7 / 16, y, z + 7 / 16, 2 / 16, 10 / 16, FACE_TEX[id * 6], (PL[i] & 15) * 17, 255);
        }
      }
    }
}

/** Thin post used for torches: a w*h*w box textured from the middle strip of the tile. */
function box(out, x, y, z, w, hgt, layer, sky, blk) {
  for (let f = 0; f < 6; f++) {
    const F = FACES[f];
    for (let k = 0; k < 4; k++) {
      const c = F.c[k];
      let u, v;
      if (f === 2 || f === 3) { u = 7 + UV[k][0] / 8; v = 6 + UV[k][1] / 8; }
      else { u = 7 + UV[k][0] / 8; v = UV[k][1] ? 16 : 6; }
      out.v(x + c[0] * w, y + c[1] * hgt, z + c[2] * w, u, v, layer, 255, sky, blk, 255, 0);
    }
  }
}

/** Free-standing unit cube (held item, break overlay, icons). */
export function cubeMesh(out, layers, x, y, z, s, sky, blk, grow = 0) {
  for (let f = 0; f < 6; f++) {
    const F = FACES[f];
    for (let k = 0; k < 4; k++) {
      const c = F.c[k];
      out.v(x + c[0] * s + (c[0] * 2 - 1) * grow, y + c[1] * s + (c[1] * 2 - 1) * grow, z + c[2] * s + (c[2] * 2 - 1) * grow, UV[k][0], UV[k][1], layers[f], F.shade, sky, blk, 255, 0);
    }
  }
}
