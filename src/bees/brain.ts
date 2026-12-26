// The other bees. Each one has a temperament, a memory of flower patches that
// can be wrong or out of date, and an opinion of you. Nothing is broadcast:
// news of a good patch travels only when someone flies there, comes home and
// dances about it, or tells a friend in the air.
//
// Every bee re-decides roughly once a second by scoring what it could do now
// (utility AI) and taking the best. All decisions use only what that bee knows.
import * as THREE from 'three';
import { angleDiff, clamp, damp, pick, smooth, TAU } from '../core/math';
import type { Flower, Flowers, Patch } from '../world/flowers';
import { col, HIVES, regionAt, SPECIES } from '../world/places';
import { pushOut, type Hive } from '../world/scenery';
import { surfaceAt } from '../world/terrain';
import { combSpot, confine, hivePath, STATION } from '../hive/interior';
import type { BeeLook } from './model';
import type { Round } from './round';
import { CHAT, TOBLERONE } from '../game/lore';
import { newBond, type Bond } from '../game/bonds';

export interface Memory { est: number; at: number; from: string }
export type State = 'forage' | 'sip' | 'home' | 'explore' | 'flee' | 'rally' | 'follow' | 'chat' | 'play' | 'deposit' | 'fan' | 'dance' | 'watch' | 'nap' | 'leave' | 'tube';
export interface World {
  time: number; clock: number; flowers: Flowers; hives: Hive[]; bees: Bee[]; rounds: Round[];
  player: { pos: THREE.Vector3; vel: THREE.Vector3; where: 'wild' | 'hive' | 'tube'; hive: number; load: number; yaw: number };
  /** Honey a home bee just finished. */
  onHoney: (b: Bee, amount: number) => void;
  /** A bee went where the player's dance pointed; was it worth it? */
  onTip: (b: Bee, good: boolean) => void; playerName: () => string;
  onSip: (b: Bee, f: Flower) => void;
}
const V = new THREE.Vector3(), W = new THREE.Vector3(), NAV = new THREE.Vector3();
const CAP = 9;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export class Bee {
  pos = new THREE.Vector3(); vel = new THREE.Vector3();
  yaw = Math.random() * TAU; pitch = 0; roll = 0;
  where: 'wild' | 'hive' = 'hive';
  state: State = 'nap';
  trait = { bold: Math.random(), social: Math.random(), curious: Math.random(), care: 0.5 + Math.random() * 0.5 };
  bond: Bond = newBond(); load = 0; sp = 0; stun = 0; phase = Math.random(); grip = 0;
  mem = new Map<number, Memory>();
  say = ''; sayT = 0; sayMax = 1;
  followT = 0; tubeT = 0;
  readonly look: BeeLook;
  private think = Math.random(); private timer = 0; private goal = new THREE.Vector3(); private flower: Flower | null = null;
  private pal: Bee | null = null; private danced = 0; private rallyTo: Round | null = null; private slot = 0; private wob = Math.random() * 99;
  best: number | null = null;
  /** Holding on to a comb: the direction it faces. */
  cling: THREE.Vector3 | null = null; heading = Math.random() * TAU; private spot: { p: THREE.Vector3; n: THREE.Vector3 } | null = null;
  /** In a conversation: hold this spot, face this way. */
  chat: { pos: THREE.Vector3; yaw: number } | null = null; talking = 0; private door = 0;

  constructor(readonly id: number, readonly name: string, readonly hive: number) {
    const h = HIVES[hive];
    this.look = { base: col(h.base).offsetHSL((Math.random() - 0.5) * 0.025, 0, (Math.random() - 0.5) * 0.08), stripe: col(h.stripe), shape: h.shape };
    this.timer = Math.random() * 14;
    this.pos.set((Math.random() - 0.5) * 16, -14 + Math.random() * 22, 14 + Math.random() * 24);
  }
  get trust(): number { return this.bond.t; }
  set trust(v: number) { this.bond.t = clamp(v); }
  get met(): boolean { return this.bond.talks + this.bond.framed > 0; }
  speak(s: string, t = 4): void { this.say = s; this.sayT = this.sayMax = Math.max(t * 1.4, 2 + s.length / 13); }
  remember(p: number, est: number, clock: number, from: string): void {
    const m = this.mem.get(p);
    if (!m || m.at < clock - 0.01) this.mem.set(p, { est, at: clock, from });
  }
  /** What this bee believes a patch is worth now: memories regrow, and fade. */
  belief(p: Patch, clock: number): number {
    const m = this.mem.get(p.id);
    if (!m) return 0;
    const age = clock - m.at;
    return clamp(m.est + age / 110) * SPECIES[p.species].value * Math.exp(-age / 420);
  }
  bestPatch(w: World): Patch | null {
    let b: Patch | null = null, s = 0.0008;
    const h = w.hives[this.hive].center;
    for (const id of this.mem.keys()) {
      const p = w.flowers.patches[id], d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z) * (this.where === 'hive' ? 0 : 1) + (this.where === 'hive' ? Math.hypot(p.x - h.x, p.z - h.z) : 0);
      const v = this.belief(p, w.clock) * Math.min(1.4, p.flowers.length / 10) / (d + 90);
      if (v > s) { s = v; b = p; }
    }
    return b;
  }
  mood(w: World): string {
    if (Math.random() < 0.24) return pick(TOBLERONE);
    if (this.state === 'nap') return pick(CHAT.sleepy);
    if (w.time > 0.82) return pick(CHAT.dusk);
    if (this.load > CAP * 0.7) return pick(CHAT.loaded);
    const t = this.trait, top = Math.max(t.bold, t.social, t.curious, 1 - t.bold);
    return pick(top === t.bold ? CHAT.bold : top === t.social ? CHAT.social : top === t.curious ? CHAT.curious : CHAT.shy);
  }
  /** Someone buzzed for help. Whether they come depends on nerve and on you. */
  hear(r: Round, fromPlayer: boolean, already: number): boolean {
    if (this.where !== 'wild' || this.stun > 0 || this.state === 'rally') return false;
    if (this.trait.bold * 0.6 + (fromPlayer ? this.trust * 0.6 : 0.15) + already * 0.18 + (this.state === 'follow' ? 0.5 : 0) < 0.42) return false;
    this.state = 'rally'; this.rallyTo = r; this.slot = already; this.timer = 16;
    this.speak(pick(['Coming!', 'On it!', 'Corner up!', 'Frame it!']), 2.5);
    return true;
  }
  hit(): void { this.stun = 3; this.load = 0; this.state = 'home'; this.speak(pick(['My corners!', 'Ow. Smooth.', 'It took all of it!']), 3); }

  private decide(w: World): void {
    const day = w.time, late = smooth(0.74, 0.9, day), t = this.trait;
    if (this.where === 'hive') {
      if (this.load > 0) { this.state = 'deposit'; return; }
      if (late > 0.3) { if (this.state !== 'nap') this.spot = combSpot(); this.state = 'nap'; this.timer = 20; return; }
      const dancer = w.bees.find((b) => b !== this && b.where === 'hive' && b.hive === this.hive && b.state === 'dance');
      if (dancer && !['watch', 'dance'].includes(this.state) && t.social + t.curious > 0.7) { this.state = 'watch'; this.pal = dancer; this.timer = 5; return; }
      if (['dance', 'fan', 'deposit', 'leave', 'nap', 'watch'].includes(this.state) && this.timer > 0) return;
      if (this.state === 'watch') { this.state = 'leave'; this.timer = 12; return; }
      if (Math.random() < 0.3) { this.state = 'nap'; this.spot = combSpot(); this.timer = 9 + Math.random() * 8; return; } // a look round the cells
      if (t.care > 0.8 && Math.random() < 0.25) { this.state = 'fan'; this.timer = 6; return; }
      this.state = 'leave'; this.timer = 12;
      return;
    }
    // out in the world
    const threat = w.rounds.find((r) => r.alive && r.pos.distanceTo(this.pos) < 46);
    if (this.state === 'rally') { if (this.timer > 0 && this.rallyTo?.alive) return; this.rallyTo = null; }
    if (threat) {
      const near = w.bees.filter((b) => b.where === 'wild' && b !== this && b.pos.distanceTo(threat.pos) < 55);
      if (t.bold > 0.72 && near.length >= 2) { // brave ones start it themselves
        this.state = 'rally'; this.rallyTo = threat; this.slot = 0; this.timer = 14; this.speak('Three of us! Frame it!', 3);
        let k = 1; for (const b of near) if (b.hear(threat, false, k)) k++;
        return;
      }
      if (threat.pos.distanceTo(this.pos) < 20 + 26 * (1 - t.bold)) { if (this.state !== 'flee') this.speak(pick(['It went quiet!', 'Round!', 'Nope nope nope']), 2.5); this.state = 'flee'; this.timer = 3; return; }
    }
    if (this.state === 'flee' && this.timer > 0) return;
    if (this.state === 'follow') { if (this.followT > 0 && late < 0.8 && w.player.where === 'wild') return; this.followT = 0; this.speak('That was nice. Going home!', 3); }
    if (this.load >= CAP || late > 0.35 - this.load * 0.02) { this.state = 'home'; return; }
    if (['sip', 'chat', 'play'].includes(this.state) && this.timer > 0) return;
    if (t.social > 0.55 && Math.random() < 0.16 * t.social) {
      const pal = w.bees.find((b) => b !== this && b.where === 'wild' && b.pos.distanceTo(this.pos) < 26 && b.stun <= 0 && ['forage', 'explore', 'home'].includes(b.state));
      if (pal) {
        const play = t.curious > 0.5 && Math.random() < 0.5;
        this.state = play ? 'play' : 'chat'; this.pal = pal; this.timer = play ? 6 : 4;
        if (!play && Math.random() < 0.12) { this.speak('Toblerone.', 3); pal.speak('Toblerone.', 5); } // nothing more needs saying
        else if (!play) { // gossip is real: each learns the other's best patch
          const a = this.bestPatch(w), b = pal.bestPatch(w);
          if (a) pal.remember(a.id, this.mem.get(a.id)!.est, this.mem.get(a.id)!.at, this.name);
          if (b) this.remember(b.id, pal.mem.get(b.id)!.est, pal.mem.get(b.id)!.at, pal.name);
          this.speak(a ? `${cap(SPECIES[a.species].name)}s in ${regionAt(a.x, a.z).name}!` : pick(CHAT.social), 3.5);
        }
        return;
      }
    }
    const p = this.bestPatch(w), worth = p ? this.belief(p, w.clock) : 0;
    if (!p || (worth < 0.5 && Math.random() < t.curious)) {
      const h = w.hives[this.hive].center, known = w.flowers.patches.filter((q) => !this.mem.has(q.id));
      const c = known.length ? known.sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z))[Math.floor(Math.random() ** 2 * Math.min(known.length, 5 + t.curious * 22))] : pick(w.flowers.patches);
      this.state = 'explore'; this.goal.set(c.x, surfaceAt(c.x, c.z) + 14, c.z); this.timer = 40;
    } else { this.state = 'forage'; this.goal.set(p.x, surfaceAt(p.x, p.z) + 11, p.z); this.flower = null; }
  }

  private seek(goal: THREE.Vector3, speed: number, dt: number, arrive = 4): number {
    const real = goal.distanceTo(this.pos), to = this.where === 'hive' ? hivePath(this.pos, goal, NAV) : goal;
    V.subVectors(to, this.pos);
    const d = V.length();
    V.multiplyScalar((speed * clamp(d / arrive, 0.05, 1)) / Math.max(d, 0.01));
    this.vel.lerp(V, damp(this.where === 'hive' ? 1.6 : 2.6, dt));
    return real;
  }
  update(dt: number, w: World): void {
    this.think -= dt; this.timer -= dt; this.sayT -= dt; this.followT -= dt; this.wob += dt;
    let grip = 0;
    this.talking = Math.max(0, this.talking - dt);
    if (this.chat) { // face to face: hold still, mostly
      this.cling = null; this.stun = 0; this.think = 1; this.timer = Math.max(this.timer, 2);
      this.pos.lerp(V.copy(this.chat.pos).setY(this.chat.pos.y + Math.sin(this.wob * 1.7) * 0.12), damp(4, dt)); this.vel.set(0, 0, 0);
      this.yaw += angleDiff(this.yaw, this.chat.yaw) * damp(7, dt);
      const k = Math.min(1, this.talking * 3);
      this.pitch += (Math.sin(this.wob * 11) * 0.11 * k - this.pitch) * damp(14, dt); this.roll += (Math.sin(this.wob * 2.1) * 0.10 + Math.sin(this.wob * 6.3) * 0.09 * k - this.roll) * damp(9, dt);
      this.grip += (0 - this.grip) * damp(6, dt);
      return;
    }
    if (this.state !== 'nap') this.cling = null;
    if (this.tubeT > 0) { // in the pipes
      this.tubeT -= dt;
      if (this.tubeT <= 0) {
        const h = w.hives[this.hive], m = this.door;
        if (this.where === 'wild') { this.where = 'hive'; this.pos.copy(STATION.exits[m]).multiplyScalar(0.9).setY(STATION.exits[m].y); this.vel.copy(STATION.exits[m]).setY(0).normalize().multiplyScalar(-12).setY(1); this.state = this.load > 0 ? 'deposit' : 'nap'; this.spot = combSpot(); this.timer = 8; }
        else { this.where = 'wild'; this.pos.copy(h.mouths[m].pos); this.vel.copy(h.mouths[m].dir).multiplyScalar(20); this.state = 'forage'; this.timer = 0; }
        this.think = 0;
      }
      return;
    }
    if (this.stun > 0) { this.stun -= dt; this.vel.multiplyScalar(1 - 1.5 * dt); this.vel.y += Math.sin(this.wob * 9) * dt * 8; }
    else {
      if (this.think <= 0) { this.think = 0.7 + Math.random() * 0.6; this.decide(w); }
      grip = this.act(dt, w);
    }
    // personal space
    for (const b of w.bees) {
      if (b === this || b.where !== this.where || (this.where === 'hive' && b.hive !== this.hive) || b.tubeT > 0) continue;
      W.subVectors(this.pos, b.pos); const q = W.lengthSq();
      if (q < 9 && q > 1e-4) this.vel.addScaledVector(W, (dt * 7) / q);
    }
    W.subVectors(this.pos, w.player.pos);
    if (w.player.where === this.where && (this.where === 'wild' || w.player.hive === this.hive) && W.lengthSq() < 10) this.vel.addScaledVector(W, (dt * 9) / Math.max(W.lengthSq(), 0.5));
    // a little bee wobble, so nobody flies like a missile
    const sp = this.vel.length();
    if (grip < 0.5) { this.vel.y += Math.sin(this.wob * 3.1 + this.phase * 20) * dt * 5; this.vel.x += Math.cos(this.wob * 2.3 + this.phase * 9) * dt * 4; }
    this.pos.addScaledVector(this.vel, dt);
    if (this.where === 'wild') {
      const g = Math.max(surfaceAt(this.pos.x, this.pos.z), surfaceAt(this.pos.x + this.vel.x * 0.7, this.pos.z + this.vel.z * 0.7)) + (this.state === 'sip' ? 1.3 : 4.5); // short flowers mean flying low
      for (const h of w.hives) if (Math.hypot(h.def.x - this.pos.x, h.def.z - this.pos.z) < 125) pushOut(h, this.pos, 2.5);
      if (this.pos.y < g) { this.vel.y += (g - this.pos.y) * 5 * dt; this.pos.y += (g - this.pos.y) * damp(3, dt); }
    } else confine(this.pos, this.vel);
    if (sp > 0.8) {
      const y = Math.atan2(this.vel.x, this.vel.z), d = angleDiff(this.yaw, y);
      this.yaw += d * damp(5, dt); this.roll += (clamp(-d * 0.9, -0.7, 0.7) - this.roll) * damp(4, dt);
      this.pitch += (clamp(-this.vel.y / Math.max(sp, 6), -0.6, 0.6) - this.pitch) * damp(4, dt);
    }
    this.grip += (grip - this.grip) * damp(6, dt);
  }

  private act(dt: number, w: World): number {
    const SP = 17 + this.trait.bold * 4;
    switch (this.state) {
      case 'forage': case 'explore': {
        const d = this.seek(this.goal, SP, dt, 10);
        if (d < 22) {
          const p = w.flowers.patches.reduce((a, b) => (Math.hypot(a.x - this.goal.x, a.z - this.goal.z) < Math.hypot(b.x - this.goal.x, b.z - this.goal.z) ? a : b));
          if (this.mem.get(p.id)?.from === w.playerName()) w.onTip(this, w.flowers.patchCharge(p) > 0.35);
          this.remember(p.id, w.flowers.patchCharge(p), w.clock, this.name); // seen with own eye
          const f = p.flowers.filter((q) => q.charge > 0.3).sort((a, b) => this.pos.distanceToSquared(V.set(a.x, a.y, a.z)) - this.pos.distanceToSquared(W.set(b.x, b.y, b.z)))[Math.floor(Math.random() * 2)];
          if (f) { this.flower = f; this.state = 'sip'; this.timer = 9; } else this.think = 0;
        }
        return 0;
      }
      case 'sip': {
        const f = this.flower;
        if (!f || f.charge < 0.08 || this.load >= CAP) { this.state = 'forage'; this.timer = 0; this.think = Math.min(this.think, 0.1); if (f) this.goal.set(f.x, f.y, f.z); return 0; }
        const d = this.seek(V.set(f.x, f.y - 0.95, f.z).clone(), 12, dt, 7);
        if (d < 1.3) { this.vel.multiplyScalar(1 - 5 * dt); const got = w.flowers.sip(f, dt * 1.6); if (got > 0) { this.load = Math.min(CAP, this.load + got); this.sp = f.species; if (Math.random() < dt * 5) w.onSip(this, f); } return 1; }
        return 0;
      }
      case 'home': {
        const h = w.hives[this.hive], m = h.mouths.reduce((a, b) => (a.pos.distanceTo(this.pos) < b.pos.distanceTo(this.pos) ? a : b));
        const far = Math.hypot(m.pos.x - this.pos.x, m.pos.z - this.pos.z);
        const d = this.seek(V.copy(m.pos).setY(m.pos.y + Math.min(10, far * 0.08)).clone(), SP * 1.1, dt, 3);
        if (d < 5) { this.tubeT = 1.4 + Math.random(); this.door = h.mouths.indexOf(m); }
        return 0;
      }
      case 'flee': {
        const r = w.rounds.reduce((a, b) => (a.pos.distanceTo(this.pos) < b.pos.distanceTo(this.pos) ? a : b));
        this.seek(W.subVectors(this.pos, r.pos).setY(6).normalize().multiplyScalar(40).add(this.pos).clone(), SP * 1.35, dt); return 0;
      }
      case 'rally': {
        const r = this.rallyTo; if (!r) return 0;
        const a = (this.slot / 3) * TAU + w.clock * 0.9;
        this.seek(new THREE.Vector3(r.pos.x + Math.cos(a) * 10.5, r.pos.y + Math.sin(w.clock * 2 + this.slot) * 1.5, r.pos.z + Math.sin(a) * 10.5), SP * 1.7, dt, 5); return 0;
      }
      case 'follow': {
        const p = w.player, side = this.id % 2 ? 1 : -1;
        const g = new THREE.Vector3(p.pos.x + Math.cos(p.yaw) * 3.6 * side - Math.sin(p.yaw) * 2.6, p.pos.y + 0.9, p.pos.z - Math.sin(p.yaw) * 3.6 * side - Math.cos(p.yaw) * 2.6);
        this.seek(g, Math.max(SP * 1.5, p.vel.length() * 1.15), dt, 7);
        const f = p.vel.length() < 5 ? w.flowers.nearest(this.pos.x, this.pos.y, this.pos.z, 12, 0.4) : null;
        if (f && this.load < CAP) { w.flowers.sip(f, dt); this.load = Math.min(CAP, this.load + dt); this.sp = f.species; }
        return 0;
      }
      case 'chat': { const b = this.pal; if (b) { this.seek(W.subVectors(this.pos, b.pos).setLength(3.2).add(b.pos).clone(), SP, dt); this.yaw += angleDiff(this.yaw, Math.atan2(b.pos.x - this.pos.x, b.pos.z - this.pos.z)) * damp(6, dt); } return 0; }
      case 'play': { const b = this.pal; if (b) { const a = w.clock * 3.4 + this.id; this.seek(new THREE.Vector3(b.pos.x + Math.cos(a) * 5, b.pos.y + Math.sin(a * 0.7) * 3, b.pos.z + Math.sin(a) * 5), SP * 1.6, dt, 2); } return 0; }
      case 'deposit': {
        const a = this.phase * TAU, d = this.seek(new THREE.Vector3(STATION.basin.x + 1 + this.phase * 3, STATION.basin.y + Math.cos(a) * 3.6, STATION.basin.z + Math.sin(a) * 4.5), 12, dt);
        if (d < 3.4) {
          this.load -= dt * 6;
          if (this.load <= 0) {
            this.load = 0; w.onHoney(this, 1);
            const p = this.bestPatch(w);
            this.best = p?.id ?? null;
            const good = p && this.belief(p, w.clock) > 1.1 && w.clock - this.danced > 40;
            if (good) { this.state = 'dance'; this.timer = 7; this.danced = w.clock; this.speak(`${cap(SPECIES[p.species].name)}s! ${regionAt(p.x, p.z).name}!`, 6); }
            else { this.state = 'fan'; this.timer = 3 + this.trait.care * 4; }
          }
        }
        return 0;
      }
      case 'fan': this.seek(new THREE.Vector3(STATION.basin.x + 1, STATION.basin.y + Math.cos(this.phase * TAU) * 5.5, STATION.basin.z + Math.sin(this.phase * TAU) * 6.5), 9, dt); this.yaw += angleDiff(this.yaw, -Math.PI / 2) * damp(5, dt); return 0;
      case 'dance': { // waggle along the bearing, loop back, three-sided
        const p = this.best !== null ? w.flowers.patches[this.best] : null, h = w.hives[this.hive].center;
        const dir = p ? Math.atan2(p.x - h.x, p.z - h.z) : 0, q = (w.clock * 0.55) % 1, tri = [0, TAU / 3, (2 * TAU) / 3, 0], k = Math.floor(q * 3), f = q * 3 - k;
        const c = (i: number) => new THREE.Vector3(Math.sin(dir + tri[i]) * 3.4, 0, Math.cos(dir + tri[i]) * 3.4);
        const g = c(k).lerp(c(k + 1), f).add(STATION.floor); g.y += 0.4; if (k === 0) g.x += Math.sin(w.clock * 34) * 0.4;
        this.seek(g, 14, dt, 1.5);
        for (const b of w.bees) if (b.state === 'watch' && b.pal === this && p) b.remember(p.id, this.mem.get(p.id)?.est ?? 0.7, w.clock, this.name);
        return 0;
      }
      case 'watch': { const a = this.phase * TAU; this.seek(new THREE.Vector3(STATION.floor.x + Math.cos(a) * 8.5, STATION.floor.y + 1.5 + this.phase * 3, STATION.floor.z + Math.sin(a) * 8.5), 10, dt); this.yaw += angleDiff(this.yaw, Math.atan2(STATION.floor.x - this.pos.x, STATION.floor.z - this.pos.z)) * damp(5, dt); return 0; }
      case 'nap': { // legs into the comb, belly to the lane
        const s = this.spot ??= combSpot(), at = W.copy(s.p).addScaledVector(s.n, 1).clone();
        if (this.cling || this.seek(at, 7, dt, 3) < 1.6) { this.cling = s.n; this.vel.set(0, 0, 0); this.pos.lerp(at, damp(4, dt)); this.heading += Math.sin(this.wob * 0.4) * dt * 0.25; return 1; }
        return 0;
      }
      case 'leave': { const k = this.id % 5 < 3 ? 0 : (this.id % 5) - 2, e = STATION.exits[k]; if (this.seek(V.copy(e).clone(), 15, dt, 2) < 4) { this.tubeT = 1.2 + Math.random(); this.door = k; } return 0; }
      default: return 0;
    }
  }
}
