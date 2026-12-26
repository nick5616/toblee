// Inside a hive. It is the same pyramid you see from outside, at the same
// size, and it is laid out the way a real colony lays out a cavity: parallel
// double-sided combs hanging from the roof, bee-width lanes between them, a
// gap along the floor, brood in the warm middle, a band of pollen around it,
// honey above and at the edges with the ripe cells capped. The only
// difference is that the cells have three sides.
import * as THREE from 'three';
import { mulberry, TAU } from '../core/math';
import { mat, TETRA } from '../render/shared';
import { createMotes } from '../world/sky';
import { col, HIVE_R, type HiveDef } from '../world/places';
import { Queen } from './queen';

const IN = HIVE_R / 3; // centre to wall
/** Comb sheets hang at these x positions; the wide middle lane is the queen's. */
const SHEETS = [-51, -39, -27, -15, 15, 27, 39, 51];
const HALF = 1.55; // half a comb's thickness
const FLOOR_Y = -21; // cruising height along the floor, under every comb
const bottom = (z: number, c: number) => -13.5 + ((z + 6) / 46) ** 2 * 9 + Math.sin(z * 0.21 + c) * 1.1;
const wallGap = (x: number, y: number, z: number) => Math.min(...TETRA.map((v) => v.x * x + v.y * y + v.z * z + IN));
const inComb = (c: number, y: number, z: number, m = 0) => y > bottom(z, c) - m && wallGap(c, y, z) > -1;
const lane = (x: number) => SHEETS.filter((c) => c < x).length;

const corner = (i: number, r: number, y: number) => new THREE.Vector3(TETRA[i].x, 0, TETRA[i].z).normalize().multiplyScalar(r).setY(y);
export const STATION = {
  basin: new THREE.Vector3(-9.8, -5, 24),
  floor: new THREE.Vector3(0, -19, 38),
  queen: new THREE.Vector3(0, 6, -9),
  /** One doorway per floor corner, matching the three tubes outside. */
  exits: [corner(1, 57, -19), corner(2, 57, -19), corner(3, 57, -19)],
};

/** Keep a point inside the hive and out of the combs. */
export function confine(p: THREE.Vector3, v: THREE.Vector3 | null, m = 2): void {
  for (let pass = 0; pass < 4; pass++) for (const n of TETRA) { // a few passes, for the tight corners
    const k = p.dot(n) + IN - m;
    if (k < 0) { p.addScaledVector(n, -k); if (v) { const q = v.dot(n); if (q < 0) v.addScaledVector(n, -q * 1.3); } }
  }
  for (const c of SHEETS) {
    const d = p.x - c, w = HALF + m * 0.55;
    if (Math.abs(d) < w && inComb(c, p.y, p.z, 0.6)) { const s = Math.sign(d) || 1; p.x = c + s * w; if (v && v.x * s < 0) v.x *= -0.3; }
  }
  const q = STATION.queen, r = p.distanceTo(q);
  if (r < 12.5) p.sub(q).multiplyScalar(12.5 / Math.max(r, 0.01)).add(q);
}
/** Keep the camera on the same side of the combs as whatever it is filming. */
export function confineCam(p: THREE.Vector3, subject: THREE.Vector3): void {
  for (const c of SHEETS) {
    if ((p.x > c) === (subject.x > c) && Math.abs(p.x - c) > HALF + 0.7) continue;
    const t = Math.min(1, Math.max(0, (c - subject.x) / (p.x - subject.x || 1e-3)));
    if (inComb(c, subject.y + (p.y - subject.y) * t, subject.z + (p.z - subject.z) * t, 0.4) || inComb(c, p.y, p.z, 0.4)) p.x = c + (c < subject.x ? 1 : -1) * (HALF + 0.75);
  }
  for (let pass = 0; pass < 5; pass++) for (const n of TETRA) { const k = p.dot(n) + IN - 1.1; if (k < 0) p.addScaledVector(n, -k); }
}
/** Next point to fly to: straight there in the same lane, otherwise down and under the combs. */
export function hivePath(from: THREE.Vector3, to: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  if (lane(from.x) === lane(to.x)) return out.copy(to);
  const flat = Math.hypot(to.x - from.x, to.z - from.z);
  if (from.y > FLOOR_Y + 3 && flat > 3) return out.set(from.x, FLOOR_Y - 0.5, from.z);
  return out.set(to.x, FLOOR_Y, to.z);
}
/** Somewhere to hang on: a spot on the combs facing the middle lane. n points off the comb. */
export function combSpot(r: () => number = Math.random): { p: THREE.Vector3; n: THREE.Vector3 } {
  const s = r() < 0.5 ? -1 : 1;
  return { p: new THREE.Vector3(s * (15 - HALF), -8 + r() * 24, -4 + r() * 38), n: new THREE.Vector3(-s, 0, 0) };
}
/** Stand a bee on a comb. Legs are on top, so "up" for the bee is into the comb. */
export function clingMatrix(M: THREE.Matrix4, p: THREE.Vector3, n: THREE.Vector3, heading: number, off = 1): THREE.Matrix4 {
  const y = n.clone().negate(), z = new THREE.Vector3(0, Math.sin(heading), Math.cos(heading)), x = new THREE.Vector3().crossVectors(y, z);
  return M.makeBasis(x, y, z).setPosition(p.x + n.x * off, p.y + n.y * off, p.z + n.z * off);
}

/** Triangular cell opening toward +z. aT: 0 rim, 1 inner wall, 2 whatever is stored, 3 outer side. */
function cellGeometry(): THREE.BufferGeometry {
  const c = [[-0.5, -0.2887], [0.5, -0.2887], [0, 0.5774]], pos: number[] = [], nor: number[] = [], t: number[] = [];
  const o = c.map(([x, y]) => [x * 0.995, y * 0.995]), i = c.map(([x, y]) => [x * 0.84, y * 0.84]), D = 0.52;
  const tri = (a: number[], b: number[], d: number[], n: number[], k: number) => { pos.push(...a, ...b, ...d); for (let q = 0; q < 3; q++) { nor.push(...n); t.push(k); } };
  for (let k = 0; k < 3; k++) {
    const m = (k + 1) % 3, [a, b, e, f] = [o[k], o[m], i[k], i[m]];
    tri([...a, 0], [...b, 0], [...f, 0], [0, 0, 1], 0); tri([...a, 0], [...f, 0], [...e, 0], [0, 0, 1], 0);
    const nx = -(f[1] - e[1]), ny = f[0] - e[0], l = Math.hypot(nx, ny), n = [nx / l, ny / l, 0], w = [-nx / l, -ny / l, 0];
    tri([...e, 0], [...f, 0], [...f, -D], n, 1); tri([...e, 0], [...f, -D], [...e, -D], n, 1);
    tri([...b, 0], [...a, 0], [...a, -D], w, 3); tri([...b, 0], [...a, -D], [...b, -D], w, 3);
  }
  tri([...i[0], -0.2], [...i[1], -0.2], [...i[2], -0.2], [0, 0, 1], 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(t, 1));
  return g;
}

/** Daylight leaking in at the three doorways. */
const DOORS = /* glsl */ `vec3 doors(vec3 p){ float s=0.; ${STATION.exits.map((e) => `s+=exp(-distance(p,vec3(${e.x.toFixed(1)},${e.y.toFixed(1)},${e.z.toFixed(1)}))*.075);`).join('')} return vec3(1.,.80,.50)*s; }`;

interface Crawler { p: THREE.Vector3; n: THREE.Vector3; c: number; h: number; turn: number; wait: number; phase: number; carry: number }

export class Interior {
  readonly scene = new THREE.Scene();
  readonly queen = new Queen();
  readonly crowd: Crawler[] = [];
  private uHoney = { value: new THREE.Color() }; private uWax = { value: new THREE.Color() }; private uFill = { value: 0.4 };
  private basin: THREE.Mesh; private uRaw = { value: 0 }; private uHeat = { value: 0 };

  constructor(cell: number, crowd: number) {
    const r = mulberry(33), S = cell, rowH = S * 0.866, mats: THREE.Matrix4[] = [], info: number[] = [], basis = new THREE.Matrix4();
    const V0 = new THREE.Vector3(0, 1, 0);
    for (const c of SHEETS) for (const s of [-1, 1]) {
      const n = new THREE.Vector3(s, 0, 0), U0 = new THREE.Vector3(0, 0, -s);
      for (let j = Math.floor(-20 / rowH); j * rowH < HIVE_R; j++) for (let i = Math.floor(-150 / S); i * S < 150; i++) {
        const up = (((i + j) % 2) + 2) % 2 === 0, u = (i * S) / 2, y = (j + (up ? 1 / 3 : 2 / 3)) * rowH, z = -s * u;
        if (!inComb(c, y, z, -0.8)) continue;
        const k = up ? S : -S;
        basis.makeBasis(U0.clone().multiplyScalar(k), V0.clone().multiplyScalar(k), n.clone().multiplyScalar(S)).setPosition(c + s * HALF * (0.96 + r() * 0.08), y, z);
        mats.push(basis.clone());
        // what a colony keeps where: brood, then pollen, then honey
        const d = Math.hypot((z - 4) / 31, (y - 1) / 15) * (1 + Math.abs(c) / 90) + (r() - 0.5) * 0.16, q = r();
        const kind = d < 0.62 ? (q < 0.42 ? 4 : q < 0.82 ? 3 : 5) : d < 0.88 ? (q < 0.78 ? 2 : 5) : y > 9 + r() * 9 ? 1 : 0;
        info.push(kind, r());
      }
    }
    const g = cellGeometry();
    g.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(info), 2));
    const comb = new THREE.InstancedMesh(g, mat(/* glsl */ `
      attribute float aT; attribute vec2 aCell; uniform float uFill; varying vec3 vP,vN,vL; varying float vT,vS,vK,vUp;
      void main(){ float k=aCell.x; vS=aCell.y;
        if(k<1.5&&vS>uFill) k=5.; else if(k>.5&&k<1.5&&vS>uFill*.86) k=0.; // less honey in the stores: open or empty cells
        vec3 p=position; if(aT>1.5&&aT<2.5) p.z=k<.5?-.11:k<1.5?.035:k<2.5?-.17:k>3.5&&k<4.5?.05:-.5;
        vK=k; vT=aT; vL=p; vUp=sign(instanceMatrix[1].y);
        vec4 w=instanceMatrix*vec4(p,1.); vP=w.xyz; vN=normalize(mat3(instanceMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
      DOORS + /* glsl */ `uniform vec3 uHoney,uWax; varying vec3 vP,vN,vL; varying float vT,vS,vK,vUp;
      void main(){ vec3 V=normalize(cameraPosition-vP),N=normalize(vN); vec3 c, wax=mix(mix(uWax*1.5,uHoney,.30),vec3(1.,.84,.56),.26);
        float glow=.6+.4*sin(uTime*.45+vS*40.); float lc=step(vK,.5); vec3 day=doors(vP);
        float age=smoothstep(26.,-6.,vP.y)*.35; wax=mix(wax,wax*vec3(.55,.42,.36),age); // brood comb darkens with use
        if(vT<.5){ c=lit(wax*(.85+.3*vS),N,V,1.,.4)+uHoney*.045; c+=uHoney*.35*pow(1.-max(dot(N,V),0.),4.); }
        else if(vT<1.5){ c=lit(wax*.75,N,V,1.,.3)*clamp(1.+vL.z*1.5,.12,1.)+uHoney*lc*(.4+.3*glow)*(1.+vL.z*1.6); }
        else if(vT>2.5) c=lit(wax*.8,N,V,1.,.6);
        else {
          vec2 q=vL.xy; q.y*=1.; float e=length(q)*1.6; vec3 R=reflect(-V,N);
          if(vK<.5){ float n=n2(vP.yz*.5+uTime*.12+vS*9.); vec3 h=uHoney*(.35+.95*glow*(1.-e*.7))*(.75+.5*n); c=mix(h,h*h*1.1,.35)+uSunCol*pow(max(dot(R,uSun),0.),30.)*.9+uHoney*.25*pow(1.-max(dot(N,V),0.),3.); }
          else if(vK<1.5){ float w=n2(q*15.+vS*50.); vec3 a=mix(uHoney,vec3(1.,.90,.70),.62)*(.62+.3*w); c=lit(a,normalize(N+vec3(0.,(w-.5)*.5-q.y*.8*vUp,0.)),V,1.,.6)+uHoney*.06; }
          else if(vK<2.5){ float h=fract(vS*7.31); vec3 a=h<.4?vec3(1.,.70,.12):h<.62?vec3(.95,.36,.14):h<.8?vec3(.62,.42,.85):vec3(1.,.88,.55); float w=n2(q*34.+vS*70.); c=lit(a*(.45+.75*w),N,V,1.,.3)*(1.15-e*.7); }
          else { // brood nursery: eggs, curled grubs, biscuit-coloured lids
            if(vK>3.5&&vK<4.5){ float w=n2(q*20.+vS*30.); c=lit(vec3(.66,.42,.20)*(.75+.4*w),normalize(N+vec3(0.,-q.y*1.2*vUp,0.)),V,1.,.3); }
            else { c=lit(wax*.38,N,V,1.,0.)*(.7+.3*n2(q*8.));
              if(vK<3.5){ vec2 g=q*vec2(1.,vUp)+vec2(0.,.0); float a=atan(g.y,g.x)+vS*6.28; float an=mod(a+3.14159,6.28318)-3.14159; float r=length(g); float wd=.066*(1.-.35*smoothstep(1.2,2.5,abs(an)));
                float body=smoothstep(wd,wd-.012,abs(r-.125))*step(abs(an),2.45); float seg=.86+.14*sin(an*13.);
                vec3 gr=lit(vec3(1.,.95,.84),normalize(N+vec3(0.,(g.y)*2.,0.)),V,1.,.6)*seg*1.15; c=mix(c,gr,body);
                vec2 hd=vec2(cos(2.1-vS*6.28),sin(2.1-vS*6.28))*.125; float ey=min(length(g-hd*1.17),length(g-hd*.83)); c=mix(c,vec3(.05,.02,.02),smoothstep(.016,.010,ey)*body); }
              else if(vS<.5){ float eg=smoothstep(.03,.02,length((q-vec2(.02,.0))*vec2(1.,.45))); c=mix(c,vec3(.95,.9,.8),eg); } } }
        }
        c+=c*day*2.2; gl_FragColor=vec4(air(c,vP),1.); }`, { uHoney: this.uHoney, uWax: this.uWax, uFill: this.uFill }), mats.length);
    mats.forEach((m, i) => comb.setMatrixAt(i, m));
    comb.frustumCulled = false;
    this.scene.add(comb);

    // The cavity itself: four plain walls, varnished with propolis.
    const shell = new THREE.BufferGeometry(), sp: number[] = [], N = 10;
    for (const f of [[0, 1, 2], [0, 2, 3], [0, 3, 1], [1, 3, 2]]) {
      const [a, b, d] = f.map((k) => TETRA[k].clone().multiplyScalar(HIVE_R)), at = (i: number, j: number) => a.clone().multiplyScalar(1 - (i + j) / N).addScaledVector(b, i / N).addScaledVector(d, j / N);
      for (let i = 0; i < N; i++) for (let j = 0; j < N - i; j++) for (const t of i + j < N - 1 ? [[0, 0, 1, 0, 0, 1], [1, 0, 1, 1, 0, 1]] : [[0, 0, 1, 0, 0, 1]]) for (let k = 0; k < 6; k += 2) { const p = at(i + t[k], j + t[k + 1]); sp.push(p.x, p.y, p.z); }
    }
    shell.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    this.scene.add(new THREE.Mesh(shell, mat(
      `varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
      DOORS + /* glsl */ `uniform vec3 uHoney,uWax; varying vec3 vP;
      void main(){ vec3 V=normalize(cameraPosition-vP); vec3 N=normalize(cross(dFdx(vP),dFdy(vP))); if(dot(N,V)<0.) N=-N;
        float up=step(.9,N.y); vec2 q=up>.5?vP.xz:vec2(vP.x+vP.z*.6,vP.y); float s=n2(q*vec2(.16,.5))*.6+n2(q*vec2(.7,1.3))*.4;
        float rib=smoothstep(.55,.95,sin(q.y*1.3+n2(q*.3)*5.)); vec3 a=mix(uWax*.30,uWax*.80,s)*vec3(.9,.85,1.); a=mix(a,uWax*1.3,rib*.25*(1.-up));
        a=mix(a,mix(uHoney,vec3(1.,.9,.7),.4)*.55,smoothstep(.72,.86,n2(q*1.1+7.))*up*.7); // crumbs of wax on the floor
        vec3 c=lit(a,normalize(N+vec3(s-.5,0.,rib*.3)*.5),V,1.,.1); c+=uHoney*.05*pow(1.-max(dot(N,V),0.),3.); c+=a*doors(vP)*3.4;
        gl_FragColor=vec4(air(c,vP),1.); }`, { uHoney: this.uHoney, uWax: this.uWax }, { side: THREE.DoubleSide })));

    // The big open cell on the comb where today's loads become honey.
    this.basin = new THREE.Mesh(cellGeometry(), mat(
      `attribute float aT; varying vec3 vP,vN,vL; varying float vT; uniform float uRaw; void main(){ vec3 p=position; vT=aT; if(aT>1.5&&aT<2.5) p.z=mix(-.46,-.05,uRaw); vL=p; vec4 w=modelMatrix*vec4(p,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
      /* glsl */ `uniform vec3 uHoney,uWax; uniform float uRaw,uHeat; varying vec3 vP,vN,vL; varying float vT;
      void main(){ vec3 V=normalize(cameraPosition-vP),N=normalize(vN); vec3 c, wax=mix(uWax*1.6,uHoney,.4);
        if(vT<1.5||vT>2.5) c=lit(wax,N,V,1.,.5)+uHoney*(.10+.45*uHeat);
        else { float n=n2(vL.xy*9.+uTime*(.3+uHeat*3.))*n2(vL.yx*17.-uTime*.4); vec3 raw=mix(vec3(1.,.9,.55),uHoney,.35+uHeat*.65); c=raw*(.4+1.3*uHeat+1.2*n)*step(.01,uRaw)+uWax*.12; c+=uSunCol*pow(max(dot(reflect(-V,N),uSun),0.),24.); }
        gl_FragColor=vec4(air(c,vP),1.); }`, { uHoney: this.uHoney, uWax: this.uWax, uRaw: this.uRaw, uHeat: this.uHeat }, { side: THREE.DoubleSide }));
    this.basin.position.set(-15 + HALF + 1.3, STATION.basin.y - 0.4, STATION.basin.z);
    this.basin.rotation.y = Math.PI / 2;
    this.basin.scale.set(11, 11, 5);
    this.scene.add(this.basin);

    // The dance floor by the front door, worn smooth and glowing.
    const df = new THREE.Mesh(new THREE.CylinderGeometry(8, 9, 1, 3), mat(
      `varying vec3 vP,vN,vL; void main(){ vL=position; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
      /* glsl */ `uniform vec3 uHoney,uWax; varying vec3 vP,vN,vL; void main(){ vec3 V=normalize(cameraPosition-vP); vec2 p=vL.xz*.4; vec2 q=vec2(p.x+p.y*.577,p.y*1.1547); vec2 id=floor(q),f=fract(q); float up=step(1.,f.x+f.y); float h=h21(id+up*31.);
        float on=smoothstep(.55,1.,sin(uTime*2.4+h*6.28+length(vL.xz)*.6)); float e=min(min(f.x,f.y),abs(1.-f.x-f.y)); float top=step(.6,vN.y);
        vec3 c=lit(uWax*1.4,normalize(vN),V,1.,.2)+top*uHoney*(.10+.9*on)*smoothstep(.02,.12,e); gl_FragColor=vec4(air(c,vP),1.); }`, { uHoney: this.uHoney, uWax: this.uWax }));
    df.position.copy(STATION.floor).setY(-IN + 1.4);
    this.scene.add(df);

    // Doorways: where the queen's tubules open, one in each corner.
    for (const e of STATION.exits) {
      const o = e.clone().setY(0).normalize(), c = new THREE.CatmullRomCurve3([e.clone().addScaledVector(o, 1), e.clone().addScaledVector(o, 7), e.clone().addScaledVector(o, 14).setY(e.y + 3), e.clone().addScaledVector(o, 24).setY(e.y + 10)]);
      this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(c, 26, 4, 9), mat(
        `varying vec3 vP,vN; varying float vT; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normal; vT=uv.x; gl_Position=projectionMatrix*viewMatrix*w; }`,
        /* glsl */ `uniform vec3 uHoney,uWax; varying vec3 vP,vN; varying float vT; void main(){ vec3 V=normalize(cameraPosition-vP),N=normalize(vN); float in_=gl_FrontFacing?0.:1.; if(in_>.5) N=-N;
          float ring=smoothstep(.6,.95,sin(vT*60.-uTime*7.)); vec3 c=lit(uWax*1.6,N,V,1.,.2)+uHoney*(in_*(.30+ring*1.1)+smoothstep(.06,.0,vT)*1.3)+vec3(1.,.82,.55)*in_*vT*1.8; gl_FragColor=vec4(air(c,vP),1.); }`, { uHoney: this.uHoney, uWax: this.uWax }, { side: THREE.DoubleSide })));
    }
    this.scene.add(this.queen.group, createMotes(300, true));

    // House bees: they never leave the comb, and they are always busy.
    for (let i = 0; i < crowd; i++) {
      let c = 15 * (i % 2 ? 1 : -1), s = i % 2 ? -1 : 1;
      if (i % 4 === 3) { c = SHEETS[Math.floor(r() * SHEETS.length)]; s = r() < 0.5 ? -1 : 1; }
      for (let t = 0; t < 30; t++) {
        const y = -10 + r() * 34, z = -12 + r() * 46;
        if (!inComb(c, y, z, -3) || (c === -15 && s === 1 && Math.hypot(y - STATION.basin.y, z - STATION.basin.z) < 9)) continue;
        this.crowd.push({ p: new THREE.Vector3(c + s * HALF, y, z), n: new THREE.Vector3(s, 0, 0), c, h: r() * TAU, turn: 0, wait: r() * 4, phase: r(), carry: r() < 0.25 ? 0.6 : 0 });
        break;
      }
    }
  }
  enter(def: HiveDef, fill: number): void {
    this.uHoney.value.copy(col(def.honey)); this.uWax.value.copy(col(def.wax)).multiplyScalar(0.55);
    this.uFill.value = fill;
    this.queen.dress(def);
  }
  setFill(f: number): void { this.uFill.value = f; }
  setBasin(raw: number, heat: number): void { this.uRaw.value = raw; this.uHeat.value = heat; }
  update(dt: number, look: THREE.Vector3): void {
    this.queen.update(dt, look);
    for (const b of this.crowd) { // walk a little, stop to look in a cell, walk on
      b.wait -= dt;
      if (b.wait < -2.5) { b.wait = 0.6 + Math.random() * 3.5; b.turn = (Math.random() - 0.5) * 2.4; }
      if (b.wait > 0) continue;
      b.h += b.turn * dt;
      const y = b.p.y + Math.sin(b.h) * 2.3 * dt, z = b.p.z + Math.cos(b.h) * 2.3 * dt;
      if (inComb(b.c, y, z, -2.2) && y < 30 && Math.abs(z - 10) < 34) { b.p.y = y; b.p.z = z; } else b.h += 2.6 * dt + 0.05;
    }
  }
}
