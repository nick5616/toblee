// The camera during conversations. It films talk the way a film does: over a
// shoulder, close on a face, both in profile, low, high, a slow circle. It cuts
// when the line changes, finds a new angle if a line hangs in the air, stays on
// one side of the pair so nobody swaps places, and skips angles that something
// is standing in front of.
import * as THREE from 'three';

type V = THREE.Vector3;
interface Frame { p: V; look: V; fov: number }
type Shot = (s: V, l: V, dir: V, side: V, t: number) => Frame;
const v = (a: V) => a.clone();
const UP = new THREE.Vector3(0, 1, 0);

/** s is speaking, l is listening, dir points from s to l. t is seconds into the shot. */
const PAIR: Record<string, Shot> = {
  shoulder: (s, l, d, k, t) => ({ p: v(l).addScaledVector(d, 2.1 - t * 0.05).addScaledVector(k, 1.75).addScaledVector(UP, 1.0), look: v(s).addScaledVector(UP, 0.05).addScaledVector(d, 0.3), fov: 40 }),
  close: (s, _l, d, k, t) => ({ p: v(s).addScaledVector(d, 2.9 - t * 0.06).addScaledVector(k, 1.5 - t * 0.05).addScaledVector(UP, 0.15), look: v(s).addScaledVector(UP, 0.08), fov: 37 }),
  low: (s, _l, d, k, t) => ({ p: v(s).addScaledVector(d, 2.5).addScaledVector(k, 2.0 - t * 0.07).addScaledVector(UP, -1.15), look: v(s).addScaledVector(UP, 0.35), fov: 44 }),
  profile: (s, l, d, k, t) => ({ p: v(s).lerp(l, 0.5).addScaledVector(k, 6.4).addScaledVector(d, -1 + t * 0.22).addScaledVector(UP, 0.35), look: v(s).lerp(l, 0.5), fov: 40 }),
  high: (s, l, d, k, t) => ({ p: v(l).addScaledVector(d, 1.6).addScaledVector(k, 2.6 - t * 0.1).addScaledVector(UP, 3.7), look: v(s).lerp(l, 0.25), fov: 46 }),
  circle: (s, l, d, k, t) => { const a = 0.55 + t * 0.13; return { p: v(s).lerp(l, 0.5).addScaledVector(k, Math.sin(a) * 6).addScaledVector(d, Math.cos(a) * 5.4).addScaledVector(UP, 1.1), look: v(s).lerp(l, 0.42), fov: 42 }; },
};
/** The queen is the size of a house, so she gets her own angles. */
const QUEEN: Record<string, Shot> = {
  audience: (s, l, d, k, t) => ({ p: v(l).addScaledVector(d, 4.2 - t * 0.12).addScaledVector(k, 2.2).addScaledVector(UP, -0.6), look: v(s).addScaledVector(UP, 2.4).addScaledVector(d, 4), fov: 58 }),
  eye: (s, _l, d, k, t) => ({ p: v(s).addScaledVector(d, 16.5 - t * 0.35).addScaledVector(k, 5 - t * 0.2).addScaledVector(UP, 2.5), look: v(s).addScaledVector(UP, 1.4).addScaledVector(d, 4), fov: 46 }),
  worm: (s, l, d, k, t) => ({ p: v(l).addScaledVector(d, 1.5).addScaledVector(k, -3.4 + t * 0.12).addScaledVector(UP, -4.2), look: v(s).addScaledVector(UP, 5).addScaledVector(d, 7), fov: 66 }),
  side: (s, l, d, k, t) => ({ p: v(s).lerp(l, 0.72).addScaledVector(k, 10).addScaledVector(d, 1.5 + t * 0.2).addScaledVector(UP, 1), look: v(s).lerp(l, 0.55).addScaledVector(UP, 0.8), fov: 66 }),
};
/** You, seen from where she is. */
const SMALL: Record<string, Shot> = {
  hers: (s, _l, d, k, t) => ({ p: v(s).addScaledVector(d, 7 - t * 0.15).addScaledVector(k, 3.4).addScaledVector(UP, 4.2), look: v(s), fov: 40 }),
  close: PAIR.close, low: PAIR.low,
};

export class Director {
  readonly pos = new THREE.Vector3(); readonly look = new THREE.Vector3(); fov = 45;
  active = false;
  private t = 0; private shot: Shot = PAIR.profile; private name = ''; private sign = 1; private speaker = 0; private still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private a!: () => V; private b!: () => V; private big = false; private clear!: (cam: V, target: V) => number;
  /** a is the other one, b is you. */
  start(a: () => V, b: () => V, queen: boolean, clear: (cam: V, target: V) => number): void {
    this.a = a; this.b = b; this.big = queen; this.clear = clear; this.active = true; this.name = '';
    const k = this.side(1), mid = v(a()).lerp(b(), 0.5); // settle on the side with the better view
    this.sign = clear(v(mid).addScaledVector(k, 6), mid) <= clear(v(mid).addScaledVector(k, -6), mid) ? 1 : -1;
    this.cut(0);
  }
  stop(): void { this.active = false; }
  private side(sign: number): V { return v(this.b()).sub(this.a()).setY(0).normalize().cross(UP).multiplyScalar(-sign); }
  private frame(shot: Shot, t: number): Frame {
    const s = this.speaker ? this.b() : this.a(), l = this.speaker ? this.a() : this.b(), dir = v(l).sub(s).setY(0).normalize();
    const f = shot(s, l, dir, this.side(this.sign), this.still ? 0 : t), aspect = innerWidth / innerHeight;
    const wide = shot === PAIR.profile || shot === PAIR.circle || shot === QUEEN.side, room = aspect < 0.8 ? (shot === PAIR.profile ? 2.5 : wide ? 2 : 1.6) : 1;
    if (room > 1) f.p.sub(f.look).multiplyScalar(room).add(f.look);
    // the words sit along the bottom, so aim a little low to lift faces above them
    f.look.y -= f.p.distanceTo(f.look) * Math.tan((f.fov * Math.PI) / 360) * 0.34;
    return f;
  }
  /** New line, new angle. who: 0 the other one, 1 you. */
  cut(who: 0 | 1): void {
    this.speaker = who;
    const set = this.big ? (who ? SMALL : QUEEN) : PAIR, opts = Object.keys(set).filter((n) => n !== this.name);
    let best = opts[0], bs = 1e9;
    for (const n of opts) {
      const f = this.frame(set[n], 1.5), s = this.clear(f.p, who ? this.b() : this.a()) + Math.random() * 1.2;
      if (s < bs) { bs = s; best = n; }
    }
    this.name = best; this.shot = set[best]; this.t = 0;
  }
  update(dt: number): void {
    this.t += dt;
    if (this.t > 5.5) this.cut(Math.random() < 0.3 ? 1 : 0); // a quiet beat: look at someone else
    const f = this.frame(this.shot, this.t);
    this.pos.copy(f.p); this.look.copy(f.look); this.fov = f.fov;
  }
}
