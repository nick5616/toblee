// All sound is synthesised here with oscillators: your wings, a small music
// box in three-four time (naturally), and the silence a Round carries with it.
import { clamp, pick } from './math';

const BPM = 88, BEAT = 60 / BPM;
const CHORDS: Record<string, number[][]> = {
  gold: [[50, 57, 62, 66, 69], [47, 54, 59, 62, 66], [43, 50, 55, 59, 62], [45, 52, 57, 61, 64]],
  hive: [[43, 50, 55, 59, 66], [40, 47, 55, 59, 62], [45, 52, 57, 60, 64], [38, 50, 57, 62, 66]],
  dusk: [[47, 54, 59, 62, 66], [43, 50, 54, 59, 62], [40, 47, 55, 59, 64], [42, 49, 57, 61, 64]],
};
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode; private music!: GainNode; private filt!: BiquadFilterNode; private wet!: GainNode; private sfx!: GainNode;
  private wing: { g: GainNode; o: OscillatorNode[]; f: BiquadFilterNode } | null = null;
  private next = 0; private beat = 0;
  mood: keyof typeof CHORDS = 'gold';
  on = true;
  /** Wing volume. A real bee is loud up close; most people do not want that for an hour. */
  wings = 0.2;
  start(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    try { this.ctx = new AudioContext(); } catch { return; }
    const c = this.ctx, comp = c.createDynamicsCompressor();
    this.master = c.createGain(); this.master.gain.value = this.on ? 0.8 : 0;
    this.master.connect(comp).connect(c.destination);
    const len = c.sampleRate * 3, ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3; }
    const rev = c.createConvolver(); rev.buffer = ir;
    this.wet = c.createGain(); this.wet.gain.value = 0.5; this.wet.connect(rev).connect(this.master);
    this.filt = c.createBiquadFilter(); this.filt.type = 'lowpass'; this.filt.frequency.value = 5000;
    this.music = c.createGain(); this.music.gain.value = 0.5; this.music.connect(this.filt); this.filt.connect(this.master); this.filt.connect(this.wet);
    this.sfx = c.createGain(); this.sfx.gain.value = 0.6; this.sfx.connect(this.master); this.sfx.connect(this.wet);
    // wings: two detuned saws, softened until they purr
    const g = c.createGain(), f = c.createBiquadFilter(), lp = c.createBiquadFilter();
    g.gain.value = 0; f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 0.8; lp.type = 'lowpass'; lp.frequency.value = 900;
    const o = [0, 7, -9].map((det) => { const q = c.createOscillator(); q.type = 'sawtooth'; q.detune.value = det; q.frequency.value = 130; q.connect(f); q.start(); return q; });
    f.connect(lp).connect(g).connect(this.master);
    this.wing = { g, o, f };
    this.next = c.currentTime + 0.2;
  }
  mute(m: boolean): void { this.on = !m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05); }
  private pluck(m: number, t: number, v: number, out: AudioNode, len = 1.8, bright = 3): void {
    const c = this.ctx!;
    for (const [k, a, d] of [[1, 1, len], [bright, 0.22, len * 0.3], [5.4, 0.07, 0.08]]) {
      const o = c.createOscillator(), g = c.createGain();
      o.type = k === 1 ? 'triangle' : 'sine'; o.frequency.value = hz(m) * k; // triangle waves, of course
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * a, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(out); o.start(t); o.stop(t + d + 0.05);
    }
  }
  private pad(notes: number[], t: number, len: number): void {
    const c = this.ctx!;
    for (const n of notes) {
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'triangle'; o.frequency.value = hz(n); o.detune.value = Math.random() * 10 - 5;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + len * 0.4); g.gain.linearRampToValueAtTime(0, t + len * 1.15);
      o.connect(g).connect(this.music); o.start(t); o.stop(t + len * 1.2);
    }
  }
  /** speed 0..1.5; dread 0..1 (a Round nearby empties the air). */
  update(speed: number, dread: number, inside: boolean): void {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const t = c.currentTime;
    if (this.wing) {
      this.wing.g.gain.setTargetAtTime((0.035 + 0.055 * clamp(speed, 0, 1.4)) * (1 - dread * 0.55) * this.wings, t, 0.12);
      this.wing.o.forEach((o) => o.frequency.setTargetAtTime(112 + speed * 62, t, 0.15));
      this.wing.f.frequency.setTargetAtTime(330 + speed * 420, t, 0.15);
    }
    this.music.gain.setTargetAtTime(0.5 * (1 - dread) ** 2, t, 0.5);
    this.filt.frequency.setTargetAtTime(dread > 0.1 ? 5000 - 4600 * dread : inside ? 2400 : 6000, t, 0.4);
    if (this.next < t - 1) this.next = t + 0.1;
    while (this.next < t + 0.3) {
      const bar = Math.floor(this.beat / 3), inBar = this.beat % 3, set = CHORDS[this.mood], ch = set[Math.floor(bar / 2) % set.length], at = this.next;
      if (this.beat % 6 === 0) { this.pad(ch.slice(0, 4), at, BEAT * 6); this.pluck(ch[0] - 0, at, 0.16, this.music, 2.6); }
      const p = inBar === 0 ? 0.55 : 0.42;
      if (Math.random() < p) this.pluck(pick(ch.slice(2)) + 12, at, 0.10 + Math.random() * 0.05, this.music);
      if (Math.random() < 0.3) this.pluck(pick(ch.slice(2)) + (Math.random() < 0.3 ? 24 : 12), at + BEAT / 2, 0.07, this.music);
      if (Math.random() < 0.13) for (let i = 0; i < 3; i++) this.pluck(ch[2 + i] + 12, at + (BEAT / 3) * i, 0.07, this.music, 1.2);
      this.beat++; this.next += BEAT;
    }
  }
  private step = 0;
  sip(): void { if (!this.ctx) return; const s = [62, 66, 69, 74, 78, 81, 86]; this.pluck(s[this.step++ % s.length] + 12, this.ctx.currentTime, 0.09, this.sfx, 0.7, 2); }
  resetSip(): void { this.step = 0; }
  chime(kind: 'good' | 'great' | 'soft' | 'bad' | 'law' | 'talk'): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, n = { good: [74, 78, 81], great: [74, 78, 81, 86, 90, 93], soft: [69, 74], bad: [57, 53, 50], law: [66, 73, 78, 85], talk: [81 + Math.floor(Math.random() * 6), 84 + Math.floor(Math.random() * 6)] }[kind];
    n.forEach((m, i) => this.pluck(m, t + i * (kind === 'talk' ? 0.06 : 0.09), kind === 'talk' ? 0.05 : 0.14, this.sfx, kind === 'talk' ? 0.25 : 1.6));
  }
  noise(len: number, f0: number, f1: number, v: number, q = 0.8): void {
    const c = this.ctx; if (!c) return;
    const b = c.createBuffer(1, c.sampleRate * len, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    s.buffer = b; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + len * 0.15); g.gain.linearRampToValueAtTime(0, t + len);
    s.connect(f).connect(g).connect(this.sfx); s.start();
  }
  whoosh(): void { this.noise(2.2, 200, 1800, 0.5, 1.4); }
  bolt(): void { this.noise(0.7, 5000, 90, 1.4, 0.5); this.noise(1.6, 160, 50, 1.2, 0.7); }
  buzz(): void {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime;
    for (let i = 0; i < 3; i++) { const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.setValueAtTime(190, t + i * 0.16); o.frequency.linearRampToValueAtTime(330, t + i * 0.16 + 0.12); f.type = 'lowpass'; f.frequency.value = 1300; g.gain.setValueAtTime(0, t + i * 0.16); g.gain.linearRampToValueAtTime(0.16, t + i * 0.16 + 0.03); g.gain.linearRampToValueAtTime(0, t + i * 0.16 + 0.14); o.connect(f).connect(g).connect(this.sfx); o.start(t + i * 0.16); o.stop(t + i * 0.16 + 0.2); }
  }
}
