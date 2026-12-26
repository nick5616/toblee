// The Round. It drifts between patches, notices whoever is carrying the most
// pollen, and rolls at them. It cannot be stung. It can be framed: with three
// bees around it, it is pinned, and the queen puts lightning through the frame.
import * as THREE from 'three';
import { clamp, damp, pick } from '../core/math';
import { surfaceAt } from '../world/terrain';
import { createRoundMesh } from '../world/roundMesh';
import { HIVES, SITES } from '../world/places';
import type { World } from './brain';

export const ROUND_R = 5.2;
export class Round {
  readonly mesh = createRoundMesh();
  pos = new THREE.Vector3(); vel = new THREE.Vector3();
  alive = false; hunt = 0; frame = 0; ring: THREE.Vector3[] = [];
  respawn = 30; private goal = new THREE.Vector3(); private wait = 0; private bored = 0; private rest = 0;
  prey: 'player' | number | null = null;
  constructor(readonly index: number) { this.mesh.visible = false; this.mesh.scale.setScalar(ROUND_R); this.respawn = 55 + index * 60; }
  spawn(w: World): void {
    const s = SITES[1];
    // The first one turns up where you are likely to notice the quiet; the rest come from the ring.
    if (this.index === 0) { const p = pick(w.flowers.patches.filter((q) => { const d = Math.hypot(q.x, q.z); return d > 170 && d < 420; })); this.pos.set(p.x + 70, 0, p.z + 40); } else this.pos.set(s.x, 0, s.z);
    this.pos.y = surfaceAt(this.pos.x, this.pos.z) + 9;
    this.alive = true; this.mesh.visible = true; this.frame = 0; this.prey = null; this.rest = 4;
    this.pickGoal(w);
  }
  kill(after = 75): void { this.alive = false; this.mesh.visible = false; this.respawn = after; this.prey = null; this.frame = 0; this.hunt = 0; }
  private pickGoal(w: World): void { const p = pick(w.flowers.patches.filter((q) => HIVES.every((h) => Math.hypot(h.x - q.x, h.z - q.z) > 135) && Math.hypot(q.x - this.pos.x, q.z - this.pos.z) < 420)) ?? w.flowers.patches[20]; this.goal.set(p.x, 0, p.z); }
  /** Returns who got bumped, if anyone. */
  update(dt: number, w: World, day: number): 'player' | number | null {
    if (!this.alive) { this.respawn -= dt; if (this.respawn <= 0 && w.time < 0.93) this.spawn(w); return null; }
    this.rest -= dt;
    // who is around it?
    this.ring = w.bees.filter((b) => b.where === 'wild' && b.state === 'rally' && b.stun <= 0 && b.pos.distanceTo(this.pos) < 15).map((b) => b.pos);
    const pd = w.player.where === 'wild' ? w.player.pos.distanceTo(this.pos) : 1e9;
    if (pd < 17) this.ring.push(w.player.pos);
    const pinned = this.ring.length >= 3;
    this.frame = clamp(this.frame + (pinned ? dt / 2.4 : -dt / 2));
    // choose prey
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = 0.8;
      let best = 0.05; const was = this.prey; this.prey = null;
      if (this.rest <= 0) {
        for (const b of w.bees) { if (b.where !== 'wild' || b.tubeT > 0 || b.stun > 0) continue; const d = b.pos.distanceTo(this.pos), s = d < 80 ? (0.4 + b.load / 9) / (d + 20) * 8 : 0; if (s > best) { best = s; this.prey = b.id; } }
        const s = pd < 95 ? ((0.5 + w.player.load) / (pd + 20)) * 10 : 0;
        if (s > best) this.prey = 'player';
        if (HIVES.some((h) => Math.hypot(h.x - this.pos.x, h.z - this.pos.z) < 125)) this.prey = null; // queens keep the air near home charged
      }
      if (this.prey !== null && was === this.prey) this.bored += 0.8; else this.bored = 0;
      if (this.bored > 22) { this.prey = null; this.rest = 12; this.bored = 0; this.pickGoal(w); }
    }
    const t = this.prey === 'player' ? w.player.pos : typeof this.prey === 'number' ? w.bees[this.prey].pos : null;
    this.hunt += ((t ? 1 : 0) - this.hunt) * damp(2, dt);
    const g = t ? t.clone() : this.goal.clone().setY(surfaceAt(this.pos.x, this.pos.z) + 10);
    if (!t && Math.hypot(this.goal.x - this.pos.x, this.goal.z - this.pos.z) < 15) this.pickGoal(w);
    for (const h of HIVES) { const d = Math.hypot(h.x - this.pos.x, h.z - this.pos.z); if (d < 140) g.set(this.pos.x + (this.pos.x - h.x), g.y, this.pos.z + (this.pos.z - h.z)); }
    const speed = pinned ? 0 : t ? Math.min(27, 19 + day * 0.5) : 9, v = g.sub(this.pos);
    v.setLength(Math.min(speed, v.length() * 2));
    this.vel.lerp(v, damp(pinned ? 6 : 1.1, dt));
    this.pos.addScaledVector(this.vel, dt);
    const f = surfaceAt(this.pos.x, this.pos.z) + ROUND_R + 0.6; if (this.pos.y < f) this.pos.y = f;
    this.mesh.position.copy(this.pos);
    this.mesh.scale.setScalar(ROUND_R * (1 + (pinned ? Math.sin(w.clock * 40) * 0.025 * this.frame : 0)));
    ((this.mesh.material as THREE.ShaderMaterial).uniforms.uHunt).value = this.hunt;
    if (pinned || this.rest > 0) return null;
    if (pd < ROUND_R + 1.1) { this.rest = 9; this.prey = null; return 'player'; }
    for (const b of w.bees) if (b.where === 'wild' && b.tubeT <= 0 && b.stun <= 0 && b.pos.distanceTo(this.pos) < ROUND_R + 0.9) { this.rest = 9; this.prey = null; return b.id; }
    return null;
  }
}
