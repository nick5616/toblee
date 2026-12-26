// Moving light: flying pollen (small pyramids, of course), ribbons for the
// electric field, and the queen's lightning.
import * as THREE from 'three';
import { mat, tetraGeometry } from '../render/shared';
import { GLOW } from './sky';

interface Bit { p: THREE.Vector3; v: THREE.Vector3; to: (() => THREE.Vector3) | null; life: number; max: number; size: number; spin: number }
export class Pollen {
  readonly mesh: THREE.InstancedMesh;
  private bits: Bit[] = [];
  private next = 0;
  private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(); private S = new THREE.Vector3(); private T = new THREE.Vector3();
  constructor(private n = 420) {
    this.mesh = new THREE.InstancedMesh(tetraGeometry(), mat(
      `varying vec3 vN,vC,vP; void main(){ vec4 w=instanceMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(instanceMatrix)*normal); vC=instanceColor; gl_Position=projectionMatrix*viewMatrix*w; }`,
      `varying vec3 vN,vC,vP; void main(){ vec3 V=normalize(cameraPosition-vP); gl_FragColor=vec4(vC*(1.1+.9*max(dot(normalize(vN),V),0.)),1.); }`), n);
    this.mesh.frustumCulled = false;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0), c = new THREE.Color(1, 1, 1);
    for (let i = 0; i < n; i++) {
      this.bits.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), to: null, life: 0, max: 1, size: 0, spin: 0 });
      this.mesh.setMatrixAt(i, zero); this.mesh.setColorAt(i, c);
    }
  }
  emit(from: THREE.Vector3, vel: THREE.Vector3, color: THREE.Color, size: number, life: number, to: (() => THREE.Vector3) | null = null): void {
    const i = this.next = (this.next + 1) % this.n, b = this.bits[i];
    b.p.copy(from); b.v.copy(vel); b.to = to; b.life = b.max = life; b.size = size; b.spin = Math.random() * 6;
    this.mesh.setColorAt(i, color);
    this.mesh.instanceColor!.needsUpdate = true;
  }
  burst(at: THREE.Vector3, color: THREE.Color, n: number, speed: number, size = 0.16, life = 1.4): void {
    for (let i = 0; i < n; i++) this.emit(at, new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.35, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random())), color, size * (0.6 + Math.random()), life * (0.6 + 0.6 * Math.random()));
  }
  update(dt: number): void {
    for (let i = 0; i < this.n; i++) {
      const b = this.bits[i];
      if (b.life <= 0) continue;
      b.life -= dt;
      const t = 1 - b.life / b.max;
      if (b.to) {
        const g = b.to();
        this.T.subVectors(g, b.p);
        b.v.lerp(this.T.multiplyScalar(7 + 14 * t), Math.min(1, dt * (3 + 12 * t)));
        if (b.p.distanceTo(g) < 0.35) b.life = 0;
      } else { b.v.y -= 2.4 * dt; b.v.multiplyScalar(1 - 1.4 * dt); }
      b.p.addScaledVector(b.v, dt);
      const s = b.life <= 0 ? 0 : b.size * Math.min(1, t * 8, (b.life / b.max) * 4);
      this.M.compose(b.p, this.Q.setFromEuler(this.E.set(b.spin + t * 5, b.spin * 2 + t * 7, 0)), this.S.set(s, s, s));
      this.mesh.setMatrixAt(i, this.M);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** A camera-facing strip from A to B. Dashes for field lines, jitter for bolts. */
export class Ribbon {
  readonly mesh: THREE.Mesh;
  readonly u = { uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uSag: { value: 0 }, uC: { value: new THREE.Color(1, 1, 1) }, uWid: { value: 0.05 }, uJit: { value: 0 }, uDash: { value: 0 }, uAl: { value: 0 }, uSeed: { value: Math.random() * 100 } };
  constructor() {
    const n = 40, p: number[] = [], idx: number[] = [];
    for (let i = 0; i <= n; i++) p.push(i / n, -1, 0, i / n, 1, 0);
    for (let i = 0; i < n; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, mat(/* glsl */ `
      uniform vec3 uA,uB; uniform float uSag,uWid,uJit,uSeed; varying float vT,vS;
      vec3 at(float t){ vec3 p=mix(uA,uB,t); p.y+=uSag*4.*t*(1.-t);
        if(uJit>0.){ float k=floor(uTime*18.)+uSeed; float e=sin(t*3.14159); vec3 j=vec3(n2(vec2(t*9.,k))-.5,n2(vec2(t*9.,k+31.))-.5,n2(vec2(t*9.,k+77.))-.5)+.45*(vec3(n2(vec2(t*31.,k+5.)),n2(vec2(t*31.,k+9.)),n2(vec2(t*31.,k+13.)))-.5); p+=j*uJit*e; } return p; }
      void main(){ float t=position.x; vec3 p=at(t), q=at(min(t+.012,1.)), o=at(max(t-.012,0.)); vec3 d=normalize(q-o+1e-5), s=normalize(cross(d,cameraPosition-p)+1e-5);
        vT=t; vS=position.y; p+=s*position.y*uWid; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    /* glsl */ `uniform vec3 uC; uniform float uDash,uAl,uJit; varying float vT,vS;
      void main(){ float a=clamp(1.-abs(vS),0.,1.); a=uJit>0.?a*a*1.2+pow(a,8.)*3.:a; if(uDash>0.){ float f=fract(vT*uDash-uTime*1.6); a*=smoothstep(.0,.3,f)*smoothstep(1.,.55,f); }
        a*=uAl*smoothstep(0.,.06,vT)*smoothstep(1.,.94,vT); gl_FragColor=vec4(uC*a,0.); }`, this.u, { ...GLOW, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    this.mesh.visible = false;
  }
  set(a: THREE.Vector3, b: THREE.Vector3, alpha: number): void {
    this.u.uA.value.copy(a); this.u.uB.value.copy(b); this.u.uAl.value = alpha;
    this.mesh.visible = alpha > 0.01;
  }
}
