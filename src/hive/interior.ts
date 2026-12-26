// Inside a hive: one long triangular hall, every wall of it comb made of
// triangular prisms. The queen keeps the air as heavy as a bee, so everyone
// floats. One interior, repainted for whichever hive you are visiting.
import * as THREE from 'three';
import { mulberry } from '../core/math';
import { mat } from '../render/shared';
import { createMotes } from '../world/sky';
import { col, type HiveDef } from '../world/places';
import { Queen } from './queen';

const IN = 26.5, SIDE = 91.8, LEN = 62;
/** Hall walls as inward planes: point is inside when dot(n,p)+d > margin. */
const PLANES: [THREE.Vector3, number][] = [
  [new THREE.Vector3(0, 1, 0), IN], [new THREE.Vector3(-0.866, -0.5, 0), IN], [new THREE.Vector3(0.866, -0.5, 0), IN],
  [new THREE.Vector3(0, 0, 1), LEN], [new THREE.Vector3(0, 0, -1), LEN],
];
export const STATION = {
  basin: new THREE.Vector3(-19, -11, 4),
  floor: new THREE.Vector3(20, -19.5, 8),
  queen: new THREE.Vector3(0, 7, -34),
  exits: [new THREE.Vector3(-21, -15, 50), new THREE.Vector3(21, -15, 50)],
};
/** Keep a point inside the hall; returns true if it touched a wall. */
export function confine(p: THREE.Vector3, v: THREE.Vector3 | null, m = 2.2): boolean {
  let hit = false;
  for (const [n, d] of PLANES) {
    const k = p.dot(n) + d - m;
    if (k < 0) { p.addScaledVector(n, -k); if (v) { const q = v.dot(n); if (q < 0) v.addScaledVector(n, -q * 1.3); } hit = true; }
  }
  const q = STATION.queen, r = p.distanceTo(q);
  if (r < 15) { p.sub(q).multiplyScalar(15 / Math.max(r, 0.01)).add(q); hit = true; }
  return hit;
}

function cellGeometry(): THREE.BufferGeometry {
  // unit triangle (side 1) opening toward +z; aT: 0 wax rim, 1 wax inside, 2 honey
  const c = [[-0.5, -0.2887], [0.5, -0.2887], [0, 0.5774]], pos: number[] = [], nor: number[] = [], t: number[] = [];
  const o = c.map(([x, y]) => [x * 0.985, y * 0.985]), i = c.map(([x, y]) => [x * 0.8, y * 0.8]), D = 0.55, F = 0.16;
  const tri = (a: number[], b: number[], d: number[], n: number[], k: number) => { pos.push(...a, ...b, ...d); for (let q = 0; q < 3; q++) { nor.push(...n); t.push(k); } };
  for (let k = 0; k < 3; k++) {
    const m = (k + 1) % 3, [a, b, e, f] = [o[k], o[m], i[k], i[m]];
    tri([...a, 0], [...b, 0], [...f, 0], [0, 0, 1], 0); tri([...a, 0], [...f, 0], [...e, 0], [0, 0, 1], 0);
    const nx = -(f[1] - e[1]), ny = f[0] - e[0], l = Math.hypot(nx, ny), n = [nx / l, ny / l, 0];
    tri([...e, 0], [...f, 0], [...f, -D], n, 1); tri([...e, 0], [...f, -D], [...e, -D], n, 1);
  }
  tri([...i[0], -F], [...i[1], -F], [...i[2], -F], [0, 0, 1], 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(t, 1));
  return g;
}

export class Interior {
  readonly scene = new THREE.Scene();
  readonly queen = new Queen();
  private uHoney = { value: new THREE.Color() }; private uWax = { value: new THREE.Color() }; private uFill = { value: 0.4 };
  private basin: THREE.Mesh; private uRaw = { value: 0 }; private uHeat = { value: 0 };
  constructor() {
    const r = mulberry(33), S = 6.6, rowH = S * 0.866, mats: THREE.Matrix4[] = [], seeds: number[] = [];
    const basis = new THREE.Matrix4();
    const wall = (center: THREE.Vector3, U0: THREE.Vector3, V0: THREE.Vector3, w: number, h: number, inside: (u: number, v: number) => boolean) => {
      const n = new THREE.Vector3().crossVectors(U0, V0);
      const rows = Math.ceil(h / rowH), cols = Math.ceil((w / S) * 2) + 1;
      for (let j = 0; j < rows; j++) for (let i = -1; i < cols; i++) {
        const up = (i + j) % 2 === 0, u = (i * S) / 2 - w / 2 + S / 2, v = j * rowH - h / 2 + rowH * (up ? 1 / 3 : 2 / 3);
        if (!inside(u, v)) continue;
        const s = S, k = up ? 1 : -1, p = center.clone().addScaledVector(U0, u).addScaledVector(V0, v).addScaledVector(n, -r() * 0.9);
        basis.makeBasis(U0.clone().multiplyScalar(s * k), V0.clone().multiplyScalar(s * k), n.clone().multiplyScalar(s)).setPosition(p);
        mats.push(basis.clone()); seeds.push(r());
      }
    };
    wall(new THREE.Vector3(0, -IN, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), LEN * 2, SIDE, () => true);
    wall(new THREE.Vector3(0.866, 0.5, 0).multiplyScalar(IN), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-0.5, 0.866, 0), LEN * 2, SIDE, () => true);
    wall(new THREE.Vector3(-0.866, 0.5, 0).multiplyScalar(IN), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0.5, 0.866, 0), LEN * 2, SIDE, () => true);
    const inTri = (u: number, v: number) => { const y = v + 13.2; return y > -IN - 3 && Math.abs(u) * 0.866 + y * 0.5 < IN + 3; };
    wall(new THREE.Vector3(0, 13.2, -LEN), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), SIDE, 79.6, inTri);
    wall(new THREE.Vector3(0, 13.2, LEN), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), SIDE, 79.6, inTri);
    const g = cellGeometry();
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(seeds), 1));
    const comb = new THREE.InstancedMesh(g, mat(
      `attribute float aT,aSeed; varying vec3 vP,vN,vL; varying float vT,vS; void main(){ vec4 w=instanceMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(instanceMatrix)*normal); vL=position; vT=aT; vS=aSeed; gl_Position=projectionMatrix*viewMatrix*w; }`,
      /* glsl */ `uniform vec3 uHoney,uWax; uniform float uFill; varying vec3 vP,vN,vL; varying float vT,vS;
      void main(){ vec3 V=normalize(cameraPosition-vP),N=normalize(vN); vec3 c; float full=step(vS,uFill);
        float glow=.55+.45*sin(uTime*.5+vS*40.);
        if(vT<.5){ c=lit(uWax*(.8+.4*vS),N,V,1.,.2)+uHoney*.05; c+=uHoney*.35*pow(1.-max(dot(N,V),0.),4.); }
        else if(vT<1.5){ c=lit(uWax*.7,N,V,1.,.2)*(1.+vL.z*.9)+uHoney*full*(.35+.3*glow)*(1.+vL.z*1.4); }
        else { // honey: deep, slow, lit from somewhere behind
          vec3 R=reflect(-V,N); float n=n2(vP.xz*.35+vP.y*.4+uTime*.12+vS*9.); float e=length(vL.xy)*1.5;
          vec3 h=uHoney*(.30+.95*glow*(1.-e*.75))*(.75+.5*n); h=mix(h,h*h*1.1,.35); h+=uSunCol*pow(max(dot(R,uSun),0.),30.)*.8+uHoney*.25*pow(1.-max(dot(N,V),0.),3.);
          vec3 empty=uWax*(.16+.10*n); c=mix(empty,h,full); }
        gl_FragColor=vec4(air(c,vP),1.); }`, { uHoney: this.uHoney, uWax: this.uWax, uFill: this.uFill }), mats.length);
    mats.forEach((m, i) => comb.setMatrixAt(i, m));
    comb.frustumCulled = false;
    this.scene.add(comb);

    // The basin: one big open cell where loads become honey.
    const bg = cellGeometry();
    this.basin = new THREE.Mesh(bg, mat(
      `attribute float aT; varying vec3 vP,vN,vL; varying float vT; uniform float uRaw; void main(){ vec3 p=position; vT=aT; if(aT>1.5) p.z=mix(-.5,-.06,uRaw); vL=p; vec4 w=modelMatrix*vec4(p,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
      /* glsl */ `uniform vec3 uHoney,uWax; uniform float uRaw,uHeat; varying vec3 vP,vN,vL; varying float vT;
      void main(){ vec3 V=normalize(cameraPosition-vP),N=normalize(vN); if(!gl_FrontFacing) N=-N; vec3 c;
        if(vT<1.5) c=lit(uWax*1.2,N,V,1.,.3)+uHoney*(.10+.5*uHeat);
        else { float n=n2(vL.xy*9.+uTime*(.3+uHeat*3.))*n2(vL.yx*17.-uTime*.4); vec3 raw=mix(vec3(1.,.9,.55),uHoney,.35+uHeat*.65); c=raw*(.4+1.3*uHeat+1.2*n)*step(.01,uRaw)+uWax*.1; c+=uSunCol*pow(max(dot(reflect(-V,N),uSun),0.),24.); }
        gl_FragColor=vec4(air(c,vP),1.); }`, { uHoney: this.uHoney, uWax: this.uWax, uRaw: this.uRaw, uHeat: this.uHeat }, { side: THREE.DoubleSide }));
    this.basin.position.copy(STATION.basin).add(new THREE.Vector3(0, -3.2, 0));
    this.basin.rotation.set(-Math.PI / 2, 0, 0.5);
    this.basin.scale.set(11, 11, 8);
    this.scene.add(this.basin);

    // The dance floor, a glowing three-sided stage.
    const df = new THREE.Mesh(new THREE.CylinderGeometry(9, 8, 1.4, 3), mat(
      `varying vec3 vP,vN,vL; void main(){ vL=position; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
      /* glsl */ `uniform vec3 uHoney,uWax; varying vec3 vP,vN,vL; void main(){ vec3 V=normalize(cameraPosition-vP); vec2 p=vL.xz*.55; vec2 q=vec2(p.x+p.y*.577,p.y*1.1547); vec2 id=floor(q),f=fract(q); float up=step(1.,f.x+f.y); float h=h21(id+up*31.);
        float on=smoothstep(.55,1.,sin(uTime*2.4+h*6.28+length(vL.xz)*.6)); float e=min(min(f.x,f.y),abs(1.-f.x-f.y)); float top=step(.6,vN.y);
        vec3 c=lit(uWax,normalize(vN),V,1.,.2)+top*uHoney*(.12+1.1*on)*smoothstep(.02,.12,e); gl_FragColor=vec4(air(c,vP),1.); }`, { uHoney: this.uHoney, uWax: this.uWax }));
    df.position.copy(STATION.floor).add(new THREE.Vector3(0, -4.2, 0));
    this.scene.add(df);

    // The bank tubes: queen's tubules that end in open mouths by the front wall.
    for (const e of STATION.exits) {
      const c = new THREE.CatmullRomCurve3([e.clone(), e.clone().add(new THREE.Vector3(0, 0, 6)), e.clone().add(new THREE.Vector3(e.x * 0.12, 6, 11)), e.clone().add(new THREE.Vector3(e.x * 0.2, 18, 13))]);
      const t = new THREE.TubeGeometry(c, 26, 4.1, 3), rm = new THREE.Mesh(t, mat(
        `varying vec3 vP,vN; varying float vT; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normal; vT=uv.x; gl_Position=projectionMatrix*viewMatrix*w; }`,
        /* glsl */ `uniform vec3 uHoney,uWax; varying vec3 vP,vN; varying float vT; void main(){ vec3 V=normalize(cameraPosition-vP),N=normalize(vN); float in_=gl_FrontFacing?0.:1.; if(in_>.5) N=-N;
          float ring=smoothstep(.6,.95,sin(vT*60.-uTime*7.)); vec3 c=lit(uWax*1.1,N,V,1.,.2)+uHoney*(in_*(.35+ring*1.7)+smoothstep(.06,.0,vT)*1.6); gl_FragColor=vec4(air(c,vP),1.); }`, { uHoney: this.uHoney, uWax: this.uWax }, { side: THREE.DoubleSide }));
      this.scene.add(rm);
    }
    this.scene.add(this.queen.group, createMotes(420, true));
    const back = new THREE.Mesh(new THREE.SphereGeometry(160, 12, 8), mat(`void main(){ gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`, `void main(){ gl_FragColor=vec4(uTop*.4,1.); }`, {}, { side: THREE.BackSide }));
    this.scene.add(back);
  }
  enter(def: HiveDef, fill: number): void {
    this.uHoney.value.copy(col(def.honey)); this.uWax.value.copy(col(def.wax)).multiplyScalar(0.5);
    this.uFill.value = fill;
    this.queen.dress(def);
  }
  setFill(f: number): void { this.uFill.value = f; }
  setBasin(raw: number, heat: number): void { this.uRaw.value = raw; this.uHeat.value = heat; }
  update(dt: number, look: THREE.Vector3): void { this.queen.update(dt, look); }
}
