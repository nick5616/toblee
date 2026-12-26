// The day of a bee: wild, tube, hive, and back again before the Fold.
import * as THREE from 'three';
import { Audio } from '../core/audio';
import { Input } from '../core/input';
import { angleDiff, clamp, damp, lerp, mulberry, pick, smooth } from '../core/math';
import { pickQuality } from '../core/quality';
import { persist, save } from '../core/save';
import { Bee, type World } from '../bees/brain';
import { BeeRenderer, type BeeLook } from '../bees/model';
import { Round, ROUND_R } from '../bees/round';
import { clingMatrix, confine, confineCam, hivePath, Interior, STATION } from '../hive/interior';
import { Tube } from '../hive/tube';
import { Pipeline } from '../render/pipeline';
import { U } from '../render/shared';
import { Flowers, type Flower, type Patch } from '../world/flowers';
import { Pollen, Ribbon } from '../world/fx';
import { Grass } from '../world/grass';
import { col, HIVES, regionAt, SITES, SPECIES, WORLD } from '../world/places';
import { createCrystals, createHives, createSites, createTrees, pushOut, treeSpots, type Hive } from '../world/scenery';
import { createMotes, createSky, setHiveLight, setHour } from '../world/sky';
import { createTerrain, surfaceAt } from '../world/terrain';
import { Closer, STEPS } from './closer';
import { pips, rank, tier } from './bonds';
import { Director } from './director';
import { Planet, type Trip } from './planet';
import { BEE_NAMES, DAY_END, LAWS, QUEEN, QUEEN_NEW, REGION_LINES, TOBLERONE } from './lore';
import { STRIPES, UI, type Mark } from './ui';

const DAY = 400; // seconds of light
type Mode = 'title' | 'intro' | 'wild' | 'tube' | 'hive' | 'night' | 'closer' | 'planet';
interface Auto { get: () => THREE.Vector3; near: number; done: () => void; kind: 'flower' | 'go'; label: string; flower?: () => Flower }
const HONEY = new THREE.Vector3(-12.4, STATION.basin.y, STATION.basin.z); // the open cell itself
const V = new THREE.Vector3(), W = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(), M = new THREE.Matrix4();

export class Game {
  readonly q = pickQuality(save.settings.quality);
  readonly pipe: Pipeline;
  readonly input: Input;
  readonly ui = new UI();
  readonly audio = new Audio();
  readonly cam = new THREE.PerspectiveCamera(68, 1, 0.15, 2600);
  private wild = new THREE.Scene();
  private grass: Grass; readonly flowers = new Flowers(); readonly hives: Hive[];
  private inside: Interior; private closer = new Closer(); private planet = new Planet(); private after: () => void = () => undefined; private nightT = 0;  private director = new Director(); private tube = new Tube();
  private beesR: BeeRenderer; private pollen = new Pollen();
  private field = [new Ribbon(), new Ribbon(), new Ribbon()]; private frame = [new Ribbon(), new Ribbon(), new Ribbon()]; private bolt = new Ribbon(); private boltT = 0;
  readonly bees: Bee[] = []; readonly rounds = [new Round(0), new Round(1), new Round(2)];
  mode: Mode = 'title'; clock = 0; time = 0.12; private real = 0;
  readonly me = {
    pos: new THREE.Vector3(46, 14, 200), vel: new THREE.Vector3(), yaw: Math.PI, pitch: 0, roll: 0, look: { yaw: Math.PI, pitch: 0 },
    load: SPECIES.map(() => 0), belly: 1, grip: 0, stun: 0, hive: 0, safe: 3,
  };
  honey = 0; private raw = 0; private fan = 0; private fanning = false; private missed = false;
  private auto: Auto | null = null; private latched: Flower | null = null; private sipT = 0;
  private seen = new Map<number, number>(); private way: { patch: number; mark: Mark } | null = null; private beam = new Ribbon(); private danceT = 0;
  private tubeRide = { t: 0, len: 2.4, in: true, hive: 0, door: 0 };
  private camPos = new THREE.Vector3(); private camLook = new THREE.Vector3(); private shake = 0; private fade = 0; private dread = 0; private region = '';
  private look: BeeLook = { base: col(HIVES[0].base), stripe: col(STRIPES[save.stripe]), shape: [0, 1, 1] };
  private world: World; private talkTo: Bee | null = null; private throne = new Bee(-1, 'queen', 0); private steps = new Set<string>(); private paused = false;
  private introT = 0; private quotaTold = false;
  /** Conversation: where you hover, which way you face, and the line waiting to be answered. */
  private stand: { pos: THREE.Vector3; yaw: number } | null = null; private beat: { t: number; run: () => void } | null = null; private nod = 0; private deep = 0; private sprinted = 0; private back: Mode = 'wild';

  constructor(canvas: HTMLCanvasElement) {
    this.pipe = new Pipeline(canvas, this.q);
    this.input = new Input(canvas);
    const terrain = createTerrain(), h = createHives();
    this.hives = h.hives;
    this.grass = new Grass(this.q.near, this.q.far);
    const t = this.q.tier;
    this.inside = new Interior(t === 'high' ? 2.8 : t === 'medium' ? 3.4 : 4.2, t === 'high' ? 64 : t === 'medium' ? 30 : 14);
    this.beesR = new BeeRenderer(48 + this.inside.crowd.length, this.q.fur, this.q.tier === 'low' ? 5 : 12);
    this.wild.add(terrain, this.grass.group, this.flowers.group, createTrees(this.q.leaves), createCrystals(), h.group, createSites(), createSky(), createMotes(this.q.motes));
    this.wild.add(...this.rounds.map((r) => r.mesh), ...this.field.map((r) => r.mesh), ...this.frame.map((r) => r.mesh), this.bolt.mesh, this.beam.mesh);
    this.frame.forEach((r) => { r.u.uC.value.set(1, 0.85, 0.45).multiplyScalar(2.2); r.u.uWid.value = 0.12; });
    this.bolt.u.uC.value.set(0.8, 0.9, 1).multiplyScalar(5); this.bolt.u.uWid.value = 1.1; this.bolt.u.uJit.value = 26;
    // The same bees live here every time you come back, with the same names and tempers.
    const who = mulberry(3333), names = BEE_NAMES.map((n) => ({ n, k: who() })).sort((a, b) => a.k - b.k).map((q) => (q.n === save.name ? `Other ${q.n}` : q.n));
    HIVES.forEach((_, hi) => { for (let i = 0; i < (hi ? 6 : 20); i++) this.bees.push(new Bee(this.bees.length, names[this.bees.length % names.length] + (this.bees.length >= names.length ? ' II' : ''), hi)); });
    for (const b of this.bees) { b.trait = { bold: who(), social: who(), curious: who(), care: 0.5 + who() * 0.5 }; b.bond = { ...b.bond, ...save.bonds[b.id] }; save.bonds[b.id] = b.bond; }
    this.sleepOn();
    for (const b of this.bees) if (b.id % 3 === 0) { // a third of them are already out
      const p = this.flowers.patches[[...b.mem.keys()][0]];
      b.where = 'wild'; b.pos.set(p.x + Math.random() * 30 - 15, surfaceAt(p.x, p.z) + 14, p.z + Math.random() * 30 - 15); b.state = 'forage';
    }
    const g = this;
    this.world = {
      get time() { return save.settings.drift ? 0.4 : g.time; }, get clock() { return g.clock; }, flowers: this.flowers, hives: this.hives, bees: this.bees, rounds: this.rounds,
      player: { pos: this.me.pos, vel: this.me.vel, get where() { return g.mode === 'hive' ? 'hive' as const : g.mode === 'wild' ? 'wild' as const : 'tube' as const; }, get hive() { return g.me.hive; }, get load() { return g.carried; }, get yaw() { return g.me.yaw; } },
      onHoney: () => undefined, playerName: () => save.name,
      onTip: (b, good) => { if (good) b.bond.good++; else b.bond.bad++; this.regard(b, good ? 0.07 : -0.05); },
      onSip: (b, f) => { if (b.pos.distanceTo(this.cam.position) < 60 && this.mode === 'wild') this.pollen.emit(V.set(f.x, f.y + 0.7, f.z), W.set(Math.random() - 0.5, -1, Math.random() - 0.5).multiplyScalar(3), col(SPECIES[f.species].pollen), 0.1, 0.7, () => b.pos); },
    };
    this.ui.onChoice = null;
    this.input.bindAct(document.getElementById('bact')!);
    document.getElementById('bcall')!.addEventListener('pointerdown', (e) => { e.preventDefault(); this.input.call = true; });
    document.getElementById('lawok')!.onclick = () => this.ui.dismiss();
    document.getElementById('bclose')!.onclick = () => { this.input.closer = true; };
    document.getElementById('bnote')!.onclick = () => this.openPanel('note');
    document.getElementById('bpause')!.onclick = () => this.openPanel('pause');
    addEventListener('keydown', (e) => { if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat && this.input.enabled && !this.paused) { if (this.talkTo) this.endTalk(); else this.openPanel('pause'); } });
    this.input.onUnlock = () => { if (this.input.enabled && !this.paused) this.openPanel('pause'); }; // Esc with the pointer locked
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.input.enabled) this.openPanel('pause'); });
    addEventListener('resize', () => this.pipe.resize());
    this.audio.on = save.settings.sound; this.audio.wings = save.settings.buzz ? 1 : 0.2;
  }
  /** Change how a bee feels about you, and say so when it crosses a line. */
  private regard(b: Bee, d: number): void {
    const was = tier(b.bond).n; b.trust += d; const now = tier(b.bond);
    if (now.n > was && was > 0) { this.audio.chime('good'); this.ui.tutor(now.n === 4 ? `${b.name} would hold a corner for you now.` : `${b.name} thinks of you as ${now.name} now.`, 5); }
  }
  /** Honey with your name on it. */
  private earn(n: number): void {
    const was = rank(save.honey).n; this.honey += n; save.honey += n; const now = rank(save.honey);
    if (now.n > was) setTimeout(() => { this.audio.chime('great'); this.ui.tutor(`You are a ${now.name} now. That is one more pocket for pollen.`, 6); }, 2200);
  }
  get cap(): number { return 12 + rank(save.honey).n + (this.perk('scalene') ? 8 : 0); }
  get carried(): number { return this.me.load.reduce((a, b) => a + b, 0); }
  get quota(): number { return Math.min(70, 15 + save.day * 5); }
  private perk = (id: string) => (save.friends[id] ?? 0) >= 30;
  private once(k: string, text: string, secs = 7, urgent = false): void { if (this.steps.has(k)) return; this.steps.add(k); if (urgent) this.ui.tutor(text, secs); else this.ui.tip(text); }
  private key(label: string, k: string): string { return this.input.touch ? label : `${label} (${k})`; }
  private tip(desk: string, touch: string): string { return this.input.touch ? touch : desk; }

  /** Overnight, a bee keeps its two best places and forgets the rest; a new one starts with somewhere near home. */
  private sleepOn(): void {
    for (const b of this.bees) {
      const c = this.hives[b.hive].center, P = this.flowers.patches;
      const kept = [...b.mem.entries()].sort((x, y) => y[1].at - x[1].at).slice(0, 2).map(([id, m]) => ({ id, from: m.from }));
      const near = [...P].sort((p, q) => Math.hypot(p.x - c.x, p.z - c.z) - Math.hypot(q.x - c.x, q.z - c.z))[Math.floor(Math.random() * 6)];
      b.mem.clear(); b.remember(near.id, 0.8, this.clock, 'yesterday');
      for (const k of kept) if (k.id !== near.id) b.remember(k.id, 0.7, this.clock, k.from === save.name ? k.from : 'yesterday');
    }
  }

  // ---------------------------------------------------------------- flow
  begin(): void {
    this.audio.start(); this.input.lock();
    if (save.seenIntro) { this.introT = 99; this.startDay(); return; }
    this.orbit('arrive', () => {
      this.mode = 'intro'; this.introT = 0; this.fade = 1;
      this.me.pos.set(46, 20, 236); this.me.yaw = this.me.look.yaw = Math.PI; this.me.vel.set(0, 0, -14);
    });
  }
  /** Leave the ground and watch the planet for a moment, then carry on. */
  private orbit(trip: Trip, after: () => void): void {
    this.mode = 'planet'; this.planet.start(trip); this.after = after; this.ui.hush(); this.ui.skipHint(true); this.ui.cine(''); document.body.classList.add('space');
  }
  private land(): void { const go = this.after; this.after = () => undefined; this.ui.skipHint(false); this.ui.cine(''); document.body.classList.remove('space'); go(); }
  private startDay(): void {
    this.time = save.day === 1 ? 0.1 : 0.02; this.honey = 0; this.raw = 0; this.fan = 0; this.missed = false; this.seen.clear(); this.quotaTold = false;
    this.me.load.fill(0); this.me.belly = 1; this.me.safe = 4; this.region = 'gilt';
    this.ui.hud.hidden = false; this.input.enabled = true; this.ui.cine(''); this.ui.skipHint(false); this.nightT = 0; this.missed = false;
    if (save.seenIntro) { this.mode = 'hive'; this.me.hive = 0; this.enterHive(0, true); } else { this.mode = 'wild'; save.seenIntro = true; persist(); }
    this.rounds.forEach((r, i) => { r.kill(i === 0 ? (save.day === 1 ? 110 : 45) : i === 1 ? (save.day > 2 ? 60 : 1e9) : save.day > 5 ? 90 : 1e9); });
    if (save.day === 1) this.ui.tutor(this.tip('Hold W to fly. Look with the arrow keys or the mouse.', 'Hold a finger anywhere to fly. Drag to steer.'), 8);
    else this.ui.tutor(`Day ${save.day}. ${save.settings.drift ? 'No hurry.' : `The hive needs ${this.quota} honey from you.`}`, 6);
  }
  private intro(dt: number): void {
    const t = (this.introT += dt * 0.72), me = this.me, buds = this.bees.filter((b) => b.hive === 0).slice(0, 5);
    // you and a few friends, flying home low over the grass, seen first through your own eyes
    me.pos.z -= 9.6 * dt; me.pos.x += Math.sin(t * 0.5) * 2 * dt;
    me.pos.y += (surfaceAt(me.pos.x, me.pos.z) + 9 + Math.sin(t * 1.4) * 0.5 - me.pos.y) * damp(2, dt);
    me.yaw = Math.PI + Math.sin(t * 0.5) * 0.12; me.pitch = 0;
    buds.forEach((b, i) => {
      const join = smooth(3 + i * 0.35, 5.5 + i * 0.4, t), side = [-1, 1, -1, 1, 1][i], a = [2.6, 2.9, 5.2, 5.6, 1.4][i];
      b.where = 'wild'; b.tubeT = 0; b.stun = 0;
      const tx = me.pos.x + side * lerp(26, a, join), tz = me.pos.z - lerp(-12, [6.5, 8, 11, 13, 16][i], join), ty = me.pos.y + [0.3, -0.3, 1.3, 0.8, 2][i] + Math.sin(t * 2 + i * 2) * 0.4;
      b.pos.set(tx, ty, tz); b.vel.set(0, 0, -13);
      b.yaw = Math.PI + side * -0.15 + (t > 6.5 ? Math.PI * smooth(6.4 + i * 0.12, 7.2 + i * 0.12, t) * (1 - smooth(9.6, 10.4, t)) * side : 0); // they turn around to look at you
      b.pitch = 0; b.roll = Math.sin(t * 2 + i) * 0.1;
    });
    const L: [number, number, string][] = [[0.6, 3.5, 'You are awake, and you are flying. That is normal.'], [3.7, 6.1, 'These are your friends.'], [6.3, 8.4, 'They are triangles.'], [9.2, 12.2, 'So are you.']], now = L.find((l) => t >= l[0] && t < l[1]);
    this.ui.cine(now ? now[2] : '', now ? 1 - (t - now[0]) / (now[1] - now[0]) : 0); this.ui.skipHint(t < 11);
    const out = smooth(8.5, 10, t), f = V.set(Math.sin(me.yaw), 0, Math.cos(me.yaw));
    const ang = me.yaw + Math.PI + (1 - smooth(11.6, 13.5, t)) * Math.PI * 0.9;
    this.camPos.copy(me.pos).addScaledVector(f, 0.9 * (1 - out)).add(W.set(Math.sin(ang) * 6.2 * out, 0.25 + 1.4 * out, Math.cos(ang) * 6.2 * out));
    this.camLook.copy(me.pos).addScaledVector(f, lerp(14, 0.6, out * (1 - smooth(12, 13.5, t)))).add(W.set(0, 0.35, 0));
    if (t > 8 && !this.steps.has('atoms') && t > 11.6) { this.steps.add('atoms'); this.ui.law('atoms'); }
    if (t > 13.6) { me.look.yaw = me.yaw; me.look.pitch = -0.08; buds.forEach((b) => { b.state = 'explore'; }); this.startDay(); }
  }
  /** Any key, tap or click hurries a scene along. */
  skipIntro(): void { if (this.mode === 'planet' && !this.planet.done && this.planet.t > 0.7) { this.planet.skip(); return; } if (this.mode === 'intro' && this.introT > 0.8 && this.introT < 11) { this.introT = 13.7; } }

  private openPanel(k: 'note' | 'pause'): void {
    if (!this.input.enabled || this.mode === 'night') return;
    this.paused = true; this.input.enabled = false; persist();
    if (k === 'note') this.ui.notebook(() => this.closePanel(), this.bees);
    else this.ui.pause(() => this.closePanel(), (s) => { if (s === 'sound') this.audio.mute(!save.settings.sound); if (s === 'buzz') this.audio.wings = save.settings.buzz ? 1 : 0.2; if (s === 'stripe') this.look.stripe = col(STRIPES[save.stripe]); if (s === 'drift') { if (save.settings.drift) this.rounds.forEach((r) => r.kill(1e9)); else this.rounds[0].kill(40); } });
  }
  private closePanel(): void { if (this.mode === 'night') return; this.paused = false; this.ui.close(); this.input.enabled = true; this.input.lock(); }

  private ride(inward: boolean, hive: number, door = 0): void {
    this.mode = 'tube'; this.tubeRide = { t: 0, len: 2.5, in: inward, hive, door }; this.auto = null; this.latched = null; this.ui.hush(); this.talkTo = null;
    const h = HIVES[hive]; this.tube.enter(col(h.honey), col(h.wax)); setHiveLight(h.honey, h.wax); this.audio.whoosh(); navigator.vibrate?.(60);
    this.fanning = false; this.ui.fan(false); this.ui.hideTutor();
  }
  private enterHive(i: number, morning = false, door = 0): void {
    const h = HIVES[i], me = this.me;
    this.mode = 'hive'; me.hive = i; this.time = Math.max(this.time, 0);
    this.inside.enter(h, i ? 0.5 : clamp(0.18 + save.honey / 900, 0.18, 0.92));
    const e = STATION.exits[door], len = Math.hypot(e.x, e.z);
    me.pos.set(e.x * 0.85, e.y + 2, e.z * 0.85); me.vel.set((-e.x / len) * 17, 3, (-e.z / len) * 17); me.yaw = me.look.yaw = Math.atan2(-e.x, -e.z); me.look.pitch = 0.16;
    this.camPos.set(e.x * 0.97, e.y + 2.5, e.z * 0.97);
    if (morning) { me.pos.set(3, -3, 30); me.vel.set(0, 0.5, -1); this.camPos.set(4, -1.5, 37); }
    this.ui.law('float');
    if (!save.places.includes(h.id)) { save.places.push(h.id); if (i) { this.audio.chime('great'); this.ui.tutor(`${h.name}, hive of the ${h.folk}. ${h.line}`, 9); } persist(); }
    if (this.carried > 0) this.once('deposit', i ? this.tip('Share your pollen at their open cell (G).', 'Share your pollen at their open cell.') : this.tip('Float up to the big open cell to drop your pollen, or press G.', 'Float up to the big open cell to drop your pollen.'));
    this.audio.mood = 'hive';
  }
  private leaveHive(): void {
    const h = this.hives[this.me.hive], m = h.mouths[this.tubeRide.door], me = this.me;
    this.mode = 'wild'; me.pos.copy(m.pos).addScaledVector(m.dir, 3); me.vel.copy(m.dir).multiplyScalar(18).setY(4);
    me.yaw = me.look.yaw = Math.atan2(m.dir.x, m.dir.z); me.look.pitch = 0.05; me.safe = 4; this.camPos.copy(me.pos).addScaledVector(m.dir, -6);
  }

  // ---------------------------------------------------------------- player
  private target(p: THREE.Vector3, dt: number, rate = 3.4): void {
    V.subVectors(p, this.me.pos); const l = this.me.look, d = V.length();
    l.yaw += clamp(angleDiff(l.yaw, Math.atan2(V.x, V.z)) * damp(rate, dt), -3 * dt, 3 * dt);
    l.pitch += (clamp(Math.asin(clamp(V.y / Math.max(d, 0.1), -1, 1)), -0.9, 0.9) - l.pitch) * damp(rate, dt);
  }
  private fly(dt: number): void {
    const me = this.me, i = this.input, l = me.look, hive = this.mode === 'hive';
    i.read(dt);
    l.yaw += i.dx; l.pitch = clamp(l.pitch + i.dy, -1.15, 1.15);
    if (i.stick && Math.abs(i.stick.y) < 0.02) l.pitch *= 1 - damp(0.9, dt);
    if (i.steering && this.auto) { this.auto = null; }
    if (i.keyLook) this.auto = null;
    if (i.keyLook ? !i.keyPitch : false) l.pitch *= 1 - damp(0.9, dt);
    let thrust = i.thrust, boost = i.boost && me.belly > 0.02 && thrust > 0;
    const calm = me.stun > 0 || this.danceT > 0 || !!this.talkTo;
    if (this.auto && !calm) {
      const g = this.auto.get(), d = V.subVectors(g, me.pos).length();
      const aim = hive ? hivePath(me.pos, g, W) : W.copy(g);
      if (!hive && d > 30) { const gy = surfaceAt(me.pos.x + Math.sin(l.yaw) * 22, me.pos.z + Math.cos(l.yaw) * 22) + 9; if (me.pos.y < gy + 4) aim.y = Math.max(aim.y, gy + d * 0.12); for (const t of treeSpots) { const tx = t.x - me.pos.x, tz = t.z - me.pos.z, q = Math.hypot(tx, tz); if (q < 30 && me.pos.y < t.top && Math.sin(l.yaw) * tx + Math.cos(l.yaw) * tz > 0) { const s = Math.sign(Math.cos(l.yaw) * tx - Math.sin(l.yaw) * tz) || 1; aim.x -= Math.cos(l.yaw) * s * 0.6 * d; aim.z += Math.sin(l.yaw) * s * 0.6 * d; } } }
      if (d > this.auto.near) { const to = aim.clone(), flat = Math.hypot(to.x - me.pos.x, to.z - me.pos.z), turn = Math.abs(angleDiff(l.yaw, Math.atan2(to.x - me.pos.x, to.z - me.pos.z))); this.target(to, dt, hive ? 6 : 3.4); thrust = clamp(Math.min(d, to.distanceTo(me.pos) + 2) / 9, 0.16, 1) * (hive && turn > 0.7 && flat > 2 ? 0.12 : 1); boost = d > 120 && me.belly > 0.35; }
      else { const a = this.auto; if (a.kind === 'go') this.auto = null; a.done(); }
    }
    if (calm) { thrust = 0; boost = false; }
    // thrust along the look direction
    const sp = (hive ? 13 : 21) * (this.perk('isosce') ? 1.18 : 1) * (me.belly <= 0 ? 0.62 : 1) * (boost ? 1.85 : 1);
    const cp = Math.cos(l.pitch), want = V.set(Math.sin(l.yaw) * cp, Math.sin(l.pitch), Math.cos(l.yaw) * cp).multiplyScalar(thrust * sp);
    if (!calm) { want.x += -Math.cos(l.yaw) * i.strafe * sp * 0.6; want.z += Math.sin(l.yaw) * i.strafe * sp * 0.6; want.y += i.lift * sp * 0.6; }
    // drink: hold on from underneath
    this.latched = null;
    if (!hive && !this.talkTo && me.stun <= 0 && this.carried < this.cap - 0.01) {
      const f = this.flowers.nearest(me.pos.x, me.pos.y + 0.9, me.pos.z, 4.4, 0.05);
      const aim = this.auto?.flower?.(); // on the way somewhere: other flowers do not get to grab you
      if (f && !(this.auto && f !== aim)) {
        const gentle = !i.steering, y = f.y - 0.95;
        if (gentle) { want.set(f.x - me.pos.x, y - me.pos.y, f.z - me.pos.z).multiplyScalar(4.5); l.pitch *= 1 - damp(2, dt); }
        const got = this.flowers.sip(f, Math.min(this.cap - this.carried, dt * (gentle ? 3.6 : 2)));
        me.load[f.species] += got; me.belly = clamp(me.belly + got * 0.16); this.sipT -= dt;
        if (gentle) this.latched = f;
        if (this.sipT <= 0 && got > 0) {
          this.sipT = 0.11;
          this.pollen.emit(V.set(f.x + Math.random() * 0.6 - 0.3, f.y + 0.6, f.z + Math.random() * 0.6 - 0.3), W.set(Math.random() - 0.5, -0.4, Math.random() - 0.5).multiplyScalar(5), col(SPECIES[f.species].pollen), 0.13, 0.8, () => me.pos);
          this.audio.sip(); if (this.input.touch) navigator.vibrate?.(6);
        }
        this.seen.set(f.patch, this.clock);
        this.ui.law(SPECIES[f.species].name === 'sunflower' ? 'sun' : 'upside');
        if (this.carried > 5) this.ui.law('charge');
        if (this.carried >= this.cap - 0.01) { this.once('full', this.tip(`Full. Press H to glide home to ${HIVES[0].name}, or fly it yourself.`, `Full. Follow the marker home to ${HIVES[0].name}.`), 8); this.audio.chime('good'); this.auto = null; for (let k = 0; k < 5; k++) this.pollen.burst(me.pos, col(SPECIES[f.species].pollen), 3, 5, 0.1); }
      } else this.audio.resetSip();
    }
    me.vel.lerp(want, damp(hive ? 1.15 : this.latched ? 6 : 3.4, dt));
    if (hive) me.vel.y += Math.sin(this.clock * 0.9) * dt * 1.2; else if (!this.latched) me.vel.y += Math.sin(this.clock * 2.6) * dt * 2.6;
    me.pos.addScaledVector(me.vel, dt);
    const moving = me.vel.length();
    if (boost && (this.sprinted += dt) > 5) this.ui.law('muscle');
    if (!save.settings.drift) me.belly = clamp(me.belly - dt * (boost ? 0.085 : 0.0032 + 0.0085 * clamp(thrust)) * (this.perk('right') ? 0.5 : 1) * (hive ? 0.2 : 1));
    if (me.belly < 0.15 && !hive) this.once('hungry', 'You are running low on nectar. Any flower will help.');

    if (hive) confine(me.pos, me.vel);
    else {
      const g = surfaceAt(me.pos.x, me.pos.z) + 1.5; if (me.pos.y < g) { me.pos.y = g; me.vel.y = Math.max(me.vel.y, 2); }
      const ceil = 230; if (me.pos.y > ceil) me.vel.y -= (me.pos.y - ceil) * dt * 4;
      const r = Math.hypot(me.pos.x, me.pos.z); if (r > WORLD) { me.vel.x -= (me.pos.x / r) * (r - WORLD) * dt * 8; me.vel.z -= (me.pos.z / r) * (r - WORLD) * dt * 8; this.once('edge', 'The edge of this face. The wind here has opinions.'); }
      for (const t of treeSpots) { const dx = me.pos.x - t.x, dz = me.pos.z - t.z, d = Math.hypot(dx, dz), k = t.r + 0.9; if (d < k && me.pos.y < t.top - 8) { me.pos.x = t.x + (dx / (d || 1)) * k; me.pos.z = t.z + (dz / (d || 1)) * k; } }
      for (const h of this.hives) if (h.center.distanceTo(me.pos) < h.def.r * 1.8) pushOut(h, me.pos, 2);
      if (me.pos.y > 165) this.ui.law('air'); if (r > WORLD - 40) this.ui.law('bowl');
      // a mouth of a tube will take you if you come close
      me.safe -= dt;
      if (me.safe <= 0 && me.stun <= 0) this.hives.forEach((h, k) => h.mouths.forEach((m, q) => { if (this.mode === 'wild' && m.pos.distanceTo(me.pos) < 5) this.ride(true, k, q); }));
    }
    me.stun = Math.max(0, me.stun - dt);
    // body follows the look, leans into turns
    const face = this.latched ? me.yaw : l.yaw, d = angleDiff(me.yaw, face);
    me.yaw += d * damp(hive ? 5 : 8, dt);
    const spin = me.stun > 0 ? Math.sin(this.clock * 14) * me.stun * 0.7 : 0;
    me.roll += (clamp(-d * 1.1 - i.strafe * 0.35, -0.8, 0.8) + spin - me.roll) * damp(6, dt);
    me.pitch += (clamp(-l.pitch * 0.8 * clamp(moving / 10) + (boost ? 0.22 : 0.06) * clamp(moving / 15), -0.9, 0.9) - me.pitch) * damp(6, dt);
    me.grip += ((this.latched ? 1 : 0) - me.grip) * damp(7, dt);
  }
  private bump(r: Round): void {
    const me = this.me; me.stun = 1.7; this.auto = null; this.shake = 1;
    const lost = Math.ceil(this.carried / 2);
    me.load.forEach((n, s) => { if (n > 0) this.pollen.burst(me.pos, col(SPECIES[s].pollen), Math.round(n * 2.5), 14, 0.17, 1.8); me.load[s] = n / 2; });
    me.vel.subVectors(me.pos, r.pos).setLength(26).setY(9); this.audio.chime('bad'); navigator.vibrate?.([80, 40, 80]); this.ui.law('round');
    this.ui.tutor(lost > 0 ? 'It rolled right over you. Half your pollen is gone.' : 'It rolled right over you.', 5);
  }
  private buzz(): void {
    this.audio.buzz(); navigator.vibrate?.(30);
    const near = this.rounds.filter((r) => r.alive).sort((a, b) => a.pos.distanceTo(this.me.pos) - b.pos.distanceTo(this.me.pos))[0];
    if (!near || near.pos.distanceTo(this.me.pos) > 130) { this.ui.tutor('You buzz. Somebody far away buzzes back.', 3); return; }
    let n = 0;
    for (const b of [...this.bees].sort((a, c) => a.pos.distanceTo(this.me.pos) - c.pos.distanceTo(this.me.pos))) { if (n >= 4) break; if (b.where === 'wild' && b.pos.distanceTo(this.me.pos) < 170 && b.hear(near, true, n)) n++; }
    this.ui.tutor(n >= 2 ? `${n} are coming. Stay close to it and hold the frame.` : n === 1 ? 'One is coming. You need two more corners.' : 'Nobody heard. Bees you have flown with come more often.', 5);
  }
  private framed(r: Round): void {
    this.bolt.set(V.copy(r.pos).add(W.set(30, 170, -20)).clone(), r.pos.clone(), 1); this.boltT = 0.55; this.shake = 1.4;
    for (const s of [0, 1, 4]) this.pollen.burst(r.pos, col(SPECIES[s].pollen), 46, 26, 0.28, 2.2);
    this.audio.bolt(); setTimeout(() => this.audio.chime('great'), 350); navigator.vibrate?.([30, 30, 120]);
    const mine = this.me.pos.distanceTo(r.pos) < 20 && this.mode === 'wild';
    for (const b of this.bees) if (b.state === 'rally') { b.state = 'explore'; if (mine) { b.bond.framed++; this.regard(b, 0.25); } b.speak(pick(['WE ARE A FRAME', 'Corners! Corners!', 'Did you see that?', 'Pi that.']), 4); }
    r.kill();
    if (!mine) return;
    save.popped++; this.ui.law('frame');
    let room = this.cap - this.carried; const add = Math.min(room, 6); this.me.load[4] += add; room -= add;
    this.earn(10); persist();
    this.ui.tutor('Framed. The hive felt that. 10 honey, and a pocketful of light.', 6);
  }

  /** Hold your place in a conversation, looking at whoever you are talking to. */
  private converse(dt: number): void {
    const me = this.me, s = this.stand;
    if (!s) return;
    this.nod = Math.max(0, this.nod - dt);
    const k = Math.min(1, this.nod * 3), t = this.clock;
    me.vel.set(0, 0, 0); me.pos.lerp(V.copy(s.pos).setY(s.pos.y + Math.sin(t * 1.9 + 2) * 0.12), damp(4, dt));
    me.yaw += angleDiff(me.yaw, s.yaw) * damp(7, dt); me.look.yaw = s.yaw; me.look.pitch = 0;
    me.pitch += (Math.sin(t * 11) * 0.11 * k - (this.talkTo === this.throne ? 0.28 : 0) - me.pitch) * damp(14, dt); me.roll += (Math.sin(t * 1.7) * 0.10 - me.roll) * damp(9, dt);
    if (this.beat) this.ui.bar(this.ui.talk, this.beat.t / 1.7);
    if (this.beat && ((this.beat.t -= dt) <= 0 || this.input.act || this.input.choose)) { this.input.choose = 0; this.beat.run(); }
  }

  // ---------------------------------------------------------------- look closer
  private lookCloser(): void {
    if ((this.mode !== 'wild' && this.mode !== 'hive') || this.fanning || this.me.stun > 0) return;
    if (this.dread > 0.25) { this.ui.tutor('Not now. Something round is near.', 3); return; }
    this.back = this.mode; this.mode = 'closer'; this.auto = null; this.closer.enter(); this.ui.hideTutor(); this.ui.action(null, false); this.ui.call(false); this.fade = 1; this.audio.chime('law'); document.body.classList.add('film'); this.closerSay();
  }
  private closerSay(): void {
    const last = this.closer.step === STEPS.length - 1;
    this.ui.say(last ? save.name : 'Closer', STEPS[this.closer.step], last ? ['Go back to being a bee'] : ['Keep looking', 'Go back to being a bee'], (i) => {
      this.audio.chime('soft');
      if (i === 0 && !last) { this.closer.go(1); this.closerSay(); return; }
      if (last) { this.ui.law('gap'); this.ui.law('muscle'); }
      const me = this.me;
      this.mode = this.back; this.ui.hush(); this.fade = 1; this.camPos.copy(me.pos).add(V.set(-Math.sin(me.yaw) * 2, 0.5, -Math.cos(me.yaw) * 2));
    });
  }

  // ---------------------------------------------------------------- context action
  private act(): { text: string; run: () => void } | null {
    const me = this.me, i = this.input;
    if (this.talkTo || me.stun > 0) return null;
    if (this.mode === 'hive') {
      const own = me.hive === 0, basin = me.pos.distanceTo(STATION.basin) < 9;
      if (this.raw > 0 && basin) return { text: 'Hold to fan', run: () => { this.fanning = true; } };
      if (me.pos.distanceTo(STATION.queen) < 24) return { text: `Speak with ${HIVES[me.hive].queen}`, run: () => this.queenTalk(0) };
      if (own && me.pos.distanceTo(STATION.floor) < 11 && this.danceT <= 0) return { text: this.seen.size ? 'Dance' : 'Dance (nothing to tell yet)', run: () => this.dance() };
    }
    const b = this.bees.filter((q) => q.tubeT <= 0 && q.where === (this.mode === 'hive' ? 'hive' : 'wild') && (this.mode !== 'hive' || q.hive === me.hive) && q.stun <= 0).sort((a, c) => a.pos.distanceToSquared(me.pos) - c.pos.distanceToSquared(me.pos))[0];
    if (b && b.pos.distanceTo(me.pos) < (i.touch ? 9 : 8) && !['flee', 'rally'].includes(b.state)) return { text: b.state === 'follow' ? `Talk to ${b.name}` : (b.met ? `Say hi to ${b.name}` : 'Say hi to someone new'), run: () => this.beeTalk(b) };
    return null;
  }
  private endTalk = () => { if (this.talkTo) this.talkTo.chat = null; this.talkTo = null; this.stand = null; this.beat = null; this.director.stop(); this.ui.hush(); };
  /** How bad is it to film target from cam? Counts things in the way and things too close to the lens. */
  private blocked = (cam: THREE.Vector3, target: THREE.Vector3): number => {
    let bad = 0; const ray = target.clone().sub(cam), len = ray.length(); ray.divideScalar(len);
    const hit = (p: THREE.Vector3, r: number) => { const t = clamp(V.subVectors(p, cam).dot(ray), 0, len - 1.5), d = V.copy(cam).addScaledVector(ray, t).distanceTo(p); if (d < r) bad += 4 + (r - d); };
    if (this.mode === 'hive') {
      const c = cam.clone(); confineCam(c, target); bad += c.distanceTo(cam) * 1.5;
      for (const b of this.bees) if (b.hive === this.me.hive && b.where === 'hive' && b !== this.talkTo) hit(b.pos, 1.3);
      return bad;
    }
    const g = surfaceAt(cam.x, cam.z) + 4.6; if (cam.y < g) bad += (g - cam.y) * 2;
    for (const p of this.flowers.patches) if (Math.hypot(p.x - cam.x, p.z - cam.z) < 50) for (const f of p.flowers) if (Math.hypot(f.x - cam.x, f.z - cam.z) < 16) { hit(new THREE.Vector3(f.x, f.y + 1.2, f.z), 2.4); hit(new THREE.Vector3(f.x, Math.min(cam.y, f.y), f.z), 0.7); }
    for (const t of treeSpots) if (Math.hypot(t.x - cam.x, t.z - cam.z) < 20) hit(new THREE.Vector3(t.x, Math.min(target.y, t.top), t.z), t.r + 1);
    for (const b of this.bees) if (b.where === 'wild' && b !== this.talkTo && b.pos.distanceTo(cam) < 14) hit(b.pos, 1.3);
    return bad;
  };
  /** You say something, with the camera on you; then they answer. E or a number skips the pause. */
  private askThen(line: string, run: () => void): void {
    this.nod = 0.8; this.director.cut(1); this.audio.chime('talk');
    this.ui.say(save.name, line, [], () => undefined); this.beat = { t: 1.7, run: () => { this.beat = null; run(); } };
  }
  private beeTalk(b: Bee): void {
    this.talkTo = b; b.cling = null;
    // saying hi counts a couple of times a day; after that it is just nice
    const first = !b.met; if (b.bond.day !== save.day) { b.bond.day = save.day; b.bond.today = 0; } b.bond.talks++; if (b.bond.today++ < 2) this.regard(b, first ? 0.02 : 0.05); persist(); this.audio.chime('talk'); this.auto = null;
    // drift together and turn to face each other, clear of grass and walls
    const me = this.me, inHive = this.mode === 'hive', mid = me.pos.clone().lerp(b.pos, 0.5), dir = b.pos.clone().sub(me.pos).setY(0);
    if (inHive) { dir.set(0, 0, b.pos.z > me.pos.z ? 1 : -1); if (Math.abs(mid.x) < 13) mid.x *= 0.5; mid.y = clamp(mid.y, -17, 24); } else mid.y = Math.max(mid.y, surfaceAt(mid.x, mid.z) + 7.5);
    if (dir.lengthSq() < 0.01) dir.set(Math.sin(me.yaw), 0, Math.cos(me.yaw));
    dir.normalize();
    const yaw = Math.atan2(dir.x, dir.z), tall = (b.look.shape[1] - 1) * 0.3;
    this.stand = { pos: mid.clone().addScaledVector(dir, -1.75), yaw }; b.chat = { pos: mid.clone().addScaledVector(dir, 1.75).add(new THREE.Vector3(0, -tall, 0)), yaw: yaw + Math.PI };
    if (inHive) { confine(this.stand.pos, null); confine(b.chat.pos, null); }
    this.director.start(() => b.chat?.pos ?? b.pos, () => this.stand?.pos ?? me.pos, false, this.blocked);
    const hive = HIVES[b.hive];
    const opts = [`Where is good?`, b.state === 'follow' ? 'Fly free' : 'Come with me', 'How are you?'];
    const open = (text: string) => this.ui.say(`${b.name}, ${b.hive === this.me.hive || this.mode !== 'hive' ? `one of the ${hive.folk}` : hive.folk}`, text, [...opts, 'Bye'], (i) => { if (i === 3) { this.audio.chime('talk'); return this.endTalk(); } this.askThen(opts[i], () => {
      b.talking = 1.6; this.director.cut(0); this.audio.chime('talk');
      if (i === 0) {
        // Best place this bee knows that is not where you already are. If it knows nowhere, it asks around.
        const here = (p: Patch) => this.mode === 'wild' && Math.hypot(p.x - me.pos.x, p.z - me.pos.z) < 42;
        const knows = (q: Bee) => [...q.mem.keys()].map((id) => this.flowers.patches[id]).filter((p) => !here(p)).sort((x, y) => q.belief(y, this.clock) / (Math.hypot(y.x - me.pos.x, y.z - me.pos.z) + 120) - q.belief(x, this.clock) / (Math.hypot(x.x - me.pos.x, x.z - me.pos.z) + 120))[0];
        let src = b, p = knows(b);
        if (!p) for (const q of this.bees) if (q.hive === b.hive && q !== b && (p = knows(q))) { src = q; break; }
        if (!p) return open('Honestly? Right here. I have not been anywhere else today.');
        const m = src.mem.get(p.id)!, e = src.belief(p, this.clock) / SPECIES[p.species].value, sp = SPECIES[p.species];
        this.way = { patch: p.id, mark: { key: 'way', pos: new THREE.Vector3(p.x, surfaceAt(p.x, p.z) + 16, p.z), label: `${sp.name}s`, color: sp.pollen } };
        const said = src !== b ? `I have not been. ${src.name} told everyone.` : m.from === b.name ? 'I saw it myself.' : m.from === 'yesterday' ? 'It was good yesterday.' : m.from === save.name ? 'You told me, remember?' : `${m.from} told me.`;
        const how = this.input.touch ? '' : this.mode === 'hive' ? ' Press T once you are outside.' : ' Press T to go.';
        return open(`${sp.name[0].toUpperCase() + sp.name.slice(1)}s, over in ${regionAt(p.x, p.z).name}. ${p.flowers.length} of them, ${e > 0.75 ? 'humming full' : e > 0.4 ? 'about half full' : 'mostly drunk by now'}. ${said} I marked it for you.${how}`);
      }
      if (i === 1) {
        if (b.state === 'follow') { b.followT = 0; this.regard(b, 0.06); return open('Okay! That was good. Mind your corners.'); }
        if (b.trait.social * 0.5 + b.trust > 0.5) { b.state = 'follow'; b.followT = 90; b.bond.flew++; this.regard(b, 0.09); b.speak('Right behind you!', 3); return this.endTalk(); }
        return open(pick(['I have a patch I am in the middle of. Ask me again when I know you better.', 'I would, but I just got my load balanced.']));
      }
      if (i === 2) { const m = b.mood(this.world); if (TOBLERONE.includes(m)) this.ui.law('word'); return open(m); }
    }); }, b);
    b.talking = 1.6;
    open(pick([`${save.name}! ${b.trust > 0.6 ? 'I was hoping it was you.' : 'Hi hi.'}`, `Oh, ${save.name}. ${b.load > 4 ? 'Careful, I am carrying.' : 'Good corners today.'}`, b.hive ? `An Equilateral! Out here! ${save.name}, was it?` : `Morning, ${save.name}. Or whatever part of it this is.`]));
  }
  private queenTalk(step: number): void {
    const i = this.me.hive, d = HIVES[i], L = QUEEN[d.id], f = Math.floor(save.friends[d.id] ?? 0);
    if (!this.stand) { this.stand = { pos: STATION.queen.clone().add(new THREE.Vector3(0, -1.5, 20)), yaw: Math.PI }; this.director.start(() => STATION.queen, () => this.stand?.pos ?? this.me.pos, true, this.blocked); } else this.director.cut(0);
    this.talkTo = this.throne; this.inside.queen.speak(); this.audio.chime('law'); this.auto = null;
    const done = i ? f >= 30 : this.honey >= this.quota;
    const fmt = (s: string) => s.replace(/\{n\}/g, save.name).replace('{q}', String(this.quota)).replace(/\{h\}/g, String(Math.floor(this.honey))).replace('{f}', String(f)).replace('{t}', this.pipe.triangles.toLocaleString('en-US'));
    const line = step === 0 ? pick(L.hello) : step === 1 ? pick(done ? L.done : L.quota) : L.deep[(save.day - 1 + this.deep++) % L.deep.length];
    if (step === 2) this.ui.law(line.includes('Toblerone') ? 'word' : line.includes('squeeze') ? 'pinch' : line.includes('six hundred') ? 'fifth' : line.includes('{t}') || line.includes('glass') ? 'thread' : 'gap');
    const ask = [i ? 'What do you like?' : 'How is the honey?', 'Tell me something true', 'Goodbye'];
    this.ui.say(d.queen, fmt(line), ask, (k) => { if (k === 2) this.endTalk(); else this.askThen(ask[k], () => this.queenTalk(k + 1)); });
  }
  private dance(): void {
    const best = [...this.seen.keys()].map((id) => this.flowers.patches[id]).map((p) => ({ p, v: this.flowers.patchCharge(p) * SPECIES[p.species].value * p.flowers.length })).sort((a, b) => b.v - a.v)[0];
    if (!best) { this.ui.tutor('You need somewhere to dance about. Visit some flowers first.', 4); return; }
    this.danceT = 5; this.auto = null; this.ui.law('dance');
    const c = this.hives[0].center, dir = Math.atan2(best.p.x - c.x, best.p.z - c.z);
    this.me.look.yaw = this.me.yaw = dir;
    let watched = 0, convinced = 0;
    for (const b of this.bees) if (b.hive === 0 && b.where === 'hive' && b.tubeT <= 0) { watched++; if (Math.random() < 0.45 + b.trust * 0.6) { convinced++; b.remember(best.p.id, clamp(best.v / best.p.flowers.length / SPECIES[best.p.species].value + 0.25), this.clock, save.name); this.regard(b, 0.02); setTimeout(() => b.speak(pick(['Oh! Over there!', 'Got it!', 'So many?', 'Going!']), 3), 1500 + Math.random() * 3000); } }
    setTimeout(() => { const extra = convinced * 0.5; this.earn(extra); this.audio.chime('good'); this.ui.tutor(watched ? `${watched} watched, ${convinced} believed you. They are off to the ${SPECIES[best.p.species].name}s.${extra ? ` The hive counts ${extra} honey to your name.` : ''}` : 'You danced beautifully. Nobody was home.', 7); }, 5000);
  }
  private basin(dt: number): void {
    const me = this.me, near = me.pos.distanceTo(STATION.basin) < 8.5, own = me.hive === 0;
    if (near && this.carried > 0.05 && !this.fanning) { // pollen leaps across
      let rate = dt * 9;
      for (let s = 0; s < me.load.length && rate > 0; s++) {
        const t = Math.min(rate, me.load[s]); if (t <= 0) continue;
        me.load[s] -= t; rate -= t; this.raw += t * SPECIES[s].value * (!own && s === HIVES[me.hive].likes ? 2 : 1);
        this.sipT -= dt;
        if (this.sipT <= 0) { this.sipT = 0.07; this.pollen.emit(me.pos, W.set(Math.random() - 0.5, 0.6, Math.random() - 0.5).multiplyScalar(7), col(SPECIES[s].pollen), 0.16, 0.9, () => HONEY); this.audio.sip(); }
      }
      if (this.carried < 0.05) { me.load.fill(0); if (this.raw > 0) this.once(`fan`, this.tip('Hold E to fan it with your wings. Let go in the pale band.', 'Hold the button to fan it with your wings. Let go in the pale band.'), 8); }
    }
    const lo = 0.66, hi = 0.86;
    if (this.fanning) {
      if (this.input.actHeld && this.fan < 1) { this.fan = Math.min(1, this.fan + dt * (0.24 + this.fan * 0.34)); }
      else {
        this.fanning = false;
        if (this.fan >= lo * 0.98) {
          const q = this.fan <= hi ? 1.3 : 0.9, made = this.raw * q; this.raw = 0; this.fan = 0;
          this.pollen.burst(HONEY, col(HIVES[me.hive].honey), 26, 9, 0.2); this.audio.chime(q > 1 ? 'great' : 'soft'); navigator.vibrate?.(q > 1 ? [20, 30, 20] : 40);
          const kind = q > 1 ? 'Perfect amber.' : 'A bit toffee, still good.';
          if (own) { this.earn(made); this.ui.tutor(`${kind} ${made.toFixed(0)} honey.`, 4); }
          else {
            const h = HIVES[me.hive], was = save.friends[h.id] ?? 0; save.friends[h.id] = was + made; this.earn(made / 2);
            if (was < 30 && was + made >= 30) { this.audio.chime('law'); this.ui.tutor(QUEEN_NEW(h), 9); } else this.ui.tutor(`${kind} The ${h.folk} keep half and send half home with your name on it.`, 6);
          }
          persist(); this.inside.setFill(own ? clamp(0.18 + save.honey / 900, 0.18, 0.92) : 0.5);
          if (own && !this.quotaTold && this.honey >= this.quota && !save.settings.drift) { this.quotaTold = true; setTimeout(() => { this.audio.chime('law'); this.ui.tutor('That is your quota. The rest of the day is yours.', 7); }, 2600); }
          this.ui.law('hinge');
          if (save.day === 1) setTimeout(() => this.once('closer', this.tip('Curious what you are made of? Press X to look closer.', 'Curious what you are made of? Tap the pyramid at the top to look closer.'), 8), 9000);
        } else this.ui.tutor('Still runny. Keep fanning.', 2.5);
      }
    }
    const show = this.raw > 0 && near;
    this.ui.fan(show, this.fan, lo, hi, !this.fanning ? (this.fan ? 'Not yet' : '') : this.fan < lo ? 'Fan' : this.fan <= hi ? 'Let go' : 'Too much');
    this.inside.setBasin(clamp(this.raw / 16, this.raw > 0 ? 0.25 : 0, 1), this.fan);
  }

  // ---------------------------------------------------------------- tapping things
  private tapAt(x: number, y: number, reach = 1): void {
    const c: { p: THREE.Vector3; w: number; go: () => void }[] = [], hive = this.mode === 'hive';
    const go = (get: () => THREE.Vector3, near: number, label: string, done: () => void = () => undefined) => { this.auto = { get, near, done, kind: 'go', label }; };
    if (hive) {
      c.push({ p: STATION.basin, w: 130, go: () => go(() => STATION.basin.clone().add(new THREE.Vector3(3, 0.6, 0)), 2, 'the open cell') });
      if (this.me.hive === 0) c.push({ p: STATION.floor, w: 110, go: () => go(() => STATION.floor.clone().add(new THREE.Vector3(0, 0.5, 0)), 2, 'the dance floor') });
      c.push({ p: STATION.queen, w: 170, go: () => go(() => STATION.queen.clone().add(new THREE.Vector3(0, -1.5, 20)), 2.5, 'the queen', () => this.queenTalk(0)) });
      for (const e of STATION.exits) c.push({ p: e, w: 110, go: () => go(() => e.clone().multiplyScalar(1.06).setY(e.y), 0.5, 'the way out') });
    } else {
      for (const p of this.flowers.patches) if (Math.hypot(p.x - this.me.pos.x, p.z - this.me.pos.z) < 420) for (const f of p.flowers) c.push({ p: new THREE.Vector3(f.x, f.y + 1.5, f.z), w: 58, go: () => this.goFlower(f) });
      this.hives.forEach((h) => { const m = [...h.mouths].sort((a, b) => a.pos.distanceTo(this.me.pos) - b.pos.distanceTo(this.me.pos))[0]; const fly = () => go(() => m.pos, 0.5, h.def.name); c.push({ p: m.pos, w: 80, go: fly }, { p: h.center, w: 110, go: fly }, { p: h.center.clone().setY(h.center.y + h.def.r * 0.6), w: 70, go: fly }); });
      if (this.way) c.push({ p: this.way.mark.pos, w: 70, go: () => this.goMarked() });
    }
    for (const b of this.bees) if (b.tubeT <= 0 && b.where === (hive ? 'hive' : 'wild') && (!hive || b.hive === this.me.hive) && b.pos.distanceTo(this.me.pos) < 90) c.push({ p: b.pos, w: 52, go: () => go(() => b.pos, 5, b.name, () => { if (b.tubeT <= 0) this.beeTalk(b); }) });
    let best: (typeof c)[0] | null = null, bs = 1;
    for (const k of c) {
      V.copy(k.p).project(this.cam); if (V.z > 1) continue;
      const px = (V.x * 0.5 + 0.5) * innerWidth, py = (0.5 - V.y * 0.5) * innerHeight, d = Math.hypot(px - x, py - y) / (k.w * reach), s = d + k.p.distanceTo(this.me.pos) * 0.0016;
      if (d < 1 && s < bs) { bs = s; best = k; }
    }
    if (best) { best.go(); this.audio.chime('soft'); if (this.auto) this.once('auto', this.tip('Gliding there. Steer any time to take over.', 'Gliding there. Touch and hold to take over.'), 4); }
  }
  /** One key per place, so nobody has to aim a pointer at anything. */
  private glideKey(k: string): void {
    const me = this.me, hive = this.mode === 'hive';
    const go = (p: () => THREE.Vector3, near: number, label: string, done: () => void = () => undefined) => { this.auto = { get: p, near, done, kind: 'go', label }; this.audio.chime('soft'); };
    if (k === 'R') { this.tapAt(innerWidth / 2, innerHeight / 2, 5); return; }
    if (hive) {
      if (k === 'G') go(() => STATION.basin.clone().add(new THREE.Vector3(3, 0.6, 0)), 2, 'the open cell');
      if (k === 'H') { const e = STATION.exits.reduce((a, b) => (a.distanceTo(me.pos) < b.distanceTo(me.pos) ? a : b)); go(() => e.clone().multiplyScalar(1.06).setY(e.y), 0.5, 'out'); }
      if (k === 'T' && me.hive === 0) go(() => STATION.floor.clone().add(new THREE.Vector3(0, 0.5, 0)), 2, 'the dance floor');
      if (k === 'Q') go(() => STATION.queen.clone().add(new THREE.Vector3(0, -1.5, 20)), 2.5, 'the queen', () => this.queenTalk(0));
      return;
    }
    if (k === 'G') { const f = this.flowers.nearest(me.pos.x, me.pos.y, me.pos.z, 320, 0.35) ?? this.flowers.nearest(me.pos.x, me.pos.y, me.pos.z, 900, 0.2); if (f) { this.goFlower(f); this.audio.chime('soft'); } }
    if (k === 'H') { const m = this.hives[0].mouths.reduce((a, b) => (a.pos.distanceTo(me.pos) < b.pos.distanceTo(me.pos) ? a : b)); go(() => m.pos, 0.5, 'home'); }
    if (k === 'T') { if (this.way) { this.goMarked(); this.audio.chime('soft'); } else this.ui.tutor('Nothing marked yet. Ask another bee where is good.', 3); }
  }
  /** Fly to the marked patch and start feeding, even if every flower there needs a moment. */
  private goMarked(): void {
    if (!this.way) return;
    const p = this.flowers.patches[this.way.patch], me = this.me, f = [...p.flowers].sort((a, b) => b.charge - a.charge || Math.hypot(a.x - me.pos.x, a.z - me.pos.z) - Math.hypot(b.x - me.pos.x, b.z - me.pos.z))[0];
    if (this.carried >= this.cap - 0.01) { const w = this.way.mark.pos; this.auto = { get: () => w, near: 12, done: () => undefined, kind: 'go', label: 'there' }; } else this.goFlower(f);
  }
  private goFlower(f: Flower): void {
    let cur = f;
    this.auto = { get: () => new THREE.Vector3(cur.x, cur.y - 0.95, cur.z), near: 1.6, flower: () => cur, kind: 'flower', label: SPECIES[f.species].name, done: () => {
      if (cur.charge > 0.06 && this.carried < this.cap - 0.01) return; // still drinking
      const n = this.flowers.patches[cur.patch].flowers.filter((q) => q.charge > 0.25).sort((a, b) => Math.hypot(a.x - cur.x, a.z - cur.z) - Math.hypot(b.x - cur.x, b.z - cur.z))[0];
      if (n && this.carried < this.cap - 0.01) cur = n; else this.auto = null; // hop to the next bell in the patch
    } };
  }

  // ---------------------------------------------------------------- the end of the day
  private summary: () => void = () => undefined;
  private nightfall(): void {
    const home = this.mode === 'hive' || (this.mode === 'tube' && this.tubeRide.in), guest = home && (this.mode === 'hive' ? this.me.hive : this.tubeRide.hive) !== 0;
    this.missed = !home;
    this.mode = 'night'; this.nightT = 0; this.input.enabled = false; this.endTalk(); this.ui.fan(false); this.auto = null; this.ui.hideTutor(); this.ui.action(null, false);
    this.ui.law('fold');
    if (!home) { this.audio.bolt(); this.shake = 1; }
    const met = this.honey >= this.quota, made = Math.floor(this.honey);
    if (met) save.streak++; else save.streak = 0;
    if (met) this.audio.chime('great'); else this.audio.chime('soft');
    const day = save.day; save.day++; persist();
    const where = this.missed ? 'The planet tipped with you still out in it. The queen reached out along the Gap and pulled you home by your corners. Your pollen stayed outside.' : guest ? `You slept over at ${HIVES[this.me.hive].name}, folded in among the ${HIVES[this.me.hive].folk}.` : 'You are home. The planet leans, holds its breath, and lies down on its next side.';
    this.summary = () => {
      this.paused = true;
      this.ui.open(`<h2>${met ? 'The comb is glowing' : 'The Fold'}</h2><p class="big">${where}</p>
        <div class="row"><span>Honey today</span><b>${made} of ${this.quota - (this.quota < 70 ? 5 : 0)}</b></div>
        <div class="row"><span>Days in a row you met it</span><b>${save.streak}</b></div>
        <div class="row"><span>Honey you have ever made</span><b>${Math.floor(save.honey)}</b></div>
        <div class="row"><span>${rank(save.honey).name}${rank(save.honey).left ? `, ${rank(save.honey).left} honey to the next step` : ''}</span><span class="meter"><i style="width:${rank(save.honey).next * 100}%"></i></span></div>
        <div class="row"><span>Bees who know you</span><b>${this.bees.filter((b) => b.met).length}</b></div>
        <div class="row"><span>True things found</span><b>${save.laws.length} of ${LAWS.length}</b></div>
        <p style="margin-top:16px">${pick(met ? DAY_END.met : DAY_END.missed)}</p>
        <div class="btns"><button class="go" data-x data-k="Enter KeyE Space"><kbd>Enter</kbd>Wake up on day ${day + 1}</button></div>`, (r) => { r.querySelector<HTMLButtonElement>('[data-x]')!.onclick = () => this.wake(); });
    };
  }
  private wake(): void {
    this.paused = false; this.ui.close(); this.flowers.refill(); this.sleepOn();
    for (const b of this.bees) { b.load = 0; b.stun = 0; b.tubeT = 0; if (b.where === 'wild') { b.where = 'hive'; b.pos.set(Math.random() * 16 - 8, Math.random() * 20 - 14, 14 + Math.random() * 24); } b.state = 'leave'; b.followT = 0; }
    this.time = 0.02;
    this.orbit('dawn', () => { this.fade = 1; this.startDay(); });
  }

  // ---------------------------------------------------------------- frame
  update(dt: number): void {
    this.real += dt; this.ui.tick(this.paused || this.talkTo || this.mode === 'closer' || this.mode === 'planet' || this.mode === 'night' ? 0 : dt);
    const me = this.me;
    if (this.mode === 'planet') { // keeps turning behind the end-of-day page
      const p = this.planet; U.uTime.value += dt; p.update(dt, this.cam);
      if (!this.paused) { const [text, left] = p.line(save.day); this.ui.cine(text, left); if (p.t > p.length - 1.5) this.ui.skipHint(false); }
      if (p.cue === 'creak') this.audio.noise(2.4, 70, 190, 0.7, 7); if (p.cue === 'whoosh') this.audio.noise(1.7, 110, 700, 0.6, 1.2);
      if (p.cue === 'clunk') { this.audio.noise(1.3, 130, 34, 2, 0.7); this.audio.chime('law'); navigator.vibrate?.([90, 40, 30]); }
      const g = this.pipe.grade.uniforms; g.dread.value = 0; g.inside.value = 1; g.expo.value = 1; (g.fadeCol.value as THREE.Color).set('#ffcf7a'); this.fade = Math.max(0, this.fade - dt * 0.9); g.fade.value = Math.max(p.fade, this.fade);
      this.input.flush(); this.audio.mood = 'dusk'; this.audio.update(0, 0, false);
      if (p.done && !this.paused) this.land();
      return;
    }
    if (this.paused) { this.input.flush(); return; }
    if (this.mode === 'closer') { // the world waits while you look
      U.uTime.value += dt; this.fade = Math.max(0, this.fade - dt * 1.7); this.closer.update(dt, this.cam);
      if (this.input.closer) this.ui.onChoice?.(this.closer.step === STEPS.length - 1 ? 0 : 1);
      else if (this.input.act || this.input.choose) this.ui.onChoice?.(this.input.act ? 0 : this.input.choose - 1);
      const g = this.pipe.grade.uniforms; g.dread.value = 0; g.fade.value = this.fade; g.inside.value = 1; g.expo.value = 1;
      this.ui.pointers([], this.cam, this.me.pos); this.ui.labels([], this.cam); this.input.flush(); this.audio.mood = 'hive'; this.audio.update(0, 0, true);
      return;
    }
    this.clock += dt; U.uTime.value = this.clock;
    if (this.mode === 'title') {
      const a = this.real * 0.035; this.time = 0.62; const c = V.set(58 + Math.sin(a) * 9, 0, 78 + Math.cos(a) * 5);
      this.camPos.set(c.x, surfaceAt(c.x, c.z) + 7.4 + Math.sin(this.real * 0.4) * 0.3, c.z); this.camLook.set(84, surfaceAt(80, 20) + 15, 20);
    } else if (this.mode === 'intro') { this.time = 0.1; this.intro(dt); }
    else if (this.mode === 'tube') this.riding(dt);
    else if (this.mode !== 'night') {
      if (!save.settings.drift) this.time += dt / DAY; else this.time += (0.62 - this.time) * damp(0.5, dt);
      this.fly(dt);
      if (this.talkTo) this.converse(dt); else if (this.input.closer) { this.lookCloser(); if ((this.mode as Mode) === 'closer') { this.input.flush(); return; } }
      for (const b of this.bees) if (b.chat && b !== this.talkTo) b.chat = null;
      const mode = this.mode as Mode;
      if (mode === 'hive') this.inHive(dt); else if (mode === 'wild') this.outside(dt);
      if (this.input.tap && !this.talkTo && me.stun <= 0) this.tapAt(this.input.tap.x, this.input.tap.y);
      if (this.input.glide && !this.talkTo && me.stun <= 0 && this.danceT <= 0) this.glideKey(this.input.glide);
      if (this.input.choose && this.ui.onChoice) this.ui.onChoice(this.input.choose - 1);
      if (this.input.dismiss) this.ui.dismiss();
      if (this.input.view) { save.settings.pov = !save.settings.pov; persist(); }
      const a = this.act();
      this.ui.action(a?.text ?? null, this.input.touch);
      if (this.input.act && a) a.run();
      if (this.time >= 1 && !save.settings.drift && (this.mode as Mode) !== 'night') this.nightfall();
      if (this.input.note) this.openPanel('note');
    } else { // the ground goes out from under the evening
      this.nightT += dt; if (this.missed) { me.pos.y += dt * 20; this.time = Math.min(1.05, this.time + dt * 0.02); } else me.pos.x += Math.sin(this.nightT) * dt * 2;
      if (this.nightT > 2.3) { this.fade = 1; this.orbit('dusk', () => { this.ui.hud.hidden = true; this.summary(); this.mode = 'planet'; }); }
    }
    // the others live whether or not you are watching
    if (this.mode !== 'intro') for (const b of this.bees) b.update(dt, this.world);
    for (const r of this.rounds) {
      if (this.mode === 'title' || this.mode === 'intro' || this.mode === 'night' || save.settings.drift) break;
      const hit = r.update(dt, this.world, save.day);
      if (hit === 'player' && me.stun <= 0 && me.safe <= 0) this.bump(r); else if (typeof hit === 'number') this.bees[hit].hit();
      if (r.frame >= 1) this.framed(r);
    }
    this.pollen.update(dt);
    this.feel(dt);
    this.camera(dt);
    this.hud();
    this.input.flush();
    if (this.mode === 'hive') this.audio.mood = 'hive'; else this.audio.mood = this.time > 0.8 ? 'dusk' : 'gold';
    this.audio.update(this.mode === 'tube' ? 1.6 : me.vel.length() / 21, this.dread, this.mode === 'hive');
  }
  private outside(dt: number): void {
    const me = this.me, r = regionAt(me.pos.x, me.pos.z);
    if (r.id !== this.region) { this.region = r.id; if (!save.places.includes(r.id)) { save.places.push(r.id); persist(); this.ui.tutor(`${r.name}: ${REGION_LINES[r.id]}.`, 6); this.audio.chime('soft'); } }
    for (const s of SITES) if (Math.hypot(s.x - me.pos.x, s.z - me.pos.z) < 34 && this.ui.law(s.law)) this.audio.chime('law');
    if (this.way) { // a mark stays until you feed there, or until you can see that there is nothing left
      const p = this.flowers.patches[this.way.patch];
      if (this.latched?.patch === p.id && this.latched.charge > 0.06) this.way = null;
      else if (Math.hypot(p.x - me.pos.x, p.z - me.pos.z) < 26 && !p.flowers.some((f) => f.charge > 0.22)) { this.way = null; this.auto = null; this.ui.tutor('Drunk dry. Somebody got here first. It fills back up in a minute or two.', 6); }
    }
    if (this.input.call) this.buzz();
    this.danceT = 0;
    // first-day nudges, one at a time
    if (save.day === 1) {
      if (me.vel.length() > 12 && this.clock > 6) this.once('flower', this.tip('See the hanging flowers? Press G to glide to the nearest, or fly up underneath one and let go.', 'See the hanging flowers? Tap one, or fly underneath and let go.'), 10);
      if (this.time > 0.3 && this.carried < 2) this.once('flower2', 'Bright flowers are full of charge. Dull ones were just visited.', 7);
    }
    if (this.time > 0.8) this.once('late', 'The light is leaning. Be inside a hive before the planet tips.', 8);
    if (this.time > 0.93) this.once('late2', 'It is tipping. Go. Any hive will take you.', 6, true);
    const n = this.rounds.filter((q) => q.alive).reduce((m, q) => Math.min(m, q.pos.distanceTo(me.pos)), 1e9);
    this.dread += ((n < 90 ? smooth(90, 28, n) : 0) - this.dread) * damp(1.6, dt);
    if (n < 62) this.once('quiet', 'It got very quiet.', 4, true);
    if (n < 40) this.once('round', this.tip('Something round. Sprint away with Shift, or press F to buzz for two more corners.', 'Something round. Second finger to sprint away, or Buzz for two more corners.'), 8, true);
  }
  private inHive(dt: number): void {
    const me = this.me; this.dread *= 1 - damp(3, dt);
    this.basin(dt);
    if (this.danceT > 0) { this.danceT -= dt; const t = this.clock; me.pos.lerp(V.copy(STATION.floor).add(W.set(Math.sin(t * 30) * 0.35 + Math.sin(t * 1.25) * 2.5, 0.6, Math.cos(t * 1.25) * 2.5)), damp(9, dt)); me.roll = Math.sin(t * 30) * 0.35; me.yaw += Math.sin(t * 1.25) * dt * 2; if (Math.random() < dt * 8) this.audio.sip(); }
    STATION.exits.forEach((e, k) => { if (this.mode === 'hive' && !this.fanning && me.pos.distanceTo(V.copy(e).multiplyScalar(1.04).setY(e.y)) < 5 && me.vel.x * e.x + me.vel.z * e.z > -40) this.ride(false, me.hive, k); });
    if (save.day === 1 && this.raw === 0 && this.honey > 0) this.once('next', this.tip('H takes you back out when you are ready. Bigger flowers grow past the hills.', 'Back out through either glowing tube when you are ready. Bigger flowers grow past the hills.'), 8);
    if (this.time > 0.85 && me.hive === 0 && !save.settings.drift) this.once('staying', 'Safe and home. Stay in until the Fold.', 6);
  }
  private riding(dt: number): void {
    const r = this.tubeRide; r.t += dt; const k = clamp(r.t / r.len);
    this.tube.at(k * k * (3 - 2 * k), this.me.pos); this.tube.at(Math.min(1, k * k * (3 - 2 * k) + 0.02), V);
    this.me.look.yaw = this.me.yaw = Math.atan2(V.x - this.me.pos.x, V.z - this.me.pos.z); this.me.pitch = 0.3; this.me.roll = Math.sin(r.t * 5) * 1.1; this.me.grip = 0;
    if (!save.settings.drift) this.time = Math.min(0.999, this.time + dt / DAY);
    if (k >= 1) { if (r.in) this.enterHive(r.hive, false, r.door); else this.leaveHive(); this.fade = 1; }
  }
  /** What charge feels like: threads to the flowers that are pulling at you. */
  private feel(dt: number): void {
    const me = this.me, on = this.mode === 'wild' && !this.talkTo && me.stun <= 0 && this.carried < this.cap - 0.01;
    const list: Flower[] = [];
    if (on) for (const p of this.flowers.patches) if (Math.hypot(p.x - me.pos.x, p.z - me.pos.z) < 60) for (const f of p.flowers) if (f.charge > 0.3) list.push(f);
    const d = (f: Flower) => (f.x - me.pos.x) ** 2 + (f.y - me.pos.y) ** 2 + (f.z - me.pos.z) ** 2;
    list.sort((a, b) => d(a) - d(b));
    this.field.forEach((r, i) => {
      const f = list[i], q = f ? Math.sqrt(d(f)) : 99, a = f && q > 2.5 ? smooth(42, 10, q) * f.charge * (1 - this.dread) * 0.75 : 0;
      if (f) { r.u.uC.value.copy(col(SPECIES[f.species].pollen)); r.u.uDash.value = 3; r.u.uSag.value = 1.4; r.u.uWid.value = 0.035; }
      r.set(V.copy(me.pos).add(W.set(Math.sin(me.yaw) * 0.9, 0.7, Math.cos(me.yaw) * 0.9)).clone(), f ? new THREE.Vector3(f.x, f.y + 0.3, f.z) : me.pos, a);
    });
    if (this.way && this.mode === 'wild' && !this.talkTo) { // a tall thread of light over the marked patch
      const p = this.way.mark.pos, b = this.beam.u, d2 = Math.hypot(p.x - me.pos.x, p.z - me.pos.z);
      b.uC.value.set(this.way.mark.color); b.uWid.value = 0.5 + d2 * 0.0035; b.uDash.value = 5; this.beam.set(V.set(p.x, p.y - 14, p.z).clone(), W.set(p.x, p.y + 130, p.z).clone(), smooth(14, 40, d2) * 0.8);
    } else this.beam.mesh.visible = false;
    const r = this.rounds.find((q) => q.alive && q.ring.length >= 3), pts = r?.ring.slice(0, 3);
    this.frame.forEach((l, i) => { if (pts && r) l.set(pts[i], pts[(i + 1) % 3], 0.35 + r.frame * 0.65); else l.mesh.visible = false; });
    this.boltT -= dt; if (this.boltT <= 0) this.bolt.mesh.visible = false; else this.bolt.u.uAl.value = this.boltT * 2;
    const n = this.rounds.filter((q) => q.alive).sort((a, b) => a.pos.distanceTo(me.pos) - b.pos.distanceTo(me.pos))[0];
    if (n) U.uRound.value.set(n.pos.x, n.pos.y, n.pos.z, ROUND_R * 1.7); else U.uRound.value.set(0, -999, 0, 8);
    U.uPlayer.value.set(me.pos.x, me.pos.y, me.pos.z, 3.2);
  }
  private camera(dt: number): void {
    const me = this.me, l = me.look, aspect = innerWidth / innerHeight, sp = me.vel.length();
    const pov = save.settings.pov && (this.mode === 'wild' || this.mode === 'hive');
    let roll = 0;
    const film = this.director.active && !!this.talkTo;
    if (film) {
      this.director.update(dt); this.camPos.copy(this.director.pos); this.camLook.copy(this.director.look);
      if (this.mode === 'hive') confineCam(this.camPos, me.pos); else this.camPos.y = Math.max(this.camPos.y, surfaceAt(this.camPos.x, this.camPos.z) + 3.6);
    } else if (this.mode === 'wild' || this.mode === 'hive' || this.mode === 'tube' || this.mode === 'night') {
      const cp = Math.cos(l.pitch), f = new THREE.Vector3(Math.sin(l.yaw) * cp, Math.sin(l.pitch), Math.cos(l.yaw) * cp);
      if (this.mode === 'tube') f.set(Math.sin(l.yaw), 0, Math.cos(l.yaw));
      if (pov) { this.camPos.copy(me.pos).addScaledVector(f, 0.75).add(W.set(0, 0.3, 0)); this.camLook.copy(this.camPos).addScaledVector(f, 10); }
      else {
        const back = this.mode === 'tube' ? 4.6 : this.latched ? 6.4 : aspect < 0.8 ? 7.6 : 6.6;
        const want = V.copy(me.pos).addScaledVector(f, -back).add(W.set(0, this.mode === 'tube' ? 0.4 : this.latched ? -0.4 : 1.7, 0));
        if (this.mode === 'wild' || this.mode === 'night') want.y = Math.max(want.y, surfaceAt(want.x, want.z) + 1.3);
        if (this.mode === 'hive') confineCam(want, me.pos); else for (const h of this.hives) if (h.center.distanceTo(want) < h.def.r * 1.8) pushOut(h, want, 1);
        const k = this.mode === 'tube' ? 1 : damp(11, dt); this.camPos.lerp(want, k);
        const aim = V.copy(me.pos).addScaledVector(f, 7).add(W.set(0, 0.9, 0));
        this.camLook.lerp(aim, this.mode === 'tube' ? 1 : damp(16, dt));
      }
      roll += me.roll * 0.10;
    }
    this.shake = Math.max(0, this.shake - dt * 1.6);
    this.cam.position.copy(this.camPos).add(W.set(Math.sin(this.real * 71), Math.sin(this.real * 83), Math.sin(this.real * 59)).multiplyScalar(this.shake * this.shake * 0.35));
    // The lean is a real direction, so the horizon tilts differently depending on where you look.
    const night = this.mode === 'night', out = this.mode === 'wild' || (night && this.missed), want = night ? 0.24 + 0.85 * smooth(0, 2.3, this.nightT) ** 2 : (this.mode === 'wild' || this.mode === 'hive') && !save.settings.drift ? smooth(0.86, 1, this.time) * (out ? 0.24 : 0.08) : 0;
    U.uLean.value.set(want * 0.92, want * 0.39);
    this.cam.up.set(-want * 0.92, 1, -want * 0.39).normalize(); this.cam.lookAt(this.camLook); if (roll) this.cam.rotateZ(roll);
    const base = aspect < 1 ? 74 : 62, fov = (this.mode === 'tube' ? 96 : base + clamp((sp - 20) / 22) * 13);
    if (film) this.cam.fov = this.director.fov * (aspect < 0.8 ? 1.15 : 1); else this.cam.fov += (fov - this.cam.fov) * damp(4, dt); this.cam.aspect = aspect; this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
    this.fade = Math.max(0, this.fade - dt * 1.7);
    const g = this.pipe.grade.uniforms, tr = this.tubeRide;
    g.dread.value = this.mode === 'wild' ? this.dread * 0.7 : 0;
    g.fade.value = this.mode === 'tube' ? smooth(0.35, 0, tr.t) + smooth(tr.len - 0.4, tr.len, tr.t) : night ? smooth(1.2, 2.2, this.nightT) : this.fade;
    (g.fadeCol.value as THREE.Color).set(this.mode === 'night' ? '#2a1409' : '#ffcf7a');
    g.expo.value = 1 + (this.boltT > 0 ? this.boltT * 1.5 : 0); g.inside.value = this.mode === 'hive' ? 1 : 0;
  }
  private hud(): void {
    document.body.classList.toggle('film', !!this.talkTo); if (this.talkTo) this.ui.hideTutor();
    const me = this.me, wild = this.mode === 'wild', hive = this.mode === 'hive', live = wild || hive;
    this.ui.rank(save.honey);
    this.ui.gauges({ honey: this.honey, quota: this.quota, time: this.time, drift: save.settings.drift, load: me.load, cap: this.cap, belly: me.belly });
    this.ui.call(wild && this.input.touch && this.dread > 0.12); this.ui.stick(this.input.stick && live ? this.input.stick : null); this.ui.cross(this.input.locked && live);
    const here = this.bees.filter((b) => b.tubeT <= 0 && live && b.where === (hive ? 'hive' : 'wild') && (!hive || b.hive === me.hive) && b.pos.distanceTo(me.pos) < (b.sayT > 0 ? 34 : 13) && b !== this.talkTo).sort((a, b) => a.pos.distanceTo(me.pos) - b.pos.distanceTo(me.pos)).slice(0, 5);
    this.ui.labels(this.talkTo ? [] : here.map((b) => ({ pos: new THREE.Vector3(b.pos.x, b.pos.y + 1.5 * b.look.shape[1], b.pos.z), name: b.met ? b.name : 'someone new', bond: b.met ? pips(b.bond) : '', say: b.sayT > 0 ? b.say : '', left: b.sayT / b.sayMax })), this.cam);
    const m: Mark[] = [];
    if (wild) {
      const near = (h: Hive) => h.mouths.reduce((a, b) => (a.pos.distanceTo(me.pos) < b.pos.distanceTo(me.pos) ? a : b)).pos;
      m.push({ key: 'home', pos: near(this.hives[0]), label: this.key('home', 'H'), color: '#ffb52b' });
      this.hives.slice(1).forEach((h) => { if (save.places.includes(h.def.id) && h.center.distanceTo(me.pos) < 520) m.push({ key: h.def.id, pos: near(h), label: h.def.name, color: h.def.honey }); });
      if (this.way) m.push({ ...this.way.mark, label: this.key(this.way.mark.label, 'T') });
    } else if (hive && !this.talkTo) {
      if (this.carried > 0 || this.raw > 0) { if (me.pos.distanceTo(STATION.basin) > 9) m.push({ key: 'basin', pos: V.copy(HONEY).add(W.set(0, 3.5, 0)).clone(), label: this.key('open cell', 'G'), color: '#fff0d2', far: false }); }
      else { m.push({ key: 'exit', pos: STATION.exits[0].clone().setY(-13), label: this.key('out', 'H'), color: '#fff0d2', far: false }); if (me.hive === 0 && this.seen.size) m.push({ key: 'floor', pos: STATION.floor.clone().setY(-15), label: this.key('dance floor', 'T'), color: '#ff6a5a', far: false }); }
    }
    this.ui.pointers(m, this.cam, me.pos);
  }
  render(): void {
    if (this.mode === 'planet') { this.pipe.render(this.planet.scene, this.cam, this.cam.position, false); return; }
    if (this.mode === 'closer') { this.pipe.render(this.closer.scene, this.cam, this.cam.position, false); return; }
    const me = this.me, r = this.beesR, wild = this.mode !== 'hive' && this.mode !== 'tube' && !(this.mode === 'night' && !this.missed);
    if (wild) setHour(this.time); else { const h = HIVES[this.mode === 'tube' ? this.tubeRide.hive : me.hive]; setHiveLight(h.honey, h.wax); }
    r.begin();
    const pov = (save.settings.pov && !this.talkTo && (this.mode === 'wild' || this.mode === 'hive')) || (this.mode === 'intro' && this.introT < 8.7);
    let s = -1; me.load.forEach((n, k) => { if (n > 0.2 && (s < 0 || n > me.load[s])) s = k; });
    const pc = col(SPECIES[Math.max(0, s)].pollen);
    if (!pov && this.mode !== 'title') { M.compose(me.pos, Q.setFromEuler(E.set(me.pitch, me.yaw, me.roll, 'YXZ')), V.set(1, 1, 1)); r.add(M, this.look, 0.37, clamp(this.latched ? 0.3 : 1), me.grip, clamp(this.carried / this.cap), pc, me.stun > 0 ? 1 : 0); }
    if (this.mode === 'tube') { for (let i = 0; i < 3; i++) { this.tube.at((this.tubeRide.t / this.tubeRide.len + 0.12 + i * 0.13) % 1.1, V); M.compose(V.add(W.set(Math.sin(i * 2.1 + this.clock * 3) * 1.8, Math.cos(i * 2.1 + this.clock * 3) * 1.8, 0)).clone(), Q.setFromEuler(E.set(this.clock * 2 + i, this.tubeRide.in ? 0 : Math.PI, i, 'YXZ')), W.set(1, 1, 1)); r.add(M, this.bees[i].look, i * 0.3, 1, 0, 0.6, pc); } }
    else {
      const inside = !wild, c = this.cam.position;
      const list: { d: number; draw: () => void }[] = [];
      for (const b of this.bees) if (b.tubeT <= 0 && b.where === (inside ? 'hive' : 'wild') && (!inside || b.hive === me.hive) && (inside || b.pos.distanceTo(c) < 330)) list.push({ d: b.pos.distanceToSquared(c), draw: () => {
        if (b.cling && !b.chat) clingMatrix(M, W.copy(b.pos).addScaledVector(b.cling, -1), b.cling, b.heading);
        else M.compose(b.pos, Q.setFromEuler(E.set(b.pitch, b.yaw, b.roll + (b.stun > 0 ? Math.sin(this.clock * 13) * 0.7 : 0), 'YXZ')), V.set(0.95, 0.95, 0.95));
        const rest = !!b.cling && !b.chat, asleep = rest && this.time > 0.8;
        r.add(M, b.look, b.phase, rest ? 0.03 : b.grip > 0.5 ? 0.3 : 1, rest ? 0.8 : b.grip, clamp(b.load / 9), col(SPECIES[b.sp].pollen), b.stun > 0 || asleep ? 1 : 0);
      } });
      if (inside) { const look = this.bees.find((b) => b.hive === me.hive)!.look; for (const h of this.inside.crowd) list.push({ d: h.p.distanceToSquared(c), draw: () => r.add(clingMatrix(M, h.p, h.n, h.h, 0.98), look, h.phase, h.wait > 0 ? 0.03 : 0.045, 0.7, h.carry, pc) }); }
      list.sort((a, b) => a.d - b.d);
      for (const q of list) q.draw();
    }
    r.end();
    const scene = this.mode === 'tube' ? this.tube.scene : wild ? this.wild : this.inside.scene;
    scene.add(r.group, this.pollen.mesh); // move with you between worlds
    if (wild) { this.grass.update(this.cam); this.flowers.update(this.dtr, this.cam.position); } else { this.flowers.update(this.dtr, this.cam.position); if (scene === this.inside.scene) this.inside.update(this.dtr, me.pos); }
    this.pipe.render(scene, this.cam, wild ? me.pos : this.cam.position, wild);
  }
  dtr = 0.016;
  setLoad(k: number): void { this.grass.setDensity(k); }
  /** Compile everything before the title fades in, so nothing hitches in flight. */
  async warm(): Promise<void> {
    const r = this.pipe.renderer;
    for (const s of [this.planet.scene, this.closer.scene, this.wild, this.inside.scene, this.tube.scene]) { s.add(this.beesR.group, this.pollen.mesh); try { await r.compileAsync(s, this.cam); } catch { /* compile on first use instead */ } }
    this.pollen.mesh.visible = true;
  }
}
