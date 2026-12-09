// Synthesised sound effects (filtered noise bursts + blips). No audio files.
const MAT = {
  stone: [900, 1.2, 0.09], wood: [520, 2.5, 0.1], dirt: [380, 0.8, 0.1], grass: [1400, 0.6, 0.08],
  sand: [2400, 0.5, 0.12], glass: [3800, 5, 0.07], cloth: [300, 0.7, 0.09],
};

export class Audio {
  constructor() { this.ctx = null; this.volume = 0.7; }
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { this.ctx = new AC(); } catch { return false; }
    const n = this.ctx.sampleRate * 0.5, buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    return true;
  }
  burst(freq, qv, dur, gain, type = 'bandpass') {
    if (!this.volume || !this.ensure()) return;
    const c = this.ctx, t = c.currentTime, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = this.noise; src.playbackRate.value = 0.8 + Math.random() * 0.4;
    f.type = type; f.frequency.value = freq * (0.85 + Math.random() * 0.3); f.Q.value = qv;
    g.gain.setValueAtTime(gain * this.volume, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(c.destination);
    src.start(t, Math.random() * 0.3, dur + 0.02);
  }
  tone(freq, dur, gain, to) {
    if (!this.volume || !this.ensure()) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(gain * this.volume, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  dig(mat) { const m = MAT[mat] || MAT.stone; this.burst(m[0], m[1], m[2] * 1.6, 0.5); }
  hit(mat) { const m = MAT[mat] || MAT.stone; this.burst(m[0], m[1], m[2], 0.2); }
  place(mat) { const m = MAT[mat] || MAT.stone; this.burst(m[0] * 0.7, m[1], m[2], 0.45); this.tone(150, 0.06, 0.15, 90); }
  step(mat) { const m = MAT[mat] || MAT.stone; this.burst(m[0] * 0.8, m[1], 0.07, 0.12); }
  click() { this.tone(660, 0.05, 0.12, 520); }
  pop() { this.tone(520, 0.08, 0.12, 880); }
  hurt() { this.tone(220, 0.18, 0.3, 110); }
  splash() { this.burst(1200, 0.4, 0.35, 0.3, 'lowpass'); }
  eat() { this.burst(700, 2, 0.08, 0.3); setTimeout(() => this.burst(600, 2, 0.08, 0.3), 120); }
}
