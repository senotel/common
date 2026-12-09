// First-person controller: AABB collision, walking, sprinting, swimming, flying.
import { B, SOLID } from './blocks.js';

const HW = 0.3, HEIGHT = 1.8;
export const EYE = 1.62;

export class Player {
  constructor() {
    this.x = 0; this.y = 80; this.z = 0;
    this.vx = 0; this.vy = 0; this.vz = 0;
    this.yaw = 0; this.pitch = 0;
    this.onGround = false; this.flying = false; this.inWater = false; this.headWater = false; this.inLava = false;
    this.health = 20; this.air = 10;
    this.fallPeak = 0; this.bob = 0; this.bobAmt = 0; this.stepDist = 0;
    this.sprint = false;
  }

  collides(w, x, y, z) {
    const x0 = Math.floor(x - HW), x1 = Math.floor(x + HW), y0 = Math.floor(y), y1 = Math.floor(y + HEIGHT), z0 = Math.floor(z - HW), z1 = Math.floor(z + HW);
    for (let by = y0; by <= y1; by++) for (let bz = z0; bz <= z1; bz++) for (let bx = x0; bx <= x1; bx++) if (SOLID[w.getBlock(bx, by, bz)]) return true;
    return false;
  }

  /** Would a solid block at (bx,by,bz) overlap the player? */
  overlaps(bx, by, bz) {
    return bx + 1 > this.x - HW && bx < this.x + HW && by + 1 > this.y && by < this.y + HEIGHT && bz + 1 > this.z - HW && bz < this.z + HW;
  }

  /**
   * input: {f, s (strafe), jump, down, sprint}. Returns events {landed: fallDistance, step: bool}.
   */
  update(dt, input, w, canFly) {
    const ev = { fall: 0, step: false };
    if (!canFly) this.flying = false;
    const feet = w.getBlock(Math.floor(this.x), Math.floor(this.y + 0.4), Math.floor(this.z));
    const head = w.getBlock(Math.floor(this.x), Math.floor(this.y + EYE), Math.floor(this.z));
    this.inWater = feet === B.water || feet === B.lava;
    this.inLava = feet === B.lava;
    this.headWater = head === B.water;

    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    let wx = -sin * input.f + cos * input.s, wz = -cos * input.f - sin * input.s;
    const len = Math.hypot(wx, wz);
    if (len > 1) { wx /= len; wz /= len; }
    this.sprint = input.sprint && input.f > 0 && !input.down;
    let speed = this.flying ? (this.sprint ? 22 : 10.5) : this.inWater ? 2.6 : input.down ? 1.4 : this.sprint ? 5.7 : 4.3;
    const k = this.flying ? 6 : this.onGround ? 12 : this.inWater ? 4 : 2.2;
    const a = Math.min(1, k * dt);
    this.vx += (wx * speed - this.vx) * a; this.vz += (wz * speed - this.vz) * a;

    if (this.flying) {
      const ty = (input.jump ? 1 : 0) - (input.down ? 1 : 0);
      this.vy += (ty * 9 - this.vy) * Math.min(1, 8 * dt);
    } else if (this.inWater) {
      this.vy -= 8 * dt;
      this.vy *= Math.max(0, 1 - 2.5 * dt);
      if (input.jump) this.vy += (3.2 - this.vy) * Math.min(1, 6 * dt);
    } else {
      this.vy -= 29 * dt;
      if (this.vy < -70) this.vy = -70;
      if (input.jump && this.onGround) { this.vy = 8.6; this.onGround = false; }
    }

    // move, one axis at a time, in sub-steps small enough never to tunnel
    const steps = Math.max(1, Math.ceil((Math.max(Math.abs(this.vx), Math.abs(this.vy), Math.abs(this.vz)) * dt) / 0.4));
    const sdt = dt / steps;
    const wasGround = this.onGround;
    let hit = false;
    for (let i = 0; i < steps; i++) {
      const dy = this.vy * sdt;
      this.y += dy;
      if (this.collides(w, this.x, this.y, this.z)) {
        if (dy < 0) { this.y = Math.floor(this.y) + 1; hit = true; } else this.y = Math.floor(this.y + HEIGHT) - HEIGHT - 1e-4;
        this.vy = 0;
      }
      const dx = this.vx * sdt;
      this.x += dx;
      if (this.collides(w, this.x, this.y, this.z)) { this.x = dx > 0 ? Math.floor(this.x + HW) - HW - 1e-4 : Math.floor(this.x - HW) + 1 + HW + 1e-4; this.vx = 0; }
      const dz = this.vz * sdt;
      this.z += dz;
      if (this.collides(w, this.x, this.y, this.z)) { this.z = dz > 0 ? Math.floor(this.z + HW) - HW - 1e-4 : Math.floor(this.z - HW) + 1 + HW + 1e-4; this.vz = 0; }
    }
    this.onGround = hit || (wasGround && this.vy === 0 && this.collides(w, this.x, this.y - 0.05, this.z));
    if (this.onGround && this.flying) this.flying = false;

    // fall tracking
    if (this.onGround || this.inWater || this.flying) {
      if (this.onGround && !wasGround) ev.fall = this.fallPeak - this.y;
      this.fallPeak = this.y;
    } else if (this.y > this.fallPeak) this.fallPeak = this.y;

    // view bob + footsteps
    const hs = Math.hypot(this.vx, this.vz);
    const moving = this.onGround && hs > 0.5;
    this.bobAmt += ((moving ? Math.min(1, hs / 4.3) : 0) - this.bobAmt) * Math.min(1, 8 * dt);
    if (moving) { this.bob += hs * dt * 1.9; this.stepDist += hs * dt; if (this.stepDist > 2.1) { this.stepDist = 0; ev.step = true; } }
    return ev;
  }
}
