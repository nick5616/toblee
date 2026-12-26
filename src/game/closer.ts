// "Look closer": fall into your own fur until you reach the atoms, and watch
// the one odd rule of this universe play out with your own pieces.
//
// The rule: our universe is stingy with surface, so small things end up round.
// This one is stingy with corners. Four corners is the least that can have an
// inside, so everything is a pyramid, and all the rest follows. See WORLD.md.
import * as THREE from 'three';
import { clamp, damp, mulberry, smooth, TAU } from '../core/math';
import { mat, TETRA, tetraGeometry } from '../render/shared';
import { Ribbon } from '../world/fx';

export const STEPS = [
  'This is one of the things you are made of. Four corners. With three there would be no inside, and with five you would be showing off.',
  'They only ever touch at the corners, so every joint is a hinge. Three in a ring hold still. Four lie down.',
  'So firm things are threes. Soft things are fours, folding and being caught. When you beat a wing, that is a few billion squares falling over on purpose.',
  'Five fit around an edge. Almost. They miss by 7.36 degrees, every time, everywhere. Nothing in this world has ever quite closed.',
  'Charge settles in that gap like water in a crack. You can feel it. To push it out you would have to reach all the way around and squeeze, and you are much too small. She is not.',
  'Everything here is made with as few corners as it can afford. A ball would need all of them, forever. It is never finished paying, and that is why it follows you.',
  'And this is a lot of them, holding on to each other. Nobody told them to be a bee. They tried every other way of not falling over first.',
];
const N = 420;
interface Pose { p: THREE.Vector3; q: THREE.Quaternion; s: number; c: THREE.Color }
const GOLD = new THREE.Color('#ffb52b'), DARK = new THREE.Color('#5a2a12'), CREAM = new THREE.Color('#ffe2ae'), BLUE = new THREE.Color('#9fd8ff'), INK = new THREE.Color('#170a08'), GREY = new THREE.Color('#8e93b8');
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4();
const EDGE = 1.633; // edge length of a unit-radius pyramid

export class Closer {
  readonly scene = new THREE.Scene();
  step = 0; private t = 0;
  private now: Pose[] = []; private mesh: THREE.InstancedMesh; private spark = new Ribbon(); private seeds: number[][] = []; private bee: { p: THREE.Vector3; c: THREE.Color }[] = [];
  constructor() {
    const r = mulberry(4);
    this.mesh = new THREE.InstancedMesh(tetraGeometry(), mat(
      `attribute vec3 aBary; varying vec3 vP,vN,vB,vC; void main(){ vB=aBary; vC=instanceColor; vec4 w=instanceMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(instanceMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
      /* glsl */ `varying vec3 vP,vN,vB,vC; void main(){ vec3 V=normalize(cameraPosition-vP),N=normalize(vN); float e=min(vB.x,min(vB.y,vB.z)); float corner=max(vB.x,max(vB.y,vB.z)); float f=pow(1.-max(dot(N,V),0.),2.);
        vec3 c=vC*(.16+.55*max(dot(N,normalize(vec3(.4,.8,.5))),0.)+.35*f); c+=vC*vec3(1.1,.95,.8)*(smoothstep(.055,.0,e)*.75+smoothstep(.80,1.,corner)*1.3); c+=vC*.10*(1.+sin(uTime*2.+vP.x*2.)); gl_FragColor=vec4(c,1.); }`), N);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < N; i++) {
      this.seeds.push([r(), r(), r(), r()]);
      this.now.push({ p: new THREE.Vector3((r() - 0.5) * 60, (r() - 0.5) * 40, -20 - r() * 40), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6, r() * 6, r() * 6)), s: 0, c: GOLD.clone() });
      this.mesh.setColorAt(i, GOLD);
    }
    // a bee, sampled: a triangular prism of loosely linked atoms, stripes and face included
    const s = 0.8;
    for (let z = -5; z <= 5 && this.bee.length < N; z++) for (let y = -3; y <= 7; y++) for (let x = -6; x <= 6; x++) {
      const px = (x + (y & 1) * 0.5) * s, py = y * s * 0.86, pz = z * s, w = 1 - (py + 2.4) / 7.4;
      if (py < -2.3 || Math.abs(px) > 4 * w || w < 0.02) continue;
      const shell = Math.abs(px) > 4 * w - 0.75 || py < -1.9 || z === 5 || z === -5;
      if (!shell || this.bee.length >= N) continue;
      const eye = z === 5 && Math.abs(Math.abs(px) - 1.2) < 0.45 && Math.abs(py + 0.35) < 0.75;
      this.bee.push({ p: new THREE.Vector3(px, py, pz), c: eye ? INK : z >= 3 ? CREAM : Math.floor((z + 6) / 2) % 2 ? DARK : GOLD });
    }
    this.spark.u.uC.value.set(0.7, 0.88, 1).multiplyScalar(4); this.spark.u.uJit.value = 0.9; this.spark.u.uWid.value = 0.06;
    const back = new THREE.Mesh(new THREE.SphereGeometry(150, 24, 12), mat(`varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
      `varying vec3 vD; void main(){ vec3 d=normalize(vD); vec3 c=mix(vec3(.075,.030,.020),vec3(.36,.15,.05),smoothstep(-.7,.9,d.y+.25*n2(d.xz*4.+uTime*.05))); gl_FragColor=vec4(c,1.); }`, {}, { side: THREE.BackSide }));
    this.scene.add(back, this.mesh, this.spark.mesh);
  }
  enter(): void { this.step = 0; this.t = 0; for (const a of this.now) a.s = 0; }
  go(d: number): boolean { this.step += d; this.t = 0; return this.step < STEPS.length; }

  /** Lay atom so two of its corners sit on a and b. */
  private span(o: Pose, a: THREE.Vector3, b: THREE.Vector3, flip = 1): void {
    X.subVectors(b, a); const l = X.length(); X.normalize(); Y.set(0, 0, flip); Z.crossVectors(X, Y).normalize(); Y.crossVectors(Z, X);
    // corners 2 and 3 of the unit pyramid form an edge along -x; its middle is at (0,-1/3,-.4714)
    M.makeBasis(X.clone().negate(), Y, Z.clone().negate()); o.q.setFromRotationMatrix(M); o.s = l / EDGE;
    o.p.copy(a).add(b).multiplyScalar(0.5).sub(new THREE.Vector3(0, -1 / 3, -0.4714).multiplyScalar(o.s).applyQuaternion(o.q));
  }
  private pose(i: number, o: Pose): void {
    const t = this.t, sd = this.seeds[i], spin = (x: number, y: number) => o.q.setFromEuler(new THREE.Euler(x, y, 0));
    // everyone not in the scene drifts about in the dark
    o.p.set((sd[0] - 0.5) * 46, (sd[1] - 0.5) * 34, -16 - sd[2] * 34); o.s = 0.25 + sd[3] * 0.5; o.c = sd[3] > 0.7 ? DARK : GOLD; spin(t * 0.2 + sd[0] * 6, t * 0.15 + sd[1] * 6);
    const P = (x: number, y: number) => new THREE.Vector3(x, y, 0);
    if (this.step === 0) { if (i === 0) { o.p.set(0, 0.2, 0); o.s = 2.3; o.c = GOLD; spin(Math.sin(t * 0.4) * 0.25, t * 0.5); } }
    else if (this.step === 1 || this.step === 2) {
      const cols = this.step === 1 ? 1 : 3, L = this.step === 1 ? 3 : 1.7;
      if (i < 3 * cols * cols) { // threes
        const g = Math.floor(i / 3), k = i % 3, cx = this.step === 1 ? -3.4 : -4.6 + (g % cols) * 1.7 + (Math.floor(g / cols) % 2) * 0.85, cy = this.step === 1 ? -0.9 : -2 + Math.floor(g / cols) * 1.48;
        const c = (n: number) => P(cx + Math.cos(Math.PI / 2 + (n * TAU) / 3) * L * 0.577, cy + Math.sin(Math.PI / 2 + (n * TAU) / 3) * L * 0.577);
        this.span(o, c(k), c(k + 1)); o.c = GOLD;
      } else if (i < 7 * cols * cols) { // fours
        const j = i - 3 * cols * cols, g = Math.floor(j / 4), k = j % 4;
        const beat = this.step === 1 ? 1 - smooth(1.2, 2.2, t % 5.5) + smooth(4.6, 5.3, t % 5.5) : 0.5 + 0.5 * Math.sin(t * 3 - (g % cols) * 0.7 - Math.floor(g / cols) * 0.5);
        const a = 0.13 + beat * 1.35, x0 = this.step === 1 ? 1.4 : 1.6 + (g % cols) * 1.75, y0 = this.step === 1 ? -2 : -2.4 + Math.floor(g / cols) * 1.75;
        const q = [P(0, 0), P(L, 0), P(L + Math.cos(a) * L, Math.sin(a) * L), P(Math.cos(a) * L, Math.sin(a) * L)].map((v) => v.add(P(x0 - Math.cos(a) * L * 0.4, y0)));
        this.span(o, q[k], q[(k + 1) % 4]); o.c = CREAM;
      }
    } else if (this.step === 3 || this.step === 4) {
      if (i < 5) { // five around the z axis; pinched shut they each give 1.47 degrees
        const cycle = t % 4.2, pinch = this.step === 4 ? smooth(1.4, 2.4, cycle) * (1 - smooth(2.7, 3.1, cycle)) : 0, dih = (70.5288 + 1.4712 * pinch) * (Math.PI / 180), a = Math.PI / 2 + ((7.36 * (1 - pinch)) / 2) * (Math.PI / 180) + dih * (i + 0.5);
        // edge between corners 2 and 3 goes on the axis; the opposite edge points outward
        const mid = new THREE.Vector3(0, -1 / 3, -0.4714), out = mid.clone().negate().normalize(), side = new THREE.Vector3(1, 0, 0);
        const from = new THREE.Matrix4().makeBasis(out, new THREE.Vector3().crossVectors(side, out), side), to = new THREE.Matrix4().makeBasis(new THREE.Vector3(Math.cos(a), Math.sin(a), 0), new THREE.Vector3(-Math.sin(a), Math.cos(a), 0), new THREE.Vector3(0, 0, 1));
        o.s = 2.5; o.q.setFromRotationMatrix(to.multiply(from.transpose())); o.p.copy(mid).multiplyScalar(-o.s).applyQuaternion(o.q); o.p.y -= 0.3; o.c = this.step === 4 ? (pinch > 0.5 ? CREAM : GOLD) : GOLD;
      }
    } else if (this.step === 5) { // pyramids trying to be a ball: more and more of them, never enough
      const n = Math.floor(clamp(t / 7) * (N - 5)) + 5;
      if (i < n) { const y = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996 + t * 0.12, r = Math.sqrt(1 - y * y), R = 3.1; X.set(Math.cos(a) * r, y, Math.sin(a) * r); o.p.copy(X).multiplyScalar(R); o.p.y += 0.3; o.q.setFromUnitVectors(TETRA[0], X); o.s = Math.min(2.2, (R * 2.6) / Math.sqrt(n)); o.c = GREY; }
    } else {
      const b = this.bee[i];
      if (b) { const br = 1 + 0.035 * Math.sin(t * 1.6 + b.p.y * 0.5), a = -0.62 + Math.sin(t * 0.35) * 0.35, x = b.p.x * br, z = b.p.z * br; o.p.set(x * Math.cos(a) + z * Math.sin(a), b.p.y * br - 0.3, -x * Math.sin(a) + z * Math.cos(a)).multiplyScalar(0.82); o.s = 0.52 + 0.03 * Math.sin(t * 2 + i); o.c = b.c; o.q.setFromEuler(new THREE.Euler(0, a + (i % 2 ? Math.PI : 0), 0)); }
    }
  }
  private goal: Pose = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: 0, c: GOLD };
  update(dt: number, cam: THREE.PerspectiveCamera): void {
    this.t += dt;
    const S = new THREE.Vector3(), settled = this.t > 1.6;
    for (let i = 0; i < N; i++) {
      const a = this.now[i], g = this.goal; this.pose(i, g);
      const k = damp(settled ? 14 : 2.2 + this.seeds[i][3] * 1.6, dt);
      a.p.lerp(g.p, k); a.q.slerp(g.q, k); a.s += (g.s - a.s) * k; a.c.lerp(g.c, damp(3, dt));
      this.mesh.setMatrixAt(i, M.compose(a.p, a.q, S.setScalar(a.s))); this.mesh.setColorAt(i, a.c);
    }
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true;
    const c = this.t % 4.2, on = (this.step === 3 && this.t > 1.5 ? 0.35 + 0.2 * Math.sin(this.t * 7) : 0) + (this.step === 4 && this.t > 1 ? (c < 2.3 ? 0.3 : c < 3 ? 1.4 : 0) : 0), far = this.step === 4 && c > 2.25 && c < 3 ? 9 : 4;
    this.spark.u.uC.value.copy(BLUE).multiplyScalar(4); this.spark.set(new THREE.Vector3(0, -0.2, 1.9), new THREE.Vector3(0, far - 0.3, 1.9), on);
    const narrow = cam.aspect < 0.8 ? 1.75 : 1, w = Math.sin(this.t * 0.22) * 0.8;
    cam.position.set(w * 1.6, 0.4 + w * 0.3, 15.5 * narrow); cam.up.set(0, 1, 0); cam.lookAt(0, -2.1 * narrow, 0); cam.fov = 42; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
}
