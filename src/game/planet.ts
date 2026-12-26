// The planet from outside, for the moments when it moves.
//
// It is a pyramid, and it cannot spin, because spinning is a round thing to
// do. It can only sit in a notch. All day it leans a little further, which is
// why the sun crosses the sky, and when it has leaned as far as it can it goes
// over onto its next face, all at once. Its pull has four sides, so its air is
// a pyramid as well, a little bigger, with the edge mountains poking through.
import * as THREE from 'three';
import { clamp, damp, fbm, lerp, mulberry, noise2, smooth, TAU } from '../core/math';
import { mat, TETRA, tetraGeometry } from '../render/shared';
import { Pollen } from '../world/fx';
import { GLOW } from '../world/sky';
import { col, HIVES, LAKE, REGIONS, regionWeight } from '../world/places';

const R = 10, IN = R / 3, AIR = 1.5, MAP = (R * 0.4714) / 1180; // map metres to planet units
const TIP = (109.4712 * Math.PI) / 180; // from one face's normal to the next
export type Trip = 'arrive' | 'dusk' | 'dawn';
/** Beats of each trip: [start, end, text]. */
const LINES: Record<Trip, (day: number) => [number, number, string][]> = {
  arrive: () => [[0.8, 5.4, 'This is a planet.'], [5.8, 10.6, 'It never learned to be round. Neither did its sky.']],
  dusk: () => [[0.5, 4.9, 'It cannot spin. It leans all day, a little further every hour.'], [5.2, 7.0, 'And then it tips.'], [8.6, 13.0, 'Your side goes dark. Another side wakes up.']],
  dawn: (d) => [[0.3, 2.6, 'Hold on.'], [4.4, 8.4, `Day ${d}. The sun has found your side again.`]],
};
const LENGTH: Record<Trip, number> = { arrive: 11.4, dusk: 13.4, dawn: 9.2 };

export class Planet {
  readonly scene = new THREE.Scene();
  trip: Trip = 'arrive'; t = 0; done = false;
  /** Set for one frame when something should be heard. */
  cue: 'creak' | 'whoosh' | 'clunk' | null = null;
  shake = 0;
  private globe = new THREE.Group(); private moons: THREE.Mesh[] = [];
  private q0 = new THREE.Quaternion(); private axis = [new THREE.Vector3(), new THREE.Vector3()];
  private n0 = TETRA[0].clone().negate(); // our face, in the planet's own frame
  private home = new THREE.Vector3(); private light = { value: new THREE.Vector3(-0.72, 0.42, 0.55).normalize() };
  private eye = { uCO: { value: new THREE.Vector3() }, uLO: { value: new THREE.Vector3() } }; // camera and sun, as the planet sees them
  private ring = { uT: { value: 99 }, uA: { value: 1 } }; private dust = new Pollen(260); private last = 0;

  constructor() {
    const r = mulberry(12), L = { uL: this.light };
    const parts: number[][] = [[], [], [], []]; // position, normal, colour, extra (hive glow, sea)
    const c = new THREE.Color(), t = new THREE.Color(), N = 72;
    TETRA.forEach((V, fi) => {
      const n = V.clone().negate(), corners = TETRA.filter((_, i) => i !== fi).map((v) => v.clone().multiplyScalar(R)), mid = n.clone().multiplyScalar(IN);
      const e1 = corners[0].clone().sub(mid).normalize(), e2 = new THREE.Vector3().crossVectors(n, e1);
      const [a, b, d] = corners[1].clone().sub(corners[0]).cross(corners[2].clone().sub(corners[0])).dot(n) > 0 ? corners : [corners[0], corners[2], corners[1]];
      const tone = [null, ['#3d5aa8', '#8fb4ff', '#e8e2ff'], ['#4a7a3c', '#a8b548', '#d9773a'], ['#c9d4e8', '#f3e9f7', '#9a8fc4']][fi];
      const at = (i: number, j: number) => {
        const u = i / N, v = j / N, w = 1 - u - v, p = a.clone().multiplyScalar(w).addScaledVector(b, u).addScaledVector(d, v), rel = p.clone().sub(mid), x = rel.dot(e1) / MAP, z = rel.dot(e2) / MAP;
        const edge = Math.min(u, v, w) * 3, ridge = 1 - smooth(0.02, 0.3, edge); let h = (fbm(x * 0.004 + fi * 31, z * 0.004, 4) - 0.47) * 0.5, sea = 0;
        h += ridge * (0.12 + 0.75 * Math.abs(noise2(x * 0.012 + fi * 9, z * 0.012) - 0.5)) * smooth(0, 0.05, edge);
        if (fi === 0) {
          c.set(REGIONS[0].tint);
          for (let q = 1; q < REGIONS.length; q++) c.lerp(t.set(REGIONS[q].tint), regionWeight(REGIONS[q], x, z));
          if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r) { sea = 1; h = -0.05; }
        } else {
          const k = fbm(x * 0.0032 + fi * 7, z * 0.0032 + 3, 5); sea = fi === 1 && k < 0.47 ? 1 : 0;
          c.set(tone![0]).lerp(t.set(tone![1]), smooth(0.36, 0.52, k)).lerp(t.set(tone![2]), smooth(0.52, 0.66, k)); if (sea) { c.set('#16306e'); h = -0.04; }
        }
        c.lerp(t.set('#f3dcc2'), ridge * 0.55).multiplyScalar(0.72 + 0.5 * noise2(x * 0.03 + fi, z * 0.03));
        return { p: p.addScaledVector(n, h), c: [c.r, c.g, c.b], sea };
      };
      const grid: ReturnType<typeof at>[][] = []; for (let i = 0; i <= N; i++) { grid.push([]); for (let j = 0; j <= N - i; j++) grid[i].push(at(i, j)); }
      const tri = (...v: ReturnType<typeof at>[]) => { const m = v[1].p.clone().sub(v[0].p).cross(v[2].p.clone().sub(v[0].p)).normalize().multiplyScalar(0.42).add(n).normalize(); for (const q of v) { parts[0].push(q.p.x, q.p.y, q.p.z); parts[1].push(m.x, m.y, m.z); parts[2].push(...q.c); parts[3].push(q.sea); } };
      for (let i = 0; i < N; i++) for (let j = 0; j < N - i; j++) { tri(grid[i][j], grid[i + 1][j], grid[i][j + 1]); if (i + j < N - 1) tri(grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]); }
      // hives: ours is the bright one
      if (fi === 0) for (const h of HIVES) this.hive(mid.clone().addScaledVector(e1, h.x * MAP).addScaledVector(e2, h.z * MAP), n, col(h.honey), h.id === 'equila' ? 0.58 : 0.36, h.id === 'equila', L);
      else for (let q = 0; q < 5; q++) { const g = r() * TAU, s = Math.sqrt(r()) * 760 * MAP; this.hive(mid.clone().addScaledVector(e1, Math.cos(g) * s).addScaledVector(e2, Math.sin(g) * s), n, col(['#ffd27a', '#ffb0a0', '#c9b4ff'][q % 3]), 0.24, false, L); }
    });
    const g = new THREE.BufferGeometry(); (['position', 'normal', 'aCol', 'aSea'] as const).forEach((k, i) => g.setAttribute(k, new THREE.Float32BufferAttribute(parts[i], i === 3 ? 1 : 3)));
    this.globe.add(new THREE.Mesh(g, mat(
      `attribute vec3 aCol; attribute float aSea; varying vec3 vP,vN,vC,vO; varying float vS; void main(){ vO=position; vC=aCol; vS=aSea; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*w; }`,
      /* glsl */ `uniform vec3 uL; varying vec3 vP,vN,vC,vO; varying float vS; void main(){ vec3 V=normalize(cameraPosition-vP),N=normalize(vN); float d=max(dot(N,uL),0.); vec3 c=vC*(vec3(.030,.034,.085)+vec3(1.45,1.12,.76)*d);
        c+=vS*vec3(1.6,1.2,.7)*pow(max(dot(reflect(-V,N),uL),0.),40.)*2.*step(.01,d); c+=vC*vec3(.25,.3,.7)*.10*pow(1.-max(dot(N,V),0.),3.); gl_FragColor=vec4(c,1.); }`, L)));
    // The air: a bigger pyramid around the first. Each view ray is followed through it until it
    // leaves or meets the ground, so it is thin looking straight down and thick along the edges.
    const air = new THREE.Mesh(tetraGeometry(), mat(`varying vec3 vO; void main(){ vec4 w=modelMatrix*vec4(position,1.); vO=position*${(3 * (IN + AIR)).toFixed(3)}; gl_Position=projectionMatrix*viewMatrix*w; }`,
      /* glsl */ `uniform vec3 uCO,uLO; varying vec3 vO;
        const float IN=${IN.toFixed(4)}, TH=${AIR.toFixed(3)};
        vec4 sides(vec3 p){ return -vec4(p.y, dot(p,vec3(0.,-.33333,.94281)), dot(p,vec3(-.81650,-.33333,-.47140)), dot(p,vec3(.81650,-.33333,-.47140))); }
        float top(vec4 s){ return max(max(s.x,s.y),max(s.z,s.w)); }
        vec2 span(vec4 o,vec4 d,float k){ vec2 r=vec2(-1e5,1e5); for(int i=0;i<4;i++){ float t=(k-o[i])/(abs(d[i])<1e-5?1e-5:d[i]); if(d[i]<0.) r.x=max(r.x,t); else r.y=min(r.y,t); } return r; }
        void main(){
          vec3 rd=normalize(vO-uCO); vec4 so=sides(uCO), sd=sides(rd); vec2 a=span(so,sd,IN+TH), g=span(so,sd,IN), k=span(so,sd,IN+.24);
          bool ground=g.x<g.y&&g.y>0.; float t0=max(a.x,0.), t1=ground?max(g.x,t0):a.y; if(t1<=t0) discard;
          float st=(t1-t0)/12., sum=0.; vec3 lit_=vec3(0.);
          for(int i=0;i<12;i++){ vec3 p=uCO+rd*(t0+st*(float(i)+.5)); vec4 s=sides(p); float m=top(s), h=clamp(1.-(m-IN)/TH,0.,1.); float w=(h*h*.8+.10)*st; vec4 q=max(s-m+.9,0.); q/=q.x+q.y+q.z+q.w;
            vec3 n=-(q.x*vec3(0.,1.,0.)+q.y*vec3(0.,-.33333,.94281)+q.z*vec3(-.8165,-.33333,-.4714)+q.w*vec3(.8165,-.33333,-.4714)); float d=dot(normalize(n),uLO);
            lit_+=w*mix(vec3(.26,.50,1.),vec3(1.,.66,.36),smoothstep(.55,-.05,d))*smoothstep(-.28,.40,d); sum+=w; }
          float thin=ground?.5:1.; vec3 c=lit_*.34*thin; float al=1.-exp(-sum*.10*thin);
          if(k.x<k.y&&k.x>0.){ vec3 p=uCO+rd*k.x; vec4 s=sides(p); float m=top(s), m2=-1e5; for(int i=0;i<4;i++) if(s[i]<m-1e-4) m2=max(m2,s[i]);
            vec3 n=m==s.x?vec3(0.,-1.,0.):m==s.y?vec3(0.,.33333,-.94281):m==s.z?vec3(.8165,.33333,.4714):vec3(-.8165,.33333,.4714), u=normalize(cross(n,vec3(.31,.17,.93))), v=cross(n,u); vec2 q=vec2(dot(p,u),dot(p,v))*1.1+n.xz*9.;
            float cl=smoothstep(.50,.74,fbm2(q+fbm2(q*1.7+uTime*.02)*1.1))*smoothstep(.5,2.6,m-m2), d=dot(uLO,n);
            c=mix(c,mix(vec3(.05,.05,.11),vec3(1.25,1.08,.88),smoothstep(-.2,.4,d)),cl*.72); al=1.-(1.-al)*(1.-cl*.72); }
          gl_FragColor=vec4(c,al); }`, this.eye, { transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
    air.scale.setScalar(3 * (IN + AIR)); air.renderOrder = 1; air.frustumCulled = false; this.globe.add(air);
    this.scene.add(this.globe);

    // the sky between things: stars, and a faint grain, because space has notches too
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), mat(`varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
      /* glsl */ `varying vec3 vD; void main(){ vec3 d=normalize(vD); vec3 c=mix(vec3(.012,.008,.030),vec3(.085,.030,.075),fbm2(d.xy*2.2+d.z*1.7)); c+=vec3(.10,.045,.02)*pow(max(-d.x*.8+d.y*.3,0.),3.);
        for(int i=0;i<2;i++){ float s=i==0?90.:190.; vec3 q=d*s; vec3 id=floor(q); float h=h21(id.xy+id.z*17.3+float(i)*5.); vec3 f=fract(q)-.5; float t=max(abs(f.x)*.866+f.y*.5,-f.y); c+=mix(vec3(1.,.82,.6),vec3(.7,.8,1.),fract(h*91.))*step(.986,h)*smoothstep(.20,.02,length(vec2(t,f.z*.6)))*(.5+.5*sin(uTime*1.4+h*800.))*1.5; }
        gl_FragColor=vec4(c,1.); }`, {}, { side: THREE.BackSide, depthWrite: false })));
    const quad = (size: number, fs: string, u: Record<string, { value: unknown }>, face: boolean) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat(`varying vec2 vQ; void main(){ vQ=uv*2.-1.; ${face ? 'vec4 c=viewMatrix*vec4(modelMatrix[3].xyz,1.); c.xy+=position.xy; gl_Position=projectionMatrix*c;' : 'gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);'} }`,
        `varying vec2 vQ; float tri(vec2 p){ return max(abs(p.x)*.866+p.y*.5,-p.y); } ${fs}`, u, { ...GLOW, depthWrite: false, side: THREE.DoubleSide }));
      m.frustumCulled = false; this.scene.add(m); return m;
    };
    quad(90, `void main(){ float t=tri(vQ); vec3 c=vec3(1.,.62,.26)*(smoothstep(.062,.050,t)*7.+.030/(t+.02)*smoothstep(1.,.2,length(vQ))*.55); float h=abs(t-.30); c+=vec3(1.,.7,.4)*.10*exp(-h*h*1500.); gl_FragColor=vec4(c,0.); }`, {}, true).position.set(-50, 21, -52);
    // the knock that goes out when it lands: a three-sided ripple
    quad(110, `uniform float uT,uA; void main(){ float t=tri(vQ), c=0.; for(int i=0;i<3;i++){ float r=.13+(uT-float(i)*.28)*.30; if(r>.13) c+=exp(-pow((t-r)*(95.-float(i)*18.),2.))*exp(-(uT-float(i)*.28)*1.5)*(1.-float(i)*.25); } gl_FragColor=vec4(vec3(1.,.78,.42)*c*uA*.75,0.); }`, this.ring, true);
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(tetraGeometry(), mat(`attribute vec3 aBary; varying vec3 vN,vP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*w; }`,
        `uniform vec3 uL,uC; varying vec3 vN,vP; void main(){ float d=max(dot(normalize(vN),uL),0.); gl_FragColor=vec4(uC*(.05+1.5*d)*(.75+.4*n2(vP.xy*2.+vP.z)),1.); }`, { ...L, uC: { value: col(['#ffd9a8', '#c7b4e8', '#e89a82'][i]) } }, { transparent: true }));
      m.scale.setScalar([1.5, 0.85, 0.55][i]); this.scene.add(m); this.moons.push(m);
    }
    // A gas giant, a long way off. Nothing solid in it at all, and it still has four corners. Its stripes go round in threes.
    const giant = new THREE.Mesh(tetraGeometry(), mat(`attribute vec3 aBary; varying vec3 vN,vB,vO; void main(){ vB=aBary; vO=position; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }`,
      /* glsl */ `uniform vec3 uL; varying vec3 vN,vB,vO; void main(){ float d=max(dot(normalize(vN),uL),0.), e=min(vB.x,min(vB.y,vB.z))*3.; vec2 q=vO.xy*2.2+vO.z*1.7; float s=e+(fbm2(q*2.+vec2(uTime*.03,0.))-.5)*.10;
        float b=smoothstep(.15,.85,fbm2(vec2(s*9.,3.))+.12*sin(s*30.)), b2=.5+.5*sin(s*9.+1.); vec3 c=mix(mix(vec3(.62,.30,.20),vec3(.98,.78,.52),b),mix(vec3(.42,.24,.42),vec3(1.,.90,.74),b2),.5);
        c*=c*(.16+.95*d); c+=vec3(.9,.5,.35)*.10*smoothstep(.10,0.,e)*(.3+d); gl_FragColor=vec4(c,1.); }`, L));
    giant.scale.setScalar(12); giant.position.set(38, -13, -58); giant.rotation.set(0.25, 1.35, 0.3); this.scene.add(giant);
    this.scene.add(this.dust.mesh);

    // Our face toward the camera and the sun, corner up.
    const want = new THREE.Vector3(-0.2, 0.16, 0.97).normalize(), up = TETRA[1].clone().addScaledVector(this.n0, -TETRA[1].dot(this.n0)).normalize();
    const from = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, this.n0), up, this.n0), u2 = new THREE.Vector3(0.12, 1, 0); u2.addScaledVector(want, -u2.dot(want)).normalize();
    this.q0.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(u2, want), u2, want).multiply(from.clone().transpose()));
    [2, 3].forEach((j, k) => this.axis[k].crossVectors(TETRA[j].clone().negate(), this.n0).normalize().applyQuaternion(this.q0));
  }
  private hive(p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color, s: number, ours: boolean, L: { uL: { value: THREE.Vector3 } }): void {
    const m = new THREE.Mesh(tetraGeometry(), mat(`varying vec3 vN; void main(){ vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }`,
      `uniform vec3 uL,uC; varying vec3 vN; void main(){ float d=max(dot(normalize(vN),uL),0.); gl_FragColor=vec4(uC*(.18+1.2*d+${ours ? '1.7*(.85+.15*sin(uTime*2.))' : '.75'}*(1.-d)),1.); }`, { ...L, uC: { value: c } }));
    m.position.copy(p).addScaledVector(n, s * 0.45); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n); m.scale.setScalar(s); this.globe.add(m);
    if (ours) this.home.copy(p).addScaledVector(n, s * 0.5);
  }

  start(trip: Trip): void { this.trip = trip; this.t = 0; this.last = 0; this.done = false; this.ring.uT.value = 99; this.shake = 0; }
  /** The line on screen right now, and how much of its reading time is left (1..0). */
  line(day: number): [string, number] {
    for (const [a, b, s] of LINES[this.trip](day)) if (this.t >= a && this.t < b) return [s, 1 - (this.t - a) / (b - a)];
    return ['', 0];
  }
  get length(): number { return LENGTH[this.trip]; }
  skip(): void { if (this.t < LENGTH[this.trip] - 0.6) this.t = this.last = LENGTH[this.trip] - 0.6; }
  /** 0..1 white-gold fade at the end of a dive. */
  get fade(): number { const l = LENGTH[this.trip]; return this.trip === 'dusk' ? 0 : smooth(l - 1.1, l - 0.1, this.t); }

  /** How far over it has gone at time t: a long lean, a held breath, the fall, a small settle. */
  private tipAt(t: number, lean: number, go: number): number {
    if (t < go) { const k = clamp(t / go); return 0.26 * smooth(0, 1, k) * lerp(1, 0.94 + 0.06 * Math.sin(t * 9), smooth(0.55, 1, k)) * lean + 0.02 * smooth(0.85, 1, k); }
    const k = (t - go) / 1.55; if (k < 1) { const a = 0.28 * lean + 0.02 * (1 - lean); return a + (TIP - a) * k * k * k * (k * (k * 6 - 15) + 10); }
    const s = t - go - 1.55; return TIP + Math.sin(s * 11) * 0.055 * Math.exp(-s * 3.2);
  }
  update(dt: number, cam: THREE.PerspectiveCamera): void {
    this.last = this.t; this.t += dt; this.cue = null;
    const t = this.t, len = LENGTH[this.trip], q = new THREE.Quaternion(), GO = this.trip === 'dusk' ? 5.4 : 1.7, passed = (x: number) => this.last < x && t >= x;
    if (this.trip === 'dusk') q.setFromAxisAngle(this.axis[0], this.tipAt(t, 1, GO));
    else if (this.trip === 'dawn') q.setFromAxisAngle(this.axis[1], TIP - this.tipAt(t, 0.35, GO));
    this.globe.quaternion.copy(q).multiply(this.q0);
    if (this.trip !== 'arrive') {
      if (passed(this.trip === 'dusk' ? 2.6 : 0.25)) this.cue = 'creak';
      if (passed(GO + 0.15)) this.cue = 'whoosh';
      if (passed(GO + 1.45)) {
        this.cue = 'clunk'; this.ring.uT.value = 0; this.shake = 1;
        const e = new THREE.Vector3(), gold = col('#ffcf7a');
        for (let i = 0; i < 150; i++) { const a = TETRA[i % 4], b = TETRA[(i + 1 + (i >> 2) % 3) % 4]; e.copy(a).lerp(b, Math.random()).multiplyScalar(R).applyQuaternion(this.globe.quaternion); this.dust.emit(e, e.clone().normalize().multiplyScalar(1 + Math.random() * 3.5), gold, 0.07 + Math.random() * 0.12, 2.5 + Math.random() * 2.5); }
      }
    }
    this.ring.uT.value += dt; this.shake = Math.max(0, this.shake - dt * 1.3); this.dust.update(dt);
    this.moons.forEach((m, i) => { // orbits here have three corners as well, and moons turn in clicks
      const p = (t * [0.022, 0.034, 0.05][i] + i * 0.37 + 0.2) * 3, k = Math.floor(p), f = p - k, rad = [23, 19, 28][i], c = (n: number) => { const a = (n * TAU) / 3 + i; return new THREE.Vector3(Math.cos(a) * rad, Math.sin(a) * rad * 0.42 + [5, -4, 8][i], Math.sin(a) * rad * 0.75 - 6); };
      m.position.copy(c(k).lerp(c(k + 1), f));
      const tick = t * [0.5, 0.8, 1.1][i], w = Math.floor(tick) + smooth(0.75, 1, tick % 1); m.rotation.set(0.4 + i, (w * TAU) / 3, 0.3);
    });

    const n = this.n0.clone().applyQuaternion(this.globe.quaternion), n0 = this.n0.clone().applyQuaternion(this.q0), h = this.home.clone().applyQuaternion(this.globe.quaternion), wide = cam.aspect < 0.8 ? 1.75 : 1;
    const pos = cam.position, look = new THREE.Vector3();
    const far = new THREE.Vector3(3.5, 3.2, 31 * wide), dive = (k: number) => { const e = k * k * (3 - 2 * k); pos.copy(far).lerp(h.clone().addScaledVector(n, lerp(9, 0.35, e)), e); look.copy(h).multiplyScalar(smooth(0, 0.6, e)); };
    if (this.trip === 'dusk') {
      // start low over home, rise until you can see what is happening, then drift round to the dark side
      const out = smooth(0, 3.6, t), round = smooth(7.6, 12.2, t);
      pos.copy(h).addScaledVector(n0, 2.2).add(new THREE.Vector3(1.2, -1.2, 0)).lerp(far, out); look.copy(h).multiplyScalar(1 - out);
      if (round > 0) { const dark = n.clone().multiplyScalar(0.86).add(new THREE.Vector3(-0.25, 0.28, 0.42)).normalize().multiplyScalar(25 * wide), d = pos.length(); pos.lerp(dark, round).setLength(lerp(d, 25 * wide, round)); }
      if (t > 12.2) pos.applyAxisAngle(new THREE.Vector3(0, 1, 0), (t - 12.2) * 0.012); // keeps drifting behind the summary
      if (round > 0) look.set(0, -1.6 * round * (wide > 1 ? 2 : 0.4), 0);
    } else if (this.trip === 'dawn') { if (t < 5.8) { pos.copy(far).multiplyScalar(1 - t * 0.012); } else dive(smooth(5.8, len, t)); }
    else { if (t < 7.6) { pos.set(lerp(-26, 3.5, smooth(0, 7.6, t)), lerp(-7, 3.2, smooth(0, 7.6, t)), 0); pos.z = Math.sqrt(Math.max(1, (lerp(46, 31.4, smooth(0, 7.6, t)) * wide) ** 2 - pos.x ** 2)); } else dive(smooth(7.6, len, t)); }
    const s = this.shake * this.shake * 0.5; pos.x += Math.sin(t * 71) * s; pos.y += Math.sin(t * 83) * s;
    cam.up.set(0, 1, 0); cam.lookAt(look); cam.fov += ((this.trip !== 'dusk' && t > len - 2 ? 62 : 44) - cam.fov) * (t < 0.05 ? 1 : damp(2, dt)); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    q.copy(this.globe.quaternion).invert(); this.eye.uCO.value.copy(pos).applyQuaternion(q); this.eye.uLO.value.copy(this.light.value).applyQuaternion(q);
    for (const m of this.moons) m.renderOrder = m.position.distanceTo(pos) < pos.length() ? 3 : -1; // in front of the air, or behind it
    if (t >= len) this.done = true;
  }
}
