// The queen: a tetrahedron the size of a house, one eye, and a tubule out of
// each corner. She is the only one here who can make electricity.
import * as THREE from 'three';
import { damp, lerp, TAU } from '../core/math';
import { mat, TETRA } from '../render/shared';
import { Ribbon } from '../world/fx';
import { col, type HiveDef } from '../world/places';
import { STATION } from './interior';

const SIZE = 11.5;
/** Soft tetrahedron: subdivided faces, pulled a little toward a sphere so the corners read as plush. */
function softTetra(): THREE.BufferGeometry {
  const pos: number[] = [], bar: number[] = [], nor: number[] = [], n = 14;
  const V = TETRA, faces = [[0, 2, 1], [0, 3, 2], [0, 1, 3], [1, 2, 3]];
  const c = new THREE.Vector3();
  const soft = (p: THREE.Vector3) => { const l = p.length(), k = Math.min(1, 0.80 / Math.max(l, 1e-4)); return p.clone().multiplyScalar(lerp(1, k, 0.45) * (1 + 0.16 * (1 - Math.min(1, l)))); };
  for (const f of faces) {
    let [a, b, d] = f.map((i) => V[i]);
    if (b.clone().sub(a).cross(d.clone().sub(a)).dot(a) < 0) [b, d] = [d, b];
    const pt = (i: number, j: number) => c.clone().addScaledVector(a, 1 - (i + j) / n).addScaledVector(b, i / n).addScaledVector(d, j / n);
    const push = (i: number, j: number) => {
      const p = pt(i, j), s = soft(p), e = 0.01, t1 = b.clone().sub(a).normalize(), t2 = d.clone().sub(a).normalize();
      const nn = soft(p.clone().addScaledVector(t1, e)).sub(s).cross(soft(p.clone().addScaledVector(t2, e)).sub(s)).normalize();
      pos.push(s.x, s.y, s.z); nor.push(nn.x, nn.y, nn.z); bar.push(1 - (i + j) / n, i / n, j / n);
    };
    for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) {
      push(i, j); push(i + 1, j); push(i, j + 1);
      if (i + j < n - 1) { push(i + 1, j); push(i + 1, j + 1); push(i, j + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aBary', new THREE.Float32BufferAttribute(bar, 3));
  return g;
}

export class Queen {
  readonly group = new THREE.Group();
  readonly body = new THREE.Group();
  private c = { base: { value: new THREE.Color() }, stripe: { value: new THREE.Color() }, glow: { value: new THREE.Color() } };
  private eye: { uLook: { value: THREE.Vector2 }; uLid: { value: number }; uIris: { value: THREE.Color } } = { uLook: { value: new THREE.Vector2() }, uLid: { value: 1 }, uIris: { value: new THREE.Color() } };
  private tubes: { u: { p0: { value: THREE.Vector3 }; p1: { value: THREE.Vector3 }; p2: { value: THREE.Vector3 }; p3: { value: THREE.Vector3 } }; v: THREE.Vector3 }[] = [];
  private arcs = Array.from({ length: 4 }, () => new Ribbon());
  private arcT = 0; private blink = 3; private t = 0; private yaw = 0; private pitch = 0;
  private mood = 0;
  constructor() {
    const shells = 9, geo = softTetra();
    for (let i = 0; i < shells; i++) {
      const m = new THREE.Mesh(geo, mat(
        /* glsl */ `attribute vec3 aBary; uniform float uSh; varying vec3 vP,vN,vB,vL; void main(){ vB=aBary; vec3 p=position*${SIZE.toFixed(1)}*(1.+.012*sin(uTime*1.3)); p+=normalize(normal+vec3(0.,-.4*uSh,0.))*uSh*.85*(1.-.9*smoothstep(.10,.26,min(aBary.x+.08,min(aBary.y,aBary.z)+.04))); vL=position; vec4 w=modelMatrix*vec4(p,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
        /* glsl */ `uniform float uSh; uniform vec3 uBase,uStripe,uGlow; varying vec3 vP,vN,vB,vL;
        void main(){ vec3 V=normalize(cameraPosition-vP),N=normalize(vN);
          if(uSh>0.){ vec2 q=vec2(vB.x*46.+vB.y*23.,vB.y*40.)*1.15; vec2 g=floor(q),f=fract(q)-.5; float h=h21(g+floor(vL.z)); if(length(f)*(1.+uSh*1.3)>.6*(.4+h)||h<uSh*.8) discard; }
          float y=vL.y; float b=smoothstep(-.1,.1,sin(y*13.+.4))*smoothstep(.98,.7,y)*(1.-smoothstep(.12,.55,y)*.0);
          float faceClear=smoothstep(.23,.34,min(vB.x+.10,min(vB.y,vB.z)+.04)); vec3 a=mix(uBase,uStripe,b*(1.-faceClear*step(.3,-vN.y+1.)));
          a*=mix(.55,1.15,uSh); vec3 c=lit(a,N,V,1.,.7); float r=pow(1.-max(dot(N,V),0.),2.5); c+=uGlow*r*.8+a*.10;
          float tip=max(vB.x,max(vB.y,vB.z)); c+=uGlow*smoothstep(.86,1.,tip)*(1.2+.8*sin(uTime*3.));
          gl_FragColor=vec4(air(c,vP),1.); }`,
        { uSh: { value: i / (shells - 1) }, uBase: this.c.base, uStripe: this.c.stripe, uGlow: this.c.glow }));
      this.body.add(m);
    }
    // the eye, floated just in front of the face that looks along +z
    const eye = new THREE.Mesh(new THREE.PlaneGeometry(10.6, 7.2), mat(
      `varying vec2 vQ; varying vec3 vP; void main(){ vQ=uv*2.-1.; vQ.x*=1.47; vec4 w=modelMatrix*vec4(position.xy,-.03*dot(position.xy,position.xy),1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      /* glsl */ `uniform vec2 uLook; uniform float uLid; uniform vec3 uIris,uStripe; varying vec2 vQ; varying vec3 vP;
      float tri(vec2 p){ return max(abs(p.x)*.866+p.y*.5,-p.y); }
      void main(){ float open=mix(.04,.80,uLid); float ax=abs(vQ.x)/1.32; float top=open*(1.-ax*ax), bot=-open*.80*(1.-ax*ax);
        float in_=min(top-vQ.y,vQ.y-bot); float rim=.13; if(in_<-rim*(1.-ax*.6)||ax>1.) discard;
        vec3 c=uStripe*.35; if(in_>0.){ vec2 q=vQ-uLook*.42; float r=mix(length(q),tri(vec2(q.x,-q.y))*1.5,.22)/.60;
          c=vec3(1.,.95,.84)*(.62+.38*smoothstep(0.,.35,in_)); 
          float an=atan(q.y,q.x); float fib=.65+.5*n2(vec2(an*9.,r*3.))+.25*sin(an*30.);
          // compound iris: facets, three-sided
          vec2 k=vec2(q.x+q.y*.577,q.y*1.1547)*11.; vec2 f=fract(k); float e=min(min(f.x,f.y),abs(1.-f.x-f.y));
          vec3 ir=uIris*fib*(.45+1.5*r)*(.6+.4*smoothstep(.0,.16,e)); c=mix(c,ir,smoothstep(1.,.95,r)); c=mix(c,uStripe*.2,smoothstep(.10,.0,abs(r-.98))*.8);
          float p=tri(vec2(q.x,q.y)); c=mix(c,vec3(.02,.008,.012),smoothstep(.185,.165,p));
          c+=vec3(1.)*smoothstep(.10,.07,length(q-vec2(-.17,.19)))+vec3(.7)*smoothstep(.05,.03,length(q-vec2(.16,-.12)));
          c*=mix(.55,1.,smoothstep(0.,.22,top-vQ.y)); }
        gl_FragColor=vec4(air(c*1.05,vP),1.); }`, { ...this.eye, uStripe: this.c.stripe }, { side: THREE.DoubleSide }));
    // that face's normal tilts up; seat the eye on it
    const nrm = new THREE.Vector3(0, 1 / 3, 0.9428);
    eye.position.copy(nrm).multiplyScalar(SIZE * 0.335 + 2.35);
    eye.lookAt(nrm.clone().multiplyScalar(100));
    this.body.add(eye);
    // The body geometry has corners at 90/210/330 degrees; turn it so a face looks forward.
    for (const o of this.body.children) if (o !== eye) o.rotation.y = Math.PI;

    // one up to the tip, three along the floor (under the combs) to the doorways
    const ends = [[0, 66, 0], [0, -21, -22], [-52, -20.5, -30], [52, -20.5, -30]];
    TETRA.forEach((v, i) => {
      const u = { p0: { value: new THREE.Vector3() }, p1: { value: new THREE.Vector3() }, p2: { value: new THREE.Vector3() }, p3: { value: new THREE.Vector3() } };
      const n = 46, r = 9, p: number[] = [], idx: number[] = [];
      for (let a = 0; a <= n; a++) for (let b = 0; b <= r; b++) p.push(a / n, (b / r) * TAU, 0);
      for (let a = 0; a < n; a++) for (let b = 0; b < r; b++) { const q = a * (r + 1) + b; idx.push(q, q + 1, q + r + 1, q + 1, q + r + 2, q + r + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx);
      const m = new THREE.Mesh(g, mat(/* glsl */ `uniform vec3 p0,p1,p2,p3; varying vec3 vP,vN; varying float vT;
        vec3 B(float t){ float s=1.-t; return s*s*s*p0+3.*s*s*t*p1+3.*s*t*t*p2+t*t*t*p3; }
        void main(){ float t=position.x; vT=t; vec3 c=B(t),d=normalize(B(t+.01)-c); vec3 x=normalize(cross(d,vec3(.31,.2,.93))),y=cross(d,x);
          float bul=exp(-pow((fract(t*1.6-uTime*.32)-.5)*7.,2.)); float r=.95+.25*sin(t*60.)*.3+bul*.75+.5*smoothstep(.1,0.,t); vec3 o=x*cos(position.y)+y*sin(position.y); vN=o; vP=c+o*r; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      /* glsl */ `uniform vec3 uBase,uStripe,uGlow; varying vec3 vP,vN; varying float vT; void main(){ vec3 V=normalize(cameraPosition-vP),N=normalize(vN); float bul=exp(-pow((fract(vT*1.6-uTime*.32)-.5)*7.,2.)); float seg=smoothstep(.0,.3,sin(vT*60.));
        vec3 c=lit(mix(uStripe,uBase,seg*.7+.15),N,V,1.,.4)+uGlow*(bul*1.5+.4*pow(1.-max(dot(N,V),0.),2.)); gl_FragColor=vec4(air(c,vP),1.); }`,
      { ...u, uBase: this.c.base, uStripe: this.c.stripe, uGlow: this.c.glow }));
      m.frustumCulled = false;
      u.p3.value.set(ends[i][0], ends[i][1], ends[i][2]);
      this.group.add(m);
      this.tubes.push({ u, v: new THREE.Vector3(-v.x, v.y, -v.z).multiplyScalar(SIZE * 0.93) });
    });
    this.body.position.copy(STATION.queen);
    this.group.add(this.body, ...this.arcs.map((a) => a.mesh));
  }
  dress(d: HiveDef): void {
    this.c.base.value.copy(col(d.base)); this.c.stripe.value.copy(col(d.stripe)); this.c.glow.value.copy(col(d.honey)).multiplyScalar(0.9);
    this.eye.uIris.value.copy(col(d.honey)).lerp(col(d.wax), 0.35).multiplyScalar(1.1);
    this.body.scale.set(d.shape[1] > 1.2 ? 0.86 : 1, d.shape[1] > 1.2 ? 1.2 : 1, 1);
    this.body.userData.tilt = d.shape[0] * 0.22;
    this.arcs.forEach((a) => a.u.uC.value.set(0.75, 0.88, 1).lerp(col(d.honey), 0.35).multiplyScalar(2.4));
  }
  /** Lean in when she speaks. */
  speak(): void { this.mood = 1; this.arcT = 0; }
  update(dt: number, look: THREE.Vector3): void {
    this.t += dt; this.mood = Math.max(0, this.mood - dt * 0.5);
    const b = this.body, d = look.clone().sub(b.position), dist = d.length();
    const k = damp(2.2, dt);
    this.yaw += (Math.max(-1.1, Math.min(1.1, Math.atan2(d.x, d.z))) - this.yaw) * k;
    this.pitch += (Math.max(-0.5, Math.min(0.45, -Math.asin(d.y / dist) + 0.18)) - this.pitch) * k;
    b.position.y = STATION.queen.y + Math.sin(this.t * 0.7) * 0.9;
    b.rotation.set(this.pitch, this.yaw, Math.sin(this.t * 0.5) * 0.04 + (b.userData.tilt ?? 0), 'YXZ');
    b.updateMatrixWorld();
    const l = b.worldToLocal(look.clone()).normalize();
    this.eye.uLook.value.lerp(new THREE.Vector2(l.x * 1.1, (l.y - 0.33) * 1.1), damp(9, dt));
    this.blink -= dt;
    if (this.blink < -0.24) this.blink = 2 + Math.random() * 5;
    const lid = this.blink < 0 ? Math.abs(this.blink + 0.12) / 0.12 : 1;
    this.eye.uLid.value = lid * (0.82 + 0.18 * this.mood);
    for (const { u, v } of this.tubes) {
      const p = u.p0.value.copy(v).applyMatrix4(b.matrixWorld), o = p.clone().sub(b.position).normalize();
      const up = v.y > 0, sway = Math.sin(this.t * 0.6 + v.x) * 1.5;
      if (up) { u.p1.value.copy(p).addScaledVector(o, 12); u.p2.value.set(sway * 2, 48, 4); }
      else { u.p1.value.copy(p).add(new THREE.Vector3(o.x * 3, -14 + sway, o.z * 4)); u.p2.value.set(u.p3.value.x * 0.45, -24, lerp(p.z, u.p3.value.z, 0.35)); }
    }
    this.arcT -= dt;
    if (this.arcT <= 0) {
      this.arcT = 0.5 + Math.random() * (this.mood > 0 ? 0.3 : 1.8);
      const a = this.arcs[Math.floor(Math.random() * 4)], i = Math.floor(Math.random() * 4), j = (i + 1 + Math.floor(Math.random() * 3)) % 4;
      a.u.uJit.value = 6; a.u.uWid.value = 0.22; a.mesh.userData = { i, j, life: 0.35 + Math.random() * 0.3 };
    }
    for (const a of this.arcs) {
      const s = a.mesh.userData as { i?: number; j?: number; life?: number };
      if (!s.life || s.life <= 0) { a.mesh.visible = false; continue; }
      s.life -= dt;
      a.set(this.tubes[s.i!].u.p0.value, this.tubes[s.j!].u.p0.value, Math.min(1, s.life * 5));
    }
  }
}
